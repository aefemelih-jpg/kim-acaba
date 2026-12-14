const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { Server } = require('socket.io');
const QUESTIONS = require('./questions');

// Oda kodları sadece rakamlardan oluşur (örn. 4827).
const CODE_ALPHABET = '0123456789';
const CODE_LENGTH = 4;
const MAX_NAME_LENGTH = 16;
const MAX_JOIN_ATTEMPTS_PER_SOCKET = 30;
const MAX_QUESTION_LENGTH = 120;
const MODES = ['normal', 'kaos', 'ask', 'duello', 'cift', 'dostluk', 'benhic', 'bumu', 'ozel'];
// Sevgililer (cift) ve Dostluk modları tam 2 kişiyle oynanır.
const PAIR_MODES = new Set(['cift', 'dostluk']);
const PAIR_PLAYERS = 2;
const PAIR_LABELS = { cift: 'Sevgililer', dostluk: 'Dostluk' };
// Ben Hiç ve Bu mu O mu modlarında kişi değil, iki seçenekten biri seçilir.
const CHOICE_MODES = new Set(['benhic', 'bumu']);
const BEN_HIC_CHOICES = [
  { id: 'a', emoji: '🙋', label: 'Evet' },
  { id: 'b', emoji: '🙅', label: 'Hayır' },
];

// Bu mu O mu sorusu "Ön ek:: 🍕 Pizza | 🍔 Hamburger" biçiminde yazılır (ön ek isteğe bağlı).
function parseChoiceQuestion(text) {
  const [prompt, body] = text.includes('::') ? text.split('::').map((part) => part.trim()) : ['', text];
  const choices = body.split(' | ').map((part, index) => {
    const trimmed = part.trim();
    const space = trimmed.indexOf(' ');
    return { id: index === 0 ? 'a' : 'b', emoji: trimmed.slice(0, space), label: trimmed.slice(space + 1).trim() };
  });
  return { prompt, choices };
}

function choicesFor(mode, question) {
  return mode === 'bumu' ? parseChoiceQuestion(question).choices : BEN_HIC_CHOICES;
}

// Oyun sonundaki listede gösterilen kısa başlık.
function choiceTitle(mode, question) {
  if (mode !== 'bumu') return question;
  const { prompt, choices } = parseChoiceQuestion(question);
  const pair = choices.map((choice) => `${choice.emoji} ${choice.label}`).join(' / ');
  return prompt ? `${prompt}: ${pair}` : pair;
}
const QUESTION_COUNTS = [10, 15, 20];
// Tarayıcılar her moddaki görülen soruları hatırlar (en fazla bu kadar, en yeniler).
const MAX_SEEN_FROM_CLIENT = 400;
const MAX_SEEN_TEXT_LENGTH = 200;
const MAX_GROUP_HISTORY = 1000;

const DEFAULTS = {
  questionSeconds: 15,
  roundsPerGame: 10,
  minPlayers: 4,
  maxPlayers: 12,
  minCustomQuestions: 3,
  maxCustomQuestions: 30,
  lobbyGraceMs: 60_000,
  emptyRoomMs: 5 * 60_000,
  questionSets: QUESTIONS,
  // Güvenlik sınırları (aynı internet adresinden, 10 dakikada):
  failedJoinLimit: 15, // yanlış kodla katılma denemesi (kod tahminini engeller)
  createRoomLimit: 10, // oda açma (oda spamını engeller)
  limitWindowMs: 10 * 60_000,
};

// Basit sayaç: bir anahtar (internet adresi) belli sürede en fazla "limit" kez izin alır.
function createLimiter(limit, windowMs) {
  const hits = new Map();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }, 60_000);
  timer.unref?.();
  return {
    blocked(key) {
      const entry = hits.get(key);
      return Boolean(entry && entry.resetAt > Date.now() && entry.count >= limit);
    },
    hit(key) {
      const now = Date.now();
      const entry = hits.get(key);
      if (!entry || entry.resetAt <= now) hits.set(key, { count: 1, resetAt: now + windowMs });
      else entry.count += 1;
    },
  };
}

// Render, ziyaretçinin gerçek adresini X-Forwarded-For başlığının sonuna ekler.
// (İleride önüne Cloudflare konursa burası cf-connecting-ip okuyacak şekilde değişmeli.)
function clientIp(socket) {
  const forwarded = socket.handshake.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) return forwarded.split(',').at(-1).trim();
  return socket.handshake.address;
}

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  const cleaned = value
    .normalize('NFC')
    .replace(/\p{C}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(cleaned).slice(0, maxLength).join('').trim();
}

