'use strict';
/**
 * Affiches gameday et résultats, calées sur les affiches K13 (format 4:5, repères mesurés sur les modèles 1200×1500) :
 *  - gameday : « [ K13 ESPORT ] » + vague rose en haut à gauche, filet blanc, GAME (fin) / DAY (gras) en haut à droite,
 *    grand « 7 » bleu, nom de la cup en bleu (serif fine) en bas à gauche, petits carrés rose et bleu ;
 *  - résultats : filets roses en haut et en bas, « QUALIFIED RESULTS » + « 10 // 27 // 2026 » sous l'en-tête,
 *    bloc bleu + RES / ULTS (gras italique), étiquettes roses « #74 » + « K13 FIREN » à droite, cup en bas à gauche.
 *
 * Affiches de la bibliothèque (faites sous Photoshop) :
 *  - gameday d'une cup : utilisée telle quelle (rien n'est ajouté) ; gameday sans nom de cup : on écrit le nom ;
 *  - résultats : fond exporté SANS la date ni les tops ; on écrit « QUALIFIED RESULTS », la date et les tops
 *    aux mêmes endroits que sur le modèle (et le nom de la cup si l'affiche sert à toutes les cups).
 * Sans affiche : fond clair dessiné (dépannage : les vraies affiches viennent de la bibliothèque).
 */
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
const { fit, roundRect, cover, transparentLogo } = require('../brand');

const W = 1080;
const H = 1350;
const S = W / 1200; // les repères sont mesurés sur les modèles en 1200×1500
const K = { blue: '#1AA6EE', blue2: '#33C2F7', pink: '#F27BAC', white: '#FFFFFF', grey: '#4A4E63' };

let fonts = false;
function registerFonts() {
  if (fonts) return;
  const dir = pkg => path.join(path.dirname(require.resolve(`@fontsource/${pkg}/package.json`)), 'files');
  // Une famille par graisse (le choix par graisse n'est pas fiable avec @napi-rs/canvas) ; Inter ≈ Helvetica des modèles
  for (const w of [300, 400, 500, 700, 900]) GlobalFonts.registerFromPath(path.join(dir('inter'), `inter-latin-${w}-normal.woff2`), `K13 Sans ${w}`);
  GlobalFonts.registerFromPath(path.join(dir('montserrat'), 'montserrat-latin-900-italic.woff2'), 'K13 Sans Italic');
  GlobalFonts.registerFromPath(path.join(dir('cinzel'), 'cinzel-latin-400-normal.woff2'), 'K13 Display');
  fonts = true;
}
const SANS = (size, w = 400) => `${size}px "K13 Sans ${w}"`;
const ITALIC = size => `${size}px "K13 Sans Italic"`;
const DISPLAY = size => `${size}px "K13 Display"`;

const upper = s => String(s || '').trim().toUpperCase();
function parisParts(iso) {
  const d = new Date(iso || Date.now());
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(Number.isNaN(d.getTime()) ? new Date() : d).map(x => [x.type, x.value]));
  return { y: p.year, m: p.month, d: p.day };
}
const withK13 = name => (/^k13\b/i.test(name) ? upper(name) : `K13 ${upper(name)}`);
const isFncs = post => post.cup === 'fncs' || post.cup === 'div' || /\bfncs\b/i.test(post.cupName || '');
/** Nom en deux lignes équilibrées : « EVAL / CUP », « PERFORMANCE / EVALUATION » */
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
// Texte blanc lisible sur les fonds clairs (légère ombre, comme sur les modèles)
function soft(ctx, on = true) {
  ctx.shadowColor = on ? 'rgba(30,40,70,0.28)' : 'transparent';
  ctx.shadowBlur = on ? 10 : 0;
  ctx.shadowOffsetX = 0; ctx.shadowOffsetY = on ? 1 : 0;
}
function spaced(ctx, text, x, y, gap) {
  for (const ch of text) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + gap; }
}
const spacedWidth = (ctx, text, gap) => [...text].reduce((w, ch) => w + ctx.measureText(ch).width + gap, -gap);

