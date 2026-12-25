'use strict';
/* Onglet « Tycoon » de l'admin : chiffres du jeu, récompenses réelles, gemmes en vente, sponsor. */
LOADERS.tycoon = loadTycoonAdmin;
let tya = null;

// Reset d'ouverture : toutes les parties à zéro, achats de la bêta rendus en gemmes
async function loadLaunchReset() {
  const r = await api('GET', '/api/admin/tycoon/launch-reset'), box = el('tya-reset');
  if (!box) return; if (!r.ok) { box.textContent = r.message; return; }
  const h = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), eur = c => `${(c / 100).toFixed(2).replace('.', ',')} €`, n = x => Number(x).toLocaleString('fr-FR');
  const when = t => new Date(t).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' });
  box.innerHTML = `<p class="muted" style="font-size:13px;margin:0 0 8px">Remet à zéro les <b>${n(r.players)}</b> parties du jeu. Les comptes et les points K13 restent, tout le monde est déconnecté. Une sauvegarde est faite avant. À lancer juste avant de publier l'app : impossible après l'ouverture (${r.open ? when(r.open) : 'date non réglée'}).</p>
    ${r.done ? `<p style="font-size:13px">✅ Dernier reset : ${when(r.done.at)} · ${n(r.done.players)} parties, ${n(r.done.gems)} gemmes rendues à ${r.done.buyers} acheteur(s).</p>` : ''}
    <div class="card-title" style="margin-top:10px">Achats de la bêta rendus en gemmes (${r.buyers.length})</div>
    ${r.buyers.length ? `<table style="width:100%;font-size:13px;border-collapse:collapse"><tr style="text-align:left"><th>Joueur</th><th>Achats</th><th>Payé</th><th>Reçoit</th></tr>${r.buyers.map(b => `<tr><td>${h(b.name)}</td><td>${b.n}</td><td>${eur(b.cents)}</td><td>${n(b.gems)} 💎${b.starter ? ' + tenue Rookie' : ''}</td></tr>`).join('')}</table>` : '<p class="muted" style="font-size:13px">Aucun vrai paiement enregistré (les achats de test ne comptent pas).</p>'}
    <button class="btn-sm danger" type="button" id="tya-reset-go" style="margin-top:10px" ${r.locked ? 'disabled' : ''}>${r.locked ? 'Le jeu est ouvert : reset bloqué' : 'Tout remettre à zéro'}</button>`;
  el('tya-reset-go').onclick = async () => {
    const typed = await promptDialog('Reset d\'ouverture', `Toutes les parties seront effacées. Tape ${r.confirm} pour confirmer.`);
    if (typed !== r.confirm) return toast('Annulé.');
    const x = await api('POST', '/api/admin/tycoon/launch-reset', { confirmText: typed });
    if (!x.ok) return toast(x.message, 'error');
    toast(`Reset fait : ${n(x.players)} parties, ${n(x.gems)} gemmes rendues à ${x.buyers} acheteur(s).`, 'success'); loadTycoonAdmin();
  };
}
async function loadTycoonAdmin() {
  loadCardsAdmin(); loadProsAdmin(); loadAnalytics(); loadLaunchReset();
  const r = await api('GET', '/api/admin/tycoon');
  if (!r.ok) return toast(r.message, 'error');
  tya = r;
  const st = r.stats, c = r.settings;
  const kpi = (lbl, val, sub = '') => `<div class="kpi"><div class="kpi-lbl">${lbl}</div><div class="kpi-val">${val}</div>${sub ? `<div class="cm-kpi-sub">${sub}</div>` : ''}</div>`;
  el('tya-kpis').innerHTML = [
    kpi('Joueurs', st.players.toLocaleString('fr-FR')),
    kpi('Actifs 24 h', st.active24h.toLocaleString('fr-FR'), `${st.active7d} sur 7 jours`),
    kpi('Gemmes vendues (30 j)', `${(st.sales30d.cents / 100).toFixed(2).replace('.', ',')} €`, `${st.sales30d.n} achat(s)`),
    kpi('Codes promo gagnés', st.codes.n, `${st.codes.used} utilisé(s)`),
    kpi('Meilleur PR', Number(st.topPR).toLocaleString('fr-FR')),
  ].join('');
  const chk = (id, v, label) => `<div class="fg"><label style="display:flex;gap:8px;align-items:center;font-size:13px"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}/> ${label}</label></div>`;
  const num = (id, v, label) => `<div class="fg"><label class="fl" for="${id}">${label}</label><input class="fi" id="${id}" type="number" min="0" step="any" value="${v}"/></div>`;
  el('tya-general').innerHTML = chk('tya-enabled', c.enabled, 'Jeu ouvert') + chk('tya-sale', c.gemsForSale, `Gemmes en vente${r.stripe ? '' : ' (Stripe non configuré : rien ne s\'affiche)'}`)
    + num('tya-chestGems', c.chestGems, 'Gemmes quand le coffre du jour en donne') + num('tya-chestChance', c.chestGemChance, 'Chance que le coffre donne des gemmes (0,1 = 1 sur 10)') + num('tya-chestMinutes', c.chestMinutes, 'Minutes de revenus du coffre du jour')
    + num('tya-k13Esc', c.k13Escalate, 'Boutique K13 : prix fixe, multiplié par X à chaque rachat du même article')
    + num('tya-hypeSec', c.hypeCoinSec, '1 point de Hype gagné = X secondes de revenus en pièces')
    + num('tya-promoDays', c.promoDays, 'Validité des codes promo (jours)') + num('tya-offline', c.offlineHours, 'Heures hors ligne') + num('tya-offlineJ', c.jerseyOfflineHours, 'Heures hors ligne avec le maillot');
  el('tya-general').innerHTML += `<div class="fg"><label class="fl" for="tya-hypeFull">Hype sur 7 jours pour le bonus maximum</label><input class="fi" type="number" id="tya-hypeFull" value="${c.hypeFull}"/></div>
    <div class="fg"><label class="fl" for="tya-hypeMax">Bonus Hype maximum (0,25 = +25 % de PR et de pièces)</label><input class="fi" type="number" step="0.05" id="tya-hypeMax" value="${c.hypeMax}"/></div>
    <div class="card-title" style="margin-top:12px">Réseaux du jeu (+gemmes une fois par réseau, lien vide = caché)</div>
    ${['tiktok', 'x', 'instagram', 'youtube', 'twitch', 'discord'].map(k => `<div class="fg"><label class="fl" for="tya-soc-${k}">${({ tiktok: 'TikTok', x: 'X', instagram: 'Instagram', youtube: 'YouTube', twitch: 'Twitch', discord: 'Discord (invitation)' })[k]}</label><input class="fi" id="tya-soc-${k}" placeholder="https://…" value="${esc((c.socials || {})[k] || '')}"/></div>`).join('')}
    <div class="fg"><label class="fl" for="tya-socGems">Gemmes par réseau</label><input class="fi" type="number" id="tya-socGems" value="${c.socialGems ?? 10}"/></div>
    <div class="card-title" style="margin-top:12px">Pubs récompensées (Google H5 Games Ads sur le web)</div>
    <div class="fg"><label class="fl"><input type="checkbox" id="tya-adOn" ${c.ads?.enabled ? 'checked' : ''}/> Activer les pubs</label></div>
    <div class="fg"><label class="fl" for="tya-adClient">Identifiant AdSense (ca-pub-…)</label><input class="fi" id="tya-adClient" placeholder="ca-pub-1234567890123456" value="${c.ads?.client || ''}"/></div>
    <div class="fg"><label class="fl"><input type="checkbox" id="tya-adTest" ${c.ads?.test !== false ? 'checked' : ''}/> Mode test (pubs de test Google, aucun revenu)</label></div>
    <div class="fg"><label class="fl" for="tya-adDay">Pubs max par jour et par joueur</label><input class="fi" type="number" id="tya-adDay" value="${c.ads?.perDay ?? 15}"/></div>
    <div class="fg"><label class="fl" for="tya-adShop">Pub de la boutique : minutes de revenus</label><input class="fi" type="number" id="tya-adShop" value="${c.ads?.shopMinutes ?? 20}"/></div>
    <div class="fg"><label class="fl" for="tya-adBoost">Bulle « ×2 gratuit » : minutes de boost</label><input class="fi" type="number" id="tya-adBoost" value="${c.ads?.boostMinutes ?? 30}"/></div>
    <div class="fg"><label class="fl" for="tya-adX">Retour hors ligne : récolte multipliée par</label><input class="fi" type="number" id="tya-adX" value="${c.ads?.tripleX ?? 3}"/></div>
    <div class="card-title" style="margin-top:12px">Pass saison</div>
    <div class="fg"><label class="fl">Identifiant (changer = nouvelle saison, tout le monde repart du palier 0)</label><input class="fi" id="tya-passId" value="${esc(c.pass.id)}"/></div>
    <div class="fg"><label class="fl">Nom</label><input class="fi" id="tya-passName" value="${esc(c.pass.name)}"/></div>
    <div class="toolbar"><input class="fi" style="min-width:0" id="tya-passFrom" value="${esc(c.pass.from)}" title="Début"/><input class="fi" style="min-width:0" id="tya-passTo" value="${esc(c.pass.to)}" title="Fin"/><input class="fi" style="min-width:0" type="number" id="tya-passGems" value="${c.pass.gems}" title="Prix en gemmes"/></div>`;
  renderRewardsAdmin(c.rewards);
  el('tya-prtable').innerHTML = `<p class="muted" style="font-size:12px;margin:0 0 6px">PR de base (×1) par place. Chaque cup le multiplie : ouverte ×0,5, Cash Cup ×1, Élite ×2, Qualifs ×3, Demi ×4, Finale ×5. Une ligne = « jusqu'à la place X : Y PR ».</p>
    <textarea class="fi" id="tya-prt" rows="10" style="font-family:monospace;width:100%">${c.prTable.map(([pl, v]) => `${pl} ${v}`).join('\n')}</textarea>`;
  el('tya-cheat').innerHTML = `<p class="muted" style="font-size:12px;margin:0 0 8px">Pour tester le jeu sur un compte (le tien ou celui d'un membre) : ID, pseudo ou ID Discord.</p>
    <div class="toolbar"><input class="fi" id="tya-cu" placeholder="Pseudo ou ID du membre" style="min-width:0;flex:1"/><input class="fi" id="tya-cv" placeholder="Valeur" style="min-width:0;width:120px"/></div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">${[['coins', '+ Pièces (valeur)'], ['hours', '+ Heures de revenus (valeur)'], ['gems', '+ Gemmes (valeur)'], ['tickets', 'Tickets pleins'], ['rival', '+ Points de rivale (vide = battue)'], ['pr', '+ PR (valeur)'], ['maxteam', 'Équipe au max'], ['poles', 'Ouvrir tous les pôles (niveau = valeur)'], ['boost', 'Boost ×2 (heures)'], ['chest', 'Coffre dispo'], ['premium', 'Pass premium'], ['flyer', '✨ Envoyer un bonus volant'], ['offer', '💰 Envoyer une offre (valeur : jackpot, rush, tickets, daily, move)'], ['reset', '⚠️ Remettre à zéro']].map(([k, l]) => `<button class="btn-sm${k === 'reset' ? ' danger' : ''}" type="button" data-cheat="${k}">${l}</button>`).join('')}</div>
    <div class="muted" id="tya-cres" style="font-size:12px;margin-top:8px"></div>`;
  renderAssetsAdmin(r.slots || [], r.assets || {});
  el('tya-packs').innerHTML = c.packs.map((p, n) => `<div class="toolbar" data-pack="${n}" style="margin-bottom:6px">
    <input class="fi" style="min-width:0" type="number" min="1" value="${p.gems}" data-f="gems" title="Gemmes"/>
    <input class="fi" style="min-width:0" type="number" min="0.5" step="0.01" value="${(p.price / 100).toFixed(2)}" data-f="price" title="Prix (€)"/>
    <input class="fi" style="min-width:0" value="${esc(p.tag || '')}" data-f="tag" placeholder="Étiquette (+10 %)"/></div>`).join('')
    + '<p class="muted" style="font-size:12px">Gemmes · prix en € · étiquette. Les gemmes restent dans le jeu : aucun remboursement en argent ni en points.</p>';
  el('tya-sponsor').innerHTML = `<div class="fg"><label class="fl">Nom (vide = aucun)</label><input class="fi" id="tya-spName" value="${esc(c.sponsor.name)}"/></div>
    <div class="fg"><label class="fl">Lien</label><input class="fi" id="tya-spUrl" value="${esc(c.sponsor.url)}" placeholder="https://"/></div>
    <div class="fg"><label class="fl">Logo (URL)</label><input class="fi" id="tya-spLogo" value="${esc(c.sponsor.logo)}" placeholder="https://"/></div>
    <p class="muted" style="font-size:12px">Affiché sur la salle « Bureau sponsors » de chaque joueur.</p>`;
}
// Images du jeu : un emplacement = une icône, un fond de salle ou un portrait
const TYA_EMO = { 'icon:coin': '🪙', 'icon:gem': '💎', 'icon:pr': '🏆', 'icon:usd': '💵', 'icon:ticket': '🎟️', 'icon:hype': '⚡', 'icon:boost': '🚀', 'icon:chest': '🎁', 'icon:team': '👥', 'icon:missions': '🎯', 'icon:pass': '🎫', 'icon:shop': '🛍️', 'icon:rewards': '🏷️', 'icon:top': '📊', 'icon:cup': '🏆', 'icon:logo': '🎮' };
function renderAssetsAdmin(slots, map) {
  const groups = [...new Set(slots.map(x => x.group))];
  el('tya-assets').innerHTML = groups.map(g => `<div class="card-title" style="margin-top:10px;font-size:13px">${esc(g)}</div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px">${slots.filter(x => x.group === g).map(x => {
      const url = map[x.key];
      const prev = url ? `<img src="${esc(url)}" alt="" style="width:44px;height:44px;object-fit:contain;border-radius:8px;background:#f1f5f9"/>` : `<span style="width:44px;height:44px;display:flex;align-items:center;justify-content:center;font-size:22px;border-radius:8px;background:#f1f5f9">${TYA_EMO[x.key] || '🖼️'}</span>`;
      return `<div style="display:flex;gap:8px;align-items:center;border:1px solid var(--border,#e2e8f0);border-radius:10px;padding:6px 8px">${prev}
        <div style="flex:1;min-width:0"><div style="font-size:13px;font-weight:600">${esc(x.label)}</div><div class="muted" style="font-size:11px">${url ? 'Image perso' : 'Image de base'}</div></div>
        <label class="btn-sm" style="cursor:pointer">Fichier<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-asset-file="${esc(x.key)}" hidden/></label>
        <button class="btn-sm" type="button" data-asset-url="${esc(x.key)}" title="Lien https">🔗</button>
        ${url ? `<button class="btn-sm danger" type="button" data-asset-del="${esc(x.key)}">Retirer</button>` : ''}</div>`;
    }).join('')}</div>`).join('');
}
async function sendAsset(key, file, url) {
  const fd = new FormData();
  fd.append('key', key);
  if (file) fd.append('file', file); else fd.append('url', url || '');
  const r = await fetch('/api/admin/tycoon/asset', { method: 'POST', body: fd, credentials: 'same-origin' }).then(x => x.json()).catch(() => ({ ok: false, message: 'Erreur réseau.' }));
  toast(r.ok ? 'Image enregistrée ✅' : r.message, r.ok ? 'success' : 'error');
  if (r.ok && tya) renderAssetsAdmin(tya.slots || [], (tya.assets = r.assets));
}
document.addEventListener('change', e => {
  const f = e.target.closest('[data-asset-file]');
  if (f && f.files[0]) sendAsset(f.dataset.assetFile, f.files[0]);
});

