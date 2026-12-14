// YILBAŞI TEMASI (geçici). Kar taneleri, üstteki ışıklar ve giriş ekranındaki
// "Mutlu yıllar" etiketini ekler. Kapatmak için index.html'deki satırları silmek yeterli.
(() => {
  const body = document.body;

  // Üstteki ışık dizisi: kırmızı, altın, yeşil, mavi sırayla
  const colors = ['#e0505f', '#ffc845', '#4cb07a', '#5aa9e6'];
  const lights = document.createElement('div');
  lights.className = 'xmas-lights';
  lights.setAttribute('aria-hidden', 'true');
  const count = Math.max(10, Math.min(28, Math.round(innerWidth / 42)));
  for (let i = 0; i < count; i++) {
    const bulb = document.createElement('span');
    bulb.style.setProperty('--c', colors[i % colors.length]);
    bulb.style.setProperty('--d', `${(i % 3) * 0.8}s`);
    lights.append(bulb);
  }

  // Kar: telefonda az, geniş ekranda biraz daha fazla tane
  const snow = document.createElement('div');
  snow.className = 'xmas-snow';
  snow.setAttribute('aria-hidden', 'true');
  const flakes = innerWidth < 600 ? 28 : 45;
  for (let i = 0; i < flakes; i++) {
    const flake = document.createElement('i');
    const size = 3 + Math.random() * 5;
    const duration = 9 + Math.random() * 10;
    flake.style.cssText = [
      `--x:${Math.random() * 100}%`,
      `--s:${size.toFixed(1)}px`,
      `--o:${(0.45 + Math.random() * 0.5).toFixed(2)}`,
      `--t:${duration.toFixed(1)}s`,
      `--d:${(-Math.random() * duration).toFixed(1)}s`,
      `--drift:${(Math.random() * 60 - 30).toFixed(0)}px`,
    ].join(';');
    snow.append(flake);
  }

  // Arka planda, sayfanın altında karlı tepe ve çam ağaçları
  const NS = 'http://www.w3.org/2000/svg';
  const forest = document.createElementNS(NS, 'svg');
  forest.setAttribute('class', 'xmas-forest');
  forest.setAttribute('viewBox', '0 0 1000 200');
  forest.setAttribute('preserveAspectRatio', 'xMidYMax slice');
  forest.setAttribute('aria-hidden', 'true');
  const tree = (x, h, layer, star) => {
    // 3 katlı çam: her kat bir üçgen, üstte kar şapkası
    const w = h * 0.62;
    const base = layer === 'back' ? 178 : 190;
    let d = '';
    for (let k = 0; k < 3; k++) {
      const top = base - h + k * h * 0.24;
      const bottom = base - h * 0.12 - (2 - k) * h * 0.2;
      const half = (w / 2) * (0.55 + k * 0.22);
      d += `M${x} ${top} L${x + half} ${bottom} Q${x} ${bottom - h * 0.06} ${x - half} ${bottom} Z `;
    }
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', `xmas-tree ${layer}`);
    g.innerHTML =
      `<rect x="${x - h * 0.04}" y="${base - h * 0.14}" width="${h * 0.08}" height="${h * 0.16}" class="trunk"/>` +
      `<path d="${d}"/>` +
      `<path class="cap" d="M${x} ${base - h} L${x + w * 0.13} ${base - h + h * 0.2} Q${x} ${base - h + h * 0.15} ${x - w * 0.13} ${base - h + h * 0.2} Z"/>` +
      (star ? `<path class="star" transform="translate(${x} ${base - h - 6}) scale(${h / 120})" d="M0 -10 L2.9 -3.1 L10 -3.1 L4.3 1.4 L6.5 8.5 L0 4.2 L-6.5 8.5 L-4.3 1.4 L-10 -3.1 L-2.9 -3.1 Z"/>` : '');
    forest.append(g);
  };
  // Arka sıra (daha soluk), sonra ön sıra
  [[60, 95], [190, 120], [330, 85], [470, 110], [610, 90], [760, 125], [900, 100]]
    .forEach(([x, h]) => tree(x, h, 'back'));
  const hill = document.createElementNS(NS, 'path');
  hill.setAttribute('class', 'xmas-hill');
  hill.setAttribute('d', 'M0 185 Q 160 168 330 182 T 660 180 T 1000 176 L1000 200 L0 200 Z');
  forest.append(hill);
  [[20, 120], [125, 150, true], [255, 105], [745, 110], [870, 155, true], [975, 115]]
    .forEach(([x, h, star]) => tree(x, h, 'front', star));
  const ground = document.createElementNS(NS, 'path');
  ground.setAttribute('class', 'xmas-ground');
  ground.setAttribute('d', 'M0 192 Q 250 180 500 190 T 1000 188 L1000 200 L0 200 Z');
  forest.append(ground);

  body.prepend(forest, snow, lights);

  // Giriş ekranında başlığın altına etiket
  const subtitle = document.querySelector('#screen-home .subtitle');
  if (subtitle) {
    const badge = document.createElement('p');
    badge.className = 'xmas-badge';
    badge.textContent = '🎄 Mutlu yıllar! 2027\'ye arkadaşlarınla gir';
    subtitle.after(badge);
  }
})();
