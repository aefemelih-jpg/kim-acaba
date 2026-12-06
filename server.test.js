const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { io: connect } = require('socket.io-client');
const { calculateResults, cleanName, createGameServer, questionId } = require('./server');

let game;
let url;
const openSockets = [];

before(async () => {
  game = createGameServer({
    questionSeconds: 1,
    roundsPerGame: 2,
    failedJoinLimit: 1000,
    createRoomLimit: 1000,
    questionSets: {
      normal: ['Soru A', 'Soru B', 'Soru C'],
      kaos: ['Kaos A', 'Kaos B', 'Kaos C'],
      ask: ['Aşk A', 'Aşk B', 'Aşk C', 'Aşk D', 'Aşk E', 'Aşk F'],
      duello: ['Düello A', 'Düello B', 'Düello C'],
      cift: ['Çift A', 'Çift B', 'Çift C'],
      dostluk: ['Dost A', 'Dost B'],
      benhic: ['Hiç A yaptın mı?', 'Hiç B yaptın mı?'],
      bumu: ['🍕 Pizza | 🍔 Hamburger', 'Ömür boyu:: ☀️ Yaz | ❄️ Kış'],
    },
  });
  await new Promise((resolve) => game.httpServer.listen(0, resolve));
  url = `http://localhost:${game.httpServer.address().port}`;
});

after(async () => {
  for (const socket of openSockets) socket.disconnect();
  await game.io.close();
});

function client() {
  const socket = connect(url, { transports: ['websocket'], reconnection: false, forceNew: true });
  socket.received = [];
  socket.onAny((event, ...args) => socket.received.push({ event, args }));
  openSockets.push(socket);
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

const send = (socket, event, payload = {}) => socket.timeout(2000).emitWithAck(event, payload);

function waitForState(socket, predicate) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Beklenen durum gelmedi')), 3000);
    const listener = (state) => {
      if (!predicate(state)) return;
      clearTimeout(timer);
      socket.off('state', listener);
      resolve(state);
    };
    socket.on('state', listener);
  });
}

async function fullRoom(names = ['Ali', 'Ayşe', 'Can', 'Deniz']) {
  const sockets = [];
  const replies = [];
  const host = await client();
  const created = await send(host, 'createRoom', { name: names[0] });
  assert.equal(created.ok, true);
  sockets.push(host);
  replies.push(created);
  for (const name of names.slice(1)) {
    const socket = await client();
    const joined = await send(socket, 'joinRoom', { code: created.code, name });
    assert.equal(joined.ok, true);
    sockets.push(socket);
    replies.push(joined);
  }
  return { sockets, replies, code: created.code };
}

test('yüzdelerin toplamı her zaman 100 olur', () => {
  const players = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
  const results = calculateResults(players, new Map([['x', 'a'], ['y', 'b'], ['z', 'c']]));
  assert.equal(results.reduce((sum, row) => sum + row.percent, 0), 100);
  assert.deepEqual(results.map((row) => row.percent).sort(), [33, 33, 34]);
  assert.deepEqual(calculateResults(players, new Map()).map((row) => row.percent), [0, 0, 0]);
});

test('isimler temizlenir ve kısaltılır', () => {
  assert.equal(cleanName('  Ayşe\u0000   Nur '), 'Ayşe Nur');
  assert.equal(Array.from(cleanName('x'.repeat(50))).length, 16);
  assert.equal(cleanName(42), '');
});

test('oda kurulur, kodla katılınır ve aynı isim reddedilir', async () => {
  const { code, sockets } = await fullRoom(['Ali', 'Ayşe']);
  assert.match(code, /^[0-9]{4}$/);

  const other = await client();
  const duplicate = await send(other, 'joinRoom', { code, name: 'AYŞE' });
  assert.equal(duplicate.ok, false);
  const wrong = await send(other, 'joinRoom', { code: '????', name: 'Ece' });
  assert.equal(wrong.ok, false);

  const started = await send(sockets[0], 'startGame');
  assert.equal(started.ok, false, '4 kişiden azken oyun başlamamalı');
});

