/**
 * K13 Tycoon : moteur du jeu (partagé entre le site et le serveur, le serveur fait foi).
 * Tu diriges ton orga K13, vue de dessus :
 *  - La salle de jeu : ton équipe de joueurs pros (jusqu'à 5). Chaque joueur a son setup, son entraînement,
 *    son PR (façon Fortnite Tracker : 28 derniers jours, max 200 000, il peut baisser)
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
    { id: 'stream', name: 'Studio stream', emoji: '📺', cost: 4, r: 1.06, rev: 1, time: 1, mgr: 150, mgrName: 'Lucas', mgrRole: 'Modo Twitch', color: '#8b5cf6', gear: ['Webcam', 'Micro', 'Éclairage'] },
    { id: 'clips', name: 'Studio clips', emoji: '📱', cost: 60, r: 1.061, rev: 60, time: 3, mgr: 3000, mgrName: 'Inès', mgrRole: 'Monteuse', color: '#ec4899', gear: ['Logiciel de montage', 'PC de montage', 'Tablette graphique'] },
    { id: 'coaching', name: 'Salle de coaching', emoji: '🎯', cost: 720, r: 1.062, rev: 540, time: 6, mgr: 4e4, mgrName: 'Karim', mgrRole: 'Coach', color: '#22c55e', gear: ['Tableau tactique', 'Écran géant', 'Canapé VOD'] },
    { id: 'youtube', name: 'Studio YouTube', emoji: '🎬', cost: 8640, r: 1.063, rev: 4320, time: 12, mgr: 3e5, mgrName: 'Léa', mgrRole: 'Réalisatrice', color: '#ef4444', gear: ['Caméra 4K', 'Softbox', 'Décor'] },
    { id: 'merch', name: 'Boutique merch', emoji: '👕', cost: 311040, r: 1.064, rev: 51840, time: 24, mgr: 1.5e6, mgrName: 'Hugo', mgrRole: 'Vendeur', color: '#f59e0b', gear: ['Portants', 'Imprimante DTF', 'Comptoir'] },
    { id: 'spons', name: 'Bureau sponsors', emoji: '🤝', cost: 1.24416e7, r: 1.065, rev: 622080, time: 96, mgr: 6e7, mgrName: 'Sarah', mgrRole: 'Partenariats', color: '#0ea5e9', gear: ['Bureau', 'Machine à café', 'Écran de présentation'] },
    { id: 'lan', name: 'Salle LAN', emoji: '🖥️', cost: 5.971968e8, r: 1.066, rev: 7.46496e6, time: 384, mgr: 2e9, mgrName: 'Théo', mgrRole: 'Organisateur', color: '#6366f1', gear: ['Rangées de PC', 'Scène', 'Gradins'] },
    { id: 'agence', name: 'Agence esport', emoji: '🏢', cost: 2.6873856e10, r: 1.067, rev: 8.957952e7, time: 1536, mgr: 6e10, mgrName: 'Nora', mgrRole: 'Directrice', color: '#14b8a6', gear: ['Open space', 'Salle de réunion', 'Mur des trophées'] },
  ];
  // Un palier tous les 25 niveaux (×2) : le revenu suit le prix, la progression ne ralentit pas
  // Après l'agence, les pôles continuent sans fin : chaque nouveau pôle coûte ×25 et rapporte en proportion
  const EXTRA = [
    ['podcast', 'Studio podcast', '🎙️', 'stream', 'Malik', 'Animateur', ['Micros podcast', 'Table de mixage', 'Fond lumineux']],
    ['analyse', 'Salle d\'analyse', '📊', 'coaching', 'Jade', 'Analyste', ['Écrans de stats', 'Logiciel d\'analyse', 'Tableau des adversaires']],
    ['photo', 'Studio photo', '📸', 'youtube', 'Yanis', 'Photographe', ['Appareil photo', 'Flashs', 'Fond studio']],
    ['academie', 'Académie', '🎓', 'coaching', 'Camille', 'Formatrice', ['Postes élèves', 'Vidéoprojecteur', 'Bibliothèque de VOD']],
    ['presse', 'Salle de presse', '📰', 'spons', 'Rayan', 'Attaché de presse', ['Pupitre', 'Mur de logos', 'Caméras presse']],
    ['vr', 'Salle VR', '🥽', 'lan', 'Zoé', 'Animatrice VR', ['Casques VR', 'Tapis de jeu', 'Écran géant']],
    ['sport', 'Salle de sport', '🏋️', 'coaching', 'Bilal', 'Préparateur physique', ['Tapis de course', 'Haltères', 'Coin récup']],
    ['boutique2', 'Flagship store', '🛍️', 'merch', 'Lina', 'Responsable boutique', ['Vitrines', 'Cabines d\'essayage', 'Caisse connectée']],
    ['tv', 'Plateau TV', '📡', 'youtube', 'Hugo B.', 'Régisseur', ['Régie', 'Caméras plateau', 'Décor LED']],
    ['arena', 'Arène', '🏟️', 'lan', 'Inès B.', 'Directrice de l\'arène', ['Scène géante', 'Écrans géants', 'Tribunes']],
  ];
  const ROMAN = ['', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];
  const XCOLORS = ['#f97316', '#84cc16', '#06b6d4', '#a855f7', '#e11d48', '#0ea5e9', '#10b981', '#eab308', '#6366f1', '#ec4899'];
  for (let k = 0; ROOMS.length < 100; k++) {
    const [id, name, emoji, art, mgrName, mgrRole, gear] = EXTRA[k % EXTRA.length], round = Math.floor(k / EXTRA.length);
    const prev = ROOMS[ROOMS.length - 1], cost = prev.cost * 25, time = 900;
    ROOMS.push({ id: round ? `${id}${round + 1}` : id, name: name + ROMAN[round % ROMAN.length], emoji, art, cost, r: 1.068, rev: 2.2e-6 * cost * time, time, mgr: cost * 2, mgrName, mgrRole, color: XCOLORS[k % XCOLORS.length], gear });
  }
  // Mondes : chaque déménagement t'emmène dans une nouvelle ville (décor différent)
  // Chaque pays a ses propres villes (on déménage de ville en ville dans le même pays)
  const CITIES = {
    fr: ['Sète', 'Montpellier', 'Marseille', 'Lyon', 'Bordeaux', 'Toulouse', 'Nantes', 'Lille', 'Nice', 'Strasbourg', 'Rennes', 'Paris'],
    us: ['Austin', 'Miami', 'Las Vegas', 'Chicago', 'Atlanta', 'Seattle', 'Dallas', 'San Francisco', 'Boston', 'Los Angeles', 'Washington', 'New York'],
    kr: ['Busan', 'Incheon', 'Daegu', 'Gwangju', 'Daejeon', 'Ulsan', 'Suwon', 'Jeju', 'Seongnam', 'Goyang', 'Gangnam', 'Séoul'],
    jp: ['Fukuoka', 'Sapporo', 'Sendai', 'Hiroshima', 'Kobe', 'Nagoya', 'Kyoto', 'Yokohama', 'Osaka', 'Akihabara', 'Shibuya', 'Tokyo'],
    br: ['Recife', 'Salvador', 'Fortaleza', 'Manaus', 'Belém', 'Curitiba', 'Porto Alegre', 'Belo Horizonte', 'Brasília', 'Florianópolis', 'Rio', 'São Paulo'],
  };
  const WORLDS = CITIES.fr;
  // Chaque monde a son bonus (de la nouveauté à chaque déménagement)
  const WORLD_PERKS = [
    { text: 'Ville de départ' },
    { text: 'Boost du staff : 10 min au lieu de 5', abilityMs: 2 },
    { text: 'Équipements : +20 % par niveau (au lieu de +15 %)', gearX: 1.2 },
    { text: 'Cash cups : 2× plus de pièces', cupCoins: 2 },
    { text: 'Matériel des salles : -25 %', setupDisc: 0.25 },
    { text: 'Entraînement : -40 %', trainDisc: 0.4 },
    { text: 'Boost du staff : ×4 au lieu de ×3', abilityX: 4 },
    { text: 'Toutes les pièces : ×1,5', coins: 1.5 },
    { text: 'Cash cups : 3× plus de pièces', cupCoins: 3 },
    { text: 'Équipements : +25 % par niveau', gearX: 1.25 },
    { text: 'Matériel des salles : -40 %', setupDisc: 0.4 },
    { text: 'Toutes les pièces : ×2', coins: 2 },
  ];
  const worldPerk = s => (s && s.moves ? WORLD_PERKS[s.moves % WORLD_PERKS.length] : WORLD_PERKS[0]);
  const worldName = (s, moves) => { const n = moves === undefined ? (s.moves || 0) : moves, W = CITIES[(s && s.land) || 'fr'] || WORLDS; return W[n % W.length] + (n >= W.length ? ` ${Math.floor(n / W.length) + 1}` : ''); };
  const SPEED_AT = [25, 50, 75, 100];
  const PROFIT_AT = Array.from({ length: 36 }, (_, k) => 125 + k * 25);
  const ALL_AT = [25, 50, 100, 200, 300];
  const MAX_LEVEL = 1000;
  // Grands paliers d'un pôle (façon Idle Miner) : ×1,5 de production chacun, des gemmes la première fois (une
  // seule fois par pôle, même après un déménagement ou dans un autre pays), et une étoile de plus sur la carte.
  const TIER_AT = [100, 250, 500, 750, 1000];
  const TIER_NAMES = ['Bronze', 'Argent', 'Or', 'Platine', 'Diamant'];
  const TIER_X = 1.25, TIER_GEMS = [1, 1, 2, 3, 5];
  const FURNI_AT = [1, 10, 25, 50, 100, 150, 200, 300, 400, 600, 800, 1000]; // le pôle se remplit à ces niveaux
  const SHIFT_MS = 10e3;
  const ABILITY = { x: 3, ms: 5 * 60e3, cooldown: 60 * 60e3 };
  const GEAR_MAX = 5, GEAR_X = 1.15;
  const gearCost = (i, j, lvl) => ROOMS[i].cost * 2000 * Math.pow(10, j) * Math.pow(40, lvl);

  // ── Le matériel d'une salle (niveau 0 → 10 par objet) ─────────────────────────
  // Une salle par équipe : le matériel sert à tous ses joueurs et reste là quand un joueur part ou arrive.
  const SETUP = [
    { id: 'chair', name: 'Chaise', emoji: '🪑', base: 40, w: 1.0, tiers: ['Tabouret', 'Chaise de bureau', 'Chaise gaming', 'Chaise gaming RGB', 'Fauteuil pro'] },
    { id: 'mouse', name: 'Souris', emoji: '🖱️', base: 80, w: 1.4, tiers: ['Souris basique', 'Souris gaming', 'Souris légère', 'Souris pro 8 kHz'] },
    { id: 'keyboard', name: 'Clavier', emoji: '⌨️', base: 150, w: 1.2, tiers: ['Clavier de bureau', 'Clavier méca', 'Clavier 60 %', 'Clavier analogique'] },
    { id: 'headset', name: 'Casque', emoji: '🎧', base: 300, w: 1.1, tiers: ['Écouteurs', 'Casque gaming', 'Casque 7.1', 'Intras pro'] },
    { id: 'screen', name: 'Écran', emoji: '🖥️', base: 700, w: 1.6, tiers: ['Écran 60 Hz', 'Écran 144 Hz', 'Écran 240 Hz', 'Écran 360 Hz', 'Écran 540 Hz'] },
    { id: 'pc', name: 'PC', emoji: '💻', base: 2000, w: 1.8, tiers: ['Vieux PC', 'PC gamer', 'PC haut de gamme', 'PC de compétition'] },
    { id: 'led', name: 'Ambiance', emoji: '💡', base: 500, w: 0.5, tiers: ['Lampe', 'Bandeau LED', 'LED RGB', 'Néon perso'] },
    { id: 'mic', name: 'Micro et cam', emoji: '🎙️', base: 1200, w: 0.4, tiers: ['Micro du casque', 'Micro USB', 'Micro + webcam', 'Micro studio + cam 4K'] },
  ];
  const SETUP_MAX = 10;
  const noSetup = () => Object.fromEntries(SETUP.map(x => [x.id, 0]));
  const SETUP_GROWTH = 30;
  // Prix pour passer de lvl à lvl+1 : le plus haut entre un prix fixe et quelques heures de revenus de l'orga (hors boosts).
  // Les pièces montent très vite : sans ça, on maxait le setup en un jour (et le PR avec).
  const SETUP_HOURS = [0, 0.3, 0.75, 1.5, 3, 6, 10, 18, 30, 48];
  const baseIps = s => (s ? incomePerSec(s, {}, 0) : 0);
  // Prix fixes (ne suivent pas la richesse) ; chaque joueur en plus coûte ×8 plus cher à équiper que le précédent
  const PLAYER_PRICE_X = 8;
  // (stageX plus bas multiplie aussi ces prix selon le stade du local)
  const playerX = pIdx => Math.pow(PLAYER_PRICE_X, Math.max(0, Number(pIdx) || 0));
  // Stade du local : plus ton local a de pôles ouverts, plus le matériel et l'entraînement coûtent
  // (sinon, avec des revenus qui explosent, tout devient gratuit). Repart à zéro au déménagement.
  const HQ_X = 1.25;
  const stageX = s => (s && s.rooms ? Math.pow(10, HQ_X * Math.max(0, s.rooms.filter(r => r.lvl > 0).length - 6)) : 1);
  // Plancher : quelques minutes de revenus de l'orga (sans boost). Les revenus montent bien plus vite que
  // le nombre de pôles : sans plancher, un gros local maxait tout le matériel en quelques clics.
  // Repères : équiper un joueur à fond ≈ 45 min de revenus, l'entraîner à 100 ≈ 35 min (+10 % par joueur en plus).
  // Les prix d'un joueur sont FIXÉS à son arrivée dans l'orga (achat au mercato, carte, déménagement) :
  // ils dépendent des revenus et de la taille du local à ce moment-là, puis ne bougent plus.
  // Repères, en revenus du moment de l'arrivée : équiper à fond ≈ 7 h, entraîner à 100 ≈ 5 h (+25 % par joueur en plus).
  // Les derniers niveaux pèsent le plus (comme dans les idle games) : le max se mérite.
  const SETUP_MIN = [0.5, 0.8, 1.3, 2, 3, 4.5, 6.5, 9.5, 14, 20];
  const TRAIN_MIN = 0.08, TRAIN_MIN_R = 1.055;
  const floorX = pIdx => 1 + 0.25 * Math.max(0, Number(pIdx) || 0);
  function pinPrices(s, p) {
    if (!p) return;
    if (!(p.ipx > 0)) p.ipx = Math.max(1, baseIps(s));
    if (!(p.psx > 0)) p.psx = stageX(s);
    pinRoom(s, p.team || 0);
  }
  const unpin = p => { if (p) { delete p.ipx; delete p.psx; } };
  const pIps = (s, pIdx) => { const p = s && s.players && s.players[pIdx]; return p && p.ipx > 0 ? p.ipx : baseIps(s); };
  const pStage = (s, pIdx) => { const p = s && s.players && s.players[pIdx]; return p && p.psx > 0 ? p.psx : stageX(s); };
  // Prix d'une salle : fixés quand son premier joueur arrive (et à chaque déménagement). La 1re salle est la moins chère.
  function pinRoom(s, t) {
    const x = s.teams && s.teams[t]; if (!x || x.ipx > 0) return;
    x.ord = s.teams.filter(y => y.ipx > 0).length; x.ipx = Math.max(1, baseIps(s)); x.psx = stageX(s);
  }
  const roomOf = (s, t) => ((s && s.teams) || [])[Number(t) || 0] || {};
  const roomOrd = (s, t) => { const x = roomOf(s, t); return x.ipx > 0 ? x.ord || 0 : ((s && s.teams) || []).filter(y => y.ipx > 0).length; };
  const roomIps = (s, t) => { const x = roomOf(s, t); return x.ipx > 0 ? x.ipx : baseIps(s); };
  const roomStage = (s, t) => { const x = roomOf(s, t); return x.psx > 0 ? x.psx : stageX(s); };
  const setupOf = (s, t) => roomOf(s, t).setup || {};
  const setupLvl = (s, t, id) => setupOf(s, t)[id] || 0;
  const setupFloor = (item, lvl, s, t) => SETUP_MIN[lvl] * (0.5 + item.base / 2000) * 60 * roomIps(s, t) * floorX(roomOrd(s, t));
  const trainFloor = (lvl, s, pIdx) => TRAIN_MIN * Math.pow(TRAIN_MIN_R, lvl) * 60 * pIps(s, pIdx) * floorX(pIdx);
  const setupCost = (item, lvl, s, t = 0) => Math.round((1 - (worldPerk(s).setupDisc || 0)) * Math.max(item.base * Math.pow(SETUP_GROWTH, lvl) * playerX(roomOrd(s, t)) * roomStage(s, t), setupFloor(item, lvl, s, t)));
  const itemLow = it => (it.id === 'pc' ? 'PC' : it.name.toLowerCase());
  const setupTierName = (item, lvl) => item.tiers[Math.min(item.tiers.length - 1, Math.floor(lvl / (SETUP_MAX / item.tiers.length + 0.01)))];
  // Pannes : à force de jouer, un objet de la salle tombe en panne (un seul à la fois). Il ne compte plus tant qu'il n'est pas
  // réparé ; la réparation est immédiate et coûte quelques minutes de revenus. Jamais au début du jeu.
  const WEAR_MIN = 30, WEAR_VAR = 20, WEAR_FROM = 40, REPAIR_MIN = 4;
  const brokenOf = (s, t) => { const x = roomOf(s, t); return x.broken && setupLvl(s, t, x.broken) > 0 ? SETUP.find(i => i.id === x.broken) || null : null; };
  const repairCost = s => Math.max(100, Math.round(REPAIR_MIN * 60 * baseIps(s)));
  const brokenRooms = s => ((s && s.teams) || []).map((_, t) => t).filter(t => brokenOf(s, t) && s.players.some(p => (p.team || 0) === t));
  function wearRoom(s, t) {
    const x = s.teams[t]; if (!x || (s.stats.cups || 0) < WEAR_FROM || brokenOf(s, t)) return;
    const own = SETUP.filter(i => setupLvl(s, t, i.id) > 0); if (!own.length) return;
    x.wear = (x.wear || 0) + 1;
    const n = x.brk || 0, h = hash(`${x.game}-${n}-${s.moves || 0}`);
    if (x.wear < WEAR_MIN + h % WEAR_VAR) return;
    x.broken = own[(h >>> 8) % own.length].id; x.brk = n + 1; x.wear = 0;
  }
  const TRAIN = { base: 40, r: 1.38, max: 100 };
  const trainCost = (lvl, s, pIdx = 0) => Math.round((1 - (worldPerk(s).trainDisc || 0)) * Math.max(TRAIN.base * Math.pow(TRAIN.r, lvl) * playerX(pIdx) * pStage(s, pIdx), trainFloor(lvl, s, pIdx)));
  // Combien de niveaux d'entraînement on peut se payer d'un coup (bouton « Max »), et pour combien
  function trainMax(s, pIdx) {
    // (l'entraînement fait monter le PR, donc un peu les revenus et le prix suivant : on simule niveau par niveau)
    const pl = s.players[pIdx]; if (!pl) return { n: 0, total: 0 };
    const keep = pl.train || 0; let total = 0, n = 0;
    try {
      while ((pl.train || 0) < TRAIN.max) { const c = trainCost(pl.train || 0, s, pIdx); if (total + c > s.coins) break; total += c; pl.train = (pl.train || 0) + 1; n++; }
    } finally { pl.train = keep; }
    return { n, total };
  }

  // ── L'équipe : jusqu'à 5 joueurs ─────────────────────────────────────────────────
  // Chaque pays a un roster par jeu (6), avec le nombre de places du vrai format esport, plus un coach
  const PLAYER_MAX = 5, TEAM_MAX = 6;
  // Le fondateur (le joueur de départ, sans carte) a un numéro de carte négatif : il peut aller en réserve et changer de jeu
  const FOUNDER_CARD = -1000;
  // ── Pays : chaque pays est une partie à part (local, pièces de sa couleur, équipes, joueurs, déménagements, fans) ──
  // Ce qui est commun au compte : gemmes, skins, pass, boost acheté, tuto, offres.
  const COUNTRIES = [
    { id: 'fr', in: 'en France', name: 'France', flag: '🇫🇷', coin: 'pièces', color: '#ffd23f', hue: 0, unlock: 0 },
    { id: 'us', in: 'aux États-Unis', name: 'États-Unis', flag: '🇺🇸', coin: 'dollars', color: '#4ade80', hue: 85, unlock: 1 },
    { id: 'kr', in: 'en Corée du Sud', name: 'Corée du Sud', flag: '🇰🇷', coin: 'wons', color: '#60a5fa', hue: 170, unlock: 1 },
    { id: 'jp', in: 'au Japon', name: 'Japon', flag: '🇯🇵', coin: 'yens', color: '#f87171', hue: -45, unlock: 1 },
    { id: 'br', in: 'au Brésil', name: 'Brésil', flag: '🇧🇷', coin: 'reais', color: '#a3e635', hue: 40, unlock: 1 },
  ];
  // Un pays s'ouvre quand on a bien avancé dans les précédents : record de pièces gagnées dans UNE ville
  // (sans déménager) dans chaque pays d'avant. Les étoiles font monter ce record : il faut vraiment progresser.
  // + des jours de jeu (coffre du jour ouvert) : même en jouant à fond, un nouveau pays se mérite sur plusieurs jours
  const LAND_NEED = {
    us: { fr: 1e18 },                                  // ab en France
    kr: { fr: 1e27, us: 1e21 },                        // ae en France, ac aux États-Unis
    jp: { fr: 1e33, us: 1e27, kr: 1e21 },
    br: { fr: 1e39, us: 1e33, kr: 1e27, jp: 1e21 },
  };
  const LAND_MOVES = 0;
  const LAND_DAYS = { us: 3, kr: 7, jp: 14, br: 21 };
  const playDays = s => Math.max(s.chestDays || 0, s.streakBest || 0);
  const landDays = (s, id) => ({ have: playDays(s), need: LAND_DAYS[id] || 0 });
  const LAND_KEYS = ['coins', 'earnedTotal', 'runEarned', 'peakRun', 'earnings', 'rooms', 'players', 'forSale', 'teams', 'stats', 'last', 'missions', 'missionSeq', 'missionsDone', 'rep', 'moves', 'peakIps', 'fans', 'lastPlay', 'fanDecayAt', 'rewards'];
  const landOf = s => COUNTRIES.find(c => c.id === (s.land || 'fr')) || COUNTRIES[0];
  const landRec = (s, id) => ((s.land || 'fr') === id ? Math.max(s.peakRun || 0, s.runEarned || 0) : (l => (l ? Math.max(l.peakRun || 0, l.runEarned || 0) : 0))((s.lands || {})[id]));
  const landMoves = (s, id) => ((s.land || 'fr') === id ? s.moves || 0 : ((s.lands || {})[id] || {}).moves || 0);
  // Ce qu'il faut pour ouvrir un pays : [{ land, name, have, need }]
  const landNeed = (s, id) => Object.entries(LAND_NEED[id] || {}).map(([k, need]) => ({ land: k, name: (COUNTRIES.find(c => c.id === k) || {}).name, in: (COUNTRIES.find(c => c.id === k) || {}).in, have: landRec(s, k), need }));
  const landUnlocked = (s, id) => { const c = COUNTRIES.find(x => x.id === id); if (!c) return false; if (!LAND_NEED[id] || (s.lands || {})[id] || (s.land || 'fr') === id) return true; return landNeed(s, id).every(n => n.have >= n.need) && playDays(s) >= (LAND_DAYS[id] || 0); };
  // Record de pièces gagnées dans un pays (affichage)
  const bestEarned = s => Math.max(s.earnedTotal || 0, ...Object.values(s.lands || {}).map(l => l.earnedTotal || 0));
  // Tous les joueurs du compte, tous pays confondus (classement PR, mercato)
  const allPlayers = s => [...s.players, ...Object.values(s.lands || {}).flatMap(l => l.players || [])];
  function switchLand(s, id, now, name) {
    const cur = s.land || 'fr';
    if (id === cur) fail('Tu es déjà dans ce pays.');
    const c = COUNTRIES.find(x => x.id === id);
    if (!c) fail('Pays inconnu.');
    if (!landUnlocked(s, id)) {
      const n = landNeed(s, id).filter(x => x.have < x.need), d = landDays(s, id);
      const parts = n.map(x => `gagne ${fmt(x.need)} pièces dans une seule ville ${x.in}`);
      if (d.have < d.need) parts.push(`joue ${d.need} jours (coffre du jour ouvert : ${d.have}/${d.need})`);
      fail(`Pour ouvrir ${c.name}, ${parts.join(' et ')}.`);
    }
    s.lands = s.lands || {};
    const pack = {};
    for (const k of LAND_KEYS) pack[k] = s[k];
    s.lands[cur] = pack;
    const saved = s.lands[id];
    if (saved) { for (const k of LAND_KEYS) s[k] = saved[k]; delete s.lands[id]; }
    else {
      const f = create(now, name);
      for (const k of LAND_KEYS) s[k] = f[k];
      s.teams = defaultTeams(now);
      s.fans = 0; s.lastPlay = 0; s.fanDecayAt = 0; s.fullRule = { ...(s.fullRule || {}), [id]: 1 };
      const g = s.startGame || 'dropzone'; Object.assign(s.players[0], { game: g, team: teamIdxOf(s, g), slot: 0 });
    }
    s.land = id;
    migrate(s, now);
    return { land: id, fresh: !saved };
  }
  const TUTO_DONE = 99;
  const TEAMS_NEW = [{ cost: 0, poles: 0 }, { cost: 5e7, poles: 5 }, { cost: 5e12, poles: 10 }, { cost: 5e17, poles: 16 }, { cost: 5e22, poles: 22 }, { cost: 5e27, poles: 28 }, { cost: 5e32, poles: 34 }];
  // Recruter le joueur n : coût en pièces et nombre de pôles ouverts nécessaires ; talent de départ
  const RECRUIT = [
    { cost: 0, poles: 0, talent: 4 },
    { cost: 2e5, poles: 3, talent: 4 },
    { cost: 5e8, poles: 5, talent: 5 },
    { cost: 5e12, poles: 7, talent: 6 },
    { cost: 5e15, poles: 8, talent: 7 },
  ];
  // Recrues suivantes (autres équipes) : ×1 000 à chaque fois
  while (RECRUIT.length < PLAYER_MAX * TEAM_MAX) { const p = RECRUIT[RECRUIT.length - 1]; RECRUIT.push({ cost: p.cost * 1000, poles: Math.min(60, p.poles + 2), talent: Math.min(12, p.talent + 1) }); }
  const NAMES = ['Kazuo', 'Nyxen', 'Vlyn', 'Raffy', 'Tekko', 'Snowz', 'Mirox', 'Elyon', 'Zeyko', 'Jinx13', 'Ozark', 'Lunaa', 'Pyrok', 'Sk4ri', 'Draxx'];
  const SKINS = ['#f1c7a5', '#e0ac85', '#c68863', '#8d5a3b', '#5c3a24'];
  const HAIRS = ['#1f1611', '#4a2f1d', '#a0522d', '#e6c27a', '#111827', '#7c3aed'];
  const hash = str => { let h = 2166136261; for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
  function lookFor(seed) { const h = hash(seed); return { skin: h % SKINS.length, hair: (h >>> 3) % 4, hairColor: (h >>> 6) % HAIRS.length }; }
  // Un pro a toujours le même visage, partout (pack, album, équipe, QG), quel que soit l'exemplaire
  const proLook = (name, game) => lookFor(`pro-${game || 'dropzone'}-${String(name || '').toLowerCase()}`);
  // ── Nationalité et rôle (alchimie, comme le collectif de FIFA) ───────────────────────────
  // Tirés une fois pour toutes à partir de la carte (ou du joueur) : le mercato les affiche avant l'achat.
  const NATIONS = [
    { id: 'fr', flag: '🇫🇷', name: 'France', w: 30 }, { id: 'be', flag: '🇧🇪', name: 'Belgique', w: 8 }, { id: 'es', flag: '🇪🇸', name: 'Espagne', w: 8 },
    { id: 'de', flag: '🇩🇪', name: 'Allemagne', w: 8 }, { id: 'gb', flag: '🇬🇧', name: 'Royaume-Uni', w: 8 }, { id: 'ch', flag: '🇨🇭', name: 'Suisse', w: 6 },
    { id: 'it', flag: '🇮🇹', name: 'Italie', w: 6 }, { id: 'pt', flag: '🇵🇹', name: 'Portugal', w: 5 }, { id: 'nl', flag: '🇳🇱', name: 'Pays-Bas', w: 5 },
    { id: 'pl', flag: '🇵🇱', name: 'Pologne', w: 5 }, { id: 'ma', flag: '🇲🇦', name: 'Maroc', w: 4 }, { id: 'se', flag: '🇸🇪', name: 'Suède', w: 4 }, { id: 'br', flag: '🇧🇷', name: 'Brésil', w: 3 },
    // Pays des vrais joueurs pros seulement (jamais tirés pour un joueur inventé : poids 0)
    ...[['us', '🇺🇸', 'États-Unis'], ['ca', '🇨🇦', 'Canada'], ['kr', '🇰🇷', 'Corée du Sud'], ['cn', '🇨🇳', 'Chine'], ['jp', '🇯🇵', 'Japon'],
      ['dk', '🇩🇰', 'Danemark'], ['no', '🇳🇴', 'Norvège'], ['gr', '🇬🇷', 'Grèce'], ['si', '🇸🇮', 'Slovénie'], ['ro', '🇷🇴', 'Roumanie'],
      ['rs', '🇷🇸', 'Serbie'], ['lv', '🇱🇻', 'Lettonie'], ['lt', '🇱🇹', 'Lituanie'], ['ru', '🇷🇺', 'Russie'], ['tr', '🇹🇷', 'Turquie'],
      ['sa', '🇸🇦', 'Arabie saoudite'], ['au', '🇦🇺', 'Australie'], ['id', '🇮🇩', 'Indonésie'], ['my', '🇲🇾', 'Malaisie'], ['sg', '🇸🇬', 'Singapour'],
      ['mx', '🇲🇽', 'Mexique'], ['il', '🇮🇱', 'Israël'], ['ar', '🇦🇷', 'Argentine'], ['at', '🇦🇹', 'Autriche'], ['kw', '🇰🇼', 'Koweït'], ['ua', '🇺🇦', 'Ukraine'], ['eg', '🇪🇬', 'Égypte'], ['bh', '🇧🇭', 'Bahreïn'], ['cz', '🇨🇿', 'Tchéquie'], ['ps', '🇵🇸', 'Palestine'], ['mk', '🇲🇰', 'Macédoine du Nord'], ['ee', '🇪🇪', 'Estonie'], ['fi', '🇫🇮', 'Finlande'], ['by', '🇧🇾', 'Biélorussie'], ['ba', '🇧🇦', 'Bosnie'], ['iq', '🇮🇶', 'Irak'], ['cl', '🇨🇱', 'Chili'], ['jo', '🇯🇴', 'Jordanie'], ['tn', '🇹🇳', 'Tunisie'], ['hu', '🇭🇺', 'Hongrie'], ['nz', '🇳🇿', 'Nouvelle-Zélande'], ['md', '🇲🇩', 'Moldavie'], ['ph', '🇵🇭', 'Philippines'], ['tw', '🇹🇼', 'Taïwan'], ['kz', '🇰🇿', 'Kazakhstan'], ['th', '🇹🇭', 'Thaïlande'], ['hk', '🇭🇰', 'Hong Kong'], ['hr', '🇭🇷', 'Croatie'], ['vn', '🇻🇳', 'Viêt Nam'], ['pr', '🇵🇷', 'Porto Rico']]
      .map(([id, flag, name]) => ({ id, flag, name, w: 0 })),
  ];
  const ROLES = [
    { id: 'igl', name: 'IGL', emoji: '🧠', desc: 'Le leader : il annonce les stratégies' },
    { id: 'fragger', name: 'Fragger', emoji: '🔥', desc: 'Il va chercher les éliminations' },
    { id: 'support', name: 'Support', emoji: '🛡️', desc: 'Il couvre et aide ses coéquipiers' },
    { id: 'flex', name: 'Flex', emoji: '🔄', desc: 'Il s\'adapte à ce qui manque' },
  ];
  const natOf = id => NATIONS.find(n => n.id === id) || NATIONS[0];
  const COACH_ROLE = { id: 'coach', name: 'Coach', emoji: '📋', desc: 'Il prépare les matchs : niveau en cup et alchimie' };
  const roleOf = id => (id === 'coach' ? COACH_ROLE : ROLES.find(r => r.id === id) || ROLES[3]);
  function traitsFor(seed) {
    const W = NATIONS.reduce((a, n) => a + n.w, 0);
    let x = hash(`nat-${seed}`) % W, nat = NATIONS[0].id;
    for (const n of NATIONS) { if (x < n.w) { nat = n.id; break; } x -= n.w; }
    return { nat, role: ROLES[hash(`role-${seed}`) % ROLES.length].id };
  }
  // Nationalité / rôle enregistrés sur la carte (vrais joueurs pros) ; sinon tirés de l'id de la carte
  const cardTraits = c => ({ ...traitsFor(`c${c.id}`), ...(c && c.nat ? { nat: c.nat } : {}), ...(c && c.role ? { role: c.role } : {}), ...(c && c.coach ? { role: 'coach' } : {}), game: (c && c.game) || 'dropzone' });
  function ensureTraits(p) {
    if (p.nat && p.role) return p;
    const t = p.card > 0 ? traitsFor(`c${p.card}`) : p.founder || (p.id === 0 && !p.card) ? { nat: 'fr', role: 'igl' } : traitsFor(`${p.name}-${p.id}`);
    if (!p.nat) p.nat = t.nat; if (!p.role) p.role = t.role;
    return p;
  }
  // Alchimie d'un roster (0 → 100), comme le collectif de FIFA :
  //  - 40 % : les liens du terrain ; même pays = lien vert, même région = lien orange (demi), 2 liens max par joueur
  //  - 60 % : les rôles (variés, avec un IGL)
  //  - coach du même pays que ses joueurs : jusqu'à +15
  // Elle ajoute jusqu'à +5 de niveau en cup et en match ; le coach ajoute en plus +1 à +5 selon sa note.
  // Alchimie : un plus, qui compte moins que les stats et le setup. Les rôles comptent plus que les pays.
  // Liens : même pays = vert (lien plein), même région de jeu = orange (demi-lien)
  const CHEM_MAX = 5;
  const REGIONS = {
    eu: 'fr be es de gb ch it pt nl pl se no dk fi at ie cz sk hu ro bg gr hr rs si ba me mk al ua by ru lt lv ee is lu tr cy mt md ge am az xk',
    na: 'us ca mx', sa: 'br ar cl co pe uy py bo ec ve cr pa gt do pr',
    me: 'sa ae kw qa bh om jo lb iq eg ma dz tn ly ps sy ye ir',
    as: 'kr jp cn tw hk mo vn th ph my sg id in pk kz mn bd', oc: 'au nz',
  };
  const REGION_OF = {}; for (const [r, l] of Object.entries(REGIONS)) for (const c of l.split(' ')) REGION_OF[c] = r;
  const regionOf = nat => REGION_OF[nat] || `x-${nat}`;
  function chemistry(s, t, override, coachOverride) {
    const team = (s.teams || [])[t] || {}, F = formationOf(team) || FORMATIONS[1];
    const ps = (override || s.players.filter(p => (p.team || 0) === t)).map(ensureTraits), n = ps.length;
    const at = {}; for (const p of ps) if (p.slot >= 0) at[p.slot] = p;
    const deg = {}, same = {}, links = [];
    for (const [a, b] of F.links) {
      deg[a] = (deg[a] || 0) + 1; deg[b] = (deg[b] || 0) + 1;
      const A = at[a], B = at[b], ok = !!(A && B && A.nat === B.nat), reg = !ok && !!(A && B && regionOf(A.nat) === regionOf(B.nat));
      links.push({ a, b, on: !!(A && B), ok, reg });
      const v = ok ? 1 : reg ? 0.5 : 0;
      if (v) { same[a] = (same[a] || 0) + v; same[b] = (same[b] || 0) + v; }
    }
    const cRaw = coachOverride !== undefined ? coachOverride : team.coach;
    const coach = cRaw ? ensureTraits(cRaw) : null, lvl = coachLevel(coach);
    const coachNat = coach ? ps.filter(p => p.nat === coach.nat).length : 0;
    const natPts = ps.map(p => Math.min(2, same[p.slot] || 0));
    const round = x => Math.round(x * 10) / 10;
    if (n < 2) {
      const score = Math.min(100, coach && n ? Math.round(15 * coachNat / n) : 0);
      return { score, n, natPts, nat: 0, roles: 0, distinct: n, igl: ps.some(p => p.role === 'igl'), bonus: round(score / 100 * CHEM_MAX), coach: lvl, coachNat, links };
    }
    const maxPts = Object.values(at).reduce((a, p) => a + Math.min(2, deg[p.slot] || 0), 0) || 1;
    const nat = Math.min(1, natPts.reduce((a, b) => a + b, 0) / maxPts);
    const distinct = new Set(ps.map(p => p.role)).size, igl = ps.some(p => p.role === 'igl');
    const roles = Math.min(1, distinct / Math.min(ROLES.length, n)) * (igl ? 1 : 0.6);
    const score = Math.min(100, Math.round(40 * nat + 60 * roles + (coach ? 15 * coachNat / n : 0)));
    return { score, n, natPts, nat, roles, distinct, igl, bonus: round(score / 100 * CHEM_MAX), coach: lvl, coachNat, links };
  }
  function newPlayer(n, now, name) {
    return {
      id: n, team: 0, name: name || NAMES[(hash(now) + n) % NAMES.length], look: lookFor(`${now}-${n}`), talent: (RECRUIT[n] || RECRUIT[RECRUIT.length - 1]).talent,
      setup: {}, train: 0, // setup : ancien matériel par joueur (vide : il est maintenant dans la salle)
      cups: [], earnings: 0, stats: { cups: 0, wins: 0, top10: 0, best: null, peakPR: 0 },
    };
  }
  const teamPlayers = (s, t) => s.players.filter(p => (p.team || 0) === t);
  // Recruter dans l'équipe t (par défaut : la première qui a de la place)
  // Places : on débloque une place (chaise) avec des pièces, puis on la remplit avec un joueur du mercato
  const seatsOf = (s, t) => (s.teams && s.teams[t] ? gameOf(s.teams[t].game).seats : 0);
  const totalSeats = s => (s.teams || []).reduce((n, _, t) => n + seatsOf(s, t), 0);
  const freeSeats = s => (s.teams || []).reduce((n, _, t) => n + Math.max(0, seatsOf(s, t) - teamPlayers(s, t).length), 0);
  // Une équipe ne joue que si toutes ses places sont prises (comme en vrai : pas de tournoi 3 contre 3 à deux)
  const missingIn = (s, t) => Math.max(0, seatsOf(s, t) - teamPlayers(s, t).length);
  const fullTeam = (s, t) => seatsOf(s, t) > 0 && missingIn(s, t) === 0;
  const needFull = (s, t) => { const n = missingIn(s, t); if (n) fail(`Équipe incomplète : il manque ${n} joueur${n > 1 ? 's' : ''} pour jouer.`); };
  // Recrues gratuites : pour qu'on ne reste JAMAIS bloqué sans équipe complète (tout vendu, nouveau pays…). Débutants sans carte :
  // ni revente, ni sacrifice, et remplacés ils quittent l'équipe. Possible seulement quand aucune équipe n'est complète.
  const ROOKIE_CARD = -5000, ROOKIE_OVR = 54;
  const ROOKIES = ['Milo', 'Taro', 'Iris', 'Basti', 'Kiko', 'Zadig', 'Loris', 'Yuna', 'Swan', 'Rafi', 'Elio', 'Nino', 'Kenza', 'Mika', 'Sora', 'Timeo', 'Ulysse', 'Wendy', 'Zoey', 'Oscar'];
  const canRookies = s => !(s.teams || []).some((_, t) => fullTeam(s, t));
  function addRookie(s, t, now) {
    const n = s.rookies = (s.rookies || 0) + 1, g = teamGame(s, t);
    const p = newPlayer(s.players.length, now, uniqueName(s, ROOKIES[(n - 1) % ROOKIES.length]));
    // Son rôle : le premier qui manque à l'équipe (l'alchimie part du bon pied)
    const has = new Set(teamPlayers(s, t).map(q => q.role));
    Object.assign(p, { card: ROOKIE_CARD - n, rookie: true, ovr: ROOKIE_OVR, talent: cardTalent(ROOKIE_OVR), look: lookFor(`rookie-${n}`), game: g.id, team: t, slot: freeSlot(s, t), nat: s.land || 'fr', role: (ROLES.find(r => !has.has(r.id)) || ROLES[n % ROLES.length]).id });
    s.players.push(p); pinPrices(s, p);
    return p;
  }
  // Joueurs de la réserve qui peuvent prendre une place à ce jeu
  const canSit = (s, g) => (s.bench || []).filter(p => p.role !== 'coach' && (p.founder || (p.game || 'dropzone') === g));
  // Ce qui manque à une équipe, et ce qui peut la compléter tout de suite : bench = la réserve, free = des recrues gratuites
  const fillPlan = (s, t) => { const missing = missingIn(s, t), bench = Math.min(missing, canSit(s, teamGame(s, t).id).length); return { seats: seatsOf(s, t), have: teamPlayers(s, t).length, missing, bench, free: canRookies(s) ? missing - bench : 0 }; };
  // Complète une équipe d'un coup : les meilleurs joueurs de la réserve d'abord, puis (rookies) des recrues gratuites
  function fillTeam(s, t, now, rookies) {
    const g = teamGame(s, t).id, placed = [], free = [];
    while (missingIn(s, t)) {
      const b = canSit(s, g).sort((x, y) => (x.founder ? 1 : 0) - (y.founder ? 1 : 0) || playerOvr(y) - playerOvr(x))[0]; // le fondateur (tous les jeux) en dernier
      if (!b) break;
      placed.push(placeFromBench(s, b.card, t, now).name);
    }
    if (rookies) while (missingIn(s, t)) free.push(addRookie(s, t, now).name);
    return { team: t, placed, free, missing: missingIn(s, t) };
  }
  // Prochaine place à débloquer dans l'équipe t (par défaut : la première qui peut grandir)
  // (Ancien système de places à débloquer et d'équipes à créer : tout est ouvert désormais)
  const recruitInfo = () => null;
  const newTeamInfo = () => null;
  // ── Rosters : formations, liens d'alchimie, coach ─────────────────────────────────────
  // Positions sur le terrain (x, y en %) et liens entre positions : deux joueurs liés du même pays = alchimie.
  const FORMATIONS = {
    1: { pos: [[50, 50]], links: [] },
    2: { pos: [[28, 50], [72, 50]], links: [[0, 1]] },
    3: { pos: [[50, 25], [24, 74], [76, 74]], links: [[0, 1], [0, 2], [1, 2]] },
    4: { pos: [[50, 19], [17, 50], [83, 50], [50, 81]], links: [[0, 1], [0, 2], [1, 3], [2, 3], [1, 2]] },
    5: { pos: [[50, 19], [15, 48], [85, 48], [30, 80], [70, 80]], links: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 4], [3, 4]] },
  };
  const formationOf = t => FORMATIONS[gameOf((t || {}).game).seats];
  const defaultTeams = now => GAMES.map(g => ({ game: g.id, name: `${g.name.split(' ')[0]} Squad`, setup: noSetup(), tickets: TICKET_MAX, ticketAt: now || 0 }));
  const teamIdxOf = (s, game) => (s.teams || []).findIndex(t => t.game === game);
  // Note d'un coach → bonus de niveau de tout le roster en cup (+1 à +5)
  const coachLevel = c => (c ? Math.round((1 + Math.max(0, Math.min(1, ((c.ovr || 60) - 50) / 49)) * 4) * 10) / 10 : 0);
  function freeSlot(s, t) {
    const used = new Set(teamPlayers(s, t).map(p => p.slot));
    for (let k = 0; k < seatsOf(s, t); k++) if (!used.has(k)) return k;
    return -1;
  }
  // Remet chaque pays au format « un roster par jeu » : les joueurs gardent leur jeu ; ceux qui dépassent
  // les places de leur roster vont en réserve (le fondateur, sans carte, garde toujours sa place).
  function toRosters(s) {
    const old = Array.isArray(s.teams) && s.teams.length ? s.teams : [{ name: 'Drop Squad', game: 'dropzone' }];
    const ok = old.length === GAMES.length && GAMES.every((g, k) => old[k] && old[k].game === g.id);
    for (const p of s.players) if (!p.game) p.game = (old[p.team || 0] || {}).game || 'dropzone';
    if (!Array.isArray(s.bench)) s.bench = [];
    if (ok) {
      // positions manquantes
      s.teams.forEach((_, k) => { const ps = teamPlayers(s, k), used = new Set(); for (const p of ps) { if (!(p.slot >= 0) || used.has(p.slot)) p.slot = undefined; else used.add(p.slot); } for (const p of ps) if (p.slot === undefined) p.slot = freeSlot(s, k); });
      return false;
    }
    const teams = GAMES.map(g => { const o = old.find(t => (t.game || 'dropzone') === g.id); return { game: g.id, name: (o && o.name) || `${g.name.split(' ')[0]} Squad`, ...(o && o.coach ? { coach: o.coach } : {}), ...(o && Number.isFinite(o.tickets) ? { tickets: o.tickets, ticketAt: o.ticketAt } : {}), ...(o && o.setup ? { setup: o.setup } : {}) }; });
    const keep = new Set();
    GAMES.forEach((g, k) => {
      const ps = s.players.filter(p => p.game === g.id).sort((a, b) => (a.card > 0 ? 1 : 0) - (b.card > 0 ? 1 : 0) || ratingOf(b) - ratingOf(a));
      ps.forEach((p, i) => { if (i < g.seats || !(p.card > 0)) { p.team = k; p.slot = Math.min(i, g.seats - 1); keep.add(p); } });
    });
    const out = s.players.filter(p => !keep.has(p));
    s.players = s.players.filter(p => keep.has(p));
    s.players.forEach((p, k) => { p.id = k; });
    for (const p of out) { delete p.slot; s.bench.push(p); }
    s.teams = teams;
    if (out.length) s.missions = (s.missions || []).filter(m => m.kind !== 'setup');
    return true;
  }
  // Le matériel des joueurs (avant) passe à leur salle : pour chaque objet, le meilleur niveau de l'équipe. Personne n'y perd.
  function toRooms(s) {
    s.teams.forEach(x => { x.setup = { ...noSetup(), ...(x.setup || {}) }; });
    for (const p of [...s.players, ...(s.bench || [])]) {
      if (!p.setup || !Object.keys(p.setup).length) { p.setup = {}; continue; }
      const x = s.teams[s.players.includes(p) ? p.team || 0 : teamIdxOf(s, p.game || 'dropzone')];
      if (x) for (const i of SETUP) x.setup[i.id] = Math.min(SETUP_MAX, Math.max(x.setup[i.id] || 0, Number(p.setup[i.id]) || 0));
      p.setup = {};
    }
    // Prix de la salle : ceux du joueur le moins cher de l'équipe
    s.teams.forEach((x, t) => {
      const ps = s.players.filter(p => (p.team || 0) === t && p.ipx > 0); if (x.ipx > 0 || !ps.length) return;
      x.ord = s.teams.filter(y => y.ipx > 0).length; x.ipx = Math.min(...ps.map(p => p.ipx)); x.psx = Math.min(...ps.map(p => p.psx || 1));
    });
    s.missions = (s.missions || []).filter(m => m && (m.kind !== 'setup' || m.t !== undefined));
  }
  // Pseudo unique dans l'orga (« Pruzen » deux fois → « Pruzen 2 »)
  const uniqueName = (s, n, except) => { const used = new Set(s.players.filter(p => p !== except).map(p => p.name.toLowerCase())); if (!used.has(n.toLowerCase())) return n; for (let k = 2; ; k++) { const c = `${n.slice(0, 13)} ${k}`; if (!used.has(c.toLowerCase())) return c; } };
  const openPoles = s => s.rooms.filter(r => r.lvl > 0).length;

  // Niveau d'un joueur (0 → 100) : sa note d'abord (4 → 44), puis le matériel de sa salle (20), l'entraînement (18)
  // et l'expérience en cups (18). Un 95 avec une salle moyenne reste donc devant un 60 avec une salle au max.
  const SETUP_WMAX = SETUP.reduce((t, x) => t + x.w * SETUP_MAX, 0);
  const ROOM_PTS = 20, TRAIN_PTS = 18, EXP_PTS = 18;
  const talentPts = p => Math.max(4, Math.min(44, 4 + (playerOvr(p) - 58)));
  const roomPts = (s, t) => { const br = brokenOf(s, t); return Math.round(SETUP.reduce((a, x) => a + (br === x ? 0 : x.w * setupLvl(s, t, x.id)), 0) / SETUP_WMAX * ROOM_PTS * 10) / 10; };
  // Ce qu'un objet apporte (ou fait perdre quand il est en panne)
  const itemPts = (s, t, it) => Math.round(it.w * setupLvl(s, t, it.id) / SETUP_WMAX * ROOM_PTS * 10) / 10;
  // s : la partie (sans elle, le joueur est compté sans salle : réserve, mercato)
  function ratingOf(p, s) {
    const train = (p.train || 0) / TRAIN.max * TRAIN_PTS;
    const exp = EXP_PTS * (1 - Math.exp(-(p.stats.cups || 0) / 3000));
    return Math.min(100, Math.round((talentPts(p) + (s && s.teams ? roomPts(s, p.team || 0) : 0) + train + exp) * 10) / 10);
  }
  // Compatible : un joueur, ou toute l'équipe (meilleur joueur)
  const rating = (x, s) => (x.players ? Math.max(0, ...x.players.map(p => ratingOf(p, x))) : ratingOf(x, s));

  // ── Cash cups ──────────────────────────────────────────────────────────────────
  // PR de base (×1) : [place max, PR]. Chaque type de cup le multiplie (×1 → ×8). Réglé pour que le PR suive le niveau
  // sans palier bloquant : niveau 25 ≈ 14 000, 45 ≈ 30 000, 65 ≈ 65 000, 85 ≈ 115 000, au max 200 000.
  // 1 cup ≈ 2 jours sur Fortnite : le PR d'un joueur = ses 90 dernières cups (≈ 6 mois), les plus vieilles s'effacent.
  const PR_TABLE = [[1, 1000], [2, 900], [3, 850], [4, 825], [5, 800], [6, 775], [7, 750], [8, 725], [9, 700], [10, 625], [15, 600], [20, 550], [25, 500], [30, 475],
    [40, 425], [50, 375], [60, 325], [70, 300], [80, 275], [90, 250], [100, 225], [150, 200], [200, 175], [250, 150], [300, 125], [400, 100], [500, 50],
    [1000, 20], [2500, 15], [5000, 10], [7500, 5], [10000, 0]];
  const CUPS = [
    { id: 'open', name: 'Cash Cup ouverte', short: 'Ouverte', mult: 1, fx: 0.5, minPR: 0, diff: 0, players: 10000, prize: [[1, 100], [10, 40], [50, 15], [100, 5]] },
    { id: 'cash', name: 'Cash Cup', short: 'Cash Cup', mult: 2.5, fx: 1, minPR: 1000, diff: 18, players: 15000, prize: [[1, 400], [10, 150], [50, 50], [200, 20], [500, 10]] },
    { id: 'elite', name: 'Cash Cup Élite', short: 'Élite', mult: 4, fx: 2, minPR: 6000, diff: 34, players: 10000, prize: [[1, 1000], [10, 400], [50, 150], [200, 60], [1000, 15]] },
    { id: 'qualif', name: 'Royale Series · Qualifs', short: 'Qualifs', mult: 6, fx: 3, minPR: 18000, diff: 50, players: 10000, prize: [[1, 2500], [10, 1000], [50, 300], [300, 100], [1000, 30]] },
    { id: 'semi', name: 'Royale Series · Demi-finale', short: 'Demi', mult: 7, fx: 4, minPR: 40000, diff: 64, players: 5000, prize: [[1, 5000], [10, 2000], [50, 700], [300, 200], [1000, 60]] },
    { id: 'final', name: 'Royale Series · Grande finale', short: 'Finale', mult: 8, fx: 5, minPR: 80000, diff: 78, players: 1000, prize: [[1, 20000], [3, 10000], [10, 5000], [50, 1500], [100, 800], [300, 200]] },
  ];
  const LEGACY_CUPS = { d4: 'Cash Cup · Division 4', d3: 'Cash Cup · Division 3', d2: 'Cash Cup · Division 2', d1: 'Cash Cup · Division 1', fncs: 'Royale Series · Grande finale' };
  // Chaque jeu a ses propres tournois (mêmes 6 niveaux, du plus ouvert à la grande finale)
  const GAME_CUPS = {
    nitro: ['Tournoi du garage', 'Open 3 contre 3', 'Coupe régionale', 'Turbo Major · Qualifs', 'Turbo Major · Playoffs', 'Championnat du monde Turbo'],
    board: ['Lobby ouvert', 'Coupe des 8', 'Coupe des stratèges', 'Grand Lobby · Qualifs', 'Grand Lobby · Demi-finale', 'Championnat du monde Arena'],
    clutch: ['Open 5 contre 5', 'Ligue espoirs', 'Ligue pro', 'Major · Qualifs', 'Major · Playoffs', 'Mondial tactique'],
    lanes: ['Ligue amateur', 'Ligue régionale', 'Ligue pro', 'Playoffs d\'Europe', 'Mondial des Lanes · Demi-finale', 'Mondial des Lanes · Finale'],
    frontline: ['Open 4 contre 4', 'Ligue espoirs 4v4', 'Ligue pro 4v4', 'Major 4v4 · Qualifs', 'Major 4v4 · Demi-finale', 'Championnat du monde 4v4'],
  };
  const cupName = (id, game) => { const k = CUPS.findIndex(c => c.id === id); return (GAME_CUPS[game] || [])[k] || (CUPS[k] || {}).name || LEGACY_CUPS[id] || id; };
  const PR_MAX = 200000, PR_CUPS = 90, PR_DAYS = 180;
  const TICKET_MS = 15 * 60e3, TICKET_MAX = 8;
  const lookup = (table, place) => { for (const [max, v] of table) if (place <= max) return v; return 0; };
  const cupFor = pr => [...CUPS].reverse().find(c => pr >= c.minPR);
  const cupsFor = pr => CUPS.filter(c => pr >= c.minPR);
  // PR d'un joueur (ses 90 dernières cups) ; pour l'équipe : le meilleur joueur
  // Inactivité : un joueur qui ne joue plus perd son PR petit à petit (rien pendant 7 jours, puis -1/30 par jour : tout est perdu
  // après 37 jours). La perte devient définitive à sa cup suivante (bakeIdle) : revenir ne rend pas le PR d'avant.
  // Site fermé jusqu'à l'ouverture du 16 janvier 2027 (services/ouverture.js) : ces jours-là ne comptent pas comme de l'inactivité
  const PAUSE = [Date.UTC(2026, 11, 25, 22), Date.UTC(2027, 0, 15, 23)], PAUSE_DAYS = ['2026-12-24', '2027-01-15'], PAUSE_BACK = ['2027-01-16', '2027-01-17'];
  const awake = (a, b) => (b - a) - Math.max(0, Math.min(b, PAUSE[1]) - Math.max(a, PAUSE[0])); // temps écoulé, pause déduite
  const PR_IDLE_DAYS = 7, PR_IDLE_FADE = 30;
  const lastCupAt = p => (p.cups.length ? p.cups[p.cups.length - 1].t || 0 : 0);
  function idleFactor(p, now) {
    const t = lastCupAt(p); if (!t || !now) return 1;
    const d = awake(t, now) / 86400e3 - PR_IDLE_DAYS;
    return d <= 0 ? 1 : Math.max(0, 1 - d / PR_IDLE_FADE);
  }
  function bakeIdle(p, now) {
    const f = idleFactor(p, now);
    if (f < 1) for (const c of p.cups) c.pr = Math.floor(c.pr * f);
    return f;
  }
  function prOf(x, now) {
    if (x.players) return Math.max(0, ...x.players.map(p => prOf(p, now)));
    return Math.floor(Math.min(PR_MAX, x.cups.slice(-PR_CUPS).reduce((t, c) => t + c.pr, 0)) * idleFactor(x, now));
  }
  // PR que le joueur va perdre à sa prochaine cup (la plus vieille sort des 90)
  const prDropNext = p => (p.cups.length >= PR_CUPS ? p.cups[p.cups.length - PR_CUPS].pr : 0);
  // PR d'une orga pour un jeu : ses 5 meilleurs joueurs de ce jeu
  const gamePR = (players, game, now) => players.filter(p => (p.game || 'dropzone') === game).map(p => prOf(p, now)).sort((a, b) => b - a).slice(0, 5).reduce((t, x) => t + x, 0);
  const bestPlayer = (s, now) => s.players.reduce((b, p, i) => (prOf(p, now) > prOf(s.players[b], now) ? i : b), 0);
  // Tickets d'une ÉQUIPE (un roster) : 1 toutes les 15 min, 8 max. Un ticket = un tournoi joué par toute l'équipe.
  // Ils ne suivent pas les joueurs : en échanger avec la réserve ne redonne jamais de ticket.
  function tickets(x, now) {
    const at = x.ticketAt || 0, k = Math.max(0, Math.floor((now - at) / TICKET_MS)), n = Math.min(TICKET_MAX, (x.tickets || 0) + k);
    return { n, next: n >= TICKET_MAX ? null : at + (k + 1) * TICKET_MS, full: n >= TICKET_MAX ? null : at + (TICKET_MAX - (x.tickets || 0)) * TICKET_MS };
  }
  function syncTickets(x, now) {
    const k = Math.floor((now - x.ticketAt) / TICKET_MS);
    if (k > 0) { x.tickets = Math.min(TICKET_MAX, x.tickets + k); x.ticketAt += k * TICKET_MS; }
    if (x.tickets >= TICKET_MAX) x.ticketAt = Math.max(x.ticketAt, now - TICKET_MS + 1);
  }
  function useTicket(s, t, now) {
    const x = s.teams[t]; syncTickets(x, now);
    if (x.tickets < 1) fail('Plus de ticket : le prochain arrive bientôt.');
    x.tickets--; if (x.tickets === TICKET_MAX - 1) x.ticketAt = now;
    wearRoom(s, t);
  }
  function addTickets(x, n, now) { syncTickets(x, now); x.tickets = Math.min(TICKET_MAX, x.tickets + n); if (x.tickets >= TICKET_MAX) x.ticketAt = now; }
  const fillTickets = (s, now) => { for (const x of s.teams) { x.tickets = TICKET_MAX; x.ticketAt = now; } };
  // Tournois que l'équipe t peut lancer maintenant (0 si elle est incomplète)
  const teamTk = (s, t, now) => (s.teams[t] && fullTeam(s, t) ? tickets(s.teams[t], now).n : 0);
  const readyTeams = (s, now) => (s.teams || []).map((_, t) => t).filter(t => teamTk(s, t, now) > 0);
  // Prochain ticket, et moment où toutes les équipes sont pleines (rappel sur le téléphone)
  const activeTeams = s => (s.teams || []).filter((_, t) => fullTeam(s, t));
  const nextTicketAt = (s, now) => activeTeams(s).map(x => tickets(x, now).next).filter(Boolean).sort((a, b) => a - b)[0] || null;
  const ticketsFullAt = (s, now) => activeTeams(s).map(x => tickets(x, now).full).filter(Boolean).sort((a, b) => b - a)[0] || null;
  // Recharge en gemmes : prix par joueur de l'équipe ; sans équipe précise, toutes celles qui ne sont pas pleines
  function refillCost(s, gems, now, t) {
    const list = (s.teams || []).map((_, k) => k).filter(k => (t === undefined || k === t) && fullTeam(s, k) && tickets(s.teams[k], now).n < TICKET_MAX);
    return { teams: list, gems: gems * list.reduce((n, k) => n + teamPlayers(s, k).length, 0), tickets: list.reduce((n, k) => n + TICKET_MAX - tickets(s.teams[k], now).n, 0) };
  }
  // Cup jouée par défaut : la préférée si le joueur y a accès, sinon celle qui rapporte le plus de PR à son niveau.
  // (Avant : toujours la plus haute débloquée, même bien trop dure : le PR retombait et restait bloqué.)
  const defaultCup = (p, now, s) => { const pr = prOf(p, now), pref = CUPS.find(c => c.id === p.cupPref); return pref && pr >= pref.minPR ? pref.id : bestCup(ratingOf(p, s), pr).id; };
  const bestCup = (R, pr) => cupsFor(pr).reduce((b, c) => (meanPR(R, c) > meanPR(R, b) ? c : b));
  const teamTickets = (s, now) => (s.teams || []).reduce((n, _, t) => n + teamTk(s, t, now), 0);
  // Loi normale (Box-Muller) et sa fonction de répartition
  const gauss = rnd => Math.sqrt(-2 * Math.log(Math.max(1e-12, rnd()))) * Math.cos(2 * Math.PI * rnd());
  const phi = z => 0.5 * (1 + Math.tanh(0.7978845608 * (z + 0.044715 * z * z * z)));
  // PR moyen d'une cup pour un niveau donné (même tirage que playCup : 1,9 × tanh + hasard)
  const phiInv = q => { let a = -7, b = 7; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (phi(m) < q) a = m; else b = m; } return (a + b) / 2; };
  const cutZ = {}, meanMemo = new Map();
  function meanPR(R, cup) {
    const r = Math.round(R), key = `${cup.id}|${r}`;
    if (meanMemo.has(key)) return meanMemo.get(key);
    const cuts = cutZ[cup.id] || (cutZ[cup.id] = PR_TABLE.filter(([m]) => m < cup.players).map(([m, v]) => [phiInv(1 - m / cup.players), v]));
    const mu = 1.9 * Math.tanh((r - cup.diff) / 20);
    let prev = 0, tot = 0;
    for (const [z, v] of cuts) { const q = 1 - phi((z - mu) / 0.9); tot += Math.max(0, q - prev) * v; prev = Math.max(prev, q); }
    tot = (tot + (1 - prev) * lookup(PR_TABLE, cup.players)) * cup.mult;
    meanMemo.set(key, tot); return tot;
  }
  // Jeux d'équipe : le PR suit la place AFFICHÉE (2e sur 8 rapporte vraiment plus que 5e), réparti pour que la moyenne
  // reste celle d'une cup Drop Royale au même niveau. pos → place du format (bracket : 1, 2, 3, 5, 9, 17…)
  const PLACE_X = 0.75;
  function teamPR(R, cup, g, N, place, table) {
    const shown = k => (g.format === 'bracket' && k > 1 ? Math.pow(2, Math.ceil(Math.log2(k)) - 1) + 1 : k);
    const w = pl => Math.pow(Math.max(0, 1 - Math.log2(pl) / Math.log2(N)), 1.5) + (pl < N ? 0.01 : 0);
    const mu = 1.9 * Math.tanh((R - cup.diff) / 20), cdf = x => (x >= 1 ? 1 : 1 - phi((phiInv(1 - x) - mu) / 0.9));
    let prev = 0, tot = 0;
    for (let k = 1; k <= N; k++) { const q = cdf(Math.pow(k / N, 1 / PLACE_X)); tot += (q - prev) * w(shown(k)); prev = q; }
    let p2 = 0, mean = 0;
    for (const [m, v] of table) { const q = cdf(m / cup.players); mean += Math.max(0, q - p2) * v; p2 = Math.max(p2, q); if (m >= cup.players) break; }
    return tot > 0 ? Math.min(lookup(table, 1), mean * w(place) / tot) * cup.mult : 0;
  }
  // PR vers lequel un joueur tend à son niveau actuel (90 cups dans la cup qui lui va le mieux)
  const targetPR = R => { let pr = 0; for (let k = 0; k < CUPS.length; k++) pr = Math.max(pr, meanPR(R, bestCup(R, pr)) * PR_CUPS); return Math.min(PR_MAX, Math.round(pr / 100) * 100); };
  const playerIdx = (s, x) => { const i = Number(x || 0); if (!Number.isInteger(i) || !s.players[i]) fail('Joueur inconnu.'); return i; };
  // Une cup : la place dépend du niveau du joueur face au niveau du tournoi, avec du hasard (comme en vrai)
  function playCup(s, now, { p: pi = 0, cup: cupId, rnd = Math.random, hypeBonus = 0, table = PR_TABLE, free = false, taken = null } = {}) {
    const i = playerIdx(s, pi), p = s.players[i];
    if (!free) { needFull(s, p.team || 0); if (tickets(s.teams[p.team || 0], now).n < 1) fail('Plus de ticket : le prochain arrive bientôt.'); }
    const chem = chemistry(s, p.team || 0), pr0 = prOf(p, now), R = ratingOf(p, s) + chem.bonus + chem.coach;
    const cup = cupId ? CUPS.find(c => c.id === cupId) : bestCup(R, pr0);
    if (!cup) fail('Cup inconnue.');
    if (pr0 < cup.minPR) fail(`Il faut ${prFmt(cup.minPR)} PR pour jouer la ${cup.name}.`);
    // L'écart de niveau compte, mais plafonné : même un joueur au max ne gagne pas une cup sur trois
    // (top 1 : environ 2 % en cup à 10 000 joueurs, 9 % en finale à 1 000, pour un joueur bien au-dessus du niveau)
    let z = 1.9 * Math.tanh((R - cup.diff) / 20) + gauss(rnd) * 0.9;
    if (!(s.stats.cups > 0)) z = Math.max(z, 2.6); // la toute première cup de l'orga se passe très bien (top 50)
    let place = Math.max(1, Math.min(cup.players, Math.ceil(cup.players * (1 - phi(z)))));
    // Joueurs de la même orga dans la même cup : deux joueurs ne finissent jamais à la même place
    if (taken) {
      const used = taken[cup.id] = taken[cup.id] || new Set();
      let up = place, down = place;
      while (used.has(place)) { if (++up <= cup.players && !used.has(up)) place = up; else if (--down >= 1 && !used.has(down)) place = down; }
      used.add(place);
    }
    const pr = Math.round(lookup(table, place) * cup.mult * (1 + hypeBonus));
    const prize = Math.round(lookup(cup.prize, place) * ((p.ovr || 0) >= 95 ? ICON_PRIZE_X : 1));
    if (!free) useTicket(s, p.team || 0, now);
    bakeIdle(p, now);
    p.cups.push({ t: now, cup: cup.id, place, pr, prize });
    if (p.cups.length > PR_CUPS) p.cups = p.cups.slice(-PR_CUPS);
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
    const minutes = (place === 1 ? 30 : place <= 10 ? 15 : place <= 100 ? 6 : place <= 1000 ? 2 : 1) * (worldPerk(s).cupCoins || 1);
    const coins = warp(s, minutes * 60, now, {});
    // Fan base du pays : les bons résultats attirent des fans
    const fans = Math.round((place === 1 ? 400 : place <= 10 ? 90 : place <= 100 ? 20 : place <= 1000 ? 4 : 1) * cup.fx);
    s.fans = (s.fans || 0) + fans; s.lastPlay = now;
    return { p: i, name: p.name, cup: cup.id, cupName: cup.name, mult: cup.mult, players: cup.players, place, pr, prize, coins, fans, prTotal: pr1, prDelta: pr1 - pr0, rating: Math.round(R * 10) / 10, chem: chem.bonus };
  }

  // Une manche Drop Royale (1 ticket de l'équipe) : tous ses joueurs jouent en même temps
  // (même cup = même lobby : places toutes différentes).
  function playRound(s, now, { team = 0, rnd = Math.random, hypeBonus = 0, table = PR_TABLE, cupOf = null } = {}) {
    const line = s.players.map((p, i) => ({ p, i })).filter(x => (x.p.team || 0) === team);
    needFull(s, team);
    useTicket(s, team, now);
    const taken = {}, res = line.map(({ p, i }) => playCup(s, now, { p: i, cup: cupOf ? cupOf(p) : defaultCup(p, now, s), rnd, hypeBonus, table, taken, free: true })).sort((a, b) => a.place - b.place);
    duelAdd(s, now, duelPoints(res[0].place, res[0].players));
    return res;
  }
  // Tous les tickets de l'équipe Drop Royale, manche après manche
  function playSession(s, now, opts = {}) {
    const t = opts.team === undefined ? teamIdxOf(s, 'dropzone') : opts.team, rounds = [];
    while (rounds.length < TICKET_MAX && teamTk(s, t, now) > 0) rounds.push(playRound(s, now, { ...opts, team: t }));
    return rounds;
  }

  // ── Esport Tycoon : une division par jeu ─────────────────────────────────────────────
  // Chaque équipe joue à un jeu. Drop Royale (battle royale) garde les cash cups individuelles ; les autres jeux
  // se jouent en équipe complète, chacun avec son format. Noms inventés (pas de licence d'éditeur).
  const GAMES = [
    { id: 'dropzone', name: 'Drop Royale', genre: 'Battle royale', size: 1, seats: 3, format: 'cups', emoji: '🪂', color: '#7c5cff', desc: 'Grandes cups à classement : chaque joueur joue seul, des milliers d\'adversaires.' },
    { id: 'nitro', name: 'Turbo Ball', genre: 'Foot en voiture', size: 3, seats: 3, format: 'bracket', teams: 32, bo: 5, emoji: '🚗', color: '#0ea5e9', poles: 5, desc: 'Tournoi à élimination en BO5, à 3 contre 3.' },
    { id: 'board', name: 'Auto Arena', genre: 'Auto-battler', size: 1, seats: 2, format: 'lobby', lobby: 8, emoji: '♟️', color: '#f59e0b', poles: 7, desc: 'Lobbys de 8 joueurs : il faut finir dans le top 4.' },
    { id: 'clutch', name: 'Bomb Squad', genre: 'FPS tactique', size: 5, seats: 5, format: 'bracket', teams: 64, bo: 3, emoji: '🎯', color: '#ef4444', poles: 10, desc: 'Gros bracket en BO3, à 5 contre 5 : la cohésion paie.' },
    { id: 'lanes', name: 'Three Lanes', genre: 'MOBA', size: 5, seats: 5, format: 'league', teams: 8, bo: 3, emoji: '🛡️', color: '#22c55e', poles: 16, desc: 'Ligue de 8 équipes en BO3 : la régularité sur 7 matchs.' },
    { id: 'frontline', name: 'Frontline', genre: 'FPS', size: 4, seats: 4, format: 'bracket', teams: 16, bo: 5, emoji: '💥', color: '#64748b', poles: 22, desc: 'Bracket court en BO5, à 4 contre 4 : chaque série est une finale.' },
  ];
  const gameOf = id => GAMES.find(g => g.id === id) || GAMES[0];
  const gameOfPlayer = (s, p) => gameOf(p.game || ((s.teams || [])[p.team || 0] || {}).game);
  const teamGame = (s, t) => gameOf((s.teams[t] || {}).game);
  const gameUnlocked = (s, g) => openPoles(s) >= (g.poles || 0);
  // Probabilité de gagner une série au meilleur des n manches, à partir de la chance de gagner une manche
  function bestOf(p, n) {
    const need = Math.ceil(n / 2); let tot = 0;
    const C = (a, b) => { let r = 1; for (let k = 1; k <= b; k++) r = r * (a - b + k) / k; return r; };
    for (let lost = 0; lost < need; lost++) tot += C(need - 1 + lost, lost) * Math.pow(p, need) * Math.pow(1 - p, lost);
    return tot;
  }
  // Joueurs alignés : les meilleurs de l'équipe
  function lineup(s, t, now, size) {
    return s.players.map((p, i) => ({ p, i })).filter(x => (x.p.team || 0) === t).sort((a, b) => ratingOf(b.p, s) - ratingOf(a.p, s)).slice(0, size);
  }
  // Un tournoi de l'équipe = 1 ticket. Jeux solo (lobby) : chaque joueur du roster joue, dans le même lobby.
  function playTicket(s, now, { team: t = 0, ...opts } = {}) {
    if (!s.teams[t]) fail('Équipe inconnue.');
    const g = teamGame(s, t);
    if (g.format === 'cups') fail('Cette équipe joue à Drop Royale : lance ses cash cups.');
    needFull(s, t);
    const line = lineup(s, t, now, g.seats);
    useTicket(s, t, now);
    const taken = new Set(), res = g.size > 1 ? [playLine(s, now, t, line.slice(0, g.size), opts)] : line.map(x => playLine(s, now, t, [x], { ...opts, taken })).sort((a, b) => a.place - b.place);
    duelAdd(s, now, duelPoints(res[0].place, res[0].teams));
    return res;
  }
  // Un seul résultat (le meilleur) : raccourci pour les écrans et les tests
  const playMatch = (s, now, opts) => playTicket(s, now, opts)[0];
  function playLine(s, now, t, line, { rnd = Math.random, hypeBonus = 0, table = PR_TABLE, taken = null } = {}) {
    const g = teamGame(s, t);
    const chem = chemistry(s, t), R = line.reduce((a, x) => a + ratingOf(x.p, s), 0) / line.length + chem.bonus + chem.coach;
    const prAvg = line.reduce((a, x) => a + prOf(x.p, now), 0) / line.length;
    const cup = bestCup(R, prAvg), D = cup.diff;
    // Même difficulté et même PR que les cups Drop Royale : on tire une place « virtuelle » dans une cup du même niveau
    // (même formule), puis on la ramène au format du jeu (bracket, ligue, lobby). Le PR et les gains suivent la place virtuelle.
    let z = 1.9 * Math.tanh((R - D) / 20) + gauss(rnd) * 0.9; const P = cup.players;
    if (!(s.stats.cups > 0)) z = Math.max(z, 2.6); // le tout premier tournoi de l'orga se passe très bien, quel que soit le jeu
    const v = Math.max(1, Math.min(P, Math.ceil(P * (1 - phi(z)))));
    // Un tournoi à 8 ou 32 équipes reste dur à gagner : la place est un peu plus sévère que le simple pourcentage
    const frac = Math.pow((v - 1) / P, PLACE_X);
    let place, N; const rounds = [];
    if (g.format === 'bracket') {
      N = g.teams; const total = Math.round(Math.log2(N));
      // Places d'un bracket : 1, 2, 3 (demi), 5 (quart)… : tours gagnés = log2(N) - log2(place-1 arrondie)
      const pos = Math.max(1, Math.ceil(frac * N + 1e-9));
      const r = pos <= 1 ? total : Math.max(0, total - Math.ceil(Math.log2(pos)));
      for (let k = 0; k < Math.min(total, r + 1); k++) {
        const won = k < r, games = Math.ceil(g.bo / 2);
        rounds.push({ r: total - k, won, score: won ? `${games}-${Math.floor(rnd() * games)}` : `${Math.floor(rnd() * games)}-${games}` });
      }
      place = r >= total ? 1 : N / Math.pow(2, r + 1) + 1;
    } else if (g.format === 'league') {
      N = g.teams; place = Math.max(1, Math.min(N, Math.ceil(frac * N + 1e-9)));
      const wins = Math.max(0, Math.min(N - 1, Math.round((N - 1) * (1 - (place - 1) / (N - 1)) + (rnd() - 0.5) * 1.6)));
      const res = Array.from({ length: N - 1 }, (_, k) => k < wins); for (let k = res.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [res[k], res[j]] = [res[j], res[k]]; }
      rounds.push({ wins, losses: N - 1 - wins }, ...res.map((won, m) => ({ m: m + 1, won })));
    } else {
      N = g.lobby; place = Math.max(1, Math.min(N, Math.ceil(frac * N + 1e-9)));
      // Deux joueurs de l'équipe dans le même lobby : jamais la même place
      if (taken) { let up = place, down = place; while (taken.has(place)) { if (++up <= N && !taken.has(up)) place = up; else if (--down >= 1 && !taken.has(down)) place = down; } taken.add(place); }
    }
    const eq = v, who = [];
    const prize = Math.round(lookup(cup.prize, eq) * (1 + 0.25 * (g.size - 1)));
    const pr = Math.round(teamPR(R, cup, g, N, place, table) * (1 + hypeBonus));
    for (const { p } of line) {
      bakeIdle(p, now);
      p.cups.push({ t: now, cup: cup.id, place, of: N, pr, prize: Math.round(prize / line.length), game: g.id });
      if (p.cups.length > PR_CUPS) p.cups = p.cups.slice(-PR_CUPS);
      p.earnings += Math.round(prize / line.length);
      p.stats.cups = (p.stats.cups || 0) + 1; if (place === 1) p.stats.wins = (p.stats.wins || 0) + 1;
      const pr1 = prOf(p, now); p.stats.peakPR = Math.max(p.stats.peakPR || 0, pr1); s.stats.peakPR = Math.max(s.stats.peakPR || 0, pr1);
      who.push({ p: s.players.indexOf(p), name: p.name, prTotal: pr1 });
    }
    s.earnings += prize;
    s.stats.cups = (s.stats.cups || 0) + 1; if (place === 1) s.stats.wins = (s.stats.wins || 0) + 1; if (place <= Math.max(1, N / 8)) s.stats.top10 = (s.stats.top10 || 0) + 1;
    if (!s.gameStats) s.gameStats = {};
    const gs = s.gameStats[g.id] = s.gameStats[g.id] || { played: 0, wins: 0, best: null };
    gs.played++; if (place === 1) gs.wins++; gs.best = Math.min(gs.best || Infinity, place);
    const minutes = place === 1 ? 30 : place <= N / 4 ? 12 : place <= N / 2 ? 5 : 2;
    const coins = warp(s, minutes * 60, now, {});
    const fans = Math.round((place === 1 ? 300 : place <= N / 4 ? 60 : 10) * cup.fx);
    s.fans = (s.fans || 0) + fans; s.lastPlay = now;
    return { game: g.id, gameName: g.name, format: g.format, team: t, teamName: s.teams[t].name, players: line.map(x => x.p.name), who, mult: cup.mult, teams: N, place, rounds, prize, pr, coins, fans, cupName: cupName(cup.id, g.id), rating: Math.round(R), opp: Math.round(D), chem: chem.bonus, coach: chem.coach };
  }

  // Tous les tickets d'une équipe d'un coup (les tournois s'enchaînent jusqu'au dernier ticket)
  function playMatches(s, now, opts = {}) {
    const out = [], t = opts.team || 0;
    for (let k = 0; k < TICKET_MAX && teamTk(s, t, now) > 0; k++) out.push(...playTicket(s, now, opts).map(m => ({ ...m, tk: k })));
    if (!out.length) { needFull(s, t); fail('Plus de ticket : le prochain arrive bientôt.'); }
    return out;
  }
  // « Tout jouer » : tous les tickets de toutes les équipes, tous les jeux à la suite
  function playAllGames(s, now, opts = {}) {
    const out = [];
    for (const t of readyTeams(s, now)) {
      const g = teamGame(s, t), n = teamTk(s, t, now);
      out.push(g.format === 'cups' ? { team: t, game: g.id, played: n, rounds: playSession(s, now, { ...opts, team: t }) } : { team: t, game: g.id, played: n, matches: playMatches(s, now, { ...opts, team: t }) });
    }
    if (!out.length) fail(activeTeams(s).length ? 'Plus de ticket : le prochain arrive bientôt.' : 'Complète d\'abord une équipe : toutes ses places doivent être prises.');
    return out;
  }

  // ── Event du soir : chaque jour à 18 h 30 (heure de Paris), pendant 1 h ─────────────────
  // Cup spéciale sans ticket : 5 manches par soir, avec les joueurs de toutes les équipes complètes ; des points selon la place
  // de chacun, un classement de toutes les orgas. Les manches sont comptées pour l'orga : changer de joueurs n'en redonne pas.
  const EVENT_H = 18, EVENT_M = 30, EVENT_MS = 3600e3, EVENT_PLAYS = 5;
  const EVENT_THEMES = ['Nuit des Icônes', 'Rush des earnings', 'Duel des pros', 'Soirée des légendes', 'Vendredi tout feu', 'Samedi XXL', 'Grande finale du dimanche'];
  // Décalage horaire de Paris à un instant donné (gère l'heure d'été), sans dépendre du fuseau de l'appareil.
  // Demandé plusieurs fois par seconde : un seul formateur, et le résultat gardé par quart d'heure (il ne change que 2 fois par an).
  let parisFmt = null; const parisMemo = new Map();
  function parisOffset(t) {
    const q = Math.floor(t / 900e3), had = parisMemo.get(q); if (had !== undefined) return had;
    let off = 3600e3;
    try {
      parisFmt = parisFmt || new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const p = Object.fromEntries(parisFmt.formatToParts(new Date(t)).map(x => [x.type, x.value]));
      off = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(t / 1000) * 1000;
    } catch { /* appareil sans fuseaux : heure d'hiver */ }
    if (parisMemo.size > 400) parisMemo.clear();
    parisMemo.set(q, off);
    return off;
  }
  // { day: 'AAAA-MM-JJ', start, end, live, next } : l'event du jour (ou le prochain s'il est passé)
  function eventInfo(now) {
    const off = parisOffset(now), local = new Date(now + off);
    const startOf = d => { const base = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), EVENT_H, EVENT_M); return base - parisOffset(base - off); };
    let start = startOf(local);
    if (now >= start + EVENT_MS) start = startOf(new Date(local.getTime() + 86400e3));
    const d = new Date(start + parisOffset(start));
    const day = d.toISOString().slice(0, 10);
    return { day, start, end: start + EVENT_MS, live: now >= start && now < start + EVENT_MS, theme: EVENT_THEMES[(d.getUTCDay() + 6) % 7] };
  }
  const eventPoints = place => (place === 1 ? 120 : place <= 10 ? 60 : place <= 100 ? 30 : place <= 1000 ? 15 : 8);
  const EVENT_REWARDS = [
    { rank: 1, label: 'Un Pack Légende (2 % d\'Icône)', pack: 'legende' },
    { rank: 10, label: 'Un Pack 85+', pack: 'p85' },
    { rank: 100, label: 'Un Pack Or', pack: 'or' },
    { rank: 1000, label: 'Un Pack Argent', pack: 'argent' },
    { rank: Infinity, label: 'Un Pack Bronze (dès 1 cup jouée)', pack: 'bronze' },
  ];
  const eventRewardFor = rank => EVENT_REWARDS.find(r => rank <= r.rank);
  const evPlays = (s, day) => {
    if (s.ev && s.ev.day === day) return s.ev.n;
    return Math.max(0, ...(s.players || []).map(p => (p.ev && p.ev.day === day ? p.ev.n : 0))); // (soirée commencée avant la mise à jour)
  };
  // Joueurs de l'event : ceux des équipes complètes (leurs numéros dans s.players)
  const eventPlayers = s => s.players.map((p, i) => (fullTeam(s, p.team || 0) ? i : -1)).filter(i => i >= 0);
  function playEventRound(s, now, { rnd = Math.random, hypeBonus = 0, table = PR_TABLE } = {}) {
    const ev = eventInfo(now);
    if (!ev.live) fail('L\'event n\'a pas commencé : rendez-vous à 18 h 30.');
    const line = eventPlayers(s);
    if (!line.length) fail('Complète d\'abord une équipe pour jouer l\'event.');
    const n = evPlays(s, ev.day);
    if (n >= EVENT_PLAYS) fail(`Tu as joué tes ${EVENT_PLAYS} manches de l'event.`);
    const taken = {};
    const list = line.map(i => { const p = s.players[i], r = playCup(s, now, { p: i, cup: defaultCup(p, now, s), rnd, hypeBonus, table, taken, free: true }); r.evPoints = eventPoints(r.place); return r; }).sort((a, b) => a.place - b.place);
    s.ev = { day: ev.day, n: n + 1 };
    return { round: list, evPoints: list.reduce((a, r) => a + r.evPoints, 0), evDay: ev.day, evLeft: EVENT_PLAYS - s.ev.n };
  }

  // ── Rivale de la semaine ─────────────────────────────────────────────────────────────
  // Du lundi au dimanche, la même orga (inventée) pour tout le monde. Chaque tournoi rapporte des points selon la place ;
  // elle avance un peu chaque jour vers le même objectif : il faut y arriver avant elle. L'objectif est réglé sur ton orga.
  const RIVALS = [
    { id: 'lamas', name: 'Les Lamas Furieux', emoji: '🦙', c: ['#f59e0b', '#92400e'], cap: 'Paco', say: 'On ne crache pas sur une victoire facile.' },
    { id: 'toast', name: 'Toast Brûlé', emoji: '🍞', c: ['#fb923c', '#7c2d12'], cap: 'Biscotte', say: 'Vous allez finir grillés.' },
    { id: 'pigeons', name: 'Pigeons Élite', emoji: '🐦', c: ['#94a3b8', '#334155'], cap: 'Roucoul', say: 'On va te piquer ton PR comme une frite.' },
    { id: 'homards', name: 'Les Homards', emoji: '🦞', c: ['#ef4444', '#7f1d1d'], cap: 'Pincette', say: 'On ne lâche jamais rien.' },
    { id: 'raclette', name: 'Raclette Squad', emoji: '🧀', c: ['#facc15', '#a16207'], cap: 'Fondue', say: 'Ton avance va fondre.' },
    { id: 'yetis', name: 'Yétis du Nord', emoji: '❄️', c: ['#38bdf8', '#075985'], cap: 'Flocon', say: 'Reste au chaud, on s\'occupe du classement.' },
    { id: 'cactus', name: 'Les Cactus', emoji: '🌵', c: ['#22c55e', '#14532d'], cap: 'Piko', say: 'Approche, si tu oses.' },
    { id: 'canards', name: 'Canards Royaux', emoji: '🦆', c: ['#14b8a6', '#134e4a'], cap: 'Sir Coin', say: 'Il n\'y a qu\'un roi sur la mare.' },
    { id: 'tortues', name: 'Tortues Express', emoji: '🐢', c: ['#84cc16', '#365314'], cap: 'Flash', say: 'On a tout notre temps. Pas toi.' },
    { id: 'piments', name: 'Les Piments', emoji: '🌶️', c: ['#f43f5e', '#881337'], cap: 'Cayenne', say: 'Tu vas avoir chaud.' },
    { id: 'moustache', name: 'Moustache FC', emoji: '🎩', c: ['#a855f7', '#581c87'], cap: 'Gustave', say: 'La classe, ça ne s\'achète pas.' },
    { id: 'hiboux', name: 'Les Hiboux', emoji: '🦉', c: ['#818cf8', '#312e81'], cap: 'Minuit', say: 'On joue pendant que tu dors.' },
  ];
  // Points d'un tournoi (mêmes seuils que les couleurs des résultats) : 1er, top 10, top 100, top 1000, le reste
  const DUEL_PTS = [25, 15, 10, 6, 3];
  const duelCuts = of => (of > 100 ? [1, 10, 100, 1000] : [1, of / 8, of / 4, of / 2]);
  const duelPoints = (place, of) => { const k = duelCuts(of).findIndex(m => place <= m); return DUEL_PTS[k < 0 ? 4 : k]; };
  // Objectif compté en sessions complètes (tous les tickets) : 12 dans la semaine (≈ 2 par jour), +4 par rivale battue d'affilée,
  // ou 85 % de ce que tu as joué la semaine d'avant si c'est plus (un gros joueur a une rivale à sa taille), 60 au maximum.
  const RIVAL_SESSIONS = 12, RIVAL_STEP = 4, RIVAL_PACE = 0.85, RIVAL_CAP = 60;
  const RIVAL_REWARDS = [{ pack: 'or', gems: 20 }, { pack: 'p85', gems: 20 }, { pack: 'p85', gems: 30 }, { pack: 'legende', gems: 30 }];
  const rivalReward = n => RIVAL_REWARDS[Math.min(RIVAL_REWARDS.length, Math.max(1, n)) - 1];
  // Semaine en cours, du lundi 00 h 00 au dimanche minuit, heure de Paris
  function weekInfo(now) {
    const off = parisOffset(now), d = new Date(now + off), dow = (d.getUTCDay() + 6) % 7;
    const at = k => { const b = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow + k); return b - parisOffset(b - off); };
    const start = at(0), mon = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow);
    return { key: new Date(mon).toISOString().slice(0, 10), n: Math.floor(mon / 6048e5), start, end: at(7) };
  }
  const rivalOf = n => RIVALS[((n % RIVALS.length) + RIVALS.length) % RIVALS.length];
  // Points moyens d'une session complète (8 tickets de chaque équipe) au niveau actuel : calculés, pas simulés
  function sessionPoints(s, now) {
    let tot = 0;
    (s.teams || []).forEach((_, t) => {
      const g = teamGame(s, t), line = lineup(s, t, now, g.seats); if (!fullTeam(s, t)) return;
      const ch = chemistry(s, t), plus = ch.bonus + ch.coach, P = [0, 0, 0, 0];
      // chance d'atteindre chaque seuil pour un niveau R dans une cup donnée
      const odds = (R, cup) => { const mu = 1.9 * Math.tanh((R - cup.diff) / 20), cdf = x => (x >= 1 ? 1 : 1 - phi((phiInv(1 - x) - mu) / 0.9));
        return g.format === 'cups' ? duelCuts(cup.players).map(m => cdf(m / cup.players)) : (N => duelCuts(N).map(m => cdf(Math.pow(Math.min(1, Math.max(1, m) / N), 1 / PLACE_X))))(g.teams || g.lobby); };
      let list;
      if (g.format === 'cups') list = line.map(({ p }) => odds(ratingOf(p, s) + plus, CUPS.find(c => c.id === defaultCup(p, now, s))));
      else if (g.size === 1) list = line.map(({ p }) => { const R = ratingOf(p, s) + plus; return odds(R, bestCup(R, prOf(p, now))); });
      else { const l = line.slice(0, g.size), R = l.reduce((a, x) => a + ratingOf(x.p, s), 0) / l.length + plus; list = [odds(R, bestCup(R, l.reduce((a, x) => a + prOf(x.p, now), 0) / l.length))]; }
      // le meilleur joueur de la manche compte
      for (let k = 0; k < 4; k++) P[k] = 1 - list.reduce((a, o) => a * (1 - o[k]), 1);
      tot += TICKET_MAX * (DUEL_PTS[4] + P.reduce((a, q, k) => a + q * (DUEL_PTS[k] - DUEL_PTS[k + 1]), 0));
    });
    return tot;
  }
  // Part de la semaine déjà jouée par la rivale (elle joue de 10 h à minuit, plus ou moins selon les jours)
  function rivalPace(w, now) {
    const W = Array.from({ length: 7 }, (_, k) => 0.7 + (hash(`${w.key}-${k}`) % 61) / 100), sum = W.reduce((a, b) => a + b, 0);
    const day = Math.max(0, Math.min(7, (now - w.start) / 864e5)), d = Math.min(6, Math.floor(day)), h = (day - d) * 24;
    return Math.min(1, (W.slice(0, d).reduce((a, b) => a + b, 0) + W[d] * Math.max(0, Math.min(1, (h - 10) / 14))) / sum);
  }
  // Nouvelle semaine : nouvelle rivale (serveur). Sans victoire la semaine d'avant, la série repart à zéro.
  function syncRival(s, now) {
    if ((s.tuto || 0) < TUTO_DONE || !(s.stats.cups > 0)) return null;
    const w = weekInfo(now);
    if (s.rival && s.rival.week === w.key) { rivalGrow(s, now, w); return null; }
    const rec = s.rivalRec = s.rivalRec || { w: 0, l: 0, streak: 0 }, unit = sessionPoints(s, now);
    let pace = 0; // sessions jouées la semaine d'avant (ramenées à une semaine entière)
    if (s.rival) {
      const o = s.rival, ow = weekInfo(Date.parse(`${o.week}T12:00:00Z`));
      if (ow.end === w.start) pace = (o.played !== undefined ? o.played : unit > 0 ? o.pts / unit : 0) / weekLeft(ow, o.from || ow.start);
      s.rivalLast = { id: o.id, week: o.week, pts: o.pts, goal: o.goal, won: !!o.won };
      if (!o.won) { rec.streak = 0; if (o.pts > 0) rec.l++; } else if (w.start - Date.parse(`${o.week}T00:00:00Z`) > 9 * 864e5) rec.streak = 0; // semaine(s) sautée(s)
    }
    const need = Math.min(RIVAL_CAP, Math.max(RIVAL_SESSIONS + RIVAL_STEP * Math.min(6, rec.streak), pace * RIVAL_PACE)) * weekLeft(w, now);
    s.rival = { week: w.key, id: rivalOf(w.n).id, goal: Math.max(60, Math.round(unit * need / 10) * 10), pts: 0, from: now, won: false, need, unit, played: 0 };
    return s.rival;
  }
  const weekLeft = (w, at) => Math.max(0.3, Math.min(1, (w.end - at) / (w.end - w.start)));
  // Ton orga progresse pendant la semaine (nouvelle équipe, meilleurs joueurs) : la rivale aussi. Il reste toujours le même
  // nombre de sessions à jouer, seuls les points suivent ; l'objectif ne baisse jamais, et ne bouge plus une fois battue.
  function rivalGrow(s, now, w) {
    const r = s.rival; if (r.won) return;
    const unit = sessionPoints(s, now); if (!(unit > (r.need === undefined ? 0 : (r.unit || 0) * 1.03))) return;
    if (r.need === undefined) { r.need = RIVAL_SESSIONS * weekLeft(w, r.from || w.start); r.played = r.pts / unit; } // rivale d'avant cette règle
    r.unit = unit; r.goal = Math.max(r.goal, Math.round((r.pts + Math.max(0, r.need - r.played) * unit) / 10) * 10);
  }
  function duelAdd(s, now, pts) {
    const r = s.rival; if (!r || r.week !== weekInfo(now).key) return;
    r.pts += pts; if (r.unit > 0) r.played = (r.played || 0) + pts / r.unit;
    if (r.won || r.pts < r.goal) return;
    r.won = true; r.wonAt = now;
    const rec = s.rivalRec = s.rivalRec || { w: 0, l: 0, streak: 0 };
    rec.w++; rec.streak++; rec.best = Math.max(rec.best || 0, rec.streak);
    s.rivalDue = [...(s.rivalDue || []), { id: r.id, week: r.week, n: rec.streak }].slice(-6);
  }
  // Tout ce qu'il faut pour l'affichage
  function rivalInfo(s, now) {
    const r = s.rival, w = weekInfo(now); if (!r || r.week !== w.key) return null;
    const p0 = rivalPace(w, r.from || w.start), p = rivalPace(w, now), q = p0 >= 1 ? 1 : (p - p0) / (1 - p0), rec = s.rivalRec || { w: 0, l: 0, streak: 0 };
    return { ...RIVALS.find(x => x.id === r.id), goal: r.goal, pts: r.pts, won: !!r.won, their: Math.min(r.goal - 1, Math.floor(r.goal * Math.max(0, q))), end: w.end, rec, next: rivalReward(rec.streak + (r.won ? 0 : 1)), due: s.rivalDue || [] };
  }

  // ── État ───────────────────────────────────────────────────────────────────────
  const post = () => ({ lvl: 0, mgr: false, shift: 0, ab: 0, abReady: 0, gear: [0, 0, 0] });
  function create(now, name) {
    const s = {
      v: VERSION, coins: 0, gems: 0, earnedTotal: 0, runEarned: 0, rep: 0, moves: 0, earnings: 0,
      rooms: ROOMS.map(post), players: [Object.assign(newPlayer(0, now, name), { game: 'dropzone', nat: 'fr', role: 'igl', slot: 0, founder: true, card: FOUNDER_CARD })], teams: defaultTeams(now),
      stats: { cups: 0, wins: 0, top10: 0, best: null, peakPR: 0 },
      boostUntil: 0, last: now, missions: [], missionSeq: 0, missionsDone: 0, chestDay: '', rewards: [],
      cos: { owned: Object.values(DEFAULT_EQ), eq: { ...DEFAULT_EQ } },
      pass: { id: '', xp: 0, premium: false, free: [], prem: [] },
      fullRule: { fr: 1 },
    };
    s.rooms[0].lvl = 1;
    fillMissions(s);
    return s;
  }
  const clone = s => JSON.parse(JSON.stringify(s));
  // Copie légère pour l'affichage : seul ce que le temps fait bouger (pièces, fans, missions, tickets) est recopié.
  // Les joueurs et leurs 90 tournois sont partagés avec l'original : cette copie se LIT, on ne la modifie jamais.
  function view(s) {
    const v = { ...s, missions: (s.missions || []).map(m => ({ ...m })), teams: (s.teams || []).map(t => ({ ...t })) };
    Object.defineProperty(v, '_memo', { value: {}, enumerable: false }); // calculs déjà faits sur cette copie (voir globalMult)
    return v;
  }
  // Sauvegardes : à chaque mise à jour du jeu, on COMPLÈTE les parties existantes (nouveaux pôles, objets, stats…),
  // on ne les remet jamais à zéro. Ajouter un champ ici quand on en crée un nouveau.
  const VERSION = 6;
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
    if (!s.fullRule) s.fullRule = {}; // parties d'avant la règle « équipe complète » : complétées plus bas
    const d = create(now, name);
    if (!s.teams) for (const x of d.teams) { delete x.tickets; delete x.ticketAt; } // vieille partie sans équipes : leurs tickets viendront des joueurs (plus bas)
    for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
    while (s.rooms.length < ROOMS.length) s.rooms.push(post());
    for (const r of s.rooms) { for (const k of Object.keys(post())) if (r[k] === undefined) r[k] = post()[k]; while (r.gear.length < 3) r.gear.push(0); }
    for (const [n, p] of s.players.entries()) {
      const f = newPlayer(n, now);
      for (const k of Object.keys(f)) if (p[k] === undefined) p[k] = f[k];
      for (const k of Object.keys(f.stats)) if (p.stats[k] === undefined) p.stats[k] = f.stats[k];
    }
    for (const k of Object.keys(d.stats)) if (s.stats[k] === undefined) s.stats[k] = d.stats[k];
    if (s.runEarned === 0 && s.earnedTotal > 0 && !s.moves) s.runEarned = s.earnedTotal;
    s.peakRun = Math.max(s.peakRun || 0, s.runEarned || 0);
    // v5 → v6 : le PR = les 90 dernières cups (plus les 28 derniers jours), tickets plus fréquents
    for (const p of s.players) { if (p.cups.length > PR_CUPS) p.cups = p.cups.slice(-PR_CUPS); }
    for (const k of Object.keys(DEFAULT_EQ)) if (!s.cos.eq[k]) s.cos.eq[k] = DEFAULT_EQ[k];
    for (const id of Object.values(DEFAULT_EQ)) if (!s.cos.owned.includes(id)) s.cos.owned.push(id);
    if (!Array.isArray(s.teams) || !s.teams.length) s.teams = [{ name: 'Drop Squad' }];
    // Plus de nom K13 par défaut (jeu esport général) : « K13 Drop » → « Drop Squad »
    for (const t of s.teams) { const m = /^K13 (\S+)$/.exec(t.name || ''); if (m) t.name = m[1] === 'Esport' ? 'Drop Squad' : `${m[1]} Squad`; }
    if (!Array.isArray(s.forSale)) s.forSale = [];
    for (const t of s.teams) if (!t.game) t.game = 'dropzone';
    if (!Array.isArray(s.bench)) s.bench = [];
    // Tuto : ceux qui ont déjà joué une cup ne le revoient pas
    if (s.tuto === undefined) s.tuto = (s.stats && s.stats.cups > 0) ? TUTO_DONE : 0;
    for (const p of s.players) if (!(p.team >= 0 && p.team < s.teams.length)) p.team = 0;
    for (const p of s.players) { if (!p.game) p.game = s.teams[p.team].game || 'dropzone'; ensureTraits(p); }
    { const used = new Set([...s.players, ...s.bench].map(p => p.card)); let k = 0; for (const p of [...s.players, ...s.bench]) if (!p.card) { while (used.has(FOUNDER_CARD - k)) k++; p.founder = true; p.card = FOUNDER_CARD - k; used.add(p.card); } }
    toRosters(s);
    for (const p of s.bench) { if (!p.game) p.game = 'dropzone'; ensureTraits(p); }
    toRooms(s);
    for (const t of s.teams) { delete t.seats; if (t.coach) ensureTraits(t.coach); }
    // Tickets : à chaque joueur avant, à l'équipe maintenant (elle garde ceux de son joueur qui en avait le plus)
    s.teams.forEach((x, t) => {
      if (Number.isFinite(x.tickets) && Number.isFinite(x.ticketAt)) return;
      const old = s.players.filter(p => (p.team || 0) === t && Number.isFinite(p.tickets)).sort((a, b) => tickets(b, now).n - tickets(a, now).n)[0];
      x.tickets = old ? old.tickets : TICKET_MAX; x.ticketAt = old ? old.ticketAt || now : now;
    });
    for (const p of [...s.players, ...s.bench]) { delete p.tickets; delete p.ticketAt; }
    if (!s.startGame && (s.stats.cups || 0) > 0) s.startGame = 'dropzone';
    // Une fois : les pros prennent leur visage (avant, il changeait d'un exemplaire à l'autre et entre le pack et l'équipe)
    if (!s.faces) {
      s.faces = 1;
      for (const b of [s, ...Object.values(s.lands || {})]) for (const p of [...(b.players || []), ...(b.bench || []), ...(b.forSale || []), ...(b.teams || []).map(x => x.coach).filter(Boolean)]) if (p.card > 0) p.look = proLook(p.name, p.game);
    }
    // Une équipe doit être complète pour jouer : celles qui jouaient déjà sont complétées une fois (réserve, puis recrues gratuites),
    // pour que personne ne perde une équipe. Ensuite, c'est au joueur de recruter.
    { const land = s.land || 'fr'; if (!s.fullRule[land]) { s.fullRule[land] = 1; s.teams.forEach((_, t) => { if (teamPlayers(s, t).length) fillTeam(s, t, now, true); }); } }
    s.missions = (s.missions || []).filter(m => m && m.kind); fillMissions(s);
    for (const p of s.players) pinPrices(s, p);
    s.v = VERSION;
    return s;
  }

  // ── Production des pôles ───────────────────────────────────────────────────────
  const countAt = (n, list) => list.filter(x => n >= x).length;
  const cycle = (s, i) => ROOMS[i].time / Math.pow(2, countAt(s.rooms[i].lvl, SPEED_AT));
  function globalMult(s, mods = {}, t = 0) {
    // Copie d'affichage : le même calcul est demandé pour chaque salle, on ne le fait qu'une fois
    if (s._memo && s._memo.t === t && s._memo.mods === mods) return s._memo.m;
    // Bonus « tous les pôles » : sur les 8 premiers pôles (les suivants sont sans fin)
    const minL = s.rooms.slice(0, 8).every(r => r.lvl > 0) ? Math.min(...s.rooms.slice(0, 8).map(r => r.lvl)) : 0;
    let m = Math.pow(3, countAt(minL, ALL_AT)) * repMult(s.rep) * (worldPerk(s).coins || 1);
    // Une équipe forte attire plus de monde : le meilleur joueur compte en plein, les autres un peu
    const rs = s.players.map(p => ratingOf(p, s)).sort((a, b) => b - a);
    m *= 1 + (rs[0] || 0) / 100 + rs.slice(1).reduce((a, b) => a + b, 0) / 500;
    m *= 1 + (mods.hype || 0);
    if (mods.jersey) m *= 2;
    if (mods.grinder) m *= 1.25;
    if (t && s.boostUntil > t) m *= 2;
    if (s._memo) { s._memo.t = t; s._memo.mods = mods; s._memo.m = m; }
    return m;
  }
  const gearMult = (r, s) => Math.pow(worldPerk(s).gearX || GEAR_X, (r.gear || []).reduce((a, b) => a + b, 0));
  const tierOf = lvl => countAt(lvl, TIER_AT);
  const nextTier = lvl => TIER_AT.find(x => x > lvl) || null;
  const roomMult = (s, i) => Math.pow(2, countAt(s.rooms[i].lvl, PROFIT_AT)) * Math.pow(TIER_X, tierOf(s.rooms[i].lvl)) * gearMult(s.rooms[i], s);
  // Gemmes des paliers atteints pour la première fois (renvoie [{ tier, gems }])
  function tierRewards(s, i) {
    if (!Array.isArray(s.tierBest)) s.tierBest = [];
    const t = tierOf(s.rooms[i].lvl), had = s.tierBest[i] || 0, got = [];
    for (let k = had; k < t; k++) { s.gems = (s.gems || 0) + TIER_GEMS[k]; got.push({ tier: k + 1, name: TIER_NAMES[k], gems: TIER_GEMS[k] }); }
    if (t > had) s.tierBest[i] = t;
    return got;
  }
  function payout(s, i, mods, t) { return ROOMS[i].rev * s.rooms[i].lvl * roomMult(s, i) * globalMult(s, mods, t); }
  function ratePerSec(s, i, mods, t) { return s.rooms[i].lvl ? payout(s, i, mods, t) / cycle(s, i) : 0; }
  function incomePerSec(s, mods, t, onlyManaged = false) {
    return s.rooms.reduce((a, r, i) => a + (r.lvl && (!onlyManaged || r.mgr) ? ratePerSec(s, i, mods, t) : 0), 0);
  }
  const working = (p, t) => p.lvl > 0 && (p.mgr || p.shift > t);

  function earn(s, amount) {
    if (!(amount > 0) || !Number.isFinite(amount)) return;
    s.coins += amount; s.earnedTotal += amount; s.runEarned = (s.runEarned || 0) + amount; if (s.runEarned > (s.peakRun || 0)) s.peakRun = s.runEarned;
    // Missions « Gagne X pièces » : compteur à part. (Avant : earnedTotal - base. Après un déménagement, earnedTotal
    // reste énorme, ex. 1e100, et y ajouter 1e9 ne change rien en calcul flottant : la mission restait à 0 pour toujours.)
    for (const m of s.missions || []) if (m.kind === 'earn') m.got = (m.got || 0) + amount;
  }
  // Étoiles de réputation gagnées en déménageant maintenant (selon les pièces gagnées depuis le dernier déménagement)
  // +10 % de pièces par étoile ; étoiles = 5 × (nombre de zéros au-delà de 1 000 milliards) : chaque déménagement rapporte un peu plus
  const REP_X = 0.1;
  // Étoiles : rendement décroissant (racine) pour que les déménagements ne s'emballent pas
  // 1 ★ = ×1,3 · 4 ★ = ×1,6 · 10 ★ = ×1,95 · 36 ★ = ×2,8 · 100 ★ = ×4
  const repMult = rep => 1 + 0.3 * Math.sqrt(Math.max(0, rep || 0));
  // Déménager : il faut gagner 10 000× plus de pièces qu'au déménagement précédent (1e12, 1e16, 1e20…)
  const moveNeed = s => 1e13 * Math.pow(1e4, s.moves || 0);
  const repGain = s => { const e = s.runEarned || 0, need = moveNeed(s); return e < need ? 0 : Math.floor(2 * Math.log10(e / need)) + 1; };
  // Le temps passe : chaque pôle produit pendant qu'il travaille (hors ligne : plafond)
  // Les fans partent si l'orga ne joue plus : −5 % par jour au-delà de 24 h sans cup
  function decayFans(s, now) {
    if (!(s.fans > 0) || !s.lastPlay) return;
    let from = Math.max(s.lastPlay + 864e5, s.fanDecayAt || 0);
    if (from >= PAUSE[0] && from < PAUSE[1]) from = PAUSE[1] + 864e5; // un jour pour revenir après l'ouverture
    if (now <= from) return;
    const days = awake(from, now) / 864e5;
    if (days <= 0) return;
    s.fans = Math.floor(s.fans * Math.pow(0.95, days));
    s.fanDecayAt = now;
  }
  function settle(s, now, mods = {}) {
    decayFans(s, now);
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
          const mid = (t + c) / 2, x = r.ab > mid ? (worldPerk(s).abilityX || ABILITY.x) : 1;
          const g = ratePerSec(s, i, mods, mid) * x * (c - t) / 1000;
          earn(s, g); gained += g; t = c;
        }
      });
    }
    for (const x of s.teams || []) if (Number.isFinite(x.tickets)) syncTickets(x, now);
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
  // ── Mercato : cartes de joueurs façon FIFA (note /99 → talent de départ) ──────────
  const CARD_STATS = [['vis', 'VIS', 'Visée'], ['con', 'CON', 'Construction'], ['edt', 'EDT', 'Edit'], ['qi', 'QI', 'Game sense'], ['clt', 'CLT', 'Clutch']];
  // Stats d'une carte : une forte selon le rôle, une faible, le reste autour de la note. Le serveur et l'écran font le même
  // calcul : une carte a les mêmes chiffres dans le pack, l'équipe, la réserve et la liste des joueurs.
  const STRONG = { fragger: [0, 4], igl: [3, 1], support: [1, 3], flex: [2, 0] };
  function proStats(name, role, ovr) {
    const [a, b] = STRONG[role] || STRONG.flex, h = hash(name), weak = [0, 1, 2, 3, 4].filter(i => i !== a && i !== b)[h % 3];
    return Object.fromEntries(CARD_STATS.map(([k], i) => [k, Math.max(40, Math.min(99, ovr + (i === a ? 3 : i === b ? 1 : i === weak ? -6 : ((h >> (i * 3)) % 5) - 2)))]));
  }
  // Icônes (95+) : cartes spéciales, seulement dans les packs (Pack Icône, rare dans le Pack Légende)
  const cardRarity = ovr => (ovr >= 95 ? 'icone' : ovr >= 90 ? 'legende' : ovr >= 80 ? 'or' : ovr >= 70 ? 'argent' : 'bronze');
  const ICON_PRIZE_X = 1.5; // une Icône touche +50 % d'earnings en cup
  // Note /99 → talent de départ : 58 → 4 (comme une recrue), 97 → 14 (un peu mieux que les meilleures recrues, pas plus)
  const cardTalent = ovr => Math.max(4, Math.min(14, Math.round(4 + (Number(ovr) - 58) / 4)));
  // Prix : 62 ≈ $32, 80 ≈ $290, 89 ≈ $870 ; les légendes (90+) coûtent bien plus, puisqu'un bronze peut évoluer jusqu'à 95 :
  // 90 ≈ $4 900, 95 ≈ $27 000, 97 (légendes K13) ≈ $55 000
  const cardPrice = ovr => { const o = Number(ovr), base = 25 * Math.pow(1.13, o - 60); return Math.max(10, Math.round(o >= 90 ? base * 5 * Math.pow(1.25, o - 90) : base)); };
  // Valeur d'un joueur = sa note + son PR (il part avec ses cups : l'acheteur récupère le PR).
  // La part du PR monte de plus en plus vite : 14 000 PR ≈ +$370, 50 000 ≈ +$2 500, 200 000 ≈ +$20 000, et jusqu'à ×4 sur la note.
  const playerValue = (ovr, pr, base) => { const x = Math.min(1, Math.max(0, Number(pr) || 0) / PR_MAX); return Math.round((base || cardPrice(ovr)) * (1 + 3 * x) + 20000 * Math.pow(x, 1.5)); };
  // ── Packs (façon FIFA) : des joueurs tirés au hasard, rangés dans la réserve ─────────
  // Taux affichés dans la boutique. Une carte « garantie » est tirée au-dessus du seuil du pack.
  const RAR_RANGE = { bronze: [58, 69], argent: [70, 79], or: [80, 89], legende: [90, 94], icone: [95, 99] };
  // Pas de pack en pièces : les packs coûtent cher en earnings (à gagner en cup) ou quelques gemmes.
  // Prix en earnings ≈ 1,6 × la valeur moyenne des cartes (au prix du mercato), comme les packs en crédits de FIFA.
  // Taux plus bas sur les petits packs ; la carte garantie a un plafond par pack (max) et le Pack Légende
  // a 2 % de chance de cacher une Icône (iconChance).
  // Prix en gemmes calés sur l'euro (500 💎 = 4,99 €) : Pack 85+ ≈ 2 €, Légende ≈ 5 €, Icône ≈ 15 €
  const PACKS = [
    { id: 'bronze', name: 'Pack Bronze', n: 3, price: { earn: 350, gems: 20 }, odds: { bronze: 0.80, argent: 0.19, or: 0.01 } },
    { id: 'argent', name: 'Pack Argent', n: 3, min: 70, max: 79, price: { earn: 600, gems: 50 }, odds: { bronze: 0.70, argent: 0.27, or: 0.03 } },
    { id: 'or', name: 'Pack Or', n: 3, min: 80, max: 86, price: { earn: 1200, gems: 80 }, odds: { bronze: 0.60, argent: 0.34, or: 0.058, legende: 0.002 } },
    { id: 'p85', name: 'Pack 85+', n: 3, min: 85, max: 89, price: { earn: 1900, gems: 200 }, odds: { bronze: 0.55, argent: 0.37, or: 0.075, legende: 0.0045, icone: 0.0005 } },
    { id: 'legende', name: 'Pack Légende', n: 5, min: 90, max: 94, iconChance: 0.02, price: { earn: 15000, gems: 500 }, odds: { bronze: 0.50, argent: 0.40, or: 0.095, legende: 0.005 } },
    { id: 'icone', name: 'Pack Icône', n: 1, min: 95, max: 99, price: { gems: 1500 }, odds: { icone: 1 } },
  ];
  const BENCH_MAX = 100;
  const packOf = id => PACKS.find(x => x.id === id);
  // Prix : pièces = quelques minutes de revenus (au moins 5 000), sinon prix fixe en earnings ou gemmes
  const packPrice = (s, pk, cur) => (pk.price || {})[cur || packCurs(pk)[0]];
  const packCurs = pk => Object.keys(pk.price || {});
  const packWallet = (s, cur) => (cur === 'earn' ? s.earnings || 0 : s.gems || 0);
  // Notes tirées : rnd() dans [0, 1[ (Math.random côté serveur, suite fixée dans les tests)
  function rollPack(pk, rnd = Math.random) {
    const one = () => {
      let x = rnd(), r = 'bronze';
      for (const k of ['icone', 'legende', 'or', 'argent', 'bronze']) { const o = pk.odds[k] || 0; if (x < o) { r = k; break; } x -= o; }
      const [lo, hi] = RAR_RANGE[r];
      // Légendes et Icônes : les plus hautes notes sont plus rares
      return lo + Math.floor((r === 'legende' || r === 'icone' ? Math.pow(rnd(), 2) : rnd()) * (hi - lo + 1));
    };
    const out = pk.n === 1 && pk.min ? [pk.min] : Array.from({ length: pk.n }, one);
    if (pk.min) {
      // La carte garantie remplace la moins bonne ; les hautes notes sont bien plus rares (courbe au cube)
      const top = pk.max || 94;
      let g = Math.min(top, pk.min + Math.floor(Math.pow(rnd(), 3) * (top + 1 - pk.min)));
      if (pk.iconChance && rnd() < pk.iconChance) g = 95 + Math.floor(Math.pow(rnd(), 2) * 3); // Icône cachée : 95 à 97
      const k = out.indexOf(Math.min(...out));
      if (out[k] < g) out[k] = g;
    }
    return out.sort((a, b) => a - b); // la meilleure carte en dernier (révélée à la fin)
  }
  // Paie le pack (vérifie la place en réserve) : le serveur crée ensuite les cartes et appelle benchCard
  function payPack(s, id, cur) {
    const pk = packOf(id);
    if (!pk) fail('Pack inconnu.');
    cur = cur && packCurs(pk).includes(cur) ? cur : packCurs(pk)[0];
    if (!Array.isArray(s.bench)) s.bench = [];
    if (s.bench.length + pk.n > BENCH_MAX) fail(`Réserve pleine (${BENCH_MAX} joueurs max) : place, vends ou revends des joueurs d'abord.`);
    const price = packPrice(s, pk, cur);
    if (packWallet(s, cur) < price) fail(cur === 'earn' ? `Il te faut ${usd(price)} d'earnings.` : `Il te faut ${price} gemmes.`);
    if (cur === 'earn') s.earnings -= price; else s.gems -= price;
    s.packsOpened = (s.packsOpened || 0) + 1;
    return { pack: pk, price, cur };
  }
  // ── Série journalière (comme Brawl Stars / Clash) : 1 coffre par jour, une récompense qui monte sur 7 jours ──
  // Un jour raté remet la série à 1 ; si la série faisait 3 jours ou plus, on peut la sauver une fois avec des gemmes.
  const STREAK = [
    { gems: 10 }, { pack: 'bronze' }, { gems: 25 }, { pack: 'or' }, { gems: 40 }, { pack: 'p85' }, { pack: 'legende', gems: 50 },
  ];
  const STREAK_SAVE = 50; // gemmes pour garder sa série après un jour raté
  const streakReward = day => STREAK[(Math.max(1, day) - 1) % STREAK.length];
  // today / yest / before : dates de Paris (AAAA-MM-JJ) d'aujourd'hui, d'hier et d'avant-hier
  function streakInfo(s, today, yest, before) {
    const n = s.streak || 0, last = s.streakDay;
    if (last === today) return { claimed: true, streak: n, next: n + 1, risk: false };
    // De retour à l'ouverture : la série d'avant la fermeture continue
    const alive = last === yest || (PAUSE_BACK.includes(today) && last >= PAUSE_DAYS[0] && last <= PAUSE_DAYS[1]), risk = !alive && last === before && n >= 3;
    return { claimed: false, streak: alive || risk ? n : 0, next: alive ? n + 1 : 1, saveNext: n + 1, risk, lost: !alive && !risk && n > 1 ? n : 0 };
  }
  function streakClaim(s, today, yest, before, keep) {
    const st = streakInfo(s, today, yest, before);
    if (st.claimed) fail('Coffre déjà ouvert aujourd\'hui, reviens demain !');
    let day = st.next;
    if (keep && st.risk) {
      if ((s.gems || 0) < STREAK_SAVE) fail(`Il te faut ${STREAK_SAVE} gemmes pour sauver ta série.`);
      s.gems -= STREAK_SAVE; day = st.saveNext;
    }
    s.chestDays = playDays(s) + 1; // jours de jeu (ouvrent les pays)
    s.streak = day; s.streakDay = today; s.streakBest = Math.max(s.streakBest || 0, day);
    const r = streakReward(day);
    if (r.gems) s.gems = (s.gems || 0) + r.gems;
    return { day, reward: r, saved: !!(keep && st.risk) };
  }
  // ── Offres de packs (10 min) : des lots plus chers qu'un pack seul, mais moins chers au pack ──────────────
  // free : « N achetés + 1 offert » ; off : remise en %. Prix arrondis à 10 gemmes.
  const PACK_DEALS = [
    { id: 'or5', name: 'Lot Pack Or ×5', items: [['or', 5]], off: 0.15 },
    { id: 'p85x3', name: 'Lot Pack 85+ ×3', items: [['p85', 3]], off: 0.2 },
    { id: 'p85x6', name: 'Méga lot 85+ ×6', items: [['p85', 6]], off: 0.25 },
    { id: 'leg3', name: '2 Packs Légende + 1 offert', items: [['legende', 3]], free: 1 },
    { id: 'leg5', name: 'Lot Pack Légende ×5', items: [['legende', 5]], off: 0.3 },
    { id: 'icoleg', name: 'Pack Icône + Pack Légende', items: [['icone', 1], ['legende', 1]], off: 0.15 },
    { id: 'ico2', name: 'Lot Pack Icône ×2', items: [['icone', 2]], off: 0.2 },
    { id: 'ico3', name: '2 Packs Icône + 1 offert', items: [['icone', 3]], free: 1 },
  ];
  const DEAL_MIN = 10, DEAL_GAP_MIN = 30, DEAL_PER_DAY = 5;
  const dealOf = id => PACK_DEALS.find(d => d.id === id);
  const dealBase = d => d.items.reduce((n, [id, k]) => n + packOf(id).price.gems * k, 0);
  const dealPrice = d => (d.free ? dealBase(d) - packOf(d.items[0][0]).price.gems * d.free : Math.round(dealBase(d) * (1 - d.off) / 10) * 10);
  const dealOffPct = d => Math.round((1 - dealPrice(d) / dealBase(d)) * 100);
  const dealCards = d => d.items.reduce((n, [id, k]) => n + packOf(id).n * k, 0);
  const dealLive = (s, now) => (s.packDeal && !s.packDeal.bought && s.packDeal.endsAt > now ? s.packDeal : null);
  // Nouvelle offre à un bon moment (boutique ouverte, pack tout juste ouvert) : 5 par jour au plus, 30 min d'écart.
  // On propose le lot qui colle à ce que le joueur peut presque se payer (un peu au-dessus de ses gemmes).
  function maybeDeal(s, now, rnd = Math.random) {
    if ((s.tuto || 0) < TUTO_DONE || dealLive(s, now)) return null;
    const log = (s.dealLog || []).filter(t => now - t < 86400e3);
    if (log.length >= DEAL_PER_DAY || (s.packDeal && now - s.packDeal.endsAt < DEAL_GAP_MIN * 60e3)) return null;
    const room = BENCH_MAX - (s.bench || []).length;
    const ok = PACK_DEALS.filter(d => dealCards(d) <= room).sort((a, b) => dealPrice(a) - dealPrice(b));
    if (!ok.length) return null;
    const gems = s.gems || 0;
    let k = ok.findIndex(d => dealPrice(d) >= gems * 0.7);
    if (k < 0) k = ok.length - 1;
    const d = ok[Math.min(ok.length - 1, k + (rnd() < 0.35 ? 1 : 0))];
    s.dealLog = [...log, now];
    s.packDeal = { id: d.id, at: now, endsAt: now + DEAL_MIN * 60e3, bought: false };
    return s.packDeal;
  }
  // Achat du lot : payé en gemmes, renvoie la liste des packs à ouvrir (le serveur tire les cartes)
  function payDeal(s, now) {
    const live = dealLive(s, now);
    if (!live) fail('Cette offre est terminée.');
    const d = dealOf(live.id), price = dealPrice(d);
    if (!Array.isArray(s.bench)) s.bench = [];
    if (s.bench.length + dealCards(d) > BENCH_MAX) fail(`Réserve pleine : il faut ${dealCards(d)} places libres (${BENCH_MAX} joueurs max).`);
    if ((s.gems || 0) < price) fail(`Il te faut ${price} gemmes.`);
    s.gems -= price; live.bought = true;
    const packs = [];
    for (const [id, k] of d.items) for (let i = 0; i < k; i++) packs.push(packOf(id));
    s.packsOpened = (s.packsOpened || 0) + packs.length;
    return { deal: d, price, packs };
  }
  // Joueur d'une carte rangé dans la réserve (pas encore à une place : ses prix seront fixés quand il sera placé)
  function benchCard(s, card, now) {
    if (!Array.isArray(s.bench)) s.bench = [];
    const p = newPlayer(0, now, card.name);
    p.card = card.id; p.name = card.name; p.talent = cardTalent(card.ovr); p.ovr = card.ovr;
    p.look = proLook(card.name, card.game); p.team = 0;
    Object.assign(p, cardTraits(card));
    s.bench.push(p);
    return p;
  }
  // Place un joueur de la réserve sur une place libre : ses prix (setup, entraînement) sont fixés à ce moment-là
  function placeFromBench(s, cardId, want, now, slot) {
    const k = (s.bench || []).findIndex(p => p.card === cardId);
    if (k < 0) fail('Ce joueur n\'est pas dans ta réserve.');
    const b = ensureTraits(s.bench[k]);
    // Le fondateur joue à n'importe quel jeu : il prend le jeu du roster où on le place
    if (b.founder) { const t0 = want !== undefined && want !== null && s.teams[Number(want)] ? Number(want) : teamIdxOf(s, b.game || 'dropzone'); b.game = s.teams[t0].game; }
    const g = gameOf(b.game);
    if (b.role === 'coach') fail(`${b.name} est un coach : mets-le à la place de coach du roster ${g.name}.`);
    const team = freeTeam(s, want, g.id);
    if (team < 0) fail(`Aucune place libre dans une équipe ${g.name} : ${b.name} ne joue qu'à ${g.name}.`);
    const [p] = s.bench.splice(k, 1);
    p.team = team; p.id = s.players.length;
    p.slot = freeSlot(s, team);
    unpin(p); s.players.push(p); pinPrices(s, p);
    if (slot !== undefined && slot !== null && slot !== '') moveSlot(s, p.id, Number(slot));
    return p;
  }
  // Déplace un joueur sur une autre position de son roster (échange avec celui qui y est)
  function moveSlot(s, pi, slot) {
    const p = s.players[pi]; if (!p) fail('Joueur inconnu.');
    if (!(slot >= 0 && slot < seatsOf(s, p.team || 0))) fail('Position inconnue.');
    const o = s.players.find(q => q !== p && (q.team || 0) === (p.team || 0) && q.slot === slot);
    if (o) o.slot = p.slot;
    p.slot = slot;
    return { p: pi, slot, swapped: o ? o.id : null };
  }
  // Coach : une carte coach de la réserve prend la place de coach du roster de son jeu (l'ancien coach va en réserve)
  function setCoach(s, cardId) {
    const k = (s.bench || []).findIndex(p => p.card === cardId);
    if (k < 0) fail('Ce coach n\'est pas dans ta réserve.');
    const c = ensureTraits(s.bench[k]);
    if (c.role !== 'coach') fail(`${c.name} est un joueur, pas un coach.`);
    const t = teamIdxOf(s, c.game || 'dropzone');
    if (t < 0) fail('Roster introuvable.');
    s.bench.splice(k, 1);
    const old = s.teams[t].coach;
    s.teams[t].coach = c;
    if (old) s.bench.push(old);
    return { team: t, coach: c.card, old: old ? old.card : null };
  }
  function unsetCoach(s, t) {
    if (!s.teams[t] || !s.teams[t].coach) fail('Pas de coach dans ce roster.');
    if ((s.bench || []).length >= BENCH_MAX) fail(`Réserve pleine (${BENCH_MAX} max).`);
    const c = s.teams[t].coach; delete s.teams[t].coach; s.bench.push(c);
    return { team: t, coach: c.card };
  }
  // ── Évolution des joueurs : un bronze peut devenir argent, or, puis légende ──────────
  // Chaque évolution : +4 de note (= +1 de talent), demande des cups jouées par ce joueur depuis la
  // précédente et des earnings. Tous les joueurs peuvent monter jusqu'à 98 (la note des GOAT : Faker, zen…).
  // Chaque évolution sacrifie des cartes de la réserve de la même couleur (2, puis 3, 4…), comme les défis de FIFA.
  const EVO_STEP = 4, EVO_MAX = 98, ICON_GEMS = 400;
  const RAR_NAME = { bronze: 'Bronze', argent: 'Argent', or: 'Or', legende: 'Légende', icone: 'Icône' };
  const ovrFromTalent = t => Math.round(58 + ((t || 4) - 4) * 4);
  const playerOvr = p => (p.ovr > 0 ? p.ovr : ovrFromTalent(p.talent));
  function evoInfo(p) {
    const from = playerOvr(p);
    if (from >= EVO_MAX) return null;
    const to = Math.min(EVO_MAX, from + EVO_STEP), n = p.evoN || 0;
    return { from, to, rFrom: cardRarity(from), rTo: cardRarity(to), need: 20 + 15 * n, have: Math.max(0, (p.stats.cups || 0) - (p.evoAt || 0)), cost: Math.max(50, Math.round(cardPrice(to) * 1.2)), fodder: 2 + n };
  }
  // Applique l'évolution au joueur (la carte du mercato, elle, est mise à jour côté serveur)
  // fodder : ids de cartes de la réserve sacrifiées (renvoyées par la fonction, le serveur les libère)
  function evolve(s, idx, fodder = []) {
    const p = s.players[idx];
    if (!p) fail('Joueur inconnu.');
    const e = evoInfo(p);
    if (!e) fail(`${p.name} est déjà au maximum (${EVO_MAX}).`);
    if (e.have < e.need) fail(`${p.name} doit encore jouer ${e.need - e.have} cup${e.need - e.have > 1 ? 's' : ''} avant d'évoluer.`);
    if ((s.earnings || 0) < e.cost) fail(`Il te faut ${usd(e.cost)} d'earnings.`);
    // Sacrifices : des cartes de la réserve de la même couleur (rareté) que le joueur
    const col = cardRarity(playerOvr(p));
    const ids = [...new Set((fodder || []).map(Number))].filter(id => (s.bench || []).some(b => b.card === id && b.card > 0 && !b.founder && cardRarity(b.ovr || 60) === col));
    if (ids.length < e.fodder) fail(`Il faut sacrifier ${e.fodder} cartes ${RAR_NAME[col]} de ta réserve (tu en as ${ids.length}).`);
    const used = ids.slice(0, e.fodder);
    s.bench = s.bench.filter(b => !used.includes(b.card));
    e.used = used;
    s.earnings -= e.cost;
    p.ovr = e.to; p.talent = cardTalent(e.to);
    p.evoN = (p.evoN || 0) + 1; p.evoAt = p.stats.cups || 0;
    return e;
  }
  // Version Icône : purement esthétique (carte dorée, aura), payée en gemmes
  function makeIcon(s, idx) {
    const p = s.players[idx];
    if (!p) fail('Joueur inconnu.');
    if (p.icon) fail(`${p.name} est déjà une Icône.`);
    if ((s.gems || 0) < ICON_GEMS) fail(`Il te faut ${ICON_GEMS} gemmes.`);
    s.gems -= ICON_GEMS; p.icon = true;
    return { icon: true };
  }
  // Équipe qui a une place libre (celle demandée si possible)
  function freeTeam(s, want, game) {
    const ok = t => s.teams[t] && teamPlayers(s, t).length < seatsOf(s, t) && (!game || (s.teams[t].game || 'dropzone') === game);
    if (want !== undefined && want !== null && ok(Number(want))) return Number(want);
    return s.teams.findIndex((_, t) => ok(t));
  }
  // Ajoute le joueur d'une carte (ou le joueur venu d'une autre orga, avec ses cups et son entraînement)
  function addCardPlayer(s, card, team, now, moved) {
    const p = moved ? JSON.parse(JSON.stringify(moved)) : newPlayer(s.players.length, now, card.name);
    p.id = s.players.length; p.team = team; p.card = card.id; p.slot = freeSlot(s, team);
    { const tr = cardTraits(card); if (!moved) Object.assign(p, tr); else { p.game = tr.game; ensureTraits(p); } }
    if (s.teams[team] && (s.teams[team].game || 'dropzone') !== p.game) fail(`${card.name} joue à ${gameOf(p.game).name} : place-le dans une équipe de ce jeu.`);
    p.name = card.name;
    p.talent = cardTalent(card.ovr); p.ovr = card.ovr;
    p.look = proLook(card.name, card.game);
    unpin(p); s.players.push(p); pinPrices(s, p); // arrivée dans l'orga : ses prix sont fixés maintenant
    return p;
  }
  // Remplacement : la carte de la réserve prend la place d'un titulaire, qui prend la sienne (même avec une réserve pleine).
  // Tout est vérifié avant de toucher à la partie.
  function replacePlayer(s, cardId, oi, now) {
    const o = s.players[oi], k = (s.bench || []).findIndex(p => p.card === cardId);
    if (k < 0) fail('Ce joueur n\'est pas dans ta réserve.');
    const p = ensureTraits(s.bench[k]), team = o.team || 0, slot = o.slot, g = teamGame(s, team);
    if (p.role === 'coach') fail(`${p.name} est un coach : mets-le à la place de coach du roster ${g.name}.`);
    if (!p.founder && (p.game || 'dropzone') !== g.id) fail(`${p.name} joue à ${gameOf(p.game).name}, pas à ${g.name}.`);
    if (!o.card) fail('Seuls les joueurs du mercato (cartes) vont en réserve.');
    s.bench.splice(k, 1);
    const enter = () => { p.game = g.id; p.team = team; p.id = s.players.length; p.slot = slot; unpin(p); s.players.push(p); pinPrices(s, p); };
    const alone = s.players.length <= 1; // seul joueur de l'orga : l'autre entre avant qu'il sorte
    if (alone) enter();
    const gone = removePlayer(s, oi); if (!gone.rookie) s.bench.push(gone);
    if (!alone) enter();
    return { placed: s.players.indexOf(p), team, out: gone.name, benched: gone.rookie ? null : gone.card };
  }
  // Retire un joueur (vendu) : renumérote et nettoie ce qui pointait sur lui
  function removePlayer(s, idx) {
    if (s.players.length <= 1) fail('Il te faut au moins un joueur dans ton orga.');
    const [p] = s.players.splice(idx, 1);
    s.players.forEach((x, k) => { x.id = k; });
    fillMissions(s);
    return p;
  }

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
        const tiers = tierRewards(s, i);
        return tiers.length ? { levels: k, lvl: p.lvl, tiers } : { levels: k, lvl: p.lvl };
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
        p.ab = now + ABILITY.ms * (worldPerk(s).abilityMs || 1); p.abReady = now + ABILITY.cooldown;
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
        // a.team : la salle (a.p : ancienne version du jeu encore ouverte, le joueur dont c'est la salle)
        const t = a.team === undefined || a.team === null ? s.players[playerIdx(s, a.p)].team || 0 : Number(a.team), x = s.teams[t];
        if (!x) fail('Salle inconnue.');
        const item = SETUP.find(i => i.id === a.id);
        if (!item) fail('Objet inconnu.');
        if (!teamPlayers(s, t).length) fail('Place d\'abord un joueur dans cette équipe.');
        if (brokenOf(s, t) === item) fail('En panne : répare-le d\'abord.');
        const lvl = setupLvl(s, t, item.id);
        if (lvl >= SETUP_MAX) fail('Déjà au top !');
        const c = setupCost(item, lvl, s, t);
        if (c > s.coins) fail('Pas assez de pièces.');
        s.coins -= c; x.setup = { ...(x.setup || {}), [item.id]: lvl + 1 };
        return { item: item.id, lvl: lvl + 1, name: setupTierName(item, lvl + 1) };
      }
      case 'repair': {
        const t = Number(a.team), item = brokenOf(s, t);
        if (!item) fail('Rien à réparer ici.');
        const c = repairCost(s);
        if (c > s.coins) fail('Pas assez de pièces.');
        s.coins -= c; delete s.teams[t].broken;
        return { item: item.id };
      }
      case 'train': {
        const pi = playerIdx(s, a.p), pl = s.players[pi];
        if ((pl.train || 0) >= TRAIN.max) fail('Entraînement au maximum !');
        // a.max : autant de niveaux que les pièces le permettent
        const want = a.max ? TRAIN.max : 1;
        let done = 0;
        while (done < want && (pl.train || 0) < TRAIN.max) {
          const c = trainCost(pl.train || 0, s, pi);
          if (c > s.coins * (1 + 1e-12)) break; // (marge d'arrondi sur les très grands nombres)
          s.coins = Math.max(0, s.coins - c); pl.train = (pl.train || 0) + 1; done++;
        }
        if (!done) fail('Pas assez de pièces.');
        return { train: pl.train, n: done };
      }
      case 'recruit': case 'newteam': fail('Tous les rosters sont ouverts : il suffit d\'y placer des joueurs.');
      // falls through
      case 'teamgame': fail('Chaque roster a son jeu : place les joueurs de ce jeu dans le roster correspondant.');
      // falls through
      case 'slot': return moveSlot(s, playerIdx(s, a.p), Number(a.slot));
      case 'coach': return setCoach(s, Number(a.card));
      case 'uncoach': return unsetCoach(s, Number(a.team));
      case 'startgame': {
        // Premier jeu de l'orga : le fondateur rejoint le roster choisi (seulement avant sa première cup)
        const g = gameOf(a.game), f = s.players.find(p => p.founder || !(p.card > 0));
        if (!f) fail('Fondateur introuvable.');
        if ((s.stats.cups || 0) > 0 || s.startGame) fail('Ton premier jeu est déjà choisi.');
        f.game = g.id; f.team = teamIdxOf(s, g.id); f.slot = 0;
        for (const q of s.players) if (q !== f && q.team === f.team && q.slot === 0) q.slot = freeSlot(s, f.team);
        s.startGame = g.id;
        return { game: g.id, team: f.team };
      }
      case 'teamname': {
        const t = Number(a.team), n = cleanName(a.name);
        if (!s.teams[t]) fail('Équipe inconnue.');
        if (n.length < 2) fail('Nom : 2 à 16 caractères.');
        s.teams[t].name = n;
        return { name: n };
      }
      case 'seen': { s.patchSeen = String(a.id || '').slice(0, 24); return { seen: s.patchSeen }; }
      case 'tuto': {
        // Étape du tuto (ou TUTO_DONE pour le passer / le finir ; 0 pour le revoir)
        const st = Math.round(Number(a.step));
        if (!(st >= 0 && st <= TUTO_DONE)) fail('Étape inconnue.');
        s.tuto = st;
        // Cadeau du tuto (une fois) : pas d'attente pour recruter le manager (étape 4) ni pour ouvrir le 2e pôle (étape 5)
        const gift = s.tutoGift || 0;
        if (st === 4 && !(gift & 1)) { s.coins = Math.max(s.coins, ROOMS[0].mgr); s.tutoGift = gift | 1; }
        if (st === 5 && !(gift & 2) && !(s.rooms[1] && s.rooms[1].lvl)) { s.coins = Math.max(s.coins, cost(s, 1, 1)); s.tutoGift = (s.tutoGift || 0) | 2; }
        return { tuto: s.tuto };
      }
      case 'cuppref': {
        // Cup préférée d'un joueur (jouée par « Toute l'équipe »)
        const pl = s.players[playerIdx(s, a.p)];
        if (a.cup && !CUPS.some(c => c.id === a.cup)) fail('Cup inconnue.');
        pl.cupPref = a.cup || null;
        return {};
      }
      case 'rename': {
        const pl = s.players[playerIdx(s, a.p)], n = cleanName(a.name);
        if (pl.card > 0) fail('Les joueurs du mercato gardent leur pseudo.');
        if (n.length < 2) fail('Pseudo : 2 à 16 caractères.');
        pl.name = uniqueName(s, n, pl);
        return { name: pl.name };
      }
      case 'place': {
        if (a.out !== undefined && a.out !== null) return replacePlayer(s, Number(a.card), playerIdx(s, a.out), now);
        const p = placeFromBench(s, Number(a.card), a.team, now, a.slot);
        return { placed: p.id, team: p.team };
      }
      case 'fill': {
        // Compléter une équipe d'un toucher (a.free : avec des recrues gratuites s'il manque encore du monde)
        const t = Number(a.team); if (!s.teams[t]) fail('Équipe inconnue.');
        if (!missingIn(s, t)) fail('Cette équipe est déjà complète.');
        const r = fillTeam(s, t, now, !!a.free && canRookies(s));
        if (!r.placed.length && !r.free.length) fail(`Aucun joueur ${teamGame(s, t).name} dans ta réserve.`);
        return r;
      }
      case 'bench': {
        const pi = playerIdx(s, a.p);
        if (!Array.isArray(s.bench)) s.bench = [];
        if (s.bench.length >= BENCH_MAX) fail(`Réserve pleine (${BENCH_MAX} joueurs max).`);
        if (!s.players[pi].card) fail('Seuls les joueurs du mercato (cartes) vont en réserve.');
        if (s.players.length <= 1) fail('Il te faut au moins un joueur dans une équipe.');
        const p = removePlayer(s, pi);
        if (p.rookie) return { left: p.name }; // une recrue gratuite ne va pas en réserve : elle quitte l'équipe
        s.bench.push(p);
        return { benched: p.card };
      }
      case 'move': {
        // Déménager : le local repart de zéro (pôles, staff, équipements, pièces) contre des étoiles de réputation
        // qui boostent les pièces pour toujours. Les joueurs restent (PR, cups, earnings) mais leur setup et
        // leur entraînement repartent de zéro : ils doivent être rééquipés dans la nouvelle ville.
        const g = repGain(s);
        if (g < 1) fail('Pas encore assez de réputation pour déménager.');
        s.rep = (s.rep || 0) + g; s.moves = (s.moves || 0) + 1; s.runEarned = 0; s.coins = 0;
        s.rooms = ROOMS.map(post); s.rooms[0].lvl = 1;
        for (const p of s.players) { p.train = 0; unpin(p); }
        for (const x of s.teams) { x.setup = noSetup(); delete x.ipx; delete x.psx; delete x.ord; delete x.broken; x.wear = 0; }
        for (const p of s.players) pinPrices(s, p); // nouvelle ville : nouveaux prix, d'après ce petit local
        s.missions = []; fillMissions(s);
        return { stars: g, rep: s.rep };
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
    const gems = 0, warp = [3, 4, 5, 3, 6, 8][seq % 6]; // les gemmes sont rares : pas dans les missions
    const kind = ['level', 'cups', 'setup', 'gear', 'earn', 'top'][seq % 6];
    if (kind === 'cups') return { id: seq, kind, goal: (s.stats.cups || 0) + 5, warp, gems };
    if (kind === 'top') return { id: seq, kind: 'top', lim: s.stats.best && s.stats.best <= 100 ? 10 : 100, goal: 1, since: s.last, warp, gems };
    if (kind === 'setup') {
      const own = s.teams.map((_, t) => t).filter(t => teamPlayers(s, t).length), t = own[seq % own.length], L = i => setupLvl(s, t, i.id);
      const item = SETUP.filter(i => L(i) < SETUP_MAX).sort((a, b) => setupCost(a, L(a), s, t) - setupCost(b, L(b), s, t))[0];
      if (item) return { id: seq, kind, t, item: item.id, goal: L(item) + 1, warp, gems };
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
      const below = open.filter(x => x.r.lvl < MAX_LEVEL), pk = below.length ? below[seq % below.length] : null;
      if (pk) { const nb2 = nextMilestone(pk.r.lvl); return { id: seq, kind: 'level', i: pk.i, goal: Math.min(MAX_LEVEL, nb2 && nb2 - pk.r.lvl <= 30 ? nb2 : pk.r.lvl + 10), warp, gems }; }
      return { id: seq, kind: 'cups', goal: (s.stats.cups || 0) + 5, warp, gems };
    }
    const goal = Math.max(200, Math.round(incomePerSec(s, {}, 0) * 1200));
    return { id: seq, kind: 'earn', goal, got: 0, warp, gems };
  }
  // Mission impossible à finir (pôle déjà au niveau max, joueur parti, pôle fermé…) : remplacée
  function missionDead(s, m) {
    if (m.kind === 'level') return m.goal > MAX_LEVEL || !s.rooms[m.i];
    if (m.kind === 'setup') return !s.teams[m.t] || !teamPlayers(s, m.t).length || !SETUP.some(i => i.id === m.item) || m.goal > SETUP_MAX;
    if (m.kind === 'gear') return !s.rooms[m.i] || !s.rooms[m.i].lvl || m.goal > GEAR_MAX;
    return false;
  }
  function fixMissions(s) {
    if (!Array.isArray(s.missions)) return;
    const ips = incomePerSec(s, {}, 0);
    for (const m of s.missions) {
      // Anciennes missions « Gagne X pièces » : compteur à zéro et objectif recalé sur les revenus actuels
      // (celles d'avant un déménagement visaient parfois des milliards de fois les revenus du moment)
      if (m.kind === 'earn' && m.got == null) { m.got = 0; m.goal = Math.max(200, Math.round(ips * 1200)); delete m.base; }
    }
    s.missions = s.missions.filter(m => missionProgress(s, m) >= m.goal || !missionDead(s, m));
  }
  function fillMissions(s) { fixMissions(s); while (s.missions.length < 3) s.missions.push(makeMission(s)); }
  function missionProgress(s, m) {
    if (m.kind === 'level') return Math.min(m.goal, s.rooms[m.i]?.lvl || 0);
    if (m.kind === 'cups') return Math.min(m.goal, s.stats.cups || 0);
    if (m.kind === 'setup') return Math.min(m.goal, setupLvl(s, m.t, m.item));
    if (m.kind === 'gear') return Math.min(m.goal, s.rooms[m.i]?.gear[m.j] || 0);
    if (m.kind === 'earn') return Math.min(m.goal, Math.max(0, m.got != null ? m.got : s.earnedTotal - m.base));
    if (m.kind === 'top') return s.players.some(p => p.cups.some(c => c.place <= m.lim && c.t >= (m.since || 0))) ? 1 : 0;
    return 0;
  }
  function missionLabel(m, s) {
    if (m.kind === 'level') return m.goal === 1 ? `Ouvre ${ROOMS[m.i].emoji} ${ROOMS[m.i].name}` : `Monte ${ROOMS[m.i].emoji} ${ROOMS[m.i].name} au niveau ${m.goal}`;
    if (m.kind === 'cups') return 'Joue 5 cups';
    if (m.kind === 'setup') { const it = SETUP.find(x => x.id === m.item), g = teamGame(s, m.t); return `Améliore ${it.emoji} ${itemLow(it)} de la salle ${g.name} (niveau ${m.goal})`; }
    if (m.kind === 'gear') return `Équipe ${ROOMS[m.i].emoji} ${ROOMS[m.i].name} : ${ROOMS[m.i].gear[m.j]} niveau ${m.goal}`;
    if (m.kind === 'top') return `Fais un top ${m.lim} en cup`;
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
    { id: 'outfit:k13', kind: 'outfit', name: 'Hoodie turquoise', rarity: 'commun', src: 'base', colors: ['#1eaaa9', '#0d2b26'] },
    { id: 'outfit:nuit', kind: 'outfit', name: 'Nuit blanche', rarity: 'rare', src: 'shop', gems: 450, colors: ['#1f1b3a', '#7c3aed'] },
    { id: 'outfit:rouge', kind: 'outfit', name: 'Rush rouge', rarity: 'rare', src: 'shop', gems: 450, colors: ['#dc2626', '#1f2937'] },
    { id: 'outfit:camo', kind: 'outfit', name: 'Camo', rarity: 'rare', src: 'shop', gems: 600, colors: ['#4d7c0f', '#365314'] },
    { id: 'outfit:neige', kind: 'outfit', name: 'Neige', rarity: 'rare', src: 'shop', gems: 600, colors: ['#f8fafc', '#93c5fd'] },
    { id: 'outfit:cyber', kind: 'outfit', name: 'Cyber', rarity: 'épique', src: 'shop', gems: 1200, colors: ['#ec4899', '#22d3ee'] },
    { id: 'outfit:or', kind: 'outfit', name: 'Or massif', rarity: 'légendaire', src: 'shop', gems: 2200, colors: ['#f59e0b', '#fde68a'] },
    { id: 'outfit:depart', kind: 'outfit', name: 'Rookie', rarity: 'rare', src: 'starter', colors: ['#f97316', '#111827'] },
    { id: 'outfit:streamer', kind: 'outfit', name: 'Streamer', rarity: 'rare', src: 'pass', colors: ['#9147ff', '#ffffff'] },
    { id: 'outfit:pro', kind: 'outfit', name: 'Joueur pro', rarity: 'épique', src: 'pass', colors: ['#0f172a', '#21d4c6'] },
    { id: 'outfit:capitaine', kind: 'outfit', name: 'Capitaine', rarity: 'légendaire', src: 'pr', colors: ['#ffffff', '#1eaaa9'] },
    { id: 'outfit:maillot', kind: 'outfit', name: 'Maillot officiel', rarity: 'exclusif', src: 'jersey', colors: ['#14532d', '#ffffff'] },
    { id: 'theme:base', kind: 'theme', name: 'Classique', rarity: 'commun', src: 'base', colors: ['#e2e8f0', '#1eaaa9'] },
    { id: 'theme:bois', kind: 'theme', name: 'Chalet', rarity: 'rare', src: 'shop', gems: 900, colors: ['#a16207', '#fef3c7'] },
    { id: 'theme:neon', kind: 'theme', name: 'Néon city', rarity: 'épique', src: 'shop', gems: 1500, colors: ['#111827', '#22d3ee'] },
    { id: 'theme:cyber', kind: 'theme', name: 'Cyber violet', rarity: 'épique', src: 'pass', colors: ['#2e1065', '#ec4899'] },
    { id: 'theme:or', kind: 'theme', name: 'Palace', rarity: 'légendaire', src: 'shop', gems: 3000, colors: ['#fef3c7', '#d97706'] },
    { id: 'theme:k13', kind: 'theme', name: 'Turquoise', rarity: 'épique', src: 'pass', colors: ['#0d2b26', '#21d4c6'] },
    { id: 'neon:cyan', kind: 'neon', name: 'Cyan', rarity: 'commun', src: 'base', colors: ['#22d3ee'] },
    { id: 'neon:rose', kind: 'neon', name: 'Rose', rarity: 'commun', src: 'shop', gems: 250, colors: ['#f472b6'] },
    { id: 'neon:vert', kind: 'neon', name: 'Vert', rarity: 'commun', src: 'shop', gems: 250, colors: ['#4ade80'] },
    { id: 'neon:violet', kind: 'neon', name: 'Violet', rarity: 'rare', src: 'pass', colors: ['#a78bfa'] },
    { id: 'neon:orange', kind: 'neon', name: 'Orange', rarity: 'commun', src: 'shop', gems: 250, colors: ['#fb923c'] },
    { id: 'neon:rgb', kind: 'neon', name: 'RGB', rarity: 'légendaire', src: 'pass', colors: ['#ff0000', '#00ff00', '#0000ff'] },
    { id: 'mascot:none', kind: 'mascot', name: 'Aucune', rarity: 'commun', src: 'base', colors: [] },
    { id: 'mascot:chat', kind: 'mascot', name: 'Le chat', rarity: 'rare', src: 'shop', gems: 750, colors: ['#f97316'] },
    { id: 'mascot:robot', kind: 'mascot', name: 'Robot', rarity: 'épique', src: 'shop', gems: 1300, colors: ['#94a3b8'] },
    { id: 'mascot:renard', kind: 'mascot', name: 'Renard', rarity: 'épique', src: 'pass', colors: ['#ea580c'] },
    { id: 'mascot:dragon', kind: 'mascot', name: 'Dragon', rarity: 'légendaire', src: 'pass', colors: ['#16a34a'] },
    { id: 'mascot:k13', kind: 'mascot', name: 'Mascotte turquoise', rarity: 'légendaire', src: 'pr', colors: ['#21d4c6'] },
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
  // 100 paliers, de plus en plus longs : palier t = 1 500 + 40·t XP (≈ 350 000 XP au total, une saison de ~80 jours)
  const PASS_TIERS = 100, PASS_XP = 1500;
  const passNeed = t => PASS_XP * t + 20 * t * (t + 1); // XP cumulée pour atteindre le palier t
  const PASS_COS_FREE = { 3: 'neon:violet', 20: 'outfit:streamer' };
  const PASS_COS_PREM = { 1: 'outfit:pro', 15: 'theme:cyber', 30: 'mascot:renard', 50: 'neon:rgb', 70: 'theme:k13', 100: 'mascot:dragon' };
  const PASS_REWARDS = Array.from({ length: PASS_TIERS }, (_, n) => {
    const t = n + 1;
    // Gratuit : des pièces, quelques boosts et gemmes, très peu de tickets
    const free = PASS_COS_FREE[t] ? { cos: PASS_COS_FREE[t] } : [8, 22, 48, 72, 95].includes(t) ? { tickets: 2 } : t % 25 === 0 ? { gems: 25 } : t % 10 === 0 ? { boost: 1 } : t % 2 ? { warp: 30 } : null;
    // Premium : skins, gemmes, boosts et beaucoup de tickets
    const prem = PASS_COS_PREM[t] ? { cos: PASS_COS_PREM[t] } : t === 45 ? { boost: 4 } : t === 90 ? { boost: 24 } : t % 10 === 5 ? { gems: t < 50 ? 100 : 150 } : t % 4 === 0 ? { tickets: 8 } : { warp: 60 };
    return { tier: t, free, prem };
  });
  function passTier(s) { const xp = s.pass.xp || 0; let t = 0; while (t < PASS_TIERS && passNeed(t + 1) <= xp) t++; return t; }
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
    // Tickets de cup : surtout dans le pass premium, quelques-uns dans le gratuit
    if (rw.tickets) for (const x of s.teams) addTickets(x, rw.tickets, now);
    return { reward: rw, gained };
  }

  // ── Images personnalisables (admin) : emplacements ─────────────────────────────
  const ASSET_SLOTS = [
    ...[['coin', 'Pièce 🪙'], ['gem', 'Gemme 💎'], ['pr', 'PR 🏆'], ['usd', 'Earnings 💵'], ['ticket', 'Ticket 🎟️'], ['hype', 'Hype ⚡'], ['boost', 'Boost 🚀'],
      ['chest', 'Coffre 🎁'], ['team', 'Équipe 👥'], ['missions', 'Missions 🎯'], ['pass', 'Pass 🎫'], ['shop', 'Boutique 🛍️'], ['rewards', 'Récompenses 🏷️'], ['top', 'Classement 🏆'],
      ['cup', 'Cash cup'], ['logo', 'Logo']].map(([k, l]) => ({ key: `icon:${k}`, group: 'Icônes', label: l })),
    { key: 'room:gaming', group: 'Salles (fond)', label: 'Salle de jeu' },
    ...ROOMS.slice(0, 18).map(r => ({ key: `room:${r.id}`, group: 'Salles (fond)', label: r.name })),
    ...ROOMS.slice(0, 18).map(r => ({ key: `staff:${r.id}`, group: 'Staff (portrait)', label: `${r.mgrName} · ${r.mgrRole}` })),
    ...SETUP.map(x => ({ key: `setup:${x.id}`, group: 'Setup (icônes)', label: x.name })),
  ];

  // ── Nombres : pièces en K, M, B, T, puis aa… ; dollars et PR comme sur un tracker ──
  const SUF = ['', 'K', 'M', 'B', 'T'], A = 'abcdefghijklmnopqrstuvwxyz';
  const suffix = e => (e < SUF.length ? SUF[e] : A[Math.floor((e - SUF.length) / 26) % 26] + A[(e - SUF.length) % 26]);
  function fmt(n) {
    if (!Number.isFinite(n)) return '∞';
    if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1).replace('.', ',') : String(Math.floor(n));
    const e = Math.floor(Math.log10(n) / 3), m = n / Math.pow(1000, e);
    const d = m >= 100 ? 0 : m >= 10 ? 1 : 2;
    return `${(Math.floor(m * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d).replace('.', ',')}${e < SUF.length ? ' ' : ''}${suffix(e)}`;
  }
  const usd = n => `$${Math.round(n).toLocaleString('en-US')}`;
  const prFmt = n => Math.round(n).toLocaleString('fr-FR');

  return {
    ROOMS, SETUP, SETUP_MAX, TRAIN, CUPS, PR_TABLE, PR_CUPS, cupName, cupsFor, prDropNext, defaultCup, PR_MAX, PR_DAYS, TICKET_MS, TICKET_MAX, SPEED_AT, PROFIT_AT, TIER_AT, TIER_NAMES, TIER_X, TIER_GEMS, tierOf, nextTier, tierRewards, eventInfo, eventPoints, EVENT_REWARDS, EVENT_THEMES, eventRewardFor, evPlays, playEventRound, EVENT_PLAYS, EVENT_MS, GAMES, gameOf, FOUNDER_CARD, RAR_NAME, lookup, FORMATIONS, formationOf, defaultTeams, teamIdxOf, coachLevel, freeSlot, toRosters, moveSlot, setCoach, unsetCoach, COACH_ROLE, gameOfPlayer, gamePR, NATIONS, ROLES, natOf, regionOf, roleOf, traitsFor, cardTraits, ensureTraits, chemistry, CHEM_MAX, playSession, teamGame, gameUnlocked, bestOf, lineup, playMatch, playMatches, FURNI_AT, MAX_LEVEL, SHIFT_MS, ABILITY, GameError,
    itemLow, setupLvl, setupOf, brokenOf, brokenRooms, repairCost, roomPts, itemPts, ROOM_PTS, pinRoom, talentPts,
    GEAR_MAX, GEAR_X, gearCost, stageX, HQ_X, SETUP_HOURS, repGain, moveNeed, WORLDS, worldName, WORLD_PERKS, worldPerk, REP_X, repMult, PLAYER_MAX, TEAM_MAX, TEAMS_NEW, newTeamInfo, teamPlayers, seatsOf, proLook, proStats, missingIn, fullTeam, fillTeam, fillPlan, canRookies, eventPlayers, totalSeats, freeSeats, RECRUIT, SKINS, HAIRS, recruitInfo, openPoles, ratingOf, bestPlayer, teamTickets, TUTO_DONE, COUNTRIES, CITIES, LAND_MOVES, LAND_NEED, landNeed, landRec, landMoves, LAND_KEYS, landOf, landUnlocked, bestEarned, allPlayers, switchLand, decayFans, ASSET_SLOTS, CARD_STATS, cardRarity, cardTalent, cardPrice, EVO_STEP, EVO_MAX, ICON_GEMS, ovrFromTalent, playerOvr, evoInfo, evolve, makeIcon, freeTeam, addCardPlayer, removePlayer, newPlayer,
    VERSION, LAND_DAYS, landDays, playDays, migrate, create, clone, view, settle, act, playCup, cupFor, prOf, bestCup, meanPR, targetPR, playerValue, tickets, syncTickets, addTickets, fillTickets, teamTk, readyTeams, nextTicketAt, ticketsFullAt, refillCost, playRound, playTicket, playAllGames, RIVALS, DUEL_PTS, duelPoints, duelAdd, weekInfo, rivalOf, rivalReward, rivalPace, rivalInfo, syncRival, sessionPoints, rating, setupCost, setupTierName, trainCost, trainMax, SETUP_MIN, pinPrices, PACKS, BENCH_MAX, RAR_RANGE, packOf, packPrice, packCurs, packWallet, PR_IDLE_DAYS, PR_IDLE_FADE, idleFactor, bakeIdle, STREAK, STREAK_SAVE, streakReward, streakInfo, streakClaim, PACK_DEALS, dealOf, dealBase, dealPrice, dealOffPct, dealCards, dealLive, maybeDeal, payDeal, DEAL_MIN, ICON_PRIZE_X, rollPack, payPack, benchCard, placeFromBench,
    cost, maxBuy, nextMilestone, unlocked, furniture, cycle, payout, ratePerSec, incomePerSec, globalMult, gearMult, working,
    fillMissions, missionProgress, missionLabel, claimMission, warp, earn,
    COSMETICS, COS_BY_ID, DEFAULT_EQ, buyCosmetic, grantCosmetic, dailyShop, PASS_TIERS, PASS_XP, PASS_REWARDS, passTier, passNeed, claimPass,
    fmt, usd, prFmt,
  };
}));
