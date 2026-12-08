'use strict';
/**
 * Charte graphique K13 (Brand Guidelines 2027) partagée par tous les visuels générés :
 * couleurs, polices (Cinzel pour les titres, Montserrat pour les infos) et outils de dessin canvas.
 * Polices fournies par les paquets npm @fontsource (licence OFL).
 */
const path = require('path');
const { GlobalFonts } = require('@napi-rs/canvas');

// Palette 2027 : le turquoise d'abord, jamais de fond noir pur
const COLORS = {
  turquoise: '#12AAAA', // couleur principale
  teal: '#045455',      // contraste, titres
  lagoon: '#23B2B3',    // ton sur ton, dégradés doux
  ivory: '#F2F9F5',     // texte sur fond sombre
  abyss: '#022B2C',     // fonds très sombres
};
const LOGO = path.join(__dirname, '../../frontend/public/img/k13-logo.png');

let fontsReady = false;
function registerFonts() {
  if (fontsReady) return;
  const dir = pkg => path.join(path.dirname(require.resolve(`@fontsource/${pkg}/package.json`)), 'files');
  for (const w of [400, 700, 900]) GlobalFonts.registerFromPath(path.join(dir('cinzel'), `cinzel-latin-${w}-normal.woff2`), 'K13 Cinzel');
  for (const w of [600, 800]) {
    GlobalFonts.registerFromPath(path.join(dir('montserrat'), `montserrat-latin-${w}-normal.woff2`), 'K13 Montserrat');
    GlobalFonts.registerFromPath(path.join(dir('montserrat'), `montserrat-latin-${w}-italic.woff2`), 'K13 Montserrat Italic');
  }
  fontsReady = true;
}
const TITLE = (size, w = 900) => `${w} ${size}px "K13 Cinzel"`;
const BODY = (size, w = 800, style = '') => (style === 'italic' ? `italic ${w} ${size}px "K13 Montserrat Italic"` : `${w} ${size}px "K13 Montserrat"`);

// Plus grande taille (≤ max) qui fait tenir le texte dans la largeur
function fit(ctx, text, width, max, font, min = 12) {
  let size = max;
  for (; size > min; size -= 2) { ctx.font = font(size); if (ctx.measureText(text).width <= width) break; }
  return size;
}
function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y); ctx.arcTo(x + w, y, x + w, y + h, rr); ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr); ctx.arcTo(x, y, x + w, y, rr); ctx.closePath();
}
// Image qui remplit le cadre (x, y, w, h) sans être déformée
function cover(ctx, img, x, y, w, h) {
  const s = Math.max(w / img.width, h / img.height);
  ctx.drawImage(img, x + (w - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s);
}

// Logo K13 (blanc sur fond noir) : mode « screen » pour effacer le fond noir sur nos dégradés
function drawLogo(ctx, img, x, y, h) {
  const w = img.width * h / img.height;
  ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.drawImage(img, x, y, w, h); ctx.restore();
  return w;
}

module.exports = { COLORS, LOGO, registerFonts, TITLE, BODY, fit, roundRect, cover, drawLogo };
