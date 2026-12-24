'use strict';
/**
 * Cartes et mercato du Tycoon : des cartes de vrais joueurs façon FIFA (note /98, 5 stats), plusieurs exemplaires possibles.
 *  - Les cartes viennent des packs et des récompenses ; le jeu ne vend aucune carte.
 *  - Mercato entre joueurs : un membre met sa carte en vente à son prix, un autre l'achète, le vendeur touche le prix moins 5 %.
 *  - Vente rapide : la carte disparaît, le membre récupère 50 % de sa valeur.
 * Tout se paie en earnings ($) du jeu : aucune gemme ni argent réel ne passe d'un membre à l'autre.
 */
const E = require('../../frontend/public/js/tycoon-engine');
const { dbGet, dbAll, dbRun } = require('../models/db');

// Mise en vente : prix libre entre $1 et $100 000 000 (c'est le marché qui décide)
const TAX = 0.05, RELEASE = 0.5, LIST_MIN = 0.5, LIST_MAX = 50, PRICE_MIN = 1, PRICE_MAX = 1e8;
const T = () => require('./tycoon');

// Secours si la base des pros était vide : pseudo inventé
const SYL = ['ka', 'ry', 'zo', 'mi', 'lu', 'xe', 'no', 'va', 'ti', 'ro', 'ky', 'za', 'fe', 'do', 'ra', 'si', 'ny', 'pa', 'qu', 've', 'jo', 'ze', 'ma', 'li'];
function inventName(used) {
  for (let k = 0; k < 200; k++) {
    const r = n => Math.floor(Math.random() * n);
    let n = SYL[r(SYL.length)] + SYL[r(SYL.length)] + (r(3) ? '' : SYL[r(SYL.length)]);
    n = n[0].toUpperCase() + n.slice(1);
    if (!used.has(n.toLowerCase())) { used.add(n.toLowerCase()); return n; }
  }
  return `Joueur ${Date.now() % 100000}`;
}
function rollOvr() {
  const x = Math.random();
  if (x < 0.55) return 58 + Math.floor(Math.random() * 12); // bronze 58-69
  if (x < 0.85) return 70 + Math.floor(Math.random() * 10); // argent
  if (x < 0.97) return 80 + Math.floor(Math.random() * 10); // or
  return 90 + Math.floor(Math.random() * 5);                // légende 90-94
}
// Jeux tirés à parts égales (packs, mercato, récompenses)
const GAME_W = [['dropzone', 100 / 6], ['nitro', 100 / 6], ['board', 100 / 6], ['clutch', 100 / 6], ['lanes', 100 / 6], ['frontline', 100 / 6]];
const COACH_RATE = 0.1;
function rollGame() { let x = Math.random() * 100; for (const [g, w] of GAME_W) { if (x < w) return g; x -= w; } return 'dropzone'; }

