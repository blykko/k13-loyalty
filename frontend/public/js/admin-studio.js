'use strict';
/**
 * Onglet « Studio » de l'admin : saisie d'un post, aperçu en direct de l'affiche,
 * choix du texte (variantes, retouches), validation et publication.
 * Utilise les outils de admin.js (api, el, esc, toast, setBadge, LOADERS).
 */
const studio = { meta: null, posts: [], editing: null, previewTimer: null, previewUrl: null };
LOADERS.studio = loadStudio;

const ST_FIELDS = ['kind', 'cup', 'format', 'cupName', 'top', 'time', 'cast', 'gain', 'qual', 'game', 'next', 'hashtag', 'title', 'subtitle'];
const STATUS_LABEL = { pending: '🕓 À valider', published: '✅ Publié', refused: '❌ Refusé' };

// « Asa @Asafnr #12 » → { name, handle, place } (même règle que la commande /studio)
function studioPlayers(text) {
  return text.split(/[\n,;]/).map(s => s.trim()).filter(Boolean).map(item => {
    const handle = (item.match(/@(\w{1,30})/) || [])[1] || '';
    const place = (item.match(/#?(\d{1,4})\s*$/) || [])[1] || '';
    const name = item.replace(/\(?@\w+\)?/, '').replace(/#?\d{1,4}\s*$/, '').replace(/[()]/g, '').trim();
    return { name: name || handle, handle, place: place ? Number(place) : null };
  });
}
const playersText = players => (players || []).map(p => [p.name, p.handle && `@${p.handle}`, p.place && `#${p.place}`].filter(Boolean).join(' ')).join('\n');

function studioData() {
  const d = Object.fromEntries(ST_FIELDS.map(f => [f, el(`st-${f}`).value.trim()]));
  d.players = studioPlayers(el('st-players').value);
  return d;
}
function fillStudioForm(data = {}) {
  for (const f of ST_FIELDS) el(`st-${f}`).value = data[f] ?? (f === 'hashtag' ? '#K13WIN' : el(`st-${f}`).options?.[0]?.value ?? '');
  el('st-players').value = playersText(data.players);
  el('st-bg').value = '';
}
const opts = (obj, withLabel = true) => Object.entries(obj).map(([k, v]) => `<option value="${esc(k)}">${esc(withLabel ? (v.label || v) : k)}</option>`).join('');

async function loadStudio() {
  const r = await api('GET', `/api/admin/studio?status=${encodeURIComponent(el('studio-filter').value)}`);
  if (!r.ok) return toast(r.message, 'error');
  if (!studio.meta) {
    studio.meta = r;
    el('st-kind').innerHTML = opts(Object.fromEntries(Object.entries(r.kinds).filter(([k]) => k !== 'planning')));
    el('st-cup').innerHTML = '<option value="">Devinée d’après le nom</option>' + opts(r.cups);
    el('st-format').innerHTML = '<option value="">—</option>' + opts(r.formats);
    el('st-hashtag').innerHTML = r.hashtags.map(h => `<option>${esc(h)}</option>`).join('') + '<option value="">(aucun)</option>';
    el('studio-modifiers').innerHTML = Object.entries(r.modifiers).map(([k, v]) => `<button class="btn-sm ghost" type="button" data-studio-regen="${esc(k)}">${esc(v)}</button>`).join(' ');
    fillStudioForm();
  }
  el('studio-lead').textContent = r.enabled
    ? `Affiche + texte dans le ton K13, validés par les CM sur Discord ou ici. X : lien pré-rempli (gratuit). Instagram : ${r.instagram ? 'publication automatique' : 'à poster à la main (API non configurée)'}.`
    : 'Module désactivé : ajoute STUDIO_CHANNEL_ID dans le .env du VPS.';
  studio.posts = r.posts;
  if (el('studio-filter').value === 'pending') setBadge('studio-badge', r.posts.length);
  renderStudioList();
  schedulePreview();
}

function renderStudioList() {
  el('studio-list').innerHTML = studio.posts.map(p => `
    <div class="studio-item">
      ${p.imageUrl ? `<img src="${esc(p.imageUrl)}" alt="Affiche #${p.id}" data-studio-open="${p.id}">` : ''}
      <div class="body">
        <div class="studio-meta">#${p.id} · ${esc(studio.meta.kinds[p.kind] || p.kind)} · ${STATUS_LABEL[p.status]}${p.results?.instagram && !p.results.instagram.ok ? ' · ⚠️ Instagram en échec' : ''}</div>
        <div class="txt">${esc(p.caption)}</div>
        <div class="acts">
          ${p.status === 'pending' ? `<button class="btn-sm ghost" data-studio-edit="${p.id}">✏️ Modifier</button>
            <button class="btn-primary sm" data-studio-publish="${p.id}">✅ Valider</button>
            <button class="btn-sm ghost" data-studio-refuse="${p.id}">❌</button>` : ''}
          ${p.xUrl ? `<a class="btn-sm ghost" href="${esc(p.xUrl)}" target="_blank" rel="noopener">Poster sur X ↗</a>` : ''}
          ${p.imageUrl ? `<a class="btn-sm ghost" href="${esc(p.imageUrl)}" download="k13-post-${p.id}.png">⬇️ Affiche</a>` : ''}
        </div>
      </div>
    </div>`).join('') || '<p class="lead">Aucune publication ici.</p>';
}

// Passe le formulaire en mode « modification » d'un post existant
function editStudioPost(post) {
  studio.editing = post;
  el('studio-form-title').textContent = post ? `Modifier le post #${post.id}` : 'Nouveau post';
  el('studio-submit').textContent = post ? 'Enregistrer l\'affiche' : 'Créer et envoyer en validation';
  // Planning : visuel fait par le module Planning, seul le texte se modifie ici
  const planning = post?.kind === 'planning';
  el('studio-form').classList.toggle('hidden', planning);
  if (!planning) fillStudioForm(post?.data);
  el('studio-caption-box').classList.toggle('hidden', !post);
  if (post) renderCaption(post);
  schedulePreview();
  if (post) el('page-studio').scrollIntoView({ behavior: 'smooth' });
}
function renderCaption(post) {
  el('studio-caption').value = post.caption;
  el('studio-len').textContent = `${post.caption.replace(/https?:\/\/\S+/g, 'x'.repeat(23)).length}/280 sur X`;
  el('studio-variants').innerHTML = post.variants.map((v, i) => `<button type="button" class="studio-chip${v === post.caption ? ' on' : ''}" data-studio-choose="${i}">${esc(v)}</button>`).join('');
}
function replacePost(post) {
  studio.posts = studio.posts.map(p => (p.id === post.id ? post : p));
  if (studio.editing?.id === post.id) { studio.editing = post.status === 'pending' ? post : null; if (studio.editing) renderCaption(post); else editStudioPost(null); }
  renderStudioList();
}

// ── Aperçu en direct (rendu serveur, 400 ms après la dernière frappe) ─────────
function schedulePreview() {
  clearTimeout(studio.previewTimer);
  studio.previewTimer = setTimeout(async () => {
    if (!studio.meta?.enabled) return;
    if (studio.editing?.kind === 'planning') { el('studio-preview').src = studio.editing.imageUrl; return; }
    const res = await fetch('/api/admin/studio/preview', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: studioData(), postId: studio.editing?.id }) }).catch(() => null);
    if (!res?.ok || !res.headers.get('content-type')?.startsWith('image/')) return;
    if (studio.previewUrl) URL.revokeObjectURL(studio.previewUrl);
    studio.previewUrl = URL.createObjectURL(await res.blob());
    el('studio-preview').src = studio.previewUrl;
  }, 400);
}
el('studio-form').addEventListener('input', e => { if (e.target.id !== 'st-bg') schedulePreview(); });
el('studio-filter').addEventListener('change', loadStudio);
el('studio-new').addEventListener('click', () => editStudioPost(null));

