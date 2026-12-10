/* K13 Tycoon : ton joueur pro dans les locaux K13 (3D en étages + interface rapide).
 * Le serveur fait foi : chaque action est appliquée tout de suite à l'écran (même moteur), puis envoyée
 * dans une file ; si le serveur refuse, on recharge la partie. */
(function () {
  'use strict';
  const E = window.TycoonEngine;
  const $ = id => document.getElementById(id);
  const F = n => E.fmt(n);
  const N = n => fmtNum(Math.floor(n));
  const ROW = () => (window.innerWidth < 600 ? 150 : 176);
  const MAIN = () => Math.round(ROW() * 1.7);
  const HEAD = () => (window.innerWidth < 600 ? 64 : 84);
  let V = null, offset = 0, loop = null, sync = null, qty = '1', jersey = null;
  let scene = null, sceneTried = false, sheet = null, shopTab = 'skins', rowsKey = '';
  const queue = []; let sending = false, lastView = null;

  const now = () => Date.now() + offset;
  const live = () => { const s = E.clone(V.state); E.settle(s, now(), V.mods); return s; };
  const mins = ms => { const m = Math.ceil(ms / 60e3); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };
  const qtyOf = (s, i) => {
    const l = s.rooms[i].lvl;
    if (qty === 'max') return Math.max(1, E.maxBuy(s, i));
    if (qty === 'next') return Math.max(1, (E.nextMilestone(l) || l + 1) - l);
    return Math.max(1, Math.min(Number(qty), E.MAX_LEVEL - l));
  };
  const RAR = { commun: '#94a3b8', rare: '#3b82f6', 'épique': '#a855f7', 'légendaire': '#f59e0b', exclusif: '#21d4c6' };
  const KIND_ICO = { outfit: '👕', theme: '🏠', neon: '💡', mascot: '🐾' };
  const boom = () => { if (typeof confetti === 'function') confetti(); };

  // ── Serveur : chargement et file d'actions ────────────────────────────────────
  async function load() {
    const r = await api('GET', '/api/user/tycoon');
    if (!r.ok) { toast(r.message || 'Jeu indisponible.', 'error'); return; }
    apply(r);
    if (r.offline) flash(`💤 Pendant ton absence : <b>+${F(r.offline.gained)} 🪙</b>${r.offline.capped ? ` <span>(max ${r.mods.offlineHours} h${r.bonuses.jersey ? '' : ', 12 h avec le maillot'})</span>` : ''}`);
    renderRows(true); renderSheet();
  }
  function apply(r) { V = r; offset = r.now - Date.now(); for (const u of r.unlocked || []) celebrate(u); }
  function celebrate(u) {
    if (u.type === 'promo') { toast(`🎉 ${N(u.pr)} PR atteints : code -${u.value} % sur la boutique K13 → ${u.code}`, 'success'); boom(); }
    else toast(`🎉 ${u.pr ? `${N(u.pr)} PR : ` : ''}${u.text}`, 'success');
  }
  function flash(html) { const o = $('hq-offline'); o.innerHTML = html; o.classList.remove('hidden'); clearTimeout(flash.t); flash.t = setTimeout(() => o.classList.add('hidden'), 6000); }
  // Action instantanée : appliquée tout de suite à l'écran, envoyée au serveur dans l'ordre
  function quick(a) {
    try {
      const s = V.state, t = now();
      E.settle(s, t, V.mods);
      E.act(s, { type: a.type, i: a.i, k: a.k, id: a.id }, t);
      V.state = s;
    } catch (e) { toast(e.message, 'error'); return false; }
    queue.push(a); pump(); tick(); return true;
  }
  async function pump() {
    if (sending) return;
    sending = true;
    while (queue.length) {
      const a = queue.shift();
      const r = await api('POST', '/api/user/tycoon', a);
      if (!r.ok) { queue.length = 0; toast(r.message || 'Action refusée.', 'error'); sending = false; return load(); }
      lastView = r;
    }
    sending = false;
    if (lastView) { const keep = V.state; apply(lastView); lastView = null; if (!keep) renderRows(); }
    renderSheet();
  }
  // Action qui a besoin de la réponse du serveur (cup, coffre, achats…)
  async function call(a) {
    while (sending) await new Promise(r => setTimeout(r, 40));
    const r = await api('POST', '/api/user/tycoon', a);
    if (!r.ok) { toast(r.message || 'Action impossible.', 'error'); return null; }
    if (r.url) { location.href = r.url; return null; }
    apply(r);
    if (typeof updateBalance === 'function') updateBalance(r.balance);
    renderRows(); renderSheet();
    return r;
  }

  // ── Les étages ────────────────────────────────────────────────────────────────
  function renderRows(force) {
    if (!V) return;
    const s = live();
    const shown = Math.min(E.ROOMS.length, s.rooms.filter(r => r.lvl > 0).length + 1);
    const key = `${shown}|${!!V.starter}|${window.innerWidth < 600}`;
    if (!force && key === rowsKey) return;
    rowsKey = key;
    const rows = [`<div class="hq-head" style="height:${HEAD()}px"></div>`];
    rows.push(`<div class="hq-row main" style="height:${MAIN()}px">
      <div class="hq-player">
        <div class="hq-player-name">🎮 Ton joueur pro</div>
        <div class="hq-rating"><span>Niveau</span><b id="hq-rating">0</b><small>/100</small></div>
        <div class="hq-bar"><i id="hq-rating-bar"></i></div>
        <div class="hq-player-stats"><span id="hq-cupname"></span><span id="hq-record"></span></div>
        <div class="hq-player-btns"><button class="hq-btn" data-sheet="setup">🛠️ Setup</button><button class="hq-btn" data-train="1" id="hq-train"></button></div>
      </div>
      <div class="hq-cupbox">
        <button class="hq-cta" id="hq-play"><span>🏆 Jouer la cash cup</span><small id="hq-tickets"></small></button>
        <small class="hq-next" id="hq-nextcup"></small>
        ${V.starter ? `<button class="hq-starter" data-pack="starter">🎁 <b>Pack de départ</b><small>${V.starter.gems} 💎 + tenue Rookie · ${(V.starter.price / 100).toFixed(2).replace('.', ',')} €</small></button>` : ''}
        ${V.pass.live && !V.pass.premium ? '<button class="hq-passcta" data-sheet="pass">⭐ Pass saison premium</button>' : ''}
      </div>
    </div>`);
    for (let i = 0; i < shown; i++) {
      const R = E.ROOMS[i], p = s.rooms[i];
      if (!p.lvl) {
        rows.push(`<div class="hq-row locked" style="height:${ROW()}px" data-i="${i}">
          <div class="hq-lock"><b>${R.emoji} ${R.name}</b><small>Nouveau local à ouvrir</small></div>
          <div class="hq-ctrl"><button class="hq-buy open" data-level="${i}" data-k="1" id="hq-buy-${i}"></button></div></div>`);
        continue;
      }
      rows.push(`<div class="hq-row" style="height:${ROW()}px" data-i="${i}">
        <button class="hq-tap" data-run="${i}" aria-label="Lancer ${R.name}"></button>
        <div class="hq-info"><b>${R.emoji} ${R.name}</b><span id="hq-lvl-${i}"></span><span class="hq-rate" id="hq-rate-${i}"></span></div>
        <div class="hq-work" id="hq-work-${i}"></div>
        <div class="hq-ctrl">
          <button class="hq-mgr" data-mgr="${i}" id="hq-mgr-${i}"></button>
          <button class="hq-buy" data-level="${i}" id="hq-buy-${i}"></button>
        </div>
      </div>`);
    }
    $('hq-rows').innerHTML = rows.join('');
    scene?.setLayout({ rowPx: ROW(), headPx: HEAD(), mainPx: MAIN() });
    tick();
  }

  // ── À chaque image : chiffres et boutons ─────────────────────────────────────────
  function tick() {
    if (!V) return;
    const s = live(), t = now(), mods = V.mods;
    scene?.update(s, { now, mods });
    $('hq-coins').textContent = F(s.coins);
    const ips = E.incomePerSec(s, mods, t), ipsM = E.incomePerSec(s, mods, t, true);
    $('hq-ips').textContent = `${F(ips)}/s${ipsM < ips ? ` · ${F(ipsM)}/s auto` : ''}`;
    const pr = E.prOf(s, t);
    $('hq-pr').textContent = E.prFmt(pr);
    $('hq-usd').textContent = E.usd(s.earnings);
    $('hq-gems').textContent = N(s.gems);
    $('hq-hype').textContent = `⚡ +${Math.round((V.hype.bonus || 0) * 100)} %`;
    $('hq-boost').innerHTML = s.boostUntil > t ? `🚀 ×2 · ${mins(s.boostUntil - t)}` : '🚀 Boost ×2';
    $('hq-boost').classList.toggle('on', s.boostUntil > t);
    $('hq-chest').classList.toggle('hidden', !V.chestReady);
    // Chambre du joueur
    const R = E.rating(s), cup = E.cupFor(pr), tk = E.tickets(s, t);
    if ($('hq-rating')) {
      $('hq-rating').textContent = R.toFixed(1).replace('.', ',');
      $('hq-rating-bar').style.width = `${R}%`;
      $('hq-cupname').textContent = cup.name;
      $('hq-record').textContent = `${s.stats.cups} cups · ${s.stats.wins} top 1${s.stats.best ? ` · meilleur #${s.stats.best}` : ''}`;
      const tc = E.trainCost(s.train || 0), tr = $('hq-train');
      tr.innerHTML = s.train >= E.TRAIN.max ? '🏋️ Entraînement max' : `🏋️ Entraînement ${s.train || 0} → ${(s.train || 0) + 1} · ${F(tc)}`;
      tr.disabled = s.train >= E.TRAIN.max || tc > s.coins;
      $('hq-play').disabled = tk.n < 1;
      $('hq-tickets').textContent = `🎟️ ${tk.n}/${E.TICKET_MAX} ticket${tk.n > 1 ? 's' : ''}`;
      const nx = E.CUPS.find(c => c.minPR > pr);
      $('hq-nextcup').textContent = `${tk.next ? `Prochain ticket dans ${mins(tk.next - t)}` : 'Tickets au max'}${nx ? ` · ${nx.name.replace('Cash Cup · ', '')} à ${E.prFmt(nx.minPR)} PR` : ''}`;
    }
    // Étages
    let manual = false;
    s.rooms.forEach((p, i) => {
      const buy = $(`hq-buy-${i}`); if (!buy) return;
      if (!p.lvl) { const c = E.cost(s, i, 1); buy.innerHTML = `<span>Ouvrir</span><b>${F(c)} 🪙</b>`; buy.disabled = c > s.coins || !E.unlocked(s, i); return; }
      const k = qtyOf(s, i), c = E.cost(s, i, k), nb = E.nextMilestone(p.lvl);
      buy.innerHTML = `<span>⬆ Niv. ${p.lvl} → ${p.lvl + k}</span><b>${F(c)} 🪙</b><i style="width:${nb ? Math.floor((p.lvl - ([0, ...E.SPEED_AT, ...E.PROFIT_AT].filter(x => x <= p.lvl).pop() || 0)) / (nb - ([0, ...E.SPEED_AT, ...E.PROFIT_AT].filter(x => x <= p.lvl).pop() || 0)) * 100) : 100}%"></i>`;
      buy.disabled = c > s.coins || p.lvl >= E.MAX_LEVEL;
      $(`hq-lvl-${i}`).textContent = `Niv. ${p.lvl}${nb ? ` · ×2 au niv. ${nb}` : ''}`;
      $(`hq-rate-${i}`).textContent = `${F(E.ratePerSec(s, i, mods, t) * (p.ab > t ? E.ABILITY.x : 1))} 🪙/s`;
      const on = E.working(p, t), w = $(`hq-work-${i}`);
      if (!p.mgr) manual = true;
      w.innerHTML = p.mgr ? (p.ab > t ? `⚡ ×3 · ${mins(p.ab - t)}` : '') : on ? `<i style="width:${Math.max(0, (p.shift - t) / E.SHIFT_MS * 100)}%"></i><span>⏱ ${Math.ceil((p.shift - t) / 1000)} s</span>` : '<span class="wake">👆 Touche pour lancer</span>';
      w.className = `hq-work${p.mgr ? ' auto' : on ? ' on' : ' off'}`;
      const mg = $(`hq-mgr-${i}`);
      if (!p.mgr) { mg.innerHTML = `<span>🧑‍💼</span><small>Manager<br>${F(E.ROOMS[i].mgr)}</small>`; mg.disabled = E.ROOMS[i].mgr > s.coins; mg.dataset.mode = 'hire'; }
      else if (p.ab > t) { mg.innerHTML = '<span>⚡</span><small>Boost<br>actif</small>'; mg.disabled = true; mg.dataset.mode = ''; }
      else if (p.abReady > t) { mg.innerHTML = `<span>⚡</span><small>Boost<br>${mins(p.abReady - t)}</small>`; mg.disabled = true; mg.dataset.mode = ''; }
      else { mg.innerHTML = '<span>⚡</span><small>Boost<br>×3</small>'; mg.disabled = false; mg.dataset.mode = 'ability'; }
    });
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
    if (sheet?.name === 'setup') for (const it of E.SETUP) {
      const b = document.querySelector(`[data-setup="${it.id}"]`); if (!b) continue;
      const l = s.setup[it.id] || 0; b.disabled = l >= E.SETUP_MAX || E.setupCost(it, l) > s.coins;
    }
    document.querySelectorAll('#hq-sheet [data-gems]').forEach(b => { b.disabled = Number(b.dataset.gems) > s.gems; });
  }

  // ── La cash cup : petite animation puis résultat ─────────────────────────────────
  async function playCup() {
    const box = $('hq-cup'), s = live(), cup = E.cupFor(E.prOf(s, now()));
    box.innerHTML = `<div class="hq-cup-card"><small>${esc(cup.name)} · ${N(cup.players)} joueurs</small><div class="hq-cup-place" id="hq-cup-place">#${N(cup.players)}</div><div class="hq-cup-sub">Ton joueur est en game…</div></div>`;
    box.classList.remove('hidden');
    const t0 = performance.now();
    let target = null;
    const anim = () => {
      const k = Math.min(1, (performance.now() - t0) / 1800);
      const shown = target ? Math.round(cup.players - (cup.players - target) * (1 - Math.pow(1 - k, 3))) : Math.round(cup.players * (1 - k * 0.6 * Math.random()));
      const el = $('hq-cup-place'); if (el) el.textContent = `#${N(Math.max(1, shown))}`;
      if (k < 1 || !target) requestAnimationFrame(anim); else showResult();
    };
    requestAnimationFrame(anim);
    const r = await call({ type: 'cup' });
    if (!r) { box.classList.add('hidden'); return; }
    const res = r.result;
    target = res.place;
    function showResult() {
      const top = res.place === 1 ? '👑 VICTOIRE !' : res.place <= 10 ? '🔥 Top 10 !' : res.place <= 100 ? '💪 Top 100' : res.place <= 1000 ? 'Pas mal' : 'Ça arrive…';
      box.innerHTML = `<div class="hq-cup-card${res.place <= 10 ? ' win' : ''}"><small>${esc(res.cupName)}</small>
        <div class="hq-cup-place">#${N(res.place)}</div><div class="hq-cup-sub">${top}</div>
        <div class="hq-cup-gains"><div><b>+${N(res.pr)}</b><small>PR</small></div><div><b>${res.prize ? E.usd(res.prize) : '$0'}</b><small>earnings</small></div><div><b>+${F(res.coins)}</b><small>🪙</small></div></div>
        <div class="hq-cup-total">Ton PR : <b>${E.prFmt(res.prTotal)}</b>${V.hype.bonus ? ` · ⚡ bonus Hype +${Math.round(V.hype.bonus * 100)} %` : ''}</div>
        <div class="hq-row2"><button class="hq-btn" id="hq-cup-ok">OK</button>${r.tickets.n > 0 ? `<button class="hq-cta small" id="hq-cup-again">Rejouer (🎟️ ${r.tickets.n})</button>` : ''}</div></div>`;
      if (res.place <= 10) boom();
    }
  }

  // ── Panneaux ─────────────────────────────────────────────────────────────────────
  function openSheet(name) { sheet = { name }; $('hq-sheet').classList.remove('hidden'); if (name === 'top') renderTop(); else renderSheet(); }
  function closeSheet() { sheet = null; $('hq-sheet').classList.add('hidden'); }
  function renderSheet() {
    if (!sheet || !V) return;
    const s = live(), body = $('hq-sheet-body'), title = $('hq-sheet-title');
    const R = {
      setup: () => { title.textContent = '🛠️ Le setup de ton joueur'; body.innerHTML = setupHTML(s); },
      hype: () => { title.textContent = '⚡ Bonus Hype'; body.innerHTML = hypeHTML(); },
      missions: () => { title.textContent = '🎯 Missions'; body.innerHTML = missionsHTML(s); },
      pass: () => { title.textContent = `🎫 ${V.pass.name}`; body.innerHTML = passHTML(); },
      shop: () => { title.textContent = '🛍️ Boutique'; body.innerHTML = shopHTML(s); },
      rewards: () => { title.textContent = '🏷️ Vraies récompenses'; body.innerHTML = rewardsHTML(s); },
    }[sheet.name];
    if (R) R();
    tick();
  }
  function setupHTML(s) {
    return `<p class="hq-note">Chaque objet monte le niveau de ton joueur (et donc ses places en cup). Le niveau dépend aussi de l'entraînement et de l'expérience en cups.</p>
      <div class="hq-list">${E.SETUP.map(it => {
        const l = s.setup[it.id] || 0, c = E.setupCost(it, l);
        return `<div class="hq-li"><span class="hq-li-ico">${it.emoji}</span><span class="hq-li-main"><b>${l ? esc(E.setupTierName(it, l)) : `Pas de ${it.name.toLowerCase()}`}</b><small>${it.name} · niveau ${l}/${E.SETUP_MAX}${l < E.SETUP_MAX ? ` → ${esc(E.setupTierName(it, l + 1))}` : ''}</small></span>
          ${l < E.SETUP_MAX ? `<button class="hq-mini" data-setup="${it.id}">${F(c)} 🪙</button>` : '<span class="hq-eq">MAX</span>'}</div>`;
      }).join('')}</div>`;
  }
  function hypeHTML() {
    const h = V.hype;
    const src = h.sources.map(x => `<li><span>${esc(x.label)}</span><b>+${N(x.n)} ⚡</b></li>`).join('') || '<li><span>Rien cette semaine pour l\'instant</span></li>';
    return `<div class="hq-hypebig">+${Math.round(h.bonus * 100)} %<small>sur ton PR et tes pièces</small></div>
      <div class="hq-bar big"><i style="width:${Math.min(100, h.week / h.full * 100)}%"></i></div>
      <p class="hq-note">${N(h.week)} / ${N(h.full)} Hype sur les 7 derniers jours (bonus max +${Math.round(h.max * 100)} %). La Hype, ce sont les points gagnés sur K13 : défis Discord et Twitch, série du jour, invitations, grind, pronos. Ce n'est pas obligatoire, c'est un bonus.</p>
      <ul class="hq-src">${src}</ul>
      <button class="hq-btn wide" data-page="challenges">⚡ Faire des défis</button>`;
  }
  function missionsHTML(s) {
    const all = typeof STATE !== 'undefined' ? STATE.challenges || [] : [];
    const real = all.filter(c => !c.completed).sort((a, b) => b.points - a.points).slice(0, 4);
    const ico = c => (typeof PLATFORMS !== 'undefined' && PLATFORMS[c.platform]?.icon) || '🎯';
    return `<h4>Dans le jeu</h4>${s.missions.map(m => `<div class="hq-mission"><div><b>${esc(E.missionLabel(m))}</b><div class="hq-bar"><i data-mfill="${m.id}"></i></div><small data-mtxt="${m.id}"></small></div>
        <button class="hq-mini" data-claim="${m.id}" disabled>${m.warp} min 🪙${m.gems ? ` + ${m.gems} 💎` : ''}</button></div>`).join('')}
      <h4>Sur K13 (bonus ⚡ Hype + points)</h4>
      ${real.length ? real.map(c => `<div class="hq-mission real"><div><b>${esc(ico(c))} ${esc(c.name || 'Défi')}</b><small>${esc(c.description || '')}</small></div><span class="hq-mini static">+${N(c.points || 0)}</span></div>`).join('') : '<p class="hq-note">Tous tes défis du moment sont faits 💪</p>'}
      <button class="hq-btn wide" data-page="challenges">Voir tous les défis →</button>`;
  }
  function passHTML() {
    const P = V.pass;
    if (!P.live) return '<p class="hq-note">Pas de saison en cours, la prochaine arrive bientôt.</p>';
    const days = Math.max(0, Math.ceil((new Date(`${P.to}T23:59:59`) - new Date()) / 86400e3));
    const rw = r => (!r ? '—' : r.gems ? `💎 ${r.gems}` : r.cos ? `${KIND_ICO[E.COS_BY_ID[r.cos]?.kind] || '✨'} ${esc(E.COS_BY_ID[r.cos]?.name || '')}` : r.warp ? `⏩ ${r.warp} min` : r.boost ? `🚀 ×2 ${r.boost} h` : '—');
    const cell = (r, t, track) => {
      if (!r) return '<div class="hq-tier empty"></div>';
      const claimed = (track === 'prem' ? P.claimedPrem : P.claimedFree).includes(t), ok = t <= P.tier && (track === 'free' || P.premium);
      return `<div class="hq-tier ${track} ${claimed ? 'claimed' : ok ? 'ready' : 'locked'}">${rw(r)}${ok && !claimed ? `<button data-pass="${t}" data-track="${track}">Prendre</button>` : claimed ? '<i>✓</i>' : ''}</div>`;
    };
    return `<div class="hq-pass-top"><div><b>Palier ${P.tier} / ${P.tiers}</b><small>Fin dans ${days} jour(s) · cup = 60 XP, mission = 150 XP, Hype = bonus</small></div>
        ${P.premium ? '<span class="hq-prem-on">⭐ Premium</span>' : `<button class="hq-btn gold" id="hq-passbuy">⭐ Premium · ${N(P.gems)} 💎</button>`}</div>
      <div class="hq-bar big"><i style="width:${P.tier >= P.tiers ? 100 : Math.floor((P.xp - P.tier * P.xpPer) / P.xpPer * 100)}%"></i></div>
      <div class="hq-pass-grid"><div></div><div class="hq-pass-h">Gratuit</div><div class="hq-pass-h prem">⭐ Premium</div>
        ${P.rewards.map(r => `<div class="hq-pass-t${r.tier === P.tier + 1 ? ' next' : ''}">${r.tier}</div>${cell(r.free, r.tier, 'free')}${cell(r.prem, r.tier, 'prem')}`).join('')}</div>
      <p class="hq-legal">Le pass premium est cosmétique et confort : il ne donne ni PR ni récompense réelle.</p>`;
  }
  function skinCard(c) {
    const sw = c.colors.length ? c.colors.map(x => `<i style="background:${x}"></i>`).join('') : '<i style="background:transparent;border:1px dashed #64748b"></i>';
    let act = '';
    if (c.equipped) act = '<span class="hq-eq">Équipé</span>';
    else if (c.owned) act = `<button class="hq-mini" data-equip="${c.id}">Équiper</button>`;
    else if (c.src === 'shop') act = `<button class="hq-mini" data-skin="${c.id}" data-gems="${c.gems}">${N(c.gems)} 💎</button>`;
    else act = `<span class="hq-src-tag">${{ pass: '🎫 Pass', pr: '🏆 PR', jersey: c.secret ? '👕 Bientôt' : '👕 Maillot', starter: '🎁 Pack de départ' }[c.src] || ''}</span>`;
    return `<div class="hq-skin${c.equipped ? ' on' : ''}" style="--rar:${RAR[c.rarity] || '#94a3b8'}"><div class="hq-sw">${sw}</div><b>${esc(c.name)}</b><small>${esc(c.rarity)}</small>${act}</div>`;
  }
  function shopHTML(s) {
    const tabs = `<div class="hq-tabs">${[['skins', '✨ Skins'], ['boosts', '🚀 Boosts'], ['gems', '💎 Gemmes']].map(([k, l]) => `<button data-shoptab="${k}" class="${shopTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    if (shopTab === 'skins') {
      return tabs + `<h4>⭐ À la une aujourd'hui</h4><div class="hq-skins">${V.cosmetics.filter(c => c.featured).map(skinCard).join('')}</div>`
        + [['outfit', 'Tenues'], ['theme', 'Thèmes des locaux'], ['neon', 'Néons'], ['mascot', 'Mascottes']].map(([k, l]) => `<h4>${KIND_ICO[k]} ${l}</h4><div class="hq-skins">${V.cosmetics.filter(c => c.kind === k).map(skinCard).join('')}</div>`).join('');
    }
    if (shopTab === 'boosts') {
      return tabs + Object.entries(V.gemShop).map(([id, it]) => `<div class="hq-li"><span class="hq-li-ico">${it.kind === 'x2' ? '🚀' : '⏩'}</span><span class="hq-li-main"><b>${esc(it.label)}</b><small>${it.kind === 'x2' ? 'Toutes tes pièces doublées' : `${it.hours} h de pièces tout de suite`}</small></span><button class="hq-mini" data-gemshop="${id}" data-gems="${it.gems}">${it.gems} 💎</button></div>`).join('')
        + '<p class="hq-note">Les boosts accélèrent tes pièces, jamais ton PR ni tes tickets.</p>'
        + `<div class="hq-li perk"><span class="hq-li-ico">👕</span><span class="hq-li-main"><b>Bonus maillot K13 : ×2 pièces à vie</b><small>Et 12 h hors ligne au lieu de 6.</small></span>${V.bonuses.jersey ? '<span class="hq-eq">Actif</span>' : jersey?.live ? `<a class="hq-mini" href="${esc(jersey.url)}" target="_blank" rel="noopener">Voir</a>` : ''}</div>`;
    }
    const ex = V.exchange;
    return tabs + `<div class="hq-gembal">💎 ${N(s.gems)} gemmes</div>
      ${V.starter ? `<button class="hq-starter wide" data-pack="starter">🎁 <b>Pack de départ</b><small>${V.starter.gems} 💎 + tenue Rookie exclusive · ${(V.starter.price / 100).toFixed(2).replace('.', ',')} € · une seule fois</small></button>` : ''}
      ${V.packs.length ? `<div class="hq-packs">${V.packs.map(p => `<button class="hq-pack" data-pack="${p.id}"><span>💎 ${N(p.gems)}</span>${p.tag ? `<em>${esc(p.tag)}</em>` : ''}<b>${(p.price / 100).toFixed(2).replace('.', ',')} €</b></button>`).join('')}</div>` : ''}
      <div class="hq-li"><span class="hq-li-ico">🔁</span><span class="hq-li-main"><b>${N(ex.points)} points → ${ex.gems} 💎</b><small>${ex.today}/${ex.dailyGems} 💎 aujourd'hui · tu as ${N(V.balance)} pts</small></span><button class="hq-mini" data-exchange="1" ${V.balance >= ex.points && ex.today + ex.gems <= ex.dailyGems ? '' : 'disabled'}>Échanger</button></div>
      <p class="hq-note">Gratuit aussi : coffre du jour, missions, pass, paliers de PR.</p>
      <p class="hq-legal">Paiement sécurisé par Stripe. Les gemmes servent uniquement dans le jeu (skins, pass, boosts de pièces) : ni remboursables, ni échangeables contre de l'argent ou des points, et elles ne donnent pas de PR. Mineur ? Demande l'accord d'un parent.</p>`;
  }
  function rewardsHTML(s) {
    const best = s.stats.peakPR || 0;
    const codes = V.codes.map(c => `<div class="hq-code${c.used ? ' used' : ''}"><b>${esc(c.code)}</b> -${c.discount} %${c.used ? ' · utilisé' : ` · jusqu'au ${new Date(c.expires_at.replace(' ', 'T') + 'Z').toLocaleDateString('fr-FR')} <button class="hq-mini" data-copy="${esc(c.code)}">Copier</button>`}</div>`).join('');
    const text = r => (r.type === 'promo' ? `🏷️ Code <b>-${r.value} %</b> boutique K13` : r.type === 'gems' ? `💎 ${r.value} gemmes` : r.type === 'cos' ? `✨ Skin ${esc(r.cosName)}` : `${N(r.value)} pts`);
    return `<p class="hq-note">Débloquées avec le meilleur PR de ton joueur, une fois chacune. Ton meilleur PR : <b>${E.prFmt(best)}</b>.</p>
      <div class="hq-ladder">${V.rewards.map(r => `<div class="hq-rung${r.done ? ' done' : ''}"><span class="hq-rung-lvl">${E.prFmt(r.pr)}</span><span>${text(r)}<div class="hq-bar"><i style="width:${Math.min(100, best / r.pr * 100)}%"></i></div></span><span>${r.done ? '✅' : '🔒'}</span></div>`).join('')}</div>
      ${codes ? `<h4>Mes codes</h4>${codes}<p class="hq-note">À saisir au paiement sur la boutique K13 (« Ajouter un code promo »).</p>` : ''}`;
  }
  async function renderTop() {
    $('hq-sheet-title').textContent = '🏆 Classement PR';
    const r = await api('GET', '/api/user/tycoon/leaderboard');
    if (!r.ok || sheet?.name !== 'top') return;
    $('hq-sheet-body').innerHTML = `<div class="hq-tracker-h"><span>#</span><span>Joueur</span><span>PR</span><span>Earnings</span></div><div class="hq-list">${r.top.map(x => `<div class="hq-li tracker${x.me ? ' me' : ''}"><span class="hq-pos">${['🥇', '🥈', '🥉'][x.pos - 1] || x.pos}</span>
      <span class="hq-li-main">${x.avatar ? `<img class="hq-av" src="${esc(x.avatar)}" alt=""/>` : ''}<span><b>${esc(x.name)}</b><small>Niveau ${x.rating} · ${x.wins} top 1</small></span></span><b>${E.prFmt(x.pr)}</b><b class="usd">${E.usd(x.earnings)}</b></div>`).join('')}</div>
      ${r.rank && r.rank > r.top.length ? `<p class="hq-note">Ta place : ${r.rank}e</p>` : ''}`;
  }

  // ── Événements ───────────────────────────────────────────────────────────────────
  let holdT = null, holdI = null;
  function stopHold() { clearTimeout(holdT); clearInterval(holdI); holdT = holdI = null; }
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest('#page-tycoon [data-level]');
    if (!b || b.disabled || !V) return;
    e.preventDefault();
    const fire = () => { const i = Number(b.dataset.level), s = V.state; const k = s.rooms[i].lvl ? (qty === 'max' || qty === 'next' ? qty : Number(qty)) : 1; if (!quick({ type: 'level', i, k })) stopHold(); };
    fire();
    holdT = setTimeout(() => { holdI = setInterval(() => { if (b.disabled) return stopHold(); fire(); }, 110); }, 380); // appui long = achat en rafale
  });
  ['pointerup', 'pointercancel', 'pointerleave', 'blur'].forEach(ev => document.addEventListener(ev, stopHold, true));
  document.addEventListener('click', e => {
    const page = $('page-tycoon');
    if (!page || !page.contains(e.target) || !V) return;
    const t = e.target.closest('button, a');
    if (!t || t.dataset.level !== undefined) return;
    if (t.dataset.page) { closeSheet(); return; }
    if (t.dataset.sheet) { if (t.dataset.shoptab) shopTab = t.dataset.shoptab; return sheet?.name === t.dataset.sheet && !t.dataset.shoptab ? closeSheet() : openSheet(t.dataset.sheet); }
    if (t.id === 'hq-sheet-close') return closeSheet();
    if (t.dataset.shoptab) { shopTab = t.dataset.shoptab; return renderSheet(); }
    if (t.id === 'hq-qtycycle') { const order = ['1', '10', 'next', 'max']; qty = order[(order.indexOf(qty) + 1) % order.length]; $('hq-qtyval').textContent = { 1: '×1', 10: '×10', next: 'Palier', max: 'Max' }[qty]; document.querySelectorAll('#hq-qty button').forEach(b => b.classList.toggle('on', b.dataset.q === qty)); return tick(); }
    if (t.dataset.q) { qty = t.dataset.q; document.querySelectorAll('#hq-qty button').forEach(b => b.classList.toggle('on', b === t)); return tick(); }
    if (t.dataset.run) { const i = Number(t.dataset.run); if (!V.state.rooms[i].mgr) quick({ type: 'run', i }); return; }
    if (t.dataset.mgr && t.dataset.mode) return quick({ type: t.dataset.mode, i: Number(t.dataset.mgr) });
    if (t.dataset.train) return quick({ type: 'train' });
    if (t.dataset.setup) { const it = E.SETUP.find(x => x.id === t.dataset.setup); if (quick({ type: 'setup', id: it.id })) { toast(`${it.emoji} ${E.setupTierName(it, V.state.setup[it.id])} !`, 'success'); renderSheet(); } return; }
    if (t.id === 'hq-play') return playCup();
    if (t.id === 'hq-cup-ok') return $('hq-cup').classList.add('hidden');
    if (t.id === 'hq-cup-again') return playCup();
    if (t.dataset.claim) return call({ type: 'mission', id: Number(t.dataset.claim) }).then(r => r && toast(`🎯 +${F(r.result.gained)} 🪙${r.result.gems ? ` · +${r.result.gems} 💎` : ''}`, 'success'));
    if (t.id === 'hq-chest') return call({ type: 'chest' }).then(r => { if (r) { toast(`🎁 +${F(r.result.gained)} 🪙 · +${r.result.gems} 💎${r.result.daily ? ` · +${N(r.result.daily.points)} pts (série ${r.result.daily.streak} 🔥)` : ''}`, 'success'); boom(); } });
    if (t.dataset.gemshop) return call({ type: 'gemshop', item: t.dataset.gemshop }).then(r => r && toast(r.result.boostUntil ? '🚀 Boost ×2 activé !' : `⏩ +${F(r.result.gained)} 🪙`, 'success'));
    if (t.dataset.skin) return call({ type: 'skin', id: t.dataset.skin }).then(r => r && toast('✨ Skin débloqué !', 'success'));
    if (t.dataset.equip) return call({ type: 'equip', id: t.dataset.equip });
    if (t.dataset.pass) return call({ type: 'pass', tier: Number(t.dataset.pass), track: t.dataset.track });
    if (t.id === 'hq-passbuy') { if (confirm(`Prendre le pass premium pour ${N(V.pass.gems)} 💎 ?`)) call({ type: 'passbuy' }).then(r => r && boom()); return; }
    if (t.dataset.exchange) { if (confirm(`Échanger ${N(V.exchange.points)} points contre ${V.exchange.gems} 💎 ?`)) call({ type: 'exchange' }); return; }
    if (t.dataset.pack) return call({ type: 'buygems', pack: t.dataset.pack });
    if (t.dataset.copy) { navigator.clipboard?.writeText(t.dataset.copy).then(() => toast('Code copié ✅', 'success')); }
  });

  async function mountScene() {
    if (sceneTried) return;
    sceneTried = true;
    try {
      const mod = await import('/js/tycoon-3d.js');
      scene = mod.createScene($('hq-scene'));
      scene.setLayout({ rowPx: ROW(), headPx: HEAD(), mainPx: MAIN() });
      $('hq-scroll').addEventListener('scroll', () => scene.setScroll($('hq-scroll').scrollTop), { passive: true });
    } catch (e) { console.warn('[Tycoon] 3D indisponible :', e); $('hq').classList.add('no3d'); }
  }
  window.addEventListener('resize', () => { if (V) { rowsKey = ''; renderRows(); } });

  window.Tycoon = {
    async open() {
      api('GET', '/api/user/jersey').then(j => { if (j.ok) jersey = j; });
      await mountScene();
      await load();
      clearInterval(loop); clearInterval(sync);
      loop = setInterval(() => { tick(); renderRows(); }, 150);
      sync = setInterval(() => { if (!sending && !queue.length) api('GET', '/api/user/tycoon').then(r => { if (r.ok && !sending && !queue.length) { apply(r); if (sheet && sheet.name !== 'top') renderSheet(); } }); }, 45000);
    },
    close() { clearInterval(loop); clearInterval(sync); loop = sync = null; closeSheet(); },
  };
}());
