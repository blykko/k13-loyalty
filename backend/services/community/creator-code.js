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

// Variantes que l'OCR confond souvent : 1↔I/L/|, 3↔B/8, E↔F/8, K↔X/«
function codePattern(code) {
  const map = { 1: '[1IL|!]', 3: '[3B8]', E: '[EF8]', K: '[KX«<]', 0: '[0OD]' };
  return new RegExp(`^${code.toUpperCase().split('').map(ch => map[ch] || ch.replace(/[^A-Z0-9]/g, '')).join('')}$`);
}
// Mots lus (le code doit être un mot entier : « K13ESPORT » ne compte pas pour « K13E »)
const words = t => String(t || '').toUpperCase().split(/[\s:;,.'"`()\[\]]+/).filter(Boolean);
const normalize = t => words(t).join(' ');
// Titre de la fenêtre « Soutenir un créateur » / « Support a Creator » : le code est juste en dessous
const ANCHOR = /^(SOUTENIR|CR[EÉ]ATEUR|SUPPORT|CREATOR)$/i;

// Image en noir et blanc : on garde les pixels clairs (le code est écrit en blanc dans la boutique)
function render(img, box, scale, keep) {
  const { createCanvas } = require('@napi-rs/canvas');
  const w = Math.max(1, Math.round(box.w * scale)), h = Math.max(1, Math.round(box.h * scale));
  const c = createCanvas(w, h), ctx = c.getContext('2d');
  ctx.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h), px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    px[i] = px[i + 1] = px[i + 2] = keep(g) ? 0 : 255;
  }
  ctx.putImageData(data, 0, 0);
  return c.toBuffer('image/png');
}

// Cherche le code dans l'image : { found, text } (text = extrait lu, pour le manager)
async function detect(buffer, code = 'K13E') {
  const run = async () => {
    const w = await getWorker();
    const pattern = codePattern(code);
    const hit = t => words(t).some(x => pattern.test(x));
    await w.setParameters({ tessedit_pageseg_mode: '11' }); // texte épars
    let img;
    try { img = await require('@napi-rs/canvas').loadImage(buffer); } catch {
      const { data } = await w.recognize(buffer);
      return { found: hit(data.text), text: data.text.trim().slice(0, 300) };
    }
    const full = { x: 0, y: 0, w: img.width, h: img.height };
    const scale = Math.min(3, Math.max(1, 2000 / img.width));
    let anchor = null, seen = '';
    // 1) Image entière, plusieurs seuils
    for (const th of [200, 160, 225]) {
      const { data } = await w.recognize(render(img, full, scale, g => g > th), {}, { blocks: true });
      seen = data.text;
      if (hit(data.text)) return { found: true, text: data.text.trim().slice(0, 300) };
      if (!anchor) {
        const ws = (data.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words))).filter(x => ANCHOR.test(x.text));
        if (ws.length) anchor = ws.map(x => ({ x0: x.bbox.x0 / scale, x1: x.bbox.x1 / scale, y0: x.bbox.y0 / scale, y1: x.bbox.y1 / scale }));
      }
    }
    // 2) Zoom sur la zone sous « Soutenir un créateur » (capture petite ou code écrit en petit)
    if (anchor) {
      const x0 = Math.min(...anchor.map(a => a.x0)), x1 = Math.max(...anchor.map(a => a.x1));
      const y0 = Math.min(...anchor.map(a => a.y0)), y1 = Math.max(...anchor.map(a => a.y1));
      const lh = Math.max(4, y1 - y0);
      const box = { x: Math.max(0, x0 - lh), y: Math.max(0, y1), w: 0, h: 0 };
      box.w = Math.min(img.width - box.x, (x1 - x0) * 2.5 + 2 * lh);
      box.h = Math.min(img.height - box.y, lh * 7);
      const zoom = Math.min(8, Math.max(2, 1200 / box.w));
      for (const th of [170, 150, 190, 130]) {
        const { data } = await w.recognize(render(img, box, zoom, g => g > th));
        if (hit(data.text)) return { found: true, text: data.text.trim().slice(0, 300) };
      }
    }
    return { found: false, text: seen.trim().slice(0, 300) };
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
