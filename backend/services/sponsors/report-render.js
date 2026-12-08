'use strict';
/**
 * Rendu d'un rapport sponsor en HTML (autonome, images intégrées) et en PDF (pdfkit, gratuit),
 * avec les graphiques PNG de charts.js, le logo K13 et celui du sponsor.
 */
const PDFDocument = require('pdfkit');
const charts = require('../charts');
const { COLORS: C, transparentLogo, FONT_FILES } = require('../brand');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euros = cents => `${(cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

// Graphiques en PNG (dans l'ordre du rapport)
async function renderImages(report) {
  const tiles = report.tiles.length ? await charts.tiles(report.tiles) : null;
  const list = [];
  for (const c of report.charts) {
    const png = c.type === 'pie' ? await charts.pieChart(c) : c.type === 'bar' ? await charts.barChart(c) : await charts.lineChart(c);
    list.push({ title: c.title, png });
  }
  return { tiles, charts: list, logo: await transparentLogo() };
}

const dataUri = (buf, type = 'image/png') => `data:${type};base64,${buf.toString('base64')}`;

function promoLines(report) {
  const p = report.promo;
  if (!p) return [];
  if (!p.current) return [`Code ${p.code} : pas encore de chiffres transmis pour ce mois.`];
  return [`Code ${p.code} : ${p.current.uses} utilisation(s)${p.current.revenue_cents ? `, ${euros(p.current.revenue_cents)} de ventes` : ''}.`, p.current.note].filter(Boolean);
}

function renderHtml(report, images, { sponsorLogo = null, generatedAt = new Date() } = {}) {
  const s = report.sponsor;
  const section = (title, body) => `<section><h2>${esc(title)}</h2>${body}</section>`;
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Rapport ${esc(report.monthLabel)}${s ? ` · ${esc(s.name)}` : ''} · K13 Esport</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  body{margin:0;background:${C.ivory};color:${C.teal};font-family:Montserrat,Arial,sans-serif}
  header{background:linear-gradient(120deg,${C.turquoise},${C.teal} 60%,${C.abyss});color:${C.ivory};padding:36px 48px;display:flex;align-items:center;gap:28px}
  header img{height:72px} header .sp{margin-left:auto;background:#fff;border-radius:14px;padding:10px 16px}
  header .sp img{height:56px;display:block}
  h1{font-family:Cinzel,Georgia,serif;font-size:34px;margin:0;letter-spacing:.5px} header p{margin:6px 0 0;opacity:.9}
  main{max-width:1040px;margin:0 auto;padding:32px 20px 60px}
  h2{font-family:Cinzel,Georgia,serif;color:${C.teal};border-bottom:3px solid ${C.turquoise};padding-bottom:6px;margin:38px 0 16px}
  img.chart{width:100%;border-radius:18px;box-shadow:0 4px 18px rgba(4,84,85,.12);margin:10px 0}
  ul{line-height:1.7} footer{text-align:center;font-size:13px;opacity:.7;padding:20px}
</style></head><body>
<header><img src="${dataUri(images.logo)}" alt="K13 Esport"><div><h1>Rapport mensuel · ${esc(report.monthLabel)}</h1>
<p>${s ? `Préparé pour ${esc(s.name)}` : 'K13 Esport'}</p></div>${sponsorLogo ? `<div class="sp"><img src="${dataUri(sponsorLogo.buffer, sponsorLogo.type)}" alt="${esc(s?.name)}"></div>` : ''}</header>
<main>
${images.tiles ? section('Chiffres clés', `<img class="chart" src="${dataUri(images.tiles)}" alt="Chiffres clés">`) : ''}
${images.charts.length ? section('Évolution', images.charts.map(c => `<img class="chart" src="${dataUri(c.png)}" alt="${esc(c.title)}">`).join('\n')) : ''}
${section('Résultats sportifs du mois', report.results.length ? `<ul>${report.results.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : '<p>Pas de résultat publié ce mois-ci.</p>')}
${report.promo ? section('Code promo', `<p>${promoLines(report).map(esc).join('<br>')}</p>`) : ''}
</main>
<footer>K13 Esport · rapport généré le ${generatedAt.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}</footer>
</body></html>`;
}

function renderPdf(report, images, { sponsorLogo = null, generatedAt = new Date() } = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true, info: { Title: `Rapport ${report.monthLabel}${report.sponsor ? ` · ${report.sponsor.name}` : ''}`, Author: 'K13 Esport' } });
    const out = [];
    doc.on('data', b => out.push(b)); doc.on('end', () => resolve(Buffer.concat(out))); doc.on('error', reject);
    doc.registerFont('title', FONT_FILES.title); doc.registerFont('body', FONT_FILES.body); doc.registerFont('bold', FONT_FILES.bold);
    const W = doc.page.width, M = 40, CW = W - M * 2;

    // Bandeau
    const grad = doc.linearGradient(0, 0, W, 130); grad.stop(0, C.turquoise).stop(0.6, C.teal).stop(1, C.abyss);
    doc.rect(0, 0, W, 130).fill(grad);
    doc.image(images.logo, M, 30, { height: 70 });
    doc.fillColor(C.ivory).font('title').fontSize(18).text('Rapport mensuel', M + 90, 34, { width: CW - 230 });
    doc.fontSize(15).text(report.monthLabel.toUpperCase(), M + 90, doc.y + 2, { width: CW - 230 });
    doc.font('body').fontSize(11).text(report.sponsor ? `Préparé pour ${report.sponsor.name}` : 'K13 Esport', M + 90, doc.y + 6, { width: CW - 230 });
    if (sponsorLogo) {
      doc.roundedRect(W - M - 120, 30, 120, 70, 10).fill('#FFFFFF');
      try { doc.image(sponsorLogo.buffer, W - M - 112, 36, { fit: [104, 58], align: 'center', valign: 'center' }); } catch { /* logo illisible */ }
    }
    doc.y = 150;

    const heading = t => {
      if (doc.y > doc.page.height - 120) doc.addPage();
      doc.moveDown(0.6).fillColor(C.teal).font('title').fontSize(15).text(t, M, doc.y);
      doc.moveTo(M, doc.y + 2).lineTo(M + 60, doc.y + 2).lineWidth(2).strokeColor(C.turquoise).stroke();
      doc.moveDown(0.6);
    };
    const image = (png, ratio) => {
      const h = CW * ratio;
      if (doc.y + h > doc.page.height - 50) doc.addPage();
      doc.image(png, M, doc.y, { width: CW }); doc.y += h + 12;
    };
    if (images.tiles) { heading('Chiffres clés'); image(images.tiles, (Math.ceil(report.tiles.length / 3) * 168 - 18) / 1000); }
    if (images.charts.length) { heading('Évolution'); for (const c of images.charts) image(c.png, 0.46); }
    heading('Résultats sportifs du mois');
    doc.fillColor(C.abyss).font('body').fontSize(10.5);
    if (report.results.length) for (const r of report.results) doc.text(`•  ${r}`, M, doc.y, { width: CW });
    else doc.text('Pas de résultat publié ce mois-ci.', M);
    if (report.promo) { heading('Code promo'); doc.fillColor(C.abyss).font('body').fontSize(10.5); for (const l of promoLines(report)) doc.text(l, M, doc.y, { width: CW }); }

    // Pied de page sur chaque page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0; // le pied de page ne doit pas créer de page
      doc.fillColor(C.teal).font('body').fontSize(8).text(`K13 Esport · rapport généré le ${generatedAt.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })} · page ${i + 1}/${range.count}`,
        M, doc.page.height - 30, { width: CW, align: 'center', lineBreak: false });
    }
    doc.end();
  });
}

module.exports = { renderImages, renderHtml, renderPdf };
