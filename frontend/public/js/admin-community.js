'use strict';
/**
 * Onglet « Communauté » de l'admin : rétention (graphiques), grinders, candidatures et pronos,
 * textes du bot modifiables, réglages (salons, rôles, options) et commandes (activées, rôles autorisés).
 * Utilise les outils de admin.js (api, el, esc, toast, LOADERS, fmtNum, fmtDate, confirmDialog, promptDialog).
 */
const cm = { data: null, pane: 'retention', game: 'fortnite' };
LOADERS.community = loadCommunity;

const cmDays = () => el('cm-days').value;
const cmImg = name => `/api/admin/community/chart/${name}.png?days=${cmDays()}&t=${Date.now()}`;
const cmH = s => { const h = Math.floor((s || 0) / 3600), m = Math.round(((s || 0) % 3600) / 60); return h ? `${h} h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`; };
const cmPct = r => (r == null ? '—' : `${String(r).replace('.', ',')} %`);
const cmName = (list, id) => (list || []).find(x => x.id === id)?.name;
const cmRole = id => (id ? `@${cmName(cm.data?.meta?.roles, id) || id}` : '—');

async function loadCommunity() {
  const r = await api('GET', '/api/admin/community');
  if (!r.ok) return toast(r.message, 'error');
  if (!r.enabled) { el('cm-lead').textContent = r.message; return; }
  cm.data = r;
  el('cm-lead').textContent = r.botReady
    ? 'Arrivées, départs et rétention, grinders, candidatures, pronos, textes et réglages du bot (ex-accueil_bot).'
    : '⚠️ Bot Discord non connecté : les listes de salons et de rôles ne sont pas disponibles, les IDs restent modifiables.';
  showCmPane(cm.pane);
}

function showCmPane(p) {
  cm.pane = p;
  document.querySelectorAll('.cm-tab').forEach(b => b.classList.toggle('active', b.dataset.cm === p));
  document.querySelectorAll('.cm-pane').forEach(x => x.classList.toggle('hidden', x.id !== `cm-${p}`));
  ({ retention: cmRetention, grinders: cmGrinders, apps: cmApps, texts: cmTexts, settings: cmSettings })[p]();
}
document.addEventListener('click', e => { const t = e.target.closest('.cm-tab'); if (t) showCmPane(t.dataset.cm); });
el('cm-days').addEventListener('change', () => { if (cm.data) showCmPane(cm.pane); });

