'use strict';
/**
 * Onglet « Studio » de l'admin, partie bibliothèque : affiches par cup (gameday, résultats)
 * et liste des joueurs / casters (tops après la cup, pseudo X du caster dans le tweet).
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
  if (!library.state) {
    const opt = obj => Object.entries(obj).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('');
    el('lib-tpl-kind').innerHTML = opt(r.kinds);
    el('lib-tpl-mode').innerHTML = opt(r.modes);
    el('lib-p-role').innerHTML = opt(r.roles);
  }
  library.state = r;
  el('lib-templates').innerHTML = r.templates.map(t => `
    <figure><img src="${esc(t.url)}" alt="${esc(t.label)}"><figcaption>${esc(r.kinds[t.kind])} · ${esc(t.label || 'par défaut')}<br><small>${t.mode === 'clean' ? 'fond vierge' : 'affiche prête'}</small>
      <button class="btn-sm ghost" type="button" data-lib-tpl-del="${t.id}">🗑️</button></figcaption></figure>`).join('')
    || '<p class="studio-meta">Aucune affiche : le Studio dessine l\'affiche K13 et écrit le nom de la cup.</p>';
  el('lib-people').innerHTML = r.people.length ? `<table class="tbl"><tbody>${r.people.map(p => `
    <tr><td>${esc(r.roles[p.role])}</td><td><strong>${esc(p.name)}</strong></td><td>${p.handle ? `@${esc(p.handle)}` : '<span class="studio-meta">—</span>'}</td>
      <td style="text-align:right"><button class="btn-sm ghost" type="button" data-lib-p-edit="${p.id}">✏️</button> <button class="btn-sm ghost" type="button" data-lib-p-del="${p.id}">🗑️</button></td></tr>`).join('')}</tbody></table>`
    : '<p class="studio-meta">Aucun joueur pour l\'instant.</p>';
}

el('lib-tpl-add').addEventListener('click', async () => {
  const file = el('lib-tpl-file').files[0];
  if (!file) return toast('Choisis une image.', 'error');
  const fd = new FormData();
  fd.append('image', file);
  fd.append('kind', el('lib-tpl-kind').value);
  fd.append('label', el('lib-tpl-label').value.trim());
  fd.append('mode', el('lib-tpl-mode').value);
  const r = await fetch('/api/admin/studio/templates', { method: 'POST', body: fd, credentials: 'same-origin' }).then(x => x.json()).catch(() => ({ ok: false, message: 'Erreur réseau.' }));
  if (!r.ok) return toast(r.message, 'error');
  el('lib-tpl-file').value = ''; el('lib-tpl-label').value = '';
  toast('Affiche ajoutée.', 'success');
  loadLibrary(r);
});

el('lib-p-add').addEventListener('click', async () => {
  const r = await api('POST', '/api/admin/studio/people', { name: el('lib-p-name').value, handle: el('lib-p-handle').value, role: el('lib-p-role').value });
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
    if (!confirm('Retirer cette personne de la liste ?')) return;
    r = await api('DELETE', `/api/admin/studio/people/${t.dataset.libPDel}`);
  } else {
    const p = library.state.people.find(x => String(x.id) === t.dataset.libPEdit);
    const name = prompt('Nom', p.name);
    if (name === null) return;
    const handle = prompt('Pseudo X (sans @, vide si aucun)', p.handle || '');
    if (handle === null) return;
    r = await api('POST', `/api/admin/studio/people/${p.id}`, { name, handle });
  }
  if (!r.ok) return toast(r.message, 'error');
  loadLibrary(r);
});
