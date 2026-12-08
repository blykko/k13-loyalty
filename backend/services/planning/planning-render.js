'use strict';
/**
 * Visuel « PLANNING DES COMPÉTITIONS » (1600×900) aux couleurs de la charte K13 2027 :
 *  - en haut : la période dans un cartouche clair, PLANNING au centre, @K13esport à droite ;
 *  - une colonne par jour (pastille arrondie), séparées par de fines lignes ;
 *  - chaque compétition : carte image arrondie, nom en italique, horaire dans une pastille claire ;
 *    plusieurs compétitions le même jour s'empilent ;
 *  - jour sans compétition (ou marqué à la main) : grand « DAY OFF ».
 */
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { COLORS: C, LOGO, registerFonts, TITLE, BODY, fit, roundRect, cover, drawLogo } = require('../brand');

const W = 1600, H = 900;
const COLS = 7, MARGIN = 40, GAP = 18;
const COL_W = (W - MARGIN * 2 - GAP * (COLS - 1)) / COLS;
const PILL_Y = 222, PILL_H = 62;
const AREA_TOP = 305, AREA_BOTTOM = 862;
const TIME_H = 60;

function background(ctx) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, C.turquoise); g.addColorStop(0.5, C.teal); g.addColorStop(1, C.abyss);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Halo doux en haut à droite (rappel du dégradé ton sur ton du maillot)
  const glow = ctx.createRadialGradient(W * 0.9, 40, 10, W * 0.9, 40, 520);
  glow.addColorStop(0, 'rgba(242,249,245,0.22)'); glow.addColorStop(1, 'rgba(242,249,245,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  // Fines lignes blanches obliques, comme sur le maillot
  ctx.save(); ctx.globalAlpha = 0.08; ctx.strokeStyle = C.ivory; ctx.lineWidth = 1.5;
  for (let x = -H; x < W; x += 90) { ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + H * 0.6, 0); ctx.stroke(); }
  ctx.restore();
}

function header(ctx, period, logo) {
  // Période dans un cartouche clair
  ctx.font = BODY(34, 600);
  const pw = Math.max(270, ctx.measureText(period).width + 44);
  ctx.fillStyle = C.ivory; roundRect(ctx, 115, 88, pw, 56, 6); ctx.fill();
  ctx.fillStyle = C.abyss; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(period, 115 + pw / 2, 117);

  // Titre
  ctx.save(); ctx.shadowColor = 'rgba(2,43,44,0.55)'; ctx.shadowOffsetX = 5; ctx.shadowOffsetY = 5; ctx.shadowBlur = 0;
  ctx.fillStyle = C.ivory; ctx.font = TITLE(fit(ctx, 'PLANNING', 600, 104, s => TITLE(s, 700)), 700);
  ctx.textBaseline = 'alphabetic'; ctx.fillText('PLANNING', W / 2, 136); ctx.restore();
  ctx.fillStyle = C.ivory; ctx.font = TITLE(36, 400); ctx.fillText('DES COMPÉTITIONS', W / 2, 178);
  ctx.fillRect(W / 2 - 335, 58, 3, 118); ctx.fillRect(W / 2 + 332, 58, 3, 118);

  // Compte + logo
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.font = BODY(30, 800);
  ctx.fillText('@K13ESPORT', W - 70, 117);
  if (logo) drawLogo(ctx, logo, W - 70 - ctx.measureText('@K13ESPORT').width - 78, 88, 58);
}

function dayPill(ctx, x, label) {
  ctx.fillStyle = C.ivory; roundRect(ctx, x, PILL_Y, COL_W, PILL_H, PILL_H / 2); ctx.fill();
  ctx.fillStyle = C.abyss; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = TITLE(fit(ctx, label, COL_W - 16, 32, s => TITLE(s, 700)), 700);
  ctx.fillText(label, x + COL_W / 2, PILL_Y + PILL_H / 2 + 2);
}

