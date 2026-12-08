'use strict';
/**
 * Onglet « Sponsors » de l'admin : sponsors (logo, code promo), utilisations du code saisies à la main,
 * abonnés X / TikTok saisis à la main, derniers chiffres relevés et rapports HTML / PDF.
 * Utilise les outils de admin.js (api, el, esc, toast, LOADERS).
 */
const sponsorsPage = { data: null, editing: null };
LOADERS.sponsors = loadSponsors;

const spMonth = (offset = 0) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + offset); return d.toISOString().slice(0, 7); };
const spNum = v => Math.round(Number(v) || 0).toLocaleString('fr-FR');
const spMultipart = (url, fields, file) => {
  const fd = new FormData();
  Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
  if (file) fd.append('logo', file);
  return fetch(url, { method: 'POST', body: fd, credentials: 'same-origin' }).then(r => r.json()).catch(() => ({ ok: false, message: 'Erreur réseau.' }));
};

async function loadSponsors() {
  const r = await api('GET', '/api/admin/sponsors');
  if (!r.ok) return toast(r.message, 'error');
  if (!r.enabled) {
    el('sp-lead').textContent = 'Module désactivé : ajoute SPONSOR_REPORT_CHANNEL_ID (salon staff) dans le .env du VPS.';
    ['sp-latest', 'sp-list', 'sp-reports'].forEach(id => { el(id).innerHTML = ''; });
    return;
  }
  sponsorsPage.data = r;
  if (!el('sp-month').value) el('sp-month').value = spMonth(-1);
  if (!el('sp-promo-month').value) el('sp-promo-month').value = spMonth(-1);
  if (!el('sp-manual-date').value) el('sp-manual-date').value = new Date().toISOString().slice(0, 10);

  el('sp-latest').innerHTML = Object.entries(r.metrics).map(([k, m]) => {
    const v = r.latest[k];
    return `<div class="sp-tile"><small>${esc(m.label)}</small><strong>${v ? spNum(v.value) : '—'}</strong><small>${v ? esc(v.date) : (m.manual ? 'saisie manuelle' : 'pas encore relevé')}</small></div>`;
  }).join('');

  el('sp-list').innerHTML = r.sponsors.length ? r.sponsors.map(s => `
    <div class="sp-row${s.active ? '' : ' muted'}">
      ${s.logoUrl ? `<img src="${s.logoUrl}" alt=""/>` : '<span class="sp-nologo">🤝</span>'}
      <div><strong>${esc(s.name)}</strong>${s.promo_code ? ` · code <code>${esc(s.promo_code)}</code>` : ''}${s.active ? '' : ' · inactif'}
        <br><small>${s.promo.slice(-3).map(p => `${esc(p.month)} : ${p.uses} utilisation(s)`).join(' · ') || 'aucune utilisation saisie'}</small></div>
      <div class="toolbar" style="margin:0">
        <button class="btn-sm ghost" type="button" data-sp-edit="${s.id}">✏️</button>
        <button class="btn-sm ghost" type="button" data-sp-toggle="${s.id}">${s.active ? 'Désactiver' : 'Activer'}</button>
        <button class="btn-sm ghost" type="button" data-sp-del="${s.id}">🗑️</button>
      </div>
    </div>`).join('') : '<p class="lead">Aucun sponsor : le rapport généré sera un rapport K13 général.</p>';

  const options = r.sponsors.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  el('sp-promo-sponsor').innerHTML = options;
  el('sp-report-sponsor').innerHTML = `<option value="">Tous les sponsors actifs</option>${options}`;
  el('sp-manual-metric').innerHTML = Object.entries(r.metrics).sort(([, a], [, b]) => b.manual - a.manual)
    .map(([k, m]) => `<option value="${k}">${esc(m.label)}${m.manual ? ' (manuel)' : ''}</option>`).join('');

  el('sp-manual-list').innerHTML = r.manual.slice(0, 15).map(m => `
    <div class="sp-row"><small>${esc(m.date)} · ${esc(r.metrics[m.metric]?.label || m.metric)} : <strong>${spNum(m.value)}</strong></small>
      <button class="btn-sm ghost" type="button" data-sp-manual-del="${esc(m.date)}|${esc(m.metric)}">✕</button></div>`).join('');

  el('sp-reports').innerHTML = r.reports.length ? r.reports.map(p => `
    <div class="sp-row"><div><strong>${esc(p.month)}</strong> · ${esc(p.sponsor_name || 'K13 (général)')} <small>${esc(p.created_at || '')}${p.posted ? ' · déposé sur Discord' : ''}</small></div>
      <div class="toolbar" style="margin:0">
        <a class="btn-sm ghost" href="/api/admin/sponsors/reports/${p.id}/html" target="_blank" rel="noopener">Voir (HTML)</a>
        <a class="btn-sm ghost" href="/api/admin/sponsors/reports/${p.id}/pdf?download=1">PDF</a>
      </div></div>`).join('') : '<p class="lead">Aucun rapport pour l\'instant.</p>';
}

