/**
 * K13 Tycoon : moteur du jeu (partagé entre le site et le serveur, le serveur fait foi).
 * Tu gères un joueur pro dans les locaux K13 :
 *  - La chambre du joueur (pièce principale) : son setup (chaise, souris, écran, PC…). Chaque objet monte son niveau de jeu.
 *  - Les locaux (étages façon Idle Miner) : stream, clips, coaching… produisent des pièces 🪙, avec managers et paliers.
 *  - La salle d'entraînement : monte aussi le niveau de jeu.
 *  - Les cash cups : avec des tickets (1 toutes les 30 min), le joueur joue et gagne du PR et de vrais earnings
 *    réalistes. Le PR ne compte que les cups des 28 derniers jours (il peut donc baisser), plafonné à 200 000.
 *  - La Hype ⚡ (activité réelle sur K13 sur 7 jours) : un simple bonus.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TycoonEngine = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── Les locaux (production de pièces) ─────────────────────────────────────────
  const ROOMS = [
    { id: 'stream', name: 'Studio stream', emoji: '📺', cost: 4, r: 1.07, rev: 1, time: 1.5, mgr: 600, mgrName: 'Lucas, modo Twitch' },
    { id: 'clips', name: 'Studio clips', emoji: '📱', cost: 60, r: 1.15, rev: 60, time: 3, mgr: 8000, mgrName: 'Inès, monteuse' },
    { id: 'coaching', name: 'Salle de coaching', emoji: '🎯', cost: 720, r: 1.14, rev: 540, time: 6, mgr: 6e4, mgrName: 'Karim, coach' },
    { id: 'youtube', name: 'Studio YouTube', emoji: '🎬', cost: 8640, r: 1.13, rev: 4320, time: 12, mgr: 4e5, mgrName: 'Léa, réalisatrice' },
    { id: 'merch', name: 'Boutique merch', emoji: '👕', cost: 103680, r: 1.12, rev: 51840, time: 24, mgr: 1.5e6, mgrName: 'Hugo, vendeur' },
    { id: 'spons', name: 'Bureau sponsors', emoji: '🤝', cost: 1.24416e6, r: 1.11, rev: 622080, time: 96, mgr: 1.2e7, mgrName: 'Sarah, partenariats' },
    { id: 'lan', name: 'Salle LAN', emoji: '🖥️', cost: 1.492992e7, r: 1.10, rev: 7.46496e6, time: 384, mgr: 1.3e8, mgrName: 'Théo, organisateur' },
    { id: 'agence', name: 'Agence esport', emoji: '🏢', cost: 1.7915904e8, r: 1.09, rev: 8.957952e7, time: 1536, mgr: 6e8, mgrName: 'Nora, directrice' },
  ];
  const SPEED_AT = [25, 50, 100, 200];
  const PROFIT_AT = [300, 400, 500, 600, 700, 800, 900, 1000];
  const ALL_AT = [25, 50, 100, 200, 300];
  const MAX_LEVEL = 1000;
  const FURNI_AT = [1, 10, 25, 50, 100, 150, 200, 300, 400, 600, 800, 1000]; // le local se remplit à ces niveaux
  const SHIFT_MS = 10e3;
  const ABILITY = { x: 3, ms: 5 * 60e3, cooldown: 60 * 60e3 };

  // ── La chambre du joueur : le setup (niveau 0 → 10) ───────────────────────────
  const SETUP = [
    { id: 'chair', name: 'Chaise', emoji: '🪑', base: 40, w: 1.0, tiers: ['Tabouret', 'Chaise de bureau', 'Chaise gaming', 'Chaise gaming RGB', 'Fauteuil pro'] },
    { id: 'mouse', name: 'Souris', emoji: '🖱️', base: 80, w: 1.4, tiers: ['Souris basique', 'Souris gaming', 'Souris légère', 'Souris pro 8 kHz'] },
    { id: 'keyboard', name: 'Clavier', emoji: '⌨️', base: 150, w: 1.2, tiers: ['Clavier de bureau', 'Clavier méca', 'Clavier 60 %', 'Clavier analogique'] },
    { id: 'headset', name: 'Casque', emoji: '🎧', base: 300, w: 1.1, tiers: ['Écouteurs', 'Casque gaming', 'Casque 7.1', 'Intras pro'] },
    { id: 'screen', name: 'Écran', emoji: '🖥️', base: 700, w: 1.6, tiers: ['Écran 60 Hz', 'Écran 144 Hz', 'Écran 240 Hz', 'Écran 360 Hz', 'Écran 540 Hz'] },
    { id: 'pc', name: 'PC', emoji: '💻', base: 2000, w: 1.8, tiers: ['Vieux PC', 'PC gamer', 'PC haut de gamme', 'PC de compétition'] },
    { id: 'led', name: 'Ambiance', emoji: '💡', base: 500, w: 0.5, tiers: ['Lampe', 'Bandeau LED', 'LED RGB', 'Néon K13'] },
    { id: 'mic', name: 'Micro et cam', emoji: '🎙️', base: 1200, w: 0.4, tiers: ['Micro du casque', 'Micro USB', 'Micro + webcam', 'Micro studio + cam 4K'] },
  ];
  const SETUP_MAX = 10;
  const SETUP_GROWTH = 30;
  const setupCost = (item, lvl) => Math.round(item.base * Math.pow(SETUP_GROWTH, lvl)); // pour passer de lvl à lvl+1
  const setupTierName = (item, lvl) => item.tiers[Math.min(item.tiers.length - 1, Math.floor(lvl / (SETUP_MAX / item.tiers.length + 0.01)))];
  // Salle d'entraînement (niveau 0 → 100)
  const TRAIN = { base: 40, r: 1.38, max: 100 };
  const trainCost = lvl => Math.round(TRAIN.base * Math.pow(TRAIN.r, lvl));

  // ── Niveau du joueur (0 → 100) : setup (40) + entraînement (30) + expérience en cups (30, ça prend du temps) ──
  const SETUP_WMAX = SETUP.reduce((t, x) => t + x.w * SETUP_MAX, 0);
  function rating(s) {
    const setup = SETUP.reduce((t, x) => t + x.w * (s.setup[x.id] || 0), 0) / SETUP_WMAX * 40;
    const train = (s.train || 0) / TRAIN.max * 30;
    const exp = 30 * (1 - Math.exp(-(s.stats.cups || 0) / 500));
    return Math.round((setup + train + exp) * 10) / 10;
  }

  // ── Cash cups ──────────────────────────────────────────────────────────────────
  // prize : [place max, $] ; pr : [place max, PR] (comme les vrais tournois : seul le haut du classement gagne)
  const CUPS = [
    { id: 'd4', name: 'Cash Cup · Division 4', minPR: 0, diff: 18, players: 5000, prize: [[1, 250], [5, 100], [25, 40], [100, 15]], pr: [[1, 300], [10, 120], [50, 60], [200, 25], [1000, 8]] },
    { id: 'd3', name: 'Cash Cup · Division 3', minPR: 2500, diff: 38, players: 3000, prize: [[1, 600], [10, 200], [50, 60], [200, 20]], pr: [[1, 700], [10, 280], [50, 130], [300, 50], [1000, 15]] },
    { id: 'd2', name: 'Cash Cup · Division 2', minPR: 10000, diff: 56, players: 1500, prize: [[1, 1500], [10, 500], [50, 150], [300, 40]], pr: [[1, 1500], [10, 600], [50, 280], [300, 100], [1000, 30]] },
    { id: 'd1', name: 'Cash Cup · Division 1', minPR: 30000, diff: 72, players: 1000, prize: [[1, 3500], [10, 1000], [50, 300], [500, 60]], pr: [[1, 3000], [10, 1200], [50, 550], [300, 200], [1000, 60]] },
    { id: 'fncs', name: 'FNCS · Grande finale', minPR: 80000, diff: 88, players: 500, prize: [[1, 15000], [10, 4000], [50, 1000], [200, 250]], pr: [[1, 6000], [10, 2500], [50, 1100], [200, 400], [500, 120]] },
  ];
  const PR_MAX = 200000, PR_DAYS = 28;
  const TICKET_MS = 45 * 60e3, TICKET_MAX = 5;
  const lookup = (table, place) => { for (const [max, v] of table) if (place <= max) return v; return 0; };
  const cupFor = pr => [...CUPS].reverse().find(c => pr >= c.minPR);
  function prOf(s, now) {
    const from = now - PR_DAYS * 86400e3;
    return Math.min(PR_MAX, s.cups.filter(c => c.t >= from).reduce((t, c) => t + c.pr, 0));
  }
  // Tickets : 1 toutes les 30 min, 6 max en réserve
  function tickets(s, now) {
    const n = Math.min(TICKET_MAX, s.tickets + Math.floor((now - s.ticketAt) / TICKET_MS));
    return { n, next: n >= TICKET_MAX ? null : s.ticketAt + (Math.floor((now - s.ticketAt) / TICKET_MS) + 1) * TICKET_MS };
  }
  function syncTickets(s, now) {
    const k = Math.floor((now - s.ticketAt) / TICKET_MS);
    if (k > 0) { s.tickets = Math.min(TICKET_MAX, s.tickets + k); s.ticketAt += k * TICKET_MS; }
    if (s.tickets >= TICKET_MAX) s.ticketAt = Math.max(s.ticketAt, now - TICKET_MS + 1);
  }
  // Loi normale (Box-Muller) et sa fonction de répartition
  const gauss = rnd => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());
  const phi = z => 0.5 * (1 + Math.tanh(0.7978845608 * (z + 0.044715 * z * z * z)));
  // Une cup : la place dépend du niveau du joueur face au niveau du tournoi, avec du hasard (comme en vrai)
  function playCup(s, now, { rnd = Math.random, hypeBonus = 0 } = {}) {
    syncTickets(s, now);
    if (s.tickets < 1) fail('Plus de ticket : le prochain arrive bientôt.');
    const pr0 = prOf(s, now), cup = cupFor(pr0), R = rating(s);
    const z = (R - cup.diff) / 11 + gauss(rnd) * 0.9;
    const place = Math.max(1, Math.min(cup.players, Math.ceil(cup.players * (1 - phi(z)))));
    const prBase = lookup(cup.pr, place);
    const pr = Math.round(prBase * (1 + hypeBonus));
    const prize = lookup(cup.prize, place);
    s.tickets--; if (s.tickets === TICKET_MAX - 1) s.ticketAt = now;
    s.cups.push({ t: now, cup: cup.id, place, pr, prize });
    s.cups = s.cups.filter(c => c.t >= now - PR_DAYS * 86400e3);
    s.earnings += prize;
    s.stats.cups = (s.stats.cups || 0) + 1;
    if (place === 1) s.stats.wins = (s.stats.wins || 0) + 1;
    if (place <= 10) s.stats.top10 = (s.stats.top10 || 0) + 1;
    s.stats.best = Math.min(s.stats.best || Infinity, place);
    const pr1 = prOf(s, now);
    s.stats.peakPR = Math.max(s.stats.peakPR || 0, pr1);
    // Bonus de pièces selon la place (de 1 à 30 min de revenus)
    const minutes = place === 1 ? 30 : place <= 10 ? 15 : place <= 100 ? 6 : place <= 1000 ? 2 : 1;
    const coins = warp(s, minutes * 60, now, {});
    return { cup: cup.id, cupName: cup.name, players: cup.players, place, pr, prize, coins, prTotal: pr1, rating: R };
  }

  // ── État ───────────────────────────────────────────────────────────────────────
  const post = () => ({ lvl: 0, mgr: false, shift: 0, ab: 0, abReady: 0 });
  function create(now) {
    const s = {
      v: 4, coins: 0, gems: 0, earnedTotal: 0, earnings: 0,
      rooms: ROOMS.map(post), setup: Object.fromEntries(SETUP.map(x => [x.id, 0])), train: 0,
      cups: [], tickets: 3, ticketAt: now, stats: { cups: 0, wins: 0, top10: 0, best: null, peakPR: 0 },
      boostUntil: 0, last: now, missions: [], missionSeq: 0, missionsDone: 0, chestDay: '', rewards: [],
      cos: { owned: Object.values(DEFAULT_EQ), eq: { ...DEFAULT_EQ } },
      pass: { id: '', xp: 0, premium: false, free: [], prem: [] },
    };
    s.rooms[0].lvl = 1;
    fillMissions(s);
    return s;
  }
  const clone = s => JSON.parse(JSON.stringify(s));
  // Sauvegardes : à chaque mise à jour du jeu, on COMPLÈTE les parties existantes (nouveaux locaux, objets, stats…),
  // on ne les remet jamais à zéro. Ajouter un champ ici quand on en crée un nouveau.
  const VERSION = 4;
  function migrate(s, now) {
    const d = create(now);
    for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
    while (s.rooms.length < ROOMS.length) s.rooms.push(post());
    for (const r of s.rooms) for (const k of Object.keys(post())) if (r[k] === undefined) r[k] = post()[k];
    for (const x of SETUP) if (s.setup[x.id] === undefined) s.setup[x.id] = 0;
    for (const k of Object.keys(d.stats)) if (s.stats[k] === undefined) s.stats[k] = d.stats[k];
    for (const k of Object.keys(DEFAULT_EQ)) if (!s.cos.eq[k]) s.cos.eq[k] = DEFAULT_EQ[k];
    for (const id of Object.values(DEFAULT_EQ)) if (!s.cos.owned.includes(id)) s.cos.owned.push(id);
    s.missions = (s.missions || []).filter(m => m && m.kind); fillMissions(s);
    s.v = VERSION;
    return s;
  }

  // ── Production des locaux ───────────────────────────────────────────────────────
  const countAt = (n, list) => list.filter(x => n >= x).length;
  const cycle = (s, i) => ROOMS[i].time / Math.pow(2, countAt(s.rooms[i].lvl, SPEED_AT));
  function globalMult(s, mods = {}, t = 0) {
    const owned = s.rooms.filter(r => r.lvl > 0);
    const minL = owned.length === ROOMS.length ? Math.min(...s.rooms.map(r => r.lvl)) : 0;
    let m = Math.pow(3, countAt(minL, ALL_AT));
    m *= 1 + rating(s) / 100;              // un joueur fort attire plus de monde
    m *= 1 + (mods.hype || 0);
    if (mods.jersey) m *= 2;
    if (mods.grinder) m *= 1.25;
    if (t && s.boostUntil > t) m *= 2;
    return m;
  }
  const roomMult = (s, i) => Math.pow(2, countAt(s.rooms[i].lvl, PROFIT_AT));
  function payout(s, i, mods, t) { return ROOMS[i].rev * s.rooms[i].lvl * roomMult(s, i) * globalMult(s, mods, t); }
  function ratePerSec(s, i, mods, t) { return s.rooms[i].lvl ? payout(s, i, mods, t) / cycle(s, i) : 0; }
  function incomePerSec(s, mods, t, onlyManaged = false) {
    return s.rooms.reduce((a, r, i) => a + (r.lvl && (!onlyManaged || r.mgr) ? ratePerSec(s, i, mods, t) : 0), 0);
  }
  const working = (p, t) => p.lvl > 0 && (p.mgr || p.shift > t);

  function earn(s, amount) {
    if (!(amount > 0) || !Number.isFinite(amount)) return;
    s.coins += amount; s.earnedTotal += amount;
  }
  // Le temps passe : chaque local produit pendant qu'il travaille (hors ligne : plafond)
  function settle(s, now, mods = {}) {
    const cap = (mods.offlineHours || 6) * 3600e3;
    const end = Math.min(now, s.last + cap);
    let gained = 0;
    if (end > s.last) {
      s.rooms.forEach((r, i) => {
        if (!r.lvl) return;
        const from = s.last, to = r.mgr ? end : Math.min(end, Math.max(from, r.shift));
        if (to <= from) return;
        // Découpe aux fins de coup de boost et de boost ×2
        const cuts = [to, ...[r.ab, s.boostUntil].filter(x => x > from && x < to)].sort((a, b) => a - b);
        let t = from;
        for (const c of cuts) {
          const mid = (t + c) / 2, x = r.ab > mid ? ABILITY.x : 1;
          const g = ratePerSec(s, i, mods, mid) * x * (c - t) / 1000;
          earn(s, g); gained += g; t = c;
        }
      });
    }
    syncTickets(s, now);
    s.last = Math.max(s.last, now);
    return gained;
  }

  // ── Achats ─────────────────────────────────────────────────────────────────────
  function cost(s, i, k = 1) { const b = ROOMS[i], n = s.rooms[i].lvl; return b.cost * Math.pow(b.r, n) * (Math.pow(b.r, k) - 1) / (b.r - 1); }
  function maxBuy(s, i) {
    const b = ROOMS[i], n = s.rooms[i].lvl;
    const k = Math.floor(Math.log(s.coins * (b.r - 1) / (b.cost * Math.pow(b.r, n)) + 1) / Math.log(b.r));
    return Math.max(0, Math.min(k, MAX_LEVEL - n));
  }
  const nextMilestone = n => [...SPEED_AT, ...PROFIT_AT].find(x => x > n) || null;
  const unlocked = (s, i) => i === 0 || s.rooms[i - 1].lvl > 0 || s.rooms[i].lvl > 0;
  const furniture = lvl => countAt(lvl, FURNI_AT);

  class GameError extends Error {}
  const fail = m => { throw new GameError(m); };
  const roomIdx = (s, x) => { const i = Number(x); if (!Number.isInteger(i) || !s.rooms[i]) fail('Local inconnu.'); return i; };

  function act(s, a, now) {
    switch (a.type) {
      case 'level': {
        const i = roomIdx(s, a.i);
        if (!unlocked(s, i)) fail('Ouvre d\'abord le local précédent.');
        const p = s.rooms[i];
        const k = a.k === 'max' ? maxBuy(s, i) : a.k === 'next' ? Math.max(1, (nextMilestone(p.lvl) || p.lvl + 1) - p.lvl) : Number(a.k);
        if (!Number.isInteger(k) || k < 1 || k > MAX_LEVEL) fail(a.k === 'max' ? 'Pas assez de pièces.' : 'Quantité invalide.');
        if (p.lvl + k > MAX_LEVEL) fail('Niveau maximum atteint.');
        const c = cost(s, i, k);
        if (c > s.coins * (1 + 1e-9)) fail('Pas assez de pièces.');
        s.coins = Math.max(0, s.coins - c);
        p.lvl += k;
        return { levels: k, lvl: p.lvl };
      }
      case 'run': {
        const i = roomIdx(s, a.i), p = s.rooms[i];
        if (!p.lvl) fail('Ouvre d\'abord ce local.');
        if (!p.mgr) p.shift = now + SHIFT_MS;
        return {};
      }
      case 'runall': { for (const p of s.rooms) if (p.lvl && !p.mgr) p.shift = now + SHIFT_MS; return {}; }
      case 'hire': {
        const i = roomIdx(s, a.i), p = s.rooms[i];
        if (!p.lvl) fail('Ouvre d\'abord ce local.');
        if (p.mgr) fail('Manager déjà recruté.');
        if (ROOMS[i].mgr > s.coins) fail('Pas assez de pièces.');
        s.coins -= ROOMS[i].mgr; p.mgr = true;
        return { hired: i };
      }
      case 'ability': {
        const i = roomIdx(s, a.i), p = s.rooms[i];
        if (!p.mgr) fail('Recrute d\'abord le manager.');
        if (p.abReady > now) fail('Coup de boost en recharge.');
        p.ab = now + ABILITY.ms; p.abReady = now + ABILITY.cooldown;
        return {};
      }
      case 'setup': {
        const item = SETUP.find(x => x.id === a.id);
        if (!item) fail('Objet inconnu.');
        const lvl = s.setup[item.id] || 0;
        if (lvl >= SETUP_MAX) fail('Déjà au top !');
        const c = setupCost(item, lvl);
        if (c > s.coins) fail('Pas assez de pièces.');
        s.coins -= c; s.setup[item.id] = lvl + 1;
        return { item: item.id, lvl: lvl + 1, name: setupTierName(item, lvl + 1) };
      }
      case 'train': {
        if ((s.train || 0) >= TRAIN.max) fail('Entraînement au maximum !');
        const c = trainCost(s.train || 0);
        if (c > s.coins) fail('Pas assez de pièces.');
        s.coins -= c; s.train = (s.train || 0) + 1;
        return { train: s.train };
      }
      case 'equip': {
        const c = COS_BY_ID[a.id];
        if (!c) fail('Skin inconnu.');
        if (!s.cos.owned.includes(c.id)) fail('Tu n\'as pas ce skin.');
        s.cos.eq[c.kind] = c.id;
        return { equipped: c.id };
      }
      default: fail('Action inconnue.');
    }
  }

  // ── Missions : toujours 3 objectifs ───────────────────────────────────────────
  function makeMission(s) {
    const seq = s.missionSeq++;
    const gems = [0, 1, 0, 1, 0, 2][seq % 6], warp = [3, 4, 5, 3, 6, 8][seq % 6];
    const kind = ['level', 'cups', 'setup', 'level', 'earn', 'top'][seq % 6];
    if (kind === 'cups') return { id: seq, kind, goal: (s.stats.cups || 0) + 3, warp, gems };
    if (kind === 'top') return { id: seq, kind: 'top', lim: s.stats.best && s.stats.best <= 100 ? 10 : 100, goal: 1, since: s.last, warp, gems };
    if (kind === 'setup') {
      const item = [...SETUP].sort((a, b) => setupCost(a, s.setup[a.id]) - setupCost(b, s.setup[b.id])).find(x => s.setup[x.id] < SETUP_MAX);
      if (item) return { id: seq, kind, item: item.id, goal: s.setup[item.id] + 1, warp, gems };
    }
    if (kind === 'level' || kind === 'setup') {
      const open = s.rooms.map((r, i) => ({ r, i })).filter(x => x.r.lvl > 0);
      const nextI = s.rooms.findIndex((r, i) => !r.lvl && unlocked(s, i));
      if (nextI > 0 && seq % 2 === 0) return { id: seq, kind: 'level', i: nextI, goal: 1, warp, gems };
      const pick = open[seq % open.length];
      const nb = nextMilestone(pick.r.lvl);
      return { id: seq, kind: 'level', i: pick.i, goal: nb && nb - pick.r.lvl <= 30 ? nb : pick.r.lvl + 10, warp, gems };
    }
    const goal = Math.max(200, Math.round(incomePerSec(s, {}, 0) * 1200));
    return { id: seq, kind: 'earn', goal, base: s.earnedTotal, warp, gems };
  }
  function fillMissions(s) { while (s.missions.length < 3) s.missions.push(makeMission(s)); }
  function missionProgress(s, m) {
    if (m.kind === 'level') return Math.min(m.goal, s.rooms[m.i]?.lvl || 0);
    if (m.kind === 'cups') return Math.min(m.goal, s.stats.cups || 0);
    if (m.kind === 'setup') return Math.min(m.goal, s.setup[m.item] || 0);
    if (m.kind === 'earn') return Math.min(m.goal, s.earnedTotal - m.base);
    if (m.kind === 'top') return s.cups.some(c => c.place <= m.lim && c.t >= (m.since || 0)) ? 1 : 0;
    return 0;
  }
  function missionLabel(m) {
    if (m.kind === 'level') return m.goal === 1 ? `Ouvre ${ROOMS[m.i].emoji} ${ROOMS[m.i].name}` : `Monte ${ROOMS[m.i].emoji} ${ROOMS[m.i].name} au niveau ${m.goal}`;
    if (m.kind === 'cups') return 'Joue 3 cash cups';
    if (m.kind === 'setup') { const it = SETUP.find(x => x.id === m.item); return `Améliore ${it.emoji} ${it.name.toLowerCase()} (niveau ${m.goal})`; }
    if (m.kind === 'top') return `Fais un top ${m.lim} en cash cup`;
    return `Gagne ${fmt(m.goal)} pièces`;
  }
  function claimMission(s, id, now, mods) {
    const idx = s.missions.findIndex(m => m.id === id);
    if (idx < 0) fail('Mission introuvable.');
    const m = s.missions[idx];
    if (missionProgress(s, m) < m.goal) fail('Mission pas encore terminée.');
    const gained = warp(s, m.warp * 60, now, mods);
    s.gems += m.gems;
    s.missions.splice(idx, 1); s.missionsDone++;
    fillMissions(s);
    return { warp: m.warp, gained, gems: m.gems };
  }
  function warp(s, seconds, now, mods) {
    const g = Math.max(incomePerSec(s, mods, now) * seconds, 30);
    earn(s, g);
    return g;
  }

  // ── Skins (cosmétiques uniquement) ───────────────────────────────────────────
  const COSMETICS = [
    { id: 'outfit:k13', kind: 'outfit', name: 'Hoodie K13', rarity: 'commun', src: 'base', colors: ['#1eaaa9', '#0d2b26'] },
    { id: 'outfit:nuit', kind: 'outfit', name: 'Nuit blanche', rarity: 'rare', src: 'shop', gems: 300, colors: ['#1f1b3a', '#7c3aed'] },
    { id: 'outfit:rouge', kind: 'outfit', name: 'Rush rouge', rarity: 'rare', src: 'shop', gems: 300, colors: ['#dc2626', '#1f2937'] },
    { id: 'outfit:camo', kind: 'outfit', name: 'Camo', rarity: 'rare', src: 'shop', gems: 400, colors: ['#4d7c0f', '#365314'] },
    { id: 'outfit:neige', kind: 'outfit', name: 'Neige', rarity: 'rare', src: 'shop', gems: 400, colors: ['#f8fafc', '#93c5fd'] },
    { id: 'outfit:cyber', kind: 'outfit', name: 'Cyber', rarity: 'épique', src: 'shop', gems: 800, colors: ['#ec4899', '#22d3ee'] },
    { id: 'outfit:or', kind: 'outfit', name: 'Or massif', rarity: 'légendaire', src: 'shop', gems: 1500, colors: ['#f59e0b', '#fde68a'] },
    { id: 'outfit:depart', kind: 'outfit', name: 'Rookie', rarity: 'rare', src: 'starter', colors: ['#f97316', '#111827'] },
    { id: 'outfit:streamer', kind: 'outfit', name: 'Streamer', rarity: 'rare', src: 'pass', colors: ['#9147ff', '#ffffff'] },
    { id: 'outfit:pro', kind: 'outfit', name: 'Joueur pro', rarity: 'épique', src: 'pass', colors: ['#0f172a', '#21d4c6'] },
    { id: 'outfit:capitaine', kind: 'outfit', name: 'Capitaine', rarity: 'légendaire', src: 'pr', colors: ['#ffffff', '#1eaaa9'] },
    { id: 'outfit:maillot', kind: 'outfit', name: 'Maillot officiel', rarity: 'exclusif', src: 'jersey', colors: ['#14532d', '#ffffff'] },
    { id: 'theme:base', kind: 'theme', name: 'Classique', rarity: 'commun', src: 'base', colors: ['#e2e8f0', '#1eaaa9'] },
    { id: 'theme:bois', kind: 'theme', name: 'Chalet', rarity: 'rare', src: 'shop', gems: 600, colors: ['#a16207', '#fef3c7'] },
    { id: 'theme:neon', kind: 'theme', name: 'Néon city', rarity: 'épique', src: 'shop', gems: 1000, colors: ['#111827', '#22d3ee'] },
    { id: 'theme:cyber', kind: 'theme', name: 'Cyber violet', rarity: 'épique', src: 'pass', colors: ['#2e1065', '#ec4899'] },
    { id: 'theme:or', kind: 'theme', name: 'Palace', rarity: 'légendaire', src: 'shop', gems: 2000, colors: ['#fef3c7', '#d97706'] },
    { id: 'theme:k13', kind: 'theme', name: 'K13 Turquoise', rarity: 'épique', src: 'pass', colors: ['#0d2b26', '#21d4c6'] },
    { id: 'neon:cyan', kind: 'neon', name: 'Cyan', rarity: 'commun', src: 'base', colors: ['#22d3ee'] },
    { id: 'neon:rose', kind: 'neon', name: 'Rose', rarity: 'commun', src: 'shop', gems: 150, colors: ['#f472b6'] },
    { id: 'neon:vert', kind: 'neon', name: 'Vert', rarity: 'commun', src: 'shop', gems: 150, colors: ['#4ade80'] },
    { id: 'neon:violet', kind: 'neon', name: 'Violet', rarity: 'rare', src: 'pass', colors: ['#a78bfa'] },
    { id: 'neon:orange', kind: 'neon', name: 'Orange', rarity: 'commun', src: 'shop', gems: 150, colors: ['#fb923c'] },
    { id: 'neon:rgb', kind: 'neon', name: 'RGB', rarity: 'légendaire', src: 'pass', colors: ['#ff0000', '#00ff00', '#0000ff'] },
    { id: 'mascot:none', kind: 'mascot', name: 'Aucune', rarity: 'commun', src: 'base', colors: [] },
    { id: 'mascot:chat', kind: 'mascot', name: 'Le chat', rarity: 'rare', src: 'shop', gems: 500, colors: ['#f97316'] },
    { id: 'mascot:robot', kind: 'mascot', name: 'Robot', rarity: 'épique', src: 'shop', gems: 900, colors: ['#94a3b8'] },
    { id: 'mascot:renard', kind: 'mascot', name: 'Renard', rarity: 'épique', src: 'pass', colors: ['#ea580c'] },
    { id: 'mascot:dragon', kind: 'mascot', name: 'Dragon', rarity: 'légendaire', src: 'pass', colors: ['#16a34a'] },
    { id: 'mascot:k13', kind: 'mascot', name: 'Mascotte K13', rarity: 'légendaire', src: 'pr', colors: ['#21d4c6'] },
  ];
  const COS_BY_ID = Object.fromEntries(COSMETICS.map(c => [c.id, c]));
  const DEFAULT_EQ = { outfit: 'outfit:k13', theme: 'theme:base', neon: 'neon:cyan', mascot: 'mascot:none' };
  function buyCosmetic(s, id) {
    const c = COS_BY_ID[id];
    if (!c || c.src !== 'shop') fail('Ce skin ne s\'achète pas.');
    if (s.cos.owned.includes(id)) fail('Tu l\'as déjà.');
    if (s.gems < c.gems) fail(`Il te faut ${c.gems} 💎.`);
    s.gems -= c.gems; s.cos.owned.push(id);
    return { bought: id };
  }
  function grantCosmetic(s, id) { if (COS_BY_ID[id] && !s.cos.owned.includes(id)) { s.cos.owned.push(id); return true; } return false; }
  function dailyShop(day) {
    const pool = COSMETICS.filter(c => c.src === 'shop');
    let h = 0; for (const ch of String(day)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const out = [];
    while (out.length < Math.min(4, pool.length)) { h = (h * 1103515245 + 12345) >>> 0; const c = pool[h % pool.length]; if (!out.includes(c.id)) out.push(c.id); }
    return out;
  }

  // ── Pass saison : 30 paliers (XP : cups, missions, Hype) ──────────────────────
  const PASS_TIERS = 30, PASS_XP = 1000;
  const PASS_REWARDS = Array.from({ length: PASS_TIERS }, (_, n) => {
    const t = n + 1;
    const free = t % 5 === 0 ? { gems: 50 } : t === 3 ? { cos: 'neon:violet' } : t === 12 ? { cos: 'outfit:streamer' } : t % 2 ? { warp: 30 } : null;
    const prem = { 1: { cos: 'outfit:pro' }, 4: { gems: 100 }, 6: { cos: 'mascot:renard' }, 9: { gems: 100 }, 10: { cos: 'theme:cyber' },
      14: { gems: 150 }, 15: { cos: 'neon:rgb' }, 18: { boost: 4 }, 20: { cos: 'theme:k13' }, 22: { gems: 150 }, 25: { boost: 24 },
      27: { gems: 200 }, 30: { cos: 'mascot:dragon' } }[t] || { warp: 60 };
    return { tier: t, free, prem };
  });
  function passTier(s) { return Math.min(PASS_TIERS, Math.floor((s.pass.xp || 0) / PASS_XP)); }
  function claimPass(s, tier, track, now, mods) {
    const r = PASS_REWARDS[tier - 1];
    if (!r) fail('Palier inconnu.');
    if (passTier(s) < tier) fail('Palier pas encore atteint.');
    if (track === 'prem' && !s.pass.premium) fail('Récompense du pass premium.');
    const list = track === 'prem' ? s.pass.prem : s.pass.free;
    const rw = track === 'prem' ? r.prem : r.free;
    if (!rw) fail('Rien à récupérer.');
    if (list.includes(tier)) fail('Déjà récupéré.');
    list.push(tier);
    if (rw.gems) s.gems += rw.gems;
    if (rw.cos) grantCosmetic(s, rw.cos);
    let gained = 0;
    if (rw.warp) gained = warp(s, rw.warp * 60, now, mods);
    if (rw.boost) s.boostUntil = Math.max(s.boostUntil, now) + rw.boost * 3600e3;
    return { reward: rw, gained };
  }

  // ── Nombres : pièces en K, M, B, T, puis aa… ; dollars et PR comme sur un tracker ──
  const SUF = ['', 'K', 'M', 'B', 'T'], A = 'abcdefghijklmnopqrstuvwxyz';
  const suffix = e => (e < SUF.length ? SUF[e] : A[Math.floor((e - SUF.length) / 26) % 26] + A[(e - SUF.length) % 26]);
  function fmt(n) {
    if (!Number.isFinite(n)) return '∞';
    if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1).replace('.', ',') : String(Math.floor(n));
    const e = Math.floor(Math.log10(n) / 3);
    return `${(n / Math.pow(1000, e)).toFixed(2).replace('.', ',')}${e < SUF.length ? ' ' : ''}${suffix(e)}`;
  }
  const usd = n => `$${Math.round(n).toLocaleString('en-US')}`;
  const prFmt = n => Math.round(n).toLocaleString('fr-FR');

  return {
    ROOMS, SETUP, SETUP_MAX, TRAIN, CUPS, PR_MAX, PR_DAYS, TICKET_MS, TICKET_MAX, SPEED_AT, PROFIT_AT, FURNI_AT, MAX_LEVEL, SHIFT_MS, ABILITY, GameError,
    VERSION, migrate, create, clone, settle, act, playCup, cupFor, prOf, tickets, syncTickets, rating, setupCost, setupTierName, trainCost,
    cost, maxBuy, nextMilestone, unlocked, furniture, cycle, payout, ratePerSec, incomePerSec, globalMult, working,
    fillMissions, missionProgress, missionLabel, claimMission, warp, earn,
    COSMETICS, COS_BY_ID, DEFAULT_EQ, buyCosmetic, grantCosmetic, dailyShop, PASS_TIERS, PASS_XP, PASS_REWARDS, passTier, claimPass,
    fmt, usd, prFmt,
  };
}));
