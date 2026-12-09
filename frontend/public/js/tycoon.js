/* K13 Tycoon : page du jeu. Le serveur fait foi ; ici on anime l'état entre deux échanges. */
(function () {
  'use strict';
  const E = window.TycoonEngine;
  const $ = id => document.getElementById(id);
  const F = n => E.fmt(n);
  let V = null, offset = 0, loop = null, sync = null, busy = false, tab = 'biz', qty = '1', jersey = null, lastShape = '';

  const now = () => Date.now() + offset;
  const live = () => { const s = E.clone(V.state); E.settle(s, now(), V.mods); return s; };
  const targets = s => [...s.rooms.map((_, i) => String(i)), 'regie', 'boutique'];
  const nameOf = tg => (E.isPost(tg) ? E.POSTS[tg].name : E.ROOMS[Number(tg)].name);
  const emojiOf = tg => (E.isPost(tg) ? E.POSTS[tg].emoji : E.ROOMS[Number(tg)].emoji);
  const rateOf = (s, tg, t) => (E.isPost(tg) ? E.postRate(s, tg, V.mods, t) : E.roomRate(s, Number(tg), V.mods, t));
  const mins = ms => { const m = Math.ceil(ms / 60e3); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };
  const qtyOf = (s, tg) => {
    const l = E.lvlOf(s, tg);
    if (qty === 'max') return Math.max(1, E.maxLevels(s, tg));
    if (qty === 'next') return Math.max(1, (E.nextBoost(l) || l + 1) - l);
    return Math.min(Number(qty), E.MAX_LEVEL - l);
  };

  // ── Échanges avec le serveur ─────────────────────────────────────────────────
  async function load() {
    const r = await api('GET', '/api/user/tycoon');
    if (!r.ok) { toast(r.message || 'Tycoon indisponible.', 'error'); return; }
    apply(r);
    if (r.offline) {
      const o = $('ty-offline');
      o.innerHTML = `💤 Pendant ton absence, ta structure a gagné <b>${F(r.offline.gained)} 🪙</b> (${r.offline.minutes} min)${r.offline.capped ? ` · <span>plafond de ${r.mods.offlineHours} h atteint${r.bonuses.jersey ? '' : ' (12 h avec le maillot K13)'}</span>` : ''}`;
      o.classList.remove('hidden');
      setTimeout(() => o.classList.add('hidden'), 12000);
    }
    renderAll();
  }
  function apply(r) {
    V = r; offset = r.now - Date.now();
    for (const u of r.unlocked || []) celebrate(u);
  }
  function celebrate(u) {
    if (u.type === 'promo') {
      toast(`🎉 Palier ${u.at} atteint : code -${u.value} % sur la boutique K13 → ${u.code}`, 'success');
      if (typeof confetti === 'function') confetti();
    } else toast(`🎉 ${u.at ? `Palier ${u.at} : ` : ''}${u.text}`, 'success');
  }
  async function act(a, optimistic) {
    if (busy && a.type !== 'run') return;
    busy = true;
    if (optimistic) { optimistic(V.state); tick(); }
    const r = await api('POST', '/api/user/tycoon', a);
    busy = false;
    if (!r.ok) { toast(r.message || 'Action impossible.', 'error'); return load(); }
    if (r.url) { location.href = r.url; return; } // paiement Stripe
    apply(r);
    const res = r.result || {};
    if (a.type === 'mission') toast(`🎯 Mission : +${F(res.gained)} 🪙 et +${res.gems} 💎`, 'success');
    if (a.type === 'chest') toast(`🎁 Coffre : +${F(res.gained)} 🪙 et +${res.gems} 💎`, 'success');
    if (a.type === 'prestige') toast(`🏅 Nouvelle saison : +${fmtNum(res.trophies)} trophées !`, 'success');
    if (a.type === 'gemshop') toast(res.boostUntil ? '🚀 Boost ×2 activé !' : `⏩ +${F(res.gained)} 🪙`, 'success');
    if (a.type === 'exchange') toast(`💎 +${res.gems} gemmes`, 'success');
    if (a.type === 'open') toast(`🎉 ${E.ROOMS[res.opened].emoji} ${E.ROOMS[res.opened].name} ouverte !`, 'success');
    if (typeof updateBalance === 'function') updateBalance(r.balance);
    renderAll();
  }

  // ── Rendu ────────────────────────────────────────────────────────────────────
  function renderAll() {
    if (!V) return;
    const s = live();
    $('ty-chest').classList.toggle('hidden', !V.chestReady);
    renderStructure(s); renderMissions(s); renderRewards(s); renderGems(s); renderSeason(s);
    tick();
  }
  function postCard(s, tg, cls = '') {
    const p = E.postOf(s, tg);
    const sponsor = !E.isPost(tg) && E.ROOMS[Number(tg)].id === 'spons' && V.sponsor
      ? `<a class="ty-sponsor" href="${esc(V.sponsor.url || '#')}" target="_blank" rel="noopener sponsored">${V.sponsor.logo ? `<img src="${esc(V.sponsor.logo)}" alt=""/>` : ''}avec ${esc(V.sponsor.name)}</a>` : '';
    return `<div class="ty-post ${cls}" data-tg="${tg}">
      <button class="ty-ico${p.mgr ? '' : ' tap'}" data-run="${tg}" title="${p.mgr ? 'Géré par ton manager' : 'Clique pour lancer (10 s)'}">${emojiOf(tg)}</button>
      <div class="ty-main">
        <div class="ty-name">${nameOf(tg)} <span class="ty-lvl" id="ty-lvl-${tg}"></span>${sponsor}</div>
        <div class="ty-bar"><div class="ty-fill" id="ty-fill-${tg}"></div><span class="ty-pay" id="ty-rate-${tg}"></span></div>
        <div class="ty-sub" id="ty-sub-${tg}"></div>
      </div>
      <div class="ty-actions">
        <button class="ty-buy" data-level="${tg}" id="ty-buy-${tg}"></button>
        <button class="ty-mgr" data-mgr="${tg}" id="ty-mgr-${tg}"></button>
      </div>
    </div>`;
  }
  function renderStructure(s) {
    lastShape = `${s.rooms.length}`;
    $('ty-surface').innerHTML = postCard(s, 'boutique', 'surface') + postCard(s, 'regie', 'surface');
    const next = E.ROOMS[s.rooms.length];
    $('ty-rooms').innerHTML = s.rooms.map((_, i) => postCard(s, String(i))).join('')
      + (next ? `<div class="ty-post locked"><div class="ty-ico">🔒</div><div class="ty-main"><div class="ty-name">${next.emoji} ${next.name}</div><div class="ty-sub">Produit ${F(next.base)} 🪙/s au niveau 1</div></div>
        <div class="ty-actions"><button class="ty-buy" data-open="1" id="ty-open"><span>Ouvrir</span><b>${F(next.unlock)} 🪙</b></button></div></div>` : '');
  }
  function renderMissions(s) {
    $('ty-missions').innerHTML = s.missions.map(m => `<div class="ty-card" data-mission="${m.id}">
      <div class="ty-main"><div class="ty-name">${esc(E.missionLabel(m))}</div>
        <div class="ty-bar thin"><div class="ty-fill" data-mfill="${m.id}"></div></div>
        <div class="ty-sub"><span data-mtxt="${m.id}"></span> · récompense : ${m.warp} min de revenus + ${m.gems} 💎</div></div>
      <button class="btn-primary sm" data-claim="${m.id}" disabled>En cours</button></div>`).join('')
      + '<p class="ty-hint">Il y a toujours 3 missions : dès qu\'une est finie, une nouvelle arrive.</p>';
  }
  function renderRewards(s) {
    const list = V.rewards.map(r => {
      const pct = r.done ? 100 : Math.max(0, Math.min(99, Math.floor(Math.log10(Math.max(1, s.earnedTotal)) / Math.log10(r.amount) * 100)));
      const what = r.type === 'promo' ? `🏷️ Code <b>-${r.value} %</b> sur la boutique K13` : r.type === 'gems' ? `💎 <b>${r.value}</b> gemmes` : `💎 <b>${fmtNum(r.value)}</b> points K13 Loyalty`;
      return `<div class="ty-card${r.done ? ' done' : ''}"><div class="ty-ico sm">${r.done ? '✅' : r.type === 'promo' ? '🏷️' : '🎁'}</div>
        <div class="ty-main"><div class="ty-name">${esc(r.at)} pièces gagnées · ${what}</div>
        <div class="ty-bar thin"><div class="ty-fill" style="width:${pct}%"></div></div></div></div>`;
    }).join('');
    const codes = V.codes.map(c => `<div class="ty-code${c.used ? ' used' : ''}"><b>${esc(c.code)}</b> · -${c.discount} %${c.used ? ' · utilisé' : ` · valable jusqu'au ${new Date(c.expires_at.replace(' ', 'T') + 'Z').toLocaleDateString('fr-FR')}`}${c.used ? '' : ` <button class="btn-sm" data-copy="${esc(c.code)}">Copier</button>`}</div>`).join('');
    $('ty-rewards').innerHTML = `<p class="ty-hint">Les pièces gagnées au total (toutes saisons confondues) débloquent de vraies récompenses, une fois chacune. Tu en es à <b>${F(s.earnedTotal)} 🪙</b>.</p>
      <div class="ty-list">${list}</div>${codes ? `<h3 class="ty-h3">Mes codes</h3><div class="ty-codes">${codes}</div><p class="ty-hint">À saisir au paiement sur la boutique K13 (« Ajouter un code promo »).</p>` : ''}`;
  }
  function renderGems(s) {
    const shop = Object.entries(V.gemShop).map(([id, it]) => `<div class="ty-card"><div class="ty-ico sm">${it.kind === 'x2' ? '🚀' : '⏩'}</div>
      <div class="ty-main"><div class="ty-name">${esc(it.label)}</div><div class="ty-sub">${it.kind === 'x2' ? 'Tous tes gains doublés' : `Encaisse ${it.hours} h de revenus tout de suite`}</div></div>
      <button class="btn-primary sm" data-gemshop="${id}" data-gems="${it.gems}">${it.gems} 💎</button></div>`).join('');
    const ex = V.exchange;
    const packs = V.packs.map(p => `<button class="ty-pack" data-pack="${p.id}"><span class="ty-pack-gems">💎 ${fmtNum(p.gems)}</span>${p.tag ? `<span class="ty-pack-tag">${esc(p.tag)}</span>` : ''}<span class="ty-pack-price">${(p.price / 100).toFixed(2).replace('.', ',')} €</span></button>`).join('');
    $('ty-gems').innerHTML = `<div class="ty-gembal">💎 <b>${fmtNum(s.gems)}</b> gemmes</div>
      <div class="ty-list">${shop}</div>
      <h3 class="ty-h3">Gagner des gemmes</h3>
      <div class="ty-card"><div class="ty-ico sm">🔁</div><div class="ty-main"><div class="ty-name">${fmtNum(ex.points)} points K13 Loyalty → ${ex.gems} 💎</div><div class="ty-sub">Jusqu'à ${ex.dailyGems} 💎 par jour (${ex.today} aujourd'hui) · tu as ${fmtNum(V.balance)} points</div></div>
        <button class="btn-primary sm" data-exchange="1" ${V.balance >= ex.points && ex.today + ex.gems <= ex.dailyGems ? '' : 'disabled'}>Échanger</button></div>
      <p class="ty-hint">Et aussi : missions, coffre du jour (${V.chestGems} 💎), paliers de récompenses.</p>
      ${packs ? `<h3 class="ty-h3">Acheter des gemmes</h3><div class="ty-packs">${packs}</div>
        <p class="ty-legal">Paiement sécurisé par Stripe. Les gemmes servent uniquement dans le K13 Tycoon : elles ne sont ni remboursables, ni échangeables contre de l'argent ou des points. Mineur ? Demande l'accord d'un parent.</p>` : ''}
      <div class="ty-card perk"><div class="ty-ico sm">👕</div><div class="ty-main"><div class="ty-name">Bonus maillot K13 : ×2 à vie</div><div class="ty-sub">Les membres qui ont le maillot gagnent 2× plus et leur structure tourne 12 h hors ligne au lieu de 6.</div></div>${V.bonuses.jersey ? '<span class="ty-ok">✅ Actif</span>' : jersey?.live ? `<a class="btn-primary sm" href="${esc(jersey.url)}" target="_blank" rel="noopener">Le commander</a>` : ''}</div>
      <div class="ty-card perk"><div class="ty-ico sm">🎮</div><div class="ty-main"><div class="ty-name">Bonus grinder K13 : ×1,25</div><div class="ty-sub">Pour les grinders Fortnite et Brawl Stars de K13.</div></div>${V.bonuses.grinder ? '<span class="ty-ok">✅ Actif</span>' : ''}</div>`;
  }
  function renderSeason(s) {
    const gain = E.trophiesGain(s);
    $('ty-season').innerHTML = `<div class="ty-season">
      <div class="ty-trophy">🏅</div>
      <div class="ty-name">${fmtNum(s.trophies)} trophée(s) · saison ${s.prestiges + 1}</div>
      <p>Chaque trophée donne <b>+2 %</b> sur tous tes gains, pour toujours (bonus actuel : <b>+${fmtNum(s.trophies * 2)} %</b>).</p>
      <p>Une nouvelle saison remet ta structure à zéro (pièces, salles, managers) mais te donne les trophées gagnés : tu repars beaucoup plus vite. Tes gemmes et tes récompenses restent.</p>
      <div class="ty-gain">${gain > 0 ? `Trophées à gagner maintenant : <b>+${fmtNum(gain)}</b> (bonus ${fmtNum((s.trophies + gain) * 2)} %)` : 'Pas encore de trophée à gagner : les trophées arrivent à partir d\'1 B de pièces gagnées au total.'}</div>
      <button class="btn-primary" id="ty-prestige" ${gain > 0 ? '' : 'disabled'}>🏅 Lancer une nouvelle saison</button>
    </div>`;
  }
  async function renderTop() {
    const r = await api('GET', '/api/user/tycoon/leaderboard');
    if (!r.ok) return;
    $('ty-top').innerHTML = `<div class="ty-list">${r.top.map(x => `<div class="ty-card${x.me ? ' me' : ''}"><div class="ty-pos">${['🥇', '🥈', '🥉'][x.pos - 1] || x.pos}</div>
      ${x.avatar ? `<img class="ty-av" src="${esc(x.avatar)}" alt=""/>` : '<div class="ty-av"></div>'}
      <div class="ty-main"><div class="ty-name">${esc(x.name)}</div><div class="ty-sub">🏅 ${fmtNum(x.trophies)} · ${x.seasons} saison(s)</div></div><div class="ty-name">${F(x.earned)} 🪙</div></div>`).join('')}</div>
      ${r.rank && r.rank > r.top.length ? `<p class="ty-hint">Ta place : ${r.rank}e</p>` : ''}`;
  }

  function chips(s, t) {
    const b = V.bonuses, out = [];
    out.push(`<button class="ty-chip gem" data-ty="gems">💎 ${fmtNum(s.gems)}</button>`);
    out.push(`<span class="ty-chip" title="+2 % de gains par trophée">🏅 ${fmtNum(s.trophies)}</span>`);
    if (s.boostUntil > t) out.push(`<span class="ty-chip hot">🚀 ×2 · ${mins(s.boostUntil - t)}</span>`);
    if (b.jersey) out.push('<span class="ty-chip gold" title="Gains ×2 et 12 h hors ligne">👕 Maillot ×2</span>');
    else if (jersey?.live) out.push(`<a class="ty-chip gold" href="${esc(jersey.url)}" target="_blank" rel="noopener" title="Avec le maillot : gains ×2 à vie et 12 h hors ligne">👕 Maillot = ×2 à vie</a>`);
    if (b.grinder) out.push('<span class="ty-chip" title="Bonus grinder K13">🎮 Grinder ×1,25</span>');
    return out.join('');
  }

  // À chaque image : chiffres, barres, boutons
  function tick() {
    if (!V) return;
    const s = live(), t = now();
    if (`${s.rooms.length}` !== lastShape) renderStructure(s);
    $('ty-coins').textContent = F(s.coins);
    const ips = E.incomePerSec(s, V.mods, t), ipsMgr = E.incomePerSec(s, V.mods, t, true);
    $('ty-ips').textContent = `${F(ips)} 🪙/s${ipsMgr < ips ? ` · ${F(ipsMgr)}/s quand tu n'es pas là` : ''}${s.boostUntil > t ? ' · 🚀 ×2' : ''}`;
    $('ty-chips').innerHTML = chips(s, t);
    let anyManual = false;
    for (const tg of targets(s)) {
      const p = E.postOf(s, tg), fill = $(`ty-fill-${tg}`);
      if (!fill) continue;
      const on = E.working(p, t);
      if (!p.mgr) anyManual = true;
      fill.style.width = p.mgr ? '100%' : `${Math.max(0, Math.min(100, (p.shift - t) / E.SHIFT_MS * 100))}%`;
      fill.className = `ty-fill${on ? ' on' : ''}${p.ab > t ? ' boost' : ''}`;
      $(`ty-lvl-${tg}`).textContent = `niv. ${p.lvl}`;
      $(`ty-rate-${tg}`).textContent = `${F(rateOf(s, tg, t) * (p.ab > t ? E.ABILITY.x : 1))}/s`;
      const nb = E.nextBoost(p.lvl);
      $(`ty-sub-${tg}`).textContent = `${on ? (p.mgr ? '🧑‍💼 Manager au travail' : `⏱ ${Math.ceil((p.shift - t) / 1000)} s`) : '💤 En pause : clique sur l\'icône'}${p.ab > t ? ` · ⚡ ×3 encore ${mins(p.ab - t)}` : ''}${nb ? ` · niv. ${nb} : ×2` : ''}`;
      const k = qtyOf(s, tg), c = E.levelCost(s, tg, k), buy = $(`ty-buy-${tg}`);
      buy.innerHTML = `<span>+${k} niv.</span><b>${F(c)} 🪙</b>`;
      buy.disabled = c > s.coins || p.lvl >= E.MAX_LEVEL;
      const mg = $(`ty-mgr-${tg}`);
      if (!p.mgr) { mg.innerHTML = `🧑‍💼 Manager <b>${F(E.mgrCost(tg))}</b>`; mg.disabled = E.mgrCost(tg) > s.coins; mg.dataset.mode = 'hire'; }
      else if (p.ab > t) { mg.innerHTML = `⚡ ×3 · ${mins(p.ab - t)}`; mg.disabled = true; mg.dataset.mode = ''; }
      else if (p.abReady > t) { mg.innerHTML = `⚡ dans ${mins(p.abReady - t)}`; mg.disabled = true; mg.dataset.mode = ''; }
      else { mg.innerHTML = '⚡ Coup de boost ×3'; mg.disabled = false; mg.dataset.mode = 'ability'; }
    }
    const open = $('ty-open');
    if (open) open.disabled = E.ROOMS[s.rooms.length].unlock > s.coins;
    $('ty-runall').classList.toggle('hidden', !anyManual);
    // Flux et goulot
    const b = E.bottleneck(s, V.mods, t);
    const paused = ['boutique', 'regie'].find(tg => !E.working(s[tg], t));
    const hint = paused ? `${E.POSTS[paused].name.toLowerCase()} est en pause : clique dessus ou recrute son manager`
      : { rooms: 'les salles : monte leur niveau ou ouvre-en une nouvelle', regie: 'la régie : elle n\'arrive pas à tout collecter', boutique: 'la boutique : elle n\'arrive pas à tout vendre' }[b.who];
    $('ty-flow').innerHTML = `<span>🏭 ${F(b.P)}/s</span><span>→ 🎛️ ${F(b.E)}/s</span><span>→ 🛒 ${F(b.W)}/s</span>${s.stock + s.surface > 1 ? `<span class="muted">📦 ${F(s.stock + s.surface)} en attente</span>` : ''}<span class="ty-goulot">⚠️ Ce qui te freine : ${hint}</span>`;
    // Missions
    let canMission = false;
    s.missions.forEach(m => {
      const p = E.missionProgress(s, m), f = document.querySelector(`[data-mfill="${m.id}"]`), tx = document.querySelector(`[data-mtxt="${m.id}"]`), bt = document.querySelector(`[data-claim="${m.id}"]`);
      if (f) f.style.width = `${Math.min(100, Math.floor(p / m.goal * 100))}%`;
      if (tx) tx.textContent = m.kind === 'earn' ? `${F(p)} / ${F(m.goal)} 🪙` : `${fmtNum(Math.floor(p))} / ${fmtNum(m.goal)}`;
      const done = p >= m.goal;
      if (done) canMission = true;
      if (bt) { bt.disabled = !done; bt.textContent = done ? 'Récupérer' : 'En cours'; bt.closest('.ty-card').classList.toggle('done', done); }
    });
    $('ty-dot-missions').classList.toggle('hidden', !canMission);
    document.querySelectorAll('[data-gemshop]').forEach(bn => { bn.disabled = Number(bn.dataset.gems) > s.gems; });
  }

  // ── Événements ───────────────────────────────────────────────────────────────
  document.addEventListener('click', e => {
    const page = $('page-tycoon');
    if (!page || !page.contains(e.target) || !V) return;
    const t = e.target.closest('button, a');
    if (!t) return;
    if (t.dataset.ty) {
      tab = t.dataset.ty;
      document.querySelectorAll('.ty-tab').forEach(b => b.classList.toggle('active', b.dataset.ty === tab));
      document.querySelectorAll('.ty-panel').forEach(p => p.classList.toggle('hidden', p.id !== `ty-panel-${tab}`));
      if (tab === 'top') renderTop(); else renderAll();
      return;
    }
    if (t.dataset.q) { qty = t.dataset.q; document.querySelectorAll('#ty-qty button').forEach(b => b.classList.toggle('on', b === t)); tick(); return; }
    if (t.dataset.run) {
      const tg = t.dataset.run, p = E.postOf(live(), tg);
      if (p.mgr) return;
      t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop');
      return act({ type: 'run', target: tg }, st => { E.settle(st, now(), V.mods); E.postOf(st, tg).shift = now() + E.SHIFT_MS; });
    }
    if (t.id === 'ty-runall') return act({ type: 'runall' }, st => { E.settle(st, now(), V.mods); for (const tg of targets(st)) { const p = E.postOf(st, tg); if (!p.mgr) p.shift = now() + E.SHIFT_MS; } });
    if (t.dataset.level) return act({ type: 'level', target: t.dataset.level, k: qty === 'max' || qty === 'next' ? qty : Number(qty) });
    if (t.dataset.mgr && t.dataset.mode) return act({ type: t.dataset.mode, target: t.dataset.mgr });
    if (t.dataset.open) return act({ type: 'open' });
    if (t.dataset.claim) return act({ type: 'mission', id: Number(t.dataset.claim) });
    if (t.dataset.gemshop) return act({ type: 'gemshop', item: t.dataset.gemshop });
    if (t.dataset.exchange) {
      if (!confirm(`Échanger ${fmtNum(V.exchange.points)} points K13 Loyalty contre ${V.exchange.gems} 💎 ?`)) return;
      return act({ type: 'exchange' });
    }
    if (t.dataset.pack) return act({ type: 'buygems', pack: t.dataset.pack });
    if (t.dataset.copy) { navigator.clipboard?.writeText(t.dataset.copy).then(() => toast('Code copié ✅', 'success')); return; }
    if (t.id === 'ty-chest') return act({ type: 'chest' });
    if (t.id === 'ty-prestige') {
      if (!confirm('Nouvelle saison : ta structure repart de zéro, mais tu gardes tes trophées (+2 % chacun), tes gemmes et tes récompenses. On y va ?')) return;
      return act({ type: 'prestige' });
    }
  });

  window.Tycoon = {
    async open() {
      api('GET', '/api/user/jersey').then(j => { if (j.ok) jersey = j; });
      await load();
      clearInterval(loop); clearInterval(sync);
      loop = setInterval(tick, 150);
      // Resynchro régulière (gemmes achetées, onglet resté ouvert…)
      sync = setInterval(() => { if (!busy) api('GET', '/api/user/tycoon').then(r => { if (r.ok) { apply(r); if (tab !== 'top') renderAll(); } }); }, 45000);
    },
    close() { clearInterval(loop); clearInterval(sync); loop = sync = null; },
  };
}());