function timePill(ctx, x, y, text) {
  ctx.fillStyle = C.ivory; roundRect(ctx, x, y, COL_W, TIME_H, TIME_H / 2); ctx.fill();
  if (!text) return;
  ctx.fillStyle = C.abyss; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = BODY(fit(ctx, text, COL_W - 20, 34, s => BODY(s, 600)), 600);
  ctx.fillText(text, x + COL_W / 2, y + TIME_H / 2 + 1);
}

function dayOff(ctx, x) {
  const cx = x + COL_W / 2;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(2,43,44,0.6)'; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 4;
  ctx.fillStyle = C.ivory; ctx.font = TITLE(fit(ctx, 'DAY', COL_W - 20, 86, s => TITLE(s)));
  ctx.fillText('DAY', cx, 515); ctx.fillText('OFF', cx, 635);
  ctx.restore();
  timePill(ctx, x, AREA_BOTTOM - TIME_H, '');
}

// Carte : image arrondie (ou visuel K13 par défaut), nom en italique, horaire
async function card(ctx, x, y, h, ev, readImage, logo) {
  const textH = ev.line2 ? 78 : 44;
  const imgH = h - textH - TIME_H - 8;
  ctx.save(); roundRect(ctx, x + 4, y, COL_W - 8, imgH, 34); ctx.clip();
  let img = null;
  if (ev.image && readImage) { try { img = await loadImage(await readImage(ev.image)); } catch { img = null; } }
  if (img) cover(ctx, img, x + 4, y, COL_W - 8, imgH);
  else {
    const g = ctx.createLinearGradient(x, y, x + COL_W, y + imgH);
    g.addColorStop(0, C.lagoon); g.addColorStop(1, C.teal);
    ctx.fillStyle = g; ctx.fillRect(x, y, COL_W, imgH);
    if (logo) { const lh = Math.min(imgH * 0.45, 120); drawLogo(ctx, logo, x + COL_W / 2 - (logo.width * lh / logo.height) / 2, y + imgH / 2 - lh / 2, lh); }
  }
  ctx.restore();

  ctx.fillStyle = C.ivory; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let ty = y + imgH + 26;
  for (const line of [ev.line1, ev.line2].filter(Boolean)) {
    ctx.font = BODY(fit(ctx, line, COL_W - 10, 28, s => BODY(s, 600, 'italic')), 600, 'italic');
    ctx.fillText(line, x + COL_W / 2, ty); ty += 36;
  }
  timePill(ctx, x, y + h - TIME_H, ev.time);
}

/**
 * @param week { period, days: [{ label, off, events: [{ line1, line2, time, image }] }] } (7 jours)
 * @param opts { readImage: async (fichier) => Buffer, logo: chemin du logo }
 * @returns Buffer PNG 1600×900
 */
async function renderPlanning(week, { readImage = null, logo = LOGO } = {}) {
  registerFonts();
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  let logoImg = null;
  try { logoImg = await loadImage(logo); } catch { /* logo absent */ }

  background(ctx);
  header(ctx, week.period, logoImg);

  for (const [i, day] of week.days.entries()) {
    const x = MARGIN + i * (COL_W + GAP);
    dayPill(ctx, x, day.label);
    if (i > 0) { ctx.fillStyle = 'rgba(242,249,245,0.85)'; ctx.fillRect(x - GAP / 2 - 1, AREA_TOP - 8, 2, AREA_BOTTOM - AREA_TOP + 8); }
    const events = day.off ? [] : day.events.slice(0, 3);
    if (!events.length) { dayOff(ctx, x); continue; }
    const h = (AREA_BOTTOM - AREA_TOP - 10 * (events.length - 1)) / events.length;
    for (const [k, ev] of events.entries()) await card(ctx, x, AREA_TOP + k * (h + 10), h, ev, readImage, logoImg);
  }
  return canvas.encode('png');
}

module.exports = { renderPlanning, W, H };
