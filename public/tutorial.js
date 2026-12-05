// "Nasıl oynanır?" rehberi: resimli, adım adım. Siteye ilk kez girene kendiliğinden açılır;
// sonra sadece "Nasıl oynanır?" düğmesiyle açılır.
(() => {
  const SEEN_KEY = 'kim-acaba-rehber-goruldu';
  const $ = (id) => document.getElementById(id);
  const face = (id, extra = '') => `<span class="avatar ${extra}">${KimAvatar.svg(id)}</span>`;

  // Örnek oyuncular (rehberdeki resimlerde kullanılır)
  const AYSE = 3;
  const CAN = 13;
  const BERK = 20;
  const DENIZ = 25;

  const STEPS = [
    {
      title: 'Kim Acaba? nedir?',
      text: 'Arkadaş grubunla oynanan bir oylama oyunu. Ekrana <b>“Grubun en uykucusu kim?”</b> gibi sorular gelir, herkes gizlice <b>gruptan birini</b> seçer. Bakalım arkadaşların seni nasıl görüyor!',
      scene: () => `
        <div class="tut-intro">
          <div class="tut-ring">
            ${face(AYSE, 'tut-pop')}${face(CAN, 'tut-pop')}${face(BERK, 'tut-pop')}${face(DENIZ, 'tut-pop')}
          </div>
          <div class="logo-mark tut-logo" aria-hidden="true">?</div>
        </div>`,
    },
    {
      title: '1. Oda kur ya da katıl',
      text: 'Biriniz <b>“Oda kur”</b>a basar, ekranda <b>4 haneli bir kod</b> çıkar. Diğerleri <b>“Odaya katıl”</b>dan bu kodu yazar ya da gelen davet linkine tıklar. Çoğu mod <b>en az 4 kişiyle</b> oynanır; 💞 Sevgililer ve 🤝 Dostluk ise <b>2 kişiyle</b>.',
      scene: () => `
        <div class="tut-room">
          <div class="tut-mini-card">
            <span class="tut-eyebrow">Oda kodu</span>
            <b class="tut-code">5851</b>
            <span class="tut-chip primary">📲 Arkadaşlarını davet et</span>
          </div>
          <div class="tut-row">
            ${face(AYSE, 'tut-pop')}${face(CAN, 'tut-pop')}${face(BERK, 'tut-pop')}${face(DENIZ, 'tut-pop')}
          </div>
        </div>`,
    },
    {
      title: '2. Karakterini ve modu seç',
      text: 'Herkes kendine bir <b>karakter</b> seçer. Odayı kuran kişi (<b>👑 kurucu</b>) oyun modunu ve kaç soru olacağını seçer, herkes gelince <b>“Oyunu başlat”</b>a basar. 🙊 Ben Hiç… ve ⚖️ Bu mu O mu? modlarında kişi değil, <b>iki seçenekten biri</b> seçilir.',
      scene: () => `
        <div class="tut-modes three">
          <span class="tut-mode selected"><i>😄</i>Normal</span>
          <span class="tut-mode"><i>⚔️</i>Düello</span>
          <span class="tut-mode"><i>💋</i>Aşk &amp; Flört</span>
          <span class="tut-mode"><i>🔥</i>Kaos</span>
          <span class="tut-mode"><i>💞</i>Sevgililer</span>
          <span class="tut-mode"><i>🤝</i>Dostluk</span>
          <span class="tut-mode"><i>🙊</i>Ben Hiç…</span>
          <span class="tut-mode"><i>⚖️</i>Bu mu O mu?</span>
          <span class="tut-mode"><i>✍️</i>Kendi Soruların</span>
        </div>`,
    },
    {
      title: '3. Soru gelince birini seç',
      text: 'Her soruda, soruya <b>en çok uyan kişiye</b> dokun. İstersen kendini de seçebilirsin. <b>15 saniyen</b> var ve oyun <b>tamamen gizli</b>: kime oy verdiğini kimse görmez.',
      scene: () => `
        <div class="tut-question">
          <div class="tut-timer"><span></span></div>
          <div class="tut-q">Grubun en uykucusu kim?</div>
          <div class="tut-options">
            <span class="tut-option">${face(AYSE)}Ayşe</span>
            <span class="tut-option selected">${face(CAN)}Can<em>✓</em></span>
            <span class="tut-option">${face(BERK)}Berk</span>
            <span class="tut-option">${face(DENIZ)}Deniz</span>
          </div>
          <span class="tut-secret">🔒 Oyun gizli</span>
        </div>`,
    },
    {
      title: '4. Sonuçlara bak',
      text: 'Herkes oy verince sonuçlar <b>yüzde yüzde</b> çıkar. En çok oyu alan 👑 taç giyer. <b>Kimin kimi seçtiği asla gösterilmez</b>, sadece yüzdeler görünür.',
      scene: () => `
        <div class="tut-results">
          <span class="tut-bar top" style="--w:60%">${face(CAN)}<b>Can 👑</b><em>%60</em></span>
          <span class="tut-bar" style="--w:25%">${face(AYSE)}<b>Ayşe</b><em>%25</em></span>
          <span class="tut-bar" style="--w:15%">${face(BERK)}<b>Berk</b><em>%15</em></span>
        </div>`,
    },
    {
      title: '5. Ödül töreni',
      text: 'Sorular bitince <b>ödül töreni</b> başlar: her sorunun kazananı ödül alır, en çok soruyu kazanan da <b>⭐ Gecenin Yıldızı</b> olur. İsterseniz hemen yeni oyuna başlarsınız!',
      scene: () => `
        <div class="tut-awards">
          <div class="tut-star">
            <span class="tut-crown">👑</span>
            ${face(CAN, 'big')}
            <span class="tut-eyebrow">Gecenin Yıldızı</span>
            <b>Can</b>
          </div>
          <span class="tut-award">🏆 <span>En uykucusu</span><em>%60</em></span>
        </div>`,
    },
  ];

  let step = 0;

  function render() {
    const current = STEPS[step];
    $('tutorial-scene').innerHTML = current.scene();
    $('tutorial-title').textContent = current.title;
    $('tutorial-text').innerHTML = current.text;
    $('tutorial-dots').replaceChildren(...STEPS.map((_item, index) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = index === step ? 'dot active' : 'dot';
      dot.dataset.step = index;
      dot.setAttribute('aria-label', `${index + 1}. adım`);
      return dot;
    }));
    $('tutorial-back').disabled = step === 0;
    $('tutorial-next').textContent = step === STEPS.length - 1 ? 'Oynayalım! 🎉' : 'İleri';
  }

  function go(index) {
    step = Math.max(0, Math.min(STEPS.length - 1, index));
    render();
  }

  function open() {
    $('settings').hidden = true;
    step = 0;
    render();
    $('tutorial').hidden = false;
    $('tutorial-next').focus();
  }

  function close() {
    $('tutorial').hidden = true;
    try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* depolama kapalı olabilir */ }
  }

  $('tutorial-back').addEventListener('click', () => go(step - 1));
  $('tutorial-next').addEventListener('click', () => (step === STEPS.length - 1 ? close() : go(step + 1)));
  $('tutorial-dots').addEventListener('click', (event) => {
    const dot = event.target.closest('[data-step]');
    if (dot) go(Number(dot.dataset.step));
  });
  $('tutorial').addEventListener('click', (event) => {
    if (event.target === $('tutorial') || event.target.closest('[data-close]')) close();
  });
  document.addEventListener('keydown', (event) => {
    if ($('tutorial').hidden) return;
    if (event.key === 'Escape') close();
    if (event.key === 'ArrowRight') go(step + 1);
    if (event.key === 'ArrowLeft') go(step - 1);
  });

  // Telefonda parmakla sağa-sola kaydırarak da adım değişir.
  let touchX = null;
  $('tutorial-scene').addEventListener('touchstart', (event) => { touchX = event.touches[0].clientX; }, { passive: true });
  $('tutorial-scene').addEventListener('touchend', (event) => {
    if (touchX === null) return;
    const distance = event.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(distance) > 40) go(step + (distance < 0 ? 1 : -1));
  });

  for (const button of document.querySelectorAll('[data-tutorial]')) button.addEventListener('click', open);

  // Daha önce gelmiş (rehberi görmüş ya da adını kaydetmiş) birine kendiliğinden açılmaz.
  let firstVisit = false;
  try {
    firstVisit = !localStorage.getItem(SEEN_KEY) && !localStorage.getItem('kim-acaba-isim');
  } catch { /* depolama kapalıysa rehber kendiliğinden açılmaz */ }
  if (firstVisit) open();
})();
