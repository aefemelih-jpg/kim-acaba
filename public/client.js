(() => {
  // Ekran büyütmeyi tamamen kapat: iPhone Safari viewport'taki user-scalable=no'yu
  // dikkate almadığı için iki parmak hareketini burada engelliyoruz.
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (event) => event.preventDefault(), { passive: false });
  }
  document.addEventListener('touchmove', (event) => {
    if (event.touches.length > 1) event.preventDefault();
  }, { passive: false });

  const SESSION_KEY = 'kim-acaba-oturum';
  const $ = (id) => document.getElementById(id);
  const screens = ['home', 'lobby', 'question', 'results', 'finished'];
  const SEEN_KEY = 'kim-acaba-gorulen-sorular';
  const SEEN_LIMIT = 400; // Bir moddaki bütün soruları hatırlayacak kadar.
  const MODE_LABELS = { normal: 'Normal', kaos: 'Kaos', ask: 'Aşk & Flört', duello: 'Düello', cift: 'Sevgililer', dostluk: 'Dostluk', benhic: 'Ben Hiç', bumu: 'Bu mu O mu', ozel: 'Özel' };
  // İki kişilik modlarda ikilinin arasında duran simge.
  const PAIR_ICONS = { cift: '💞', dostluk: '🤝' };
  const isChoiceMode = (mode) => mode === 'benhic' || mode === 'bumu';
  const AWARD_EMOJIS = ['🏆', '🥇', '🎖️', '🌟', '🔥', '💎', '🎯', '🚀', '🎉', '👀'];

  // Oyuncunun seçtiği karakter çizilir; seçmemişse isminden sabit bir karakter üretilir.
  function avatarSvg(player) {
    return KimAvatar.svg(player.avatar ?? KimAvatar.fromName(player.name));
  }

  function avatar(player, big = false) {
    const element = document.createElement('span');
    element.className = big ? 'avatar big' : 'avatar';
    element.innerHTML = avatarSvg(player);
    element.setAttribute('aria-hidden', 'true');
    return element;
  }

  // --- Kendi karakterim: bu tarayıcıda saklanır, odaya girerken sunucuya gönderilir ---
  const CHARACTER_KEY = 'kim-acaba-karakter';
  let myCharacter = (() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CHARACTER_KEY));
      if (KimAvatar.isValid(saved)) return saved;
    } catch { /* depolama kapalı olabilir */ }
    const fresh = KimAvatar.random();
    try { localStorage.setItem(CHARACTER_KEY, JSON.stringify(fresh)); } catch { /* yok say */ }
    return fresh;
  })();

  // Bu tarayıcıda görülen sorular hatırlanır; kurucu olunca sunucuya gönderilir
  // ve aynı sorular tekrar tekrar gelmez.
  function readSeen() {
    try {
      return JSON.parse(localStorage.getItem(SEEN_KEY)) ?? {};
    } catch {
      return {};
    }
  }

  // Sunucuya tam metin yerine kısa kimlik gönderilir (sunucudaki questionId ile aynı).
  function questionId(text) {
    let hash = 0x811c9dc5;
    for (const char of text) {
      hash ^= char.codePointAt(0);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(36);
  }

  function seenIds(list) {
    return Array.isArray(list) ? list.filter((item) => typeof item === 'string').map(questionId) : [];
  }

  function seenForServer() {
    const seen = readSeen();
    const result = {};
    for (const [mode, list] of Object.entries(seen)) result[mode] = seenIds(list);
    return result;
  }

  function rememberQuestion(mode, question) {
    if (mode === 'ozel') return;
    try {
      const seen = readSeen();
      const list = (seen[mode] ?? []).filter((item) => item !== question);
      list.push(question);
      seen[mode] = list.slice(-SEEN_LIMIT);
      localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
    } catch {
      // Depolama kapalıysa sadece sunucunun hafızası kullanılır.
    }
  }

  const socket = io();
  let session = readSession();
  let state = null;
  let myVote = null;
  let hasVoted = false;
  let votePending = false;
  let lastRound = null;
  let optionsKey = '';
  let deadline = 0;
  let toastTimer = null;

  function readSession() {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY));
    } catch {
      return null;
    }
  }

  function saveSession(value) {
    session = value;
    try {
      if (value) sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
      else sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Tarayıcı depolamayı engellese de oyun bu sekmede çalışmaya devam eder.
    }
  }

  function showToast(message) {
    const toast = $('toast');
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
  }

  function showScreen(name) {
    for (const screen of screens) $(`screen-${screen}`).hidden = screen !== name;
  }

  function isHost() {
    return Boolean(state && session && state.hostId === session.playerId);
  }

  function resetToHome(message) {
    saveSession(null);
    state = null;
    myVote = null;
    hasVoted = false;
    lastRound = null;
    optionsKey = '';
    showScreen('home');
    if (message) showToast(message);
  }

  function applySession(reply) {
    saveSession({ code: reply.code, token: reply.token, playerId: reply.playerId });
    // Odaya girildikten sonra adres çubuğundaki ?kod=... temizlenir.
    if (location.search) history.replaceState(null, '', location.pathname);
    $('invite-banner').hidden = true;
    hasVoted = reply.hasVoted;
    myVote = reply.myVote;
    lastRound = reply.state.round;
    render(reply.state);
  }

  function request(event, payload = {}) {
    return new Promise((resolve) => {
      socket.timeout(8000).emit(event, payload, (error, reply) => {
        if (error) {
          showToast('Sunucuya ulaşılamadı, tekrar dene.');
          resolve({ ok: false });
          return;
        }
        if (!reply.ok) showToast(reply.error);
        resolve(reply);
      });
    });
  }

  function render(nextState) {
    state = nextState;
    if (state.round !== lastRound) {
      lastRound = state.round;
      myVote = null;
      hasVoted = false;
    }

    if (state.phase === 'lobby') {
      $('confirm').hidden = true;
      renderLobby();
    }
    if (state.phase === 'question') renderQuestion();
    if (state.phase === 'results') renderResults();
    if (state.phase === 'finished') renderFinished();
    for (const button of document.querySelectorAll('[data-exit]')) {
      button.textContent = isHost() ? 'Oyunu bitir' : 'Oyundan çık';
    }
    showScreen(state.phase);
  }

  // Tarayıcının kendi onay kutusu yerine sayfaya uygun bir onay penceresi.
  function confirmAction(title, text, okLabel) {
    return new Promise((resolve) => {
      $('confirm-title').textContent = title;
      $('confirm-text').textContent = text;
      $('confirm-ok').textContent = okLabel;
      $('confirm').hidden = false;
      const finish = (answer) => {
        $('confirm').hidden = true;
        $('confirm-ok').onclick = null;
        $('confirm-cancel').onclick = null;
        resolve(answer);
      };
      $('confirm-ok').onclick = () => finish(true);
      $('confirm-cancel').onclick = () => finish(false);
    });
  }

  async function leaveRoom() {
    const reply = await request('leaveRoom');
    if (reply.ok) resetToHome();
  }

  function renderLobby() {
    $('lobby-code').textContent = state.code;
    $('player-count').textContent = `${state.players.length}/${state.maxPlayers}`;

    const list = $('player-list');
    list.replaceChildren(...state.players.map((player) => {
      const item = document.createElement('li');
      item.classList.toggle('offline', !player.connected);

      const meta = document.createElement('span');
      meta.className = 'meta';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = player.id === session.playerId ? `${player.name} (sen)` : player.name;
      meta.append(name);

      if (player.id === state.hostId || !player.connected) {
        const tag = document.createElement('span');
        tag.className = `tag${player.connected ? ' host' : ''}`;
        tag.textContent = player.connected ? '👑 Kurucu' : 'Bağlantı koptu';
        meta.append(tag);
      }
      item.append(avatar(player), meta);

      if (isHost() && player.id !== session.playerId) {
        const kick = document.createElement('button');
        kick.type = 'button';
        kick.className = 'kick-button';
        kick.dataset.id = player.id;
        kick.dataset.name = player.name;
        kick.textContent = '✕';
        kick.title = `${player.name} odadan çıkar`;
        kick.setAttribute('aria-label', `${player.name} odadan çıkar`);
        item.append(kick);
      }
      return item;
    }));

    $('lock-button').hidden = !isHost();
    $('lock-button').textContent = state.locked ? '🔓 Kilidi aç' : '🔒 Odayı kilitle';
    $('lock-text').textContent = state.locked
      ? '🔒 Oda kilitli, yeni kimse giremez.'
      : (isHost() ? 'Herkes geldiyse odayı kilitleyebilirsin.' : '');

    const online = state.players.filter((player) => player.connected).length;
    const missing = Math.max(0, state.minPlayers - online);
    const extra = state.modeMaxPlayers ? Math.max(0, online - state.modeMaxPlayers) : 0;
    const start = $('start-button');
    renderModes();

    const missingQuestions = state.mode === 'ozel'
      ? Math.max(0, state.minCustomQuestions - state.customQuestions.length)
      : 0;
    start.hidden = !isHost();
    start.disabled = missing > 0 || extra > 0 || missingQuestions > 0;

    if (extra > 0) $('lobby-status').textContent = `${MODE_LABELS[state.mode]} modu 2 kişiyle oynanır. Odada ${online} kişi var.`;
    else if (missing > 0) $('lobby-status').textContent = `Başlamak için ${missing} kişi daha gerekiyor.`;
    else if (missingQuestions > 0) $('lobby-status').textContent = `Başlamak için ${missingQuestions} soru daha ekleyin.`;
    else if (isHost()) $('lobby-status').textContent = 'Herkes hazırsa oyunu başlatabilirsin.';
    else $('lobby-status').textContent = 'Oda kurucusunun başlatması bekleniyor.';
  }

  function renderModes() {
    for (const button of $('mode-options').children) {
      const selected = button.dataset.mode === state.mode;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.disabled = !isHost();
    }
    $('mode-hint').textContent = isHost() ? '' : 'Modu kurucu seçer';

    for (const button of $('count-options').children) {
      const selected = Number(button.dataset.count) === state.questionCount;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.disabled = !isHost();
    }

    $('custom-panel').hidden = state.mode !== 'ozel';
    $('custom-count').textContent = `${state.customQuestions.length}/${state.maxCustomQuestions}`;
    $('custom-list').replaceChildren(...state.customQuestions.map((question) => {
      const item = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = question.text;
      item.append(text);

      if (isHost()) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'delete-question';
        remove.dataset.id = question.id;
        remove.textContent = 'Sil';
        remove.setAttribute('aria-label', `Soruyu sil: ${question.text}`);
        item.append(remove);
      }
      return item;
    }));
  }

  function renderQuestion() {
    $('question-round').textContent = `${MODE_LABELS[state.mode]} · Soru ${state.round}/${state.totalRounds}`;
    $('question-text').textContent = isChoiceMode(state.mode) ? choicePrompt() : state.question;
    $('question-text').closest('.question-card').classList.toggle('choice-card', isChoiceMode(state.mode));
    deadline = performance.now() + state.remainingMs;
    rememberQuestion(state.mode, state.question);

    if (isChoiceMode(state.mode)) {
      const key = `${state.round}:${state.question}`;
      if (key !== optionsKey) {
        optionsKey = key;
        const container = $('vote-options');
        container.classList.remove('duel');
        container.classList.add('choices');
        const buttons = state.choices.map((choice) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = `option choice ${state.mode}`;
          button.dataset.id = choice.id;
          const emoji = document.createElement('span');
          emoji.className = 'choice-emoji';
          emoji.textContent = choice.emoji;
          emoji.setAttribute('aria-hidden', 'true');
          const label = document.createElement('span');
          label.className = 'choice-label';
          label.textContent = choice.label;
          button.append(emoji, label);
          return button;
        });
        const or = document.createElement('span');
        or.className = 'vs';
        or.textContent = 'ya da';
        container.replaceChildren(buttons[0], or, buttons[1]);
      }
      return finishQuestionRender();
    }
    $('vote-options').classList.remove('choices');

    const candidates = state.duel
      ? state.duel.map((id) => state.players.find((player) => player.id === id)).filter(Boolean)
      : state.players;
    const key = `${state.round}:${candidates.map((player) => `${player.id}=${player.name}=${player.avatar}`).join(',')}`;
    if (key !== optionsKey) {
      optionsKey = key;
      const container = $('vote-options');
      container.classList.toggle('duel', Boolean(state.duel));
      const buttons = candidates.map((player) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'option';
        button.dataset.id = player.id;
        const label = document.createElement('span');
        label.textContent = player.name;
        button.append(avatar(player, Boolean(state.duel)), label);
        return button;
      });
      if (state.duel && buttons.length === 2) {
        const vs = document.createElement('span');
        // Sevgililer ve Dostluk modlarında iki kişinin arasında VS yerine bir simge durur.
        vs.className = PAIR_ICONS[state.mode] ? 'vs heart' : 'vs';
        vs.textContent = PAIR_ICONS[state.mode] ?? 'VS';
        container.replaceChildren(buttons[0], vs, buttons[1]);
      } else {
        container.replaceChildren(...buttons);
      }
    }
    finishQuestionRender();
  }

  // Bu mu O mu sorusunun üst yazısı (ör. "Ömür boyu…"); ön eki yoksa genel bir soru.
  function choicePrompt() {
    if (state.mode === 'benhic') return state.question;
    return state.prompt ? `${state.prompt}…` : 'Hangisini seçerdin?';
  }

  function finishQuestionRender() {
    updateOptions();

    const online = state.players.filter((player) => player.connected).length;
    const count = `${state.votedCount}/${online} kişi oy verdi`;
    $('vote-status').textContent = hasVoted ? `Seçimin gizlice kaydedildi. ${count}` : count;
    updateTimer();
  }

  function updateOptions() {
    for (const button of $('vote-options').querySelectorAll('.option')) {
      button.disabled = hasVoted || votePending;
      button.classList.toggle('selected', button.dataset.id === myVote);
    }
  }

  function updateTimer() {
    if (!state || state.phase !== 'question') return;
    const remaining = Math.max(0, deadline - performance.now());
    const urgent = remaining <= 5000;
    const timerText = $('question-timer');
    const timerBar = $('timer-bar');
    timerText.textContent = `${Math.ceil(remaining / 1000)} sn`;
    timerText.classList.toggle('urgent', urgent);
    timerBar.classList.toggle('urgent', urgent);
    timerBar.style.transform = `scaleX(${remaining / state.durationMs})`;
  }

  function renderResults() {
    $('results-round').textContent = `${MODE_LABELS[state.mode]} · Soru ${state.round}/${state.totalRounds}`;
    $('results-question').textContent = isChoiceMode(state.mode) ? choicePrompt() : state.question;
    if (isChoiceMode(state.mode)) return renderChoiceResults();

    const topPercent = state.results.reduce((max, row) => Math.max(max, row.percent), 0);
    $('results-list').replaceChildren(...state.results.map((row) => {
      const item = document.createElement('li');
      const isTop = topPercent > 0 && row.percent === topPercent;
      item.classList.toggle('top', isTop);

      const fill = document.createElement('span');
      fill.className = 'fill';
      fill.style.setProperty('--percent', `${row.percent}%`);

      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = isTop ? `${row.name} 👑` : row.name;

      const value = document.createElement('span');
      value.className = 'value';
      value.textContent = `%${row.percent}`;

      const player = state.players.find((candidate) => candidate.id === row.id) ?? row;
      item.append(fill, avatar(player), label, value);
      return item;
    }));

    if (PAIR_ICONS[state.mode]) {
      $('results-summary').textContent = state.agreed
        ? `İkiniz de aynı kişiyi seçtiniz ${PAIR_ICONS[state.mode]}`
        : (state.votedCount < 2 ? 'İkinizden biri oy vermedi.' : 'Bu soruda farklı düşündünüz 😅');
    } else {
      $('results-summary').textContent = state.votedCount === 0
        ? 'Bu soruda kimse oy vermedi.'
        : `${state.votedCount} kişi oy verdi. Kimin kimi seçtiği gizli.`;
    }

    showNextButton();
  }

  // Ben Hiç ve Bu mu O mu: iki seçeneğin yüzdeleri, kimin ne seçtiği gizli.
  function renderChoiceResults() {
    const [first, second] = state.results;
    $('results-list').replaceChildren(...state.results.map((row) => {
      const item = document.createElement('li');
      const isTop = state.votedCount > 0 && row.percent === Math.max(first.percent, second.percent);
      item.classList.toggle('top', isTop && first.percent !== second.percent);

      const fill = document.createElement('span');
      fill.className = 'fill';
      fill.style.setProperty('--percent', `${row.percent}%`);

      const emoji = document.createElement('span');
      emoji.className = 'result-emoji';
      emoji.textContent = row.emoji;

      const label = document.createElement('span');
      label.className = 'label';
      label.textContent = row.label;

      const value = document.createElement('span');
      value.className = 'value';
      value.textContent = `%${row.percent}`;
      item.append(fill, emoji, label, value);
      return item;
    }));

    let summary;
    if (state.votedCount === 0) summary = 'Bu soruda kimse seçim yapmadı.';
    else if (state.mode === 'benhic') {
      const yes = Math.round((first.percent / 100) * state.votedCount);
      summary = yes === 0 ? 'Kimse yapmamış. Ne masum bir grup 😇'
        : `${state.votedCount} kişiden ${yes} kişi yapmış. Kim olduğu gizli 🤫`;
    } else if (first.percent === second.percent) summary = 'Tam ortadan ikiye bölündünüz! ⚖️';
    else if (Math.max(first.percent, second.percent) === 100) summary = 'Herkes aynı şeyi seçti! 🤝';
    else summary = `${state.votedCount} kişi seçti. Kimin neyi seçtiği gizli.`;
    $('results-summary').textContent = summary;
    showNextButton();
  }

  function showNextButton() {
    const next = $('next-button');
    next.hidden = !isHost();
    const lastLabel = isChoiceMode(state.mode) ? 'Oyun özetine geç 📊' : 'Ödül törenine geç 🏆';
    next.textContent = state.round < state.totalRounds ? 'Sonraki soru' : lastLabel;
    $('results-wait').hidden = isHost();
  }

  // Türkçe ek: %33'ü, %60'ı, %50'si (sayının okunuşunun son kelimesine göre).
  function percentWithSuffix(value) {
    const ones = ['', "'i", "'si", "'ü", "'ü", "'i", "'sı", "'si", "'i", "'u"];
    const tens = ["'ı", "'u", "'si", "'u", "'ı", "'si", "'ı", "'i", "'i", "'ı"];
    const suffix = value === 100 ? "'ü" : value % 10 ? ones[value % 10] : tens[value / 10];
    return `${value}${suffix}`;
  }

  // Bir ödül satırının cevabı: kazananın adı ya da grubun seçimi.
  function awardAnswer(award) {
    if (!award.choice) return award.winners.map((winner) => winner.name).join(' & ');
    // Ben Hiç: "Grubun %60'ı yapmış", Bu mu O mu: çoğunluğun seçtiği.
    if (state.mode === 'benhic') {
      return award.percent === 0 ? 'Kimse yapmamış 😇' : award.percent === 100 ? 'Herkes yapmış 🙌' : `Grubun %${percentWithSuffix(award.percent)} yapmış`;
    }
    return award.tie ? 'Tam ortadan bölündünüz ⚖️' : `${award.choice.emoji} ${award.choice.label}`;
  }

  // Oyun sonu sonuçlarından paylaşım kartı (kart.js) için gereken bilgiler.
  function openShareCard() {
    const star = state.star;
    const starPlayer = star && star.names.length === 1
      ? state.players.find((player) => player.name === star.names[0])
      : null;
    KimKart.open({
      mode: state.mode,
      modeLabel: state.mode === 'ozel' ? 'Kendi Soruların' : (MODE_LABELS[state.mode] ?? 'Normal'),
      star,
      starAvatar: starPlayer ? avatarSvg(starPlayer) : null,
      match: state.match,
      matchEmoji: PAIR_ICONS[state.mode] ?? '💞',
      matchText: $('match-text').textContent,
      playerCount: state.players.length,
      awards: (state.awards ?? []).map((award) => ({ question: award.question, answer: awardAnswer(award), percent: award.percent })),
    });
  }

  function renderFinished() {
    const awards = state.awards ?? [];
    // Ben Hiç ve Bu mu O mu'da kişi ödülü yok; grubun cevaplarının özeti gösterilir.
    $('finish-title').innerHTML = isChoiceMode(state.mode)
      ? 'Oyun <span class="accent">Özeti</span>'
      : 'Ödül <span class="accent">Töreni</span>';
    const star = state.star;
    $('star-card').hidden = !star;
    if (star) {
      $('star-name').textContent = star.names.join(' & ');
      $('star-detail').textContent = `${star.wins} soruda zirvede`;
    }

    // Sevgililer modunda kaç soruda aynı kişiyi seçtikleri gösterilir.
    const match = state.match;
    $('match-card').hidden = !match;
    if (match) {
      const ratio = match.total ? match.agreed / match.total : 0;
      $('match-score').textContent = `${match.agreed}/${match.total}`;
      const friends = state.mode === 'dostluk';
      $('match-emoji').textContent = PAIR_ICONS[state.mode] ?? '💞';
      $('match-text').textContent = ratio >= 0.8
        ? (friends ? 'Siz kardeşten öte olmuşsunuz! 🫶' : 'Birbirinizi çok iyi tanıyorsunuz! 😍')
        : ratio >= 0.5 ? 'Fena değil, ama konuşacak şeyleriniz var 😄'
          : (friends ? 'Bu dostluk biraz daha mesai istiyor 😅' : 'Bu ilişkide büyük tartışmalar var gibi 😅');
    }

    // İki kişilik modlarda (Düello, Sevgililer, Dostluk) "oylar gizli" cümlesi anlamsız.
    $('finish-secret').hidden = ['duello', 'cift', 'dostluk'].includes(state.mode);

    $('awards-empty').hidden = awards.length > 0;
    $('awards-empty').textContent = PAIR_ICONS[state.mode]
      ? 'Hiçbir soruda aynı kişiyi seçmediniz 😅'
      : 'Bu oyunda kimse oy vermedi, ödül çıkmadı.';
    $('award-list').replaceChildren(...awards.map((award, index) => {
      const item = document.createElement('li');
      item.style.animationDelay = `${index * 70}ms`;

      const emoji = document.createElement('span');
      emoji.className = 'award-emoji';
      emoji.textContent = AWARD_EMOJIS[index % AWARD_EMOJIS.length];

      const body = document.createElement('span');
      body.className = 'award-body';
      const question = document.createElement('span');
      question.className = 'award-question';
      question.textContent = award.question;
      const name = document.createElement('span');
      name.className = 'award-name';
      name.textContent = awardAnswer(award);
      body.append(question, name);

      const percent = document.createElement('span');
      percent.className = 'award-percent';
      percent.textContent = `%${award.percent}`;

      item.append(emoji, body, percent);
      return item;
    }));

    $('again-button').hidden = !isHost();
    $('finished-wait').hidden = isHost();
  }

  // --- Giriş ekranı: "Odaya katıl" ve "Oda kur" sekmeleri ---
  const NAME_KEY = 'kim-acaba-isim';

  function selectTab(tab) {
    for (const button of document.querySelectorAll('[data-tab]')) {
      const selected = button.dataset.tab === tab;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-selected', String(selected));
    }
    $('join-panel').hidden = tab !== 'join';
    $('create-panel').hidden = tab !== 'create';
  }

  function showFieldError(input, errorId, message) {
    const error = $(errorId);
    error.textContent = message;
    error.hidden = false;
    input.classList.add('invalid');
    input.classList.remove('shake');
    void input.offsetWidth; // Sallanma animasyonu her seferinde yeniden oynasın.
    input.classList.add('shake');
    input.focus();
  }

  function clearFieldError(input, errorId) {
    $(errorId).hidden = true;
    input.classList.remove('invalid', 'shake');
  }

  function rememberName(name) {
    try { localStorage.setItem(NAME_KEY, name); } catch { /* depolama kapalı olabilir */ }
  }

  // İki sekmedeki isim kutusu aynı ismi gösterir; son kullanılan isim hatırlanır.
  try {
    const savedName = localStorage.getItem(NAME_KEY) ?? '';
    for (const input of document.querySelectorAll('.name-input')) input.value = savedName;
  } catch { /* depolama kapalı olabilir */ }

  for (const input of document.querySelectorAll('.name-input')) {
    input.addEventListener('input', () => {
      for (const other of document.querySelectorAll('.name-input')) {
        if (other !== input) other.value = input.value;
      }
      clearFieldError($('join-name-input'), 'join-name-error');
      clearFieldError($('create-name-input'), 'create-name-error');
    });
  }

  for (const button of document.querySelectorAll('[data-tab]')) {
    button.addEventListener('click', () => selectTab(button.dataset.tab));
  }

  $('create-panel').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = $('create-name-input');
    const name = input.value.trim();
    if (!name) return showFieldError(input, 'create-name-error', 'Önce adını yaz.');
    rememberName(name);
    const reply = await request('createRoom', { name, avatar: myCharacter, seen: seenForServer() });
    if (reply.ok) applySession(reply);
  });

  $('join-panel').addEventListener('submit', async (event) => {
    event.preventDefault();
    const codeInput = $('code-input');
    const nameInput = $('join-name-input');
    const code = codeInput.value;
    const name = nameInput.value.trim();
    if (code.length !== 4) return showFieldError(codeInput, 'code-error', 'Oda kodu 4 haneli olmalı.');
    if (!name) return showFieldError(nameInput, 'join-name-error', 'Adını yazmayı unuttun! Arkadaşların seni bu isimle görecek.');
    rememberName(name);
    const reply = await request('joinRoom', { name, code, avatar: myCharacter, seen: seenForServer() });
    if (reply.ok) applySession(reply);
  });

  // Davet linkiyle gelindiyse (?kod=1234) kod kutusu dolu gelir.
  const invitedCode = new URLSearchParams(location.search).get('kod');
  if (/^\d{4}$/.test(invitedCode ?? '') && !session) {
    selectTab('join');
    $('code-input').value = invitedCode;
    $('invite-banner').textContent = `📩 ${invitedCode} numaralı odaya davet edildin! Adını yazıp katıl.`;
    $('invite-banner').hidden = false;
    const nameInput = $('join-name-input');
    (nameInput.value.trim() ? $('join-button') : nameInput).focus();
  }

  // Oda koduna sadece rakam yazılabilir; 4 hane bitince isim kutusuna geçilir.
  $('code-input').addEventListener('input', (event) => {
    event.target.value = event.target.value.replace(/\D/g, '').slice(0, 4);
    clearFieldError(event.target, 'code-error');
    if (event.target.value.length === 4 && !$('join-name-input').value.trim()) $('join-name-input').focus();
  });

  $('mode-options').addEventListener('click', (event) => {
    const button = event.target.closest('.mode-option');
    if (button && isHost()) request('setMode', { mode: button.dataset.mode });
  });

  $('count-options').addEventListener('click', (event) => {
    const button = event.target.closest('[data-count]');
    if (button && isHost()) request('setQuestionCount', { count: Number(button.dataset.count) });
  });

  $('question-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = $('question-input');
    const reply = await request('addQuestion', { text: input.value });
    if (reply.ok) input.value = '';
  });

  $('custom-list').addEventListener('click', (event) => {
    const button = event.target.closest('.delete-question');
    if (button) request('removeQuestion', { id: button.dataset.id });
  });

  $('start-button').addEventListener('click', () => {
    request('startGame', { seen: seenIds(readSeen()[state.mode]) });
  });

  // --- Davet ---
  // Eski Render adresinden açanların davet linki de asıl alan adıyla gitsin.
  const siteOrigin = location.hostname.endsWith('.onrender.com') ? 'https://acabakim.com' : location.origin;
  const inviteLink = () => `${siteOrigin}/?kod=${state.code}`;
  const inviteText = () => `Acaba Kim? oynuyoruz! 🤔 Oda kodu: ${state.code}. Bu linke tıklayıp katıl:`;

  $('invite-button').addEventListener('click', async () => {
    // Telefonda paylaşım menüsü açılır (WhatsApp, Instagram...). Desteklenmezse WhatsApp açılır.
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Acaba Kim?', text: inviteText(), url: inviteLink() });
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${inviteText()} ${inviteLink()}`)}`, '_blank', 'noopener');
  });

  $('copy-button').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(inviteLink());
      showToast('Davet linki kopyalandı.');
    } catch {
      showToast(`Davet linki: ${inviteLink()}`);
    }
  });

  $('lock-button').addEventListener('click', () => request('setLocked', { locked: !state.locked }));

  $('player-list').addEventListener('click', async (event) => {
    const button = event.target.closest('.kick-button');
    if (!button) return;
    const ok = await confirmAction(
      `${button.dataset.name} odadan çıkarılsın mı?`,
      'Bu isimle bu odaya tekrar giremez.',
      'Çıkar',
    );
    if (ok) request('kickPlayer', { playerId: button.dataset.id });
  });
  $('next-button').addEventListener('click', () => request('nextQuestion'));
  $('again-button').addEventListener('click', () => request('playAgain'));
  $('share-button').addEventListener('click', openShareCard);

  $('leave-button').addEventListener('click', leaveRoom);
  $('finished-leave').addEventListener('click', leaveRoom);

  for (const button of document.querySelectorAll('[data-exit]')) {
    button.addEventListener('click', async () => {
      if (isHost()) {
        const ok = await confirmAction('Oyun bitirilsin mi?', 'Herkes bekleme odasına döner. Mod değiştirip yeni oyun başlatabilirsin.', 'Oyunu bitir');
        if (ok) request('endGame');
      } else {
        const ok = await confirmAction('Oyundan çıkılsın mı?', 'Odadan ayrılırsın, diğerleri oynamaya devam eder.', 'Çık');
        if (ok) leaveRoom();
      }
    });
  }

  $('vote-options').addEventListener('click', async (event) => {
    const button = event.target.closest('.option');
    if (!button || hasVoted || votePending) return;

    const round = state.round;
    votePending = true;
    updateOptions();
    const reply = await request('vote', { targetId: button.dataset.id });
    votePending = false;

    if (reply.ok && state.round === round) {
      myVote = button.dataset.id;
      hasVoted = true;
    }
    if (state.phase === 'question') renderQuestion();
  });

  // --- Açılır pencereler (ayarlar, karakter) ---
  function openModal(id) { $(id).hidden = false; }
  function closeModal(id) { $(id).hidden = true; }

  for (const id of ['settings', 'character']) {
    const modal = $(id);
    modal.addEventListener('click', (event) => {
      // Pencerenin dışına ya da kapat düğmesine tıklanınca kapanır.
      if (event.target === modal || event.target.closest('[data-close]')) closeModal(id);
    });
  }
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!$('character').hidden) closeModal('character');
    else closeModal('settings');
  });

  // --- Gece / gündüz ---
  const THEME_KEY = 'kim-acaba-tema';

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#17142a' : '#f7f4fc';
    for (const button of $('theme-options').children) {
      const selected = button.dataset.themeChoice === theme;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    }
  }

  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  $('theme-options').addEventListener('click', (event) => {
    const button = event.target.closest('[data-theme-choice]');
    if (!button) return;
    applyTheme(button.dataset.themeChoice);
    try { localStorage.setItem(THEME_KEY, button.dataset.themeChoice); } catch { /* yok say */ }
  });

  $('settings-button').addEventListener('click', () => openModal('settings'));

  // --- Karakter seçme ---
  let draft = null;
  let characterTab = null;

  function showMyCharacter() {
    const svg = KimAvatar.svg(myCharacter);
    $('home-avatar').innerHTML = svg;
    $('settings-avatar').innerHTML = svg;
  }

  function renderCharacterEditor() {
    $('character-avatar').innerHTML = KimAvatar.svg(draft);
    $('character-tabs').replaceChildren(...KimAvatar.GROUPS.map((group) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'segment';
      button.dataset.group = group.key;
      button.textContent = group.label;
      const selected = group.key === characterTab;
      button.classList.toggle('selected', selected);
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', String(selected));
      return button;
    }));
    const group = KimAvatar.GROUPS.find((item) => item.key === characterTab);
    $('character-grid').replaceChildren(...group.ids.map((id) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'character-choice';
      button.dataset.id = id;
      const selected = id === draft;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-label', `Karakter ${id + 1}`);
      button.innerHTML = KimAvatar.svg(id);
      return button;
    }));
  }

  function openCharacterEditor() {
    draft = myCharacter;
    characterTab = KimAvatar.groupOf(draft);
    closeModal('settings');
    renderCharacterEditor();
    openModal('character');
  }

  $('character-tabs').addEventListener('click', (event) => {
    const button = event.target.closest('[data-group]');
    if (!button) return;
    characterTab = button.dataset.group;
    renderCharacterEditor();
  });

  $('character-grid').addEventListener('click', (event) => {
    const button = event.target.closest('[data-id]');
    if (!button) return;
    draft = Number(button.dataset.id);
    renderCharacterEditor();
  });

  $('character-random').addEventListener('click', () => {
    draft = KimAvatar.random();
    characterTab = KimAvatar.groupOf(draft);
    renderCharacterEditor();
  });

  $('character-save').addEventListener('click', async () => {
    myCharacter = draft;
    try { localStorage.setItem(CHARACTER_KEY, JSON.stringify(myCharacter)); } catch { /* yok say */ }
    showMyCharacter();
    closeModal('character');
    // Odadaysan herkes yeni karakterini hemen görür.
    if (session && state) await request('setAvatar', { avatar: myCharacter });
    showToast('Karakterin kaydedildi.');
  });

  for (const id of ['home-character', 'settings-character', 'lobby-character']) {
    $(id).addEventListener('click', openCharacterEditor);
  }
  showMyCharacter();

  socket.on('state', (nextState) => {
    if (session && nextState.code === session.code) render(nextState);
  });

  socket.on('replaced', () => resetToHome('Bu oyuncu başka bir sekmede açıldı.'));
  socket.on('kicked', () => resetToHome('Oda kurucusu seni odadan çıkardı.'));

  socket.on('connect', async () => {
    $('connection-banner').hidden = true;
    if (!session) return;
    const reply = await new Promise((resolve) => {
      socket.timeout(8000).emit('resume', { code: session.code, token: session.token }, (error, response) => {
        resolve(error ? null : response);
      });
    });
    if (reply?.ok) applySession(reply);
    else if (reply) resetToHome(reply.error);
  });

  socket.on('disconnect', () => { $('connection-banner').hidden = false; });

  setInterval(updateTimer, 100);
})();