// ── Vrais joueurs pros ──────────────────────────────────────────────────────────
// La base (tycoon_pros) vient de scripts/build-pros.py ; l'admin y corrige pays / rôle / note (edited = 1 : gardé).
// Toutes les cartes sont des exemplaires d'un pro : comme dans FIFA, il peut y avoir plusieurs Faker.
const PRO_DATA = require('./tycoon-pros-data');
const proStats = E.proStats; // même calcul que sur les cartes affichées (tycoon-engine.js)
let prosSeeded = false;
function seedPros() {
  if (prosSeeded) return; prosSeeded = true;
  const have = new Map(dbAll('SELECT id, name, game, edited FROM tycoon_pros').map(r => [`${r.game}:${r.name.toLowerCase()}`, r]));
  for (const [name, game, nat, role, ovr, rank, region] of PRO_DATA) {
    const st = JSON.stringify(proStats(name, role, ovr)), old = have.get(`${game}:${name.toLowerCase()}`);
    if (!old) dbRun('INSERT INTO tycoon_pros (name, game, nat, role, ovr, rank, region, stats) VALUES (?,?,?,?,?,?,?,?)', [name, game, nat, role, ovr, rank, region || '', st]);
    else if (!old.edited) dbRun('UPDATE tycoon_pros SET nat=?, role=?, ovr=?, rank=?, region=?, stats=? WHERE id=?', [nat, role, ovr, rank, region || '', st, old.id]);
  }
}
// Le pro d'une carte tirée : même jeu, même rareté, note la plus proche (au hasard parmi les ±2)
// Choix du pro : même rareté, note proche (±3), au hasard parmi tous ceux-là. Les jeux qui ont peu de pros à cette
// rareté piochent aussi dans les autres jeux (sinon toujours la même carte), et on évite ce que le joueur a déjà
// (et ce qui vient de sortir dans le même pack) tant qu'il reste d'autres choix.
function pickPro(ovr, game, avoid, strict) {
  seedPros();
  const rar = E.cardRarity(ovr), every = dbAll('SELECT * FROM tycoon_pros WHERE active=1');
  if (!every.length) return null;
  const same = every.filter(p => E.cardRarity(p.ovr) === rar);
  let l = same.filter(p => p.game === game);
  if (l.length < 8 && !(strict && l.length)) l = same.length ? same : every;
  let near = l.filter(p => Math.abs(p.ovr - ovr) <= 3);
  if (near.length < 4) near = [...l].sort((a, b) => Math.abs(a.ovr - ovr) - Math.abs(b.ovr - ovr)).slice(0, Math.max(4, Math.min(12, l.length)));
  if (avoid && avoid.size) { const fresh = near.filter(p => !avoid.has(p.id)); if (fresh.length) near = fresh; }
  return near[Math.floor(Math.random() * near.length)];
}
function insertProCard(pro, { owner, coach } = {}) {
  const r = dbRun('INSERT INTO tycoon_cards (name, club, ovr, stats, owner_id, game, coach, nat, role, pro, pro_id) VALUES (?,?,?,?,?,?,?,?,?,1,?)',
    [pro.name, '', pro.ovr, pro.stats, owner || null, pro.game, coach ? 1 : 0, pro.nat, pro.role, pro.id]);
  return r && r.lastInsertRowid !== undefined ? Number(r.lastInsertRowid) : dbGet('SELECT MAX(id) AS id FROM tycoon_cards').id;
}
// ovrs : notes imposées (packs) ; owner : carte créée directement chez ce membre. Renvoie les ids créés.
function generate(n, { min, max, ovrs, owner, game, need } = {}) {
  const ids = [];
  // Pros déjà possédés par ce membre : on tire d'abord des têtes qu'il n'a pas
  const avoid = new Set(owner ? dbAll('SELECT pro_id FROM tycoon_cards WHERE owner_id=? AND active=1 AND pro_id IS NOT NULL', [owner]).map(r => r.pro_id) : []);
  for (let k = 0; k < n; k++) {
    let ovr = ovrs ? ovrs[k] : rollOvr();
    if (!ovrs && (min || max)) { const lo = Math.max(40, min || 58), hi = Math.max(lo, Math.min(98, max || 94)); ovr = lo + Math.floor(Math.random() * (hi - lo + 1)); }
    // need : jeux où l'orga a une équipe à compléter (4 cartes sur 10 vont vers eux, jamais un coach)
    const help = need && need.length && Math.random() < 0.4;
    const g = (typeof game === 'function' ? game() : game) || (help ? need[Math.floor(Math.random() * need.length)] : rollGame()), pro = pickPro(ovr, g, avoid, !!game || help), coach = !help && Math.random() < COACH_RATE;
    if (pro) { avoid.add(pro.id); ids.push(insertProCard(pro, { owner, coach })); continue; }
    const st = JSON.stringify(proStats('x' + k, 'flex', ovr));
    const r = dbRun('INSERT INTO tycoon_cards (name, club, ovr, stats, owner_id, game, coach) VALUES (?,?,?,?,?,?,?)', [inventName(new Set()), '', ovr, st, owner || null, g, coach ? 1 : 0]);
    ids.push(r && r.lastInsertRowid !== undefined ? Number(r.lastInsertRowid) : dbGet('SELECT MAX(id) AS id FROM tycoon_cards').id);
  }
  return ovrs || owner ? ids : n;
}
// Jeux dont l'équipe a déjà du monde mais des places vides (sinon : tous ceux qui ont des places vides).
// Une équipe incomplète ne peut pas jouer : les packs aident donc à finir celles qui sont commencées.
function needGames(s) {
  const open = s.teams.map((t, k) => ({ g: t.game, n: E.teamPlayers(s, k).length, miss: E.missingIn(s, k) })).filter(x => x.miss > 0);
  const begun = open.filter(x => x.n > 0);
  return (begun.length ? begun : open).map(x => x.g);
}
// Cartes d'un pack ou d'une récompense pour ce membre, rangées dans sa réserve
function draw(userId, s, ovrs, now) {
  const got = generate(ovrs.length, { ovrs, owner: userId, need: needGames(s) }).map(id => card(id));
  for (const c of got) { E.benchCard(s, c, now); dbRun('INSERT INTO tycoon_transfers (card_id, from_id, to_id, price) VALUES (?,?,?,?)', [c.id, null, userId, 0]); }
  return got;
}
// Pack de départ : exactement les coéquipiers qui manquent à la première équipe (même jeu, rôles différents). Ils prennent
// leur place tout de suite : le joueur choisit un jeu, ouvre son pack, et peut lancer son premier tournoi.
const STARTERS = [80, 72, 68, 65];
function starterPack(userId, s, ti, now) {
  seedPros();
  const g = s.teams[ti].game, roles = new Set(E.teamPlayers(s, ti).map(p => p.role)), avoid = new Set(), got = [];
  const pros = dbAll('SELECT * FROM tycoon_pros WHERE active=1 AND game=?', [g]);
  for (const ovr of STARTERS.slice(0, E.missingIn(s, ti))) {
    const rar = E.cardRarity(ovr), l = pros.filter(p => !avoid.has(p.id) && E.cardRarity(p.ovr) === rar).sort((x, y) => (roles.has(x.role) ? 1 : 0) - (roles.has(y.role) ? 1 : 0) || Math.abs(x.ovr - ovr) - Math.abs(y.ovr - ovr));
    const top = l.filter(p => roles.has(p.role) === roles.has(l[0].role)).slice(0, 8), pro = top[Math.floor(Math.random() * top.length)];
    if (!pro) continue;
    avoid.add(pro.id); roles.add(pro.role);
    const c = card(insertProCard(pro, { owner: userId })); got.push(c);
    E.benchCard(s, c, now); E.placeFromBench(s, c.id, ti, now);
    dbRun('INSERT INTO tycoon_transfers (card_id, from_id, to_id, price) VALUES (?,?,?,?)', [c.id, null, userId, 0]);
  }
  E.fillTeam(s, ti, now, true); // base des pros vide pour ce jeu : des recrues complètent
  return got;
}
let seeded = false;
function seed() {
  if (seeded) return; seeded = true;
  seedPros();
  migrateToPros();
  // v3 : plus de mercato du jeu ni de cartes K13 : les cartes libres disparaissent, les K13 deviennent des pros
  if (!dbGet('SELECT value FROM app_settings WHERE key=?', ['tycoon_market_v3'])) {
    dbRun("UPDATE tycoon_cards SET active=0 WHERE owner_id IS NULL");
    dbRun("UPDATE tycoon_cards SET club='' WHERE club='K13'");
    dbRun("DELETE FROM app_settings WHERE key=?", [MIGRATION]);
    migrateToPros();
    dbRun('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', ['tycoon_market_v3', String(Date.now())]);
  }
  // v4 : les doublons gardent le vrai pseudo de leur carte (plus de « Rw9 2 ») : on relit les pseudos des cartes
  if (!dbGet('SELECT value FROM app_settings WHERE key=?', ['tycoon_names_v4'])) {
    dbRun("DELETE FROM app_settings WHERE key=?", [MIGRATION]);
    migrateToPros();
    dbRun('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', ['tycoon_names_v4', String(Date.now())]);
  }
  fixTalents();
}
// Une fois : toutes les cartes deviennent des exemplaires de vrais pros (même jeu, même rareté, note la plus proche).
// Les joueurs des orgas suivent leur carte (pseudo, pays, rôle, note) ; un joueur sans carte reçoit la sienne.
const MIGRATION = 'tycoon_pros_v2';
function migrateToPros() {
  if (dbGet('SELECT value FROM app_settings WHERE key=?', [MIGRATION])) return;
  const byKey = new Map(dbAll('SELECT * FROM tycoon_pros').map(p => [`${p.game}:${p.name.toLowerCase()}`, p]));
  const set = (c, pro, ovr) => dbRun('UPDATE tycoon_cards SET name=?, ovr=?, stats=?, nat=?, role=?, game=?, pro=1, pro_id=?, price=NULL WHERE id=?', [pro.name, ovr, pro.stats, pro.nat, pro.role, pro.game, pro.id, c.id]);
  let n = 0;
  for (const c of dbAll("SELECT * FROM tycoon_cards WHERE pro_id IS NULL AND COALESCE(club,'')<>'K13'")) {
    const g = c.game || 'dropzone', same = byKey.get(`${g}:${String(c.name).toLowerCase()}`);
    // Ancienne carte pro (même pseudo) : garde sa note si la nouvelle est d'une autre rareté
    const pro = same || pickPro(c.ovr, g);
    if (!pro) continue;
    set(c, pro, same && E.cardRarity(same.ovr) !== E.cardRarity(c.ovr) ? c.ovr : pro.ovr); n++;
  }
  // Parties : pseudo / pays / rôle / note des joueurs liés à une carte ; les joueurs sans carte en reçoivent une
  const t = T();
  for (const { user_id: uid } of dbAll('SELECT user_id FROM tycoon')) {
    try {
      const s = t.load(uid, Date.now()); let changed = false;
      for (const box of [s, ...Object.values(s.lands || {})]) {
        for (const p of [...(box.players || []), ...(box.bench || []), ...(box.forSale || [])]) {
          // Le fondateur (toi) reste ; les anciennes recrues sans carte (fondateurs « bis ») reçoivent un vrai joueur
          if (p.card === E.FOUNDER_CARD) continue;
          if (p.founder || p.card < 0) { delete p.founder; p.card = 0; }
          let c = p.card > 0 ? dbGet('SELECT * FROM tycoon_cards WHERE id=?', [p.card]) : null;
          if (!c) { const id = generate(1, { ovrs: [Math.max(58, Math.min(94, p.ovr || E.playerOvr?.(p) || 65))], owner: uid, game: p.game || 'dropzone' })[0]; c = dbGet('SELECT * FROM tycoon_cards WHERE id=?', [id]); p.card = c.id; }
          if (c.club === 'K13') continue;
          p.name = c.name; p.nat = c.nat || p.nat; if (p.role !== 'coach' && !c.coach) p.role = c.role || p.role; p.game = c.game || p.game; changed = true;
        }
      }
      if (changed) t.save(uid, s);
    } catch (e) { console.warn('[Tycoon] Migration pros :', uid, e.message); }
  }
  dbRun('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', [MIGRATION, String(Date.now())]);
  console.log(`[Tycoon] Cartes passées en vrais joueurs : ${n}`);
}
// Les joueurs des orgas prennent la note / le talent / le pseudo / le pays / le rôle de leur carte
function fixTalents() {
  const t = T(), by = new Map();
  for (const r of dbAll('SELECT id, ovr, owner_id, name, nat, role, coach FROM tycoon_cards WHERE owner_id IS NOT NULL')) { if (!by.has(r.owner_id)) by.set(r.owner_id, new Map()); by.get(r.owner_id).set(r.id, r); }
  for (const [uid, cards] of by) {
    try {
      const s = t.load(uid, Date.now());
      let changed = false;
      for (const p of E.allPlayers(s)) {
        const r = cards.get(p.card); if (!r) continue;
        const role = r.role && !r.coach && p.role !== 'coach' ? r.role : p.role;
        if (p.talent !== E.cardTalent(r.ovr) || p.ovr !== r.ovr || p.name !== r.name || (r.nat && p.nat !== r.nat) || p.role !== role) {
          p.talent = E.cardTalent(r.ovr); p.ovr = r.ovr; p.name = r.name; if (r.nat) p.nat = r.nat; p.role = role; changed = true;
        }
      }
      if (changed) t.save(uid, s);
    } catch (e) { console.warn('[Tycoon] Mercato, talent :', e.message); }
  }
}
function parse(row) {
  if (!row) return null;
  let stats = {}; try { stats = JSON.parse(row.stats || '{}'); } catch {}
  return { id: row.id, name: row.name, club: row.club || '', ovr: row.ovr, stats, rarity: row.rarity || E.cardRarity(row.ovr), price: row.price > 0 ? row.price : E.cardPrice(row.ovr), owner_id: row.owner_id || null, list_price: row.list_price || null, active: !!row.active, game: row.game || 'dropzone', coach: row.coach ? 1 : 0, ...(row.nat ? { nat: row.nat } : {}), ...(row.role ? { role: row.role } : {}), pro: row.pro ? 1 : 0 };
}
const card = id => parse(dbGet('SELECT * FROM tycoon_cards WHERE id=?', [Number(id)]));
const nameOf = id => { const u = dbGet('SELECT username, discord_username FROM users WHERE id=?', [id]); return u ? u.discord_username || u.username : '?'; };

