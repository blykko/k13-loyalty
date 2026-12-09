/**
 * K13 Tycoon : moteur du jeu (partagé entre le site et le serveur, le serveur fait foi).
 * Inspiré d'Idle Miner Tycoon : des salles produisent, la régie collecte, la boutique vend.
 * Le plus lent des trois fixe le rythme (le goulot) : tout l'intérêt est de garder l'équilibre.
 * Sans manager, un poste ne travaille que quand on le lance (10 s) ; avec un manager il tourne tout seul,
 * et chaque manager a un coup de boost (×3 pendant 5 min, recharge 1 h).
 * Divisions (prestige) : on repart de zéro avec des trophées (+2 % chacun, pour toujours).
 * Le QG (niveau de la base) ne se monte qu'avec de la Hype ⚡, gagnée par l'activité réelle sur K13
 * (défis Discord/Twitch, série du jour, invitations…) : il fixe le nombre de salles et leur niveau max,
 * et donne les vraies récompenses. Skins et pass saison : purement cosmétiques.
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
  // Les persos de la base (un par salle, puis la régie et la boutique)
  const CREW = ['Zyko', 'Nayz', 'Tilou', 'Kenji', 'Maé', 'Rayan', 'Lila', 'Sacha', 'Nino', 'Ines', 'Yanis', 'Lou', 'Malo', 'Jade', 'Enzo',
    'Lina', 'Noah', 'Mia', 'Hugo', 'Zoé', 'Timéo', 'Léa', 'Axel', 'Nour', 'Sami', 'Eva', 'Liam', 'Nina', 'Adam', 'Romy',
    'Milo', 'Alba', 'Isaac', 'Rose', 'Côme', 'Iris', 'Gabin', 'Luna', 'Oscar', 'Ambre'];
  // QG : chaque niveau coûte des pièces ET de la Hype (activité réelle)
  const HQ_MAX = 50;
  const hqCost = lvl => ({ coins: Math.round(2000 * Math.pow(6.5, lvl - 1)), hype: Math.round(1300 * Math.pow(1.062, lvl - 1)) });
  const maxRooms = hq => Math.min(ROOMS.length, 1 + Math.floor(hq / 2));
  const maxLevel = hq => 25 + 25 * hq;
  const HQ_STAGES = [ // l'extérieur du bâtiment évolue
    { from: 1, name: 'Le garage' }, { from: 5, name: 'L\'appart' }, { from: 10, name: 'La gaming house' },
    { from: 18, name: 'Les bureaux K13' }, { from: 26, name: 'La tour K13' }, { from: 36, name: 'Le campus K13' }, { from: 45, name: 'L\'arène K13' },
  ];
  const hqStage = hq => [...HQ_STAGES].reverse().find(x => hq >= x.from);
  const DIVISIONS = ['Division 5', 'Division 4', 'Division 3', 'Division 2', 'Division 1', 'Challenger', 'Pro League', 'Élite', 'Légende'];
  const divisionName = n => (n < DIVISIONS.length ? DIVISIONS[n] : `Légende ${n - DIVISIONS.length + 2}`);

  // ── Skins (cosmétiques uniquement) ────────────────────────────────────────────
  // src : base (offert), shop (gemmes), pass (pass saison), jersey (acheteurs du maillot), hq (niveau du QG)
  const COSMETICS = [
    // Tenues des persos
    { id: 'outfit:k13', kind: 'outfit', name: 'Hoodie K13', rarity: 'commun', src: 'base', colors: ['#1eaaa9', '#0d2b26'] },
    { id: 'outfit:nuit', kind: 'outfit', name: 'Nuit blanche', rarity: 'rare', src: 'shop', gems: 300, colors: ['#1f1b3a', '#7c3aed'] },
    { id: 'outfit:rouge', kind: 'outfit', name: 'Rush rouge', rarity: 'rare', src: 'shop', gems: 300, colors: ['#dc2626', '#1f2937'] },
    { id: 'outfit:camo', kind: 'outfit', name: 'Camo', rarity: 'rare', src: 'shop', gems: 400, colors: ['#4d7c0f', '#365314'] },
    { id: 'outfit:neige', kind: 'outfit', name: 'Neige', rarity: 'rare', src: 'shop', gems: 400, colors: ['#f8fafc', '#93c5fd'] },
    { id: 'outfit:cyber', kind: 'outfit', name: 'Cyber', rarity: 'épique', src: 'shop', gems: 800, colors: ['#ec4899', '#22d3ee'] },
    { id: 'outfit:or', kind: 'outfit', name: 'Or massif', rarity: 'légendaire', src: 'shop', gems: 1500, colors: ['#f59e0b', '#fde68a'] },
    { id: 'outfit:streamer', kind: 'outfit', name: 'Streamer', rarity: 'rare', src: 'pass', colors: ['#9147ff', '#ffffff'] },
    { id: 'outfit:pro', kind: 'outfit', name: 'Joueur pro', rarity: 'épique', src: 'pass', colors: ['#0f172a', '#21d4c6'] },
    { id: 'outfit:capitaine', kind: 'outfit', name: 'Capitaine', rarity: 'légendaire', src: 'hq', hq: 25, colors: ['#ffffff', '#1eaaa9'] },
    { id: 'outfit:maillot', kind: 'outfit', name: 'Maillot officiel', rarity: 'exclusif', src: 'jersey', colors: ['#14532d', '#ffffff'] },
    // Thèmes du bâtiment
    { id: 'theme:base', kind: 'theme', name: 'Classique', rarity: 'commun', src: 'base', colors: ['#e2e8f0', '#1eaaa9'] },
    { id: 'theme:bois', kind: 'theme', name: 'Chalet', rarity: 'rare', src: 'shop', gems: 600, colors: ['#a16207', '#fef3c7'] },
    { id: 'theme:neon', kind: 'theme', name: 'Néon city', rarity: 'épique', src: 'shop', gems: 1000, colors: ['#111827', '#22d3ee'] },
    { id: 'theme:cyber', kind: 'theme', name: 'Cyber violet', rarity: 'épique', src: 'pass', colors: ['#2e1065', '#ec4899'] },
    { id: 'theme:or', kind: 'theme', name: 'Palace', rarity: 'légendaire', src: 'shop', gems: 2000, colors: ['#fef3c7', '#d97706'] },
    { id: 'theme:k13', kind: 'theme', name: 'K13 Turquoise', rarity: 'épique', src: 'pass', colors: ['#0d2b26', '#21d4c6'] },
    // Néons
    { id: 'neon:cyan', kind: 'neon', name: 'Cyan', rarity: 'commun', src: 'base', colors: ['#22d3ee'] },
    { id: 'neon:rose', kind: 'neon', name: 'Rose', rarity: 'commun', src: 'shop', gems: 150, colors: ['#f472b6'] },
    { id: 'neon:vert', kind: 'neon', name: 'Vert', rarity: 'commun', src: 'shop', gems: 150, colors: ['#4ade80'] },
    { id: 'neon:violet', kind: 'neon', name: 'Violet', rarity: 'rare', src: 'pass', colors: ['#a78bfa'] },
    { id: 'neon:orange', kind: 'neon', name: 'Orange', rarity: 'commun', src: 'shop', gems: 150, colors: ['#fb923c'] },
    { id: 'neon:rgb', kind: 'neon', name: 'RGB', rarity: 'légendaire', src: 'pass', colors: ['#ff0000', '#00ff00', '#0000ff'] },
    // Mascottes
    { id: 'mascot:none', kind: 'mascot', name: 'Aucune', rarity: 'commun', src: 'base', colors: [] },
    { id: 'mascot:chat', kind: 'mascot', name: 'Le chat', rarity: 'rare', src: 'shop', gems: 500, colors: ['#f97316'] },
    { id: 'mascot:robot', kind: 'mascot', name: 'Robot', rarity: 'épique', src: 'shop', gems: 900, colors: ['#94a3b8'] },
    { id: 'mascot:renard', kind: 'mascot', name: 'Renard', rarity: 'épique', src: 'pass', colors: ['#ea580c'] },
    { id: 'mascot:dragon', kind: 'mascot', name: 'Dragon', rarity: 'légendaire', src: 'pass', colors: ['#16a34a'] },
    { id: 'mascot:k13', kind: 'mascot', name: 'Mascotte K13', rarity: 'légendaire', src: 'hq', hq: 40, colors: ['#21d4c6'] },
  ];
  const COS_BY_ID = Object.fromEntries(COSMETICS.map(c => [c.id, c]));
  const DEFAULT_EQ = { outfit: 'outfit:k13', theme: 'theme:base', neon: 'neon:cyan', mascot: 'mascot:none' };

  // ── Pass saison : 30 paliers, gratuit + premium ───────────────────────────────
  const PASS_TIERS = 30, PASS_XP = 1000; // 1 Hype gagnée = 1 XP, mission = 150 XP, coffre = 100 XP
  const PASS_REWARDS = Array.from({ length: PASS_TIERS }, (_, n) => {
    const t = n + 1;
    const free = t % 5 === 0 ? { gems: 50 } : t === 3 ? { cos: 'neon:violet' } : t === 12 ? { cos: 'outfit:streamer' } : t % 2 ? { warp: 30 } : null;
    const prem = { 1: { cos: 'outfit:pro' }, 4: { gems: 100 }, 6: { cos: 'mascot:renard' }, 9: { gems: 100 }, 10: { cos: 'theme:cyber' },
      14: { gems: 150 }, 15: { cos: 'neon:rgb' }, 18: { boost: 4 }, 20: { cos: 'theme:k13' }, 22: { gems: 150 }, 25: { boost: 24 },
      27: { gems: 200 }, 30: { cos: 'mascot:dragon' } }[t] || { warp: 60 };
    return { tier: t, free, prem };
  });

  const SHIFT_MS = 10e3;                // un lancement à la main = 10 s de travail
  const ABILITY = { x: 3, ms: 5 * 60e3, cooldown: 60 * 60e3 };
  const TROPHY_BONUS = 0.02;

  // ── État ──────────────────────────────────────────────────────────────────────
  const post = () => ({ lvl: 1, mgr: false, shift: 0, ab: 0, abReady: 0 });
  function create(now) {
    const s = {
      v: 3, coins: 0, gems: 0, earnedSeason: 0, earnedTotal: 0, trophies: 0, prestiges: 0,
      rooms: [post()], regie: post(), boutique: post(),
      stock: 0, surface: 0, boostUntil: 0, last: now,
      missions: [], missionSeq: 0, missionsDone: 0, chestDay: '', rewards: [],
      hq: 1, hypeSpent: 0,
      cos: { owned: Object.values(DEFAULT_EQ), eq: { ...DEFAULT_EQ } },
      pass: { id: '', xp: 0, premium: false, free: [], prem: [] },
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
    return Math.max(0, Math.min(k, capOf(s) - lvlOf(s, tg)));
  }
  const capOf = s => Math.min(MAX_LEVEL, maxLevel(s.hq || 1));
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
        if (lvl + k > capOf(s)) fail(`Niveau max ${capOf(s)} : monte ton QG pour aller plus haut.`);
        const c = levelCost(s, tg, k);
        if (c > s.coins * (1 + 1e-9)) fail('Pas assez de pièces.');
        s.coins = Math.max(0, s.coins - c);
        postOf(s, tg).lvl += k;
        return { levels: k };
      }
      case 'open': {
        const i = s.rooms.length;
        if (i >= ROOMS.length) fail('Toutes les salles sont ouvertes.');
        if (i >= maxRooms(s.hq || 1)) fail(`Ton QG accueille ${maxRooms(s.hq || 1)} salle(s) : monte-le pour en ouvrir plus.`);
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
        if (gain < 1) fail('Pas encore de trophée à gagner : continue dans ta division.');
        const keep = { trophies: s.trophies + gain, prestiges: s.prestiges + 1, earnedTotal: s.earnedTotal, gems: s.gems,
          missionSeq: s.missionSeq, missionsDone: s.missionsDone, chestDay: s.chestDay, boostUntil: s.boostUntil, rewards: s.rewards,
          hq: s.hq, hypeSpent: s.hypeSpent, cos: s.cos, pass: s.pass };
        Object.assign(s, create(now), keep);
        s.missions = []; fillMissions(s);
        return { trophies: gain };
      }
      case 'hq': {
        if (s.hq >= HQ_MAX) fail('QG au niveau maximum !');
        const c = hqCost(s.hq);
        const hype = Number(a.hype) || 0; // Hype disponible (calculée par le serveur)
        if (c.hype > hype) fail(`Il te faut ${c.hype.toLocaleString('fr-FR')} ⚡ Hype (tu en as ${Math.floor(hype).toLocaleString('fr-FR')}) : fais des défis K13 !`);
        if (c.coins > s.coins) fail('Pas assez de pièces.');
        s.coins -= c.coins; s.hypeSpent += c.hype; s.hq++;
        return { hq: s.hq, hype: c.hype };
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

  // ── Skins : achat en gemmes (le serveur vérifie la boutique du jour) ──────────
  function buyCosmetic(s, id) {
    const c = COS_BY_ID[id];
    if (!c || c.src !== 'shop') fail('Ce skin ne s\'achète pas.');
    if (s.cos.owned.includes(id)) fail('Tu l\'as déjà.');
    if (s.gems < c.gems) fail(`Il te faut ${c.gems} 💎.`);
    s.gems -= c.gems; s.cos.owned.push(id);
    return { bought: id };
  }
  function grantCosmetic(s, id) { if (COS_BY_ID[id] && !s.cos.owned.includes(id)) { s.cos.owned.push(id); return true; } return false; }
  // Boutique du jour : 4 skins tirés selon la date (les mêmes pour tout le monde)
  function dailyShop(day) {
    const pool = COSMETICS.filter(c => c.src === 'shop');
    let h = 0; for (const ch of String(day)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const out = [];
    while (out.length < Math.min(4, pool.length)) { h = (h * 1103515245 + 12345) >>> 0; const c = pool[h % pool.length]; if (!out.includes(c.id)) out.push(c.id); }
    return out;
  }

  // ── Pass saison ─────────────────────────────────────────────────────────────────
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

  // ── Divisions ────────────────────────────────────────────────────────────────────
  // Trophées selon les zéros gagnés au total (au-delà d'1 B) : de plus en plus durs à gagner, la partie ne s'emballe pas
  function trophiesTotal(earnedTotal) { const z = Math.log10(Math.max(1, earnedTotal)) - 8; return z > 1 ? Math.floor(8 * z * z) : 0; }
  function trophiesGain(s) { return Math.max(0, trophiesTotal(s.earnedTotal) - s.trophies); }

  // ── Missions : toujours 3 objectifs adaptés à la partie ───────────────────────
  function makeMission(s) {
    const seq = s.missionSeq++;
    const warp = [3, 4, 5, 3, 6, 8][seq % 6], gems = [0, 1, 0, 1, 0, 2][seq % 6];
    let kind = ['level', 'earn', 'post', 'level', 'hire', 'open'][seq % 6];
    if (kind === 'open' && (s.rooms.length >= maxRooms(s.hq || 1) || ROOMS[s.rooms.length].unlock > Math.max(incomePerSec(s, {}, 0), 1) * 3600)) kind = 'level';
    if (kind === 'hire') {
      const tg = [...s.rooms.map((_, i) => String(i)), 'regie', 'boutique'].find(x => !postOf(s, x).mgr);
      if (tg !== undefined) return { id: seq, kind, target: tg, goal: 1, warp, gems };
      kind = 'earn';
    }
    if (kind === 'open') return { id: seq, kind, goal: s.rooms.length + 1, warp, gems };
    if (kind === 'post' || kind === 'level') {
      const tg = kind === 'post' ? (bottleneck(s, {}, 0).who === 'boutique' ? 'boutique' : 'regie') : String(seq % s.rooms.length);
      const l = lvlOf(s, tg), nb = nextBoost(l), cap = capOf(s);
      if (l >= cap) return { id: seq, kind: 'earn', goal: Math.max(300, Math.round(incomePerSec(s, {}, 0) * 1800)), base: s.earnedSeason, warp, gems };
      return { id: seq, kind: 'level', target: tg, goal: Math.min(cap, nb && nb - l <= 30 ? nb : l + 10), warp, gems };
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
    CREW, HQ_MAX, HQ_STAGES, hqCost, maxRooms, maxLevel, capOf, hqStage, divisionName,
    COSMETICS, COS_BY_ID, DEFAULT_EQ, buyCosmetic, grantCosmetic, dailyShop, PASS_TIERS, PASS_XP, PASS_REWARDS, passTier, claimPass,
    create, clone, settle, act, rates, roomRate, postRate, incomePerSec, bottleneck, globalMult, levelCost, maxLevels, nextBoost, mgrCost, postOf, lvlOf, isPost,
    trophiesTotal, trophiesGain, fillMissions, missionProgress, missionLabel, claimMission, warp, earn, fmt, parseBig, working,
  };
}));
