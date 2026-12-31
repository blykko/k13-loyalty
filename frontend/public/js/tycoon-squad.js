/* K13 Tycoon — écran d'équipe façon FUT.
 * Un onglet par jeu (roster du pays), un terrain avec les positions de la formation, les liens d'alchimie
 * (vert = même pays), la place du coach, et à côté la réserve et le mercato du même jeu.
 * Tout se fait au glisser-déposer (souris ou doigt) ; on voit l'alchimie changer avant de lâcher.
 * Un simple toucher marche aussi : toucher une place vide puis une carte, ou une carte puis « Placer ». */
(function () {
  'use strict';
  const E = window.TycoonEngine, A = window.TycoonArt, K = window.K13Cards;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => Math.floor(n).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ');
  const plur = (n, w) => `${num(n)} ${w}${n > 1 ? 's' : ''}`;
  let U = null; // pont vers tycoon.js (état, actions, sons…)
  let root = null, game = 'dropzone', side = 'club', sort = 'ovr', onlyGame = true, rar = 'all', pickSlot = null, market = null, marketAt = 0, busy = false;
  let swap = null; // équipe pleine : carte de la réserve qui attend qu'on touche le joueur à remplacer
  let pick = null; // tri de la réserve : null (normal) ou Set des cartes cochées pour la vente rapide en lot

  // ── Données ───────────────────────────────────────────────────────────────────
  const S = () => U.live();
  const teamOf = (s, g) => E.teamIdxOf(s, g);
  const players = (s, t) => E.teamPlayers(s, t);
  const cardData = p => ({ id: p.card > 0 ? p.card : 7 + (p.id || 0), name: p.name, ovr: E.playerOvr(p), nat: E.ensureTraits(p).nat, role: p.role, game: p.game, look: p.look, club: p.club, coach: p.role === 'coach' });
  const benchOf = s => (s.bench || []).map(p => E.ensureTraits(p));
  // Où est chacune de mes cartes : équipe, coach, réserve ou en vente
  function myCards(s) {
    const m = new Map();
    for (const p of s.forSale || []) m.set(p.card, { k: 'sale', card: p.card });
    for (const p of s.bench || []) m.set(p.card, { k: 'bench', card: p.card });
    for (const t of s.teams || []) if (t.coach) m.set(t.coach.card, { k: 'coach', card: t.coach.card });
    s.players.forEach((p, k) => m.set(p.card, { k: 'team', card: p.card, pid: k }));
    return m;
  }

  // ── Rendu ─────────────────────────────────────────────────────────────────────
  function shell() {
    root = document.createElement('div');
    root.id = 'tg-squad'; root.className = 'sq hidden';
    root.innerHTML = `
      <header class="sq-head"><button class="sq-back" data-sq="close" aria-label="Retour">←</button><div class="sq-title"><b>Mes équipes</b><small id="sq-land"></small></div><button class="sq-help" data-sq="help" aria-label="Aide">?</button></header>
      <nav class="sq-games" id="sq-games"></nav>
      <div class="sq-main">
        <section class="sq-left">
          <div class="sq-chem" id="sq-chem"></div>
          <div class="sq-room" id="sq-room"></div>
          <div class="sq-pitch" id="sq-pitch"></div>
          <div class="sq-need hidden" id="sq-need"></div>
          <p class="sq-tip" id="sq-tip"></p>
        </section>
        <aside class="sq-side" id="sq-side"></aside>
      </div>
      <div class="sq-ghost hidden" id="sq-ghost"></div>
      <div class="sq-sheet hidden" id="sq-sheet"></div>`;
    document.getElementById('tg').appendChild(root);
    root.addEventListener('click', onClick);
    root.addEventListener('pointerdown', onDown);
    // Doigt : écouteurs posés d'avance et non passifs, sinon iOS ne laisse pas la page bloquer le défilement
    root.addEventListener('touchstart', onTouch, { passive: false });
    root.addEventListener('touchmove', () => {}, { passive: false });
    root.addEventListener('contextmenu', e => { if (e.target.closest('[data-drag]')) e.preventDefault(); }); // appui long sur Android
    // Le terrain change de hauteur avec la réserve : les cartes suivent
    if (window.ResizeObserver) new ResizeObserver(() => { const n = root.querySelector('#sq-pitch').clientHeight; if (n && Math.abs(n - pitchH) > 3 && isOpen() && !drag) renderPitch(); }).observe(root.querySelector('#sq-pitch'));
    root.addEventListener('change', e => { if (e.target.id === 'sq-sort') { sort = e.target.value; renderSide(); } if (e.target.id === 'sq-rar') { rar = e.target.value; renderSide(); } if (e.target.id === 'sq-only') { onlyGame = e.target.checked; renderSide(); } if (e.target.id === 'alb-nat') { albNat = e.target.value; albList(true); } if (e.target.id === 'alb-role') { albRole = e.target.value; albList(true); } });
    root.addEventListener('input', e => { if (e.target.id !== 'alb-q') return; clearTimeout(albT); albT = setTimeout(() => { albQ = e.target.value; albList(true); }, 140); });
    K.tilt(root);
  }
  function open(g, sideTab) {
    U.closePanel(); // une fenêtre restée ouverte passerait devant l'équipe
    if (sideTab) side = sideTab;
    if (!root) shell();
    const s = S();
    if (g && E.GAMES.some(x => x.id === g)) game = g;
    else { const f = s.players.find(p => p.founder); if (f && !root.dataset.seen) game = f.game || 'dropzone'; }
    root.dataset.seen = '1';
    pickSlot = swap = null;
    root.classList.remove('hidden');
    document.body.classList.add('sq-open');
    render(); root.scrollTop = 0;
    U.track('squad', { g: game });
    if (side === 'market' || side === 'sales') loadMarket();
    if (!s.welcomePack && U.welcomePack) U.welcomePack(); // pack de bienvenue pas encore ouvert (anciens joueurs compris)
  }
  // Fermé, l'écran est vidé : il se rouvre plus vite (rien d'ancien à remettre en page) et ne prend plus de mémoire
  function close() { if (!root) return; cleanup(); if (side === 'all') side = 'club'; root.classList.add('hidden'); for (const id of ['#sq-pitch', '#sq-side', '#sq-chem']) root.querySelector(id).textContent = ''; { const nd = root.querySelector('#sq-need'); nd.textContent = ''; nd.dataset.h = ''; const rm = root.querySelector('#sq-room'); rm.textContent = ''; rm.dataset.h = ''; } pitchH = 0; document.body.classList.remove('sq-open'); hideSheet(); }
  const isOpen = () => root && !root.classList.contains('hidden');
  // Largeur gardée en mémoire : lire innerWidth force le téléphone à tout mettre en page
  let isPhone = false, albW = 76;
  const measure = () => { const W = window.innerWidth; isPhone = W <= 820; albW = W < 520 ? Math.floor((W - 46) / 4) - 2 : 92; }; // 4 cartes de front dans l'album
  measure();
  const phone = () => isPhone;
  window.addEventListener('resize', measure);
  let pitchH = 0; // hauteur du terrain au dernier dessin

  // Tant qu'une carte est touchée, on ne redessine rien (elle disparaîtrait sous le doigt) : ce sera fait juste après
  let late = false;
  function render() { if (!isOpen()) return; if (drag) { late = true; return; } renderGames(); renderSide(); renderPitch(); } // le terrain en dernier : sa hauteur dépend de la réserve
  const full = () => phone() && (side === 'all' || !!pick); // téléphone : tous les joueurs, ou la vente en lot, prennent tout l'écran
  function renderGames() {
    const s = S(), land = E.COUNTRIES.find(c => c.id === (s.land || 'fr')) || E.COUNTRIES[0];
    root.querySelector('#sq-land').innerHTML = `${K.flag(land.id, 18)} <span>QG ${esc(land.name)}</span>`;
    root.querySelector('#sq-games').innerHTML = E.GAMES.map(g => {
      const t = teamOf(s, g.id), n = t >= 0 ? players(s, t).length : 0, coach = t >= 0 && s.teams[t].coach;
      return `<button class="sq-gtab${g.id === game ? ' on' : ''}${n && n < g.seats ? ' miss' : ''}" data-sqgame="${g.id}" style="--c:${g.color}"><span class="sq-gemo">${g.emoji}</span><span class="sq-gname">${esc(g.name)}</span><small>${n}/${g.seats}${coach ? ' · 📋' : ''}</small></button>`;
    }).join('');
    // L'onglet choisi reste visible (mesuré après le dessin, pour ne pas forcer une mise en page de plus)
    requestAnimationFrame(() => { const nav = root.querySelector('#sq-games'), on = nav.querySelector('.on'); if (on && isOpen()) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2; });
  }
  // Alchimie (et aperçu pendant un glisser)
  function chemHTML(c, prev) {
    const col = c.score >= 70 ? '#22c55e' : c.score >= 40 ? '#f59e0b' : '#ef4444';
    const d = prev ? c.score - prev.score : 0;
    const R = 34, L = 2 * Math.PI * R;
    return `<div class="sq-ring" style="--c:${col}"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="${R}" class="bg"/><circle cx="40" cy="40" r="${R}" class="fg" stroke-dasharray="${(L * c.score / 100).toFixed(1)} ${L.toFixed(1)}"/></svg><b>${c.score}</b>${d ? `<i class="sq-delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d}</i>` : ''}</div>
      <div class="sq-chemtxt"><b>Alchimie</b><span><em>+${String(c.bonus).replace('.', ',')}</em> niveau</span>${c.coach ? `<span>Coach <em>+${String(c.coach).replace('.', ',')}</em></span>` : '<span class="off">Pas de coach</span>'}
        <small><span>${c.links.filter(l => l.ok).length} vert · ${c.links.filter(l => l.reg).length} orange / ${c.links.length}</span> · <span>rôles ${c.distinct}/${Math.min(4, Math.max(1, c.n))}</span>${c.n >= 2 ? (c.igl ? ' · <span>IGL\u00a0✓</span>' : ' · <span class="off">pas d\'IGL</span>') : ''}</small></div>`;
  }
  function renderPitch(preview) {
    if (full()) return; // terrain caché
    const s = S(), g = E.gameOf(game), t = teamOf(s, game), F = E.FORMATIONS[g.seats];
    const ps = preview ? preview.players : players(s, t);
    const coach = preview && preview.coach !== undefined ? preview.coach : s.teams[t].coach;
    const c = E.chemistry(s, t, ps, coach), base = preview ? E.chemistry(s, t) : null;
    const at = {}; for (const p of ps) at[p.slot] = p;
    const pitch = root.querySelector('#sq-pitch'), compact = phone() || (pitch.clientWidth || 400) < 560; // sur téléphone, rien à mesurer ici
    const co = coach ? E.ensureTraits(coach) : null;
    const coachBox = cw => `<div class="sq-slot sq-coach${compact ? ' chip' : ''}${co ? '' : ' free'}${pickSlot === 'coach' ? ' pick' : ''}" data-slot="coach">${co ? K.card(cardData(co), { w: cw, mini: cw < 84, cls: 'hov', attrs: 'data-drag="coach"' }) : `<div class="sq-empty" style="--w:${cw}px"><b>📋</b><small>Coach</small></div>`}${compact ? `<span class="sq-coachtxt"><b>${co ? esc(co.name) : 'Coach'}</b><small>${co ? `+${String(E.coachLevel(co)).replace('.', ',')} niveau` : 'place libre'}</small></span>` : ''}</div>`;
    // L'alchimie d'abord (sa hauteur change celle du terrain), puis on mesure le terrain une seule fois
    root.querySelector('#sq-chem').innerHTML = chemHTML(c, base) + (compact ? coachBox(44) : '');
    if (!preview) { const nd = root.querySelector('#sq-need'), h = swap ? swapHTML(s) : ps.length < g.seats ? needHTML(E.fillPlan(s, t), g) : ''; if (nd.dataset.h !== h) { nd.dataset.h = h; nd.innerHTML = h; nd.classList.toggle('hidden', !h); root.classList.toggle('need', !!h); } }
    if (!preview) { const rm = root.querySelector('#sq-room'), h = U.roomLine(s, t); if (rm.dataset.h !== h) { rm.dataset.h = h; rm.innerHTML = h.replace('data-open="room"', 'data-sq="room"'); } }
    const w = cardW(), small = w < 84, mini = compact || small; pitchH = pitch.clientHeight;
    const lines = c.links.map(l => { const [x1, y1] = F.pos[l.a], [x2, y2] = F.pos[l.b]; return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${l.ok ? 'ok' : l.reg ? 'reg' : l.on ? 'ko' : 'off'}"/>`; }).join('');
    const tk = E.tickets(s.teams[t], U.now()).n;
    const slots = F.pos.map(([x, y], k) => {
      const p = at[k];
      const inner = p
        ? `${K.card(cardData(p), { w, mini, cls: 'hov', attrs: `data-drag="p" data-pid="${p.id}"` })}${small ? '' : `<span class="sq-plinfo"><b>Niv. ${E.ratingOf(p, s).toFixed(0)}</b>${p.founder ? ' · <span>fondateur</span>' : p.rookie ? ' · <span>recrue</span>' : ''}</span>`}`
        : `<div class="sq-empty${w < 76 ? ' tiny' : ''}" style="--w:${w}px"><b>+</b><small>Place libre</small></div>`;
      return `<div class="sq-slot${pickSlot === k ? ' pick' : ''}${p ? '' : ' free'}${swap ? ' can' : ''}" data-slot="${k}" style="left:${x}%;top:${y}%">${inner}</div>`;
    }).join('');
    pitch.innerHTML = `<div class="sq-arena" style="--c:${g.color}"><div class="sq-floor"></div><span class="sq-gamebig">${g.emoji}</span><b class="sq-gamelbl">${esc(g.name)}</b><small class="sq-fmt">${g.seats} ${g.seats > 1 ? 'joueurs' : 'joueur'} · ${esc(g.genre)}</small>${ps.length >= g.seats ? `<span class="sq-tk">🎟️ ${tk}/${E.TICKET_MAX}</span>` : ''}
      <svg class="sq-links" viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>${slots}${compact ? '' : coachBox(Math.round(Math.max(76, w * 0.78)))}</div>`;
    root.querySelector('#sq-tip').innerHTML = '<span>Glisse les cartes pour changer les places. Lien vert : même pays. Lien orange : même région (Europe, Amérique du Nord…).</span>';
  }
  // Équipe incomplète : elle ne joue pas. Un toucher la complète (réserve, recrues gratuites si aucune équipe n'est prête) ;
  // sinon, où trouver des joueurs.
  function needHTML(pl, g) {
    const ok = pl.bench > 0 || (pl.free > 0 && pl.have > 0);
    return `<b>Il manque ${pl.missing > 1 ? `${pl.missing} joueurs` : '1 joueur'} pour jouer<small>${pl.bench ? `${pl.bench} ${pl.bench > 1 ? 'joueurs prêts' : 'joueur prêt'} dans ta réserve` : ok ? 'Des recrues gratuites peuvent dépanner' : `Trouve des joueurs ${esc(g.name)}`}</small></b>${ok ? '<button class="sq-btn green" data-sqfill="1">Compléter</button>' : '<button class="sq-btn gold" data-sq="packs">Packs</button><button class="sq-btn" data-sqside="market">Mercato</button>'}`;
  }
  function swapHTML(s) {
    const b = (s.bench || []).find(p => p.card === swap); if (!b) { swap = null; return ''; }
    return `<b>Touche le joueur à remplacer<small>${esc(b.name)} prend sa place</small></b><button class="sq-btn" data-sq="noswap">Annuler</button>`;
  }
  function fillTeam() {
    const s = S(), t = teamOf(s, game), pl = E.fillPlan(s, t);
    if (!U.quick({ type: 'fill', team: t, free: pl.free > 0 })) return;
    U.S('buy'); U.track('fill', { g: game, n: pl.bench, free: pl.free });
    if (E.fullTeam(S(), t)) U.toast(`✅ ${E.gameOf(game).name} : équipe au complet !`, 'success');
    render();
  }
  // Taille des cartes : la plus grande qui tient sans chevauchement (selon la formation et la taille du terrain)
  function cardW() {
    const el = root.querySelector('#sq-pitch'), W = el?.clientWidth || 340, H = el?.clientHeight || 360;
    const F = E.FORMATIONS[E.gameOf(game).seats];
    const fits = (x, info) => {
      const ch = 1.4 * x + info;
      for (const [, py] of F.pos) if ((py / 100) * H < ch / 2 + 4 || (1 - py / 100) * H < ch / 2 + 4) return false;
      for (let a = 0; a < F.pos.length; a++) for (let b = a + 1; b < F.pos.length; b++) {
        const dx = Math.abs(F.pos[a][0] - F.pos[b][0]) / 100 * W, dy = Math.abs(F.pos[a][1] - F.pos[b][1]) / 100 * H;
        if (dx < x + 8 && dy < ch + 6) return false;
      }
      return true;
    };
    const best = info => { let w = Math.min(132, W / (F.pos.length >= 4 ? 3.6 : 3.1)); while (w > 50 && !fits(w, info)) w -= 2; return w; };
    let w = best(24);
    if (w < 84) w = Math.min(83, best(4)); // petites cartes : sans la ligne d'infos
    return Math.round(w);
  }
  const RARS = [['all', 'Rareté'], ['icone', 'Icône'], ['legende', 'Légende'], ['or', 'Or'], ['argent', 'Argent'], ['bronze', 'Bronze']];
  function renderSide() {
    if (!isOpen()) return;
    if (drag) { late = true; return; }
    const s = S(), g = E.gameOf(game), el = root.querySelector('#sq-side');
    const sales = (s.forSale || []).length, mk = side === 'market' || side === 'sales';
    root.classList.toggle('all', full()); if (full()) root.style.setProperty('--albw', `${albW}px`);
    const tabs = `<div class="sq-stabs"><button data-sqside="club" class="${side === 'club' ? 'on' : ''}"><span>Réserve</span> <small>${(s.bench || []).length}/${E.BENCH_MAX}</small></button><button data-sqside="market" class="${mk ? 'on' : ''}"><span>Mercato</span></button><button data-sqside="all" class="${side === 'all' ? 'on' : ''}"><span>Tous les joueurs</span></button></div>`;
    if (side === 'all') return renderAlbum(s, g, el, tabs);
    // Téléphone : les réglages de la liste tiennent dans une fiche ; sur ordinateur, ils restent à portée de souris
    const nf = [!onlyGame, rar !== 'all', sort !== 'ovr'].filter(Boolean).length;
    const filters = side === 'sales' ? '' : phone() ? `<button class="sq-btn sq-filt${nf ? ' on' : ''}" data-sq="filters"><span>Filtres</span>${nf ? ` <small>${nf}</small>` : ''}</button>` : `<div class="sq-filters"><label class="sq-only"><input type="checkbox" id="sq-only" aria-label="Seulement ce jeu" ${onlyGame ? 'checked' : ''}> <span>${g.emoji} <i>${esc(g.name)}</i></span></label>
      <select id="sq-rar" aria-label="Rareté">${RARS.map(([k, l]) => `<option value="${k}" ${rar === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      <select id="sq-sort" aria-label="Tri"><option value="ovr" ${sort === 'ovr' ? 'selected' : ''}>Note</option><option value="nat" ${sort === 'nat' ? 'selected' : ''}>Pays</option><option value="role" ${sort === 'role' ? 'selected' : ''}>Rôle</option>${side !== 'club' ? `<option value="price" ${sort === 'price' ? 'selected' : ''}>Prix</option>` : ''}</select></div>`;
    let list = '', top = '', bot = '';
    items = [];
    const sorter = (a, b) => (sort === 'nat' ? String(a.nat).localeCompare(b.nat) : sort === 'role' ? String(a.role).localeCompare(b.role) : sort === 'price' ? (a.price || 0) - (b.price || 0) : 0) || (b.ovr || 0) - (a.ovr || 0);
    const rOk = c => rar === 'all' || K.tierOf(c.ovr, false) === rar;
    const w = 104, mini = phone();
    if (side === 'club') {
      const b = benchOf(s).map(p => ({ ...cardData(p), p })).filter(x => (!onlyGame || x.game === game || x.p.founder) && rOk(x) && (pick || pickSlot === null || (pickSlot === 'coach') === !!x.coach)).sort(sorter);
      if (pick) {
        const lst = b.filter(x => !x.p.founder);
        items = lst.map(x => () => `<div class="sq-item sq-pickit${pick.has(x.p.card) ? ' on' : ''}" data-sqpick="${x.p.card}">${K.card(x, { w, mini, })}<i class="sq-check">${pick.has(x.p.card) ? '✓' : ''}</i><span class="sq-iinfo"><span>+${E.usd(Math.floor(E.playerValue(x.ovr, E.prOf(x.p, U.now())) / 2))}</span></span></div>`);
        if (!lst.length) list = '<p class="sq-none">Aucun joueur à vendre avec ces filtres.</p>';
        top = `<div class="sq-pickbar"><span class="sq-pickhint">Coche les joueurs à vendre :</span>${phone() ? `${filters}<i class="sq-br"></i>` : ''}<button class="sq-btn" data-sqpk="dups">Doublons</button><button class="sq-btn" data-sqpk="low">Sous 75</button><button class="sq-btn" data-sqpk="all">Tout</button><button class="sq-btn" data-sqpk="none">Aucun</button></div>`;
        bot = `<div class="sq-pickgo"><button class="sq-btn" data-sqpk="cancel">Annuler</button><button class="sq-btn sq-sellgo${pick.size ? '' : ' off'}" data-sqpk="sell">${sellLabel(s)}</button></div>`;
      } else {
      // Toujours un accès direct aux packs depuis la réserve (c'est là qu'on a envie de nouveaux joueurs)
      top = `<div class="sq-pickbar"><button class="sq-btn sq-buyp" data-sq="packs">🎴 Packs</button>${b.length ? '<button class="sq-btn sq-tri" data-sqpk="start">💸 Vendre</button>' : ''}</div>`;
      items = b.map(x => () => {
        const other = x.game !== game && !x.p.founder;
        return `<div class="sq-item${other ? ' other' : ''}">${K.card(x, { w, mini, cls: `hov${other ? ' dim' : ''}`, attrs: `data-drag="b" data-card="${x.p.card}"` })}<span class="sq-iinfo">${x.p.founder ? '<span>Fondateur · tous les jeux</span>' : other ? `<span>${E.gameOf(x.game).emoji} ${esc(E.gameOf(x.game).name)}</span>` : x.coach ? '<span>Coach</span>' : `<span>${esc(E.roleOf(x.role).name)}</span>`}</span></div>`;
      });
      if (!b.length && pickSlot === 'coach') list = `<p class="sq-none"><span>Aucun coach ${esc(g.name)} en réserve.</span> <span>Tu peux en trouver dans les packs.</span> <button class="sq-link" data-sq="packs">Ouvrir un pack</button></p>`;
      else if (!b.length && (rar !== 'all' || !onlyGame) && (s.bench || []).length) list = '<p class="sq-none"><span>Aucun joueur avec ces filtres.</span> <button class="sq-link" data-sqf="raz:0">Tout voir</button></p>';
      else if (!b.length) list = `<p class="sq-none"><span>Aucun joueur ${onlyGame ? esc(g.name) + ' ' : ''}en réserve.</span> <button class="sq-link" data-sqside="market">Voir le mercato</button> <button class="sq-link" data-sq="packs">Ouvrir un pack</button></p>`;
      }
    } else if (!market) list = '<p class="sq-none">Chargement du mercato…</p>';
    else if (side === 'market') {
      const m = market.filter(c => !c.mine && c.owner_id && c.list_price && (!onlyGame || (c.game || 'dropzone') === game) && rOk(c)).map(c => ({ ...c, price: c.owner_id ? c.list_price : c.price })).sort(sorter).slice(0, 80);
      const earn = s.earnings || 0;
      items = m.map(c => () => `<div class="sq-item">${K.card(c, { w, mini, cls: 'hov', attrs: `data-drag="m" data-card="${c.id}"` })}<button class="sq-price${earn >= c.price ? '' : ' poor'}" data-sqbuy="${c.id}">${E.usd(c.price)}</button><span class="sq-iinfo">${c.pr ? `<b>${E.prFmt(c.pr)} PR</b>` : `<span>${esc(c.owner || '')}</span>`}</span></div>`);
      if (!m.length) list = `<p class="sq-none"><span>Aucun joueur ${onlyGame ? esc(g.name) + ' ' : ''}en vente pour l'instant.</span><br><span>Les cartes que les autres joueurs vendent apparaissent ici.</span></p>`;
    } else {
      const m = market.filter(c => c.mine && c.list_price).sort((a, b) => (b.ovr || 0) - (a.ovr || 0)); // toutes, tous jeux confondus : un filtre oublié ne doit pas en cacher une
      items = m.map(c => () => { const cg = E.gameOf(c.game || 'dropzone'); return `<div class="sq-item">${K.card(c, { w, mini, cls: 'hov', attrs: `data-sqsale="${c.id}"` })}<button class="sq-price sale" data-sqsale="${c.id}">${E.usd(c.list_price)}</button><span class="sq-iinfo"><span>${cg.emoji} ${esc(cg.name)}</span></span></div>`; });
      if (!m.length) list = `<p class="sq-none"><span>Aucun joueur en vente.</span> <span>Touche un joueur (terrain ou réserve) puis « Vendre au mercato ».</span></p>`;
    }
    if (mk) top = `<div class="sq-pickbar sq-seg"><button data-sqside="market" class="${side === 'market' ? 'on' : ''}">Acheter</button><button data-sqside="sales" class="${side === 'sales' ? 'on' : ''}"><span>Mes ventes</span>${sales ? ` <small>${sales}</small>` : ''}</button></div>`;
    // On garde la position dans la liste (tri, sélection, achat…) : elle ne revient au début que si on change d'onglet ou de filtre
    const old = root.querySelector('#sq-list'), view = [side, game, onlyGame, rar, sort].join(), pos = old && el.dataset.view === view ? [old.scrollLeft, old.scrollTop] : null;
    // Une réserve peut compter 100 cartes : seules celles qu'on voit sont préparées, la suite arrive en faisant défiler
    if (el.dataset.view !== view || !old) shown = full() ? 16 : mini ? 6 : 40;
    el.dataset.view = view;
    if (items.length) list = items.slice(0, shown).map(f => f()).join('');
    el.innerHTML = `${tabs}${pick ? `${phone() ? '' : filters}${top}` : `<div class="sq-tools">${filters}${top}</div>`}<div class="sq-list${side !== 'club' ? ' mk' : ''}${list.includes('sq-none') ? ' isempty' : ''}" id="sq-list">${list}</div>${bot}<p class="sq-earn"><span>Earnings : <b>${E.usd(s.earnings || 0)}</b></span></p>`;
    const l = root.querySelector('#sq-list');
    if (pos) { l.scrollLeft = pos[0]; l.scrollTop = pos[1]; }
    if (items.length > shown) { l.addEventListener('scroll', () => more(l), { passive: true }); clearTimeout(moreT); if (mini && shown < 14) moreT = setTimeout(() => { if (l.isConnected && !drag) more(l, true); }, 420); } // la suite, une fois l'écran affiché
  }
  // Réglages de la liste (téléphone) : chaque toucher s'applique tout de suite
  function filterSheet() {
    const g = E.gameOf(game), chips = (k, cur, l) => `<div class="sq-chips">${l.map(([v, t]) => `<button data-sqf="${k}:${v}" class="${String(cur) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    sheet(`<div class="sq-helpbox"><b>Filtres</b><h5>Jeu</h5>${chips('only', onlyGame ? 1 : 0, [[1, `${g.emoji} ${esc(g.name)}`], [0, 'Tous les jeux']])}
      <h5>Rareté</h5>${chips('rar', rar, RARS.map(([k, l]) => [k, k === 'all' ? 'Toutes' : esc(l)]))}
      <h5>Trier par</h5>${chips('sort', sort, [['ovr', 'Note'], ['nat', 'Pays'], ['role', 'Rôle'], ...(side !== 'club' ? [['price', 'Prix']] : [])])}
      <div class="sq-sbtns"><button class="sq-btn gold" data-sq="sheetx">Voir les joueurs</button></div></div>`);
  }

  // ── Tous les joueurs du jeu ───────────────────────────────────────────────────
  // Tout ce qui existe dans ce jeu : ce qu'on a déjà, ce qui est en vente, et dans quels packs trouver le reste.
  const alb = {}; // jeu → { at, sig, list, mine, sale }
  let albQ = '', albNat = '', albRole = '', albF = 'all', albT = 0, albBusy = '', albBad = false;
  const fold = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const cardsSig = s => [...myCards(s).keys()].filter(id => id > 0).sort((a, b) => a - b).join();
  async function loadAlbum(sig) {
    const g = game; if (albBusy === g) return; albBusy = g; albBad = false;
    const r = await U.api('GET', `/api/user/tycoon/pros?game=${g}`).catch(() => null);
    if (albBusy === g) albBusy = '';
    if (!r || !r.ok) { albBad = true; if (alb[g]) { alb[g].sig = sig; alb[g].at = Date.now() - 90e3; } } // la liste déjà affichée reste, nouvel essai dans 30 s
    else alb[g] = { at: Date.now(), sig, mine: r.mine, sale: r.sale, list: r.pros.map(([id, name, nat, role, ovr, st]) => ({ id, name, nat, role, ovr, game: g, q: fold(name), stats: Object.fromEntries(E.CARD_STATS.map(([k], i) => [k, st[i]])) })) };
    if (g === game && side === 'all') renderSide();
  }
  const isRar = k => RARS.some(([r]) => r === k && r !== 'all');
  function renderAlbum(s, g, el, tabs) {
    const a = alb[game], sig = cardsSig(s);
    if (!a || a.sig !== sig || Date.now() - a.at > 120e3) loadAlbum(sig); // nouvelle carte, vente… : on relit (la liste reste affichée)
    const view = `all,${game},${a ? 1 : albBad ? 2 : 0}`;
    if (el.dataset.view === view) { el.querySelector('.sq-stabs').outerHTML = tabs; return albList(); } // on ne touche pas au champ de recherche
    el.dataset.view = view;
    if (!a) { items = []; el.innerHTML = `${tabs}<div class="sq-list alb isempty" id="sq-list"><p class="sq-none">${albBad ? '<span>La liste n\'a pas pu être chargée.</span> <button class="sq-link" data-sqside="all">Réessayer</button>' : 'Chargement des joueurs…'}</p></div>`; return; }
    if (!a.list.some(x => x.nat === albNat)) albNat = '';
    const opts = [...new Set(a.list.map(x => x.nat))].map(id => [id, E.natOf(id).name]).sort((x, y) => x[1].localeCompare(y[1]));
    el.innerHTML = `${tabs}<div class="alb-find"><label class="alb-q"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5"/><path d="M13 13l4.5 4.5"/></svg><input type="search" id="alb-q" placeholder="Pseudo" value="${esc(albQ)}" maxlength="20" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></label>
      <select id="alb-nat" aria-label="Pays"><option value="">Pays</option>${opts.map(([id, l]) => `<option value="${id}" ${albNat === id ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      <select id="alb-role" aria-label="Rôle"><option value="">Rôle</option>${E.ROLES.map(r => `<option value="${r.id}" ${albRole === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></div>
      <div class="sq-chips alb-f" id="alb-f"></div><div class="sq-list alb" id="sq-list"></div>`;
    el.querySelector('#sq-list').addEventListener('scroll', e => more(e.currentTarget), { passive: true });
    albList(true);
  }
  // La liste elle-même (recherche, filtres) ; top : on revient au début
  const WHERE = { team: 'Ton équipe', coach: 'Coach', bench: 'Réserve', sale: 'En vente', away: 'Autre pays' };
  const whereOf = (a, own, id) => { const ids = a.mine[id]; if (!ids) return null; for (const k of ['team', 'bench', 'coach', 'sale']) { const w = ids.map(c => own.get(c)).find(x => x && x.k === k); if (w) return w; } return { k: 'away' }; };
  function albList(top) {
    const a = alb[game], l = root.querySelector('#sq-list'); if (!a || !l || side !== 'all') return;
    const own = myCards(S()), q = fold(albQ), key = [game, a.at, albF, albNat, albRole, q, phone(), [...own].map(([c, w]) => c + w.k[0]).join('')].join('|');
    if (!top && l.dataset.key === key) return;
    l.dataset.key = key;
    const n = k => a.list.reduce((t, x) => t + (k === 'mine' ? !!a.mine[x.id] : k === 'sale' ? !!a.sale[x.id] : K.tierOf(x.ovr, false) === k), 0);
    const chips = [['all', 'Tous', a.list.length], ['mine', 'À moi', n('mine')], ['sale', 'En vente', n('sale')], ...RARS.slice(1).map(([k, t]) => [k, t, n(k)])].filter(([k, , c]) => c || k === 'mine' || k === albF);
    const box = root.querySelector('#alb-f'), h = chips.map(([k, t, c]) => `<button data-albf="${k}" class="${isRar(k) ? `rar r-${k}` : ''}${albF === k ? ' on' : ''}"><span>${t}</span> <small>${c}</small></button>`).join('');
    if (box.dataset.h !== h) {
      const x = box.scrollLeft; box.dataset.h = h; box.innerHTML = h; box.scrollLeft = x;
      const on = box.querySelector('.on'); if (on) { const r = on.offsetLeft - box.offsetLeft; if (r < box.scrollLeft || r + on.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = r - (box.clientWidth - on.offsetWidth) / 2; } // le choix en cours reste entier à l'écran
    }
    const list = a.list.filter(x => (albF === 'all' || (albF === 'mine' ? a.mine[x.id] : albF === 'sale' ? a.sale[x.id] : K.tierOf(x.ovr, false) === albF)) && (!albNat || x.nat === albNat) && (!albRole || x.role === albRole) && (!q || x.q.includes(q)));
    const mini = phone();
    items = list.map(x => () => {
      const w = whereOf(a, own, x.id), of = a.sale[x.id];
      return `<div class="sq-item${w ? ' mine' : ''}">${K.card(x, { w: 104, mini, cls: 'hov', attrs: `data-alb="${x.id}"` })}${w ? '<i class="alb-ok">✓</i>' : ''}<span class="sq-iinfo">${w ? `<b class="ok">${WHERE[w.k]}</b>` : of ? `<b class="usd">${E.usd(of[1])}</b>` : `<span>${esc(E.roleOf(x.role).name)}</span>`}</span></div>`;
    });
    const y = top ? 0 : l.scrollTop; if (top) shown = mini ? 16 : 30;
    const html = items.length ? items.slice(0, shown).map(f => f()).join('') : `<p class="sq-none"><span>${albF === 'mine' && !q && !albNat && !albRole ? `Tu n'as encore aucun joueur ${esc(E.gameOf(game).name)}.` : 'Aucun joueur avec ces filtres.'}</span> <button class="sq-link" data-sqf="alb:0">Tout voir</button></p>`;
    l.innerHTML = html; l.classList.toggle('isempty', !items.length); l.scrollTop = y;
    clearTimeout(moreT); if (items.length > shown && shown < 28) moreT = setTimeout(() => { if (l.isConnected) more(l, true); }, 260);
  }
  // Packs où cette carte peut tomber, du plus sûr au moins sûr
  function packsWith(x) {
    const r = E.cardRarity(x.ovr);
    return E.PACKS.map(pk => ({ pk, sure: !!pk.min && x.ovr >= pk.min && x.ovr <= (pk.max || 99), p: pk.odds[r] || 0 })).filter(o => o.sure || o.p > 0).sort((m, n) => n.sure - m.sure || n.p - m.p).slice(0, 3);
  }
  function proSheet(id) {
    const a = alb[game], x = a && a.list.find(p => p.id === id); if (!x) return;
    const s = S(), nat = E.natOf(x.nat), role = E.roleOf(x.role), w = whereOf(a, myCards(s), id), of = a.sale[id], n = (a.mine[id] || []).length;
    const pc = v => `${(v * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`;
    const own = w ? `<p class="alb-own"><i>✓</i> <span>${{ team: 'Il joue dans ton équipe', coach: 'C\'est ton coach', bench: 'Il est dans ta réserve', sale: 'Tu l\'as mis en vente', away: 'Il est dans ton orga d\'un autre pays' }[w.k]}</span>${n > 1 ? ` <small>×${n}</small>` : ''}</p>` : '';
    const packs = packsWith(x).map(({ pk, sure, p }) => `<button class="alb-pk" data-sq="packs">${U.packArt(pk, 'sm')}<b>${esc(pk.name)}</b><small>${sure ? '1 garanti' : pc(p)}</small></button>`).join('');
    const go = w && w.k === 'team' ? `<button class="sq-btn gold" data-sqp="sheet" data-pid="${w.pid}">Voir sa fiche</button>` : w && w.k === 'bench' ? `<button class="sq-btn gold" data-sqb="open" data-card="${w.card}">Le placer dans l'équipe</button>` : w && w.k === 'sale' ? '<button class="sq-btn gold" data-sqside="sales">Voir mes ventes</button>' : '';
    sheet(`<div class="sq-buy">${K.card(x, { w: 150, fx: true })}<div><b>${esc(x.name)}</b><small class="alb-nat">${K.flag(x.nat, 21)} <span>${esc(nat.name)}</span></small><small><span>${role.emoji} ${esc(role.name)}</span></small>${own}</div></div>
      ${w ? '' : `<h5>Où le trouver</h5><div class="alb-pks">${packs}</div><p class="sq-mut alb-odds">Chance d'avoir une carte ${{ icone: 'Icône', legende: 'Légende', or: 'Or', argent: 'Argent', bronze: 'Bronze' }[E.cardRarity(x.ovr)]}, pour chaque carte du pack. Le joueur est tiré au hasard.</p>`}
      <div class="sq-sbtns col">${go}${of ? `<button class="sq-btn gold" data-albbuy="${of[0]}">Acheter au mercato · ${E.usd(of[1])}</button>` : ''}<button class="sq-btn" data-sq="sheetx">Fermer</button></div>`);
  }

  let items = [], shown = 6, moreT = 0;
  function more(l, now) {
    if (shown >= items.length || drag) return;
    if (!now && (l.scrollWidth - l.clientWidth - l.scrollLeft > 520 || l.scrollHeight - l.clientHeight - l.scrollTop > 620)) return;
    const add = items.slice(shown, shown + (full() ? 12 : 8)); shown += add.length;
    l.insertAdjacentHTML('beforeend', add.map(f => f()).join(''));
  }
  async function loadMarket(force) {
    if (!force && market && Date.now() - marketAt < 30e3) return renderSide();
    const r = await U.api('GET', '/api/user/tycoon/market');
    if (r.ok) { market = r.cards; marketAt = Date.now(); }
    renderSide();
  }

  // ── Actions ───────────────────────────────────────────────────────────────────
  // place : carte de la réserve → position ; s'il y a déjà quelqu'un, il part en réserve
  function placeBench(card, slot) {
    const s = U.V.state, t = teamOf(s, game);
    const b = (s.bench || []).find(p => p.card === card); if (!b) return;
    E.ensureTraits(b);
    if (b.role === 'coach') return setCoach(card);
    if (b.game !== game && !b.founder) return U.soft(`${b.name} joue à ${E.gameOf(b.game).name}, pas à ${E.gameOf(game).name}.`);
    if (slot === undefined || slot === null) slot = E.freeSlot(s, t);
    const occ = players(s, t).find(p => p.slot === slot);
    if (slot < 0) return U.soft('Roster complet : glisse le joueur sur une carte pour l\'échanger.');
    if (U.quick(occ ? { type: 'place', card, out: occ.id } : { type: 'place', card, team: t, slot })) { U.S('buy'); U.track('sq_place', { g: game }); flash(slot); }
    render();
  }
  function setCoach(card) {
    const s = U.V.state, b = (s.bench || []).find(p => p.card === card);
    if (b && b.game !== game) return U.soft(`Ce coach entraîne en ${E.gameOf(b.game).name}.`);
    if (U.quick({ type: 'coach', card })) { U.S('buy'); flash('coach'); U.track('sq_coach', { g: game }); }
    render();
  }
  function moveSlot(pid, slot) { if (U.quick({ type: 'slot', p: pid, slot })) { U.S('tap'); flash(slot); } render(); }
  function toBench(pid) {
    const p = U.V.state.players[pid]; if (!p) return;
    if (U.quick({ type: 'bench', p: pid })) { U.S('tap'); if (p.rookie) U.soft(`${p.name} (recrue) quitte l'équipe.`, true); }
    render();
  }
  async function buy(cardId, slot) {
    if (busy) return;
    const c = (market || []).find(x => x.id === cardId); if (!c) return U.soft('Ce joueur n\'est plus en vente.');
    const price = c.list_price || c.price, s = S(), g = E.gameOf(c.game || 'dropzone');
    const ok = await confirmSheet(`<div class="sq-buy">${K.card(c, { w: 150, fx: true })}<div><b>${esc(c.name)}</b><small><span>${g.emoji} ${esc(g.name)}</span> · <span>${esc(E.roleOf(c.coach ? 'coach' : E.cardTraits(c).role).name)}</span></small><p><span>Prix :</span> <b>${E.usd(price)}</b></p><p class="sq-mut"><span>${E.prFmt(c.pr || 0)} PR</span> · <span>valeur ${E.usd(c.value || c.price)}</span></p><p class="sq-mut"><span>Tes earnings :</span> ${E.usd(s.earnings || 0)}</p></div></div>`, `Acheter ${E.usd(price)}`, (s.earnings || 0) >= price);
    if (!ok) return;
    busy = true;
    const t = teamOf(U.V.state, c.game || 'dropzone');
    const r = await U.marketCall({ type: 'buy', card: cardId, team: t, ...(slot !== undefined && slot !== null && slot !== 'coach' ? { slot } : {}) });
    busy = false;
    if (r) { market = r.market?.cards || market; U.S('buy'); U.boom(); U.track('sq_buy', { g: c.game, ovr: c.ovr }); render(); }
  }
  function flash(slot) { requestAnimationFrame(() => { const el = root.querySelector(`[data-slot="${slot}"]`); if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); } }); }

  // ── Fiche d'action (toucher une carte) ────────────────────────────────────────
  function sheet(html) { const el = root.querySelector('#sq-sheet'); el.innerHTML = `<div class="sq-sback" data-sq="sheetx"></div><div class="sq-scard">${html}</div>`; el.classList.remove('hidden'); }
  function hideSheet() { root?.querySelector('#sq-sheet')?.classList.add('hidden'); }
  function confirmSheet(html, label, enabled) {
    return new Promise(res => {
      sheet(`${html}<div class="sq-sbtns"><button class="sq-btn" data-sqc="0">Annuler</button><button class="sq-btn gold" data-sqc="1" ${enabled ? '' : 'disabled'}>${esc(label)}</button></div>`);
      const el = root.querySelector('#sq-sheet');
      const h = e => { const b = e.target.closest('[data-sqc],[data-sq="sheetx"]'); if (!b) return; el.removeEventListener('click', h); hideSheet(); res(b.dataset.sqc === '1'); };
      el.addEventListener('click', h);
    });
  }
  function playerSheet(pid) {
    const s = S(), p = s.players[pid]; if (!p) return;
    sheet(`<div class="sq-buy">${K.card(cardData(p), { w: 150, fx: true })}<div><b>${esc(p.name)}</b><small><span>Niveau ${E.ratingOf(p, s).toFixed(1).replace('.', ',')}</span></small><small>${E.prFmt(E.prOf(p, U.now()))}\u00a0PR</small>
      <p class="sq-mut"><span>${plur(p.stats.cups || 0, 'cup')}</span><br><span>${plur(p.stats.wins || 0, 'victoire')}</span>${p.rookie ? '<br><span>Recrue gratuite : remplace-la dès que tu as mieux.</span>' : ''}</p></div></div>
      <div class="sq-sbtns col"><button class="sq-btn gold" data-sqp="sheet" data-pid="${pid}">Voir sa fiche<small>Entraînement, évolution</small></button><button class="sq-btn" data-sqp="bench" data-pid="${pid}">${p.rookie ? 'Retirer de l\'équipe' : 'Mettre en réserve'}</button>${p.card > 0 ? sellBtns(p.card, E.playerOvr(p), E.prOf(p, U.now())) : ''}<button class="sq-btn" data-sq="sheetx">Fermer</button></div>`);
  }
  function benchSheet(card) {
    const s = S(), b = (s.bench || []).find(p => p.card === card); if (!b) return;
    const d = cardData(E.ensureTraits(b)), g = E.gameOf(b.founder ? game : d.game), t = teamOf(s, g.id);
    const can = d.coach || E.freeSlot(s, t) >= 0 || pickSlot !== null;
    sheet(`<div class="sq-buy">${K.card(d, { w: 150, fx: true })}<div><b>${esc(d.name)}</b><small><span>${g.emoji} ${esc(g.name)}</span> · <span>${esc(E.roleOf(d.coach ? 'coach' : d.role).name)}</span></small><p class="sq-mut">${d.coach ? `<span>Coach : +${String(E.coachLevel({ ovr: d.ovr })).replace('.', ',')} niveau pour tout le roster ${esc(g.name)}.</span>` : b.founder ? '<span>Le fondateur peut jouer à tous les jeux.</span>' : `<span>Joue seulement à ${esc(g.name)}.</span>`}</p></div></div>
      <div class="sq-sbtns col"><button class="sq-btn gold" data-sqb="${can ? 'place' : 'swap'}" data-card="${card}">${d.coach ? 'Nommer coach' : can ? `Placer dans ${esc(g.name)}` : 'Remplacer un joueur'}</button>${card > 0 ? sellBtns(card, d.ovr, E.prOf(b, U.now())) : ''}<button class="sq-btn" data-sq="sheetx">Fermer</button></div>`);
  }
  // Vendre : mise en vente entre membres (prix libre) ou revente au jeu (50 % du prix)
  const sellBtns = (card, ovr, pr) => `<button class="sq-btn" data-sqsell="${card}" data-ovr="${ovr}">Vendre au mercato</button><button class="sq-btn" data-sqrel="${card}">Vente rapide (+${E.usd(Math.floor(E.playerValue(ovr, pr) / 2))})</button>`;
  function sellSheet(card, ovr) {
    const s = S(), b = (s.bench || []).find(p => p.card === card) || s.players.find(p => p.card === card);
    const c = market && market.find(x => x.id === card), pr = b && b.cups ? E.prOf(b, U.now()) : c ? c.pr || 0 : 0, base = E.playerValue(ovr, pr, c && c.price);
    const d = b ? cardData(b) : { ...c };
    sheet(`<div class="sq-buy">${K.card(d, { w: 140, fx: true })}<div><b>${esc(d.name)}</b><small>Mise en vente</small>
      <label class="sq-pricein"><span>Prix ($)</span><input type="number" id="sq-sellp" min="1" value="${c && c.list_price ? c.list_price : Math.round(base * 1.5)}"></label></div></div>
      <p class="sq-mut sq-sellp"><span>Valeur : <b>${E.usd(base)}</b>${pr ? ` avec ses ${E.prFmt(pr)} PR` : ''}.</span> <span>L'acheteur garde son PR.</span> <span>Tu touches le prix moins 5 % quand un membre l'achète.</span> <span>En vente, il quitte son équipe.</span></p>
      <div class="sq-sbtns col"><button class="sq-btn gold" data-sqlist="${card}">Mettre en vente</button><button class="sq-btn" data-sq="sheetx">Annuler</button></div>`);
  }
  function saleSheet(card) {
    const c = market && market.find(x => x.id === card); if (!c) return;
    sheet(`<div class="sq-buy">${K.card(c, { w: 140, fx: true })}<div><b>${esc(c.name)}</b><small>En vente : ${E.usd(c.list_price)}</small>
      <label class="sq-pricein"><span>Nouveau prix ($)</span><input type="number" id="sq-sellp" min="1" value="${c.list_price}"></label></div></div>
      <div class="sq-sbtns col"><button class="sq-btn gold" data-sqlist="${card}">Changer le prix</button><button class="sq-btn" data-squnlist="${card}">Retirer de la vente</button><button class="sq-btn" data-sq="sheetx">Fermer</button></div>`);
  }
  // Total de la vente en lot : 50 % de la valeur de chaque joueur coché
  const sellLabel = s => `Vendre ${pick.size} · +${E.usd([...pick].reduce((n, id) => { const q = (s.bench || []).find(p => p.card === id); return n + (q ? Math.floor(E.playerValue(q.ovr, E.prOf(q, U.now())) / 2) : 0); }, 0))}`;
  // Tri de la réserve : cocher plusieurs joueurs (ou les doublons, les petites notes) et les vendre d'un coup
  function pickAct(k, btn) {
    const s = S();
    const vis = () => benchOf(s).map(p => ({ ...cardData(p), p })).filter(x => !x.p.founder && (!onlyGame || x.game === game) && (rar === 'all' || K.tierOf(x.ovr, false) === rar));
    if (k === 'start') pick = new Set();
    else if (k === 'cancel') pick = null;
    else if (k === 'none') pick.clear();
    else if (k === 'all') vis().forEach(x => pick.add(x.p.card));
    else if (k === 'low') vis().filter(x => x.ovr < 75).forEach(x => pick.add(x.p.card));
    else if (k === 'dups') {
      // Doublons : on garde le meilleur exemplaire de chaque pro (tous jeux, tous filtres), le reste est coché
      const best = new Map();
      for (const x of benchOf(s).filter(p => !p.founder)) { const key = `${x.game}|${x.name}`, o = best.get(key); if (!o || x.ovr > o.ovr) best.set(key, x); }
      for (const x of benchOf(s).filter(p => !p.founder)) if (best.get(`${x.game}|${x.name}`) !== x) pick.add(x.card);
      if (!pick.size) U.soft('Aucun doublon dans ta réserve.');
    } else if (k === 'sell') {
      if (!pick.size) return;
      if (!btn.classList.contains('sure')) { btn.classList.add('sure'); btn.textContent = pick.size > 1 ? `Sûr ? ${pick.size} joueurs disparaissent` : 'Sûr ? 1 joueur disparaît'; return; }
      const cards = [...pick]; pick = null;
      return mk({ type: 'releasemany', cards }, true);
    }
    U.S('tap'); if (k === 'cancel') return leaveAll(); renderSide();
  }
  async function mk(a, msg) {
    if (busy) return; busy = true;
    const r = await U.marketCall(a);
    busy = false;
    if (r) { market = r.market?.cards || market; marketAt = Date.now(); U.track('sq_' + a.type, {}); if (msg) U.S('buy'); render(); }
  }
  function onClick(e) {
    const t = e.target.closest('[data-sq],[data-sqgame],[data-sqside],[data-sqbuy],[data-sqp],[data-sqb],[data-sqsell],[data-sqrel],[data-sqlist],[data-squnlist],[data-sqsale],[data-sqpick],[data-sqpk],[data-sqfill],[data-sqf],[data-alb],[data-albf],[data-albbuy],[data-slot],[data-drag]');
    if (!t || dragged) return;
    const d = t.dataset;
    if (d.sq === 'close') return full() ? leaveAll() : close();
    if (d.sq === 'sheetx') return hideSheet();
    if (d.sq === 'help') return sheet(`<div class="sq-helpbox"><b>Comment ça marche</b><ul><li><span>Chaque pays a un roster par jeu, avec le nombre de places du vrai format (Turbo Ball : 3, Bomb Squad : 5…), plus un coach.</span></li><li><span>Un joueur ne joue qu'à son jeu.</span></li><li><span>Alchimie (un petit plus, la note et le matériel comptent davantage) : d'abord des rôles variés avec un IGL, puis les liens du terrain (vert = même pays, orange = même région). Un coach du même pays ajoute de l'alchimie, et sa note donne du niveau en cup.</span></li><li><span>Glisse une carte sur une place : l'alchimie s'affiche avant de lâcher.</span></li></ul><div class="sq-sbtns"><button class="sq-btn gold" data-sq="sheetx">Compris</button></div></div>`);
    if (d.sq === 'room') { hideSheet(); return U.openPanel('room', Number(d.arg)); }
    if (d.sq === 'packs') { hideSheet(); return U.openPanel('shop', 'packs'); } // par-dessus : en fermant, on retrouve son équipe
    if (d.sq === 'filters') return filterSheet();
    if (d.sqf) {
      const [k, v] = d.sqf.split(':'); U.S('tap');
      if (k === 'alb') { albF = 'all'; albQ = albNat = albRole = ''; root.querySelector('#sq-side').dataset.view = ''; return renderSide(); }
      if (k === 'raz') { rar = 'all'; sort = 'ovr'; onlyGame = true; return renderSide(); }
      if (k === 'only') onlyGame = v === '1'; else if (k === 'rar') rar = v; else sort = v;
      renderSide(); return filterSheet();
    }
    if (d.albf) { albF = d.albf; U.S('tap'); albList(true); const f = root.querySelector('#alb-f'), on = f && f.querySelector('.on'); if (on) f.scrollLeft = on.offsetLeft - f.offsetLeft - (f.clientWidth - on.offsetWidth) / 2; return; } // le filtre choisi reste visible en entier
    if (d.alb) { U.S('tap'); return proSheet(Number(d.alb)); }
    if (d.albbuy) { hideSheet(); return loadMarket(true).then(() => buy(Number(d.albbuy))); }
    if (d.sqpick) { // la carte touchée change seule : pas besoin de redessiner toute la réserve
      const id = Number(d.sqpick), on = !pick.has(id), go = root.querySelector('[data-sqpk="sell"]');
      if (on) pick.add(id); else pick.delete(id);
      t.classList.toggle('on', on); t.querySelector('.sq-check').textContent = on ? '✓' : ''; U.S('tap');
      go.textContent = sellLabel(S()); go.classList.remove('sure'); go.classList.toggle('off', !pick.size);
      return;
    }
    if (d.sqpk) return pickAct(d.sqpk, t);
    if (d.sqgame) { if (game !== d.sqgame) albQ = albNat = albRole = ''; game = d.sqgame; pickSlot = swap = null; albBad = false; U.S('tap'); return render(); }
    if (d.sqside) {
      const was = full(), sw = swap; pick = swap = null; hideSheet(); side = d.sqside; albBad = false; U.S('tap');
      if (side === 'all') U.track('album', { g: game }); else if (side !== 'club') loadMarket();
      renderSide(); if (sw || (was && !full())) renderPitch(); // le terrain revient
      return;
    }
    if (d.sqsell) { if (!market) loadMarket(); return sellSheet(Number(d.sqsell), Number(d.ovr)); }
    if (d.sqrel) { if (!t.classList.contains('sure')) { t.classList.add('sure'); t.textContent = 'Sûr ? Touche encore'; return; } hideSheet(); return mk({ type: 'release', card: Number(d.sqrel) }, true); }
    if (d.sqlist) { const v = Number(root.querySelector('#sq-sellp')?.value); hideSheet(); return mk({ type: 'list', card: Number(d.sqlist), price: v }, true).then(() => { side = 'sales'; renderSide(); }); }
    if (d.squnlist) { hideSheet(); return mk({ type: 'list', card: Number(d.squnlist), price: 0 }); }
    if (d.sqsale) return saleSheet(Number(d.sqsale));
    if (d.sqbuy) return buy(Number(d.sqbuy), pickSlot);
    if (d.sqfill) return fillTeam();
    if (d.sqp === 'sheet') { hideSheet(); return U.openPanel('player', Number(d.pid)); }
    if (d.sqp === 'bench') { hideSheet(); return toBench(Number(d.pid)); }
    if (d.sq === 'noswap') { swap = null; return renderPitch(); }
    if (d.sqb === 'swap') { // la carte peut venir d'un autre jeu (filtre « Tous les jeux ») : on va sur son équipe
      const id = Number(d.card), b = (S().bench || []).find(p => p.card === id); hideSheet(); if (!b) return;
      swap = id; pick = null; side = 'club'; if (!b.founder && b.game) game = b.game; U.S('tap'); render(); root.scrollTop = 0; return;
    }
    if (d.sqb === 'open') return benchSheet(Number(d.card));
    if (d.sqb === 'place') { hideSheet(); const c = Number(d.card), sl = pickSlot; pickSlot = null; if (full()) side = 'club'; return placeBench(c, typeof sl === 'number' ? sl : undefined); }
    if (d.drag === 'p' && swap) { const p = U.V.state.players[Number(d.pid)], c = swap; swap = null; return p ? placeBench(c, p.slot) : renderPitch(); }
    if (d.drag === 'p') return playerSheet(Number(d.pid));
    if (d.drag === 'coach') { const s = S(), tt = teamOf(s, game); return confirmSheet(`<div class="sq-buy">${K.card(cardData(s.teams[tt].coach), { w: 150, fx: true })}<div><b>${esc(s.teams[tt].coach.name)}</b><small>Coach</small></div></div>`, 'Mettre en réserve', true).then(ok => { if (ok && U.quick({ type: 'uncoach', team: tt })) render(); }); }
    if (d.drag === 'b') { if (typeof pickSlot === 'number') { const sl = pickSlot; pickSlot = null; return placeBench(Number(d.card), sl); } return benchSheet(Number(d.card)); }
    if (d.drag === 'm') return buy(Number(d.card), pickSlot);
    if (d.slot !== undefined && t.classList.contains('free')) { const k = d.slot === 'coach' ? 'coach' : Number(d.slot); pickSlot = pickSlot === k ? null : k; if (pickSlot !== null) { onlyGame = true; side = 'club'; } renderPitch(); renderSide(); U.S('tap'); root.querySelector('#sq-side')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  }

  // ── Glisser-déposer (souris et doigt) ─────────────────────────────────────────
  // Au doigt, on écoute l'élément touché lui-même : un geste reste attaché à lui jusqu'au bout, même quand le terrain se
  // redessine et que cet élément a quitté la page (sur iPhone, plus rien n'arrive alors à window).
  let drag = null, dragged = false;
  const haptic = k => { try { window.K13Native?.haptic?.(k); } catch { /* */ } };
  const listIsRow = () => getComputedStyle(root.querySelector('#sq-list')).gridAutoFlow.startsWith('column');
  function begin(el, x, y, touch) {
    drag = { el, kind: el.dataset.drag, pid: el.dataset.pid !== undefined ? Number(el.dataset.pid) : null, card: el.dataset.card !== undefined ? Number(el.dataset.card) : null, x, y, cx: x, cy: y, on: false, over: null, touch };
    dragged = false;
  }
  function onDown(e) { // souris et stylet
    const el = e.target.closest('[data-drag]');
    if (!el || e.button > 0 || e.pointerType === 'touch') return;
    cleanup(); begin(el, e.clientX, e.clientY, false);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }
  function onTouch(e) {
    const el = e.target.closest('[data-drag]');
    if (drag && drag.on) { e.preventDefault(); return; } // un 2e doigt ne change rien
    cleanup();
    if (!el || e.touches.length > 1) return;
    const t = e.changedTouches[0], node = e.target; begin(el, t.clientX, t.clientY, true);
    drag.node = node; drag.tid = t.identifier;
    // Appui un peu long : la carte se décolle, on peut alors aller dans tous les sens
    drag.hold = setTimeout(() => { if (drag && !drag.on) { lift(); move(drag.cx, drag.cy); } }, 230);
    node.addEventListener('touchmove', onTouchMove, { passive: false }); node.addEventListener('touchend', onTouchEnd, { passive: false }); node.addEventListener('touchcancel', onCancel);
  }
  const mine = e => [...e.changedTouches].find(t => t.identifier === drag.tid);
  function onTouchMove(e) {
    const t = drag && mine(e); if (!t) return;
    if (!drag.on) {
      const dx = Math.abs(t.clientX - drag.x), dy = Math.abs(t.clientY - drag.y);
      if (Math.hypot(dx, dy) < 8) return;
      // Dans la réserve, le geste dans le sens de la liste la fait défiler ; l'autre sens (ou l'appui long) prend la carte
      if (drag.kind !== 'p' && drag.kind !== 'coach' && (listIsRow() ? dx > dy : dy > dx * 1.3)) return cleanup();
      lift();
    }
    if (e.cancelable) e.preventDefault();
    if (Math.hypot(t.clientX - drag.x, t.clientY - drag.y) >= 8) drag.moved = true;
    move(t.clientX, t.clientY);
  }
  function onTouchEnd(e) {
    if (!drag || !mine(e)) return;
    if (drag.on && drag.moved) { if (e.cancelable) e.preventDefault(); return onUp(); } // pas de clic derrière
    cleanup(); // simple toucher, même lent : la fiche s'ouvre (le clic arrive juste après)
  }
  function onCancel() { const on = drag && drag.on; cleanup(); if (on) render(); } // appel, geste du système : rien n'est posé
  function itemOf(dd) {
    const s = U.V.state;
    if (dd.kind === 'p') return s.players[dd.pid];
    if (dd.kind === 'b') return (s.bench || []).find(p => p.card === dd.card);
    if (dd.kind === 'm') { const c = (market || []).find(x => x.id === dd.card); return c && { ...E.newPlayer(0, 0, c.name), ...c, ...E.cardTraits(c), card: c.id, ovr: c.ovr, talent: E.cardTalent(c.ovr), stats: { cups: 0, wins: 0, top10: 0, best: null, peakPR: 0 }, id: -1 }; }
    if (dd.kind === 'coach') return s.teams[teamOf(s, game)].coach;
    return null;
  }
  function onMove(e) {
    if (!drag) return;
    if (!drag.on) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return; lift(); }
    e.preventDefault(); move(e.clientX, e.clientY);
  }
  // La carte se décolle
  function lift() {
    clearTimeout(drag.hold); drag.on = true; dragged = true;
    const it = itemOf(drag); drag.item = it ? E.ensureTraits({ ...it }) : null;
    const g = root.querySelector('#sq-ghost');
    g.innerHTML = drag.el.outerHTML; g.classList.remove('hidden');
    drag.el.classList.add('dragging');
    root.classList.add('dragging');
    mark(true); U.S('tap'); haptic('medium');
    if (drag.touch) requestAnimationFrame(edge);
  }
  function move(x, y) {
    drag.cx = x; drag.cy = y;
    root.querySelector('#sq-ghost').style.transform = `translate(${x}px, ${y}px) translate(-50%, -60%) rotate(${Math.max(-8, Math.min(8, (x - drag.x) / 30))}deg)`;
    const over = target(x, y);
    if (over !== drag.over) { drag.over = over; hover(over); if (over !== null && validSlot(over)) haptic('tick'); }
  }
  // Ce qu'il y a sous le doigt ; sur le terrain, la place la plus proche suffit (pas besoin de viser juste)
  function target(x, y) {
    const under = document.elementFromPoint(x, y), slot = under && under.closest('[data-slot]');
    if (slot) return slot.dataset.slot;
    if (under && under.closest('#sq-side')) return 'side';
    if (!under || !under.closest('#sq-pitch')) return null;
    let best = null, d = Infinity;
    root.querySelectorAll('#sq-pitch [data-slot]').forEach(e => { const r = e.getBoundingClientRect(), q = Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y); if (q < r.width * 1.1 && q < d) { d = q; best = e.dataset.slot; } });
    return best;
  }
  // Petit écran : près du haut ou du bas, la page avance toute seule
  function edge() {
    if (!drag || !drag.on) return;
    const b = root.getBoundingClientRect(), v = drag.cy < b.top + 70 ? -7 : drag.cy > b.bottom - 60 ? 7 : 0;
    if (v && root.scrollHeight > root.clientHeight + 4) { const y0 = root.scrollTop; root.scrollTop += v; if (root.scrollTop !== y0) move(drag.cx, drag.cy); }
    requestAnimationFrame(edge);
  }
  // Places où l'on peut lâcher
  function validSlot(over) {
    if (!drag || !drag.item) return false;
    const it = drag.item, coach = it.role === 'coach';
    if (over === 'side') return drag.kind === 'p' || drag.kind === 'coach';
    if (over === 'coach') return coach && (it.game || 'dropzone') === game && drag.kind !== 'coach';
    if (over === null || over === undefined) return false;
    return !coach && ((it.game || 'dropzone') === game || !!it.founder);
  }
  function mark(on) { root.querySelectorAll('[data-slot]').forEach(el => el.classList.toggle('can', on && validSlot(el.dataset.slot))); root.querySelector('#sq-side').classList.toggle('can', on && validSlot('side')); }
  // Aperçu : l'alchimie si on lâchait ici
  function hover(over) {
    root.querySelectorAll('.sq-slot.over').forEach(el => el.classList.remove('over'));
    root.querySelector('#sq-side').classList.remove('over');
    const own = drag.kind === 'p' && drag.item && String(drag.item.slot) === over; // sur sa propre place : rien à montrer
    if (!over || own || !validSlot(over)) { if (drag.pv) { drag.pv = false; renderPitchKeep(); } return; }
    drag.pv = true;
    if (over === 'side') { root.querySelector('#sq-side').classList.add('over'); return renderPitchKeep(previewOut()); }
    root.querySelector(`[data-slot="${over}"]`)?.classList.add('over');
    renderPitchKeep(previewIn(over));
  }
  function previewIn(over) {
    const s = U.V.state, t = teamOf(s, game), it = drag.item;
    let ps = players(s, t).map(p => ({ ...p }));
    if (over === 'coach') return { players: ps, coach: it };
    const slot = Number(over);
    if (drag.kind === 'p') { const me = ps.find(p => p.id === it.id), o = ps.find(p => p.slot === slot && p.id !== it.id); if (o) o.slot = me.slot; me.slot = slot; }
    else { ps = ps.filter(p => p.slot !== slot); ps.push({ ...it, slot, game }); }
    return { players: ps };
  }
  function previewOut() {
    const s = U.V.state, t = teamOf(s, game);
    if (drag.kind === 'coach') return { players: players(s, t), coach: null };
    return { players: players(s, t).filter(p => p.id !== drag.item.id) };
  }
  // Re-dessine le terrain sans perdre la carte qu'on glisse
  function renderPitchKeep(pv) {
    renderPitch(pv || undefined);
    const over = drag && drag.over;
    if (over && over !== 'side') root.querySelector(`[data-slot="${over}"]`)?.classList.add('over');
    mark(true);
    if (drag && drag.kind === 'p') root.querySelector(`[data-pid="${drag.pid}"]`)?.classList.add('dragging');
  }
  function onUp() {
    const dd = drag; cleanup();
    if (!dd || !dd.on) return;
    if (late) { late = false; renderGames(); renderSide(); }
    setTimeout(() => { dragged = false; }, 0);
    const over = dd.over;
    renderPitch();
    if (!over || !(() => { drag = dd; const v = validSlot(over); drag = null; return v; })()) { if (over && over !== 'side') U.soft(dd.item && dd.item.role === 'coach' ? 'Un coach va sur la place de coach.' : `Ce joueur ne joue pas à ${E.gameOf(game).name}.`); return; }
    if (over === 'side') return dd.kind === 'coach' ? (U.quick({ type: 'uncoach', team: teamOf(U.V.state, game) }), render()) : toBench(dd.pid);
    if (dd.kind === 'p') return dd.item && dd.item.slot === Number(over) ? undefined : moveSlot(dd.pid, Number(over));
    if (dd.kind === 'b') return over === 'coach' ? setCoach(dd.card) : placeBench(dd.card, Number(over));
    if (dd.kind === 'm') return buy(dd.card, over === 'coach' ? undefined : Number(over));
  }
  function cleanup() {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    if (drag) { clearTimeout(drag.hold); const n = drag.node; if (n) { n.removeEventListener('touchmove', onTouchMove); n.removeEventListener('touchend', onTouchEnd); n.removeEventListener('touchcancel', onCancel); } if (drag.touch && drag.on) setTimeout(() => { dragged = false; }, 0); }
    if (root) { root.querySelector('#sq-ghost').classList.add('hidden'); root.classList.remove('dragging'); root.querySelectorAll('.dragging,.can,.over').forEach(el => el.classList.remove('dragging', 'can', 'over')); }
    drag = null;
    if (late) setTimeout(() => { if (late && !drag) { late = false; render(); } }, 350); // mise à jour arrivée pendant le geste
  }

  function leaveAll() { pick = swap = null; side = 'club'; renderSide(); renderPitch(); }
  window.addEventListener('resize', () => { if (isOpen()) { root.classList.toggle('all', full()); renderPitch(); } });
  window.K13Squad = { init(bridge) { U = bridge; }, open, close, back() { const sh = root && root.querySelector('#sq-sheet'); if (sh && !sh.classList.contains('hidden')) { const no = sh.querySelector('[data-sqc="0"]'); if (no) no.click(); else hideSheet(); } else if (pick || swap || full()) leaveAll(); else close(); }, render: () => isOpen() && !U.covered && render(), isOpen, // recouvert par une fenêtre : redessiné quand elle se ferme
    marketChanged(cards) { market = cards; marketAt = Date.now(); } };
})();
