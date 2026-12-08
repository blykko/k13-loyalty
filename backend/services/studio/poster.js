'use strict';
/**
 * Affiche du Studio (1080×1350, format portrait accepté par X et Instagram), rendue côté serveur
 * avec @napi-rs/canvas. Polices de la charte K13 : Cinzel (titres) et Montserrat (texte),
 * fournies par les paquets npm @fontsource (licence OFL). Couleurs : bleu nuit et cyan K13 (🩵).
 */
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const { CUPS, FORMATS } = require('./cups');

const W = 1080, H = 1350;
const C = { night: '#0B1220', deep: '#0C4A6E', cyan: '#22D3EE', ice: '#A5F3FC', white: '#F8FAFC', navy: '#0F172A' };
const LOGO = path.join(__dirname, '../../../frontend/public/img/k13-logo.png');

// ── Polices (enregistrées une seule fois) ─────────────────────────────────────
let fontsReady = false;
function registerFonts() {
  if (fontsReady) return;
  const dir = pkg => path.join(path.dirname(require.resolve(`@fontsource/${pkg}/package.json`)), 'files');
  for (const w of [700, 900]) GlobalFonts.registerFromPath(path.join(dir('cinzel'), `cinzel-latin-${w}-normal.woff2`), 'K13 Cinzel');
  for (const w of [600, 800]) GlobalFonts.registerFromPath(path.join(dir('montserrat'), `montserrat-latin-${w}-normal.woff2`), 'K13 Montserrat');
  fontsReady = true;
}
const TITLE = (size, w = 900) => `${w} ${size}px "K13 Cinzel"`;
const BODY = (size, w = 800) => `${w} ${size}px "K13 Montserrat"`;

// ── Contenu selon la situation ─────────────────────────────────────────────────
const LABEL = { gameday: 'GAMEDAY', final: 'FINALE', live_top1: 'TOP 1', live: 'EN DIRECT', result: 'RÉSULTATS', qualif: 'QUALIFIÉ', cash: 'CASH', miss: 'RÉSULTATS' };
const num = v => String(v ?? '').replace(/^#/, '');
const playerName = p => p.name || String(p.handle || '').replace(/^@/, '');

function cupName(post) {
  return post.cupName || [FORMATS[post.format], CUPS[post.cup]?.label].filter(Boolean).join(' ') || 'K13 ESPORT';
}

// Titre, sous-titre et lignes de joueurs (modifiables à la main via post.title / post.subtitle)
function content(post) {
  const players = (post.players || []).filter(p => p && (p.name || p.handle));
  const first = players[0] ? playerName(players[0]) : '';
  const top = num(post.top) || num(players.find(p => p.place)?.place);
  const auto = {
    gameday: [cupName(post), [post.time, 'TWITCH.TV/K13ESPORT'].filter(Boolean).join(' • ')],
    final: ['FINALE', cupName(post)],
    live_top1: ['TOP 1', first],
    live: [top ? `TOP #${top}` : 'EN DIRECT', cupName(post)],
    result: [top ? `TOP #${top}` : 'RÉSULTATS', cupName(post)],
    qualif: [post.qual ? `${post.qual} QUALIFIÉS` : 'QUALIFIÉ', cupName(post)],
    cash: [post.gain ? `+${String(post.gain).replace(/^\+/, '')}` : 'CASH', cupName(post)],
    miss: [top ? `TOP #${top}` : 'RÉSULTATS', cupName(post)],
  }[post.kind] || ['K13', cupName(post)];
  const rows = players.map(p => ({ place: num(p.place), name: playerName(p) })).slice(0, 8);
  if (rows.some(r => r.place)) rows.sort((a, b) => (Number(a.place) || 999) - (Number(b.place) || 999));
  return { title: post.title || auto[0], subtitle: post.subtitle ?? auto[1], rows };
}

// ── Outils de dessin ──────────────────────────────────────────────────────────
// Plus grande taille (≤ max) qui fait tenir le texte dans la largeur
function fit(ctx, text, width, max, font) {
  let size = max;
  for (; size > 20; size -= 4) { ctx.font = font(size); if (ctx.measureText(text).width <= width) break; }
  return size;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function cover(ctx, img) {
  const s = Math.max(W / img.width, H / img.height);
  ctx.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
}

function drawBackground(ctx, bg) {
  if (bg) {
    cover(ctx, bg);
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(11,18,32,0.55)'); shade.addColorStop(0.55, 'rgba(11,18,32,0.75)'); shade.addColorStop(1, 'rgba(11,18,32,0.95)');
    ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
    return;
  }
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, C.night); g.addColorStop(1, C.deep);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.12, 10, W * 0.85, H * 0.12, W * 0.9);
  glow.addColorStop(0, 'rgba(34,211,238,0.35)'); glow.addColorStop(1, 'rgba(34,211,238,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  // Rayures diagonales discrètes
  ctx.save(); ctx.globalAlpha = 0.05; ctx.strokeStyle = C.cyan; ctx.lineWidth = 2;
  for (let x = -H; x < W; x += 48) { ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + H, 0); ctx.stroke(); }
  ctx.restore();
}

