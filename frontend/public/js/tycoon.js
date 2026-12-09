/* K13 Tycoon : le QG (3D + interface). Le serveur fait foi ; ici on anime l'état entre deux échanges. */
(function () {
  'use strict';
  const E = window.TycoonEngine;
  const $ = id => document.getElementById(id);
  const F = n => E.fmt(n);
  const N = n => fmtNum(Math.floor(n));
  let V = null, offset = 0, loop = null, sync = null, busy = false, qty = '1', jersey = null;
  let scene = null, sceneTried = false, sheet = null, shopTab = 'skins';

  const now = () => Date.now() + offset;
  const live = () => { const s = E.clone(V.state); E.settle(s, now(), V.mods); return s; };
  const targets = s => ['boutique', 'regie', ...s.rooms.map((_, i) => String(i))];
  const nameOf = tg => (E.isPost(tg) ? E.POSTS[tg].name : E.ROOMS[Number(tg)].name);
  const emojiOf = tg => (E.isPost(tg) ? E.POSTS[tg].emoji : E.ROOMS[Number(tg)].emoji);
  const crewOf = tg => (tg === 'boutique' ? 'Sam' : tg === 'regie' ? 'Tom' : E.CREW[Number(tg) % E.CREW.length]);
  const rateOf = (s, tg, t) => (E.isPost(tg) ? E.postRate(s, tg, V.mods, t) : E.roomRate(s, Number(tg), V.mods, t));
  const mins = ms => { const m = Math.ceil(ms / 60e3); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };
  const qtyOf = (s, tg) => {
    const l = E.lvlOf(s, tg), cap = E.capOf(s);
    if (qty === 'max') return Math.max(1, Math.min(E.maxLevels(s, tg), cap - l));
    if (qty === 'next') return Math.max(1, Math.min((E.nextBoost(l) || l + 1), cap) - l);
    return Math.max(1, Math.min(Number(qty), cap - l));
  };
  const RAR = { commun: '#94a3b8', rare: '#3b82f6', 'épique': '#a855f7', 'légendaire': '#f59e0b', exclusif: '#21d4c6' };
  const KIND_ICO = { outfit: '👕', theme: '🏠', neon: '💡', mascot: '🐾' };

  // ── Échanges avec le serveur ─────────────────────────────────────────────────
  async function load() {
    const r = await api('GET', '/api/user/tycoon');
    if (!r.ok) { toast(r.message || 'Tycoon indisponible.', 'error'); return; }
    apply(r);
    if (r.offline) {
      const o = $('hq-offline');
      o.innerHTML = `💤 Pendant ton absence : <b>+${F(r.offline.gained)} 🪙</b>${r.offline.capped ? ` <span>(plafond ${r.mods.offlineHours} h atteint)</span>` : ''}`;
      o.classList.remove('hidden');
      setTimeout(() => o.classList.add('hidden'), 9000);
    }
    renderSheet();
  }
  function apply(r) {
    V = r; offset = r.now - Date.now();
    for (const u of r.unlocked || []) celebrate(u);
  }
  function celebrate(u) {
    if (u.type === 'promo') { toast(`🎉 QG niveau ${u.hq} : code -${u.value} % sur la boutique K13 → ${u.code}`, 'success'); if (typeof confetti === 'function') confetti(); }
    else toast(`🎉 ${u.hq ? `QG niveau ${u.hq} : ` : ''}${u.text}`, 'success');
  }
  async function act(a, optimistic) {
    if (busy && a.type !== 'run') return;
    busy = true;
    if (optimistic) { optimistic(V.state); tick(); }
    const r = await api('POST', '/api/user/tycoon', a);
    busy = false;
    if (!r.ok) { toast(r.message || 'Action impossible.', 'error'); return load(); }
    if (r.url) { location.href = r.url; return; }
    apply(r);
    const res = r.result || {};
    if (a.type === 'mission') { toast(`🎯 Mission : +${F(res.gained)} 🪙${res.gems ? ` · +${res.gems} 💎` : ''} · +150 XP`, 'success'); scene?.burst(`+${F(res.gained)}`); }
    if (a.type === 'chest') { toast(`🎁 +${F(res.gained)} 🪙 · +${res.gems} 💎${res.daily ? ` · +${N(res.daily.points)} pts (série ${res.daily.streak} 🔥)` : ''}`, 'success'); scene?.burst(`+${F(res.gained)}`); if (typeof confetti === 'function') confetti(); }
    if (a.type === 'hq') { toast(`🏠 QG niveau ${res.hq} !${E.hqStage(res.hq).from === res.hq ? ` Bienvenue dans ${E.hqStage(res.hq).name.toLowerCase()} 🎉` : ''}`, 'success'); if (typeof confetti === 'function') confetti(); }
    if (a.type === 'prestige') toast(`🏅 ${E.divisionName(r.state.prestiges)} ! +${N(res.trophies)} trophées`, 'success');
    if (a.type === 'gemshop') toast(res.boostUntil ? '🚀 Boost ×2 activé !' : `⏩ +${F(res.gained)} 🪙`, 'success');
    if (a.type === 'exchange') toast(`💎 +${res.gems} gemmes`, 'success');
    if (a.type === 'skin') toast('✨ Skin débloqué ! Équipe-le quand tu veux.', 'success');
    if (a.type === 'passbuy') { toast('🎫 Pass premium activé !', 'success'); if (typeof confetti === 'function') confetti(); }
    if (a.type === 'pass') toast(`🎫 Palier ${a.tier} récupéré !`, 'success');
    if (a.type === 'open') { toast(`🎉 ${E.ROOMS[res.opened].emoji} ${E.ROOMS[res.opened].name} ouverte !`, 'success'); scene?.focus(String(res.opened)); }
    if (a.type === 'level' && res.levels) scene?.burst(`+${res.levels} niv.`, a.target);
    if (typeof updateBalance === 'function') updateBalance(r.balance);
    renderSheet();
  }

  // ── Panneaux ──────────────────────────────────────────────────────────────────
  function openSheet(name, arg) {
    sheet = { name, arg };
    $('hq-sheet').classList.remove('hidden');
    if (name === 'post') scene?.focus(arg);
    if (name === 'top') renderTop(); else renderSheet();
  }
  function closeSheet() { sheet = null; $('hq-sheet').classList.add('hidden'); }
  function renderSheet() {
    if (!sheet || !V) return;
    const s = live(), body = $('hq-sheet-body'), title = $('hq-sheet-title');
    const R = {
      post: () => { title.textContent = `${emojiOf(sheet.arg)} ${nameOf(sheet.arg)}`; body.innerHTML = postHTML(s, sheet.arg); },
      list: () => { title.textContent = '📋 Ta structure'; body.innerHTML = listHTML(s); },
      hq: () => { title.textContent = `🏠 QG niveau ${s.hq}`; body.innerHTML = hqHTML(s); },
      missions: () => { title.textContent = '🎯 Missions'; body.innerHTML = missionsHTML(s); },
      pass: () => { title.textContent = `🎫 ${V.pass.name}`; body.innerHTML = passHTML(s); },
      shop: () => { title.textContent = '🛍️ Boutique'; body.innerHTML = shopHTML(s); },
      rewards: () => { title.textContent = '🎁 Vraies récompenses'; body.innerHTML = rewardsHTML(s); },
    }[sheet.name];
    if (R) R();
    tick();
  }

  const seg = () => `<div class="hq-seg" id="hq-qty">${[['1', '×1'], ['10', '×10'], ['next', 'Palier'], ['max', 'Max']].map(([q, l]) => `<button data-q="${q}" class="${qty === q ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  function postHTML(s, tg) {
    const p = E.postOf(s, tg);
    const what = tg === 'boutique' ? 'vend ce que la régie lui apporte' : tg === 'regie' ? 'monte chercher la production des salles' : 'produit des pièces';
    return `<div class="hq-post-head"><div class="hq-post-ico">${emojiOf(tg)}</div><div><b>${crewOf(tg)}</b> ${what}.<br><small>${p.mgr ? '🧑‍💼 Un manager le fait tourner tout seul, même quand tu n\'es pas là.' : '💤 Sans manager, il ne bosse que 10 s quand tu cliques.'}</small></div></div>
      <div class="hq-stats"><div><small>Niveau</small><b data-live="lvl">${p.lvl}</b><small>max ${E.capOf(s)}</small></div><div><small>Débit</small><b data-live="rate"></b><small>pièces/s</small></div><div><small>Prochain bonus</small><b>${E.nextBoost(p.lvl) ? `niv. ${E.nextBoost(p.lvl)}` : '—'}</b><small>${E.nextBoost(p.lvl) && E.nextBoost(p.lvl) <= 200 ? 'vitesse' : 'gains'} ×2</small></div></div>
      ${seg()}
      <button class="hq-big" data-level="${tg}" data-live="buy"></button>
      <div class="hq-row2">
        ${p.mgr ? '' : `<button class="hq-btn" data-run="${tg}" data-live="run">▶ Lancer (10 s)</button>`}
        <button class="hq-btn" data-mgr="${tg}" data-live="mgr"></button>
      </div>
      ${E.lvlOf(s, tg) >= E.capOf(s) ? '<p class="hq-note">🔒 Niveau max atteint pour ton QG : monte-le avec de la ⚡ Hype pour aller plus haut.</p>' : ''}`;
  }
  function listHTML(s) {
    const next = E.ROOMS[s.rooms.length];
    const canOpen = next && s.rooms.length < E.maxRooms(s.hq);
    return `${seg()}<div class="hq-list">${targets(s).map(tg => {
      const p = E.postOf(s, tg);
      return `<div class="hq-li" data-open-post="${tg}"><span class="hq-li-ico">${emojiOf(tg)}</span><span class="hq-li-main"><b>${nameOf(tg)}</b><small data-li="${tg}"></small></span>
        <button class="hq-mini" data-level="${tg}" data-li-buy="${tg}"></button></div>`;
    }).join('')}</div>
      ${next ? `<div class="hq-li locked"><span class="hq-li-ico">${canOpen ? next.emoji : '🔒'}</span><span class="hq-li-main"><b>${next.name}</b><small>${canOpen ? `${F(next.base)} 🪙/s au niveau 1` : `QG niveau ${2 * s.rooms.length} requis`}</small></span>
        ${canOpen ? `<button class="hq-mini" data-open="1" data-cost="${next.unlock}">Ouvrir · ${F(next.unlock)}</button>` : ''}</div>` : ''}`;
  }
  function hqHTML(s) {
    const st = E.hqStage(s.hq), nextStage = E.HQ_STAGES.find(x => x.from > s.hq);
    const c = V.hype.nextCost, h = V.hype.available;
    const reward = V.rewards.find(r => !r.done);
    const src = V.hype.sources.map(x => `<li><span>${esc(x.label)}</span><b>+${N(x.n)} ⚡</b></li>`).join('') || '<li><span>Rien cette semaine… pour l\'instant 😉</span></li>';
    const gain = E.trophiesGain(s);
    return `<div class="hq-stage"><div class="hq-stage-lvl">${s.hq}</div><div><b>${st.name}</b><small>${nextStage ? `Prochaine étape : ${nextStage.name} au niveau ${nextStage.from}` : 'Étape finale !'}</small></div></div>
      <div class="hq-unlocks"><div>🏢 ${E.maxRooms(s.hq)} salle(s)</div><div>📈 niveaux jusqu'à ${E.capOf(s)}</div></div>
      ${c ? `<h4>Passer au niveau ${s.hq + 1}</h4>
        <div class="hq-cost"><span>⚡ Hype</span><div class="hq-bar"><i data-live="hypebar" style="width:${Math.min(100, h / c.hype * 100)}%"></i></div><b>${N(h)} / ${N(c.hype)}</b></div>
        <div class="hq-cost"><span>🪙 Pièces</span><div class="hq-bar"><i data-live="coinbar"></i></div><b data-live="coincost">${F(c.coins)}</b></div>
        <p class="hq-note">➕ ${s.hq + 1 <= 2 * E.ROOMS.length && E.maxRooms(s.hq + 1) > E.maxRooms(s.hq) ? 'une salle de plus, ' : ''}niveaux jusqu'à ${E.maxLevel(s.hq + 1)}${reward ? ` · 🎁 QG ${reward.hq} : ${rewardText(reward)}` : ''}</p>
        <button class="hq-big" id="hq-up" data-live="hqbtn">🏠 Monter le QG</button>` : '<p class="hq-note">QG au maximum, respect 👑</p>'}
      <h4>⚡ La Hype, c'est ton activité sur K13</h4>
      <p class="hq-note">Chaque point gagné en faisant les défis (messages et vocal Discord, lives Twitch, invitations, série du jour, grind, pronos) te donne autant de Hype. Le jeu seul n'en donne pas.</p>
      <ul class="hq-src">${src}</ul><small class="hq-muted">7 derniers jours</small>
      <button class="hq-btn wide" data-page="challenges">🎯 Faire des défis pour gagner de la Hype</button>
      <h4>🏅 ${E.divisionName(s.prestiges)}</h4>
      <p class="hq-note">Monter de division remet tes salles à zéro (pas ton QG, tes skins ni tes gemmes) et te donne des trophées : +2 % de gains chacun, pour toujours. Tu en as ${N(s.trophies)}.</p>
      <button class="hq-btn wide" id="hq-prestige" ${gain > 0 ? '' : 'disabled'}>${gain > 0 ? `Passer en ${E.divisionName(s.prestiges + 1)} (+${N(gain)} trophées)` : 'Les trophées arrivent à partir d\'1 B de pièces gagnées'}</button>`;
  }
  const rewardText = r => (r.type === 'promo' ? `code -${r.value} % boutique K13` : r.type === 'gems' ? `${r.value} 💎` : r.type === 'cos' ? `skin ${r.cosName}` : `${N(r.value)} pts`);
  function missionsHTML(s) {
    const all = typeof STATE !== 'undefined' ? STATE.challenges || [] : [];
    const real = all.filter(c => !c.completed).sort((a, b) => b.points - a.points).slice(0, 4);
    const ico = c => (typeof PLATFORMS !== 'undefined' && PLATFORMS[c.platform]?.icon) || '🎯';
    return `<h4>Dans ton QG</h4>${s.missions.map(m => `<div class="hq-mission" data-m="${m.id}"><div><b>${esc(E.missionLabel(m))}</b><div class="hq-bar"><i data-mfill="${m.id}"></i></div><small data-mtxt="${m.id}"></small></div>
        <button class="hq-mini" data-claim="${m.id}" disabled>${m.warp} min 🪙${m.gems ? ` + ${m.gems} 💎` : ''}</button></div>`).join('')}
      <h4>Sur K13 (⚡ Hype + points)</h4>
      ${real.length ? real.map(c => `<div class="hq-mission real"><div><b>${esc(ico(c))} ${esc(c.name || 'Défi')}</b><small>${esc(c.description || '')}</small></div><span class="hq-mini static">+${N(c.points || 0)} ⚡</span></div>`).join('') : '<p class="hq-note">Tous tes défis du moment sont faits, bien joué 💪</p>'}
      <button class="hq-btn wide" data-page="challenges">Voir tous les défis →</button>`;
  }
  function passHTML(s) {
    const P = V.pass;
    if (!P.live) return '<p class="hq-note">Pas de saison en cours, la prochaine arrive bientôt.</p>';
    const days = Math.max(0, Math.ceil((new Date(`${P.to}T23:59:59`) - new Date()) / 86400e3));
    const tier = P.tier, xpIn = P.xp - tier * P.xpPer;
    const rw = r => (!r ? '—' : r.gems ? `💎 ${r.gems}` : r.cos ? `${KIND_ICO[E.COS_BY_ID[r.cos]?.kind] || '✨'} ${esc(E.COS_BY_ID[r.cos]?.name || '')}` : r.warp ? `⏩ ${r.warp} min` : r.boost ? `🚀 ×2 ${r.boost} h` : '—');
    const cell = (r, t, track) => {
      if (!r) return '<div class="hq-tier empty"></div>';
      const claimed = (track === 'prem' ? P.claimedPrem : P.claimedFree).includes(t);
      const ok = t <= tier && (track === 'free' || P.premium);
      return `<div class="hq-tier ${track} ${claimed ? 'claimed' : ok ? 'ready' : 'locked'}">${rw(r)}${ok && !claimed ? `<button data-pass="${t}" data-track="${track}">Prendre</button>` : claimed ? '<i>✓</i>' : ''}</div>`;
    };
    return `<div class="hq-pass-top"><div><b>Palier ${tier} / ${P.tiers}</b><small>Fin dans ${days} jour(s) · 1 ⚡ Hype = 1 XP, mission = 150 XP</small></div>
        ${P.premium ? '<span class="hq-prem-on">⭐ Premium</span>' : `<button class="hq-btn gold" id="hq-passbuy">⭐ Premium · ${N(P.gems)} 💎</button>`}</div>
      <div class="hq-bar big"><i style="width:${tier >= P.tiers ? 100 : Math.floor(xpIn / P.xpPer * 100)}%"></i></div>
      <div class="hq-pass-grid"><div class="hq-pass-h"></div><div class="hq-pass-h">Gratuit</div><div class="hq-pass-h prem">⭐ Premium</div>
        ${P.rewards.map(r => `<div class="hq-pass-t${r.tier === tier + 1 ? ' next' : ''}">${r.tier}</div>${cell(r.free, r.tier, 'free')}${cell(r.prem, r.tier, 'prem')}`).join('')}</div>
      <p class="hq-legal">Le pass premium est 100 % cosmétique et confort : aucune récompense réelle n'en dépend.</p>`;
  }
  function skinCard(c) {
    const sw = c.colors.length ? c.colors.map(x => `<i style="background:${x}"></i>`).join('') : '<i style="background:transparent;border:1px dashed #64748b"></i>';
    let act = '';
    if (c.equipped) act = '<span class="hq-eq">Équipé</span>';
    else if (c.owned) act = `<button class="hq-mini" data-equip="${c.id}">Équiper</button>`;
    else if (c.src === 'shop') act = `<button class="hq-mini" data-skin="${c.id}" data-gems="${c.gems}">${N(c.gems)} 💎</button>`;
    else if (c.src === 'pass') act = '<span class="hq-src-tag">🎫 Pass</span>';
    else if (c.src === 'hq') act = `<span class="hq-src-tag">🏠 QG ${c.hq}</span>`;
    else if (c.src === 'jersey') act = `<span class="hq-src-tag">👕 ${c.secret ? 'Bientôt' : 'Acheteurs du maillot'}</span>`;
    return `<div class="hq-skin${c.equipped ? ' on' : ''}" style="--rar:${RAR[c.rarity] || '#94a3b8'}"><div class="hq-sw">${sw}</div><b>${esc(c.name)}</b><small>${esc(c.rarity)}</small>${act}</div>`;
  }
  function shopHTML(s) {
    const tabs = `<div class="hq-tabs">${[['skins', '✨ Skins'], ['boosts', '🚀 Boosts'], ['gems', '💎 Gemmes']].map(([k, l]) => `<button data-shoptab="${k}" class="${shopTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    if (shopTab === 'skins') {
      const featured = V.cosmetics.filter(c => c.featured);
      const groups = [['outfit', 'Tenues de ta team'], ['theme', 'Thèmes du QG'], ['neon', 'Néons'], ['mascot', 'Mascottes']];
      return tabs + `<h4>À la une aujourd'hui</h4><div class="hq-skins">${featured.map(skinCard).join('')}</div>`
        + groups.map(([k, l]) => `<h4>${KIND_ICO[k]} ${l}</h4><div class="hq-skins">${V.cosmetics.filter(c => c.kind === k).map(skinCard).join('')}</div>`).join('');
    }
    if (shopTab === 'boosts') {
      return tabs + Object.entries(V.gemShop).map(([id, it]) => `<div class="hq-li"><span class="hq-li-ico">${it.kind === 'x2' ? '🚀' : '⏩'}</span><span class="hq-li-main"><b>${esc(it.label)}</b><small>${it.kind === 'x2' ? 'Tous tes gains doublés' : `${it.hours} h de revenus tout de suite`}</small></span><button class="hq-mini" data-gemshop="${id}" data-gems="${it.gems}">${it.gems} 💎</button></div>`).join('')
        + `<div class="hq-li perk"><span class="hq-li-ico">👕</span><span class="hq-li-main"><b>Bonus maillot K13 : ×2 à vie</b><small>Les membres qui ont le maillot gagnent 2× plus et tournent 12 h hors ligne.</small></span>${V.bonuses.jersey ? '<span class="hq-eq">Actif</span>' : jersey?.live ? `<a class="hq-mini" href="${esc(jersey.url)}" target="_blank" rel="noopener">Voir</a>` : ''}</div>
          <div class="hq-li perk"><span class="hq-li-ico">🎮</span><span class="hq-li-main"><b>Bonus grinder K13 : ×1,25</b><small>Pour les grinders Fortnite et Brawl Stars.</small></span>${V.bonuses.grinder ? '<span class="hq-eq">Actif</span>' : ''}</div>`;
    }
    const ex = V.exchange;
    return tabs + `<div class="hq-gembal">💎 ${N(s.gems)} gemmes</div>
      <div class="hq-li"><span class="hq-li-ico">🔁</span><span class="hq-li-main"><b>${N(ex.points)} points → ${ex.gems} 💎</b><small>${ex.today}/${ex.dailyGems} 💎 échangés aujourd'hui · tu as ${N(V.balance)} pts</small></span><button class="hq-mini" data-exchange="1" ${V.balance >= ex.points && ex.today + ex.gems <= ex.dailyGems ? '' : 'disabled'}>Échanger</button></div>
      <p class="hq-note">Aussi gratuitement : coffre du jour, pass saison, niveaux du QG.</p>
      ${V.packs.length ? `<div class="hq-packs">${V.packs.map(p => `<button class="hq-pack" data-pack="${p.id}"><span>💎 ${N(p.gems)}</span>${p.tag ? `<em>${esc(p.tag)}</em>` : ''}<b>${(p.price / 100).toFixed(2).replace('.', ',')} €</b></button>`).join('')}</div>
        <p class="hq-legal">Paiement sécurisé par Stripe. Les gemmes servent uniquement dans le jeu : ni remboursables, ni échangeables contre de l'argent ou des points. Mineur ? Demande l'accord d'un parent.</p>` : ''}`;
  }
  function rewardsHTML(s) {
    const codes = V.codes.map(c => `<div class="hq-code${c.used ? ' used' : ''}"><b>${esc(c.code)}</b> -${c.discount} %${c.used ? ' · utilisé' : ` · jusqu'au ${new Date(c.expires_at.replace(' ', 'T') + 'Z').toLocaleDateString('fr-FR')} <button class="hq-mini" data-copy="${esc(c.code)}">Copier</button>`}</div>`).join('');
    return `<p class="hq-note">Les vraies récompenses arrivent avec le niveau de ton QG, qui ne monte qu'avec la ⚡ Hype (ton activité sur K13). Une fois chacune.</p>
      <div class="hq-ladder">${V.rewards.map(r => `<div class="hq-rung${r.done ? ' done' : s.hq >= r.hq - 1 ? ' near' : ''}"><span class="hq-rung-lvl">${r.hq}</span><span>${r.type === 'promo' ? '🏷️' : r.type === 'gems' ? '💎' : r.type === 'cos' ? '✨' : '💠'} ${rewardText(r)}</span><span>${r.done ? '✅' : s.hq >= r.hq - 1 ? 'bientôt' : '🔒'}</span></div>`).join('')}</div>
      ${codes ? `<h4>Mes codes</h4>${codes}<p class="hq-note">À saisir au paiement sur la boutique K13 (« Ajouter un code promo »).</p>` : ''}`;
  }
  async function renderTop() {
    $('hq-sheet-title').textContent = '🏆 Classement';
    const r = await api('GET', '/api/user/tycoon/leaderboard');
    if (!r.ok || sheet?.name !== 'top') return;
    $('hq-sheet-body').innerHTML = `<div class="hq-list">${r.top.map(x => `<div class="hq-li${x.me ? ' me' : ''}"><span class="hq-pos">${['🥇', '🥈', '🥉'][x.pos - 1] || x.pos}</span>
      ${x.avatar ? `<img class="hq-av" src="${esc(x.avatar)}" alt=""/>` : '<span class="hq-av"></span>'}
      <span class="hq-li-main"><b>${esc(x.name)}</b><small>QG ${x.hq} · ${esc(x.division)}</small></span><b>${F(x.earned)} 🪙</b></div>`).join('')}</div>
      ${r.rank && r.rank > r.top.length ? `<p class="hq-note">Ta place : ${r.rank}e</p>` : ''}`;
  }

  // ── À chaque image : chiffres, boutons, 3D ─────────────────────────────────────
  function tick() {
    if (!V) return;
    const s = live(), t = now(), mods = V.mods;
    scene?.update(s, { now, mods });
    $('hq-coins').textContent = F(s.coins);
    const ips = E.incomePerSec(s, mods, t), ipsMgr = E.incomePerSec(s, mods, t, true);
    $('hq-ips').textContent = `${F(ips)}/s${ipsMgr < ips ? ` · ${F(ipsMgr)}/s en ton absence` : ''}`;
    $('hq-hype').textContent = N(V.hype.available);
    $('hq-gems').textContent = N(s.gems);
    $('hq-lvl').textContent = s.hq;
    $('hq-stage').textContent = E.hqStage(s.hq).name;
    $('hq-div').textContent = E.divisionName(s.prestiges);
    $('hq-chest').classList.toggle('hidden', !V.chestReady);
    const chips = [];
    if (s.boostUntil > t) chips.push(`<span class="hq-chip hot">🚀 ×2 · ${mins(s.boostUntil - t)}</span>`);
    if (V.bonuses.jersey) chips.push('<span class="hq-chip gold">👕 Maillot ×2</span>');
    if (V.bonuses.grinder) chips.push('<span class="hq-chip">🎮 Grinder ×1,25</span>');
    $('hq-chips').innerHTML = chips.join('');
    const manual = targets(s).some(tg => !E.postOf(s, tg).mgr);
    $('hq-runall').classList.toggle('hidden', !manual);
    // Conseil du moment (premiers pas, goulot)
    const tip = $('hq-tip');
    const paused = [...s.rooms.map((_, i) => String(i)), 'regie', 'boutique'].find(tg => !E.working(E.postOf(s, tg), t));
    let msg = '';
    if (paused && !E.postOf(s, paused).mgr && s.earnedTotal < 500) msg = `👆 Clique sur ${nameOf(paused).toLowerCase()} pour faire bosser ${crewOf(paused)} (ou « Tout lancer »)`;
    else if (s.coins >= E.mgrCost('0') && !s.rooms[0].mgr) msg = '🧑‍💼 Tu peux recruter un manager : il bosse même quand tu n\'es pas là';
    else { const b = E.bottleneck(s, mods, t); if (b.who !== 'rooms' && ips > 0) msg = `⚠️ ${E.POSTS[b.who].name} te freine : améliore-la`; }
    tip.textContent = msg; tip.classList.toggle('hidden', !msg);
    // Points rouges
    let canMission = false;
    s.missions.forEach(m => {
      const p = E.missionProgress(s, m), done = p >= m.goal; if (done) canMission = true;
      const f = document.querySelector(`[data-mfill="${m.id}"]`), tx = document.querySelector(`[data-mtxt="${m.id}"]`), bt = document.querySelector(`[data-claim="${m.id}"]`);
      if (f) f.style.width = `${Math.min(100, Math.floor(p / m.goal * 100))}%`;
      if (tx) tx.textContent = m.kind === 'earn' ? `${F(p)} / ${F(m.goal)} 🪙` : `${N(p)} / ${N(m.goal)}`;
      if (bt) { bt.disabled = !done; bt.classList.toggle('ready', done); }
    });
    $('dot-missions').classList.toggle('hidden', !canMission);
    const P = V.pass;
    $('dot-pass').classList.toggle('hidden', !(P.live && P.rewards.some(r => r.tier <= P.tier && ((r.free && !P.claimedFree.includes(r.tier)) || (P.premium && r.prem && !P.claimedPrem.includes(r.tier))))));
    $('dot-list').classList.toggle('hidden', !(s.rooms.length < E.maxRooms(s.hq) && E.ROOMS[s.rooms.length] && E.ROOMS[s.rooms.length].unlock <= s.coins));
    // Panneau ouvert : parties vivantes
    if (sheet?.name === 'post') {
      const tg = sheet.arg, p = E.postOf(s, tg), k = qtyOf(s, tg), c = E.levelCost(s, tg, k), capped = p.lvl >= E.capOf(s);
      const q = sel => document.querySelector(`#hq-sheet [data-live="${sel}"]`);
      if (q('lvl')) q('lvl').textContent = p.lvl;
      if (q('rate')) q('rate').textContent = F(rateOf(s, tg, t) * (p.ab > t ? E.ABILITY.x : 1));
      if (q('buy')) { q('buy').innerHTML = capped ? '🔒 Niveau max du QG' : `<span>+${k} niveau${k > 1 ? 'x' : ''}</span><b>${F(c)} 🪙</b>`; q('buy').disabled = capped || c > s.coins; }
      if (q('run')) { const on = E.working(p, t); q('run').textContent = on ? `⏱ ${Math.ceil((p.shift - t) / 1000)} s` : '▶ Lancer (10 s)'; q('run').disabled = on; }
      const mg = q('mgr');
      if (mg) {
        if (!p.mgr) { mg.innerHTML = `🧑‍💼 Recruter un manager · ${F(E.mgrCost(tg))}`; mg.disabled = E.mgrCost(tg) > s.coins; mg.dataset.mode = 'hire'; }
        else if (p.ab > t) { mg.innerHTML = `⚡ ×3 encore ${mins(p.ab - t)}`; mg.disabled = true; mg.dataset.mode = ''; }
        else if (p.abReady > t) { mg.innerHTML = `⚡ Coup de boost dans ${mins(p.abReady - t)}`; mg.disabled = true; mg.dataset.mode = ''; }
        else { mg.innerHTML = '⚡ Coup de boost ×3 (5 min)'; mg.disabled = false; mg.dataset.mode = 'ability'; }
      }
    }
    if (sheet?.name === 'list') {
      for (const tg of targets(s)) {
        const p = E.postOf(s, tg), k = qtyOf(s, tg), c = E.levelCost(s, tg, k), sm = document.querySelector(`[data-li="${tg}"]`), bt = document.querySelector(`[data-li-buy="${tg}"]`);
        if (sm) sm.textContent = `niv. ${p.lvl} · ${F(rateOf(s, tg, t))}/s · ${p.mgr ? '🧑‍💼 auto' : E.working(p, t) ? '⏱ en cours' : '💤 en pause'}`;
        if (bt) { const capped = p.lvl >= E.capOf(s); bt.textContent = capped ? '🔒 max' : `+${k} · ${F(c)}`; bt.disabled = capped || c > s.coins; }
      }
    }
    if (sheet?.name === 'hq' && V.hype.nextCost) {
      const c = V.hype.nextCost, cb = document.querySelector('[data-live="coinbar"]'), btn = document.querySelector('[data-live="hqbtn"]');
      if (cb) cb.style.width = `${Math.min(100, s.coins / c.coins * 100)}%`;
      if (btn) { const okH = V.hype.available >= c.hype, okC = s.coins >= c.coins; btn.disabled = !(okH && okC); btn.textContent = okH && okC ? '🏠 Monter le QG' : !okH ? `⚡ Encore ${N(c.hype - V.hype.available)} Hype` : `🪙 Encore ${F(c.coins - s.coins)} pièces`; }
    }
    document.querySelectorAll('#hq-sheet [data-gems]').forEach(b => { b.disabled = Number(b.dataset.gems) > s.gems; });
    document.querySelectorAll('#hq-sheet [data-open]').forEach(b => { b.disabled = Number(b.dataset.cost) > s.coins; });
  }

  // ── Événements ───────────────────────────────────────────────────────────────
  document.addEventListener('click', e => {
    const page = $('page-tycoon');
    if (!page || !page.contains(e.target) || !V) return;
    const t = e.target.closest('button, a, [data-open-post]');
    if (!t) return;
    if (t.dataset.page) { closeSheet(); return; } // navigation de l'appli (Défis…)
    if (t.dataset.sheet) { if (t.dataset.shoptab) shopTab = t.dataset.shoptab; return sheet?.name === t.dataset.sheet && !t.dataset.shoptab ? closeSheet() : openSheet(t.dataset.sheet); }
    if (t.id === 'hq-sheet-close') return closeSheet();
    if (t.dataset.shoptab) { shopTab = t.dataset.shoptab; return renderSheet(); }
    if (t.dataset.q) { qty = t.dataset.q; document.querySelectorAll('#hq-qty button').forEach(b => b.classList.toggle('on', b === t)); return tick(); }
    if (t.dataset.run) return act({ type: 'run', target: t.dataset.run }, st => { E.settle(st, now(), V.mods); E.postOf(st, t.dataset.run).shift = now() + E.SHIFT_MS; });
    if (t.id === 'hq-runall') return act({ type: 'runall' }, st => { E.settle(st, now(), V.mods); for (const tg of targets(st)) { const p = E.postOf(st, tg); if (!p.mgr) p.shift = now() + E.SHIFT_MS; } });
    if (t.dataset.level) return act({ type: 'level', target: t.dataset.level, k: qty === 'max' || qty === 'next' ? qty : Number(qty) });
    if (t.dataset.openPost !== undefined && !e.target.closest('button')) return openSheet('post', t.dataset.openPost);
    if (t.dataset.mgr && t.dataset.mode) return act({ type: t.dataset.mode, target: t.dataset.mgr });
    if (t.dataset.open) return act({ type: 'open' });
    if (t.dataset.claim) return act({ type: 'mission', id: Number(t.dataset.claim) });
    if (t.dataset.gemshop) return act({ type: 'gemshop', item: t.dataset.gemshop });
    if (t.dataset.skin) return act({ type: 'skin', id: t.dataset.skin });
    if (t.dataset.equip) return act({ type: 'equip', id: t.dataset.equip });
    if (t.dataset.pass) return act({ type: 'pass', tier: Number(t.dataset.pass), track: t.dataset.track });
    if (t.id === 'hq-passbuy') { if (confirm(`Prendre le pass premium pour ${N(V.pass.gems)} 💎 ?`)) act({ type: 'passbuy' }); return; }
    if (t.dataset.exchange) { if (confirm(`Échanger ${N(V.exchange.points)} points contre ${V.exchange.gems} 💎 ?`)) act({ type: 'exchange' }); return; }
    if (t.dataset.pack) return act({ type: 'buygems', pack: t.dataset.pack });
    if (t.dataset.copy) { navigator.clipboard?.writeText(t.dataset.copy).then(() => toast('Code copié ✅', 'success')); return; }
    if (t.id === 'hq-chest') return act({ type: 'chest' });
    if (t.id === 'hq-up') return act({ type: 'hq' });
    if (t.id === 'hq-prestige') { if (confirm(`Passer en ${E.divisionName(V.state.prestiges + 1)} ? Tes salles repartent de zéro, tu gardes ton QG, tes skins, tes gemmes et tu gagnes des trophées.`)) act({ type: 'prestige' }); }
  });

  // Clic dans la 3D : une salle → on la lance si elle dort, et on ouvre son panneau
  function onPick(tg) {
    if (!V) return;
    const p = E.postOf(live(), tg);
    if (p && !p.mgr && !E.working(p, now())) act({ type: 'run', target: tg }, st => { E.settle(st, now(), V.mods); E.postOf(st, tg).shift = now() + E.SHIFT_MS; });
    openSheet('post', tg);
  }
  async function mountScene() {
    if (sceneTried) return;
    sceneTried = true;
    try {
      const mod = await import('/js/tycoon-3d.js');
      scene = mod.createScene($('hq-scene'), { onPick });
    } catch (e) {
      console.warn('[Tycoon] 3D indisponible :', e);
      $('hq-scene').innerHTML = '<div class="hq-no3d">La 3D ne marche pas sur cet appareil : utilise 📋 Salles en bas.</div>';
    }
  }

  window.Tycoon = {
    async open() {
      api('GET', '/api/user/jersey').then(j => { if (j.ok) jersey = j; });
      await load();
      await mountScene();
      clearInterval(loop); clearInterval(sync);
      loop = setInterval(tick, 150);
      sync = setInterval(() => { if (!busy) api('GET', '/api/user/tycoon').then(r => { if (r.ok) { apply(r); if (sheet && sheet.name !== 'top') renderSheet(); } }); }, 45000);
    },
    close() { clearInterval(loop); clearInterval(sync); loop = sync = null; closeSheet(); },
  };
}());