test('oyunu sadece kurucu başlatır ve başlayan odaya yeni kişi giremez', async () => {
  const { code, sockets } = await fullRoom();
  assert.equal((await send(sockets[1], 'startGame')).ok, false);
  assert.equal((await send(sockets[0], 'startGame')).ok, true);

  const late = await client();
  assert.equal((await send(late, 'joinRoom', { code, name: 'Geç Kalan' })).ok, false);
});

test('herkes oy verince yüzdeler gelir ve kimin kimi seçtiği hiç paylaşılmaz', async () => {
  const { sockets, replies } = await fullRoom();
  const [ali, ayse, can, deniz] = replies.map((reply) => reply.playerId);
  const resultsReady = waitForState(sockets[3], (state) => state.phase === 'results');
  const questionReady = waitForState(sockets[0], (state) => state.phase === 'question');

  await send(sockets[0], 'startGame');
  const question = await questionReady;
  assert.equal(question.players.length, 4);

  await send(sockets[0], 'vote', { targetId: can });
  assert.equal((await send(sockets[0], 'vote', { targetId: ali })).ok, false, 'ikinci oy reddedilmeli');
  assert.equal((await send(sockets[1], 'vote', { targetId: 'yok' })).ok, false, 'geçersiz oy reddedilmeli');
  await send(sockets[1], 'vote', { targetId: can });
  await send(sockets[2], 'vote', { targetId: ali });
  await send(sockets[3], 'vote', { targetId: can });

  const results = await resultsReady;
  assert.deepEqual(
    results.results.map(({ id, percent }) => [id, percent]),
    [[can, 75], [ali, 25], [ayse, 0], [deniz, 0]],
  );

  for (const socket of sockets) {
    for (const { args } of socket.received) {
      const text = JSON.stringify(args);
      assert.equal(/"(votes|voter|voters|targetId|token)"/.test(text), false, text);
      for (const reply of replies) assert.equal(text.includes(reply.token), false);
    }
  }
  const room = game.rooms.get(replies[0].code);
  assert.equal(room.votes.size, 0, 'oylar sonuçtan sonra sunucudan silinmeli');
});

test('süre dolunca oy verilmese de sonuç ekranına geçilir ve oyun tamamlanır', async () => {
  const { sockets } = await fullRoom();
  const first = waitForState(sockets[0], (state) => state.phase === 'results' && state.round === 1);
  await send(sockets[0], 'startGame');
  const results = await first;
  assert.equal(results.votedCount, 0);
  assert.ok(results.results.every((row) => row.percent === 0));

  assert.equal((await send(sockets[1], 'nextQuestion')).ok, false, 'sadece kurucu ilerletebilir');
  const second = waitForState(sockets[0], (state) => state.phase === 'results' && state.round === 2);
  await send(sockets[0], 'nextQuestion');
  await second;

  const finished = waitForState(sockets[2], (state) => state.phase === 'finished');
  await send(sockets[0], 'nextQuestion');
  await finished;

  const lobby = waitForState(sockets[2], (state) => state.phase === 'lobby');
  await send(sockets[0], 'playAgain');
  assert.equal((await lobby).round, 0);
});

test('düşen oyuncu tokenla oyununu geri alır, isimle dönerse oyu gösterilmez', async () => {
  const { code, sockets, replies } = await fullRoom();
  const questionReady = waitForState(sockets[0], (state) => state.phase === 'question');
  await send(sockets[0], 'startGame');
  await questionReady;
  await send(sockets[1], 'vote', { targetId: replies[2].playerId });

  sockets[1].disconnect();
  const resumedSocket = await client();
  const resumed = await send(resumedSocket, 'resume', { code, token: replies[1].token });
  assert.equal(resumed.ok, true);
  assert.equal(resumed.hasVoted, true);
  assert.equal(resumed.myVote, replies[2].playerId);

  resumedSocket.disconnect();
  await new Promise((resolve) => setTimeout(resolve, 50));
  const nameSocket = await client();
  const byName = await send(nameSocket, 'joinRoom', { code, name: 'Ayşe' });
  assert.equal(byName.ok, true);
  assert.equal(byName.hasVoted, true);
  assert.equal(byName.myVote, null);

  const stale = await client();
  assert.equal((await send(stale, 'resume', { code, token: replies[1].token })).ok, false, 'eski token geçersiz olmalı');
});

