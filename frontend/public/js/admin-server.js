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
  srvGit();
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

// ── Code (GitHub) : commits et fichiers, en lecture seule ──────────────────────
const git = { view: 'commits', files: null };
async function srvGit(view = git.view) {
  git.view = view;
  document.querySelectorAll('[data-git]').forEach(b => b.classList.toggle('ghost', b.dataset.git !== view));
  const box = el('srv-git');
  if (view === 'commits') {
    box.innerHTML = '<p class="muted">Chargement…</p>';
    const r = await api('GET', '/api/admin/server/git/commits');
    if (!r.ok) { box.innerHTML = `<p class="muted">${esc(r.message)}</p>`; return; }
    const lag = r.behind == null ? 'version en ligne introuvable dans les 30 derniers commits (affichée après le prochain déploiement)'
      : r.behind === 0 ? '✅ la dernière version de main est en ligne' : `⏳ ${r.behind} commit(s) sur main pas encore en ligne (déploiement en cours ?)`;
    box.innerHTML = `<p class="muted" style="margin-bottom:6px"><a href="https://github.com/${esc(r.repo)}" target="_blank" rel="noopener">${esc(r.repo)}</a> · ${lag}</p>` +
      r.commits.map(c => `<div class="git-c${c.deployed ? ' on' : ''}"><a href="${esc(c.url)}" target="_blank" rel="noopener"><code>${esc(c.sha)}</code></a>
        <span style="flex:1" title="${esc(c.body)}">${esc(c.title)}${c.deployed ? ' <span class="pill pending">en ligne</span>' : ''}</span>
        <small class="muted" style="white-space:nowrap">${esc(c.author || '')} · ${c.date ? srvTime(c.date) : ''}</small></div>`).join('');
    return;
  }
  if (!git.files) {
    box.innerHTML = '<p class="muted">Chargement…</p>';
    const r = await api('GET', '/api/admin/server/git/tree');
    if (!r.ok) { box.innerHTML = `<p class="muted">${esc(r.message)}</p>`; return; }
    git.files = r.files;
  }
  box.innerHTML = `<input class="fi" id="git-q" type="search" placeholder="Filtrer les fichiers (ex. community, admin.html)…" style="margin-bottom:8px"/><div class="git-files" id="git-list"></div>`;
  // Arbre : dossiers repliables (<details>), fichiers cliquables ; avec un filtre, tout est déplié
  const render = () => {
    const q = el('git-q').value.toLowerCase();
    const root = {};
    for (const f of git.files.filter(x => x.path.toLowerCase().includes(q))) {
      const parts = f.path.split('/');
      let node = root;
      for (const dir of parts.slice(0, -1)) node = (node[dir + '/'] ||= {});
      node[parts.at(-1)] = f;
    }
    const icon = n => (/\.(png|jpe?g|webp|gif|svg|ico)$/i.test(n) ? '🖼️' : /\.(md|txt)$/i.test(n) ? '📝' : /\.(json|ya?ml|env\.example)$/i.test(n) ? '⚙️' : '📄');
    const count = node => Object.entries(node).reduce((t, [k, v]) => t + (k.endsWith('/') ? count(v) : 1), 0);
    const draw = (node, depth) => Object.entries(node)
      .sort(([a], [b]) => (a.endsWith('/') === b.endsWith('/') ? a.localeCompare(b) : a.endsWith('/') ? -1 : 1))
      .map(([k, v]) => k.endsWith('/')
        ? `<details${q || depth === 0 && ['backend/', 'frontend/'].includes(k) ? ' open' : ''}><summary>📁 ${esc(k.slice(0, -1))} <span class="muted">${count(v)}</span></summary><div class="git-sub">${draw(v, depth + 1)}</div></details>`
        : `<div data-path="${esc(v.path)}">${icon(k)} ${esc(k)} <span class="muted">· ${srvBytes(v.size)}</span></div>`).join('');
    el('git-list').innerHTML = draw(root, 0) || '<p class="muted">Aucun fichier.</p>';
  };
  el('git-q').oninput = render;
  el('git-list').onclick = async e => {
    const d = e.target.closest('[data-path]');
    if (!d) return;
    const r = await api('GET', `/api/admin/server/git/file?path=${encodeURIComponent(d.dataset.path)}`);
    if (!r.ok) return toast(r.message, 'error');
    const body = r.text == null ? `<p class="muted">${r.tooBig ? 'Fichier trop lourd pour l\'aperçu.' : 'Fichier binaire (image, police…).'}</p>`
      : `<div class="git-code">${r.text.split('\n').map(l => `<span>${esc(l) || ' '}</span>`).join('')}</div>`;
    openModal(`<div class="amodal-head"><div class="amodal-title" style="font-family:monospace;font-size:14px">${esc(r.path)}</div>
      <span class="actions"><a class="btn-sm ghost" href="${esc(r.url)}" target="_blank" rel="noopener">Ouvrir sur GitHub</a><button class="btn-sm" type="button" onclick="closeModal()">Fermer</button></span></div>${body}`, true);
  };
  render();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-git]'); if (b) srvGit(b.dataset.git); });