// Création / modification (multipart : données en JSON + image de fond)
el('studio-form').addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData();
  fd.append('data', JSON.stringify(studioData()));
  if (el('st-bg').files[0]) fd.append('background', el('st-bg').files[0]);
  el('studio-submit').disabled = true;
  const url = studio.editing ? `/api/admin/studio/${studio.editing.id}` : '/api/admin/studio';
  const r = await fetch(url, { method: 'POST', body: fd, credentials: 'same-origin' }).then(x => x.json()).catch(() => ({ ok: false, message: 'Erreur réseau.' }));
  el('studio-submit').disabled = false;
  if (!r.ok) return toast(r.message, 'error');
  toast(studio.editing ? 'Affiche mise à jour.' : 'Post créé et envoyé en validation sur Discord.', 'success');
  await loadStudio();
  editStudioPost(r.post);
});

async function studioAction(id, action, body = {}) {
  const r = await api('POST', `/api/admin/studio/${id}/${action}`, body);
  if (!r.ok) { toast(r.message, 'error'); return null; }
  replacePost(r.post);
  return r.post;
}

document.addEventListener('click', async e => {
  const t = e.target.closest('[data-studio-edit],[data-studio-open],[data-studio-publish],[data-studio-refuse],[data-studio-choose],[data-studio-regen],#studio-save-caption');
  if (!t || !el('page-studio').contains(t)) return;
  const find = id => studio.posts.find(p => p.id === Number(id));
  if (t.dataset.studioEdit || t.dataset.studioOpen) {
    const p = find(t.dataset.studioEdit || t.dataset.studioOpen);
    if (p?.status === 'pending') editStudioPost(p); else if (p?.imageUrl) window.open(p.imageUrl, '_blank', 'noopener');
  } else if (t.dataset.studioPublish) {
    const p = await studioAction(t.dataset.studioPublish, 'publish');
    if (!p) return;
    const ig = p.results?.instagram;
    toast(ig && !ig.ok ? `Instagram : ${ig.error}` : 'Validé ! Clique sur « Poster sur X » et ajoute l\'affiche.', ig && !ig.ok ? 'error' : 'success');
  } else if (t.dataset.studioRefuse) {
    if (confirm('Refuser ce post ?')) await studioAction(t.dataset.studioRefuse, 'refuse');
  } else if (t.dataset.studioChoose !== undefined && studio.editing) {
    await studioAction(studio.editing.id, 'choose', { index: Number(t.dataset.studioChoose) });
  } else if (t.dataset.studioRegen !== undefined && studio.editing) {
    await studioAction(studio.editing.id, 'regen', { modifier: t.dataset.studioRegen || null });
  } else if (t.id === 'studio-save-caption' && studio.editing) {
    const fd = new FormData();
    fd.append('caption', el('studio-caption').value);
    const r = await fetch(`/api/admin/studio/${studio.editing.id}`, { method: 'POST', body: fd, credentials: 'same-origin' }).then(x => x.json()).catch(() => ({ ok: false, message: 'Erreur réseau.' }));
    if (!r.ok) return toast(r.message, 'error');
    replacePost(r.post);
    toast('Texte enregistré.', 'success');
  }
});
el('studio-caption').addEventListener('input', () => {
  el('studio-len').textContent = `${el('studio-caption').value.replace(/https?:\/\/\S+/g, 'x'.repeat(23)).length}/280 sur X`;
});