function readPrTable() {
  return el('tya-prt').value.split('\n').map(l => l.trim().split(/[\s;,:]+/).map(Number)).filter(r => r.length >= 2 && r.every(Number.isFinite)).map(r => [r[0], r[1]]);
}
function renderRewardsAdmin(list) {
  el('tya-rewards').innerHTML = list.map((r, n) => `<div class="toolbar" data-reward="${n}" data-id="${esc(r.id)}" style="margin-bottom:6px">
    <input class="fi" style="min-width:0" type="number" min="1" max="200000" value="${r.pr}" data-f="pr" title="PR"/>
    <span class="muted" style="font-size:12px;align-self:center">PR →</span>
    <input class="fi" style="min-width:0" type="number" min="0.1" step="0.1" value="${esc(r.value)}" data-f="value" title="Heures de revenus en pièces"/>
    <span class="muted" style="font-size:12px;align-self:center">h de revenus 🪙</span>
    <button class="btn-sm" data-del-reward="${n}" type="button">✕</button></div>`).join('');
}
function readRewards() {
  return [...document.querySelectorAll('[data-reward]')].map(row => ({ id: row.dataset.id || undefined, pr: Number(row.querySelector('[data-f=pr]').value), type: 'coins', value: Number(row.querySelector('[data-f=value]').value) }));
}
document.addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b || !tya) return;
  if (b.dataset.cheat) {
    const kind = b.dataset.cheat, user = el('tya-cu').value.trim();
    if (!user) return toast('Indique un membre (pseudo ou ID).', 'error');
    if (kind === 'reset' && !confirm(`Remettre à zéro la partie de ${user} ? C'est définitif.`)) return;
    const r = await api('POST', '/api/admin/tycoon/cheat', { user, kind, value: el('tya-cv').value });
    toast(r.ok ? `${r.user.name} : ${r.message}` : r.message, r.ok ? 'success' : 'error');
    if (r.ok) el('tya-cres').textContent = `${r.user.name} · ${r.summary.coins} pièces · ${r.summary.gems} gemmes · ${Number(r.summary.pr).toLocaleString('fr-FR')} PR · ${r.summary.players} joueur(s) · niveau ${r.summary.rating}`;
    return;
  }
  if (b.dataset.assetUrl) { const u = prompt('Lien de l\'image (https://…) :'); if (u) sendAsset(b.dataset.assetUrl, null, u.trim()); return; }
  if (b.dataset.assetDel) { if (confirm('Revenir à l\'image de base ?')) sendAsset(b.dataset.assetDel, null, ''); return; }
  if (b.id === 'tya-add-reward') { const l = readRewards(); l.push({ pr: 100000, type: 'coins', value: 24 }); renderRewardsAdmin(l); }
  if (b.dataset.delReward !== undefined) { const l = readRewards(); l.splice(Number(b.dataset.delReward), 1); renderRewardsAdmin(l); }
  if (b.id === 'ty-save') {
    const v = id => el(id).value;
    const body = {
      enabled: el('tya-enabled').checked, gemsForSale: el('tya-sale').checked,
      chestGems: v('tya-chestGems'), chestMinutes: v('tya-chestMinutes'), promoDays: v('tya-promoDays'), offlineHours: v('tya-offline'), jerseyOfflineHours: v('tya-offlineJ'),
      chestGemChance: v('tya-chestChance'), k13Escalate: v('tya-k13Esc'), hypeCoinSec: v('tya-hypeSec'),
      prTable: readPrTable(),
      hypeFull: Number(v('tya-hypeFull')), hypeMax: Number(v('tya-hypeMax')), pass: { id: v('tya-passId'), name: v('tya-passName'), from: v('tya-passFrom'), to: v('tya-passTo'), gems: Number(v('tya-passGems')) },
      rewards: readRewards(),
      packs: [...document.querySelectorAll('[data-pack]')].map(row => ({ gems: Number(row.querySelector('[data-f=gems]').value), price: Math.round(Number(row.querySelector('[data-f=price]').value) * 100), tag: row.querySelector('[data-f=tag]').value })),
      sponsor: { name: v('tya-spName'), url: v('tya-spUrl'), logo: v('tya-spLogo') },
      socials: Object.fromEntries(['tiktok', 'x', 'instagram', 'youtube', 'twitch', 'discord'].map(k => [k, v(`tya-soc-${k}`).trim()])), socialGems: Number(v('tya-socGems')), ads: { enabled: el('tya-adOn').checked, client: v('tya-adClient').trim(), test: el('tya-adTest').checked, perDay: Number(v('tya-adDay')), shopMinutes: Number(v('tya-adShop')), boostMinutes: Number(v('tya-adBoost')), tripleX: Number(v('tya-adX')) },
    };
    const r = await api('POST', '/api/admin/tycoon', body);
    toast(r.ok ? 'Réglages du Tycoon enregistrés ✅' : r.message, r.ok ? 'success' : 'error');
    if (r.ok) loadTycoonAdmin();
  }
});

