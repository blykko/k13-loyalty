'use strict';
/**
 * Onglet « Serveur » de l'admin : état du VPS et des modules, journal en direct (filtres), sauvegardes,
 * redémarrage du bot. Utilise les outils de admin.js (api, el, esc, toast, LOADERS, confirmDialog).
 */
const srv = { last: 0, timer: null, statusTimer: null };
LOADERS.server = loadServer;

const srvBytes = n => (n == null ? '—' : n >= 1e9 ? `${(n / 1e9).toFixed(1).replace('.', ',')} Go` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} Mo` : `${Math.round(n / 1e3)} ko`);
const srvDur = s => { const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? `${d} j ${h} h` : h ? `${h} h ${m} min` : `${m} min`; };
const srvTime = iso => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });

async function loadServer() {
  await srvStatus();
  srv.last = 0; el('srv-log').innerHTML = '';
  await srvLogs();
  clearInterval(srv.timer); clearInterval(srv.statusTimer);
  srv.timer = setInterval(() => { if (currentPage === 'server' && el('srv-follow').checked) srvLogs(); }, 3000);
  srv.statusTimer = setInterval(() => { if (currentPage === 'server') srvStatus(); }, 30000);
}

async function srvStatus() {
  const s = await api('GET', '/api/admin/server/status');
  if (!s.ok) return toast(s.message, 'error');
  const kpi = (lbl, val, sub = '', alert = false) => `<div class="kpi${alert ? ' alert' : ''}"><div class="kpi-lbl">${lbl}</div><div class="kpi-val" style="font-size:19px">${val}</div>${sub ? `<div class="cm-kpi-sub">${sub}</div>` : ''}</div>`;
  const usedMem = s.memory.total - s.memory.free, d = s.disk;
  el('srv-kpis').innerHTML = [
    kpi('Version en ligne', s.version ? esc(s.version.hash) : '—', s.version ? `${esc(s.version.subject.slice(0, 60))}${s.version.subject.length > 60 ? '…' : ''}` : 'affichée après le prochain déploiement'),
    kpi('En ligne depuis', srvDur(s.uptime), `démarré le ${srvTime(s.startedAt)}`),
    kpi('Erreurs (24 h)', s.errors24h, `${s.warnings24h} alerte(s)${s.lastError ? ` · dernière à ${srvTime(s.lastError.at)}` : ''}`, s.errors24h > 0),
    kpi('Mémoire du VPS', `${Math.round(usedMem / s.memory.total * 100)} %`, `${srvBytes(usedMem)} / ${srvBytes(s.memory.total)} · bot : ${srvBytes(s.memory.process)}`, usedMem / s.memory.total > 0.9),
    kpi('Disque', d ? `${Math.round((d.total - d.free) / d.total * 100)} %` : '—', d ? `${srvBytes(d.free)} libres sur ${srvBytes(d.total)}` : '', d && d.free / d.total < 0.1),
    kpi('Charge CPU', s.load[0].toFixed(2).replace('.', ','), `${s.cpus} cœur(s) · 5 min : ${s.load[1].toFixed(2).replace('.', ',')}`),
    kpi('Base de données', srvBytes(s.db.size), `journal : ${srvBytes(s.logFile)}`),
  ].join('');
  setBadge('server-badge', s.errors24h);
  el('srv-modules').innerHTML = s.modules.map(m => `<div class="srv-mod"><span>${m.on ? '🟢' : '⚪'} ${esc(m.name)}${m.detail ? `<br><small>${esc(m.detail)}</small>` : ''}</span><small>${m.on ? 'actif' : `manque : ${esc(m.need)}`}</small></div>`).join('');
  el('srv-backups').innerHTML = s.backups.length ? `<table class="tbl"><tbody>${s.backups.map(b => `<tr><td>${esc(b.name)}</td><td>${srvBytes(b.size)}</td><td>${srvTime(b.at)}</td><td><a class="btn-sm ghost" href="/api/admin/server/backups/${encodeURIComponent(b.name)}">⬇️</a></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Aucune sauvegarde pour l\'instant.</p>';
}

async function srvLogs(reset = false) {
  if (reset) { srv.last = 0; el('srv-log').innerHTML = ''; }
  const q = new URLSearchParams({ since: srv.last, level: el('srv-level').value, module: el('srv-module').value, q: el('srv-q').value });
  const r = await api('GET', `/api/admin/server/logs?${q}`);
  if (!r.ok) return;
  const box = el('srv-log');
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.insertAdjacentHTML('beforeend', r.lines.map(l => `<div class="l ${l.text.includes('──── Redémarrage') ? 'sep' : l.level}"><span class="t">${srvTime(l.at)}</span><span>${esc(l.text)}</span></div>`).join(''));
  while (box.children.length > 1500) box.firstChild.remove();
  if (!box.children.length) box.innerHTML = '<div class="muted">Rien à afficher.</div>';
  srv.last = r.last;
  const sel = el('srv-module'), cur = sel.value;
  if (sel.options.length - 1 !== r.modules.length) sel.innerHTML = '<option value="">Tous les modules</option>' + r.modules.map(m => `<option${m === cur ? ' selected' : ''}>${esc(m)}</option>`).join('');
  if (atBottom || reset) box.scrollTop = box.scrollHeight;
}

['srv-level', 'srv-module'].forEach(id => el(id).addEventListener('change', () => srvLogs(true)));
let srvQT;
el('srv-q').addEventListener('input', () => { clearTimeout(srvQT); srvQT = setTimeout(() => srvLogs(true), 300); });
el('srv-backup').onclick = async () => {
  const r = await api('POST', '/api/admin/server/backup');
  toast(r.ok ? `Sauvegarde créée : ${r.file}` : r.message, r.ok ? 'success' : 'error');
  if (r.ok) srvStatus();
};
el('srv-restart').onclick = async () => {
  if (!await confirmDialog('Redémarrer le bot', 'Le site et le bot Discord s\'arrêtent proprement puis Docker les relance (une dizaine de secondes de coupure).', 'Redémarrer')) return;
  const r = await api('POST', '/api/admin/server/restart');
  toast(r.message, r.ok ? 'pending' : 'error');
  // Attend le retour du serveur puis recharge l'onglet
  let tries = 0;
  const wait = setInterval(async () => {
    if (++tries > 40) { clearInterval(wait); return toast('Le serveur ne répond pas : vérifie avec « docker ps » sur le VPS.', 'error'); }
    if (tries < 4) return;
    const s = await api('GET', '/api/admin/server/status');
    if (s.ok && s.uptime < 120) { clearInterval(wait); toast('Bot redémarré ✅', 'success'); loadServer(); }
  }, 1500);
};
