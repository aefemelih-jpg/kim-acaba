// Hazır karakterler (10 kız, 10 erkek, 10 hayvan). Oyuncu bunlardan birini seçer;
// sunucu sadece seçilen karakterin numarasını saklar, çizim tarayıcıda yapılır.
window.KimAvatar = (() => {
  const INK = '#2c2640';
  const BACKGROUNDS = ['#f9d5cf', '#fbe3c4', '#d6ebdc', '#d5e5f3', '#e5dcf2', '#f6d9e5', '#e9e2d3', '#d9ece9'];
  const SKINS = ['#ffdcc6', '#f5c6a3', '#e4ab84', '#c68a60', '#9c6845', '#6b4731'];
  const HAIR_COLORS = ['#2b2233', '#5b3a29', '#94603a', '#e8c46c', '#c8552f', '#7a5bd6', '#bdb7c9'];
  const TOP_COLORS = ['#7556d9', '#ffc845', '#ef6f6c', '#4fb38a', '#4a90d9', '#3b3552', '#f2a3c4'];

  // Saç: [arka katman, ön katman]
  const HAIR = [
    // Kısa
    ['', '<path d="M29 47C27 30 37 21 50 21C63 21 73 30 71 47C69 40 66 35 62 33C55 37 42 37 35 35C32 38 30 42 29 47Z"/>'],
    // Yana kakül
    ['', '<path d="M29 50C26 29 38 20 51 20C64 20 74 29 71 50C70 42 68 37 66 34C59 43 45 45 34 40C32 43 30 46 29 50Z"/>'],
    // Uzun
    ['<path d="M27 46C25 26 38 19 50 19C62 19 75 26 73 46L76 86C69 90 62 88 61 82L39 82C38 88 31 90 24 86Z"/>',
      '<path d="M29 53C26 30 38 21 50 21C62 21 74 30 71 53C69 41 63 33 54 31C51 35 47 35 45 31C37 33 31 41 29 53Z"/>'],
    // Kıvırcık
    ['<circle cx="29" cy="56" r="7"/><circle cx="71" cy="56" r="7"/>',
      '<circle cx="31" cy="40" r="8"/><circle cx="37" cy="30" r="8.5"/><circle cx="46" cy="25" r="8.5"/><circle cx="55" cy="25" r="8.5"/><circle cx="64" cy="30" r="8.5"/><circle cx="69" cy="40" r="8"/><circle cx="29" cy="48" r="6"/><circle cx="71" cy="48" r="6"/>'],
    // Topuz
    ['', '<circle cx="50" cy="17" r="9"/><path d="M29 46C28 29 38 22 50 22C62 22 72 29 71 46C68 36 60 31 50 31C40 31 32 36 29 46Z"/>'],
    // At kuyruğu
    ['<path d="M64 30C84 32 88 60 78 76C76 62 73 50 63 43Z"/>',
      '<path d="M29 46C28 29 38 22 50 22C62 22 72 29 71 46C68 36 60 31 50 31C40 31 32 36 29 46Z"/>'],
    // Dik
    ['', '<path d="M29 46L27 32L34 34L34 22L41 28L45 15L51 26L58 15L61 27L68 21L67 33L74 31L71 46C68 38 60 34 50 34C40 34 32 38 29 46Z"/>'],
    // Kel
    ['', ''],
  ];

  const EYE = (x) => `<circle cx="${x}" cy="49" r="2.6" fill="${INK}"/>`;
  const FACES = [
    // Gülümseme
    `${EYE(42)}${EYE(58)}<path d="M44 59Q50 64.5 56 59" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`,
    // Kahkaha
    `<path d="M39 50Q42 46 45 50M55 50Q58 46 61 50" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M43 57.5Q50 69 57 57.5Z" fill="#8c2f45"/><path d="M45.5 63Q50 61 54.5 63Q50 67 45.5 63Z" fill="#ef7f93"/>`,
    // Şaşkın
    `<circle cx="42" cy="49" r="3.2" fill="${INK}"/><circle cx="58" cy="49" r="3.2" fill="${INK}"/><circle cx="43" cy="48" r="1" fill="#fff"/><circle cx="59" cy="48" r="1" fill="#fff"/><ellipse cx="50" cy="61" rx="2.8" ry="3.4" fill="#8c2f45"/>`,
    // Göz kırpma
    `${EYE(42)}<path d="M55 49.5Q58 47 61 49.5" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M44 60Q51 63.5 57 58" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`,
    // Havalı
    `<path d="M39 49H45M55 49H61" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><path d="M45 60.5H55" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`,
  ];

  const GLASSES = [
    '',
    `<g fill="rgb(255 255 255 / .2)" stroke="${INK}" stroke-width="2"><circle cx="42" cy="49" r="6"/><circle cx="58" cy="49" r="6"/><path d="M48 49H52M36 48L30 46M64 48L70 46" fill="none"/></g>`,
    `<g fill="rgb(255 255 255 / .2)" stroke="${INK}" stroke-width="2"><rect x="35" y="44" width="13" height="10" rx="2.5"/><rect x="52" y="44" width="13" height="10" rx="2.5"/><path d="M48 48H52M35 47L30 46M65 47L70 46" fill="none"/></g>`,
    `<g fill="${INK}"><path d="M34 45H48V50Q48 55 41 55Q34 55 34 50Z"/><path d="M52 45H66V50Q66 55 59 55Q52 55 52 50Z"/><path d="M48 46H52V48H48Z"/></g><path d="M36 47L40 47" stroke="#fff" stroke-opacity=".5" stroke-width="1.5" stroke-linecap="round"/>`,
  ];

  const BEARDS = [
    '',
    '<path d="M41 57.5Q46 53.5 50 56Q54 53.5 59 57.5Q54 59 50 57.5Q46 59 41 57.5Z"/>',
    '<path d="M29 49C30 65 38 73 50 73C62 73 70 65 71 49C69 57 65 62 59 63Q50 58 41 63C35 62 31 57 29 49Z"/>',
  ];

  // Üstler: kıyafetin rengi c, gölgesi koyu bir örtüyle verilir.
  const SHADE = 'rgb(20 10 40 / .18)';
  const TOPS = [
    // Tişört
    (c, skin) => `<path d="M17 100C17 84 30 77 50 77C70 77 83 84 83 100Z" fill="${c}"/><path d="M42 77Q50 87 58 77Z" fill="${skin}"/><path d="M41.5 77.5Q50 88 58.5 77.5" fill="none" stroke="${SHADE}" stroke-width="2"/>`,
    // Kapüşonlu
    (c) => `<path d="M17 100C17 84 30 77 50 77C70 77 83 84 83 100Z" fill="${c}"/><path d="M33 79Q50 94 67 79" fill="none" stroke="${SHADE}" stroke-width="5" stroke-linecap="round"/><path d="M45 86L44 96M55 86L56 96" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>`,
    // Gömlek
    (c) => `<path d="M17 100C17 84 30 77 50 77C70 77 83 84 83 100Z" fill="${c}"/><path d="M42 77L50 89L43 91L38 80Z M58 77L50 89L57 91L62 80Z" fill="#fff"/><circle cx="50" cy="93" r="1.3" fill="${SHADE}"/><circle cx="50" cy="98" r="1.3" fill="${SHADE}"/>`,
    // Balıkçı yaka kazak
    (c) => `<path d="M17 100C17 84 30 77 50 77C70 77 83 84 83 100Z" fill="${c}"/><rect x="40" y="68" width="20" height="13" rx="5" fill="${c}"/><path d="M44 70V80M48 70V80M52 70V80M56 70V80" stroke="${SHADE}" stroke-width="1.4"/>`,
  ];

  const EXTRAS = [
    '',
    // Bere
    '<path d="M26 41C26 20 39 12 50 12C61 12 74 20 74 41Z" fill="#ef6f6c"/><rect x="25" y="35" width="50" height="9" rx="4.5" fill="#d95653"/><circle cx="50" cy="11" r="5" fill="#fff"/>',
    // Şapka (kep)
    '<path d="M28 40C28 21 40 15 50 15C62 15 72 21 72 40Z" fill="#4a90d9"/><path d="M48 37C62 34 79 37 86 42C77 45 62 44 48 42Z" fill="#3a76b8"/><circle cx="50" cy="16" r="2" fill="#3a76b8"/>',
    // Kulaklık
    `<path d="M27 48C25 18 75 18 73 48" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><rect x="21" y="41" width="10" height="16" rx="4.5" fill="#ef6f6c"/><rect x="69" y="41" width="10" height="16" rx="4.5" fill="#ef6f6c"/>`,
    // Çiçek
    '<g fill="#f2a3c4"><circle cx="68" cy="24" r="4.2"/><circle cx="74" cy="28" r="4.2"/><circle cx="72" cy="35" r="4.2"/><circle cx="65" cy="35" r="4.2"/><circle cx="63" cy="28" r="4.2"/></g><circle cx="68.5" cy="30" r="3.2" fill="#ffc845"/>',
    // Taç
    '<path d="M35 25L37 11L44 18L50 8L56 18L63 11L65 25Z" fill="#ffc845" stroke="#e2a92a" stroke-width="1.5" stroke-linejoin="round"/><circle cx="50" cy="19" r="2" fill="#ef6f6c"/>',
  ];

  // İnsan karakteri: [arka plan, ten, saç, saç rengi, yüz, gözlük, sakal, üst, üst rengi, aksesuar]
  function human(c, lashes) {
    const skin = SKINS[c[1]];
    const hairColor = HAIR_COLORS[c[3]];
    const [hairBack, hairFront] = HAIR[c[2]];
    const bald = c[2] === HAIR.length - 1;
    return `<rect width="100" height="100" fill="${BACKGROUNDS[c[0]]}"/>`
      + `<g fill="${hairColor}">${hairBack}</g>`
      + `<rect x="43" y="60" width="14" height="20" rx="5" fill="${skin}"/>`
      + `<rect x="43" y="60" width="14" height="9" fill="rgb(80 30 10 / .12)"/>`
      + TOPS[c[7]](TOP_COLORS[c[8]], skin)
      + `<circle cx="29" cy="50" r="5" fill="${skin}"/><circle cx="71" cy="50" r="5" fill="${skin}"/>`
      + `<ellipse cx="50" cy="47" rx="21" ry="23" fill="${skin}"/>`
      + `<g fill="${hairColor}">${BEARDS[c[6]]}</g>`
      + `<circle cx="36.5" cy="57" r="3.5" fill="#ff7b8a" opacity=".3"/><circle cx="63.5" cy="57" r="3.5" fill="#ff7b8a" opacity=".3"/>`
      + (bald ? '' : `<path d="M38 42.5Q42 40.5 46 42.5M54 42.5Q58 40.5 62 42.5" fill="none" stroke="${hairColor}" stroke-width="2" stroke-linecap="round" opacity=".9"/>`)
      + FACES[c[4]]
      + (lashes ? `<path d="M39.3 47.2L37.2 45.6M44.7 47.2L46.8 45.6M55.3 47.2L53.2 45.6M60.7 47.2L62.8 45.6" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/><path d="M46.5 60.2Q50 61.6 53.5 60.2" fill="none" stroke="#e0607a" stroke-width="1.4" stroke-linecap="round" opacity=".55"/>` : '')
      + `<g fill="${hairColor}">${hairFront}</g>`
      + GLASSES[c[5]]
      + EXTRAS[c[9]];
  }

  // Hayvanların ortak parçaları
  const dot = (x, y, r = 2.8) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x + r * 0.35}" cy="${y - r * 0.35}" r="${r * 0.33}" fill="#fff"/>`;
  const cheeks = (y, dx = 15) => `<circle cx="${50 - dx}" cy="${y}" r="4" fill="#ff7b8a" opacity=".35"/><circle cx="${50 + dx}" cy="${y}" r="4" fill="#ff7b8a" opacity=".35"/>`;
  const smile = (y) => `<path d="M45.5 ${y}Q50 ${y + 4} 54.5 ${y}" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`;
  const catMouth = (y) => `<path d="M50 ${y}V${y + 3}M45.5 ${y + 3.5}Q48 ${y + 6} 50 ${y + 3}Q52 ${y + 6} 54.5 ${y + 3.5}" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`;
  const body = (color) => `<path d="M18 100C19 86 32 79 50 79C68 79 81 86 82 100Z" fill="${color}"/>`;

  const ANIMALS = [
    // Panda
    `<rect width="100" height="100" fill="#d6ebdc"/>${body('#2c2640')}<path d="M36 82C40 92 60 92 64 82C60 80 40 80 36 82Z" fill="#fff"/>`
      + `<circle cx="29" cy="31" r="10" fill="#2c2640"/><circle cx="71" cy="31" r="10" fill="#2c2640"/>`
      + `<ellipse cx="50" cy="55" rx="29" ry="26" fill="#fff"/>`
      + `<ellipse cx="38.5" cy="52" rx="7.5" ry="10" transform="rotate(-25 38.5 52)" fill="#2c2640"/><ellipse cx="61.5" cy="52" rx="7.5" ry="10" transform="rotate(25 61.5 52)" fill="#2c2640"/>`
      + `<circle cx="39" cy="51" r="3.2" fill="#fff"/><circle cx="61" cy="51" r="3.2" fill="#fff"/><circle cx="39.5" cy="51.5" r="1.7" fill="${INK}"/><circle cx="60.5" cy="51.5" r="1.7" fill="${INK}"/>`
      + `<ellipse cx="50" cy="63" rx="4.5" ry="3" fill="#2c2640"/>${smile(67)}${cheeks(64, 18)}`,
    // Kedi
    `<rect width="100" height="100" fill="#e5dcf2"/>${body('#f4a259')}`
      + `<path d="M25 44L28 13L47 31Z" fill="#f4a259"/><path d="M75 44L72 13L53 31Z" fill="#f4a259"/><path d="M30 36L31 20L41 30Z" fill="#ffc2b0"/><path d="M70 36L69 20L59 30Z" fill="#ffc2b0"/>`
      + `<ellipse cx="50" cy="55" rx="28" ry="24" fill="#f4a259"/>`
      + `<path d="M50 32V40M43 33L45 40M57 33L55 40" stroke="#d77e35" stroke-width="3" stroke-linecap="round"/>`
      + `<ellipse cx="45" cy="64" rx="6.5" ry="5.5" fill="#fff4e6"/><ellipse cx="55" cy="64" rx="6.5" ry="5.5" fill="#fff4e6"/>`
      + `<ellipse cx="39" cy="51" rx="3.2" ry="4.2" fill="${INK}"/><ellipse cx="61" cy="51" rx="3.2" ry="4.2" fill="${INK}"/><circle cx="40" cy="49.5" r="1.1" fill="#fff"/><circle cx="62" cy="49.5" r="1.1" fill="#fff"/>`
      + `<path d="M47 59H53L50 62.5Z" fill="#ef7f93"/>${catMouth(62)}`
      + `<path d="M23 59L35 61M23 66L35 64M77 59L65 61M77 66L65 64" stroke="${INK}" stroke-width="1.2" stroke-linecap="round" opacity=".5"/>`,
    // Köpek
    `<rect width="100" height="100" fill="#fbe3c4"/>${body('#c8925e')}`
      + `<ellipse cx="50" cy="52" rx="24" ry="25" fill="#c8925e"/>`
      + `<ellipse cx="27" cy="50" rx="9" ry="18" transform="rotate(18 27 50)" fill="#7d5233"/><ellipse cx="73" cy="50" rx="9" ry="18" transform="rotate(-18 73 50)" fill="#7d5233"/>`
      + `<ellipse cx="60" cy="46" rx="8" ry="7" fill="#a5713f"/>`
      + `<ellipse cx="50" cy="64" rx="13" ry="10" fill="#f0d6b8"/>`
      + `${dot(41, 47)}${dot(59, 47)}<ellipse cx="50" cy="59" rx="5.5" ry="3.8" fill="${INK}"/>`
      + `<path d="M50 62.5V66M45 66Q50 69 55 66" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/><path d="M47.5 67.5Q50 75 52.5 67.5Z" fill="#ef7f93"/>`,
    // Tavşan
    `<rect width="100" height="100" fill="#f6d9e5"/>${body('#f2eef7')}`
      + `<ellipse cx="39" cy="23" rx="7.5" ry="20" transform="rotate(-8 39 23)" fill="#f2eef7"/><ellipse cx="61" cy="23" rx="7.5" ry="20" transform="rotate(8 61 23)" fill="#f2eef7"/>`
      + `<ellipse cx="39" cy="24" rx="3.5" ry="14" transform="rotate(-8 39 24)" fill="#f8b9cb"/><ellipse cx="61" cy="24" rx="3.5" ry="14" transform="rotate(8 61 24)" fill="#f8b9cb"/>`
      + `<ellipse cx="50" cy="58" rx="25" ry="23" fill="#f2eef7"/>`
      + `${dot(41, 55)}${dot(59, 55)}<ellipse cx="50" cy="62" rx="3" ry="2.2" fill="#ef7f93"/>${catMouth(63.5)}`
      + `<rect x="47.6" y="67.2" width="4.8" height="4.5" rx="1" fill="#fff" stroke="${INK}" stroke-width="0.8"/>${cheeks(63, 15)}`,
    // Ayı
    `<rect width="100" height="100" fill="#d5e5f3"/>${body('#8a5a36')}`
      + `<circle cx="29" cy="34" r="9.5" fill="#8a5a36"/><circle cx="71" cy="34" r="9.5" fill="#8a5a36"/><circle cx="29" cy="34" r="5" fill="#c8925e"/><circle cx="71" cy="34" r="5" fill="#c8925e"/>`
      + `<ellipse cx="50" cy="56" rx="26" ry="24" fill="#8a5a36"/>`
      + `<ellipse cx="50" cy="65" rx="11.5" ry="8.5" fill="#dcb68e"/>`
      + `${dot(40, 52)}${dot(60, 52)}<ellipse cx="50" cy="61" rx="4.6" ry="3.2" fill="${INK}"/>${smile(66)}`,
    // Tilki
    `<rect width="100" height="100" fill="#d9ece9"/>${body('#ef7d3c')}<path d="M40 79Q50 92 60 79Z" fill="#fff"/>`
      + `<path d="M24 46L27 14L45 32Z" fill="#ef7d3c"/><path d="M76 46L73 14L55 32Z" fill="#ef7d3c"/><path d="M27 14L33 23L28 24Z M73 14L67 23L72 24Z" fill="#2c2640"/>`
      + `<path d="M21 46C21 32 36 30 50 36C64 30 79 32 79 46C79 62 63 74 50 79C37 74 21 62 21 46Z" fill="#ef7d3c"/>`
      + `<path d="M21 50C28 61 39 64 50 79C37 76 23 66 21 50Z M79 50C72 61 61 64 50 79C63 76 77 66 79 50Z" fill="#fff"/>`
      + `${dot(39, 50)}${dot(61, 50)}<ellipse cx="50" cy="73.5" rx="4" ry="3" fill="${INK}"/>`,
    // Koala
    `<rect width="100" height="100" fill="#e9e2d3"/>${body('#a9a6b8')}`
      + `<circle cx="25" cy="40" r="13" fill="#a9a6b8"/><circle cx="75" cy="40" r="13" fill="#a9a6b8"/><circle cx="25" cy="41" r="7.5" fill="#f3d9e3"/><circle cx="75" cy="41" r="7.5" fill="#f3d9e3"/>`
      + `<ellipse cx="50" cy="56" rx="25" ry="23" fill="#b9b6c6"/>`
      + `${dot(39, 51)}${dot(61, 51)}<ellipse cx="50" cy="60" rx="6.5" ry="8.5" fill="#3d3850"/>`
      + `<path d="M46.5 71Q50 73.5 53.5 71" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>${cheeks(63, 17)}`,
    // Aslan
    `<rect width="100" height="100" fill="#e5dcf2"/>${body('#f4c06a')}`
      + `<g fill="#d9762b">${[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a) => {
        const x = 50 + 25 * Math.cos((a * Math.PI) / 180);
        const y = 54 + 25 * Math.sin((a * Math.PI) / 180);
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="11"/>`;
      }).join('')}<circle cx="50" cy="54" r="26"/></g>`
      + `<circle cx="33" cy="38" r="6" fill="#f4c06a"/><circle cx="67" cy="38" r="6" fill="#f4c06a"/>`
      + `<ellipse cx="50" cy="56" rx="20" ry="19" fill="#f4c06a"/>`
      + `<ellipse cx="50" cy="65" rx="10" ry="7" fill="#fbe3b0"/>`
      + `${dot(42, 51)}${dot(58, 51)}<path d="M46 60H54L50 64Z" fill="#8a5a36"/>${catMouth(64)}`,
    // Baykuş
    `<rect width="100" height="100" fill="#d5e5f3"/>`
      + `<path d="M27 32L24 14L40 26Z M73 32L76 14L60 26Z" fill="#8a6545"/>`
      + `<ellipse cx="50" cy="62" rx="29" ry="34" fill="#9b7653"/>`
      + `<ellipse cx="50" cy="80" rx="17" ry="16" fill="#e8d4b8"/><path d="M42 75Q45 78 48 75M52 75Q55 78 58 75M46 83Q49 86 52 83M38 82Q41 85 44 82M56 82Q59 85 62 82" fill="none" stroke="#c9ab87" stroke-width="1.6" stroke-linecap="round"/>`
      + `<circle cx="39.5" cy="48" r="11.5" fill="#fff"/><circle cx="60.5" cy="48" r="11.5" fill="#fff"/>`
      + `${dot(40.5, 48.5, 5.2)}${dot(59.5, 48.5, 5.2)}<path d="M46 57L54 57L50 65Z" fill="#ffb347"/>`,
    // Penguen
    `<rect width="100" height="100" fill="#d9ece9"/>`
      + `<ellipse cx="50" cy="66" rx="30" ry="38" fill="#2c2640"/>`
      + `<ellipse cx="42" cy="57" rx="11.5" ry="14" fill="#fff"/><ellipse cx="58" cy="57" rx="11.5" ry="14" fill="#fff"/><ellipse cx="50" cy="86" rx="20" ry="20" fill="#fff"/><rect x="34" y="60" width="32" height="24" fill="#fff"/>`
      + `${dot(43, 55)}${dot(57, 55)}<path d="M45 61.5H55L50 67.5Z" fill="#ffb347"/>${cheeks(64, 12)}`,
  ];

  // Hazır karakterler: önce 10 kız, sonra 10 erkek, sonra 10 hayvan.
  const GIRLS = [
    [5, 0, 2, 1, 0, 0, 0, 0, 6, 4], [3, 2, 4, 4, 1, 0, 0, 3, 1, 0], [0, 4, 3, 0, 0, 1, 0, 1, 3, 0],
    [4, 1, 5, 3, 3, 0, 0, 0, 0, 0], [2, 3, 2, 0, 0, 0, 0, 2, 4, 3], [1, 0, 1, 2, 2, 2, 0, 3, 2, 4],
    [6, 5, 3, 1, 1, 0, 0, 0, 1, 4], [7, 2, 2, 5, 4, 3, 0, 1, 5, 0], [3, 1, 4, 0, 0, 0, 0, 2, 3, 5],
    [5, 3, 5, 4, 3, 0, 0, 1, 6, 2],
  ];
  const BOYS = [
    [3, 0, 0, 1, 0, 0, 0, 0, 4, 0], [0, 2, 6, 0, 1, 0, 0, 1, 2, 0], [4, 1, 0, 3, 0, 2, 0, 2, 0, 0],
    [1, 4, 7, 0, 4, 3, 2, 3, 5, 0], [2, 3, 1, 1, 3, 0, 1, 0, 3, 0], [6, 5, 3, 0, 1, 0, 0, 1, 1, 3],
    [7, 1, 0, 4, 0, 1, 0, 2, 4, 2], [5, 2, 6, 5, 2, 0, 0, 0, 0, 0], [0, 0, 1, 6, 0, 1, 2, 3, 2, 0],
    [4, 3, 0, 0, 4, 0, 2, 1, 5, 1],
  ];
  const PRESETS = [
    ...GIRLS.map((c) => human(c, true)),
    ...BOYS.map((c) => human(c, false)),
    ...ANIMALS,
  ];
  const GROUPS = [
    { key: 'girls', label: '👧 Kızlar', ids: GIRLS.map((_c, i) => i) },
    { key: 'boys', label: '👦 Erkekler', ids: BOYS.map((_c, i) => GIRLS.length + i) },
    { key: 'animals', label: '🐼 Hayvanlar', ids: ANIMALS.map((_c, i) => GIRLS.length + BOYS.length + i) },
  ];
  const COUNT = PRESETS.length;

  const isValid = (id) => Number.isInteger(id) && id >= 0 && id < COUNT;

  function svg(id) {
    const index = isValid(id) ? id : 0;
    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${PRESETS[index]}</svg>`;
  }

  // Karakter seçmemiş (eski sürümden gelen) oyuncular için isimden sabit bir karakter.
  function fromName(name) {
    let value = 0;
    for (const char of name || '?') value = (value * 31 + char.codePointAt(0)) >>> 0;
    return value % COUNT;
  }

  const random = () => Math.floor(Math.random() * COUNT);
  const groupOf = (id) => GROUPS.find((group) => group.ids.includes(id))?.key ?? GROUPS[0].key;

  return { GROUPS, COUNT, svg, isValid, fromName, random, groupOf };
})();