test('kurucu düşerse kuruculuk bağlı bir oyuncuya geçer', async () => {
  const { sockets, replies } = await fullRoom();
  const changed = waitForState(sockets[1], (state) => state.hostId !== replies[0].playerId);
  sockets[0].disconnect();
  assert.equal((await changed).hostId, replies[1].playerId);
  assert.equal((await send(sockets[1], 'startGame')).ok, false, 'bağlı kişi 4ten az');
});

test('modu sadece kurucu seçer ve kaos modunda kaos soruları gelir', async () => {
  const { sockets } = await fullRoom();
  assert.equal((await send(sockets[1], 'setMode', { mode: 'kaos' })).ok, false);
  assert.equal((await send(sockets[0], 'setMode', { mode: 'yok' })).ok, false);

  const modeSet = waitForState(sockets[1], (state) => state.mode === 'kaos');
  assert.equal((await send(sockets[0], 'setMode', { mode: 'kaos' })).ok, true);
  await modeSet;

  const question = waitForState(sockets[1], (state) => state.phase === 'question');
  await send(sockets[0], 'startGame');
  const state = await question;
  assert.match(state.question, /^Kaos /);
  assert.equal(state.totalRounds, 2);
  assert.equal((await send(sockets[0], 'setMode', { mode: 'normal' })).ok, false, 'oyun sürerken mod değişmez');
});

test('özel modda herkes soru ekler, sadece kurucu siler ve tur sınırı kadar soru sorulur', async () => {
  const { sockets } = await fullRoom();
  assert.equal((await send(sockets[1], 'addQuestion', { text: 'Erken soru?' })).ok, false, 'normal modda eklenemez');
  await send(sockets[0], 'setMode', { mode: 'ozel' });

  assert.equal((await send(sockets[1], 'addQuestion', { text: '   ' })).ok, false);
  assert.equal((await send(sockets[1], 'addQuestion', { text: 'Birinci soru?' })).ok, true);
  assert.equal((await send(sockets[2], 'addQuestion', { text: 'BİRİNCİ SORU?' })).ok, false, 'aynı soru eklenemez');
  assert.equal((await send(sockets[0], 'startGame')).ok, false, 'en az 3 soru gerekir');

  const listed = waitForState(sockets[3], (state) => state.customQuestions?.length === 4);
  await send(sockets[2], 'addQuestion', { text: 'İkinci soru?' });
  await send(sockets[3], 'addQuestion', { text: 'Üçüncü soru?' });
  await send(sockets[0], 'addQuestion', { text: 'Silinecek soru?' });
  const { customQuestions } = await listed;
  for (const question of customQuestions) {
    assert.deepEqual(Object.keys(question).sort(), ['id', 'text'], 'soruyu yazan kişi paylaşılmamalı');
  }

  const target = customQuestions.find((question) => question.text === 'Silinecek soru?');
  assert.equal((await send(sockets[1], 'removeQuestion', { id: target.id })).ok, false);
  const removed = waitForState(sockets[1], (state) => state.customQuestions?.length === 3);
  assert.equal((await send(sockets[0], 'removeQuestion', { id: target.id })).ok, true);
  await removed;

  const started = waitForState(sockets[1], (state) => state.phase === 'question');
  await send(sockets[0], 'startGame');
  const state = await started;
  assert.equal(state.totalRounds, 2, 'eklenen soru sayısı fazla olsa da tur sınırı kadar soru sorulmalı');
  assert.match(state.question, /(Birinci|İkinci|Üçüncü) soru\?/);
  assert.equal((await send(sockets[1], 'addQuestion', { text: 'Geç soru?' })).ok, false);
});

test('özel soru sınırı aşılamaz ve uzun soru kısaltılır', async () => {
  const { sockets, code } = await fullRoom(['Ali']);
  await send(sockets[0], 'setMode', { mode: 'ozel' });
  for (let i = 0; i < 30; i += 1) {
    assert.equal((await send(sockets[0], 'addQuestion', { text: `Soru ${i} ${'x'.repeat(200)}` })).ok, true);
  }
  assert.equal((await send(sockets[0], 'addQuestion', { text: 'Fazladan' })).ok, false);
  const room = game.rooms.get(code);
  assert.equal(room.customQuestions.length, 30);
  assert.ok(room.customQuestions.every((question) => Array.from(question.text).length <= 120));
});

