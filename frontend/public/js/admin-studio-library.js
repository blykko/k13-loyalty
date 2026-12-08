'use strict';
/**
 * Onglet « Studio » de l'admin, partie bibliothèque : affiches par cup (gameday, résultats ; type et cup lus
 * dans le nom du fichier) et pseudos X des casters (mis dans le tweet du gameday).
 * Utilise les outils de admin.js (api, el, esc, toast, LOADERS).
 */
const library = { state: null };
{
  const loadPosts = LOADERS.studio;
  LOADERS.studio = async () => { await loadPosts(); await loadLibrary(); };
}

async function loadLibrary(state) {
  const r = state || await api('GET', '/api/admin/studio/library');
  if (!r.ok) return; // Studio désactivé : le message est déjà affiché en haut
  library.state = r;
  el('lib-templates').innerHTML = r.templates.map(t => `
    <figure><img src="${esc(t.url)}" alt="${esc(t.label)}"><figcaption>${esc(r.kinds[t.kind])} · ${esc(t.label || 'par défaut')}
      <button class="btn-sm ghost" type="button" data-lib-tpl-del="${t.id}">🗑️</button></figcaption></figure>`).join('')
    || '<p class="studio-meta">Aucune affiche : le Studio dessine une affiche K13 de dépannage.</p>';
  const casters = r.people.filter(p => p.role === 'caster');
  el('lib-people').innerHTML = casters.length ? `<table class="tbl"><tbody>${casters.map(p => `
    <tr><td><strong>${esc(p.name)}</strong></td><td>${p.handle ? `@${esc(p.handle)}` : '<span class="studio-meta">—</span>'}</td>
      <td style="text-align:right"><button class="btn-sm ghost" type="button" data-lib-p-edit="${p.id}">✏️</button> <button class="btn-sm ghost" type="button" data-lib-p-del="${p.id}">🗑️</button></td></tr>`).join('')}</tbody></table>`
    : '<p class="studio-meta">Aucun caster : le nom Discord est utilisé tel quel.</p>';
}

// « Eval Cup gameday.png » → gameday, « Eval Cup » ; « Trio Cup resultats.png » → résultats, « Trio Cup » ;
// « gameday.png » seul → affiche par défaut
function fromFileName(file) {
  const base = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  const kind = /r[ée]sult|results?\b|tops?\b/i.test(base) ? 'result' : 'gameday';
  const label = base.replace(/\b(game ?day|r[ée]sultats?|results?|tops?|affiches?|fond|d[ée]faut|default|k13)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  return { kind, label };
}

el('lib-tpl-add').addEventListener('click', async () => {
  const files = [...el('lib-tpl-file').files];
  if (!files.length) return toast('Choisis une ou plusieurs images.', 'error');
  let r = null;
  for (const file of files) {
    const { kind, label } = fromFileName(file);
    const fd = new FormData();
    fd.append('image', file);
    fd.append('kind', kind);
    fd.append('label', label);
    r = await fetch('/api/admin/studio/templates', { method: 'POST', body: fd, credentials: 'same-origin' }).then(x => x.json()).catch(() => ({ ok: false, message: 'Erreur réseau.' }));
    if (!r.ok) return toast(`${file.name} : ${r.message}`, 'error');
  }
  el('lib-tpl-file').value = '';
  toast(files.length > 1 ? `${files.length} affiches ajoutées.` : 'Affiche ajoutée.', 'success');
  loadLibrary(r);
});

el('lib-p-add').addEventListener('click', async () => {
  const r = await api('POST', '/api/admin/studio/people', { name: el('lib-p-name').value, handle: el('lib-p-handle').value, role: 'caster' });
  if (!r.ok) return toast(r.message, 'error');
  el('lib-p-name').value = ''; el('lib-p-handle').value = '';
  loadLibrary(r);
});

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-lib-tpl-del],[data-lib-p-del],[data-lib-p-edit]');
  if (!t) return;
  let r;
  if (t.dataset.libTplDel) {
    if (!confirm('Supprimer cette affiche ?')) return;
    r = await api('DELETE', `/api/admin/studio/templates/${t.dataset.libTplDel}`);
  } else if (t.dataset.libPDel) {
    if (!confirm('Retirer ce caster de la liste ?')) return;
    r = await api('DELETE', `/api/admin/studio/people/${t.dataset.libPDel}`);
  } else {
    const p = library.state.people.find(x => String(x.id) === t.dataset.libPEdit);
    const name = prompt('Nom Discord', p.name);
    if (name === null) return;
    const handle = prompt('Pseudo X (sans @, vide si aucun)', p.handle || '');
    if (handle === null) return;
    r = await api('POST', `/api/admin/studio/people/${p.id}`, { name, handle });
  }
  if (!r.ok) return toast(r.message, 'error');
  loadLibrary(r);
});