// ── Rétention ──────────────────────────────────────────────────────────────────
async function cmRetention() {
  const box = el('cm-retention');
  box.innerHTML = '<p class="muted">Chargement…</p>';
  const r = await api('GET', `/api/admin/community/stats?days=${cmDays()}`);
  if (!r.ok) { box.innerHTML = `<p class="muted">${esc(r.message)}</p>`; return; }
  const s = r.stats;
  const kpi = (lbl, val, sub = '') => `<div class="kpi"><div class="kpi-lbl">${lbl}</div><div class="kpi-val">${val}</div>${sub ? `<div class="cm-kpi-sub">${sub}</div>` : ''}</div>`;
  box.innerHTML = `
    <p class="muted" style="margin-bottom:10px">Données enregistrées par le bot depuis le ${r.trackingSince ? fmtDate(r.trackingSince + 'T12:00:00Z') : '—'} : les chiffres se remplissent au fil des jours. Les statistiques officielles de Discord restent dans le portail développeur (Analyses de serveur).</p>
    <div class="kpis">
      ${kpi('Membres', s.members != null ? fmtNum(s.members) : '—', `grinders : ${r.grinders.fortnite} Fortnite · ${r.grinders.brawlstars} Brawl Stars`)}
      ${kpi('Arrivées', fmtNum(s.joins))}
      ${kpi('Départs', fmtNum(s.leaves), `net ${s.net >= 0 ? '+' : ''}${s.net}`)}
      ${kpi('Partis en moins de 24 h', fmtNum(s.leftWithin24h), `${fmtNum(s.leftWithin7d)} en moins de 7 jours`)}
      ${kpi('Encore là à J+7', cmPct(s.retention.d7.rate), `J+1 ${cmPct(s.retention.d1.rate)} · J+30 ${cmPct(s.retention.d30.rate)}`)}
      ${kpi('Actifs dès le 1er jour', cmPct(s.activation.rate), 'message ou vocal le jour d\'arrivée ou le lendemain')}
      ${kpi('Nouveaux → candidature grinder', `${s.welcome.applied}/${s.welcome.quests}`, `« plus tard » : ${s.welcome.later}`)}
      ${kpi('Membres actifs', fmtNum(s.activeMembers), 'au moins un message ou du vocal sur la période')}
      ${kpi('Grinders partis', fmtNum(s.grinderLeaves))}
      ${kpi('Tickets', `${s.tickets.open} ouverts`, `${s.tickets.created} créés${s.tickets.avgFirstResponseHours != null ? ` · 1re réponse en ${String(s.tickets.avgFirstResponseHours).replace('.', ',')} h` : ''}`)}
    </div>
    <div class="cm-charts">
      <img class="wide" src="${cmImg('flux')}" alt="Arrivées et départs par jour"/>
      <img src="${cmImg('anciennete')}" alt="Départs selon l'ancienneté"/>
      <img src="${cmImg('retention')}" alt="Rétention J+1, J+7, J+30"/>
      <img src="${cmImg('parcours')}" alt="Nouveaux vers le grind"/>
      <img src="${cmImg('activite')}" alt="Membres actifs par jour"/>
      <img src="${cmImg('messages')}" alt="Messages par jour"/>
      <img src="${cmImg('vocal')}" alt="Heures de vocal par jour"/>
    </div>
    <div class="card" style="margin-top:14px"><div class="card-title">D'où viennent les arrivées (invitations)</div>
      <table class="tbl"><thead><tr><th>Invitant / lien</th><th>Arrivées</th><th>Partis en &lt; 7 j</th></tr></thead><tbody>
      ${s.inviters.map(i => `<tr><td>${i.inviterId ? `<code>${esc(i.inviterId)}</code>` : i.code ? `discord.gg/${esc(i.code)}` : 'inconnu (URL perso, découverte…)'}</td><td>${i.joins}</td><td>${i.left7} (${cmPct(i.left7Rate)})</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Pas encore de données.</td></tr>'}
      </tbody></table></div>`;
}

// ── Grinders ───────────────────────────────────────────────────────────────────
async function cmGrinders() {
  const box = el('cm-grinders');
  box.innerHTML = '<p class="muted">Chargement…</p>';
  const r = await api('GET', `/api/admin/community/grinders?game=${cm.game}&days=${cmDays()}`);
  if (!r.ok) { box.innerHTML = `<p class="muted">${esc(r.message)}</p>`; return; }
  const tierOpts = cur => ['<option value="">—</option>', ...Array.from({ length: r.tiers }, (_, k) => `<option value="${k + 1}"${cur === k + 1 ? ' selected' : ''}>Palier ${k + 1}</option>`)].join('');
  box.innerHTML = `
    <div class="toolbar">
      <select class="fi" id="cm-game" style="flex:0 0 180px"><option value="fortnite">Fortnite</option><option value="brawlstars">Brawl Stars</option></select>
      <span class="muted">${r.rows.length} grinder(s) · score = vocal × ${cm.data.settings.grind.scoreVocalHour}/h + messages × ${cm.data.settings.grind.scoreMessage}</span>
      <button class="btn-sm" id="cm-weekly" type="button" style="margin-left:auto">📣 Envoyer le rapport hebdo maintenant</button>
    </div>
    <div class="card"><table class="tbl"><thead><tr><th>#</th><th>Grinder</th><th>Vocal</th><th>Messages</th><th>Score</th><th>Vu le</th><th>Palier</th></tr></thead><tbody>
    ${r.rows.map((g, n) => `<tr${g.score ? '' : ' class="muted"'}><td>${g.score ? n + 1 : '💤'}</td><td>${esc(g.name)}</td><td>${cmH(g.vocal)}</td><td>${fmtNum(g.messages)}</td><td><strong>${g.score}</strong></td><td>${g.last ? fmtDate(g.last + 'T12:00:00Z') : 'jamais'}</td>
      <td><select class="fi cm-tier" data-id="${esc(g.id)}" style="min-width:110px">${tierOpts(g.tier)}</select></td></tr>`).join('') || '<tr><td colspan="7" class="muted">Aucun grinder (vérifie le rôle dans Réglages).</td></tr>'}
    </tbody></table></div>`;
  el('cm-game').value = cm.game;
  el('cm-game').onchange = e => { cm.game = e.target.value; cmGrinders(); };
  el('cm-weekly').onclick = async () => {
    if (!await confirmDialog('Rapport hebdo', 'Poster maintenant le classement (salon #grind) et le rapport staff avec les propositions de paliers ?', 'Envoyer')) return;
    const x = await api('POST', '/api/admin/community/grinders/weekly');
    toast(x.ok ? 'Rapport envoyé.' : x.message, x.ok ? 'success' : 'error');
  };
  box.querySelectorAll('.cm-tier').forEach(s => s.onchange = async () => {
    if (!s.value) return;
    if (!await confirmDialog('Changer de palier', `Passer ce grinder au palier ${s.value} ? Les autres rôles de palier sont retirés et il reçoit un MP.`, 'Valider')) return cmGrinders();
    const x = await api('POST', `/api/admin/community/grinders/${s.dataset.id}/tier`, { game: cm.game, tier: +s.value });
    toast(x.ok ? 'Palier mis à jour.' : x.message, x.ok ? 'success' : 'error');
  });
}

// ── Candidatures et pronos ─────────────────────────────────────────────────────
async function cmApps() {
  const box = el('cm-apps');
  box.innerHTML = '<p class="muted">Chargement…</p>';
  const [a, p] = await Promise.all([api('GET', '/api/admin/community/applications'), api('GET', '/api/admin/community/pronos')]);
  const st = { pending: '<span class="pill pending">En attente</span>', accepted: '<span class="pill active">Acceptée</span>', refused: '<span class="pill used">Refusée</span>', cancelled: '<span class="pill expired">Annulée</span>' };
  const chans = cm.data.meta?.channels || [];
  box.innerHTML = `
    <div class="card" style="margin-bottom:14px"><div class="card-title">Panneau « Devenir grinder »</div>
      <p class="muted" style="margin-bottom:8px">Poste le panneau avec les boutons Fortnite / Brawl Stars (formulaire → salon privé avec les managers → Accepter / Refuser). Aussi possible sur Discord avec <code>/grind panneau</code>.</p>
      <div class="toolbar" style="margin:0">${chans.length ? `<select class="fi" id="cm-panel-ch">${chans.map(c => `<option value="${c.id}"${c.id === '1341183916920279180' ? ' selected' : ''}>#${esc(c.name)}${c.parent ? ` (${esc(c.parent)})` : ''}</option>`).join('')}</select>` : '<input class="fi" id="cm-panel-ch" placeholder="ID du salon"/>'}
      <button class="btn-primary sm" id="cm-panel" type="button">Poster le panneau</button></div></div>
    <div class="card" style="margin-bottom:14px"><div class="card-title">Candidatures grinder</div>
      <table class="tbl"><thead><tr><th>#</th><th>Date</th><th>Jeu</th><th>Membre</th><th>Infos</th><th>Conditions</th><th>Statut</th><th></th></tr></thead><tbody>
      ${(a.applications || []).map(x => `<tr><td>${x.id}</td><td>${fmtDate(x.created_at)}</td><td>${x.game === 'brawlstars' ? 'Brawl Stars' : 'Fortnite'}</td><td><code>${esc(x.discord_id)}</code><br><small>${esc(x.epic || '')}</small></td>
        <td><small>${esc(x.level || '')}${x.dispo ? `<br>${esc(x.dispo)}` : ''}${x.tracker ? `<br><a href="${esc(x.tracker)}" target="_blank" rel="noopener">tracker</a>` : ''}</small></td><td>Tag ${x.tag_ok ? '✅' : x.tag_ok === 0 ? '❌' : '—'}${x.game === 'fortnite' ? `<br>Code ${x.code_ok === 1 ? '✅' : x.code_ok === 0 ? '❌' : '⏳'}${x.code_by ? ` <small>${esc(x.code_by === 'auto' ? 'auto' : x.code_by)}</small>` : ''}` : ''}</td>
        <td>${st[x.status] || esc(x.status)}${x.decided_by ? `<br><small>${esc(x.decided_by)}</small>` : ''}</td>
        <td class="actions">${x.status === 'pending' && x.game === 'fortnite' && x.code_ok !== 1 ? `<button class="btn-sm" data-app="codeok" data-id="${x.id}">🧾 Code OK</button>` : ''}${x.status === 'pending' ? `<button class="btn-sm" data-app="accept" data-id="${x.id}">Accepter</button><button class="btn-sm danger" data-app="refuse" data-id="${x.id}">Refuser</button>` : ''}${x.status === 'refused' && !x.waived ? `<button class="btn-sm" data-app="waive" data-id="${x.id}">⏩ Lever le délai</button>` : ''}${x.channel_id ? `<button class="btn-sm ghost" data-app="close" data-id="${x.id}">Fermer le salon</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Aucune candidature pour l\'instant.</td></tr>'}
      </tbody></table></div>
    <div class="card"><div class="card-title">Pronos des cups</div>
      <p class="muted" style="margin-bottom:8px">Ouverts ${'6'} h avant chaque compétition du planning, clôturés au départ, résolus quand les tops sont saisis dans le Studio. Bonne réponse : ${fmtNum(cm.data.settings.pronos.reward)} pts.</p>
      <table class="tbl"><thead><tr><th>#</th><th>Cup</th><th>Début</th><th>Votes</th><th>Statut</th><th>Résultat</th><th></th></tr></thead><tbody>
      ${(p.pronos || []).map(x => `<tr><td>${x.id}</td><td>${esc(x.cup)}</td><td>${fmtDateTime(x.starts_at)}</td><td>${x.votes}</td><td>${esc({ open: 'Ouvert', closed: 'Clôturé', resolved: 'Résolu', cancelled: 'Annulé' }[x.status] || x.status)}</td>
        <td>${x.best_place ? `${x.best_place}e → ${esc(cm.data.pronoChoices[x.answer] || x.answer)}` : '—'}</td>
        <td class="actions">${['open', 'closed'].includes(x.status) ? `<button class="btn-sm" data-prono="resolve" data-id="${x.id}">Résoudre</button><button class="btn-sm ghost" data-prono="cancel" data-id="${x.id}">Annuler</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Aucun prono pour l\'instant.</td></tr>'}
      </tbody></table></div>`;
  el('cm-panel').onclick = async () => {
    const x = await api('POST', '/api/admin/community/panel', { channelId: el('cm-panel-ch').value });
    toast(x.ok ? 'Panneau posté.' : x.message, x.ok ? 'success' : 'error');
  };
  box.querySelectorAll('[data-app]').forEach(b => b.onclick = async () => {
    const action = b.dataset.app;
    let body = {};
    if (action === 'refuse') {
      const reason = await promptDialog('Refuser la candidature', 'Raison envoyée au candidat en MP :');
      if (reason == null) return;
      body = { reason };
    } else if (!await confirmDialog({ accept: 'Accepter', waive: 'Lever le délai', close: 'Fermer le salon', codeok: 'Code créateur' }[action], { accept: 'Donner le rôle grinder, poster le message d\'accueil et envoyer le MP ?', waive: 'Le joueur pourra repostuler tout de suite (il reçoit un MP).', close: 'Supprimer le salon privé de cette candidature ?', codeok: 'Tu as vu la capture avec le code créateur ?' }[action], 'Confirmer')) return;
    const x = await api('POST', `/api/admin/community/applications/${b.dataset.id}/${action}`, body);
    toast(x.ok ? 'C\'est fait.' : x.message, x.ok ? 'success' : 'error');
    cmApps();
  });
  box.querySelectorAll('[data-prono]').forEach(b => b.onclick = async () => {
    if (b.dataset.prono === 'cancel') {
      if (!await confirmDialog('Annuler le prono', 'Le message est supprimé et personne n\'est récompensé.', 'Annuler le prono')) return;
      const x = await api('POST', `/api/admin/community/pronos/${b.dataset.id}/cancel`);
      toast(x.ok ? 'Prono annulé.' : x.message, x.ok ? 'success' : 'error');
    } else {
      const place = await promptDialog('Résoudre le prono', 'Meilleure place K13 :');
      if (!place) return;
      const x = await api('POST', `/api/admin/community/pronos/${b.dataset.id}/resolve`, { place: parseInt(place, 10) });
      toast(x.ok ? `${x.result.winners} gagnant(s) récompensé(s).` : x.message, x.ok ? 'success' : 'error');
    }
    cmApps();
  });
}

// ── Textes du bot ──────────────────────────────────────────────────────────────
function cmTexts() {
  const box = el('cm-texts');
  const groups = {};
  for (const t of cm.data.texts) (groups[t.group] ||= []).push(t);
  box.innerHTML = `<p class="muted">Tous les messages du bot. Les variables entre accolades (cliquer pour insérer) sont remplacées automatiquement. Mentions Discord : <code>&lt;@&amp;ID&gt;</code> pour un rôle, <code>&lt;#ID&gt;</code> pour un salon.</p>` +
    Object.entries(groups).map(([g, list]) => `<div class="cm-group">${esc(g)}</div>` + list.map(t => `
      <div class="cm-text" data-key="${esc(t.key)}">
        <div class="card-title" style="margin-bottom:4px">${esc(t.label)} ${t.custom ? '<span class="pill pending">modifié</span>' : ''}</div>
        ${t.vars.length ? `<div class="cm-vars">${t.vars.map(v => `<span class="cm-var" data-var="${v}">{${v}}</span>`).join('')}</div>` : ''}
        <textarea maxlength="4000">${esc(t.text)}</textarea>
        <div class="toolbar" style="margin:6px 0 0"><button class="btn-primary sm" data-save type="button">Enregistrer</button>${t.custom ? '<button class="btn-sm ghost" data-reset type="button">↺ Texte d\'origine</button>' : ''}<span class="muted" style="margin-left:auto;font-size:11px">${t.text.length} / 4000</span></div>
      </div>`).join('')).join('');
  box.querySelectorAll('.cm-text').forEach(c => {
    const ta = c.querySelector('textarea'), key = c.dataset.key;
    c.querySelectorAll('.cm-var').forEach(v => v.onclick = () => {
      const ins = `{${v.dataset.var}}`, at = ta.selectionStart ?? ta.value.length;
      ta.value = ta.value.slice(0, at) + ins + ta.value.slice(ta.selectionEnd ?? at); ta.focus();
    });
    c.querySelector('[data-save]').onclick = async () => {
      const x = await api('PUT', `/api/admin/community/texts/${encodeURIComponent(key)}`, { text: ta.value });
      if (!x.ok) return toast(x.message, 'error');
      cm.data.texts = x.texts; toast('Texte enregistré.', 'success'); cmTexts();
    };
    const reset = c.querySelector('[data-reset]');
    if (reset) reset.onclick = async () => {
      if (!await confirmDialog('Texte d\'origine', 'Remettre le texte par défaut ?', 'Remettre')) return;
      const x = await api('DELETE', `/api/admin/community/texts/${encodeURIComponent(key)}`);
      if (!x.ok) return toast(x.message, 'error');
      cm.data.texts = x.texts; cmTexts();
    };
  });
}

// ── Réglages et commandes ──────────────────────────────────────────────────────
const CM_LABELS = {
  channels: ['Salons', { logs: 'Logs (arrivées, départs, MP reçus, alertes)', grindReport: 'Rapport hebdo staff des grinders', grindLeaderboard: 'Classement hebdo public des grinders', grindApplications: 'Fiches de candidature (boutons du staff)', welcome: 'Salon où s\'ouvrent les fils privés de bienvenue (vide = désactivé)', pronos: 'Pronos des cups', absencesFortnite: 'Absences grinders Fortnite', absencesBrawl: 'Absences grinders Brawl Stars' }],
  roles: ['Rôles', { staff: 'Staff (pingé pour les MP)', grindManager: 'Managers grind (valident les grinders)', moderators: 'Modos et staff (commandes et candidatures, comme les managers)', grinderFortnite: 'Grinder Fortnite', grinderBrawl: 'Grinder Brawl Stars', ultra: 'K13 Ultra', tiersFortnite: 'Paliers Fortnite (du 1er au dernier)', tiersBrawl: 'Paliers Brawl Stars (du 1er au dernier)', pathFan: 'Rôle donné par le bouton « Juste suivre K13 » (optionnel)', langEn: 'Rôle « English » de l\'onboarding (vide = trouvé par son nom)', onboardingFortnite: 'Rôle « Fortnite » de l\'onboarding (vide = par son nom)', onboardingBrawl: 'Rôle « Brawl Stars » de l\'onboarding (vide = par son nom)' }],
  categories: ['Catégories de tickets suivies', { grindFortnite: 'Tickets grind Fortnite (et salons de candidature)', grindBrawl: 'Tickets grind Brawl Stars', question: 'Tickets question', staff: 'Tickets staff', signalement: 'Tickets signalement' }],
  logs: ['Logs', { pingRoles: 'Pinger le staff / les managers dans les logs (MP reçus, candidatures, relances)' }],
  welcome: ['Arrivée guidée', { enabled: 'Fil de bienvenue (carte « Devenir grinder »)', mode: 'Mode : thread (fil privé par membre) ou channel (message dans le salon)', deleteAfterHours: 'Supprimer le fil après (heures)', dmFallback: 'MP si le salon est indisponible' }],
  applications: ['Candidatures', { enabled: 'Candidatures ouvertes', retryDays: 'Délai avant de repostuler après un refus (jours, levable au cas par cas)', creatorCode: 'Code créateur à vérifier', requireCode: 'Code créateur obligatoire pour accepter (Fortnite)', readScreenshots: 'Lire automatiquement les captures envoyées', ticketReminderHours: 'Relancer le staff après (heures sans réponse)' }],
  grind: ['Grinders : fidélisation', { weeklyMinScore: 'Score pour valider sa semaine', weeklyReward: 'Points par semaine validée', streakEvery: 'Bonus de série toutes les X semaines', streakBonus: 'Points du bonus de série', autoNudge: 'MP automatique aux grinders inactifs', inactiveDays: 'Alerte d\'inactivité après (jours)', absenceDays: 'Une absence déclarée couvre (jours)', weekly: 'Rapport + classement le dimanche soir', scoreVocalHour: 'Score par heure de vocal', scoreMessage: 'Score par message', tierThresholds: 'Score sur 30 jours pour proposer les paliers 1, 2, 3… (séparés par des virgules)' }],
  pronos: ['Pronos', { enabled: 'Pronos automatiques avant les cups', reward: 'Points pour une bonne réponse', choices: 'Réponses proposées (top10, top50, top100, top500, plus)' }],
  reengage: ['Relance des inactifs (MP)', { enabled: 'Activer (désactivé par défaut)', inactiveDays: 'Relancer après (jours sans activité)', cooldownDays: 'Pas plus d\'une relance tous les (jours)', maxPerDay: 'Maximum de MP par jour' }],
  jersey: ['Maillot (mis en avant aux grinders)', { enabled: 'Mettre le maillot en avant (MP, classement, « Ma progression », site)', opensOn: 'À partir du (AAAA-MM-JJ) : rien n\'est montré avant', closesOn: 'Jusqu\'au (AAAA-MM-JJ, vide = sans fin)', url: 'Lien de commande', image: 'Visuel du maillot (URL de l\'image)', title: 'Nom affiché', price: 'Prix affiché', button: 'Texte du bouton', goal: 'Objectif de ventes de la saison', soldBase: 'Ventes déjà faites (hors site)', countFrom: 'Compter les commandes du site à partir du (AAAA-MM-JJ)', showCount: 'Afficher le compteur « X / objectif »' }],
  invites: ['Défis d\'invitation', { minStayDays: 'Invitation comptée après (jours de présence)', minAccountDays: 'Compte Discord de plus de (jours)' }],
};

function cmField(section, key, val) {
  const id = `cms-${section}-${key}`, label = CM_LABELS[section][1][key] || key, m = cm.data.meta;
  const wrap = inner => `<div class="fg"><label class="fl" for="${id}">${esc(label)}</label>${inner}</div>`;
  if (typeof val === 'boolean') return `<div class="fg"><label style="display:flex;gap:8px;align-items:center;font-size:13px"><input type="checkbox" id="${id}" ${val ? 'checked' : ''}/> ${esc(label)}</label></div>`;
  if (typeof val === 'number') return wrap(`<input class="fi" id="${id}" type="number" min="0" step="any" value="${val}"/>`);
  if (Array.isArray(val)) {
    if (section === 'roles' && m) return wrap(`<select class="fi" id="${id}" multiple>${m.roles.map(r => `<option value="${r.id}"${val.includes(r.id) ? ' selected' : ''}>@${esc(r.name)}</option>`).join('')}</select><div class="fh">Ordre retenu : ${val.map(cmRole).map(esc).join(' → ') || '—'} (Ctrl/Cmd + clic)</div>`);
    return wrap(`<input class="fi" id="${id}" value="${esc(val.join(', '))}"/>`);
  }
  const list = section === 'channels' ? m?.channels.map(c => ({ id: c.id, name: `#${c.name}${c.parent ? ` (${c.parent})` : ''}` }))
    : section === 'roles' ? m?.roles.map(r => ({ id: r.id, name: `@${r.name}` })) : section === 'categories' ? m?.categories : null;
  if (list) {
    const known = !val || list.some(x => x.id === val);
    return wrap(`<select class="fi" id="${id}"><option value="">— aucun —</option>${known ? '' : `<option value="${esc(val)}" selected>ID ${esc(val)} (introuvable)</option>`}${list.map(x => `<option value="${x.id}"${x.id === val ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`);
  }
  return wrap(`<input class="fi" id="${id}" value="${esc(val)}"${section === 'channels' || section === 'roles' || section === 'categories' ? ' placeholder="ID Discord"' : ''}/>`);
}
function cmRead(section, key, val) {
  const f = el(`cms-${section}-${key}`);
  if (typeof val === 'boolean') return f.checked;
  if (typeof val === 'number') return Number(f.value);
  if (Array.isArray(val)) {
    if (f.multiple) {
      // Garde l'ordre existant, ajoute les nouveaux rôles à la fin (ordre du serveur)
      const sel = [...f.selectedOptions].map(o => o.value);
      return [...val.filter(v => sel.includes(v)), ...sel.filter(v => !val.includes(v))];
    }
    return f.value.split(',').map(x => x.trim()).filter(Boolean).map(x => (val.length && val.every(v => typeof v === 'number') ? Number(x) : x));
  }
  return f.value.trim();
}

function cmSettings() {
  const s = cm.data.settings, roles = cm.data.meta?.roles || [];
  const box = el('cm-settings');
  box.innerHTML = Object.entries(CM_LABELS).map(([sec, [title, fields]]) => `
    <div class="card" style="margin-bottom:12px"><div class="card-title">${esc(title)}</div>
      <div class="cm-set">${Object.keys(fields).filter(k => k in s[sec]).map(k => cmField(sec, k, s[sec][k])).join('')}</div></div>`).join('') + `
    <div class="card" style="margin-bottom:12px"><div class="card-title">Commandes du bot</div>
      <p class="muted" style="margin-bottom:8px">Sans rôle choisi : Administrateurs + managers grind (et staff pour /reply).</p>
      <div class="cm-set">${Object.entries(s.commands).map(([k, c]) => `<div class="fg">
        <label style="display:flex;gap:8px;align-items:center;font-size:13px;font-weight:600"><input type="checkbox" id="cmc-${k}-on" ${c.enabled ? 'checked' : ''}/> ${esc(cm.data.commandLabels[k] || k)}</label>
        ${roles.length ? `<select class="fi" id="cmc-${k}-roles" multiple>${roles.map(r => `<option value="${r.id}"${c.roles.includes(r.id) ? ' selected' : ''}>@${esc(r.name)}</option>`).join('')}</select>` : `<input class="fi" id="cmc-${k}-roles" value="${esc(c.roles.join(', '))}" placeholder="IDs de rôles"/>`}
      </div>`).join('')}</div></div>
    <div class="toolbar"><button class="btn-primary" id="cm-save" type="button">Enregistrer les réglages</button><button class="btn-sm ghost" id="cm-reset" type="button">↺ Réglages d'origine</button></div>`;
  el('cm-save').onclick = async () => {
    const body = {};
    for (const [sec, [, fields]] of Object.entries(CM_LABELS)) {
      body[sec] = {};
      for (const k of Object.keys(fields)) if (k in s[sec]) body[sec][k] = cmRead(sec, k, s[sec][k]);
    }
    body.commands = Object.fromEntries(Object.keys(s.commands).map(k => {
      const f = el(`cmc-${k}-roles`);
      return [k, { enabled: el(`cmc-${k}-on`).checked, roles: f.multiple ? [...f.selectedOptions].map(o => o.value) : f.value.split(',').map(x => x.trim()).filter(Boolean) }];
    }));
    const x = await api('PUT', '/api/admin/community/settings', body);
    if (!x.ok) return toast(x.message, 'error');
    cm.data.settings = x.settings; toast('Réglages enregistrés.', 'success'); cmSettings();
  };
  el('cm-reset').onclick = async () => {
    if (!await confirmDialog('Réglages d\'origine', 'Remettre tous les salons, rôles, options et droits des commandes par défaut ? Les textes ne changent pas.', 'Remettre')) return;
    const x = await api('POST', '/api/admin/community/settings/reset');
    if (!x.ok) return toast(x.message, 'error');
    cm.data.settings = x.settings; cmSettings();
  };
}