test('düello modunda sadece iki kişi seçilebilir ve sonuçta sadece onlar görünür', async () => {
  const { sockets, replies } = await fullRoom();
  await send(sockets[0], 'setMode', { mode: 'duello' });
  const questionReady = waitForState(sockets[0], (state) => state.phase === 'question');
  await send(sockets[0], 'startGame');
  const question = await questionReady;

  assert.equal(question.duel.length, 2);
  assert.match(question.question, /^Düello /);
  const outsider = replies.map((reply) => reply.playerId).find((id) => !question.duel.includes(id));
  assert.equal((await send(sockets[0], 'vote', { targetId: outsider })).ok, false, 'düellocu olmayan seçilemez');

  const resultsReady = waitForState(sockets[0], (state) => state.phase === 'results');
  for (const socket of sockets) await send(socket, 'vote', { targetId: question.duel[0] });
  const results = await resultsReady;
  assert.deepEqual(results.results.map((row) => [row.id, row.percent]), [[question.duel[0], 100], [question.duel[1], 0]]);
});

test('oyun sonunda ödüller ve gecenin yıldızı gelir', async () => {
  const { sockets, replies } = await fullRoom();
  const can = replies[2].playerId;
  for (let round = 1; round <= 2; round += 1) {
    const questionReady = waitForState(sockets[0], (state) => state.phase === 'question' && state.round === round);
    await send(sockets[0], round === 1 ? 'startGame' : 'nextQuestion');
    await questionReady;
    const resultsReady = waitForState(sockets[0], (state) => state.phase === 'results' && state.round === round);
    for (const socket of sockets) await send(socket, 'vote', { targetId: can });
    await resultsReady;
  }
  const finished = waitForState(sockets[1], (state) => state.phase === 'finished');
  await send(sockets[0], 'nextQuestion');
  const state = await finished;
  assert.equal(state.awards.length, 2);
  assert.ok(state.awards.every((award) => award.winners[0].name === 'Can' && award.percent === 100));
  assert.deepEqual(state.star, { names: ['Can'], wins: 2 });
});

test('aynı grup tekrar oynayınca sorular soru hazinesi bitene kadar tekrar etmez', async () => {
  const names = ['Ece', 'Fatih', 'Gül', 'Hakan'];
  const asked = [];
  for (let game = 0; game < 3; game += 1) {
    const { sockets } = await fullRoom(names);
    await send(sockets[0], 'setMode', { mode: 'ask' });
    for (let round = 1; round <= 2; round += 1) {
      const questionReady = waitForState(sockets[0], (state) => state.phase === 'question' && state.round === round);
      await send(sockets[0], round === 1 ? 'startGame' : 'nextQuestion');
      asked.push((await questionReady).question);
      await waitForState(sockets[0], (state) => state.phase === 'results' && state.round === round);
    }
    for (const socket of sockets) socket.disconnect();
  }
  assert.equal(new Set(asked).size, 6, `6 sorunun hepsi bir kez sorulmalı: ${asked.join(', ')}`);
});

test('kurucunun tarayıcısının hatırladığı sorular yeni odada da tekrar gelmez', async () => {
  const { sockets } = await fullRoom(['Ilgın', 'Jale', 'Kaan', 'Lale']);
  await send(sockets[0], 'setMode', { mode: 'ask' });
  const questionReady = waitForState(sockets[0], (state) => state.phase === 'question');
  await send(sockets[0], 'startGame', { seen: ['Aşk A', 'Aşk B', 'Aşk C', 'Aşk D', 'olmayan soru', 42] });
  const state = await questionReady;
  assert.ok(['Aşk E', 'Aşk F'].includes(state.question));
});

