'use strict';
/**
 * Page « Poster sur X » : X ne permet pas de joindre une image par lien, alors on passe par
 *  - le partage du téléphone (affiche + texte envoyés ensemble à l'appli X) ;
 *  - sur PC : X s'ouvre avec le texte, l'affiche est copiée, il suffit de faire Ctrl+V dans X.
 */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const js = v => JSON.stringify(v).replace(/</g, '\\u003c');

module.exports = p => `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Poster sur X · K13</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#0b0b14;color:#f5f5fa;display:flex;justify-content:center}
main{width:100%;max-width:520px;padding:18px 16px 40px}h1{font-size:20px;margin:4px 0 12px}
img{width:100%;border-radius:14px;display:block;border:1px solid #2a2a3a}
pre{white-space:pre-wrap;background:#161624;border:1px solid #2a2a3a;border-radius:12px;padding:12px;font-family:inherit;font-size:15px;line-height:1.4;margin:12px 0}
button,a.b{display:block;width:100%;text-align:center;padding:14px;border-radius:12px;border:0;font-size:16px;font-weight:700;margin-top:10px;cursor:pointer;text-decoration:none}
.main{background:#fff;color:#000}.sec{background:#22223a;color:#fff}
.steps{color:#a9a9c0;font-size:14px;line-height:1.5;margin:14px 0 0}.ok{color:#4ade80;font-size:14px;min-height:20px;margin-top:8px;text-align:center}
.hidden{display:none}
</style></head><body><main>
<h1>📣 ${esc(p.name || 'Post K13')}</h1>
${p.image ? `<img src="${esc(p.image)}" alt="Affiche">` : ''}
<pre id="txt">${esc(p.caption)}</pre>
<div id="mobile" class="hidden">
  <button class="main" id="share">Partager sur X (affiche + texte)</button>
  <p class="steps">Choisis l'appli X dans la liste : l'affiche et le texte arrivent ensemble. Si le texte n'apparaît pas, il est déjà copié : appuie longuement dans le champ → Coller.</p>
</div>
<div id="desktop" class="hidden">
  <button class="main" id="pc">1. Copier l'affiche et ouvrir X</button>
  <p class="steps">2. Dans X, le texte est déjà écrit : clique dans le message et fais <b>Ctrl+V</b> (⌘+V sur Mac) pour coller l'affiche. 3. Poste.</p>
</div>
<div class="ok" id="ok"></div>
<button class="sec" id="copytxt">Copier le texte</button>
${p.image ? `<a class="b sec" href="${esc(p.image)}" download="k13-${p.id}.png">Télécharger l'affiche</a>` : ''}
<a class="b sec" href="${esc(p.intent)}" target="_blank" rel="noopener">Ouvrir X avec le texte seulement</a>
</main><script>
const P = ${js({ caption: p.caption, image: p.image, intent: p.intent, id: p.id })};
const ok = m => { document.getElementById('ok').textContent = m; };
let blob = null;
const getBlob = async () => blob || (blob = P.image ? await fetch(P.image).then(r => r.blob()) : null);
const copyText = () => navigator.clipboard?.writeText(P.caption).catch(() => {});
const touch = matchMedia('(pointer:coarse)').matches;
const canFiles = !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] }));
document.getElementById(touch && canFiles ? 'mobile' : 'desktop').classList.remove('hidden');
getBlob().catch(() => {});
document.getElementById('share').onclick = async () => {
  try {
    await copyText();
    const b = await getBlob();
    const file = b ? new File([b], 'k13-' + P.id + '.png', { type: b.type || 'image/png' }) : null;
    await navigator.share({ text: P.caption, ...(file ? { files: [file] } : {}) });
    ok('✅ Envoyé à l’appli choisie');
  } catch (e) { if (e.name !== 'AbortError') ok('Le partage a échoué : télécharge l’affiche et ouvre X.'); }
};
// PNG préparé dès l'ouverture : au clic on copie tout de suite, puis on ouvre X (sinon la copie échoue quand X prend le focus)
let png = null;
const toPng = b => b.type === 'image/png' ? b : new Promise(res => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0); c.toBlob(res, 'image/png'); }; i.src = URL.createObjectURL(b); });
getBlob().then(b => b && toPng(b)).then(x => { png = x; }).catch(() => {});
document.getElementById('pc').onclick = async () => {
  let copied = false;
  try { if (png) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); copied = true; } } catch (e) {}
  const w = window.open(P.intent, '_blank');
  if (w) w.opener = null; else location.href = P.intent;
  ok(copied ? '✅ Affiche copiée : dans X, clique dans le message et fais Ctrl+V' : 'Copie impossible ici : utilise « Télécharger l’affiche » puis glisse-la dans X.');
};
document.getElementById('copytxt').onclick = async () => { await copyText(); ok('✅ Texte copié'); };
</script></body></html>`;
