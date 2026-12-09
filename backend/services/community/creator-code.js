'use strict';
/**
 * Lecture d'une capture de la boutique Fortnite pour y repérer le code créateur (K13E par défaut).
 * OCR local (tesseract.js + données anglaises embarquées, aucun service externe). C'est une aide :
 * une capture peut être truquée, le manager garde la main (« Code OK » / « Code pas bon »).
 */
const path = require('path');
const fetch = require('node-fetch');

let worker = null, busy = Promise.resolve();
async function getWorker() {
  if (worker) return worker;
  const { createWorker } = require('tesseract.js');
  const langPath = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
  worker = await createWorker('eng', 1, { langPath, gzip: true, cachePath: path.join(__dirname, '../../../data/ocr-cache'), logger: () => {} });
  return worker;
}

// Variantes que l'OCR confond souvent : 1↔I/L/|, 3↔B/8, E↔F
function codePattern(code) {
  const map = { 1: '[1IL|!]', 3: '[3B8]', E: '[EF]', K: '[KX]', 0: '[0OD]' };
  return new RegExp(`^${code.toUpperCase().split('').map(ch => map[ch] || ch.replace(/[^A-Z0-9]/g, '')).join('')}$`);
}
// Mots lus (le code doit être un mot entier : « K13ESPORT » ne compte pas pour « K13E »)
const words = t => String(t || '').toUpperCase().split(/[\s:;,.'"`()\[\]]+/).filter(Boolean);
const normalize = t => words(t).join(' ');

// Image plus lisible : agrandie, en niveaux de gris, contrastée, texte foncé sur fond clair
async function prepare(buffer) {
  try {
    const { createCanvas, loadImage } = require('@napi-rs/canvas');
    const img = await loadImage(buffer);
    const scale = Math.min(3, Math.max(1, 1800 / img.width));
    const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
    const c = createCanvas(w, h), ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h), px = data.data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const dark = sum / (px.length / 4) < 128;
    for (let i = 0; i < px.length; i += 4) {
      let g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      if (dark) g = 255 - g;
      g = g < 150 ? 0 : 255; // seuil : lettres nettes
      px[i] = px[i + 1] = px[i + 2] = g;
    }
    ctx.putImageData(data, 0, 0);
    return c.toBuffer('image/png');
  } catch { return buffer; }
}

// Cherche le code dans l'image : { found, text } (text = extrait lu, pour le manager)
async function detect(buffer, code = 'K13E') {
  const run = async () => {
    const w = await getWorker();
    const pattern = codePattern(code);
    for (const img of [await prepare(buffer), buffer]) {
      const { data } = await w.recognize(img);
      if (words(data.text).some(w => pattern.test(w))) return { found: true, text: data.text.trim().slice(0, 300) };
    }
    return { found: false, text: '' };
  };
  // Une capture à la fois (l'OCR est gourmand)
  const p = busy.then(run, run);
  busy = p.catch(() => {});
  return p;
}

async function detectUrl(url, code) {
  const res = await fetch(url, { timeout: 15000 });
  if (!res.ok) throw new Error(`image ${res.status}`);
  const buf = await res.buffer();
  if (buf.length > 12 * 1024 * 1024) throw new Error('image trop lourde');
  return detect(buf, code);
}

async function stop() { if (worker) { await worker.terminate(); worker = null; } }

module.exports = { detect, detectUrl, codePattern, normalize, words, stop };