// Le joueur d'une carte dans la partie de son orga (en jeu, en réserve ou en vente), et sa valeur avec son PR
const manOf = w => (w.sale !== undefined ? w.box.forSale[w.sale] : w.bench !== undefined ? w.box.bench[w.bench] : w.idx >= 0 ? w.box.players[w.idx] : null);
const prIn = (w, now) => { const p = manOf(w); return p && Array.isArray(p.cups) ? E.prOf(p, now) : 0; };
const valueIn = (c, w, now) => E.playerValue(c.ovr, prIn(w, now), c.price);

function list(userId) {
  seed();
  // Le mercato : les cartes mises en vente par les joueurs, et les tiennes
  const rows = dbAll('SELECT c.*, u.username, u.discord_username FROM tycoon_cards c LEFT JOIN users u ON u.id=c.owner_id WHERE c.active=1 AND c.owner_id IS NOT NULL AND (c.list_price IS NOT NULL OR c.owner_id=?) ORDER BY c.ovr DESC, c.id', [userId]);
  // PR de chaque joueur affiché : lu dans la partie de son orga (une seule lecture par orga)
  const now = Date.now(), saves = new Map();
  const prOfCard = r => {
    if (!saves.has(r.owner_id)) { let s = null; try { s = JSON.parse(dbGet('SELECT data FROM tycoon WHERE user_id=?', [r.owner_id]).data); } catch { /* partie absente */ } saves.set(r.owner_id, s); }
    const s = saves.get(r.owner_id); if (!s) return 0;
    try { return prIn(whereCard(s, r.id), now); } catch { return 0; }
  };
  return rows.map(r => { const c = parse(r), pr = prOfCard(r); return { ...c, pr, value: E.playerValue(c.ovr, pr, c.price), row: r }; }).map(({ row: r, ...c }) => ({ ...c, ...E.cardTraits(r), owner: r.owner_id ? (r.discord_username || r.username) : null, mine: r.owner_id === userId }));
}

