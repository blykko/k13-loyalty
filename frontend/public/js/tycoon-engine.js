/**
 * K13 Tycoon : moteur du jeu (partagé entre le site et le serveur, le serveur fait foi).
 * Inspiré d'Idle Miner Tycoon : des salles produisent, la régie collecte, la boutique vend.
 * Le plus lent des trois fixe le rythme (le goulot) : tout l'intérêt est de garder l'équilibre.
 * Sans manager, un poste ne travaille que quand on le lance (10 s) ; avec un manager il tourne tout seul,
 * et chaque manager a un coup de boost (×3 pendant 5 min, recharge 1 h).
 * Saisons (prestige) : on repart de zéro avec des trophées (+2 % chacun, pour toujours).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TycoonEngine = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── Les salles de la structure ───────────────────────────────────────────────
  const ROOMS = [
    { id: 'grind',  name: 'Salle de grind',     emoji: '🎮' },
    { id: 'clips',  name: 'Studio clips',       emoji: '📱' },
    { id: 'stream', name: 'Salle de stream',    emoji: '📺' },
    { id: 'scrim',  name: 'Salle de scrims',    emoji: '⚔️' },
    { id: 'merch',  name: 'Atelier maillots',   emoji: '👕' },
    { id: 'spons',  name: 'Bureau sponsors',    emoji: '🤝' },
    { id: 'lan',    name: 'Salle LAN',          emoji: '🖥️' },
    { id: 'studio', name: 'K13 Studio',         emoji: '🎬' },
    { id: 'arena',  name: 'Arène K13',          emoji: '🏟️' },
    { id: 'world',  name: 'Siège mondial',      emoji: '🌍' },
    // Puis l'expansion : une antenne K13 par ville (toujours une salle de plus à ouvrir)
    ...['Paris', 'Londres', 'Madrid', 'Berlin', 'Milan', 'Amsterdam', 'Varsovie', 'Stockholm', 'Montréal', 'New York', 'Los Angeles', 'Mexico',
      'São Paulo', 'Buenos Aires', 'Dubaï', 'Riyad', 'Le Caire', 'Lagos', 'Johannesburg', 'Mumbai', 'Bangkok', 'Singapour', 'Shanghai',
      'Séoul', 'Tokyo', 'Sydney', 'Auckland', 'Honolulu', 'Reykjavik', 'la Lune'].map(v => ({ id: `antenne-${v}`, name: `Antenne ${v}`, emoji: v === 'la Lune' ? '🌙' : '📍' })),
  ].map((r, i) => ({
    ...r,
    unlock: i === 0 ? 0 : 60 * Math.pow(45, i),       // prix d'ouverture de la salle
    base: Math.pow(18, i),                             // pièces/s au niveau 1
    cost: 8 * Math.pow(38, i),                         // prix du niveau 2
    mgr: i === 0 ? 150 : 60 * Math.pow(45, i) * 4,     // prix du manager
  }));
  const ROOM_R = 1.09;                                  // chaque niveau coûte 9 % de plus
  const BOOST_AT = [10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 600, 700, 800, 900, 1000, 1200, 1400, 1600, 1800, 2000];  // ×2 à chaque palier
  const MAX_LEVEL = 2500;
  // Régie (collecte) et boutique (vente) : débit en pièces/s
  const POSTS = {
    regie:    { name: 'La régie',    emoji: '🎛️', verb: 'collecte', base: 3,  cost: 30,  r: 1.12, grow: 1.1, mgr: 400 },
    boutique: { name: 'La boutique', emoji: '🛒', verb: 'vend',     base: 3,  cost: 45,  r: 1.12, grow: 1.1, mgr: 900 },
  };
  const SHIFT_MS = 10e3;                // un lancement à la main = 10 s de travail
  const ABILITY = { x: 3, ms: 5 * 60e3, cooldown: 60 * 60e3 };
  const TROPHY_BONUS = 0.02;

  // ── État ──────────────────────────────────────────────────────────────────────
  const post = () => ({ lvl: 1, mgr: false, shift: 0, ab: 0, abReady: 0 });
  function create(now) {
    const s = {
      v: 2, coins: 0, gems: 0, earnedSeason: 0, earnedTotal: 0, trophies: 0, prestiges: 0,
      rooms: [post()], regie: post(), boutique: post(),
      stock: 0, surface: 0, boostUntil: 0, last: now,
      missions: [], missionSeq: 0, missionsDone: 0, chestDay: '', rewards: [],
    };
    fillMissions(s);
    return s;
  }
  const clone = s => JSON.parse(JSON.stringify(s));

  // ── Débits ────────────────────────────────────────────────────────────────────
  const milestones = lvl => BOOST_AT.filter(x => lvl >= x).length;
  function globalMult(s, mods = {}, t = 0) {
    let m = 1 + TROPHY_BONUS * s.trophies;
    if (mods.jersey) m *= 2;
    if (mods.grinder) m *= 1.25;
    if (t && s.boostUntil > t) m *= 2;
    return m;
  }
  function roomRate(s, i, mods, t) { const r = s.rooms[i]; return ROOMS[i].base * r.lvl * Math.pow(2, milestones(r.lvl)) * globalMult(s, mods, t); }
  function postRate(s, key, mods, t) {
    const p = s[key], P = POSTS[key];
    return P.base * p.lvl * Math.pow(P.grow, p.lvl - 1) * Math.pow(2, milestones(p.lvl)) * globalMult(s, mods, t);
  }
  const working = (p, t) => p.mgr || p.shift > t;
  const abilityX = (p, t) => (p.ab > t ? ABILITY.x : 1);
  function rates(s, t, mods) {
    let P = 0;
    s.rooms.forEach((r, i) => { if (working(r, t)) P += roomRate(s, i, mods, t) * abilityX(r, t); });
    const E = working(s.regie, t) ? postRate(s, 'regie', mods, t) * abilityX(s.regie, t) : 0;
    const W = working(s.boutique, t) ? postRate(s, 'boutique', mods, t) * abilityX(s.boutique, t) : 0;
    return { P, E, W };
  }
  // Revenu par seconde quand tout tourne (option : seulement les postes avec manager)
  function incomePerSec(s, mods, t, onlyManaged = false) {
    let P = 0;
    s.rooms.forEach((r, i) => { if (!onlyManaged || r.mgr) P += roomRate(s, i, mods, t); });
    const E = !onlyManaged || s.regie.mgr ? postRate(s, 'regie', mods, t) : 0;
    const W = !onlyManaged || s.boutique.mgr ? postRate(s, 'boutique', mods, t) : 0;
    return Math.min(P, E, W);
  }
  // Le goulot : ce qu'il faut améliorer en premier
  function bottleneck(s, mods, t) {
    let P = 0; s.rooms.forEach((r, i) => { P += roomRate(s, i, mods, t); });
    const E = postRate(s, 'regie', mods, t), W = postRate(s, 'boutique', mods, t);
    const m = Math.min(P, E, W);
    return { P, E, W, who: m === P ? 'rooms' : m === E ? 'regie' : 'boutique' };
  }

  // ── Temps qui passe : salles → stock → régie → comptoir → boutique → pièces ──
  function earn(s, amount) {
    if (!(amount > 0) || !Number.isFinite(amount)) return;
    s.coins += amount; s.earnedSeason += amount; s.earnedTotal += amount;
  }
  function settle(s, now, mods = {}) {
    const cap = (mods.offlineHours || 6) * 3600e3;
    const end = Math.min(now, s.last + cap); // au-delà du plafond hors ligne, plus rien ne tourne
    let t = s.last, sold = 0;
    if (end > t) {
      // Découpe aux instants où un débit change (fin d'un lancement, d'un coup de boost, du boost ×2)
      const cuts = new Set([end]);
      for (const p of [...s.rooms, s.regie, s.boutique]) for (const x of [p.shift, p.ab]) if (x > t && x < end) cuts.add(x);
      if (s.boostUntil > t && s.boostUntil < end) cuts.add(s.boostUntil);
      for (const c of [...cuts].sort((a, b) => a - b)) {
        const dt = (c - t) / 1000;
        if (dt <= 0) continue;
        const { P, E, W } = rates(s, (t + c) / 2, mods);
        const moved = Math.min(E * dt, s.stock + P * dt);
        s.stock += P * dt - moved;
        const out = Math.min(W * dt, s.surface + moved);
        s.surface += moved - out;
        sold += out;
        t = c;
      }
      earn(s, sold);
    }
    s.last = Math.max(s.last, now);
    return sold;
  }

  // ── Coûts ──────────────────────────────────────────────────────────────────────
  const isPost = tg => tg === 'regie' || tg === 'boutique';
  const geo = (base, r, from, k) => base * Math.pow(r, from) * (Math.pow(r, k) - 1) / (r - 1);
  const lvlOf = (s, tg) => (isPost(tg) ? s[tg].lvl : s.rooms[Number(tg)]?.lvl);
  const postOf = (s, tg) => (isPost(tg) ? s[tg] : s.rooms[Number(tg)]);
  const validTarget = (s, tg) => isPost(tg) || (tg !== null && tg !== '' && Number.isInteger(Number(tg)) && !!s.rooms[Number(tg)]);
  const growth = tg => (isPost(tg) ? POSTS[tg].r : ROOM_R);
  const baseCost = tg => (isPost(tg) ? POSTS[tg].cost : ROOMS[Number(tg)].cost);
  function levelCost(s, tg, k = 1) { return geo(baseCost(tg), growth(tg), lvlOf(s, tg) - 1, k); }
  function maxLevels(s, tg) {
    const r = growth(tg);
    const k = Math.floor(Math.log(s.coins * (r - 1) / (baseCost(tg) * Math.pow(r, lvlOf(s, tg) - 1)) + 1) / Math.log(r));
    return Math.max(0, Math.min(k, MAX_LEVEL - lvlOf(s, tg)));
  }
  const nextBoost = lvl => BOOST_AT.find(x => x > lvl) || null;
  const mgrCost = tg => (isPost(tg) ? POSTS[tg].mgr : ROOMS[Number(tg)].mgr);

  class GameError extends Error {}
  const fail = m => { throw new GameError(m); };

  // ── Actions (le serveur appelle settle juste avant) ────────────────────────────
  function act(s, a, now) {
    const tg = a.target;
    switch (a.type) {
      case 'level': {
        if (!validTarget(s, tg)) fail('Poste inconnu.');
        const lvl = lvlOf(s, tg);
        const k = a.k === 'max' ? maxLevels(s, tg) : a.k === 'next' ? Math.max(1, (nextBoost(lvl) || lvl + 1) - lvl) : Number(a.k);
        if (!Number.isInteger(k) || k < 1 || k > MAX_LEVEL) fail(a.k === 'max' ? 'Pas assez de pièces.' : 'Quantité invalide.');
        if (lvl + k > MAX_LEVEL) fail('Niveau maximum atteint.');
        const c = levelCost(s, tg, k);
        if (c > s.coins * (1 + 1e-9)) fail('Pas assez de pièces.');
        s.coins = Math.max(0, s.coins - c);
        postOf(s, tg).lvl += k;
        return { levels: k };
      }
      case 'open': {
        const i = s.rooms.length;
        if (i >= ROOMS.length) fail('Toutes les salles sont ouvertes.');
        if (ROOMS[i].unlock > s.coins) fail('Pas assez de pièces.');
        s.coins -= ROOMS[i].unlock;
        s.rooms.push(post());
        return { opened: i };
      }
      case 'run': {
        if (!validTarget(s, tg)) fail('Poste inconnu.');
        const p = postOf(s, tg);
        if (p.mgr) return { auto: true };
        p.shift = now + SHIFT_MS;
        return { shift: p.shift };
      }
      case 'runall': {
        for (const p of [...s.rooms, s.regie, s.boutique]) if (!p.mgr) p.shift = now + SHIFT_MS;
        return { shift: now + SHIFT_MS };
      }
      case 'hire': {
        if (!validTarget(s, tg)) fail('Poste inconnu.');
        const p = postOf(s, tg);
        if (p.mgr) fail('Manager déjà recruté.');
        if (mgrCost(tg) > s.coins) fail('Pas assez de pièces.');
        s.coins -= mgrCost(tg); p.mgr = true;
        return { hired: tg };
      }
      case 'ability': {
        if (!validTarget(s, tg)) fail('Poste inconnu.');
        const p = postOf(s, tg);
        if (!p.mgr) fail('Recrute d\'abord le manager.');
        if (p.abReady > now) fail('Coup de boost en recharge.');
        p.ab = now + ABILITY.ms; p.abReady = now + ABILITY.cooldown;
        return { until: p.ab };
      }
      case 'prestige': {
        const gain = trophiesGain(s);
        if (gain < 1) fail('Pas encore de trophée à gagner : continue cette saison.');
        const keep = { trophies: s.trophies + gain, prestiges: s.prestiges + 1, earnedTotal: s.earnedTotal, gems: s.gems,
          missionSeq: s.missionSeq, missionsDone: s.missionsDone, chestDay: s.chestDay, boostUntil: s.boostUntil, rewards: s.rewards };
        Object.assign(s, create(now), keep);
        s.missions = []; fillMissions(s);
        return { trophies: gain };
      }
      default: fail('Action inconnue.');
    }
  }

  // ── Saisons ────────────────────────────────────────────────────────────────────
  // Trophées selon les zéros gagnés au total (au-delà d'1 B) : de plus en plus durs à gagner, la partie ne s'emballe pas
  function trophiesTotal(earnedTotal) { const z = Math.log10(Math.max(1, earnedTotal)) - 8; return z > 1 ? Math.floor(8 * z * z) : 0; }
  function trophiesGain(s) { return Math.max(0, trophiesTotal(s.earnedTotal) - s.trophies); }

  // ── Missions : toujours 3 objectifs adaptés à la partie ───────────────────────
  function makeMission(s) {
    const seq = s.missionSeq++;
    const warp = [3, 4, 5, 3, 6, 8][seq % 6], gems = [1, 1, 2, 1, 2, 3][seq % 6];
    let kind = ['level', 'earn', 'post', 'level', 'hire', 'open'][seq % 6];
    if (kind === 'open' && (s.rooms.length >= ROOMS.length || ROOMS[s.rooms.length].unlock > Math.max(incomePerSec(s, {}, 0), 1) * 3600)) kind = 'level';
    if (kind === 'hire') {
      const tg = [...s.rooms.map((_, i) => String(i)), 'regie', 'boutique'].find(x => !postOf(s, x).mgr);
      if (tg !== undefined) return { id: seq, kind, target: tg, goal: 1, warp, gems };
      kind = 'earn';
    }
    if (kind === 'open') return { id: seq, kind, goal: s.rooms.length + 1, warp, gems };
    if (kind === 'post' || kind === 'level') {
      const tg = kind === 'post' ? (bottleneck(s, {}, 0).who === 'boutique' ? 'boutique' : 'regie') : String(seq % s.rooms.length);
      const l = lvlOf(s, tg), nb = nextBoost(l);
      return { id: seq, kind: 'level', target: tg, goal: nb && nb - l <= 30 ? nb : l + 10, warp, gems };
    }
    const goal = Math.max(300, Math.round(Math.max(incomePerSec(s, {}, 0) * 1800, s.earnedSeason * 0.5)));
    return { id: seq, kind: 'earn', goal, base: s.earnedSeason, warp, gems };
  }
  function fillMissions(s) { while (s.missions.length < 3) s.missions.push(makeMission(s)); }
  function missionProgress(s, m) {
    if (m.kind === 'level') return Math.min(m.goal, lvlOf(s, m.target) || 0);
    if (m.kind === 'hire') return postOf(s, m.target)?.mgr ? 1 : 0;
    if (m.kind === 'open') return Math.min(m.goal, s.rooms.length);
    if (m.kind === 'earn') return Math.min(m.goal, s.earnedSeason - m.base);
    return 0;
  }
  const targetName = tg => (isPost(tg) ? `${POSTS[tg].emoji} ${POSTS[tg].name}` : `${ROOMS[Number(tg)].emoji} ${ROOMS[Number(tg)].name}`);
  function missionLabel(m) {
    if (m.kind === 'level') return `Monte ${targetName(m.target)} au niveau ${m.goal}`;
    if (m.kind === 'hire') return `Recrute le manager de ${targetName(m.target)}`;
    if (m.kind === 'open') return `Ouvre ${ROOMS[m.goal - 1] ? `${ROOMS[m.goal - 1].emoji} ${ROOMS[m.goal - 1].name}` : 'une nouvelle salle'}`;
    return `Gagne ${fmt(m.goal)} pièces cette saison`;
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
  // Saut dans le temps : X secondes de revenus (tout tourne) d'un coup
  function warp(s, seconds, now, mods) {
    const g = Math.max(incomePerSec(s, mods, now) * seconds, 50);
    earn(s, g);
    return g;
  }

  // ── Grands nombres façon Idle Miner : K, M, B, T, puis aa, ab… az, ba… ───────
  const SUF = ['', 'K', 'M', 'B', 'T'];
  const A = 'abcdefghijklmnopqrstuvwxyz';
  function suffix(e) {
    if (e < SUF.length) return SUF[e];
    const n = e - SUF.length;
    return A[Math.floor(n / 26) % 26] + A[n % 26];
  }
  function fmt(n) {
    if (!Number.isFinite(n)) return '∞';
    if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1).replace('.', ',') : String(Math.floor(n));
    const e = Math.floor(Math.log10(n) / 3);
    return `${(n / Math.pow(1000, e)).toFixed(2).replace('.', ',')}${e < SUF.length ? ' ' : ''}${suffix(e)}`;
  }
  // « 1aa » → 1e15 (réglages des récompenses)
  function parseBig(x) {
    if (typeof x === 'number') return x;
    const m = String(x).trim().match(/^([\d.,]+)\s*([a-zA-Z]{0,2})$/);
    if (!m) return NaN;
    const v = Number(m[1].replace(',', '.')), sfx = m[2];
    if (!sfx) return v;
    const i = SUF.findIndex(x => x && x === sfx.toUpperCase());
    if (i > 0) return v * Math.pow(1000, i);
    if (sfx.length !== 2 || sfx !== sfx.toLowerCase()) return NaN;
    return v * Math.pow(1000, SUF.length + A.indexOf(sfx[0]) * 26 + A.indexOf(sfx[1]));
  }

  return {
    ROOMS, POSTS, BOOST_AT, ROOM_R, SHIFT_MS, ABILITY, TROPHY_BONUS, MAX_LEVEL, GameError,
    create, clone, settle, act, rates, roomRate, postRate, incomePerSec, bottleneck, globalMult, levelCost, maxLevels, nextBoost, mgrCost, postOf, lvlOf, isPost,
    trophiesTotal, trophiesGain, fillMissions, missionProgress, missionLabel, claimMission, warp, earn, fmt, parseBig, working,
  };
}));
