'use strict';
/**
 * Affiches gameday et résultats au style des affiches K13 (fond clair gris-lavande, bleu et rose) :
 *  - gameday : « [ K13 ESPORT ] », GAME / DAY en haut à droite, grande forme bleue, nom de la cup en bas à gauche ;
 *  - résultats : RES / ULTS sur un bloc bleu, étiquettes roses « #74 » + « K13 FIREN », date « 10 // 27 // 2026 ».
 * Affiche de la bibliothèque :
 *  - « complete » : gameday utilisé tel quel ; résultats : seuls les joueurs, la date et la cup sont ajoutés ;
 *  - « clean » (ou fond envoyé à la main) : fond vierge, tous les textes sont écrits ici.
 * Sans affiche : fond dessiné.
 */
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { registerFonts, BODY, fit, roundRect, cover, transparentLogo } = require('../brand');
const { CUPS, FORMATS } = require('./cups');

const W = 1080;
const H = 1350;
const K = { paper: '#E9E8F0', paper2: '#D6D5E3', ink: '#17171F', blue: '#2D5BFF', pink: '#FF4FA3', white: '#FFFFFF' };
const M = 60; // marge

// Logo K13 teinté (le PNG est blanc : on le passe en encre sombre pour le fond clair)
let inkLogo = null;
async function logo() {
  if (inkLogo) return inkLogo;
  const img = await loadImage(await transparentLogo());
  const c = createCanvas(img.width, img.height);
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = K.ink; x.fillRect(0, 0, img.width, img.height);
  inkLogo = c;
  return c;
}

function paper(ctx) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, K.paper); g.addColorStop(1, K.paper2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Trame fine
  ctx.save(); ctx.globalAlpha = 0.06; ctx.strokeStyle = K.ink; ctx.lineWidth = 1;
  for (let y = 0; y < H; y += 6) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.restore();
}
function squares(ctx) {
  ctx.fillStyle = K.pink; ctx.fillRect(W - M - 84, H - M - 84, 40, 40);
  ctx.fillStyle = K.blue; ctx.fillRect(W - M - 40, H - M - 40, 40, 40);
}
// Petite vague rose (signature des affiches K13)
function wave(ctx, x, y) {
  ctx.save(); ctx.strokeStyle = K.pink; ctx.lineWidth = 6; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(x, y + 10); ctx.lineTo(x + 10, y - 8); ctx.lineTo(x + 20, y + 10); ctx.lineTo(x + 30, y - 8); ctx.lineTo(x + 40, y + 10); ctx.stroke();
  ctx.restore();
}
async function header(ctx, { right = 'FORTNITE' } = {}) {
  ctx.fillStyle = K.ink; ctx.font = BODY(30, 800); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const label = '[ K13 ESPORT ]';
  ctx.fillText(label, M, 80);
  wave(ctx, M + ctx.measureText(label).width + 20, 80);
  const lg = await logo().catch(() => null);
  let x = M;
  if (lg) { const h = 64; const w = lg.width * h / lg.height; ctx.drawImage(lg, M, 120, w, h); x += w + 24; }
  ctx.fillStyle = K.ink; ctx.font = BODY(30, 800); ctx.fillText(right, x, 152);
  ctx.fillRect(M, 210, 380, 3);
}

const upper = s => String(s || '').toUpperCase();
// Nom en deux lignes équilibrées : « PERFORMANCE / EVALUATION »
function twoLines(text) {
  const words = upper(text).split(/\s+/).filter(Boolean);
  if (words.length < 2) return [words.join(' ')];
  let best = null;
  for (let k = 1; k < words.length; k++) {
    const a = words.slice(0, k).join(' '), b = words.slice(k).join(' ');
    const score = Math.max(a.length, b.length);
    if (!best || score < best.score) best = { lines: [a, b], score };
  }
  return best.lines;
}
const pad = n => String(n).padStart(2, '0');
function parisParts(iso) {
  const d = new Date(iso || Date.now());
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(Number.isNaN(d.getTime()) ? new Date() : d).map(x => [x.type, x.value]));
  return { y: p.year, m: p.month, d: p.day };
}
const withK13 = name => (/^k13\b/i.test(name) ? upper(name) : `K13 ${upper(name)}`);
const brandOf = post => (post.cup === 'fncs' || post.cup === 'div' || /\bfncs\b/i.test(post.cupName || '') ? 'FNCS' : 'FORTNITE');