// Tous les pros d'un jeu (écran d'équipe, « Tous les joueurs ») : ceux qui existent, les exemplaires de ce membre
// et la carte la moins chère en vente chez les autres. Lignes courtes : [id, pseudo, pays, rôle, note, [5 stats]].
function pros(userId, gameId) {
  seed();
  const game = E.GAMES.some(g => g.id === gameId) ? gameId : 'dropzone';
  const list = dbAll('SELECT id, name, nat, role, ovr, stats FROM tycoon_pros WHERE active=1 AND game=? ORDER BY ovr DESC, COALESCE(rank, 9999), name', [game]).map(p => {
    let st = {}; try { st = JSON.parse(p.stats || '{}'); } catch { /* stats illisibles : recalculées */ }
    if (!Object.keys(st).length) st = proStats(p.name, p.role, p.ovr);
    return [p.id, p.name, p.nat, p.role, p.ovr, E.CARD_STATS.map(([k]) => st[k] ?? p.ovr)];
  });
  const mine = {}, sale = {};
  for (const c of dbAll('SELECT id, pro_id FROM tycoon_cards WHERE owner_id=? AND active=1 AND pro_id IS NOT NULL AND game=? ORDER BY ovr DESC, id', [userId, game])) (mine[c.pro_id] = mine[c.pro_id] || []).push(c.id);
  for (const c of dbAll('SELECT id, pro_id, list_price FROM tycoon_cards WHERE active=1 AND list_price IS NOT NULL AND coach=0 AND pro_id IS NOT NULL AND owner_id IS NOT NULL AND owner_id<>? AND game=? ORDER BY list_price, id', [userId, game])) if (!sale[c.pro_id]) sale[c.pro_id] = [c.id, c.list_price];
  return { game, pros: list, mine, sale };
}

// Charge une partie et l'avance jusqu'à maintenant (mêmes bonus que le jeu)
async function open(userId, now) {
  const t = T(), c = t.settings(), b = await t.bonusesOf(userId), h = t.hypeOf(userId, c);
  const s = t.load(userId, now);
  E.settle(s, now, t.modsFor(b, c, h.bonus));
  return s;
}
const fail = m => { throw new E.GameError(m); };
// Le pays (partie) où se trouve le joueur d'une carte : le pays actif ou un pays en pause
// sale : le joueur est en vente (il a quitté sa place et attend sur le banc du mercato)
function whereCard(s, cardId) {
  for (const box of [s, ...Object.values(s.lands || {})]) {
    const k = (box.forSale || []).findIndex(p => p.card === cardId);
    if (k >= 0) return { box, idx: -1, sale: k };
    const b = (box.bench || []).findIndex(p => p.card === cardId);
    if (b >= 0) return { box, idx: -1, bench: b };
    const idx = (box.players || []).findIndex(p => p.card === cardId);
    if (idx >= 0) return { box, idx };
    const ct = (box.teams || []).findIndex(t => t.coach && t.coach.card === cardId);
    if (ct >= 0) return { box, idx: -1, coach: ct };
  }
  return { box: s, idx: -1 };
}
// Sort le joueur de l'orga du vendeur (de sa place ou du banc des ventes)
function takeOut(w) {
  if (w.sale !== undefined) return w.box.forSale.splice(w.sale, 1)[0];
  if (w.bench !== undefined) return w.box.bench.splice(w.bench, 1)[0];
  if (w.coach !== undefined) { const c = w.box.teams[w.coach].coach; delete w.box.teams[w.coach].coach; return c; }
  if (w.idx >= 0) return E.removePlayer(w.box, w.idx);
  return null;
}