// ── Mercato : cartes de joueurs (note /99, 5 stats, prix auto si vide) ──────────
const CARD_STATS = [['vis', 'Visée'], ['con', 'Construction'], ['edt', 'Edit'], ['qi', 'Game sense'], ['clt', 'Clutch']];
let TYA_CARDS = [];
async function loadCardsAdmin() {
  const r = await api('GET', '/api/admin/tycoon/cards');
  if (!r.ok) return;
  TYA_CARDS = r.cards;
  const row = c => `<tr data-card="${c.id}" style="${c.active ? '' : 'opacity:.5'}">
    <td><input class="fi" data-cf="name" value="${esc(c.name)}" maxlength="16" style="min-width:0;width:110px"/></td>
    <td><input class="fi" data-cf="club" value="${esc(c.club)}" maxlength="12" placeholder="K13…" style="min-width:0;width:70px"/></td>
    <td><input class="fi" data-cf="ovr" type="number" min="40" max="99" value="${c.ovr}" style="min-width:0;width:60px"/></td>
    ${CARD_STATS.map(([k]) => `<td><input class="fi" data-cs="${k}" type="number" min="1" max="99" value="${c.stats[k] ?? 50}" style="min-width:0;width:54px"/></td>`).join('')}
    <td><input class="fi" data-cf="price" type="number" min="0" value="${c.autoPrice ? '' : c.price}" placeholder="auto ${c.price}" style="min-width:0;width:90px"/></td>
    <td class="muted">${c.owner ? esc(c.owner) + (c.list_price ? ` · en vente $${c.list_price}` : '') : 'Libre'}</td>
    <td><div class="actions"><button class="btn-sm" type="button" data-card-save="${c.id}">Enregistrer</button><button class="btn-sm" type="button" data-card-del="${c.id}" style="color:var(--red)">✕</button></div></td></tr>`;
  el('tya-cards').innerHTML = `<p class="muted" style="font-size:12px;margin:0 0 8px">Les cartes des joueurs K13 (club K13). Note /99 → talent de départ. Prix vide = automatique selon la note. Le bouton Générer ajoute au mercato des exemplaires de vrais joueurs (liste en dessous).</p>
    <div class="toolbar"><span class="muted" style="font-size:13px">${TYA_CARDS.filter(c => c.active).length} cartes · ${TYA_CARDS.filter(c => c.active && !c.owner).length} libres. Générer</span><input class="fi" id="tya-gen-n" type="number" value="50" style="min-width:0;width:70px"/><span class="muted" style="font-size:13px">joueurs inventés, note de</span><input class="fi" id="tya-gen-min" type="number" value="58" style="min-width:0;width:60px"/><span class="muted" style="font-size:13px">à</span><input class="fi" id="tya-gen-max" type="number" value="94" style="min-width:0;width:60px"/><button class="btn-sm" type="button" id="tya-gen">Générer</button></div>
    <div style="overflow-x:auto;max-height:520px;overflow-y:auto"><table class="tbl"><thead><tr><th>Pseudo</th><th>Club</th><th>Note</th>${CARD_STATS.map(([, l]) => `<th>${l}</th>`).join('')}<th>Prix $</th><th>Propriétaire</th><th></th></tr></thead>
    <tbody>${TYA_CARDS.map(row).join('')}${row({ id: 'new', name: '', club: '', ovr: 75, stats: {}, autoPrice: true, price: 'auto', active: true, owner: null })}</tbody></table></div>`;
}
document.addEventListener('click', async e => {
  if (e.target.id === 'tya-gen') {
    const r = await api('POST', '/api/admin/tycoon/cards/generate', { n: Number(el('tya-gen-n').value), min: Number(el('tya-gen-min').value), max: Number(el('tya-gen-max').value) });
    toast(r.ok ? `${r.generated} joueurs ajoutés au mercato.` : r.message, r.ok ? 'success' : 'error');
    return loadCardsAdmin();
  }
  const save = e.target.closest('[data-card-save]'), del = e.target.closest('[data-card-del]');
  if (!save && !del) return;
  const tr = e.target.closest('[data-card]'), id = tr.dataset.card;
  if (del) {
    if (id === 'new') return;
    const c = TYA_CARDS.find(x => String(x.id) === id);
    if (!(await confirmDialog(`Supprimer ${c?.name || 'cette carte'} ?`, c?.owner ? `${c.owner} garde le joueur dans son orga, mais il redevient un joueur normal (plus revendable).` : 'La carte disparaît du mercato.', 'Supprimer'))) return loadCardsAdmin();
    const r = await api('DELETE', `/api/admin/tycoon/cards/${id}`);
    toast(r.ok ? 'Carte supprimée.' : r.message, r.ok ? 'success' : 'error');
    return loadCardsAdmin();
  }
  const v = f => tr.querySelector(`[data-cf="${f}"]`).value;
  const body = { id: id === 'new' ? undefined : Number(id), name: v('name'), club: v('club'), ovr: Number(v('ovr')), price: Number(v('price')) || 0, stats: Object.fromEntries(CARD_STATS.map(([k]) => [k, Number(tr.querySelector(`[data-cs="${k}"]`).value)])) };
  const r = await api('POST', '/api/admin/tycoon/cards', body);
  toast(r.ok ? `${r.card.name} enregistré (${r.card.rarity}).` : r.message, r.ok ? 'success' : 'error');
  if (r.ok) loadCardsAdmin();
});

