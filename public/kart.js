// Oyun sonu paylaşım kartı: sonuçları Instagram story boyutunda (1080×1920) bir resme çizer.
// Resim sadece bu telefonda üretilir, sunucuya gönderilmez.
window.KimKart = (() => {
  const W = 1080;
  const H = 1920;
  const SITE = 'acabakim.com';
  const MODE_EMOJIS = { normal: '😄', kaos: '🔥', ask: '💋', duello: '⚔️', cift: '💞', dostluk: '🤝', benhic: '🙊', bumu: '⚖️', ozel: '✍️' };
  // Sonuç satırlarının solundaki numaralı yuvarlakların renkleri: altın, gümüş, bronz, açık mor
  const RANK_COLORS = ['#ffc845', '#d9dde6', '#eab184', '#e7e0f7'];
  const DISPLAY = '"Fredoka", "Segoe UI", system-ui, sans-serif';
  const BODY = 'ui-rounded, "SF Pro Rounded", "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif';
  const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

  // Renkler sitenin o anki temasından alınır (yılbaşı temasında kırmızı, normalde mor).
  function palette() {
    const css = getComputedStyle(document.documentElement);
    const read = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    return {
      accent: read('--accent', '#7556d9'),
      accentDark: read('--accent-dark', '#5a3fbd'),
      accentSoft: '#f3effb',
      sun: '#ffc845',
      ink: '#2c2640',
      muted: '#8a84a0',
      line: '#ece6f6',
    };
  }

  // iPhone (Safari) "⚖️" gibi emojilerin genişliğini olduğundan dar ölçer; yazı kutudan taşmasın diye
  // her emoji için yazı boyutunun bir kısmı kadar pay eklenir.
  const EMOJI_RE = /\p{Extended_Pictographic}/gu;
  function measure(ctx, text) {
    const size = Number.parseFloat(ctx.font.match(/(\d+(?:\.\d+)?)px/)?.[1] ?? 40);
    const emojis = String(text).match(EMOJI_RE)?.length ?? 0;
    return ctx.measureText(text).width + emojis * size * 0.4;
  }

  const stripEmoji = (text) => String(text).replace(EMOJI_RE, '').replace(/\uFE0F/g, '').replace(/\s{2,}/g, ' ').trim();

  // iPhone emojili yazıları ortalarken ve ölçerken şaşırıyor; bu yüzden emojiler her zaman yazıdan
  // ayrı, sola hizalı ve tahmini genişlikle (yazı boyutunun ~1,15 katı) çizilir.
  function emojiAt(ctx, emoji, centerX, baseline, size) {
    const align = ctx.textAlign;
    ctx.font = `${size}px ${EMOJI}`;
    ctx.textAlign = 'left';
    ctx.fillText(emoji, centerX - size * 0.58, baseline);
    ctx.textAlign = align;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  // Metni verilen genişliğe sığacak şekilde satırlara böler (en fazla maxLines, taşarsa "…").
  function wrap(ctx, text, width, maxLines) {
    const words = String(text).split(/\s+/);
    const lines = [];
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (measure(ctx, test) <= width || !line) line = test;
      else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      lines.length = maxLines;
      let last = lines[maxLines - 1];
      while (last.length && measure(ctx, `${last}…`) > width) last = [...last].slice(0, -1).join('');
      lines[maxLines - 1] = `${last.trimEnd()}…`;
    }
    return lines;
  }

  // Tek satıra sığmayan metni küçülterek sığdırır.
  function fitFont(ctx, text, weight, size, family, width, min) {
    let current = size;
    do {
      ctx.font = `${weight} ${current}px ${family}`;
      if (measure(ctx, text) <= width) break;
      current -= 4;
    } while (current > min);
    return current;
  }

  function loadAvatar(svg) {
    return new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace('<svg ', '<svg width="300" height="300" '))}`;
    });
  }

  function drawLogo(ctx, c, x, y, size) {
    ctx.save();
    ctx.translate(x + size / 2, y + size / 2);
    ctx.rotate(-6 * Math.PI / 180);
    ctx.fillStyle = c.accentDark;
    roundRect(ctx, -size / 2, -size / 2 + 10, size, size, size * 0.32);
    ctx.fill();
    ctx.fillStyle = c.accent;
    roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.32);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${size * 0.62}px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 4);
    ctx.restore();
  }

  async function draw(data) {
    if (document.fonts?.load) {
      await Promise.all([document.fonts.load(`700 80px ${DISPLAY}`), document.fonts.load(`600 80px ${DISPLAY}`)]).catch(() => {});
    }
    const c = palette();
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Zemin: açık renkten temanın rengine doğru hafif bir geçiş ve iki yumuşak daire
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fbf9ff');
    bg.addColorStop(1, c.accentSoft);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = c.accent;
    ctx.beginPath(); ctx.arc(980, 140, 260, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.sun;
    ctx.beginPath(); ctx.arc(60, 1500, 300, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;

    // Üst kısım: logo + "Acaba Kim?"
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 104px ${DISPLAY}`;
    const word1 = 'Acaba ';
    const word2 = 'Kim?';
    const titleWidth = ctx.measureText(word1).width + ctx.measureText(word2).width;
    const logoSize = 112;
    const startX = (W - (logoSize + 34 + titleWidth)) / 2;
    drawLogo(ctx, c, startX, 110, logoSize);
    const textX = startX + logoSize + 34;
    ctx.textAlign = 'left';
    ctx.fillStyle = c.ink;
    ctx.fillText(word1, textX, 205);
    ctx.fillStyle = c.accent;
    ctx.fillText(word2, textX + ctx.measureText(word1).width, 205);

    // Mod etiketi
    // Emoji sabit genişlikte ayrı bir yuvaya, yazı yanına çizilir (emoji ölçüsüne güvenilmez).
    const modeText = `${data.modeLabel} modu`;
    ctx.font = `700 40px ${BODY}`;
    const labelWidth = ctx.measureText(modeText).width;
    const emojiSlot = 60;
    const pillWidth = 36 + emojiSlot + labelWidth + 40;
    const pillX = (W - pillWidth) / 2;
    ctx.fillStyle = '#fff';
    roundRect(ctx, pillX, 280, pillWidth, 76, 38);
    ctx.fill();
    ctx.strokeStyle = c.line;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = c.ink;
    emojiAt(ctx, MODE_EMOJIS[data.mode] ?? '🎲', pillX + 36 + emojiSlot / 2 - 6, 331, 36);
    ctx.font = `700 40px ${BODY}`;
    ctx.textAlign = 'left';
    ctx.fillText(modeText, pillX + 36 + emojiSlot, 332);
    ctx.textAlign = 'center';

    // Ana kart: Gecenin Yıldızı, uyum puanı ya da oyun özeti
    const heroY = 400;
    const heroH = 520;
    ctx.save();
    ctx.shadowColor = 'rgba(50, 30, 90, 0.12)';
    ctx.shadowBlur = 50;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = '#fff';
    roundRect(ctx, 70, heroY, W - 140, heroH, 56);
    ctx.fill();
    ctx.restore();
    ctx.textAlign = 'center';

    if (data.match) {
      emojiAt(ctx, data.matchEmoji, W / 2, heroY + 150, 110);
      ctx.fillStyle = c.muted;
      ctx.font = `800 36px ${BODY}`;
      ctx.fillText(data.mode === 'dostluk' ? 'DOSTLUK UYUMUMUZ' : 'UYUMUMUZ', W / 2, heroY + 225);
      ctx.fillStyle = c.accent;
      ctx.font = `700 190px ${DISPLAY}`;
      ctx.fillText(`${data.match.agreed}/${data.match.total}`, W / 2, heroY + 395);
      ctx.fillStyle = c.ink;
      ctx.font = `700 40px ${BODY}`;
      wrap(ctx, stripEmoji(data.matchText), W - 260, 2).forEach((line, i) => ctx.fillText(line, W / 2, heroY + 460 + i * 50));
    } else if (data.star) {
      emojiAt(ctx, '👑', W / 2, heroY + 100, 86);
      ctx.fillStyle = c.muted;
      ctx.font = `800 36px ${BODY}`;
      ctx.fillText('GECENİN YILDIZI', W / 2, heroY + 156);
      const avatarImage = data.starAvatar ? await loadAvatar(data.starAvatar) : null;
      if (avatarImage) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(W / 2, heroY + 280, 100, 0, Math.PI * 2);
        ctx.fillStyle = c.sun;
        ctx.fill();
        ctx.clip();
        ctx.drawImage(avatarImage, W / 2 - 96, heroY + 184, 192, 192);
        ctx.restore();
      }
      const name = data.star.names.join(' & ');
      const nameY = avatarImage ? heroY + 450 : heroY + 320;
      ctx.fillStyle = c.ink;
      fitFont(ctx, name, 700, 92, DISPLAY, W - 240, 48);
      ctx.fillText(name, W / 2, nameY);
      ctx.fillStyle = c.accent;
      ctx.font = `800 38px ${BODY}`;
      ctx.fillText(`${data.star.wins} soruda zirvede`, W / 2, nameY + 58);
    } else {
      emojiAt(ctx, data.mode === 'bumu' ? '⚖️' : data.mode === 'benhic' ? '🙊' : '🎉', W / 2, heroY + 190, 110);
      ctx.fillStyle = c.ink;
      ctx.font = `700 96px ${DISPLAY}`;
      ctx.fillText('Oyun Özeti', W / 2, heroY + 330);
      ctx.fillStyle = c.muted;
      ctx.font = `700 40px ${BODY}`;
      const playerText = data.playerCount ? `${data.playerCount} kişi oynadık` : '';
      ctx.fillText([playerText, `${data.awards.length} soru`].filter(Boolean).join(' · '), W / 2, heroY + 410);
    }

    // Öne çıkan sonuçlar: alttaki davet yazısına kadar sığdığı kadar (en fazla 4)
    let y = heroY + heroH + 44;
    const rowH = 140;
    const rowGap = 18;
    const bottomLimit = H - 330;
    const rows = data.awards.slice(0, 4).filter((_, i) => y + i * (rowH + rowGap) + rowH <= bottomLimit);
    for (const [index, award] of rows.entries()) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      roundRect(ctx, 70, y, W - 140, rowH, 36);
      ctx.fill();
      ctx.fillStyle = RANK_COLORS[index];
      ctx.beginPath();
      ctx.arc(140, y + rowH / 2, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = c.ink;
      ctx.textAlign = 'center';
      ctx.font = `700 40px ${DISPLAY}`;
      ctx.fillText(String(index + 1), 140, y + rowH / 2 + 14);

      // Sağda yüzde
      ctx.font = `700 46px ${DISPLAY}`;
      const percent = `%${award.percent}`;
      const percentWidth = ctx.measureText(percent).width + 44;
      ctx.fillStyle = c.accentSoft;
      roundRect(ctx, W - 100 - percentWidth, y + (rowH - 76) / 2, percentWidth, 76, 38);
      ctx.fill();
      ctx.fillStyle = c.accent;
      ctx.fillText(percent, W - 100 - percentWidth / 2, y + rowH / 2 + 16);

      // Ortada soru ve kazanan
      ctx.textAlign = 'left';
      const textLeft = 205;
      const textWidth = W - 100 - percentWidth - 30 - textLeft;
      ctx.fillStyle = c.muted;
      ctx.font = `600 31px ${BODY}`;
      const question = wrap(ctx, award.question, textWidth, 1)[0];
      ctx.fillText(question, textLeft, y + 54);
      ctx.fillStyle = c.ink;
      fitFont(ctx, award.answer, 800, 44, BODY, textWidth, 30);
      ctx.fillText(wrap(ctx, award.answer, textWidth, 1)[0], textLeft, y + 106);
      y += rowH + rowGap;
    }

    // Alt kısım: davet
    ctx.textAlign = 'center';
    ctx.fillStyle = c.ink;
    ctx.font = `700 52px ${DISPLAY}`;
    const inviteText = 'Sen de arkadaşlarınla oyna';
    const inviteWidth = ctx.measureText(inviteText).width;
    const inviteX = (W - (inviteWidth + 14 + 52)) / 2;
    ctx.textAlign = 'left';
    ctx.fillText(inviteText, inviteX, H - 250);
    emojiAt(ctx, '👇', inviteX + inviteWidth + 14 + 30, H - 250, 48);
    ctx.textAlign = 'center';
    ctx.font = `700 64px ${DISPLAY}`;
    const siteWidth = ctx.measureText(SITE).width + 120;
    ctx.fillStyle = c.accentDark;
    roundRect(ctx, (W - siteWidth) / 2, H - 200 + 10, siteWidth, 120, 60);
    ctx.fill();
    ctx.fillStyle = c.accent;
    roundRect(ctx, (W - siteWidth) / 2, H - 200, siteWidth, 120, 60);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(SITE, W / 2, H - 118);

    return canvas;
  }

  // --- Önizleme penceresi ---
  let currentBlob = null;
  let currentUrl = null;

  async function open(data) {
    const modal = document.getElementById('share-card');
    const image = document.getElementById('share-card-image');
    const share = document.getElementById('share-card-share');
    const status = document.getElementById('share-card-status');
    modal.hidden = false;
    image.removeAttribute('src');
    image.classList.add('loading');
    status.textContent = 'Kart hazırlanıyor…';
    share.disabled = true;

    const canvas = await draw(data);
    currentBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = URL.createObjectURL(currentBlob);
    image.src = currentUrl;
    image.classList.remove('loading');
    share.disabled = false;

    const file = new File([currentBlob], 'acaba-kim-sonuc.png', { type: 'image/png' });
    const canShare = Boolean(navigator.canShare?.({ files: [file] }));
    share.textContent = canShare ? '📲 Paylaş' : '⬇️ Resmi indir';
    status.textContent = canShare
      ? 'Açılan menüden Instagram\'ı, sonra "Hikaye"yi seç.'
      : 'Resmi indirip istediğin yerde paylaşabilirsin.';
    share.onclick = async () => {
      if (canShare) {
        try {
          await navigator.share({ files: [file], text: `Acaba Kim? oynadık! Sen de oyna: https://${SITE}` });
          return;
        } catch (error) {
          if (error?.name === 'AbortError') return;
        }
      }
      const link = document.createElement('a');
      link.href = currentUrl;
      link.download = 'acaba-kim-sonuc.png';
      document.body.append(link);
      link.click();
      link.remove();
    };
  }

  function close() {
    document.getElementById('share-card').hidden = true;
  }

  document.addEventListener('DOMContentLoaded', () => {
    const modal = document.getElementById('share-card');
    modal?.querySelector('[data-close]')?.addEventListener('click', close);
    modal?.addEventListener('click', (event) => { if (event.target === modal) close(); });
  });

  return { open, draw };
})();