async function act(userId, a = {}) {
  seed();
  const now = Date.now(), t = T();
  if (a.type === 'evolve') {
    const s = await open(userId, now), k = Number(a.player), p = s.players[k];
    if (!p) fail('Joueur inconnu.');
    // Joueur du mercato : sa carte évolue aussi (sa note et sa valeur suivent s'il est revendu)
    const c = p.card ? card(p.card) : null;
    if (c) p.ovr = c.ovr;
    const e = E.evolve(s, k, Array.isArray(a.fodder) ? a.fodder.slice(0, 20) : []);
    // Cartes sacrifiées : elles disparaissent
    for (const id of e.used || []) {
      dbRun('UPDATE tycoon_cards SET owner_id=NULL, list_price=NULL, active=0 WHERE id=? AND owner_id=?', [id, userId]);
      dbRun('INSERT INTO tycoon_transfers (card_id, from_id, to_id, price) VALUES (?,?,NULL,?)', [id, userId, 0]);
    }
    if (c) {
      const st = Object.fromEntries(Object.entries(c.stats || {}).map(([key, v]) => [key, Math.min(99, v + E.EVO_STEP)]));
      dbRun('UPDATE tycoon_cards SET ovr=?, stats=? WHERE id=?', [e.to, JSON.stringify(st), c.id]);
    }
    t.save(userId, s);
    return { message: e.rTo !== e.rFrom ? `🎉 ${p.name} passe ${({ argent: 'Argent', or: 'Or', legende: 'Légende', icone: 'Icône' })[e.rTo] || e.rTo} : ${e.to} !` : `⬆️ ${p.name} évolue : ${e.from} → ${e.to}`, evolved: e };
  }
  // Offres de packs : on regarde s'il faut en proposer une (boutique ouverte), ou on achète celle en cours
  if (a.type === 'dealpeek') {
    const s = await open(userId, now);
    if (E.maybeDeal(s, now)) t.save(userId, s);
    return { message: '' };
  }
  // Pack de bienvenue : offert une seule fois, ouvert dès le début pour faire découvrir les packs
  if (a.type === 'welcome') {
    const s = await open(userId, now);
    if (s.welcomePack) fail('Pack de bienvenue déjà ouvert.');
    s.welcomePack = now;
    const ti = E.teamIdxOf(s, s.startGame || 'dropzone');
    if (E.missingIn(s, ti)) {
      const cards = starterPack(userId, s, ti, now);
      t.save(userId, s);
      return { message: '', pack: { id: 'or', cards, starter: s.teams[ti].game } };
    }
    const got = grantPack(userId, s, 'or', now); // équipe déjà complète (ancien joueur) : un vrai Pack Or
    t.save(userId, s);
    return { message: '', pack: { id: got.pack, cards: got.cards, full: got.full, gems: got.gems } };
  }
  if (a.type === 'deal') {
    const s = await open(userId, now);
    const { deal, price, packs } = E.payDeal(s, now);
    const out = [];
    for (const pk of packs) {
      out.push({ id: pk.id, cards: draw(userId, s, E.rollPack(pk), now) });
    }
    t.save(userId, s);
    try { dbRun('INSERT INTO tycoon_events (user_id, name, data, session, at) VALUES (?,?,?,?,?)', [userId, 'deal_buy', JSON.stringify({ deal: deal.id, price }), '', now]); } catch (e) { console.warn('[Tycoon] deal_buy :', e.message); }
    return { message: `${deal.name} : ${out.reduce((n, p) => n + p.cards.length, 0)} joueurs dans ta réserve.`, deal: { id: deal.id, packs: out } };
  }
  if (a.type === 'pack') {
    const s = await open(userId, now);
    const { pack, price, cur } = E.payPack(s, String(a.pack || ''), a.cur === 'gems' ? 'gems' : a.cur === 'earn' ? 'earn' : undefined);
    const ovrs = E.rollPack(pack);
    const got = draw(userId, s, ovrs, now);
    t.save(userId, s);
    try { dbRun('INSERT INTO tycoon_events (user_id, name, data, session, at) VALUES (?,?,?,?,?)', [userId, 'pack_open', JSON.stringify({ pack: pack.id, cur, price, ovrs }), '', now]); } catch (e) { console.warn('[Tycoon] pack_open :', e.message); }
    E.maybeDeal(s, now); t.save(userId, s); // juste après l'ouverture : bon moment pour proposer un lot
    const best = got.reduce((a2, b2) => (b2.ovr > a2.ovr ? b2 : a2));
    return { message: `${pack.name} : ${got.length} joueurs dans ta réserve (meilleur : ${best.name}, ${best.ovr})`, pack: { id: pack.id, cards: got } };
  }
  // Mercato entre joueurs : réservé aux comptes sauvegardés (Apple, Google, Discord) pour éviter les multi-comptes
  if (['buy', 'list'].includes(a.type) && require('./app-store').isGuest(userId)) fail('Sauvegarde ta partie (Apple, Discord ou Google) pour acheter et vendre au mercato.');
  // Vente rapide en lot : uniquement des joueurs de la réserve (jamais un titulaire, un coach ou un joueur en vente)
  if (a.type === 'releasemany') {
    const ids = [...new Set((Array.isArray(a.cards) ? a.cards : []).map(Number).filter(Number.isInteger))].slice(0, E.BENCH_MAX);
    if (!ids.length) fail('Choisis au moins un joueur.');
    const s = await open(userId, now);
    let back = 0, n = 0;
    for (const id of ids) {
      const c = card(id);
      if (!c || c.owner_id !== userId) continue;
      const w = whereCard(s, id);
      if (w.bench === undefined) continue;
      const b = Math.floor(valueIn(c, w, now) * RELEASE);
      takeOut(w);
      w.box.earnings = (w.box.earnings || 0) + b; back += b; n++;
      dbRun('UPDATE tycoon_cards SET owner_id=NULL, list_price=NULL, active=0 WHERE id=?', [id]);
      dbRun('INSERT INTO tycoon_transfers (card_id, from_id, to_id, price) VALUES (?,?,NULL,?)', [id, userId, b]);
    }
    if (!n) fail('Aucun de ces joueurs n\'est dans ta réserve.');
    t.save(userId, s);
    return { message: `${n} joueur${n > 1 ? 's' : ''} vendu${n > 1 ? 's' : ''} : +${E.usd(back)}.`, released: n, back };
  }
  const c = card(a.card);
  if (!c || !c.active) fail('Joueur introuvable au mercato.');

  if (a.type === 'buy') {
    if (c.owner_id === userId) fail('Ce joueur est déjà dans ton orga.');
    // Mercato entre joueurs seulement : le jeu ne vend plus de cartes (elles viennent des packs)
    if (!c.owner_id) fail(`${c.name} n'est plus en vente.`);
    const price = c.list_price;
    if (!price) fail(`${c.name} n'est pas à vendre.`);
    const s = await open(userId, now);
    // Un coach va en réserve (puis à la place de coach de son roster si elle est libre)
    const team = c.coach ? -1 : E.freeTeam(s, a.team, (c.game || 'dropzone'));
    // Pas de place libre : il va dans la réserve (s'il y a de la place)
    if (team < 0 && (s.bench || []).length >= E.BENCH_MAX) fail(`Aucune place libre et réserve pleine (${E.BENCH_MAX}) : libère une place ou vide ta réserve.`);
    if ((s.earnings || 0) < price) fail(`Il te faut ${E.usd(price)} d'earnings.`);
    // Le vendeur : on retire le joueur de son orga (il part avec ses cups et son entraînement) et on le paie
    let moved = null;
    if (c.owner_id) {
      const seller = await open(c.owner_id, now);
      const w = whereCard(seller, c.id), box = w.box;
      if (w.idx >= 0 && box.players.length <= 1) fail(`${c.name} est le dernier joueur de son orga : il ne peut pas partir.`);
      moved = takeOut(w);
      // Le vendeur est payé dans le pays où jouait le joueur
      box.earnings = (box.earnings || 0) + Math.floor(price * (1 - TAX));
      t.save(c.owner_id, seller);
    }
    s.earnings -= price;
    let p;
    if (team >= 0) { p = E.addCardPlayer(s, c, team, now, moved); if (a.slot !== undefined && a.slot !== null && a.slot !== '') try { E.moveSlot(s, p.id, Number(a.slot)); } catch { /* position inconnue : on garde la première libre */ } }
    else { p = moved ? JSON.parse(JSON.stringify(moved)) : E.benchCard(s, c, now); if (moved) { delete p.ipx; delete p.psx; delete p.slot; p.team = 0; p.card = c.id; Object.assign(p, { game: c.game || p.game || 'dropzone' }); if (c.coach) p.role = 'coach'; s.bench.push(p); } }
    if (c.coach) { const ti = E.teamIdxOf(s, c.game || 'dropzone'); if (ti >= 0 && !s.teams[ti].coach) E.setCoach(s, c.id); }
    t.save(userId, s);
    dbRun('UPDATE tycoon_cards SET owner_id=?, list_price=NULL WHERE id=?', [userId, c.id]);
    dbRun('INSERT INTO tycoon_transfers (card_id, from_id, to_id, price) VALUES (?,?,?,?)', [c.id, c.owner_id, userId, price]);
    notifySale(c, c.owner_id, userId, price);
    return team >= 0 ? { message: `${p.name} rejoint ${s.teams[team].name} !`, player: s.players.length - 1 } : { message: `${p.name} t'a rejoint : il attend dans ta réserve (pas de place libre).`, bench: true };
  }

  if (c.owner_id !== userId) fail('Ce joueur n\'est pas dans ton orga.');

  if (a.type === 'list') {
    const s = await open(userId, now), w = whereCard(s, c.id);
    if (a.price === null || a.price === undefined || a.price === '' || Number(a.price) === 0) {
      // Retiré de la vente : il reprend une place libre de son pays
      if (w.sale !== undefined) {
        const box = w.box, team = E.freeTeam(box, undefined, box.forSale[w.sale].game || 'dropzone');
        const p = box.forSale.splice(w.sale, 1)[0];
        if (team >= 0) { p.team = team; p.id = box.players.length; box.players.push(p); }
        else { if (!Array.isArray(box.bench)) box.bench = []; box.bench.push(p); }
        t.save(userId, s);
        dbRun('UPDATE tycoon_cards SET list_price=NULL WHERE id=?', [c.id]);
        return { message: team >= 0 ? `${c.name} n'est plus à vendre : il reprend sa place.` : `${c.name} n'est plus à vendre : il attend dans ta réserve.` };
      }
      dbRun('UPDATE tycoon_cards SET list_price=NULL WHERE id=?', [c.id]);
      return { message: `${c.name} n'est plus à vendre.` };
    }
    const price = Math.round(Number(a.price));
    if (!(price >= PRICE_MIN && price <= PRICE_MAX)) fail(`Prix entre ${E.usd(PRICE_MIN)} et ${E.usd(PRICE_MAX)}.`);
    // Mis en vente : il quitte sa place (la chaise se libère) et attend un acheteur
    if (w.idx >= 0) {
      if (w.box.players.length <= 1) fail(`${c.name} est ton dernier joueur : garde-le, ou achète d'abord un autre joueur.`);
      const p = E.removePlayer(w.box, w.idx);
      w.box.forSale = [...(w.box.forSale || []), p];
      t.save(userId, s);
    } else if (w.bench !== undefined) {
      const p = w.box.bench.splice(w.bench, 1)[0];
      w.box.forSale = [...(w.box.forSale || []), p];
      t.save(userId, s);
    }
    { const sold = (w.box.forSale || []).find(x => x.card === c.id); dbRun('UPDATE tycoon_cards SET list_price=?, game=COALESCE(?, game) WHERE id=?', [price, sold && sold.game || null, c.id]); }
    return { message: `${c.name} est en vente à ${E.usd(price)} : sa place est libre.` };
  }

  if (a.type === 'release') {
    const s = await open(userId, now);
    const w = whereCard(s, c.id), box = w.box;
    const back = Math.floor(valueIn(c, w, now) * RELEASE); // avant de le sortir : son PR compte
    takeOut(w);
    box.earnings = (box.earnings || 0) + back;
    t.save(userId, s);
    // Vente rapide : la carte disparaît (elle ne repart pas dans un mercato du jeu)
    dbRun('UPDATE tycoon_cards SET owner_id=NULL, list_price=NULL, active=0 WHERE id=?', [c.id]);
    dbRun('INSERT INTO tycoon_transfers (card_id, from_id, to_id, price) VALUES (?,?,NULL,?)', [c.id, userId, back]);
    return { message: `${c.name} : vente rapide, +${E.usd(back)}.` };
  }
  fail('Action inconnue.');
}