// ── Stats du jeu : joueurs, sessions, rétention, décrochage, tuto, offres, ventes ──
async function loadAnalytics() {
  const box = el('tya-analytics'); if (!box) return;
  const r = await api('GET', `/api/admin/tycoon/analytics?days=${el('tya-an-days')?.value || 14}`);
  if (!r.ok) { box.innerHTML = `<p class="muted">${esc(r.message || 'Stats indisponibles')}</p>`; return; }
  const eur = c => `${(c / 100).toFixed(2).replace('.', ',')} €`;
  const tile = (l, v, sub) => `<div class="chip"><div class="chip-lbl">${l}</div><div class="chip-val">${v}</div>${sub ? `<div class="muted" style="font-size:11px">${sub}</div>` : ''}</div>`;
  const bars = (rows, key, fmt = x => x) => { const max = Math.max(1, ...rows.map(x => x[key])); return `<div style="display:flex;align-items:flex-end;gap:4px;height:120px;padding-top:14px">${rows.map(x => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;min-width:0" title="${esc(x.day || x.label)} : ${fmt(x[key])}"><small style="font-size:10px">${x[key] ? fmt(x[key]) : ''}</small><div style="width:100%;height:${Math.round(x[key] / max * 90)}%;min-height:${x[key] ? 2 : 0}px;background:var(--accent,#6d4aff);border-radius:4px 4px 0 0"></div><small class="muted" style="font-size:9.5px;white-space:nowrap">${esc((x.day || x.label).slice(x.day ? 5 : 0))}</small></div>`).join('')}</div>`; };
  const hbars = (rows, total) => { const max = Math.max(1, ...rows.map(x => x[1])); return rows.map(([k, n]) => `<div style="display:grid;grid-template-columns:130px 1fr 44px;gap:8px;align-items:center;font-size:13px;margin:3px 0"><span>${esc(k)}</span><div style="height:12px;background:#eee;border-radius:6px"><div style="height:100%;width:${Math.round(n / max * 100)}%;background:var(--accent,#6d4aff);border-radius:6px"></div></div><b style="text-align:right">${n}${total ? ` <small class="muted">${Math.round(n / total * 100)}%</small>` : ''}</b></div>`).join('') || '<p class="muted">Pas encore de données.</p>'; };
  const T = r.totals, R = r.retention, S = r.sales, O = r.offers;
  box.innerHTML = `
    ${r.since ? `<p class="muted" style="font-size:12px;margin:0 0 8px">Sessions, tuto et offres suivis depuis le ${new Date(r.since).toLocaleString('fr-FR')}. Joueurs et ventes : depuis le début.</p>` : '<p class="muted" style="font-size:12px;margin:0 0 8px">Le suivi des sessions démarre avec cette version : les graphiques de sessions se rempliront au fil des jours.</p>'}
    <div class="chips">
      ${tile('Joueurs', T.players, `${T.newToday} nouveau(x) aujourd'hui`)}
      ${tile('Actifs 24 h', T.active24h, `${T.active7d} sur 7 jours`)}
      ${tile('Session médiane', `${T.sessionsMedianMin} min`, `${T.sessions} sessions`)}
      ${tile('Revenus au J+1', R.d1plus === null ? '–' : `${R.d1plus} %`, `sur ${R.d1n} joueurs`)}
      ${tile('Partis en < 20 min', T.quickQuit, 'jamais revenus')}
      ${tile('Ventes', eur(S.totalCents), `${S.count} achats · ${S.payers} payeurs (${S.payerRate ?? 0} %)`)}
      ${tile('Par payeur', eur(S.arppuCents), `${eur(S.periodCents)} sur la période`)}
      ${tile('Écrans', `📱 ${r.screens.phone} · 💻 ${r.screens.desktop}`, 'dernière session')}
    </div>
    <div class="grid2" style="margin-top:12px">
      <div><div class="section-title">Joueurs actifs par jour</div>${bars(r.perDay, 'active')}</div>
      <div><div class="section-title">Ventes par jour</div>${bars(r.perDay, 'cents', c => `${Math.round(c / 100)} €`)}</div>
      <div><div class="section-title">Nouveaux joueurs par jour</div>${bars(r.perDay, 'new')}</div>
      <div><div class="section-title">Durée des sessions</div>${bars(r.buckets, 'n')}</div>
    </div>
    <div class="grid2" style="margin-top:12px">
      <div><div class="section-title">Où décrochent ceux qui ne reviennent plus (${r.gone} joueurs absents depuis 2 j)</div>${hbars(r.dropAt.map(x => [x.label, x.n]), r.gone)}</div>
      <div><div class="section-title">Tuto : jusqu'à quelle étape (${r.tutoStarted} commencés, ${r.tutoSkipped} passés ou finis)</div>${hbars(r.tuto.map(x => [`Étape ${x.step}`, x.n]), r.tutoStarted)}</div>
      <div><div class="section-title">Fenêtres les plus ouvertes</div>${hbars(r.panels)}</div>
      <div><div class="section-title">Offres : ${O.shown} vues, ${O.clicked} clics (${O.shown ? Math.round(O.clicked / O.shown * 100) : 0} %) · mega ${O.megaBought}/${O.megaShown} achetées · éclair ${O.flashBought}</div>${hbars(r.offerShow)}</div>
      <div><div class="section-title">Ventes par prix</div>${hbars(S.byPrice, S.count)}</div>
      <div><div class="section-title">⚠️ Comptes à surveiller (24 h)</div>${(r.suspects || []).map(x => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;margin:3px 0"><span>${esc(x.name)}</span><span class="muted">${Math.round(x.minutes / 60)} h actives · ${Math.round(x.longest / 60 * 10) / 10} h sans pause</span><button class="btn-sm" type="button" onclick="openTycoonEditor(${x.id})">Voir</button></div>`).join('') || '<p class="muted">Personne ne joue anormalement longtemps.</p>'}<p class="muted" style="font-size:11px">Plus de 12 h actives sur 24 h, ou plus de 4 h d'affilée sans pause : souvent un script ou un agent IA qui joue à la place du joueur.</p></div>
      <div><div class="section-title">Entonnoir d'achat (joueurs uniques, période)</div>${hbars(r.funnel || [], (r.funnel || [])[0]?.[1] || 1)}</div>
      <div><div class="section-title">Packs : ${r.packs?.opened || 0} ouverts par ${r.packs?.buyers || 0} joueurs · ${r.packs?.again || 0} « encore un » · ${r.packs?.fails || 0} refus (pas assez)</div>${hbars(r.packs?.by || [])}</div>
      <div><div class="section-title">Boutons les plus touchés (fenêtre › action)</div>${hbars(r.taps || [])}</div>
      <div><div class="section-title">Parcours d'un joueur</div>
        <div class="toolbar"><select class="fi" id="tya-jr-user">${(r.recent || []).map(p => `<option value="${p.id}">${esc(p.name)} · vu ${new Date(p.seen).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</option>`).join('')}</select>
        <select class="fi" id="tya-jr-h" style="max-width:110px"><option value="6">6 h</option><option value="48" selected>48 h</option><option value="168">7 jours</option></select>
        <button class="btn-sm" type="button" onclick="loadJourney()">Voir</button></div>
        <div id="tya-journey" style="max-height:420px;overflow:auto;font-size:12.5px;margin-top:8px"></div></div>
      <div><div class="section-title">Plus gros payeurs</div>${S.top.map(x => `<div style="display:flex;justify-content:space-between;font-size:13px;margin:3px 0"><span>${esc(x.name)}</span><b>${eur(x.cents)}</b></div>`).join('') || '<p class="muted">Aucun achat.</p>'}</div>
    </div>`;
}
document.addEventListener('change', e => { if (e.target.id === 'tya-an-days') loadAnalytics(); if (e.target.id === 'tya-jr-user' || e.target.id === 'tya-jr-h') loadJourney(); });
// Parcours : chaque action du joueur, groupée par session, la plus récente en haut
const JR_LBL = { session: '▶️ Ouvre le jeu', beat: null, panel: '🪟 Ouvre', tap: '👆', tuto: '🎓 Tuto', offer_show: '💡 Voit l\'offre', offer_click: '💰 Clique l\'offre', buy_click: '💳 Clique « acheter »', cup: '🏆 Cup', move: '🚚 Déménage', bonus: '🎁 Bonus', patch: '📰 Nouveautés', pack_open: '🎴 Ouvre un pack', pack_fail: '⛔ Pack refusé', pack_end: '🎴 Fin d\'ouverture', pack_again: '🔁 Rouvre un pack', error: '⚠️ Erreur' };
async function loadJourney() {
  const id = el('tya-jr-user')?.value, h = el('tya-jr-h')?.value || 48, box = el('tya-journey');
  if (!id || !box) return;
  box.innerHTML = '<p class="muted">Chargement…</p>';
  const r = await api('GET', `/api/admin/tycoon/journey/${id}?hours=${h}`);
  if (!r.ok) { box.innerHTML = `<p class="muted">${esc(r.message || 'Indisponible')}</p>`; return; }
  const fmt = d => { if (!d) return ''; return Object.entries(d).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · '); };
  let sess = null, beats = 0;
  const rows = [];
  for (const e of r.events) {
    if (e.name === 'beat') { beats++; continue; }
    if (e.session !== sess) { sess = e.session; rows.push(`<div style="margin:10px 0 4px;font-weight:700;border-top:1px solid #334155;padding-top:6px">Session ${esc(String(sess || '?').slice(0, 6))}</div>`); }
    rows.push(`<div style="display:flex;gap:8px"><span class="muted" style="min-width:92px">${new Date(e.at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span><span>${esc(JR_LBL[e.name] || e.name)} <span class="muted">${esc(fmt(e.data))}</span></span></div>`);
  }
  const paid = r.buys.map(b => `<div>💶 ${(b.cents / 100).toFixed(2).replace('.', ',')} € (${b.gems} gemmes) · ${new Date(b.at).toLocaleString('fr-FR')}</div>`).join('');
  box.innerHTML = `${paid ? `<div style="margin-bottom:6px">${paid}</div>` : ''}<p class="muted">${r.events.length - beats} actions, ${beats} min de jeu actives sur la période.</p>${rows.join('') || '<p class="muted">Aucune action sur la période.</p>'}`;
}

// ── Vrais joueurs : pays, rôle, note, actif (chaque modif touche tous les exemplaires du joueur) ──
const PROA = { q: '', game: '', nat: '', edited: false, page: 0, data: null };
const TE = () => window.TycoonEngine;
const flagOf = id => (window.K13Cards ? K13Cards.flag(id, 22) : id);
async function loadProsAdmin() {
  const box = el('tya-pros'); if (!box || !TE()) return;
  const qs = new URLSearchParams({ q: PROA.q, game: PROA.game, nat: PROA.nat, page: PROA.page, ...(PROA.edited ? { edited: 1 } : {}) });
  const r = await api('GET', `/api/admin/tycoon/pros?${qs}`);
  if (!r.ok) return toast(r.message, 'error');
  PROA.data = r;
  const E = TE(), nats = [...E.NATIONS].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const opt = (list, v) => list.map(([id, l]) => `<option value="${id}" ${id === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const G = E.GAMES.map(g => [g.id, `${g.emoji} ${g.name}`]), N = nats.map(n => [n.id, n.name]), R = E.ROLES.map(x => [x.id, x.name || x.id]);
  const rar = o => ({ icone: 'Icône', legende: 'Légende', or: 'Or', argent: 'Argent', bronze: 'Bronze' })[E.cardRarity(o)];
  const row = p => `<tr data-pro="${p.id}" style="${p.active ? '' : 'opacity:.45'}">
    <td style="white-space:nowrap"><span data-pflag>${flagOf(p.nat)}</span> <input class="fi" data-pf="name" value="${esc(p.name)}" maxlength="16" style="min-width:0;width:120px"/></td>
    <td><select class="fi" data-pf="game" style="min-width:0;width:150px">${opt(G, p.game)}</select></td>
    <td><select class="fi" data-pf="nat" style="min-width:0;width:150px">${opt(N, p.nat)}</select></td>
    <td><select class="fi" data-pf="role" style="min-width:0;width:110px">${opt(R, p.role)}</select></td>
    <td><input class="fi" data-pf="ovr" type="number" min="40" max="98" value="${p.ovr}" style="min-width:0;width:62px"/> <small class="muted" data-prar>${rar(p.ovr)}</small></td>
    <td style="text-align:center"><input type="checkbox" data-pf="active" ${p.active ? 'checked' : ''} title="Dans les packs et le mercato"/></td>
    <td class="muted" style="font-size:12px;white-space:nowrap">${p.rank ? '#' + p.rank : '—'}${p.region ? ' · ' + esc(p.region) : ''}<br>${p.copies} carte(s)${p.edited ? ' · <b style="color:var(--accent)">modifié</b>' : ''}</td>
    <td data-pst style="width:22px"></td></tr>`;
  const pages = Math.max(1, Math.ceil(r.total / r.per));
  const counts = E.GAMES.map(g => `${g.emoji} ${r.games[g.id] || 0}`).join(' · ');
  box.innerHTML = `<p class="muted" style="font-size:12px;margin:0 0 8px">Toutes les cartes du jeu sont de vrais joueurs (Fortnite Tracker pour Drop Royale, rosters Liquipedia pour les autres). Une carte = un exemplaire : il peut y avoir plusieurs fois le même joueur. Change le pays, le rôle ou la note : c'est enregistré tout de suite et appliqué à tous ses exemplaires (la note seulement pour ceux qui n'ont pas évolué). Décoché = ne sort plus des packs ni du mercato. ${counts}</p>
    <div class="toolbar" style="flex-wrap:wrap;gap:6px">
      <input class="fi" id="proa-q" placeholder="Rechercher un pseudo…" value="${esc(PROA.q)}" style="min-width:0;width:180px"/>
      <select class="fi" id="proa-game" style="min-width:0;width:160px"><option value="">Tous les jeux</option>${opt(G, PROA.game)}</select>
      <select class="fi" id="proa-nat" style="min-width:0;width:160px"><option value="">Tous les pays</option>${opt(N, PROA.nat)}</select>
      <label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" id="proa-edited" ${PROA.edited ? 'checked' : ''}/> Modifiés</label>
      <span class="muted" style="font-size:13px;margin-left:auto">${r.total} joueurs</span>
      <button class="btn-sm" type="button" data-proa-page="-1" ${PROA.page ? '' : 'disabled'}>‹</button><span style="font-size:13px">${PROA.page + 1} / ${pages}</span><button class="btn-sm" type="button" data-proa-page="1" ${PROA.page + 1 < pages ? '' : 'disabled'}>›</button>
      <button class="btn-sm" type="button" id="proa-add">+ Ajouter un joueur</button>
    </div>
    <div style="overflow-x:auto"><table class="tbl"><thead><tr><th>Pseudo</th><th>Jeu</th><th>Pays</th><th>Rôle</th><th>Note</th><th>Actif</th><th>Rang · cartes</th><th></th></tr></thead>
    <tbody>${PROA.adding ? row({ id: 'new', name: '', game: PROA.game || 'dropzone', nat: PROA.nat || 'fr', role: 'flex', ovr: 75, active: true, copies: 0 }) : ''}${r.rows.map(row).join('')}</tbody></table></div>`;
}
let proaTimer = null;
document.addEventListener('input', e => {
  if (e.target.id === 'proa-q') { clearTimeout(proaTimer); proaTimer = setTimeout(() => { PROA.q = e.target.value.trim(); PROA.page = 0; loadProsAdmin().then(() => { const i = el('proa-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }); }, 300); }
});
document.addEventListener('change', async e => {
  if (e.target.id === 'proa-game' || e.target.id === 'proa-nat' || e.target.id === 'proa-edited') {
    PROA.game = el('proa-game').value; PROA.nat = el('proa-nat').value; PROA.edited = el('proa-edited').checked; PROA.page = 0; return loadProsAdmin();
  }
  const tr = e.target.closest('[data-pro]'); if (!tr || !e.target.matches('[data-pf]')) return;
  const v = f => { const x = tr.querySelector(`[data-pf="${f}"]`); return x.type === 'checkbox' ? x.checked : x.value; };
  if (tr.dataset.pro === 'new' && !v('name').trim()) return;
  const st = tr.querySelector('[data-pst]'); st.textContent = '…';
  const body = { id: tr.dataset.pro === 'new' ? undefined : Number(tr.dataset.pro), name: v('name'), game: v('game'), nat: v('nat'), role: v('role'), ovr: Number(v('ovr')), active: v('active') };
  const r = await api('POST', '/api/admin/tycoon/pros', body);
  if (!r.ok) { st.textContent = '⚠️'; return toast(r.message, 'error'); }
  st.textContent = '✓';
  tr.querySelector('[data-pflag]').innerHTML = flagOf(body.nat);
  tr.style.opacity = body.active ? '' : '.45';
  if (tr.dataset.pro === 'new') { PROA.adding = false; toast(`${r.pro.name} ajouté.`, 'success'); return loadProsAdmin(); }
  toast(`${r.pro.name} : enregistré (${r.pro.copies} carte(s) mises à jour).`, 'success');
});
document.addEventListener('click', e => {
  const pg = e.target.closest('[data-proa-page]');
  if (pg) { PROA.page = Math.max(0, PROA.page + Number(pg.dataset.proaPage)); return loadProsAdmin(); }
  if (e.target.id === 'proa-add') { PROA.adding = true; return loadProsAdmin(); }
});