// ── Fond dessiné (sans affiche) ──
function paper(ctx) {
  const g = ctx.createLinearGradient(0, 0, 1200, 1500);
  g.addColorStop(0, '#E4E3EE'); g.addColorStop(0.55, '#D9DDE8'); g.addColorStop(1, '#CBD3E0');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1200, 1500);
  // Halos clairs (aspect brumeux des affiches)
  for (const [x, y, r, c] of [[980, 260, 420, 'rgba(255,255,255,0.55)'], [200, 1150, 520, 'rgba(255,255,255,0.45)'], [1100, 1100, 380, 'rgba(125,210,250,0.25)'], [150, 300, 300, 'rgba(240,190,220,0.18)']]) {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, c); rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, 1200, 1500);
  }
  // Grain
  ctx.save(); ctx.globalAlpha = 0.05; ctx.fillStyle = '#20263A';
  for (let i = 0; i < 9000; i++) ctx.fillRect((i * 7919) % 1200, (i * 104729) % 1500, 1.4, 1.4);
  ctx.restore();
}
function seven(ctx) {
  const g = ctx.createLinearGradient(400, 262, 1140, 1000);
  g.addColorStop(0, K.blue); g.addColorStop(1, K.blue2);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(330, 262); ctx.lineTo(1100, 262); ctx.lineTo(760, 960); ctx.lineTo(560, 960); ctx.lineTo(805, 452); ctx.lineTo(430, 452); ctx.closePath();
  ctx.fill();
}
function squares(ctx) {
  ctx.fillStyle = K.pink; ctx.fillRect(1128, 1403, 30, 30);
  ctx.fillStyle = K.blue; ctx.fillRect(1098, 1433, 30, 30);
}
function pinkEdges(ctx) {
  const g = ctx.createLinearGradient(0, 0, 1200, 0);
  g.addColorStop(0, '#F59AC1'); g.addColorStop(0.5, '#F27BAC'); g.addColorStop(1, '#F59AC1');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1200, 13); ctx.fillRect(0, 1487, 1200, 13);
}
function wave(ctx, x, y) {
  ctx.save(); soft(ctx, false); ctx.strokeStyle = K.pink; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y + 6);
  for (let i = 0; i < 3; i++) ctx.quadraticCurveTo(x + 6 + i * 12, y - 10, x + 12 + i * 12, y + 6);
  ctx.stroke(); ctx.restore();
}
async function header(ctx, post, { line = false, logoY = 130 } = {}) {
  soft(ctx); ctx.fillStyle = K.white; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = SANS(21, 400);
  const label = '[ K13 ESPORT ]';
  ctx.fillText(label, 45, 64);
  wave(ctx, 45 + ctx.measureText(label).width + 16, 56);
  if (line) { ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(270, 72, 620, 2); }
  const lg = await loadImage(await transparentLogo()).catch(() => null);
  let x = 45;
  if (lg) { const h = 34; const w = lg.width * h / lg.height; ctx.drawImage(lg, x, logoY, w, h); x += w + 14; }
  ctx.fillStyle = K.white; ctx.font = SANS(24, 900);
  ctx.fillText(isFncs(post) ? 'FNCS' : 'FORTNITE', x, logoY + 29);
  soft(ctx, false);
}

// Nom de la cup en bas à gauche (bleu, serif fine) + légende « FORTNITE EVAL CUP »
function cupTitle(ctx, post) {
  const lines = twoLines(post.cupName || 'GAMEDAY');
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const size = Math.min(...lines.map(l => fit(ctx, l, 560, 150, DISPLAY)));
  ctx.font = DISPLAY(size); ctx.fillStyle = K.blue;
  let y = 1385 - (lines.length - 1) * size * 0.95;
  for (const l of lines) { ctx.fillText(l, 52, y); y += size * 0.95; }
  const caption = upper(`${isFncs(post) ? '' : 'FORTNITE '}${post.cupName || ''}`);
  ctx.fillStyle = K.grey; ctx.font = SANS(fit(ctx, caption, 520, 14, s => SANS(s, 500)), 500);
  ctx.fillText(caption, 88, 1421);
}

