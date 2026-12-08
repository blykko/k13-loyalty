'use strict';
/**
 * Onglet « Planning » de l'admin : compétitions de la semaine, events perso (texte, horaire, image),
 * DAY OFF, réponses des casters, import Fortnite Tracker, banque d'images et visuel.
 * Utilise les outils de admin.js (api, el, esc, toast, LOADERS).
 */
const planning = { start: null, week: null, images: [], editing: null, previewUrl: null };
LOADERS.planning = loadPlanning;

const plShift = (date, days) => { const t = new Date(`${date}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + days); return t.toISOString().slice(0, 10); };
const plTime = e => [e.start, e.end_time].filter(Boolean).map(t => t.replace(':00', 'h').replace(':', 'h')).join('-');
const plMultipart = (url, data, file) => {
  const fd = new FormData();
  fd.append('data', JSON.stringify(data));
  if (file) fd.append('image', file);
  return fetch(url, { method: 'POST', body: fd, credentials: 'same-origin' }).then(r => r.json()).catch(() => ({ ok: false, message: 'Erreur réseau.' }));
};

async function loadPlanning() {
  const r = await api('GET', `/api/admin/planning/week${planning.start ? `?start=${planning.start}` : ''}`);
  if (!r.ok) return toast(r.message, 'error');
  if (!r.enabled) {
    el('pl-lead').textContent = 'Module désactivé : ajoute PLANNING_CHANNEL_ID (salon des casters) dans le .env du VPS.';
    el('pl-days').innerHTML = '';
    return;
  }
  planning.week = r.week;
  planning.start = r.week.start;
  planning.images = r.images;
  el('pl-period').textContent = r.week.period;
  el('pl-lead').textContent = r.week.saved?.message_id
    ? 'Planning publié sur Discord : il se met à jour à chaque modification.'
    : 'Pas encore publié sur Discord (automatique le lundi matin, ou bouton « Publier »).';
  renderPlanningDays();
  renderPlanningBank();
  refreshPlanningPreview();
}

function renderPlanningDays() {
  el('pl-days').innerHTML = planning.week.days.map(d => `
    <div class="pl-day">
      <div class="pl-day-head">
        <strong>${esc(d.dayLabel)}</strong>
        <label class="pl-off"><input type="checkbox" data-pl-off="${d.date}" ${d.off ? 'checked' : ''}/> DAY OFF</label>
        <button class="btn-sm ghost" type="button" data-pl-add="${d.date}">+</button>
      </div>
      ${d.events.map(e => `
        <div class="pl-event${d.off ? ' muted' : ''}">
          ${e.imageUrl ? `<img src="${esc(e.imageUrl)}" alt="">` : '<div class="pl-noimg">K13</div>'}
          <div class="body">
            <div><span class="studio-meta">#${e.id}</span> <strong>${esc(e.name)}</strong>${e.time ? ` · ${esc(e.time)}` : ''}${e.source === 'perso' ? ' <span class="studio-meta">(perso)</span>' : ''}</div>
            <div class="studio-meta">${esc(e.line1)} / ${esc(e.line2)}</div>
            <div class="studio-meta">✅ ${esc(e.yes.join(', ') || '—')} · ❌ ${esc(e.no.join(', ') || '—')}</div>
          </div>
          <div class="acts">
            <button class="btn-sm ghost" type="button" data-pl-edit="${e.id}">✏️</button>
            <button class="btn-sm ghost" type="button" data-pl-del="${e.id}">🗑️</button>
          </div>
        </div>`).join('') || (d.off ? '' : '<div class="studio-meta">Aucune compétition (DAY OFF sur le visuel)</div>')}
    </div>`).join('');
}

function renderPlanningBank() {
  el('pl-image-id').innerHTML = '<option value="">Automatique</option>'
    + planning.images.map(i => `<option value="${i.id}">${esc(i.label || `Image #${i.id}`)}</option>`).join('');
  el('pl-bank').innerHTML = planning.images.map(i => `
    <figure><img src="${esc(i.url)}" alt="${esc(i.label)}"><figcaption>${esc(i.label || `#${i.id}`)} <button class="btn-sm ghost" type="button" data-pl-img-del="${i.id}">🗑️</button></figcaption></figure>`).join('')
    || '<p class="studio-meta">Aucune image : les cartes utilisent le visuel K13 par défaut.</p>';
}

async function refreshPlanningPreview() {
  const res = await fetch(`/api/admin/planning/preview?start=${planning.start}`, { credentials: 'same-origin' }).catch(() => null);
  if (!res?.ok || !res.headers.get('content-type')?.startsWith('image/')) return;
  if (planning.previewUrl) URL.revokeObjectURL(planning.previewUrl);
  planning.previewUrl = URL.createObjectURL(await res.blob());
  el('pl-preview').src = planning.previewUrl;
}

// Formulaire : ajout ou modification d'une compétition / d'un event perso
function editPlanningEvent(ev, date) {
  planning.editing = ev || null;
  el('pl-form-title').textContent = ev ? `Modifier #${ev.id}` : 'Ajouter une compétition ou un event perso';
  el('pl-submit').textContent = ev ? 'Enregistrer' : 'Ajouter';
  el('pl-cancel').classList.toggle('hidden', !ev);
  el('pl-date').value = ev?.date || date || planning.start;
  el('pl-time').value = ev ? plTime(ev) : '';
  el('pl-name').value = ev?.name || '';
  el('pl-line1').value = ev?.line1 || '';
  el('pl-line2').value = ev?.line2 || '';
  el('pl-image-id').value = String(planning.images.find(i => i.file === ev?.ownImage)?.id || '');
  el('pl-image').value = '';
  el('pl-form').scrollIntoView({ behavior: 'smooth' });
}

el('pl-form').addEventListener('submit', async e => {
  e.preventDefault();
  const data = { date: el('pl-date').value, time: el('pl-time').value.trim(), name: el('pl-name').value.trim(),
    line1: el('pl-line1').value.trim(), line2: el('pl-line2').value.trim(), imageId: el('pl-image-id').value };
  const ev = planning.editing;
  const r = await plMultipart(ev ? `/api/admin/planning/events/${ev.id}` : '/api/admin/planning/events', data, el('pl-image').files[0]);
  if (!r.ok) return toast(r.message, 'error');
  toast(ev ? 'Compétition modifiée.' : 'Ajouté au planning.', 'success');
  editPlanningEvent(null);
  loadPlanning();
});
el('pl-cancel').addEventListener('click', () => editPlanningEvent(null));
el('pl-prev').addEventListener('click', () => { planning.start = plShift(planning.start, -7); loadPlanning(); });
el('pl-next').addEventListener('click', () => { planning.start = plShift(planning.start, 7); loadPlanning(); });
el('pl-refresh-preview').addEventListener('click', refreshPlanningPreview);

el('pl-import').addEventListener('click', async () => {
  // Fichier .ics (bouton « Download iCal » de Fortnite Tracker) prioritaire sur le texte collé
  const file = el('pl-import-file').files[0];
  const text = el('pl-import-text').value;
  if (!file && !text.trim()) return toast('Choisis le fichier .ics de Fortnite Tracker (ou colle la page Events).', 'error');
  let r;
  if (file) {
    const fd = new FormData();
    fd.append('file', file);
    r = await fetch('/api/admin/planning/import', { method: 'POST', body: fd, credentials: 'same-origin' }).then(x => x.json()).catch(() => ({ ok: false, message: 'Erreur réseau.' }));
  } else r = await api('POST', '/api/admin/planning/import', { text });
  if (!r.ok) return toast(r.message, 'error');
  toast(`${r.report.added} compétition(s) ajoutée(s), ${r.report.skipped} déjà présente(s).`, 'success');
  el('pl-import-text').value = '';
  el('pl-import-file').value = '';
  loadPlanning();
});
el('pl-publish').addEventListener('click', async () => {
  const r = await api('POST', '/api/admin/planning/publish', { start: planning.start });
  if (!r.ok) return toast(r.message, 'error');
  toast('Planning publié dans le salon des casters.', 'success');
  loadPlanning();
});
el('pl-studio').addEventListener('click', async () => {
  const r = await api('POST', '/api/admin/planning/studio', { start: planning.start });
  if (!r.ok) return toast(r.message, 'error');
  toast(`Visuel envoyé au Studio (post #${r.post.id}) : à valider sur Discord ou dans l'onglet Studio.`, 'success');
});
el('pl-bank-add').addEventListener('click', async () => {
  const file = el('pl-bank-file').files[0];
  if (!file) return toast('Choisis une image.', 'error');
  const fd = new FormData();
  fd.append('image', file);
  fd.append('label', el('pl-bank-label').value.trim());
  const r = await fetch('/api/admin/planning/images', { method: 'POST', body: fd, credentials: 'same-origin' }).then(x => x.json()).catch(() => ({ ok: false, message: 'Erreur réseau.' }));
  if (!r.ok) return toast(r.message, 'error');
  el('pl-bank-file').value = ''; el('pl-bank-label').value = '';
  toast('Image ajoutée à la banque.', 'success');
  loadPlanning();
});

document.addEventListener('change', async e => {
  const date = e.target.dataset?.plOff;
  if (!date) return;
  const r = await api('POST', `/api/admin/planning/days/${date}`, { off: e.target.checked });
  if (!r.ok) { e.target.checked = !e.target.checked; return toast(r.message, 'error'); }
  loadPlanning();
});
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-pl-add],[data-pl-edit],[data-pl-del],[data-pl-img-del]');
  if (!t || !el('page-planning').contains(t)) return;
  const events = planning.week.days.flatMap(d => d.events);
  if (t.dataset.plAdd) return editPlanningEvent(null, t.dataset.plAdd);
  if (t.dataset.plEdit) return editPlanningEvent(events.find(ev => ev.id === Number(t.dataset.plEdit)));
  if (t.dataset.plDel) {
    if (!confirm('Retirer cette compétition du planning ?')) return;
    const r = await api('DELETE', `/api/admin/planning/events/${t.dataset.plDel}`);
    if (!r.ok) return toast(r.message, 'error');
  }
  if (t.dataset.plImgDel) {
    if (!confirm('Supprimer cette image de la banque ?')) return;
    const r = await api('DELETE', `/api/admin/planning/images/${t.dataset.plImgDel}`);
    if (!r.ok) return toast(r.message, 'error');
  }
  loadPlanning();
});