/**
 * @param post  données du post (kind, cup, format, cupName, players, top, gain, qual, time, date, title, subtitle, hashtag)
 * @param opts  { background: Buffer|null (image de fond), logo: chemin du logo }
 * @returns Buffer PNG
 */
async function renderPoster(post, { background = null, logo = LOGO } = {}) {
  registerFonts();
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const { title, subtitle, rows } = content(post);

  drawBackground(ctx, background ? await loadImage(background) : null);

  // En-tête : logo + compte X
  try { const img = await loadImage(logo); const h = 130; ctx.drawImage(img, 70, 60, img.width * h / img.height, h); } catch { /* logo absent : on continue */ }
  ctx.fillStyle = C.white; ctx.globalAlpha = 0.85; ctx.font = BODY(32, 600); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ctx.fillText('@K13esport', W - 70, 125); ctx.globalAlpha = 1;

  // Pastille de situation
  const label = LABEL[post.kind] || 'K13';
  ctx.font = BODY(34); ctx.textAlign = 'left';
  const pw = ctx.measureText(label).width + 64;
  // Sans joueurs, tout le bloc descend vers le centre de l'affiche
  const shift = rows.length ? 0 : 210;
  const pillY = 270 + shift;
  ctx.fillStyle = C.cyan; roundRect(ctx, 70, pillY, pw, 70, 35); ctx.fill();
  ctx.fillStyle = C.navy; ctx.fillText(label, 102, pillY + 36);

  // Titre
  const tSize = fit(ctx, title.toUpperCase(), W - 140, 190, s => TITLE(s));
  const top0 = 400 + shift;
  ctx.save(); ctx.shadowColor = 'rgba(34,211,238,0.6)'; ctx.shadowBlur = 40;
  ctx.fillStyle = C.white; ctx.font = TITLE(tSize); ctx.textBaseline = 'alphabetic';
  ctx.fillText(title.toUpperCase(), 66, top0 + tSize * 0.8); ctx.restore();
  let y = top0 + tSize * 0.8 + 30;

  // Sous-titre
  if (subtitle) {
    const sSize = fit(ctx, subtitle.toUpperCase(), W - 140, 52, s => BODY(s, 600));
    ctx.fillStyle = C.ice; ctx.font = BODY(sSize, 600); ctx.textBaseline = 'top';
    ctx.fillText(subtitle.toUpperCase(), 70, y); y += sSize + 50;
  }

  // Joueurs
  const rowH = Math.min(96, (H - 150 - y) / Math.max(rows.length, 1) - 14);
  for (const r of rows) {
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; roundRect(ctx, 70, y, W - 140, rowH, 18); ctx.fill();
    ctx.fillStyle = C.cyan; roundRect(ctx, 70, y, 10, rowH, 5); ctx.fill();
    ctx.textBaseline = 'middle';
    let x = 110;
    if (r.place) { ctx.fillStyle = C.cyan; ctx.font = TITLE(Math.round(rowH * 0.5), 700); ctx.fillText(`#${r.place}`, x, y + rowH / 2); x += 170; }
    ctx.fillStyle = C.white; ctx.font = BODY(fit(ctx, r.name.toUpperCase(), W - x - 100, Math.round(rowH * 0.48), s => BODY(s)));
    ctx.fillText(r.name.toUpperCase(), x, y + rowH / 2);
    y += rowH + 14;
  }

  // Pied : date + hashtag
  const date = new Date(post.date || Date.now()).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' });
  ctx.textBaseline = 'alphabetic'; ctx.font = BODY(30, 600); ctx.fillStyle = C.white; ctx.globalAlpha = 0.7;
  ctx.textAlign = 'left'; ctx.fillText(date.replace(/\//g, '.'), 70, H - 70);
  ctx.globalAlpha = 1; ctx.fillStyle = C.cyan; ctx.textAlign = 'right';
  ctx.fillText(post.hashtag === undefined ? '#K13WIN' : post.hashtag, W - 70, H - 70);

  return canvas.encode('png');
}

module.exports = { renderPoster, content, W, H };
