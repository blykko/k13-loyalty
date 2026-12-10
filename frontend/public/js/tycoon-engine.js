/**
 * K13 Tycoon : moteur du jeu (partagé entre le site et le serveur, le serveur fait foi).
 * Tu diriges ton orga K13, vue de dessus :
 *  - La salle de jeu : ton équipe de joueurs pros (jusqu'à 5). Chaque joueur a son setup, son entraînement,
 *    ses tickets de cash cup, son PR (façon Fortnite Tracker : 28 derniers jours, max 200 000, il peut baisser)
 *    et ses earnings réalistes.
 *  - Les pôles (stream, clips, coaching…) : ils produisent des pièces 🪙. Chacun a son staff (manager),
 *    ses équipements, et des paliers. Ouvrir un pôle agrandit le local.
 *  - La Hype ⚡ (activité réelle sur K13 sur 7 jours) : un simple bonus.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TycoonEngine = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── Les pôles (production de pièces) ──────────────────────────────────────────
  // gear : 3 équipements par pôle (niveau 0 → 5), chacun ×1,15 sur la production du pôle par niveau
  const ROOMS = [
    { id: 'stream', name: 'Studio stream', emoji: '📺', cost: 4, r: 1.07, rev: 1, time: 1, mgr: 150, mgrName: 'Lucas', mgrRole: 'Modo Twitch', color: '#8b5cf6', gear: ['Webcam', 'Micro', 'Éclairage'] },
    { id: 'clips', name: 'Studio clips', emoji: '📱', cost: 60, r: 1.15, rev: 60, time: 3, mgr: 3000, mgrName: 'Inès', mgrRole: 'Monteuse', color: '#ec4899', gear: ['Logiciel de montage', 'PC de montage', 'Tablette graphique'] },
    { id: 'coaching', name: 'Salle de coaching', emoji: '🎯', cost: 720, r: 1.14, rev: 540, time: 6, mgr: 4e4, mgrName: 'Karim', mgrRole: 'Coach', color: '#22c55e', gear: ['Tableau tactique', 'Écran géant', 'Canapé VOD'] },
    { id: 'youtube', name: 'Studio YouTube', emoji: '🎬', cost: 8640, r: 1.13, rev: 4320, time: 12, mgr: 3e5, mgrName: 'Léa', mgrRole: 'Réalisatrice', color: '#ef4444', gear: ['Caméra 4K', 'Softbox', 'Décor'] },
    { id: 'merch', name: 'Boutique merch', emoji: '👕', cost: 311040, r: 1.12, rev: 51840, time: 24, mgr: 1.5e6, mgrName: 'Hugo', mgrRole: 'Vendeur', color: '#f59e0b', gear: ['Portants', 'Imprimante DTF', 'Comptoir'] },
    { id: 'spons', name: 'Bureau sponsors', emoji: '🤝', cost: 1.24416e7, r: 1.11, rev: 622080, time: 96, mgr: 6e7, mgrName: 'Sarah', mgrRole: 'Partenariats', color: '#0ea5e9', gear: ['Bureau', 'Machine à café', 'Écran de présentation'] },
    { id: 'lan', name: 'Salle LAN', emoji: '🖥️', cost: 5.971968e8, r: 1.10, rev: 7.46496e6, time: 384, mgr: 2e9, mgrName: 'Théo', mgrRole: 'Organisateur', color: '#6366f1', gear: ['Rangées de PC', 'Scène', 'Gradins'] },
    { id: 'agence', name: 'Agence esport', emoji: '🏢', cost: 2.6873856e10, r: 1.09, rev: 8.957952e7, time: 1536, mgr: 6e10, mgrName: 'Nora', mgrRole: 'Directrice', color: '#14b8a6', gear: ['Open space', 'Salle de réunion', 'Mur des trophées'] },
  ];
  const SPEED_AT = [25, 50, 100, 200];
  const PROFIT_AT = [300, 400, 500, 600, 700, 800, 900, 1000];
  const ALL_AT = [25, 50, 100, 200, 300];
  const MAX_LEVEL = 1000;
  const FURNI_AT = [1, 10, 25, 50, 100, 150, 200, 300, 400, 600, 800, 1000]; // le pôle se remplit à ces niveaux
  const SHIFT_MS = 10e3;
  const ABILITY = { x: 3, ms: 5 * 60e3, cooldown: 60 * 60e3 };
  const GEAR_MAX = 5, GEAR_X = 1.15;
  const gearCost = (i, j, lvl) => ROOMS[i].cost * 2000 * Math.pow(10, j) * Math.pow(40, lvl);

  // ── Le setup d'un joueur (niveau 0 → 10 par objet) ────────────────────────────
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
  const TRAIN = { base: 40, r: 1.38, max: 100 };
  const trainCost = lvl => Math.round(TRAIN.base * Math.pow(TRAIN.r, lvl));

  // ── L'équipe : jusqu'à 5 joueurs ─────────────────────────────────────────────────
  const PLAYER_MAX = 5;
  // Recruter le joueur n : coût en pièces et nombre de pôles ouverts nécessaires ; talent de départ
  const RECRUIT = [
    { cost: 0, poles: 0, talent: 4 },
    { cost: 2e5, poles: 3, talent: 4 },
    { cost: 5e8, poles: 5, talent: 5 },
    { cost: 5e12, poles: 7, talent: 6 },
    { cost: 5e15, poles: 8, talent: 7 },
  ];
  const NAMES = ['Kazuo', 'Nyxen', 'Vlyn', 'Raffy', 'Tekko', 'Snowz', 'Mirox', 'Elyon', 'Zeyko', 'Jinx13', 'Ozark', 'Lunaa', 'Pyrok', 'Sk4ri', 'Draxx'];
  const SKINS = ['#f1c7a5', '#e0ac85', '#c68863', '#8d5a3b', '#5c3a24'];
  const HAIRS = ['#1f1611', '#4a2f1d', '#a0522d', '#e6c27a', '#111827', '#7c3aed'];
  const hash = str => { let h = 2166136261; for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
  function lookFor(seed) { const h = hash(seed); return { skin: h % SKINS.length, hair: (h >>> 3) % 4, hairColor: (h >>> 6) % HAIRS.length }; }
  function newPlayer(n, now, name) {
    return {
      id: n, name: name || NAMES[(hash(now) + n) % NAMES.length], look: lookFor(`${now}-${n}`), talent: RECRUIT[n].talent,
      setup: Object.fromEntries(SETUP.map(x => [x.id, 0])), train: 0,
      cups: [], tickets: TICKET_MAX, ticketAt: now, earnings: 0, stats: { cups: 0, wins: 0, top10: 0, best: null, peakPR: 0 },
    };
  }
  const recruitInfo = s => (s.players.length >= PLAYER_MAX ? null : RECRUIT[s.players.length]);
  const openPoles = s => s.rooms.filter(r => r.lvl > 0).length;

  // Niveau d'un joueur (0 → 100) : talent + setup (40) + entraînement (30) + expérience en cups (30, ça prend du temps)
  const SETUP_WMAX = SETUP.reduce((t, x) => t + x.w * SETUP_MAX, 0);
  function ratingOf(p) {
    const setup = SETUP.reduce((t, x) => t + x.w * (p.setup[x.id] || 0), 0) / SETUP_WMAX * 40;
    const train = (p.train || 0) / TRAIN.max * 30;
    const exp = 30 * (1 - Math.exp(-(p.stats.cups || 0) / 800));
    return Math.min(100, Math.round(((p.talent || 0) + setup + train + exp) * 10) / 10);
  }
  // Compatible : un joueur, ou toute l'équipe (meilleur joueur)
  const rating = x => (x.players ? Math.max(0, ...x.players.map(ratingOf)) : ratingOf(x));

  // ── Cash cups ──────────────────────────────────────────────────────────────────
  // prize : [place max, $] ; pr : [place max, PR] (comme les vrais tournois : seul le haut du classement gagne gros)
  const CUPS = [
    { id: 'd4', name: 'Cash Cup · Division 4', minPR: 0, diff: 18, players: 5000, prize: [[1, 250], [5, 100], [25, 40], [100, 15]], pr: [[1, 300], [10, 120], [50, 60], [200, 25], [1000, 8], [2500, 3], [5000, 1]] },
    { id: 'd3', name: 'Cash Cup · Division 3', minPR: 2500, diff: 38, players: 3000, prize: [[1, 600], [10, 200], [50, 60], [200, 20]], pr: [[1, 700], [10, 280], [50, 130], [300, 50], [1000, 15], [3000, 2]] },
    { id: 'd2', name: 'Cash Cup · Division 2', minPR: 10000, diff: 56, players: 1500, prize: [[1, 1500], [10, 500], [50, 150], [300, 40]], pr: [[1, 1500], [10, 600], [50, 280], [300, 100], [1000, 30]] },
    { id: 'd1', name: 'Cash Cup · Division 1', minPR: 30000, diff: 72, players: 1000, prize: [[1, 3500], [10, 1000], [50, 300], [500, 60]], pr: [[1, 3000], [10, 1200], [50, 550], [300, 200], [1000, 60]] },
    { id: 'fncs', name: 'FNCS · Grande finale', minPR: 80000, diff: 88, players: 500, prize: [[1, 15000], [10, 4000], [50, 1000], [200, 250]], pr: [[1, 6000], [10, 2500], [50, 1100], [200, 400], [500, 120]] },
  ];
  const PR_MAX = 200000, PR_DAYS = 28;
  const TICKET_MS = 45 * 60e3, TICKET_MAX = 5;
  const lookup = (table, place) => { for (const [max, v] of table) if (place <= max) return v; return 0; };
  const cupFor = pr => [...CUPS].reverse().find(c => pr >= c.minPR);
  // PR d'un joueur (28 derniers jours) ; pour l'équipe : le meilleur joueur
  function prOf(x, now) {
    if (x.players) return Math.max(0, ...x.players.map(p => prOf(p, now)));
    const from = now - PR_DAYS * 86400e3;
    return Math.min(PR_MAX, x.cups.filter(c => c.t >= from).reduce((t, c) => t + c.pr, 0));
  }
  const bestPlayer = (s, now) => s.players.reduce((b, p, i) => (prOf(p, now) > prOf(s.players[b], now) ? i : b), 0);
  // Tickets d'un joueur : 1 toutes les 45 min, 5 max en réserve
  function tickets(p, now) {
    const n = Math.min(TICKET_MAX, p.tickets + Math.floor((now - p.ticketAt) / TICKET_MS));
    return { n, next: n >= TICKET_MAX ? null : p.ticketAt + (Math.floor((now - p.ticketAt) / TICKET_MS) + 1) * TICKET_MS };
  }
  function syncTickets(p, now) {
    const k = Math.floor((now - p.ticketAt) / TICKET_MS);
    if (k > 0) { p.tickets = Math.min(TICKET_MAX, p.tickets + k); p.ticketAt += k * TICKET_MS; }
    if (p.tickets >= TICKET_MAX) p.ticketAt = Math.max(p.ticketAt, now - TICKET_MS + 1);
  }
  const teamTickets = (s, now) => s.players.reduce((t, p) => t + tickets(p, now).n, 0);
  // Loi normale (Box-Muller) et sa fonction de répartition
  const gauss = rnd => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());
  const phi = z => 0.5 * (1 + Math.tanh(0.7978845608 * (z + 0.044715 * z * z * z)));
  const playerIdx = (s, x) => { const i = Number(x || 0); if (!Number.isInteger(i) || !s.players[i]) fail('Joueur inconnu.'); return i; };
  // Une cup : la place dépend du niveau du joueur face au niveau du tournoi, avec du hasard (comme en vrai)
  function playCup(s, now, { p: pi = 0, rnd = Math.random, hypeBonus = 0 } = {}) {
    const i = playerIdx(s, pi), p = s.players[i];
    syncTickets(p, now);
    if (p.tickets < 1) fail(`${p.name} n'a plus de ticket : le prochain arrive bientôt.`);
    const pr0 = prOf(p, now), cup = cupFor(pr0), R = ratingOf(p);
    let z = (R - cup.diff) / 11 + gauss(rnd) * 0.9;
    if (!(s.stats.cups > 0)) z = Math.max(z, 0.4); // la toute première cup de l'orga se passe bien
    const place = Math.max(1, Math.min(cup.players, Math.ceil(cup.players * (1 - phi(z)))));
    const pr = Math.round(lookup(cup.pr, place) * (1 + hypeBonus));
    const prize = lookup(cup.prize, place);
    p.tickets--; if (p.tickets === TICKET_MAX - 1) p.ticketAt = now;
    p.cups.push({ t: now, cup: cup.id, place, pr, prize });
    p.cups = p.cups.filter(c => c.t >= now - PR_DAYS * 86400e3);
    p.earnings += prize; s.earnings += prize;
    for (const st of [p.stats, s.stats]) {
      st.cups = (st.cups || 0) + 1;
      if (place === 1) st.wins = (st.wins || 0) + 1;
      if (place <= 10) st.top10 = (st.top10 || 0) + 1;
      st.best = Math.min(st.best || Infinity, place);
    }
    const pr1 = prOf(p, now);
    p.stats.peakPR = Math.max(p.stats.peakPR || 0, pr1);
    s.stats.peakPR = Math.max(s.stats.peakPR || 0, pr1);
    // Bonus de pièces selon la place (de 1 à 30 min de revenus)
    const minutes = place === 1 ? 30 : place <= 10 ? 15 : place <= 100 ? 6 : place <= 1000 ? 2 : 1;
    const coins = warp(s, minutes * 60, now, {});
    return { p: i, name: p.name, cup: cup.id, cupName: cup.name, players: cup.players, place, pr, prize, coins, prTotal: pr1, rating: R };
  }

  // ── État ───────────────────────────────────────────────────────────────────────
  const post = () => ({ lvl: 0, mgr: false, shift: 0, ab: 0, abReady: 0, gear: [0, 0, 0] });
  function create(now, name) {
    const s = {
      v: VERSION, coins: 0, gems: 0, earnedTotal: 0, earnings: 0,
      rooms: ROOMS.map(post), players: [newPlayer(0, now, name)],
      stats: { cups: 0, wins: 0, top10: 0, best: null, peakPR: 0 },
      boostUntil: 0, last: now, missions: [], missionSeq: 0, missionsDone: 0, chestDay: '', rewards: [],
      cos: { owned: Object.values(DEFAULT_EQ), eq: { ...DEFAULT_EQ } },
      pass: { id: '', xp: 0, premium: false, free: [], prem: [] },
    };
    s.rooms[0].lvl = 1;
    fillMissions(s);
    return s;
  }
  const clone = s => JSON.parse(JSON.stringify(s));
  // Sauvegardes : à chaque mise à jour du jeu, on COMPLÈTE les parties existantes (nouveaux pôles, objets, stats…),
  // on ne les remet jamais à zéro. Ajouter un champ ici quand on en crée un nouveau.
  const VERSION = 5;
  function migrate(s, now, name) {
    // v4 → v5 : le joueur unique devient le joueur 1 de l'équipe (setup, entraînement, cups, PR, earnings gardés)
    if (!Array.isArray(s.players)) {
      const p = newPlayer(0, now, name);
      if (s.setup) for (const x of SETUP) p.setup[x.id] = Number(s.setup[x.id]) || 0;
      p.train = Number(s.train) || 0;
      p.cups = Array.isArray(s.cups) ? s.cups : [];
      p.tickets = Number.isFinite(s.tickets) ? s.tickets : TICKET_MAX; p.ticketAt = Number(s.ticketAt) || now;
      p.earnings = Number(s.earnings) || 0;
      if (s.stats) for (const k of Object.keys(p.stats)) if (s.stats[k] !== undefined) p.stats[k] = s.stats[k];
      s.players = [p];
      delete s.setup; delete s.train; delete s.cups; delete s.tickets; delete s.ticketAt;
    }
    const d = create(now, name);
    for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
    while (s.rooms.length < ROOMS.length) s.rooms.push(post());
    for (const r of s.rooms) { for (const k of Object.keys(post())) if (r[k] === undefined) r[k] = post()[k]; while (r.gear.length < 3) r.gear.push(0); }
    for (const [n, p] of s.players.entries()) {
      const f = newPlayer(n, now);
      for (const k of Object.keys(f)) if (p[k] === undefined) p[k] = f[k];
      for (const x of SETUP) if (p.setup[x.id] === undefined) p.setup[x.id] = 0;
      for (const k of Object.keys(f.stats)) if (p.stats[k] === undefined) p.stats[k] = f.stats[k];
    }
    for (const k of Object.keys(d.stats)) if (s.stats[k] === undefined) s.stats[k] = d.stats[k];
    for (const k of Object.keys(DEFAULT_EQ)) if (!s.cos.eq[k]) s.cos.eq[k] = DEFAULT_EQ[k];
    for (const id of Object.values(DEFAULT_EQ)) if (!s.cos.owned.includes(id)) s.cos.owned.push(id);
    s.missions = (s.missions || []).filter(m => m && m.kind); fillMissions(s);
    s.v = VERSION;
    return s;
  }

  // ── Production des pôles ───────────────────────────────────────────────────────
  const countAt = (n, list) => list.filter(x => n >= x).length;
  const cycle = (s, i) => ROOMS[i].time / Math.pow(2, countAt(s.rooms[i].lvl, SPEED_AT));
  function globalMult(s, mods = {}, t = 0) {
    const owned = s.rooms.filter(r => r.lvl > 0);
    const minL = owned.length === ROOMS.length ? Math.min(...s.rooms.map(r => r.lvl)) : 0;
    let m = Math.pow(3, countAt(minL, ALL_AT));
    // Une équipe forte attire plus de monde : le meilleur joueur compte en plein, les autres un peu
    const rs = s.players.map(ratingOf).sort((a, b) => b - a);
    m *= 1 + (rs[0] || 0) / 100 + rs.slice(1).reduce((a, b) => a + b, 0) / 500;
    m *= 1 + (mods.hype || 0);
    if (mods.jersey) m *= 2;
    if (mods.grinder) m *= 1.25;
    if (t && s.boostUntil > t) m *= 2;
    return m;
  }
  const gearMult = r => Math.pow(GEAR_X, (r.gear || []).reduce((a, b) => a + b, 0));
  const roomMult = (s, i) => Math.pow(2, countAt(s.rooms[i].lvl, PROFIT_AT)) * gearMult(s.rooms[i]);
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
  // Le temps passe : chaque pôle produit pendant qu'il travaille (hors ligne : plafond)
  function settle(s, now, mods = {}) {
    const cap = (mods.offlineHours || 6) * 3600e3;
    const end = Math.min(now, s.last + cap);
    let gained = 0;
    if (end > s.last) {
      s.rooms.forEach((r, i) => {
        if (!r.lvl) return;
        const from = s.last, to = r.mgr ? end : Math.min(end, Math.max(from, r.shift));
        if (to <= from) return;
        const cuts = [to, ...[r.ab, s.boostUntil].filter(x => x > from && x < to)].sort((a, b) => a - b);
        let t = from;
        for (const c of cuts) {
          const mid = (t + c) / 2, x = r.ab > mid ? ABILITY.x : 1;
          const g = ratePerSec(s, i, mods, mid) * x * (c - t) / 1000;
          earn(s, g); gained += g; t = c;
        }
      });
    }
    for (const p of s.players) syncTickets(p, now);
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
  const roomIdx = (s, x) => { const i = Number(x); if (!Number.isInteger(i) || !s.rooms[i]) fail('Pôle inconnu.'); return i; };
  const cleanName = n => String(n || '').replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16);

  function act(s, a, now) {
    switch (a.type) {
      case 'level': {
        const i = roomIdx(s, a.i);
        if (!unlocked(s, i)) fail('Ouvre d\'abord le pôle précédent.');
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
        if (!p.lvl) fail('Ouvre d\'abord ce pôle.');
        if (!p.mgr) p.shift = now + SHIFT_MS;
        return {};
      }
      case 'runall': { for (const p of s.rooms) if (p.lvl && !p.mgr) p.shift = now + SHIFT_MS; return {}; }
      case 'hire': {
        const i = roomIdx(s, a.i), p = s.rooms[i];
        if (!p.lvl) fail('Ouvre d\'abord ce pôle.');
        if (p.mgr) fail('Déjà recruté.');
        if (ROOMS[i].mgr > s.coins) fail('Pas assez de pièces.');
        s.coins -= ROOMS[i].mgr; p.mgr = true;
        return { hired: i };
      }
      case 'ability': {
        const i = roomIdx(s, a.i), p = s.rooms[i];
        if (!p.mgr) fail('Recrute d\'abord le staff.');
        if (p.abReady > now) fail('Coup de boost en recharge.');
        p.ab = now + ABILITY.ms; p.abReady = now + ABILITY.cooldown;
        return {};
      }
      case 'gear': {
        const i = roomIdx(s, a.i), p = s.rooms[i], j = Number(a.j);
        if (!p.lvl) fail('Ouvre d\'abord ce pôle.');
        if (![0, 1, 2].includes(j)) fail('Équipement inconnu.');
        if (p.gear[j] >= GEAR_MAX) fail('Déjà au maximum !');
        const c = gearCost(i, j, p.gear[j]);
        if (c > s.coins) fail('Pas assez de pièces.');
        s.coins -= c; p.gear[j]++;
        return { gear: j, lvl: p.gear[j] };
      }
      case 'setup': {
        const pl = s.players[playerIdx(s, a.p)];
        const item = SETUP.find(x => x.id === a.id);
        if (!item) fail('Objet inconnu.');
        const lvl = pl.setup[item.id] || 0;
        if (lvl >= SETUP_MAX) fail('Déjà au top !');
        const c = setupCost(item, lvl);
        if (c > s.coins) fail('Pas assez de pièces.');
        s.coins -= c; pl.setup[item.id] = lvl + 1;
        return { item: item.id, lvl: lvl + 1, name: setupTierName(item, lvl + 1) };
      }
      case 'train': {
        const pl = s.players[playerIdx(s, a.p)];
        if ((pl.train || 0) >= TRAIN.max) fail('Entraînement au maximum !');
        const c = trainCost(pl.train || 0);
        if (c > s.coins) fail('Pas assez de pièces.');
        s.coins -= c; pl.train = (pl.train || 0) + 1;
        return { train: pl.train };
      }
      case 'recruit': {
        const r = recruitInfo(s);
        if (!r) fail('Ton équipe est au complet.');
        if (openPoles(s) < r.poles) fail(`Ouvre ${r.poles} pôles pour recruter un nouveau joueur.`);
        if (r.cost > s.coins) fail('Pas assez de pièces.');
        s.coins -= r.cost;
        const used = new Set(s.players.map(p => p.name));
        const name = cleanName(a.name) || NAMES.map((_, k) => NAMES[(hash(now) + k) % NAMES.length]).find(n => !used.has(n)) || `Joueur ${s.players.length + 1}`;
        s.players.push(newPlayer(s.players.length, now, name));
        return { recruited: s.players.length - 1, name };
      }
      case 'rename': {
        const pl = s.players[playerIdx(s, a.p)], n = cleanName(a.name);
        if (n.length < 2) fail('Pseudo : 2 à 16 caractères.');
        pl.name = n;
        return { name: n };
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
    const kind = ['level', 'cups', 'setup', 'gear', 'earn', 'top'][seq % 6];
    if (kind === 'cups') return { id: seq, kind, goal: (s.stats.cups || 0) + 3, warp, gems };
    if (kind === 'top') return { id: seq, kind: 'top', lim: s.stats.best && s.stats.best <= 100 ? 10 : 100, goal: 1, since: s.last, warp, gems };
    if (kind === 'setup') {
      const pi = seq % s.players.length, pl = s.players[pi];
      const item = [...SETUP].sort((a, b) => setupCost(a, pl.setup[a.id]) - setupCost(b, pl.setup[b.id])).find(x => pl.setup[x.id] < SETUP_MAX);
      if (item) return { id: seq, kind, p: pi, item: item.id, goal: pl.setup[item.id] + 1, warp, gems };
    }
    if (kind === 'gear') {
      const opts = [];
      s.rooms.forEach((r, i) => { if (r.lvl) r.gear.forEach((g, j) => { if (g < GEAR_MAX) opts.push({ i, j, c: gearCost(i, j, g) }); }); });
      opts.sort((a, b) => a.c - b.c);
      if (opts.length && s.rooms[0].lvl >= 10) { const o = opts[0]; return { id: seq, kind, i: o.i, j: o.j, goal: s.rooms[o.i].gear[o.j] + 1, warp, gems }; }
    }
    if (kind !== 'earn') {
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
    if (m.kind === 'setup') return Math.min(m.goal, s.players[m.p || 0]?.setup[m.item] || 0);
    if (m.kind === 'gear') return Math.min(m.goal, s.rooms[m.i]?.gear[m.j] || 0);
    if (m.kind === 'earn') return Math.min(m.goal, s.earnedTotal - m.base);
    if (m.kind === 'top') return s.players.some(p => p.cups.some(c => c.place <= m.lim && c.t >= (m.since || 0))) ? 1 : 0;
    return 0;
  }
  function missionLabel(m, s) {
    if (m.kind === 'level') return m.goal === 1 ? `Ouvre ${ROOMS[m.i].emoji} ${ROOMS[m.i].name}` : `Monte ${ROOMS[m.i].emoji} ${ROOMS[m.i].name} au niveau ${m.goal}`;
    if (m.kind === 'cups') return 'Joue 3 cash cups';
    if (m.kind === 'setup') { const it = SETUP.find(x => x.id === m.item), who = s?.players?.[m.p || 0]?.name; return `Améliore ${it.emoji} ${it.name.toLowerCase()}${who ? ` de ${who}` : ''} (niveau ${m.goal})`; }
    if (m.kind === 'gear') return `Équipe ${ROOMS[m.i].emoji} ${ROOMS[m.i].name} : ${ROOMS[m.i].gear[m.j]} niveau ${m.goal}`;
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

  // ── Images personnalisables (admin) : emplacements ─────────────────────────────
  const ASSET_SLOTS = [
    ...[['coin', 'Pièce 🪙'], ['gem', 'Gemme 💎'], ['pr', 'PR 🏆'], ['usd', 'Earnings 💵'], ['ticket', 'Ticket 🎟️'], ['hype', 'Hype ⚡'], ['boost', 'Boost 🚀'],
      ['chest', 'Coffre 🎁'], ['team', 'Équipe 👥'], ['missions', 'Missions 🎯'], ['pass', 'Pass 🎫'], ['shop', 'Boutique 🛍️'], ['rewards', 'Récompenses 🏷️'], ['top', 'Classement 🏆'],
      ['cup', 'Cash cup'], ['logo', 'Logo K13']].map(([k, l]) => ({ key: `icon:${k}`, group: 'Icônes', label: l })),
    { key: 'room:gaming', group: 'Salles (fond)', label: 'Salle de jeu' },
    ...ROOMS.map(r => ({ key: `room:${r.id}`, group: 'Salles (fond)', label: r.name })),
    ...ROOMS.map(r => ({ key: `staff:${r.id}`, group: 'Staff (portrait)', label: `${r.mgrName} · ${r.mgrRole}` })),
    ...SETUP.map(x => ({ key: `setup:${x.id}`, group: 'Setup (icônes)', label: x.name })),
  ];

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
    GEAR_MAX, GEAR_X, gearCost, PLAYER_MAX, RECRUIT, SKINS, HAIRS, recruitInfo, openPoles, ratingOf, bestPlayer, teamTickets, ASSET_SLOTS,
    VERSION, migrate, create, clone, settle, act, playCup, cupFor, prOf, tickets, syncTickets, rating, setupCost, setupTierName, trainCost,
    cost, maxBuy, nextMilestone, unlocked, furniture, cycle, payout, ratePerSec, incomePerSec, globalMult, gearMult, working,
    fillMissions, missionProgress, missionLabel, claimMission, warp, earn,
    COSMETICS, COS_BY_ID, DEFAULT_EQ, buyCosmetic, grantCosmetic, dailyShop, PASS_TIERS, PASS_XP, PASS_REWARDS, passTier, claimPass,
    fmt, usd, prFmt,
  };
}));
