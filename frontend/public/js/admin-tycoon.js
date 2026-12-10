'use strict';
/* Onglet « Tycoon » de l'admin : chiffres du jeu, récompenses réelles, gemmes en vente, sponsor. */
LOADERS.tycoon = loadTycoonAdmin;
let tya = null;

async function loadTycoonAdmin() {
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
    + num('tya-chestGems', c.chestGems, 'Gemmes du coffre du jour') + num('tya-chestMinutes', c.chestMinutes, 'Minutes de revenus du coffre du jour')
    + num('tya-exPoints', c.exchange.points, 'Échange : points K13 Loyalty…') + num('tya-exGems', c.exchange.gems, '… contre gemmes') + num('tya-exDaily', c.exchange.dailyGems, 'Maximum de gemmes par jour en échange')
    + num('tya-promoDays', c.promoDays, 'Validité des codes promo (jours)') + num('tya-offline', c.offlineHours, 'Heures hors ligne') + num('tya-offlineJ', c.jerseyOfflineHours, 'Heures hors ligne avec le maillot');
  el('tya-general').innerHTML += `<div class="fg"><label class="fl" for="tya-hypeFull">Hype sur 7 jours pour le bonus maximum</label><input class="fi" type="number" id="tya-hypeFull" value="${c.hypeFull}"/></div>
    <div class="fg"><label class="fl" for="tya-hypeMax">Bonus Hype maximum (0,25 = +25 % de PR et de pièces)</label><input class="fi" type="number" step="0.05" id="tya-hypeMax" value="${c.hypeMax}"/></div>
    <div class="card-title" style="margin-top:12px">Pass saison</div>
    <div class="fg"><label class="fl">Identifiant (changer = nouvelle saison, tout le monde repart du palier 0)</label><input class="fi" id="tya-passId" value="${esc(c.pass.id)}"/></div>
    <div class="fg"><label class="fl">Nom</label><input class="fi" id="tya-passName" value="${esc(c.pass.name)}"/></div>
    <div class="toolbar"><input class="fi" style="min-width:0" id="tya-passFrom" value="${esc(c.pass.from)}" title="Début"/><input class="fi" style="min-width:0" id="tya-passTo" value="${esc(c.pass.to)}" title="Fin"/><input class="fi" style="min-width:0" type="number" id="tya-passGems" value="${c.pass.gems}" title="Prix en gemmes"/></div>`;
  renderRewardsAdmin(c.rewards);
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
function renderRewardsAdmin(list) {
  el('tya-rewards').innerHTML = list.map((r, n) => `<div class="toolbar" data-reward="${n}" data-id="${esc(r.id)}" style="margin-bottom:6px">
    <input class="fi" style="min-width:0" type="number" min="1" max="200000" value="${r.pr}" data-f="pr" title="PR"/>
    <select class="fi" style="min-width:0" data-f="type">${['promo', 'gems', 'points', 'cos'].map(t => `<option value="${t}"${t === r.type ? ' selected' : ''}>${{ promo: 'Code promo %', gems: 'Gemmes', points: 'Points Loyalty', cos: 'Skin (id)' }[t]}</option>`).join('')}</select>
    <input class="fi" style="min-width:0" value="${esc(r.value)}" data-f="value"/>
    <button class="btn-sm" data-del-reward="${n}" type="button">✕</button></div>`).join('');
}
function readRewards() {
  return [...document.querySelectorAll('[data-reward]')].map(row => { const type = row.querySelector('[data-f=type]').value, v = row.querySelector('[data-f=value]').value; return { id: row.dataset.id || undefined, pr: Number(row.querySelector('[data-f=pr]').value), type, value: type === 'cos' ? v : Number(v) }; });
}
document.addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b || !tya) return;
  if (b.id === 'tya-add-reward') { const l = readRewards(); l.push({ pr: 100000, type: 'gems', value: 500 }); renderRewardsAdmin(l); }
  if (b.dataset.delReward !== undefined) { const l = readRewards(); l.splice(Number(b.dataset.delReward), 1); renderRewardsAdmin(l); }
  if (b.id === 'ty-save') {
    const v = id => el(id).value;
    const body = {
      enabled: el('tya-enabled').checked, gemsForSale: el('tya-sale').checked,
      chestGems: v('tya-chestGems'), chestMinutes: v('tya-chestMinutes'), promoDays: v('tya-promoDays'), offlineHours: v('tya-offline'), jerseyOfflineHours: v('tya-offlineJ'),
      exchange: { points: v('tya-exPoints'), gems: v('tya-exGems'), dailyGems: v('tya-exDaily') },
      hypeFull: Number(v('tya-hypeFull')), hypeMax: Number(v('tya-hypeMax')), pass: { id: v('tya-passId'), name: v('tya-passName'), from: v('tya-passFrom'), to: v('tya-passTo'), gems: Number(v('tya-passGems')) },
      rewards: readRewards(),
      packs: [...document.querySelectorAll('[data-pack]')].map(row => ({ gems: Number(row.querySelector('[data-f=gems]').value), price: Math.round(Number(row.querySelector('[data-f=price]').value) * 100), tag: row.querySelector('[data-f=tag]').value })),
      sponsor: { name: v('tya-spName'), url: v('tya-spUrl'), logo: v('tya-spLogo') },
    };
    const r = await api('POST', '/api/admin/tycoon', body);
    toast(r.ok ? 'Réglages du Tycoon enregistrés ✅' : r.message, r.ok ? 'success' : 'error');
    if (r.ok) loadTycoonAdmin();
  }
});