test('oyun sürerken oyuncu çıkabilir, kurucu oyunu bitirip bekleme odasına döner', async () => {
  const { sockets, replies, code } = await fullRoom(['Mert', 'Nil', 'Oya', 'Pelin']);
  const questionReady = waitForState(sockets[0], (state) => state.phase === 'question');
  await send(sockets[0], 'startGame');
  await questionReady;

  // Nil, Oya'ya oy verip çıkar; Oya'ya verilen oylar da çıkan da sayılmaz.
  await send(sockets[1], 'vote', { targetId: replies[2].playerId });
  const shrunk = waitForState(sockets[0], (state) => state.players.length === 3);
  assert.equal((await send(sockets[1], 'leaveRoom')).ok, true);
  await shrunk;
  assert.equal(game.rooms.get(code).votes.size, 0);
  assert.equal((await send(sockets[1], 'joinRoom', { code, name: 'Başka' })).ok, false, 'başlamış oyuna girilemez');

  assert.equal((await send(sockets[2], 'endGame')).ok, false, 'sadece kurucu bitirebilir');
  const lobby = waitForState(sockets[2], (state) => state.phase === 'lobby');
  assert.equal((await send(sockets[0], 'endGame')).ok, true);
  const state = await lobby;
  assert.equal(state.round, 0);
  assert.equal(state.players.length, 3);
});

test('ödüller yüzdeye göre çoktan aza sıralanır', async () => {
  const { sockets, replies } = await fullRoom(['Rana', 'Sena', 'Tuna', 'Umut']);
  const ids = replies.map((reply) => reply.playerId);
  const plans = [[ids[0], ids[1], ids[2], ids[3]], [ids[1], ids[1], ids[1], ids[1]]];
  for (const [index, plan] of plans.entries()) {
    const round = index + 1;
    const questionReady = waitForState(sockets[0], (state) => state.phase === 'question' && state.round === round);
    await send(sockets[0], round === 1 ? 'startGame' : 'nextQuestion');
    await questionReady;
    const resultsReady = waitForState(sockets[0], (state) => state.phase === 'results' && state.round === round);
    for (const [i, socket] of sockets.entries()) await send(socket, 'vote', { targetId: plan[i] });
    await resultsReady;
  }
  const finished = waitForState(sockets[0], (state) => state.phase === 'finished');
  await send(sockets[0], 'nextQuestion');
  const { awards } = await finished;
  assert.deepEqual(awards.map((award) => award.percent), [100, 25]);
});

test('kurucu oyuncuyu atar, atılan aynı isimle geri giremez', async () => {
  const { sockets, replies, code } = await fullRoom(['Vedat', 'Yeliz', 'Zafer', 'Ahu']);
  const target = replies[3].playerId;
  assert.equal((await send(sockets[1], 'kickPlayer', { playerId: target })).ok, false, 'sadece kurucu atabilir');
  assert.equal((await send(sockets[0], 'kickPlayer', { playerId: replies[0].playerId })).ok, false, 'kendini atamaz');

  const kicked = new Promise((resolve) => sockets[3].once('kicked', resolve));
  const shrunk = waitForState(sockets[1], (state) => state.players.length === 3);
  assert.equal((await send(sockets[0], 'kickPlayer', { playerId: target })).ok, true);
  await kicked;
  await shrunk;

  const again = await client();
  assert.equal((await send(again, 'joinRoom', { code, name: 'AHU' })).ok, false);
  assert.equal((await send(again, 'joinRoom', { code, name: 'Başka Biri' })).ok, true);
});

test('kurucu soru sayısını 10, 15 veya 20 seçer ve o kadar soru sorulur', async () => {
  const { sockets } = await fullRoom(['Fikret', 'Gizem', 'Halil', 'İpek']);
  assert.equal((await send(sockets[1], 'setQuestionCount', { count: 15 })).ok, false, 'sadece kurucu seçer');
  assert.equal((await send(sockets[0], 'setQuestionCount', { count: 12 })).ok, false, 'sadece 10/15/20');
  const changed = waitForState(sockets[1], (state) => state.questionCount === 15);
  assert.equal((await send(sockets[0], 'setQuestionCount', { count: 15 })).ok, true);
  await changed;

  // Test soru hazinesinde 3 soru var; 15 seçilse de hazinedeki kadar sorulur.
  const started = waitForState(sockets[1], (state) => state.phase === 'question');
  await send(sockets[0], 'startGame');
  assert.equal((await started).totalRounds, 3);
});