function cleanName(value) {
  return cleanText(value, MAX_NAME_LENGTH);
}

// Karakter: hazır karakterlerden seçilenin numarası. Çizim tarayıcıda yapılır,
// burada sadece geçerli bir numara olduğu kontrol edilir.
const MAX_AVATAR_ID = 63;
function cleanAvatar(value) {
  return Number.isInteger(value) && value >= 0 && value <= MAX_AVATAR_ID ? value : null;
}

// Sorunun kısa kimliği (FNV-1a özeti). Tarayıcı gördüğü soruları sunucuya bu kısa
// kimliklerle gönderir; tam metinler çok oyun oynayan birinde mesaj sınırını aşıyordu.
function questionId(text) {
  let hash = 0x811c9dc5;
  for (const char of text) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

// Oyuncunun tarayıcısının hatırladığı, daha önce gördüğü sorular: { mod: [kimlik ya da soru, ...] }
function cleanSeen(value) {
  const seen = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return seen;
  for (const mode of MODES) {
    if (mode === 'ozel' || !Array.isArray(value[mode])) continue;
    seen[mode] = value[mode]
      .slice(-MAX_SEEN_FROM_CLIENT)
      .filter((question) => typeof question === 'string' && question.length <= MAX_SEEN_TEXT_LENGTH);
  }
  return seen;
}

function nameKey(name) {
  return name.toLocaleLowerCase('tr');
}

function shuffled(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Yüzdelerin toplamı her zaman tam 100 olsun diye en büyük kalan yöntemi kullanılır.
function calculateResults(players, votes) {
  const counts = new Map(players.map((player) => [player.id, 0]));
  for (const targetId of votes.values()) {
    counts.set(targetId, counts.get(targetId) + 1);
  }

  const total = votes.size;
  const rows = players.map((player) => {
    const exact = total === 0 ? 0 : (counts.get(player.id) / total) * 100;
    return { id: player.id, name: player.name, percent: Math.floor(exact), remainder: exact % 1 };
  });

  let missing = total === 0 ? 0 : 100 - rows.reduce((sum, row) => sum + row.percent, 0);
  for (const row of [...rows].sort((a, b) => b.remainder - a.remainder)) {
    if (missing <= 0) break;
    row.percent += 1;
    missing -= 1;
  }

  return rows
    .sort((a, b) => b.percent - a.percent)
    .map(({ id, name, percent }) => ({ id, name, percent }));
}

// Önce daha önce görülmemiş sorulardan seçer. Yeni soru yetmezse eksik kısmı
// eskilerden tamamlar ve hafızayı sıfırlar; böylece tüm soru hazinesi döner durur.
function pickDeck(bank, seen, count) {
  const deck = shuffled(bank.filter((question) => !seen.has(question))).slice(0, count);
  if (deck.length < count) {
    const rest = shuffled(bank.filter((question) => !deck.includes(question)));
    deck.push(...rest.slice(0, count - deck.length));
    seen.clear();
  }
  for (const question of deck) seen.add(question);
  return deck;
}

// En çok soruyu kazanan kişi (beraberlikte hepsi) "Gecenin Yıldızı" olur.
function starOfTheGame(awards) {
  const wins = new Map();
  for (const award of awards) {
    for (const winner of award.winners) {
      const entry = wins.get(winner.id) ?? { name: winner.name, count: 0 };
      entry.count += 1;
      wins.set(winner.id, entry);
    }
  }
  const best = Math.max(0, ...[...wins.values()].map((entry) => entry.count));
  if (best === 0) return null;
  return {
    names: [...wins.values()].filter((entry) => entry.count === best).map((entry) => entry.name),
    wins: best,
  };
}

const MAIN_SITE_URL = 'https://acabakim.com';

function createGameServer(overrides = {}) {
  const config = { ...DEFAULTS, ...overrides };
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  // Ana sayfadaki __SITE_URL__ yerine sitenin gerçek adresi yazılır; WhatsApp gibi
  // uygulamalar link önizlemesindeki resmi tam adresle ister.
  const indexTemplate = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
  app.get(['/', '/index.html'], (req, res) => {
    const host = /^[a-z0-9.:-]+$/i.test(req.get('host') ?? '') ? req.get('host') : 'localhost';
    // Eski Render adresinden (kim-acaba.onrender.com) gelenler de paylaşımlarda asıl alan adını görsün.
    const siteUrl = host.endsWith('.onrender.com') ? MAIN_SITE_URL : `${req.protocol}://${host}`;
    // Ana sayfa her açılışta yeniden istenir; böylece telefonlar güncellemeden sonra eski sayfayı göstermez.
    res.set('Cache-Control', 'no-cache');
    res.type('html').send(indexTemplate.replaceAll('__SITE_URL__', siteUrl));
  });
  app.use(express.static(path.join(__dirname, 'public'), { index: false }));

  const httpServer = http.createServer(app);
  const io = new Server(httpServer, { maxHttpBufferSize: 64_000 });
  const rooms = new Map();
  // Aynı isimlerle tekrar oynayan grup aynı soruları görmesin diye mod + isimler başına hafıza.
  const groupHistory = new Map();
  const failedJoins = createLimiter(config.failedJoinLimit, config.limitWindowMs);
  const roomCreations = createLimiter(config.createRoomLimit, config.limitWindowMs);

  const connectedPlayers = (room) => [...room.players.values()].filter((p) => p.connected);

  // Kaç kişiyle başlanabileceği moda göre değişir.
  function modeMinPlayers(mode) {
    if (PAIR_MODES.has(mode)) return PAIR_PLAYERS;
    if (mode === 'bumu') return Math.min(2, config.minPlayers);
    if (mode === 'benhic') return Math.min(3, config.minPlayers);
    return config.minPlayers;
  }

  function publicState(room) {
    const state = {
      code: room.code,
      phase: room.phase,
      mode: room.mode,
      questionCount: room.questionCount,
      questionCounts: QUESTION_COUNTS,
      locked: room.locked,
      hostId: room.hostId,
      minPlayers: modeMinPlayers(room.mode),
      modeMaxPlayers: PAIR_MODES.has(room.mode) ? PAIR_PLAYERS : null,
      maxPlayers: config.maxPlayers,
      round: room.round,
      totalRounds: room.deck.length,
      players: [...room.players.values()].map(({ id, name, avatar, connected }) => ({ id, name, avatar, connected })),
    };

    if (room.phase === 'lobby') {
      // Soruyu kimin eklediği hiç saklanmaz, burada sadece metin ve silme kimliği var.
      state.customQuestions = room.customQuestions;
      state.minCustomQuestions = config.minCustomQuestions;
      state.maxCustomQuestions = config.maxCustomQuestions;
      state.maxQuestionLength = MAX_QUESTION_LENGTH;
    }
    if (room.phase === 'question') {
      state.question = room.deck[room.round - 1];
      state.duel = room.duel;
      if (CHOICE_MODES.has(room.mode)) Object.assign(state, choiceInfo(room));
      state.votedCount = room.votes.size;
      state.remainingMs = Math.max(0, room.deadline - Date.now());
      state.durationMs = config.questionSeconds * 1000;
    }
    if (room.phase === 'results') {
      state.question = room.deck[room.round - 1];
      state.duel = room.duel;
      state.votedCount = room.lastVotedCount;
      state.results = room.results;
      if (CHOICE_MODES.has(room.mode)) Object.assign(state, choiceInfo(room));
      // Sevgililer ve Dostluk modlarında ikisi de aynı kişiyi seçtiyse "aynı fikirdesiniz" gösterilir.
      if (PAIR_MODES.has(room.mode)) state.agreed = room.lastAgreed;
    }
    if (room.phase === 'finished') {
      // Ödüller en yüksek yüzdeden en düşüğe sıralanır.
      state.awards = [...room.awards].sort((a, b) => b.percent - a.percent);
      state.star = starOfTheGame(room.awards);
      if (PAIR_MODES.has(room.mode)) state.match = room.match;
    }
    return state;
  }

  function choiceInfo(room) {
    const question = room.deck[room.round - 1];
    if (room.mode !== 'bumu') return { prompt: '', choices: BEN_HIC_CHOICES };
    return parseChoiceQuestion(question);
  }

  function broadcast(room) {
    io.to(room.code).emit('state', publicState(room));
  }

  function generateCode() {
    for (;;) {
      let code = '';
      for (let i = 0; i < CODE_LENGTH; i += 1) {
        code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
      }
      if (!rooms.has(code)) return code;
    }
  }

  function newPlayer(name, avatar, seen) {
    return {
      id: crypto.randomUUID(),
      token: crypto.randomBytes(24).toString('hex'),
      name,
      avatar,
      seen,
      connected: false,
      socketId: null,
      removalTimer: null,
    };
  }

  function deleteRoom(room) {
    clearTimeout(room.questionTimer);
    clearTimeout(room.emptyTimer);
    for (const player of room.players.values()) clearTimeout(player.removalTimer);
    rooms.delete(room.code);
  }

  function assignHostIfNeeded(room) {
    const host = room.players.get(room.hostId);
    if (host && host.connected) return;
    const next = connectedPlayers(room)[0];
    if (next) room.hostId = next.id;
    else if (!host) room.hostId = room.players.keys().next().value ?? null;
  }

  function removePlayer(room, player) {
    clearTimeout(player.removalTimer);
    room.players.delete(player.id);
    if (room.players.size === 0) {
      deleteRoom(room);
      return;
    }

    // Sevgililer ve Dostluk modlarında ikiliden biri ayrılırsa oyun biter, bekleme odasına dönülür.
    if (PAIR_MODES.has(room.mode) && room.phase !== 'lobby' && room.couple?.includes(player.id)) {
      resetToLobby(room);
      return;
    }

    if (room.phase === 'question') {
      // Çıkanın oyu ve çıkana verilen oylar silinir.
      room.votes.delete(player.id);
      for (const [voterId, targetId] of room.votes) {
        if (targetId === player.id) room.votes.delete(voterId);
      }
      // Düellodaki biri çıkarsa yerine düelloda olmayan biri girer.
      if (room.duel?.includes(player.id)) {
        const substitute = connectedPlayers(room).find((p) => !room.duel.includes(p.id));
        room.duel = room.duel.map((id) => (id === player.id ? substitute?.id : id)).filter(Boolean);
      }
    }

    assignHostIfNeeded(room);
    if (room.phase === 'question' && room.duel && room.duel.length < 2) {
      endQuestion(room);
      return;
    }
    broadcast(room);
    endQuestionIfEveryoneVoted(room);
  }

  function resetToLobby(room) {
    clearTimeout(room.questionTimer);
    room.phase = 'lobby';
    room.round = 0;
    room.deck = [];
    room.votes = new Map();
    room.results = null;
    room.duel = null;
    room.awards = [];
    for (const player of [...room.players.values()]) {
      if (!player.connected) {
        clearTimeout(player.removalTimer);
        room.players.delete(player.id);
      }
    }
    assignHostIfNeeded(room);
    broadcast(room);
  }

  function bindSocket(socket, room, player) {
    if (player.socketId && player.socketId !== socket.id) {
      const previous = io.sockets.sockets.get(player.socketId);
      if (previous) {
        previous.leave(room.code);
        previous.data.code = null;
        previous.data.playerId = null;
        previous.emit('replaced');
      }
    }
    clearTimeout(player.removalTimer);
    clearTimeout(room.emptyTimer);
    player.socketId = socket.id;
    player.connected = true;
    socket.data.code = room.code;
    socket.data.playerId = player.id;
    socket.join(room.code);
    assignHostIfNeeded(room);
  }

  function endQuestion(room) {
    if (room.phase !== 'question') return;
    clearTimeout(room.questionTimer);
    const question = room.deck[room.round - 1];
    if (CHOICE_MODES.has(room.mode)) {
      // Seçenekler hep aynı sırada (Evet/Hayır, sol/sağ) gösterilir.
      const choices = choicesFor(room.mode, question);
      const rows = calculateResults(choices.map((choice) => ({ id: choice.id, name: choice.label })), room.votes);
      room.results = choices.map((choice) => ({ ...choice, percent: rows.find((row) => row.id === choice.id).percent }));
    } else {
      const candidates = [...room.players.values()]
        .filter((player) => !room.duel || room.duel.includes(player.id));
      room.results = calculateResults(candidates, room.votes);
    }
    room.lastVotedCount = room.votes.size;
    room.lastAgreed = room.votes.size === PAIR_PLAYERS && room.results[0]?.percent === 100;
    if (PAIR_MODES.has(room.mode)) {
      room.match.total += 1;
      if (room.lastAgreed) room.match.agreed += 1;
    }
    // Gizlilik: hesaplama biter bitmez kimin kime oy verdiği bilgisi silinir.
    room.votes = new Map();
    room.phase = 'results';

    // Ben Hiç ve Bu mu O mu: oyun sonunda her sorunun grup sonucu listelenir (kişi yok).
    if (CHOICE_MODES.has(room.mode)) {
      if (room.lastVotedCount > 0) {
        const [first, second] = room.results;
        const winner = room.mode === 'benhic' ? first : (first.percent >= second.percent ? first : second);
        room.awards.push({
          question: choiceTitle(room.mode, question),
          winners: [],
          choice: { emoji: winner.emoji, label: winner.label },
          tie: room.mode === 'bumu' && first.percent === second.percent,
          percent: winner.percent,
        });
      }
      return broadcast(room);
    }

    // Oyun sonu ödülleri için her sorunun kazananı (beraberlikte hepsi) saklanır.
    const top = room.results[0]?.percent ?? 0;
    // İki kişilik modlarda sadece ikisinin aynı kişiyi seçtiği sorular ödül sayılır.
    if (top > 0 && (!PAIR_MODES.has(room.mode) || room.lastAgreed)) {
      const winners = room.results.filter((row) => row.percent === top);
      room.awards.push({
        question: room.deck[room.round - 1],
        winners: winners.map(({ id, name }) => ({ id, name })),
        percent: top,
      });
    }
    broadcast(room);
  }

  function pickDuel(room) {
    // En az düelloya çıkmış oyuncular öne alınır, böylece herkes sırayla düelloya girer.
    const pool = shuffled(connectedPlayers(room))
      .sort((a, b) => (room.duelCounts.get(a.id) ?? 0) - (room.duelCounts.get(b.id) ?? 0));
    const pair = pool.slice(0, 2).map((player) => player.id);
    for (const id of pair) room.duelCounts.set(id, (room.duelCounts.get(id) ?? 0) + 1);
    return pair;
  }

  function startQuestion(room) {
    room.round += 1;
    room.votes = new Map();
    room.results = null;
    // Sevgililer modunda da düellodaki gibi sadece çiftin iki kişisi seçilebilir.
    if (room.mode === 'duello') room.duel = pickDuel(room);
    else if (PAIR_MODES.has(room.mode)) room.duel = [...room.couple];
    else room.duel = null;
    room.phase = 'question';
    const durationMs = config.questionSeconds * 1000;
    room.deadline = Date.now() + durationMs;
    room.questionTimer = setTimeout(() => endQuestion(room), durationMs);
    room.questionTimer.unref?.();
    broadcast(room);
  }

  function endQuestionIfEveryoneVoted(room) {
    if (room.phase !== 'question' || room.votes.size === 0) return;
    if (connectedPlayers(room).every((player) => room.votes.has(player.id))) endQuestion(room);
  }

  function currentContext(socket) {
    const room = rooms.get(socket.data.code);
    const player = room?.players.get(socket.data.playerId);
    return room && player ? { room, player } : null;
  }

  function hostContext(socket) {
    const context = currentContext(socket);
    return context && context.room.hostId === context.player.id ? context : null;
  }

  function sessionReply(room, player, extra = {}) {
    return {
      ok: true,
      code: room.code,
      token: player.token,
      playerId: player.id,
      hasVoted: room.votes.has(player.id),
      myVote: null,
      state: publicState(room),
      ...extra,
    };
  }

  io.on('connection', (socket) => {
    socket.data.joinAttempts = 0;
    socket.data.ip = clientIp(socket);

    const on = (event, handler) => {
      socket.on(event, (payload, callback) => {
        const reply = typeof callback === 'function' ? callback : () => {};
        const data = payload && typeof payload === 'object' ? payload : {};
        try {
          handler(data, reply);
        } catch (error) {
          console.error(`"${event}" işlenirken hata oluştu:`, error);
          reply({ ok: false, error: 'Bir şeyler ters gitti, tekrar dene.' });
        }
      });
    };

    on('createRoom', (data, reply) => {
      if (socket.data.code) return reply({ ok: false, error: 'Zaten bir odadasın.' });
      const name = cleanName(data.name);
      if (!name) return reply({ ok: false, error: 'Önce adını yaz.' });
      if (roomCreations.blocked(socket.data.ip)) {
        return reply({ ok: false, error: 'Kısa sürede çok fazla oda açtın. Biraz bekleyip tekrar dene.' });
      }
      roomCreations.hit(socket.data.ip);

      const player = newPlayer(name, cleanAvatar(data.avatar), cleanSeen(data.seen));
      const room = {
        code: generateCode(),
        phase: 'lobby',
        mode: 'normal',
        questionCount: config.roundsPerGame,
        locked: false,
        banned: new Set(),
        customQuestions: [],
        hostId: player.id,
        players: new Map([[player.id, player]]),
        deck: [],
        round: 0,
        votes: new Map(),
        results: null,
        lastVotedCount: 0,
        lastAgreed: false,
        match: { agreed: 0, total: 0 },
        deadline: 0,
        duel: null,
        duelCounts: new Map(),
        awards: [],
        seen: {},
        questionTimer: null,
        emptyTimer: null,
      };
      rooms.set(room.code, room);
      bindSocket(socket, room, player);
      return reply(sessionReply(room, player));
    });

    on('joinRoom', (data, reply) => {
      if (socket.data.code) return reply({ ok: false, error: 'Zaten bir odadasın.' });
      socket.data.joinAttempts += 1;
      if (socket.data.joinAttempts > MAX_JOIN_ATTEMPTS_PER_SOCKET) {
        return reply({ ok: false, error: 'Çok fazla deneme yaptın, sayfayı yenile.' });
      }

      const name = cleanName(data.name);
      if (!name) return reply({ ok: false, error: 'Önce adını yaz.' });

      if (failedJoins.blocked(socket.data.ip)) {
        return reply({ ok: false, error: 'Çok fazla yanlış kod denendi. Birkaç dakika sonra tekrar dene.' });
      }
      const code = typeof data.code === 'string' ? data.code.trim() : '';
      const room = rooms.get(code);
      if (!room) {
        failedJoins.hit(socket.data.ip);
        return reply({ ok: false, error: 'Bu kodla bir oda bulunamadı.' });
      }
      if (room.banned.has(nameKey(name))) {
        return reply({ ok: false, error: 'Oda kurucusu seni bu odadan çıkardı.' });
      }

      const existing = [...room.players.values()].find((p) => nameKey(p.name) === nameKey(name));
      if (existing) {
        if (existing.connected) return reply({ ok: false, error: 'Bu isim odada kullanılıyor.' });
        // Düşen oyuncu aynı isimle geri dönüyor. Oyu gizli kalsın diye myVote gönderilmez.
        existing.token = crypto.randomBytes(24).toString('hex');
        existing.avatar = cleanAvatar(data.avatar) ?? existing.avatar;
        if (data.seen) existing.seen = cleanSeen(data.seen);
        bindSocket(socket, room, existing);
        reply(sessionReply(room, existing));
        return broadcast(room);
      }

      if (room.phase !== 'lobby') return reply({ ok: false, error: 'Bu odada oyun çoktan başladı.' });
      if (room.locked) return reply({ ok: false, error: 'Bu oda kilitli, yeni oyuncu alınmıyor.' });
      if (room.players.size >= config.maxPlayers) return reply({ ok: false, error: 'Bu oda dolu.' });

      const player = newPlayer(name, cleanAvatar(data.avatar), cleanSeen(data.seen));
      room.players.set(player.id, player);
      bindSocket(socket, room, player);
      reply(sessionReply(room, player));
      return broadcast(room);
    });

    on('resume', (data, reply) => {
      if (socket.data.code) return reply({ ok: false, error: 'Zaten bir odadasın.' });
      const room = rooms.get(data.code);
      const player = room && typeof data.token === 'string'
        ? [...room.players.values()].find((p) => p.token === data.token)
        : null;
      if (!player) return reply({ ok: false, error: 'Bu oda artık yok.' });

      bindSocket(socket, room, player);
      // Oy, yalnızca tokena sahip olan asıl cihaza geri gösterilir.
      reply(sessionReply(room, player, { myVote: room.votes.get(player.id) ?? null }));
      return broadcast(room);
    });

    on('setAvatar', (data, reply) => {
      const context = currentContext(socket);
      if (!context) return reply({ ok: false, error: 'Önce bir odaya gir.' });
      const avatar = cleanAvatar(data.avatar);
      if (!avatar) return reply({ ok: false, error: 'Karakter kaydedilemedi.' });
      context.player.avatar = avatar;
      reply({ ok: true });
      return broadcast(context.room);
    });

    on('leaveRoom', (_data, reply) => {
      const context = currentContext(socket);
      if (!context) return reply({ ok: true });
      socket.leave(context.room.code);
      socket.data.code = null;
      socket.data.playerId = null;
      removePlayer(context.room, context.player);
      return reply({ ok: true });
    });

    // Kurucu, bekleme odasında birini odadan atabilir; atılan aynı isimle geri giremez.
    on('kickPlayer', (data, reply) => {
      const context = hostContext(socket);
      if (!context || context.room.phase !== 'lobby') {
        return reply({ ok: false, error: 'Oyuncuları sadece oda kurucusu bekleme odasında çıkarabilir.' });
      }
      const { room, player: host } = context;
      const target = room.players.get(data.playerId);
      if (!target || target.id === host.id) return reply({ ok: false, error: 'Geçersiz oyuncu.' });

      room.banned.add(nameKey(target.name));
      const targetSocket = target.socketId ? io.sockets.sockets.get(target.socketId) : null;
      if (targetSocket) {
        targetSocket.leave(room.code);
        targetSocket.data.code = null;
        targetSocket.data.playerId = null;
        targetSocket.emit('kicked');
      }
      removePlayer(room, target);
      return reply({ ok: true });
    });

    on('setLocked', (data, reply) => {
      const context = hostContext(socket);
      if (!context) return reply({ ok: false, error: 'Odayı sadece oda kurucusu kilitleyebilir.' });
      context.room.locked = Boolean(data.locked);
      broadcast(context.room);
      return reply({ ok: true });
    });

    on('startGame', (data, reply) => {
      const context = hostContext(socket);
      if (!context) return reply({ ok: false, error: 'Oyunu sadece oda kurucusu başlatabilir.' });
      const { room } = context;
      if (room.phase !== 'lobby') return reply({ ok: false, error: 'Oyun zaten başladı.' });
      const online = connectedPlayers(room).length;
      if (PAIR_MODES.has(room.mode) && online !== PAIR_PLAYERS) {
        return reply({ ok: false, error: `${PAIR_LABELS[room.mode]} modu sadece 2 kişiyle oynanır.` });
      }
      if (online < modeMinPlayers(room.mode)) {
        return reply({ ok: false, error: `Başlamak için en az ${modeMinPlayers(room.mode)} kişi gerekiyor.` });
      }
      if (room.mode === 'ozel' && room.customQuestions.length < config.minCustomQuestions) {
        return reply({ ok: false, error: `Başlamak için en az ${config.minCustomQuestions} soru ekleyin.` });
      }
      const bank = room.mode === 'ozel'
        ? room.customQuestions.map((question) => question.text)
        : config.questionSets[room.mode];

      // Görülen sorular dört yerden birleşir: bu oda, aynı isimlerle oynayan grup,
      // kurucunun ve odadaki herkesin tarayıcısının hatırladıkları. Tarayıcıdakiler
      // sunucu uyuyup yeniden başlasa da kalır; böylece arka arkaya oyunlarda soru tekrar etmez.
      const seen = new Set(room.seen[room.mode] ?? []);
      const groupKey = room.mode === 'ozel' ? null : `${room.mode}|${connectedPlayers(room)
        .map((player) => nameKey(player.name)).sort().join('|')}`;
      for (const question of groupHistory.get(groupKey) ?? []) seen.add(question);
      if (room.mode !== 'ozel') {
        // Listeler soru kimliği (yeni tarayıcılar) ya da tam metin (eski sürüm) içerebilir.
        const known = new Map();
        for (const question of bank) {
          known.set(question, question);
          known.set(questionId(question), question);
        }
        const lists = connectedPlayers(room).map((player) => player.seen?.[room.mode] ?? []);
        if (Array.isArray(data.seen)) lists.push(data.seen.slice(-MAX_SEEN_FROM_CLIENT));
        for (const list of lists) {
          for (const item of list) if (known.has(item)) seen.add(known.get(item));
        }
      }

      room.deck = pickDeck(bank, seen, Math.min(room.questionCount, bank.length));
      room.seen[room.mode] = seen;
      if (groupKey) {
        groupHistory.delete(groupKey);
        groupHistory.set(groupKey, seen);
        if (groupHistory.size > MAX_GROUP_HISTORY) groupHistory.delete(groupHistory.keys().next().value);
      }

      room.round = 0;
      room.awards = [];
      room.match = { agreed: 0, total: 0 };
      room.couple = PAIR_MODES.has(room.mode) ? connectedPlayers(room).map((player) => player.id) : null;
      room.duelCounts = new Map();
      startQuestion(room);
      return reply({ ok: true });
    });

    on('setMode', (data, reply) => {
      const context = hostContext(socket);
      if (!context || context.room.phase !== 'lobby') {
        return reply({ ok: false, error: 'Modu sadece oda kurucusu seçebilir.' });
      }
      if (!MODES.includes(data.mode)) return reply({ ok: false, error: 'Geçersiz mod.' });
      context.room.mode = data.mode;
      broadcast(context.room);
      return reply({ ok: true });
    });

    on('setQuestionCount', (data, reply) => {
      const context = hostContext(socket);
      if (!context || context.room.phase !== 'lobby') {
        return reply({ ok: false, error: 'Soru sayısını sadece oda kurucusu seçebilir.' });
      }
      if (!QUESTION_COUNTS.includes(data.count)) return reply({ ok: false, error: 'Geçersiz soru sayısı.' });
      context.room.questionCount = data.count;
      broadcast(context.room);
      return reply({ ok: true });
    });

    on('addQuestion', (data, reply) => {
      const context = currentContext(socket);
      if (!context || context.room.phase !== 'lobby' || context.room.mode !== 'ozel') {
        return reply({ ok: false, error: 'Şu anda soru eklenemiyor.' });
      }
      const { room } = context;
      const text = cleanText(data.text, MAX_QUESTION_LENGTH);
      if (!text) return reply({ ok: false, error: 'Önce soruyu yaz.' });
      if (room.customQuestions.length >= config.maxCustomQuestions) {
        return reply({ ok: false, error: `En fazla ${config.maxCustomQuestions} soru eklenebilir.` });
      }
      if (room.customQuestions.some((question) => nameKey(question.text) === nameKey(text))) {
        return reply({ ok: false, error: 'Bu soru zaten eklendi.' });
      }
      room.customQuestions.push({ id: crypto.randomUUID(), text });
      broadcast(room);
      return reply({ ok: true });
    });

    on('removeQuestion', (data, reply) => {
      const context = hostContext(socket);
      if (!context || context.room.phase !== 'lobby') {
        return reply({ ok: false, error: 'Soruları sadece oda kurucusu silebilir.' });
      }
      const { room } = context;
      room.customQuestions = room.customQuestions.filter((question) => question.id !== data.id);
      broadcast(room);
      return reply({ ok: true });
    });

    on('vote', (data, reply) => {
      const context = currentContext(socket);
      if (!context || context.room.phase !== 'question') {
        return reply({ ok: false, error: 'Şu anda oy verilemiyor.' });
      }
      const { room, player } = context;
      if (room.votes.has(player.id)) return reply({ ok: false, error: 'Bu soruda zaten oy verdin.' });
      const validTarget = CHOICE_MODES.has(room.mode)
        ? data.targetId === 'a' || data.targetId === 'b'
        : room.players.has(data.targetId) && (!room.duel || room.duel.includes(data.targetId));
      if (!validTarget) {
        return reply({ ok: false, error: 'Geçersiz seçim.' });
      }

      room.votes.set(player.id, data.targetId);
      reply({ ok: true });
      broadcast(room);
      return endQuestionIfEveryoneVoted(room);
    });

    on('nextQuestion', (_data, reply) => {
      const context = hostContext(socket);
      if (!context || context.room.phase !== 'results') {
        return reply({ ok: false, error: 'Bunu sadece oda kurucusu yapabilir.' });
      }
      const { room } = context;
      if (room.round < room.deck.length) {
        startQuestion(room);
      } else {
        room.phase = 'finished';
        broadcast(room);
      }
      return reply({ ok: true });
    });

    on('playAgain', (_data, reply) => {
      const context = hostContext(socket);
      if (!context || context.room.phase !== 'finished') {
        return reply({ ok: false, error: 'Bunu sadece oda kurucusu yapabilir.' });
      }
      resetToLobby(context.room);
      return reply({ ok: true });
    });

    // Kurucu oyunu istediği an bitirip herkesi bekleme odasına döndürebilir.
    on('endGame', (_data, reply) => {
      const context = hostContext(socket);
      if (!context) return reply({ ok: false, error: 'Oyunu sadece oda kurucusu bitirebilir.' });
      if (context.room.phase === 'lobby') return reply({ ok: false, error: 'Oyun zaten başlamadı.' });
      resetToLobby(context.room);
      return reply({ ok: true });
    });

    socket.on('disconnect', () => {
      const context = currentContext(socket);
      if (!context || context.player.socketId !== socket.id) return;
      const { room, player } = context;

      player.connected = false;
      player.socketId = null;
      assignHostIfNeeded(room);

      if (room.phase === 'lobby') {
        player.removalTimer = setTimeout(() => removePlayer(room, player), config.lobbyGraceMs);
        player.removalTimer.unref?.();
      }
      if (connectedPlayers(room).length === 0) {
        room.emptyTimer = setTimeout(() => deleteRoom(room), config.emptyRoomMs);
        room.emptyTimer.unref?.();
      }
      broadcast(room);
      endQuestionIfEveryoneVoted(room);
    });
  });

  return { app, httpServer, io, rooms };
}

function localAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((address) => address && address.family === 'IPv4' && !address.internal)
    .map((address) => address.address);
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const { httpServer } = createGameServer();
  httpServer.listen(port, () => {
    console.log(`Oyun hazır: http://localhost:${port}`);
    for (const address of localAddresses()) {
      console.log(`Aynı Wi-Fi'daki telefonlar için: http://${address}:${port}`);
    }
  });
}

module.exports = { createGameServer, calculateResults, cleanName, questionId };