function spResetForm() {
  sponsorsPage.editing = null;
  el('sp-form').reset();
  el('sp-form-title').textContent = 'Ajouter un sponsor';
  el('sp-submit').textContent = 'Ajouter';
  el('sp-cancel').classList.add('hidden');
}

el('sp-form').addEventListener('submit', async e => {
  e.preventDefault();
  const id = sponsorsPage.editing;
  const r = await spMultipart(id ? `/api/admin/sponsors/${id}` : '/api/admin/sponsors',
    { name: el('sp-name').value, promo_code: el('sp-code').value, notes: el('sp-notes').value }, el('sp-logo').files[0]);
  if (!r.ok) return toast(r.message, 'error');
  toast(id ? 'Sponsor modifié.' : 'Sponsor ajouté.', 'success');
  spResetForm();
  loadSponsors();
});
el('sp-cancel').addEventListener('click', spResetForm);

el('page-sponsors').addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  const find = id => sponsorsPage.data.sponsors.find(s => s.id === Number(id));
  if (b.dataset.spEdit) {
    const s = find(b.dataset.spEdit);
    sponsorsPage.editing = s.id;
    el('sp-name').value = s.name; el('sp-code').value = s.promo_code || ''; el('sp-notes').value = s.notes || '';
    el('sp-form-title').textContent = `Modifier ${s.name}`;
    el('sp-submit').textContent = 'Enregistrer';
    el('sp-cancel').classList.remove('hidden');
    el('sp-form').scrollIntoView({ behavior: 'smooth' });
  } else if (b.dataset.spToggle) {
    const s = find(b.dataset.spToggle);
    const r = await spMultipart(`/api/admin/sponsors/${s.id}`, { active: s.active ? '0' : '1' });
    if (!r.ok) return toast(r.message, 'error');
    loadSponsors();
  } else if (b.dataset.spDel) {
    const s = find(b.dataset.spDel);
    if (!confirm(`Supprimer ${s.name} ? Ses rapports déjà générés restent disponibles.`)) return;
    const r = await api('DELETE', `/api/admin/sponsors/${s.id}`);
    if (!r.ok) return toast(r.message, 'error');
    loadSponsors();
  } else if (b.dataset.spManualDel) {
    const [date, metric] = b.dataset.spManualDel.split('|');
    const r = await api('DELETE', '/api/admin/stats/manual', { date, metric });
    if (!r.ok) return toast(r.message, 'error');
    loadSponsors();
  }
});

el('sp-promo-form').addEventListener('submit', async e => {
  e.preventDefault();
  const r = await api('POST', `/api/admin/sponsors/${el('sp-promo-sponsor').value}/promo`, {
    month: el('sp-promo-month').value, uses: el('sp-promo-uses').value, revenue: el('sp-promo-revenue').value, note: el('sp-promo-note').value,
  });
  if (!r.ok) return toast(r.message, 'error');
  toast('Utilisations enregistrées.', 'success');
  loadSponsors();
});

el('sp-manual-form').addEventListener('submit', async e => {
  e.preventDefault();
  const r = await api('POST', '/api/admin/stats/manual', { date: el('sp-manual-date').value, metric: el('sp-manual-metric').value, value: el('sp-manual-value').value });
  if (!r.ok) return toast(r.message, 'error');
  toast('Valeur enregistrée.', 'success');
  el('sp-manual-value').value = '';
  loadSponsors();
});

el('sp-collect').addEventListener('click', async () => {
  const r = await api('POST', '/api/admin/sponsors/collect', {});
  if (!r.ok) return toast(r.message, 'error');
  toast(r.collected.errors.length ? `Relevé partiel : ${r.collected.errors.join(' | ')}` : 'Chiffres relevés.', r.collected.errors.length ? 'error' : 'success');
  loadSponsors();
});

el('sp-generate').addEventListener('click', async () => {
  const b = el('sp-generate');
  b.disabled = true; b.textContent = '⏳ Génération…';
  const sponsorId = el('sp-report-sponsor').value;
  const month = el('sp-month').value;
  const post = el('sp-post').checked;
  const ids = sponsorId ? [sponsorId] : sponsorsPage.data.sponsors.filter(s => s.active).map(s => s.id);
  let errors = 0;
  for (const id of ids.length ? ids : [null]) {
    const r = await api('POST', '/api/admin/sponsors/report', { sponsorId: id, month, post });
    if (!r.ok) { errors++; toast(r.message, 'error'); }
  }
  b.disabled = false; b.textContent = '📊 Générer le rapport';
  if (!errors) toast(post ? 'Rapport(s) générés et déposés dans le salon staff.' : 'Rapport(s) générés.', 'success');
  loadSponsors();
});