test('kilitli odaya yeni kimse giremez, kilit açılınca girilir', async () => {
  const { sockets, code } = await fullRoom(['Bora', 'Cem']);
  assert.equal((await send(sockets[1], 'setLocked', { locked: true })).ok, false);
  const locked = waitForState(sockets[1], (state) => state.locked === true);
  await send(sockets[0], 'setLocked', { locked: true });
  await locked;

  const outsider = await client();
  assert.equal((await send(outsider, 'joinRoom', { code, name: 'Dışarıdan' })).ok, false);
  await send(sockets[0], 'setLocked', { locked: false });
  assert.equal((await send(outsider, 'joinRoom', { code, name: 'Dışarıdan' })).ok, true);
});

test('aynı adresten çok fazla yanlış kod ve oda açma engellenir', async () => {
  const strict = createGameServer({ failedJoinLimit: 3, createRoomLimit: 2 });
  await new Promise((resolve) => strict.httpServer.listen(0, resolve));
  const strictUrl = `http://localhost:${strict.httpServer.address().port}`;
  const connectStrict = () => new Promise((resolve) => {
    const socket = connect(strictUrl, { transports: ['websocket'], reconnection: false, forceNew: true });
    openSockets.push(socket);
    socket.once('connect', () => resolve(socket));
  });
  try {
    const guesser = await connectStrict();
    for (const code of ['0001', '0002', '0003']) {
      assert.equal((await send(guesser, 'joinRoom', { code, name: 'Tahminci' })).ok, false);
    }
    // Yeni bağlantı açsa bile aynı adresten engellenir; doğru kodu bilse de.
    const host = await connectStrict();
    const created = await send(host, 'createRoom', { name: 'Kurucu' });
    const second = await connectStrict();
    const blocked = await send(second, 'joinRoom', { code: created.code, name: 'Tahminci' });
    assert.equal(blocked.ok, false);
    assert.match(blocked.error, /Çok fazla yanlış kod/);

    const spammer = await connectStrict();
    assert.equal((await send(spammer, 'createRoom', { name: 'Spam' })).ok, true);
    const third = await connectStrict();
    const tooMany = await send(third, 'createRoom', { name: 'Spam' });
    assert.equal(tooMany.ok, false, '10 dakikada en fazla 2 oda (testte)');
  } finally {
    await strict.io.close();
  }
});

test('ana sayfa ve istemci kütüphanesi sunulur', async () => {
  const page = await fetch(url);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Acaba Kim/);
  assert.ok(html.includes(`content="${url}/onizleme.png"`), 'önizleme resmi tam adresle verilmeli');
  assert.ok(!html.includes('__SITE_URL__'));
  assert.equal((await fetch(`${url}/onizleme.png`)).status, 200);
  assert.equal((await fetch(`${url}/socket.io/socket.io.js`)).status, 200);
  assert.match(await (await fetch(`${url}/robots.txt`)).text(), /Sitemap: https:\/\/acabakim\.com\/sitemap\.xml/);
  assert.match(await (await fetch(`${url}/sitemap.xml`)).text(), /<loc>https:\/\/acabakim\.com\/<\/loc>/);
});

test('eski Render adresinden açılınca önizleme ve asıl adres acabakim.com olur', async () => {
  const html = await new Promise((resolve, reject) => {
    const req = require('node:http').get(url, { headers: { host: 'kim-acaba.onrender.com' } }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve(body));
    });
    req.on('error', reject);
  });
  assert.ok(html.includes('content="https://acabakim.com/onizleme.png"'));
  assert.ok(html.includes('<link rel="canonical" href="https://acabakim.com/">'));
  assert.ok(!html.includes('onrender.com'));
});

test('oyuncu karakterini seçer, değiştirir ve geçersiz karakter reddedilir', async () => {
  const host = await client();
  const created = await send(host, 'createRoom', { name: 'Ali', avatar: 12 });
  assert.equal(created.state.players[0].avatar, 12);

  const guest = await client();
  const joined = await send(guest, 'joinRoom', { code: created.code, name: 'Ayşe', avatar: '<script>' });
  assert.equal(joined.ok, true);
  assert.equal(joined.state.players[1].avatar, null, 'geçersiz karakter saklanmamalı');

  const changed = waitForState(host, (state) => state.players[1].avatar === 27);
  assert.equal((await send(guest, 'setAvatar', { avatar: 27 })).ok, true);
  await changed;
  assert.equal((await send(guest, 'setAvatar', { avatar: 999 })).ok, false);
});