function notifySale(c, sellerId, buyerId, price) {
  try {
    const n = require('./notify');
    if (!n.ready()) return;
    const { EmbedBuilder } = require('discord.js');
    n.dmUser(sellerId, new EmbedBuilder().setColor(0x22c55e).setTitle(`💸 ${c.name} a été vendu`)
      .setDescription(`${nameOf(buyerId)} l'a acheté au mercato du K13 Tycoon : +${E.usd(Math.floor(price * (1 - TAX)))} d'earnings pour ton orga.`)
      .setURL(n.siteUrl() || null));
  } catch {}
}

// ── Admin ───────────────────────────────────────────────────────────────────────
function adminList() {
  seed();
  return dbAll("SELECT c.*, u.username, u.discord_username FROM tycoon_cards c LEFT JOIN users u ON u.id=c.owner_id WHERE c.club='K13' ORDER BY c.active DESC, c.ovr DESC").map(r => ({ ...parse(r), owner: r.owner_id ? (r.discord_username || r.username) : null, autoPrice: !(r.price > 0) }));
}
function adminSaveCard(input = {}) {
  seed();
  const name = String(input.name || '').replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16);
  if (name.length < 2) fail('Pseudo : 2 à 16 caractères.');
  const stats = Object.fromEntries(E.CARD_STATS.map(([k]) => [k, Math.max(1, Math.min(99, Math.round(Number(input.stats?.[k]) || 50)))]));
  const ovr = Math.max(40, Math.min(99, Math.round(Number(input.ovr) || Object.values(stats).reduce((x, y) => x + y, 0) / E.CARD_STATS.length)));
  const price = Number(input.price) > 0 ? Math.round(Number(input.price)) : null;
  const club = String(input.club || '').trim().slice(0, 12);
  const active = input.active === false ? 0 : 1;
  if (input.id) {
    const old = card(input.id);
    if (!old) fail('Carte introuvable.');
    dbRun('UPDATE tycoon_cards SET name=?, club=?, ovr=?, stats=?, price=?, active=? WHERE id=?', [name, club, ovr, JSON.stringify(stats), price, active, old.id]);
    return card(old.id);
  }
  const r = dbRun('INSERT INTO tycoon_cards (name, club, ovr, stats, price, active) VALUES (?,?,?,?,?,?)', [name, club, ovr, JSON.stringify(stats), price, active]);
  return card(r.lastInsertRowid || dbGet('SELECT MAX(id) AS id FROM tycoon_cards').id);
}
// Retirer une carte : elle sort du mercato ; si un membre l'a, le joueur reste dans son orga mais redevient un joueur normal
async function adminRemoveCard(id) {
  const c = card(id);
  if (!c) fail('Carte introuvable.');
  if (c.owner_id) {
    const t = T(), s = t.load(c.owner_id, Date.now());
    for (const p of E.allPlayers(s)) if (p.card === c.id) delete p.card;
    // Joueur qui était en vente : il revient dans son équipe
    for (const box of [s, ...Object.values(s.lands || {})]) {
      const k = (box.forSale || []).findIndex(p => p.card === c.id);
      if (k >= 0) { const [p] = box.forSale.splice(k, 1); delete p.card; const tm = E.freeTeam(box, undefined, p.game || 'dropzone'); if (tm >= 0) { p.team = tm; p.id = box.players.length; box.players.push(p); } else { if (!Array.isArray(box.bench)) box.bench = []; box.bench.push(p); } }
    }
    t.save(c.owner_id, s);
  }
  dbRun('DELETE FROM tycoon_cards WHERE id=?', [c.id]);
  return { ok: true };
}

