'use strict';
/**
 * Affiche du Studio (1080×1350, format portrait accepté par X et Instagram), rendue côté serveur
 * avec @napi-rs/canvas. Polices de la charte K13 : Cinzel (titres) et Montserrat (texte),
 * fournies par les paquets npm @fontsource (licence OFL). Couleurs : charte 2027 (turquoise, deep teal, ivory).
 */
const path = require('path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { COLORS, LOGO, registerFonts, TITLE, BODY, fit: fitText, roundRect, cover: coverBox, drawLogo } = require('../brand');
const { CUPS, FORMATS } = require('./cups');

const W = 1080, H = 1350;
// Couleurs de la charte 2027 (voir backend/services/brand.js)
const C = { night: COLORS.abyss, deep: COLORS.teal, cyan: COLORS.turquoise, ice: COLORS.lagoon, white: COLORS.ivory, navy: COLORS.abyss };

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
const fit = (ctx, text, width, max, font) => fitText(ctx, text, width, max, font, 20);
const cover = (ctx, img) => coverBox(ctx, img, 0, 0, W, H);

function drawBackground(ctx, bg) {
  if (bg) {
    cover(ctx, bg);
    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(2,43,44,0.5)'); shade.addColorStop(0.55, 'rgba(2,43,44,0.75)'); shade.addColorStop(1, 'rgba(2,43,44,0.95)');
    ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
    return;
  }
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, C.deep); g.addColorStop(1, C.night);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.12, 10, W * 0.85, H * 0.12, W * 0.9);
  glow.addColorStop(0, 'rgba(18,170,170,0.45)'); glow.addColorStop(1, 'rgba(18,170,170,0)');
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
  try { drawLogo(ctx, await loadImage(logo), 70, 60, 130); } catch { /* logo absent : on continue */ }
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
  ctx.fillStyle = C.white; ctx.fillText(label, 102, pillY + 36);

  // Titre
  const tSize = fit(ctx, title.toUpperCase(), W - 140, 190, s => TITLE(s));
  const top0 = 400 + shift;
  ctx.save(); ctx.shadowColor = 'rgba(18,170,170,0.6)'; ctx.shadowBlur = 40;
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