test('odadaki herkesin tarayıcısının hatırladığı sorular tekrar gelmez', async () => {
  const host = await client();
  const created = await send(host, 'createRoom', { name: 'Mert' });
  const guest = await client();
  await send(guest, 'joinRoom', { code: created.code, name: 'Nil', seen: { ask: ['Aşk A', 'Aşk B', 'Aşk C'], normal: 'bozuk' } });
  for (const name of ['Oya', 'Pelin']) {
    const other = await client();
    await send(other, 'joinRoom', { code: created.code, name, seen: { ask: ['Aşk D'] } });
  }
  await send(host, 'setMode', { mode: 'ask' });
  const questionReady = waitForState(host, (state) => state.phase === 'question');
  assert.equal((await send(host, 'startGame', { seen: [] })).ok, true);
  const state = await questionReady;
  assert.ok(['Aşk E', 'Aşk F'].includes(state.question), 'kurucu dışındakilerin gördüğü sorular da atlanmalı');
});

test('çok oynamış bir tarayıcının uzun soru listesi bağlantıyı koparmaz (kısa kimliklerle)', async () => {
  // Gerçek boyut: her modda 400 görülen soru kimliği. Eskiden tam metinler gönderiliyordu
  // ve mesaj sınırını aşınca "Sunucuya ulaşılamadı" hatası çıkıyordu.
  const big = {};
  for (const mode of ['normal', 'kaos', 'ask', 'duello', 'cift', 'dostluk', 'benhic', 'bumu']) {
    big[mode] = Array.from({ length: 400 }, (_, index) => questionId(`${mode} sorusu numara ${index}`));
  }
  big.ask.push(questionId('Aşk A'), questionId('Aşk B'), questionId('Aşk C'), questionId('Aşk D'));
  const host = await client();
  const created = await send(host, 'createRoom', { name: 'Yiğit', seen: big });
  assert.equal(created.ok, true, 'uzun listeyle oda kurulabilmeli');
  for (const name of ['Zeyno', 'Ali', 'Defne']) {
    const other = await client();
    assert.equal((await send(other, 'joinRoom', { code: created.code, name, seen: big })).ok, true);
  }
  await send(host, 'setMode', { mode: 'ask' });
  const questionReady = waitForState(host, (state) => state.phase === 'question');
  const started = await send(host, 'startGame', { seen: big.ask });
  assert.equal(started.ok, true, started.error);
  const state = await questionReady;
  assert.ok(['Aşk E', 'Aşk F'].includes(state.question), 'kimlikle gönderilen görülmüş sorular atlanmalı');
});

test('sevgililer modu sadece 2 kişiyle başlar ve uyum puanı gösterilir', async () => {
  const { sockets, replies } = await fullRoom(['Rüya', 'Sarp', 'Tuna']);
  await send(sockets[0], 'setMode', { mode: 'cift' });
  const tooMany = await send(sockets[0], 'startGame');
  assert.equal(tooMany.ok, false, '3 kişiyle sevgililer modu başlamamalı');
  await send(sockets[2], 'leaveRoom');

  const questionReady = waitForState(sockets[0], (state) => state.phase === 'question');
  assert.equal((await send(sockets[0], 'startGame')).ok, true);
  const question = await questionReady;
  assert.equal(question.minPlayers, 2);
  assert.equal(question.duel.length, 2, 'sadece çiftin iki kişisi seçilebilmeli');

  // İkisi de Sarp'ı seçer: aynı fikirdeler.
  const sarp = replies[1].playerId;
  const results = waitForState(sockets[0], (state) => state.phase === 'results');
  await send(sockets[0], 'vote', { targetId: sarp });
  await send(sockets[1], 'vote', { targetId: sarp });
  assert.equal((await results).agreed, true);

  // İkinci soruda farklı kişileri seçerler.
  const second = waitForState(sockets[0], (state) => state.phase === 'question' && state.round === 2);
  await send(sockets[0], 'nextQuestion');
  await second;
  const secondResults = waitForState(sockets[0], (state) => state.phase === 'results' && state.round === 2);
  await send(sockets[0], 'vote', { targetId: replies[0].playerId });
  await send(sockets[1], 'vote', { targetId: sarp });
  assert.equal((await secondResults).agreed, false);

  const finished = waitForState(sockets[0], (state) => state.phase === 'finished');
  await send(sockets[0], 'nextQuestion');
  assert.deepEqual((await finished).match, { agreed: 1, total: 2 });
});