// ── Admin : vrais joueurs (pays, rôle, note, actif). Une modif touche tous les exemplaires de ce joueur. ──
function adminPros(q = {}) {
  seed();
  const where = [], args = [];
  if (q.game) { where.push('game=?'); args.push(String(q.game)); }
  if (q.nat) { where.push('nat=?'); args.push(String(q.nat)); }
  if (q.q) { where.push('lower(name) LIKE ?'); args.push(`%${String(q.q).toLowerCase().slice(0, 30)}%`); }
  if (q.edited) where.push('edited=1');
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = dbGet(`SELECT COUNT(*) AS n FROM tycoon_pros ${w}`, args).n, page = Math.max(0, Number(q.page) || 0), per = 50;
  const rows = dbAll(`SELECT p.*, (SELECT COUNT(*) FROM tycoon_cards c WHERE c.pro_id=p.id) AS copies FROM tycoon_pros p ${w} ORDER BY game, ovr DESC, rank, name LIMIT ? OFFSET ?`, [...args, per, page * per]);
  const games = Object.fromEntries(dbAll('SELECT game, COUNT(*) AS n FROM tycoon_pros GROUP BY game').map(r => [r.game, r.n]));
  return { total, page, per, games, rows: rows.map(r => ({ id: r.id, name: r.name, game: r.game, nat: r.nat, role: r.role, ovr: r.ovr, rank: r.rank, region: r.region, active: !!r.active, edited: !!r.edited, copies: r.copies })) };
}
function adminSavePro(input = {}) {
  seed();
  const name = String(input.name || '').replace(/[^\p{L}\p{N} _.!\-]/gu, '').trim().slice(0, 16);
  if (name.length < 2) fail('Pseudo : 2 à 16 caractères.');
  const game = E.GAMES.some(g => g.id === input.game) ? input.game : fail('Jeu inconnu.');
  const nat = E.NATIONS.some(n => n.id === input.nat) ? input.nat : fail('Pays inconnu.');
  const role = E.ROLES.some(r => r.id === input.role) ? input.role : fail('Rôle inconnu.');
  const ovr = Math.max(40, Math.min(98, Math.round(Number(input.ovr) || 0)));
  const active = input.active === false ? 0 : 1, stats = JSON.stringify(proStats(name, role, ovr));
  if (!input.id) {
    const r = dbRun('INSERT INTO tycoon_pros (name, game, nat, role, ovr, stats, active, edited) VALUES (?,?,?,?,?,?,?,1)', [name, game, nat, role, ovr, stats, active]);
    return { id: Number(r.lastInsertRowid) || dbGet('SELECT MAX(id) AS id FROM tycoon_pros').id, name };
  }
  const old = dbGet('SELECT * FROM tycoon_pros WHERE id=?', [Number(input.id)]);
  if (!old) fail('Joueur introuvable.');
  dbRun('UPDATE tycoon_pros SET name=?, game=?, nat=?, role=?, ovr=?, stats=?, active=?, edited=1 WHERE id=?', [name, game, nat, role, ovr, stats, active, old.id]);
  // Tous les exemplaires suivent : pseudo, pays, rôle, jeu ; la note seulement pour ceux qui n'ont pas évolué
  dbRun('UPDATE tycoon_cards SET name=?, nat=?, role=?, game=? WHERE pro_id=?', [name, nat, role, game, old.id]);
  if (ovr !== old.ovr) dbRun('UPDATE tycoon_cards SET ovr=?, stats=? WHERE pro_id=? AND ovr=?', [ovr, stats, old.id, old.ovr]);
  setTimeout(() => { try { fixTalents(); } catch (e) { console.warn('[Tycoon] admin pro :', e.message); } }, 10);
  return { id: old.id, name, copies: dbGet('SELECT COUNT(*) AS n FROM tycoon_cards WHERE pro_id=?', [old.id]).n };
}
function adminGenerate(n, opts = {}) {
  seed();
  const k = Math.max(1, Math.min(500, Math.round(Number(n) || 0)));
  return { generated: generate(k, { min: Number(opts.min) || undefined, max: Math.min(94, Number(opts.max) || 94) }) };
}

// Pack offert (série journalière…) : tiré et rangé dans la réserve ; réserve pleine = gemmes à la place
function grantPack(userId, s, packId, now) {
  const pk = E.packOf(packId);
  if ((s.bench || []).length + pk.n > E.BENCH_MAX) { const g = Math.round(pk.price.gems / 2); s.gems += g; return { full: true, gems: g, pack: pk.id, cards: [] }; }
  const got = draw(userId, s, E.rollPack(pk), now);
  s.packsOpened = (s.packsOpened || 0) + 1;
  return { pack: pk.id, cards: got };
}
module.exports = { grantPack, draw, needGames, _rollGame: rollGame, _pickPro: pickPro, list, pros, act, generate, adminPros, adminSavePro, adminList, adminSaveCard, adminRemoveCard, adminGenerate, TAX, RELEASE, LIST_MIN, LIST_MAX, _seed: () => { seeded = false; prosSeeded = false; seed(); } };
