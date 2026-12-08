'use strict';
/**
 * Graphiques PNG aux couleurs de la charte K13 2027, dessinés côté serveur (@napi-rs/canvas, gratuit) :
 * courbes, barres, camemberts (anneaux) et tuiles de chiffres clés.
 * Utilisés par les rapports sponsors (HTML + PDF) et le récap mensuel de la compta.
 */
const { createCanvas } = require('@napi-rs/canvas');
const { COLORS: C, registerFonts, BODY, TITLE, roundRect, fit } = require('./brand');

// Séries : turquoise d'abord, puis teal, lagon, un accent chaud pour le contraste
const PALETTE = [C.turquoise, C.teal, '#F2B84B', C.lagoon, '#7FD6D6', C.abyss, '#E07A5F', '#9BB7B7'];
const fmt = n => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.0', '')} M` : Math.abs(n) >= 1e4 ? `${Math.round(n / 1e3)} k` : Math.round(n).toLocaleString('fr-FR'));

function frame(width, height, title) {
  registerFonts();
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF'; roundRect(ctx, 0, 0, width, height, 24); ctx.fill();
  ctx.fillStyle = C.teal; ctx.font = TITLE(30, 700); ctx.textBaseline = 'top'; ctx.textAlign = 'left';
  if (title) ctx.fillText(title, 32, 26);
  return { canvas, ctx };
}

// Axes et grille : renvoie la fonction y(valeur)
function axes(ctx, { x0, y0, x1, y1, max, min = 0 }) {
  const span = max - min || 1;
  ctx.strokeStyle = 'rgba(4,84,85,0.12)'; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(4,84,85,0.7)';
  ctx.font = BODY(18, 600); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (let k = 0; k <= 4; k++) {
    const v = min + span * k / 4, y = y1 - (y1 - y0) * k / 4;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    ctx.fillText(fmt(v), x0 - 10, y);
  }
  return v => y1 - (y1 - y0) * (v - min) / span;
}
function legend(ctx, series, x, y) {
  ctx.font = BODY(18, 600); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  for (const [i, s] of series.entries()) {
    ctx.fillStyle = s.color || PALETTE[i % PALETTE.length]; roundRect(ctx, x, y - 8, 16, 16, 4); ctx.fill();
    ctx.fillStyle = C.abyss; ctx.fillText(s.name, x + 24, y); x += ctx.measureText(s.name).width + 56;
  }
}
const niceMax = v => { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); return Math.ceil(v / p * 1.1) * p; };
function xLabels(ctx, labels, xAt, y) {
  ctx.fillStyle = 'rgba(4,84,85,0.8)'; ctx.font = BODY(17, 600); ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  const step = Math.max(1, Math.ceil(labels.length / 12));
  labels.forEach((l, i) => { if (i % step === 0 || i === labels.length - 1) ctx.fillText(l, xAt(i), y); });
}

/** Courbes : { title, labels: [..], series: [{ name, values: [..] }] } */
function lineChart({ title, labels, series }, { width = 1000, height = 460 } = {}) {
  const { canvas, ctx } = frame(width, height, title);
  const all = series.flatMap(s => s.values).filter(Number.isFinite);
  const max = niceMax(Math.max(0, ...all));
  const box = { x0: 100, y0: 110, x1: width - 60, y1: height - 70 };
  const y = axes(ctx, { ...box, max });
  const xAt = i => box.x0 + (box.x1 - box.x0) * (labels.length > 1 ? i / (labels.length - 1) : 0.5);
  for (const [k, s] of series.entries()) {
    const color = s.color || PALETTE[k % PALETTE.length];
    const pts = s.values.map((v, i) => (Number.isFinite(v) ? [xAt(i), y(v)] : null)).filter(Boolean);
    if (!pts.length) continue;
    if (series.length === 1) { // aire sous la courbe
      const g = ctx.createLinearGradient(0, box.y0, 0, box.y1); g.addColorStop(0, 'rgba(18,170,170,0.28)'); g.addColorStop(1, 'rgba(18,170,170,0)');
      ctx.beginPath(); ctx.moveTo(pts[0][0], box.y1); pts.forEach(p => ctx.lineTo(...p)); ctx.lineTo(pts[pts.length - 1][0], box.y1); ctx.closePath();
      ctx.fillStyle = g; ctx.fill();
    }
    ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.stroke();
    ctx.fillStyle = color; for (const p of pts.length <= 31 ? pts : []) { ctx.beginPath(); ctx.arc(p[0], p[1], 4.5, 0, Math.PI * 2); ctx.fill(); }
  }
  xLabels(ctx, labels, xAt, box.y1 + 14);
  if (series.length > 1) legend(ctx, series, 32, 84);
  return canvas.encode('png');
}