test('dostluk modu da 2 kişiyle oynanır ve uyum puanı gösterir', async () => {
  const { sockets, replies } = await fullRoom(['Ece', 'Mert', 'Nil']);
  await send(sockets[0], 'setMode', { mode: 'dostluk' });
  const tooMany = await send(sockets[0], 'startGame');
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.error, /Dostluk modu/);
  await send(sockets[2], 'leaveRoom');

  const questionReady = waitForState(sockets[0], (state) => state.phase === 'question');
  assert.equal((await send(sockets[0], 'startGame')).ok, true);
  assert.equal((await questionReady).duel.length, 2);
  const results = waitForState(sockets[0], (state) => state.phase === 'results');
  await send(sockets[0], 'vote', { targetId: replies[1].playerId });
  await send(sockets[1], 'vote', { targetId: replies[1].playerId });
  assert.equal((await results).agreed, true);
});

test('ben hiç modunda evet/hayır yüzdesi çıkar, kimin ne dediği gizli kalır', async () => {
  const { sockets } = await fullRoom(['Oya', 'Kaan', 'Lale']);
  await send(sockets[0], 'setMode', { mode: 'benhic' });
  const questionReady = waitForState(sockets[0], (state) => state.phase === 'question');
  assert.equal((await send(sockets[0], 'startGame')).ok, true, 'ben hiç 3 kişiyle başlamalı');
  const question = await questionReady;
  assert.deepEqual(question.choices.map((choice) => choice.label), ['Evet', 'Hayır']);

  // Oyuncu kimliğine oy verilemez, sadece seçeneklere.
  assert.equal((await send(sockets[0], 'vote', { targetId: question.players[1].id })).ok, false);
  const results = waitForState(sockets[0], (state) => state.phase === 'results');
  await send(sockets[0], 'vote', { targetId: 'a' });
  await send(sockets[1], 'vote', { targetId: 'a' });
  await send(sockets[2], 'vote', { targetId: 'b' });
  const state = await results;
  assert.deepEqual(state.results.map((row) => [row.id, row.percent]), [['a', 67], ['b', 33]]);
  assert.equal('votes' in state, false, 'kimin ne dediği gönderilmemeli');
});

test('bu mu o mu 2 kişiyle başlar, resimli seçenekleri ve oyun özetini gösterir', async () => {
  const { sockets } = await fullRoom(['Ada', 'Bora']);
  await send(sockets[0], 'setMode', { mode: 'bumu' });
  const questionReady = waitForState(sockets[0], (state) => state.phase === 'question');
  assert.equal((await send(sockets[0], 'startGame')).ok, true, 'bu mu o mu 2 kişiyle başlamalı');
  const question = await questionReady;
  assert.equal(question.choices.length, 2);
  for (const choice of question.choices) {
    assert.ok(choice.emoji && choice.label, 'her seçeneğin resmi ve yazısı olmalı');
  }
  if (question.question.startsWith('Ömür')) assert.equal(question.prompt, 'Ömür boyu');

  const results = waitForState(sockets[0], (state) => state.phase === 'results');
  await send(sockets[0], 'vote', { targetId: 'a' });
  await send(sockets[1], 'vote', { targetId: 'b' });
  assert.deepEqual((await results).results.map((row) => row.percent), [50, 50]);

  const second = waitForState(sockets[0], (state) => state.phase === 'question' && state.round === 2);
  await send(sockets[0], 'nextQuestion');
  await second;
  const secondResults = waitForState(sockets[0], (state) => state.phase === 'results' && state.round === 2);
  await send(sockets[0], 'vote', { targetId: 'b' });
  await send(sockets[1], 'vote', { targetId: 'b' });
  await secondResults;

  const finished = waitForState(sockets[0], (state) => state.phase === 'finished');
  await send(sockets[0], 'nextQuestion');
  const summary = await finished;
  assert.equal(summary.star, null, 'bu modda kişi ödülü olmamalı');
  assert.equal(summary.awards.length, 2);
  assert.ok(summary.awards.some((award) => award.tie), 'yarı yarıya soru "bölündünüz" olarak işaretlenmeli');
});