async function drawGameday(ctx, post, { drawn, template }) {
  if (template && template.label) return; // affiche de la cup : telle quelle
  if (drawn) {
    seven(ctx);
    await header(ctx, post, { line: true, logoY: 92 });
    soft(ctx); ctx.fillStyle = K.white; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.font = SANS(88, 300); ctx.fillText('GAME', 1142, 103);
    ctx.font = SANS(58, 900); ctx.fillText('DAY', 1142, 158);
    const sub = upper(post.subtitle || [post.format, isFncs(post) ? 'FNCS' : ''].filter(Boolean).join(' '));
    if (sub) { ctx.textAlign = 'left'; ctx.font = SANS(11, 500); spaced(ctx, sub, 1142 - spacedWidth(ctx, sub, 5), 174, 5); }
    soft(ctx, false);
    squares(ctx);
  }
  cupTitle(ctx, post);
}

async function drawResults(ctx, post, { drawn, template }) {
  if (drawn) {
    pinkEdges(ctx);
    await header(ctx, post, { logoY: 133 });
    // Bloc bleu + RES / ULTS
    const g = ctx.createLinearGradient(640, 0, 865, 0);
    g.addColorStop(0, 'rgba(26,166,238,0)'); g.addColorStop(0.25, K.blue); g.addColorStop(1, K.blue2);
    ctx.fillStyle = g; ctx.fillRect(640, 92, 225, 96);
    soft(ctx); ctx.fillStyle = K.white; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.font = ITALIC(148); ctx.fillText('RES', 1150, 188); ctx.fillText('ULTS', 1150, 300);
    soft(ctx, false);
    squares(ctx);
  }
  // Sous-titre et date, sous « [ K13 ESPORT ] »
  const { y, m, d } = parisParts(post.date);
  soft(ctx); ctx.fillStyle = K.white; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = SANS(13, 700); ctx.fillText(upper(post.subtitle || 'QUALIFIED RESULTS'), 45, 104);
  ctx.font = SANS(12, 400); ctx.fillText(`${m}  //  ${d}  //  ${y}`, 45, 118);

  // Tops : étiquette rose « #74 » alignée à droite sur x = 1000, puis « K13 FIREN »
  const rows = (post.players || []).filter(p => p.name || p.handle)
    .sort((a, b) => (a.place || 1e9) - (b.place || 1e9)).slice(0, 10);
  let cy = 352;
  for (const p of rows) {
    soft(ctx, false);
    if (p.place) {
      const tag = `#${p.place.toLocaleString('en-US')}`;
      ctx.font = SANS(tag.length > 4 ? 12 : 18, 400);
      const tw = Math.max(52, ctx.measureText(tag).width + 14);
      ctx.fillStyle = K.pink; roundRect(ctx, 1000 - tw, cy - 14, tw, 28, 2); ctx.fill();
      ctx.fillStyle = K.white; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(tag, 1000 - tw / 2, cy + 1);
    }
    const name = withK13(p.name || p.handle);
    soft(ctx); ctx.fillStyle = K.white; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = SANS(fit(ctx, name, 185, 19, s => SANS(s, 400)), 400);
    ctx.fillText(name, 1006, cy + 1);
    cy += 43;
  }
  // Cup en bas à gauche, sauf si l'affiche de la cup l'a déjà
  if (!(template && template.label)) {
    soft(ctx); ctx.fillStyle = K.white; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = SANS(13, 500); ctx.fillText(upper(post.cupName || 'CUP'), 58, 1434);
  }
  soft(ctx, false);
}

/**
 * @param post  données du post Studio (kind gameday ou result)
 * @param opts  { background: Buffer|null (fond envoyé à la main, traité comme une affiche sans nom de cup),
 *               template: { image: Buffer, label } | null (affiche de la bibliothèque) }
 * @returns Buffer PNG 1080×1350
 */
async function renderK13(post, { background = null, template = null } = {}) {
  registerFonts();
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.scale(S, S);
  const source = background || template?.image || null;
  const tpl = background ? { label: '' } : template;
  if (source) cover(ctx, await loadImage(source), 0, 0, 1200, 1500);
  else paper(ctx);
  const opts = { drawn: !source, template: source ? tpl : null };
  if (post.kind === 'result') await drawResults(ctx, post, opts);
  else await drawGameday(ctx, post, opts);
  return canvas.encode('png');
}

module.exports = { renderK13, twoLines, W, H };