/** Barres (groupées si plusieurs séries) : { title, labels, series } */
function barChart({ title, labels, series }, { width = 1000, height = 460 } = {}) {
  const { canvas, ctx } = frame(width, height, title);
  const max = niceMax(Math.max(0, ...series.flatMap(s => s.values).filter(Number.isFinite)));
  const box = { x0: 100, y0: 110, x1: width - 60, y1: height - 70 };
  const y = axes(ctx, { ...box, max });
  const slot = (box.x1 - box.x0) / Math.max(labels.length, 1);
  const barW = Math.min(64, slot * 0.7 / series.length);
  const xAt = i => box.x0 + slot * (i + 0.5);
  for (const [k, s] of series.entries()) {
    ctx.fillStyle = s.color || PALETTE[k % PALETTE.length];
    s.values.forEach((v, i) => {
      if (!Number.isFinite(v) || v <= 0) return;
      const x = xAt(i) - barW * series.length / 2 + barW * k + 2;
      roundRect(ctx, x, y(v), barW - 4, box.y1 - y(v), 6); ctx.fill();
    });
  }
  if (series.length === 1 && labels.length <= 14) { // valeurs au-dessus des barres
    ctx.fillStyle = C.teal; ctx.font = BODY(17, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    series[0].values.forEach((v, i) => { if (v > 0) ctx.fillText(fmt(v), xAt(i), y(v) - 6); });
  }
  xLabels(ctx, labels, xAt, box.y1 + 14);
  if (series.length > 1) legend(ctx, series, 32, 84);
  return canvas.encode('png');
}

/** Anneau de répartition : { title, items: [{ name, value }] } */
function pieChart({ title, items }, { width = 1000, height = 460 } = {}) {
  const { canvas, ctx } = frame(width, height, title);
  const list = items.filter(i => i.value > 0);
  const total = list.reduce((s, i) => s + i.value, 0);
  const cx = 250, cy = height / 2 + 30, r = Math.min(170, height / 2 - 60);
  if (!total) {
    ctx.fillStyle = 'rgba(4,84,85,0.6)'; ctx.font = BODY(22, 600); ctx.textAlign = 'center'; ctx.fillText('Pas encore de données', width / 2, height / 2);
    return canvas.encode('png');
  }
  let a = -Math.PI / 2;
  for (const [i, it] of list.entries()) {
    const da = it.value / total * Math.PI * 2;
    ctx.fillStyle = it.color || PALETTE[i % PALETTE.length];
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, a, a + da); ctx.closePath(); ctx.fill();
    a += da;
  }
  ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.teal; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = TITLE(40, 700); ctx.fillText(fmt(total), cx, cy - 8);
  ctx.font = BODY(16, 600); ctx.fillText('au total', cx, cy + 26);
  ctx.textAlign = 'left';
  list.forEach((it, i) => {
    const ly = 130 + i * 44;
    ctx.fillStyle = it.color || PALETTE[i % PALETTE.length]; roundRect(ctx, 500, ly - 11, 22, 22, 5); ctx.fill();
    ctx.fillStyle = C.abyss; ctx.font = BODY(22, 600); ctx.fillText(it.name, 536, ly);
    ctx.fillStyle = C.teal; ctx.font = BODY(22, 800); ctx.textAlign = 'right';
    ctx.fillText(`${fmt(it.value)} · ${Math.round(it.value / total * 100)} %`, width - 40, ly); ctx.textAlign = 'left';
  });
  return canvas.encode('png');
}

/** Tuiles de chiffres clés : [{ label, value, delta }] (delta en %, facultatif) */
function tiles(items, { width = 1000, perRow = 3 } = {}) {
  registerFonts();
  const rows = Math.ceil(items.length / perRow), tileH = 150, gap = 18;
  const tileW = (width - gap * (perRow - 1)) / perRow;
  const canvas = createCanvas(width, rows * tileH + (rows - 1) * gap);
  const ctx = canvas.getContext('2d');
  items.forEach((it, i) => {
    const x = (i % perRow) * (tileW + gap), y = Math.floor(i / perRow) * (tileH + gap);
    const g = ctx.createLinearGradient(x, y, x + tileW, y + tileH); g.addColorStop(0, C.turquoise); g.addColorStop(1, C.teal);
    ctx.fillStyle = g; roundRect(ctx, x, y, tileW, tileH, 22); ctx.fill();
    ctx.fillStyle = C.ivory; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.font = BODY(fit(ctx, it.label.toUpperCase(), tileW - 48, 19, sz => BODY(sz, 600)), 600); ctx.fillText(it.label.toUpperCase(), x + 24, y + 20);
    ctx.font = TITLE(52, 700); ctx.fillText(typeof it.value === 'number' ? fmt(it.value) : String(it.value), x + 24, y + 52);
    if (Number.isFinite(it.delta)) {
      const txt = `${it.delta >= 0 ? '▲' : '▼'} ${Math.abs(it.delta).toFixed(1).replace('.', ',')} % vs mois précédent`;
      ctx.font = BODY(17, 800); ctx.fillStyle = it.delta >= 0 ? C.ivory : '#FFD7CC'; ctx.fillText(txt, x + 24, y + 116);
    }
  });
  return canvas.encode('png');
}

module.exports = { lineChart, barChart, pieChart, tiles, PALETTE, fmt };