async function drawGameday(ctx, post, { text }) {
  if (!text) return;
  await header(ctx, { right: brandOf(post) });
  // GAME / DAY
  ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = K.ink;
  ctx.font = BODY(124, 600); ctx.fillText('GAME', W - M, 190);
  ctx.font = BODY(124, 800); ctx.fillText('DAY', W - M, 310);
  const sub = upper(post.subtitle || [FORMATS[post.format], post.cup !== 'autre' ? CUPS[post.cup]?.label : ''].filter(Boolean).join(' '));
  if (sub) { ctx.fillStyle = K.blue; ctx.font = BODY(fit(ctx, sub, 520, 32, s => BODY(s, 800)), 800); ctx.fillText(sub, W - M, 360); }

  // Nom de la cup en bas à gauche
  const lines = twoLines(post.cupName || 'GAMEDAY');
  const size = Math.min(...lines.map(l => fit(ctx, l, 580, 130, s => BODY(s, 600))));
  ctx.textAlign = 'left'; ctx.fillStyle = K.blue; ctx.font = BODY(size, 600);
  let y = H - 250 - (lines.length - 1) * size;
  for (const l of lines) { ctx.fillText(l, M, y); y += size; }
  // Légende : « FORTNITE EVAL CUP » + jour et heure
  const caption = upper(`${brandOf(post) === 'FNCS' ? '' : 'FORTNITE '}${post.cupName || ''}`).trim();
  ctx.fillStyle = K.ink; ctx.font = BODY(fit(ctx, caption, 560, 28, s => BODY(s, 800)), 800); ctx.fillText(caption, M, H - 170);
  const { m, d } = parisParts(post.date);
  ctx.font = BODY(26, 600); ctx.globalAlpha = 0.75;
  ctx.fillText(`${d}.${m}${post.time ? ` · ${upper(post.time)}` : ''}`, M, H - 130); ctx.globalAlpha = 1;
}

async function drawResults(ctx, post, { title }) {
  // Affiche prête : l'en-tête et le titre y sont déjà, on ajoute la date, les joueurs et la cup
  if (title) await header(ctx, { right: brandOf(post) });
  const { y: yy, m, d } = parisParts(post.date);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillStyle = K.ink;
  ctx.font = BODY(30, 800); ctx.fillText(upper(post.subtitle || 'RESULTS'), W - M, 80);
  ctx.font = BODY(30, 600); ctx.fillText(`${m} // ${d} // ${yy}`, W - M, 130);

  if (title) {
    // RES / ULTS sur un bloc bleu
    ctx.fillStyle = K.blue; ctx.fillRect(0, 300, 700, 420);
    ctx.fillStyle = K.white; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = BODY(220, 800, 'italic'); ctx.fillText('RES', M - 10, 490); ctx.fillText('ULTS', M - 10, 690);
  }

  // Joueurs : étiquette rose « #74 » puis « K13 FIREN »
  const rows = (post.players || []).filter(p => p.name || p.handle)
    .sort((a, b) => (a.place || 99999) - (b.place || 99999)).slice(0, 10);
  const top = 780, bottom = H - 140;
  const rowH = Math.min(78, Math.floor((bottom - top) / Math.max(rows.length, 1)) - 12);
  let y = top;
  for (const p of rows) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    let x = M;
    if (p.place) {
      const tag = `#${p.place.toLocaleString('en-US')}`;
      const ts = Math.round(rowH * (tag.length > 4 ? 0.42 : 0.55));
      ctx.font = BODY(ts, 800);
      const tw = Math.max(rowH * 1.4, ctx.measureText(tag).width + 36);
      ctx.fillStyle = K.pink; roundRect(ctx, x, y, tw, rowH, 10); ctx.fill();
      ctx.fillStyle = K.white; ctx.textAlign = 'center'; ctx.fillText(tag, x + tw / 2, y + rowH / 2 + 2);
      x += tw + 20; ctx.textAlign = 'left';
    }
    const name = withK13(p.name || p.handle);
    ctx.fillStyle = K.ink; ctx.font = BODY(fit(ctx, name, W - x - 200, Math.round(rowH * 0.6), s => BODY(s, 800)), 800);
    ctx.fillText(name, x, y + rowH / 2 + 2);
    y += rowH + 12;
  }
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = K.ink; ctx.font = BODY(28, 800);
  ctx.fillText(upper(post.cupName || [FORMATS[post.format], CUPS[post.cup]?.label].filter(Boolean).join(' ')), M, H - M - 6);
}

/**
 * @param post     données du post Studio (kind gameday ou result)
 * @param opts     { background: Buffer|null (fond envoyé à la main), template: { image: Buffer, mode } | null }
 * @returns Buffer PNG 1080×1350
 */
async function renderK13(post, { background = null, template = null } = {}) {
  registerFonts();
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const source = background || template?.image || null;
  const complete = !background && template?.mode === 'complete';

  if (source) cover(ctx, await loadImage(source), 0, 0, W, H);
  else {
    paper(ctx);
    if (post.kind === 'gameday') {
      // Grande forme bleue en « 7 »
      ctx.fillStyle = K.blue; ctx.globalAlpha = 0.92;
      ctx.beginPath(); ctx.moveTo(330, 470); ctx.lineTo(W, 470); ctx.lineTo(W, 600); ctx.lineTo(760, H); ctx.lineTo(560, H); ctx.lineTo(900, 600); ctx.lineTo(330, 600); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;
    }
    squares(ctx);
  }

  if (post.kind === 'result') await drawResults(ctx, post, { title: !complete });
  else await drawGameday(ctx, post, { text: !complete });
  return canvas.encode('png');
}

module.exports = { renderK13, twoLines, W, H };
