'use strict';
/**
 * Mercato du K13 Tycoon : des cartes de joueurs façon FIFA (note /99, 5 stats), chacune en UN seul exemplaire.
 *  - Libre : n'importe qui l'achète au jeu, au prix de la carte.
 *  - Possédée : le joueur est dans l'orga du membre (il garde ses cups, son PR, son entraînement).
 *    Le membre peut la mettre en vente à son prix ; un autre membre l'achète, le vendeur touche le prix moins 5 %.
 *  - Libérer : le joueur repart au mercato du jeu, le membre récupère 50 % du prix de la carte.
 * Tout se paie en earnings ($) du jeu : aucune gemme ni argent réel ne passe d'un membre à l'autre.
 * Le mercato ne se vide jamais : s'il reste moins de FREE_MIN joueurs libres, de nouveaux joueurs inventés arrivent
 * (surtout bronze / argent, quelques or, de rares légendes ; les 95+ restent réservés aux vrais joueurs K13).
 */
const E = require('../../frontend/public/js/tycoon-engine');
const { dbGet, dbAll, dbRun } = require('../models/db');

// Mise en vente : prix libre entre $1 et $100 000 000 (c'est le marché qui décide)
const TAX = 0.05, RELEASE = 0.5, LIST_MIN = 0.5, LIST_MAX = 50, PRICE_MIN = 1, PRICE_MAX = 1e8;
const START = 150, FREE_MIN = 25, REFILL = 20;
const T = () => require('./tycoon');

// Joueurs de départ (l'admin les modifie, en ajoute ou en retire dans l'onglet Tycoon)
const SEED = [
  ['Pruzen', 'K13', 97, [98, 96, 97, 95, 99]], ['Firen', 'K13', 96, [95, 97, 96, 96, 95]],
  ['Zuki', 'K13', 95, [97, 94, 95, 93, 96]], ['Freqs', 'K13', 95, [94, 96, 97, 94, 93]],
  ['Vexa', '', 89, [91, 88, 90, 86, 88]], ['Kalyo', '', 87, [85, 90, 88, 86, 84]], ['Snipz', '', 85, [92, 80, 82, 84, 86]],
  ['Ryzon', '', 84, [83, 86, 85, 82, 83]], ['Mélo', '', 82, [80, 84, 83, 82, 80]], ['Tokaz', '', 81, [84, 78, 80, 81, 82]],
  ['Nova', '', 78, [79, 77, 78, 76, 80]], ['Jinx', '', 76, [74, 78, 77, 75, 76]], ['Orka', '', 75, [77, 73, 74, 76, 74]],
  ['Lumen', '', 73, [72, 75, 73, 71, 74]], ['Zeffo', '', 72, [74, 70, 71, 72, 73]], ['Pixl', '', 70, [69, 72, 70, 70, 69]],
  ['Brizz', '', 68, [70, 66, 67, 68, 69]], ['Kayou', '', 66, [65, 68, 66, 65, 66]], ['Tilou', '', 64, [66, 62, 63, 64, 65]], ['Mixo', '', 62, [60, 64, 62, 61, 63]],
];
// Joueurs inventés : pseudo façon Fortnite, note tirée (beaucoup de bronze / argent, peu d'or, rares légendes)
const SYL = ['ka', 'ry', 'zo', 'mi', 'lu', 'xe', 'no', 'va', 'ti', 'ro', 'ky', 'za', 'fe', 'do', 'ra', 'si', 'ny', 'pa', 'qu', 've', 'jo', 'ze', 'ma', 'li'];
const END = ['', '', 'x', 'z', 'n', 'o', 'ii', 'k', 'y', 'rr', 's', 'h'];
const TAGS = ['', '', '', '', 'FN', 'TTV', 'YT', '!', '.', 'z'];
function inventName(used) {
  for (let k = 0; k < 200; k++) {
    const r = n => Math.floor(Math.random() * n);
    let n = SYL[r(SYL.length)] + SYL[r(SYL.length)] + (r(3) ? '' : SYL[r(SYL.length)]) + END[r(END.length)];
    n = n[0].toUpperCase() + n.slice(1);
    const tag = TAGS[r(TAGS.length)];
    if (tag) n = tag.length <= 1 ? n + tag : (r(2) ? `${tag} ${n}` : `${n} ${tag}`);
    n = n.slice(0, 16);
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
// ovrs : notes imposées (packs) ; owner : carte créée directement chez ce membre. Renvoie les ids créés.
// Jeux tirés à parts égales (packs, mercato, récompenses)
const GAME_W = [['dropzone', 100 / 6], ['nitro', 100 / 6], ['board', 100 / 6], ['clutch', 100 / 6], ['lanes', 100 / 6], ['frontline', 100 / 6]];
const COACH_RATE = 0.1, PRO_MIN = 80;
const PROS = require('./tycoon-pros');
function rollGame() { let x = Math.random() * 100; for (const [g, w] of GAME_W) { if (x < w) return g; x -= w; } return 'dropzone'; }
// Carte d'un vrai joueur pro encore libre, proche de la note tirée (packs Or et mieux) : il quitte le mercato
// et va chez le membre. Le jeu est tiré à parts égales ; à défaut, un pro libre d'un autre jeu.
function takePro(ovr, owner, game) {
  if (!owner || ovr < PRO_MIN) return null;
  // Même rareté que la carte tirée (un pack Or ne donne jamais une légende)
  const g = game || rollGame(), rar = E.cardRarity(ovr), q = 'SELECT id, ovr, game FROM tycoon_cards WHERE pro=1 AND active=1 AND owner_id IS NULL AND list_price IS NULL AND ovr BETWEEN ? AND ?';
  const ok = dbAll(q, [ovr - 2, ovr + 2]).filter(c => E.cardRarity(c.ovr) === rar);
  const pick = l => (l.length ? l[Math.floor(Math.random() * l.length)] : null);
  const r = pick(ok.filter(c => c.game === g)) || (game ? null : pick(ok));
  if (!r) return null;
  dbRun('UPDATE tycoon_cards SET owner_id=? WHERE id=?', [owner, r.id]);
  return r.id;
}
function generate(n, { min, max, ovrs, owner, game } = {}) {
  const used = new Set(dbAll('SELECT name FROM tycoon_cards').map(r => r.name.toLowerCase())), ids = [];
  for (let k = 0; k < n; k++) {
    let ovr = ovrs ? ovrs[k] : rollOvr();
    if (ovrs && owner) { const pid = takePro(ovr, owner, typeof game === 'function' ? game() : game); if (pid) { ids.push(pid); continue; } }
    if (!ovrs && (min || max)) { const lo = Math.max(40, min || 58), hi = Math.max(lo, Math.min(94, max || 94)); ovr = lo + Math.floor(Math.random() * (hi - lo + 1)); }
    // Profils : sniper, builder, editeur, cerveau, clutch… une stat forte, une faible
    const strong = Math.floor(Math.random() * 5), weak = (strong + 1 + Math.floor(Math.random() * 4)) % 5;
    const st = Object.fromEntries(E.CARD_STATS.map(([key], i) => [key, Math.max(30, Math.min(99, ovr + (i === strong ? 6 : i === weak ? -7 : Math.round(Math.random() * 6 - 3))))]));
    const r = dbRun('INSERT INTO tycoon_cards (name, club, ovr, stats, owner_id, game, coach) VALUES (?,?,?,?,?,?,?)', [inventName(used), '', ovr, JSON.stringify(st), owner || null, (typeof game === 'function' ? game() : game) || rollGame(), Math.random() < COACH_RATE ? 1 : 0]);
    ids.push(r && r.lastInsertRowid !== undefined ? Number(r.lastInsertRowid) : dbGet('SELECT MAX(id) AS id FROM tycoon_cards').id);
  }
  return ovrs || owner ? ids : n;
}
let seeded = false;
function seed() {
  if (seeded) return; seeded = true;
  if (!dbGet('SELECT COUNT(*) AS n FROM tycoon_cards').n) {
    for (const [name, club, ovr, st] of SEED) dbRun('INSERT INTO tycoon_cards (name, club, ovr, stats) VALUES (?,?,?,?)', [name, club, ovr, JSON.stringify(Object.fromEntries(E.CARD_STATS.map(([k], i) => [k, st[i]])))]);
  }
  // Joueurs K13 ajoutés après coup : créés s'ils n'existent pas encore (une carte générée au même pseudo est renommée)
  for (const [name, club, ovr, st] of SEED.filter(x => x[1] === 'K13')) {
    const same = dbGet('SELECT id, club FROM tycoon_cards WHERE lower(name)=lower(?)', [name]);
    if (same && same.club === 'K13') continue;
    if (same) dbRun('UPDATE tycoon_cards SET name=? WHERE id=?', [inventName(new Set(dbAll('SELECT name FROM tycoon_cards').map(r => r.name.toLowerCase()))), same.id]);
    dbRun('INSERT INTO tycoon_cards (name, club, ovr, stats) VALUES (?,?,?,?)', [name, club, ovr, JSON.stringify(Object.fromEntries(E.CARD_STATS.map(([k], i) => [k, st[i]])))]);
  }
  seedPros();
  const total = dbGet('SELECT COUNT(*) AS n FROM tycoon_cards WHERE active=1').n;
  if (total < START) generate(START - total);
  fixTalents();
}
// Vrais joueurs pros : une carte chacun (pseudo + jeu), créée si elle manque ; une carte inventée au même pseudo
// dans le même jeu est renommée. Les notes / nationalités / rôles suivent la liste (sans toucher au propriétaire).
function seedPros() {
  let used = null;
  for (const p of PROS.LIST) {
    const st = JSON.stringify(Object.fromEntries(E.CARD_STATS.map(([k], i) => [k, p.stats[i]])));
    const mine = dbGet('SELECT id, ovr, nat, role FROM tycoon_cards WHERE pro=1 AND game=? AND lower(name)=lower(?)', [p.game, p.name]);
    if (mine) { if (mine.ovr !== p.ovr || mine.nat !== p.nat || mine.role !== p.role) dbRun('UPDATE tycoon_cards SET ovr=?, nat=?, role=?, stats=? WHERE id=?', [p.ovr, p.nat, p.role, st, mine.id]); continue; }
    const same = dbGet("SELECT id FROM tycoon_cards WHERE pro=0 AND COALESCE(club,'')<>'K13' AND lower(name)=lower(?)", [p.name]);
    if (same) { used = used || new Set(dbAll('SELECT name FROM tycoon_cards').map(r => r.name.toLowerCase())); dbRun('UPDATE tycoon_cards SET name=? WHERE id=?', [inventName(used), same.id]); }
    dbRun('INSERT INTO tycoon_cards (name, club, ovr, stats, game, coach, nat, role, pro) VALUES (?,?,?,?,?,0,?,?,1)', [p.name, '', p.ovr, st, p.game, p.nat, p.role]);
  }
}
// Les joueurs du mercato déjà achetés prennent le talent de leur carte selon la règle actuelle
function fixTalents() {
  const t = T();
  for (const r of dbAll('SELECT id, ovr, owner_id FROM tycoon_cards WHERE owner_id IS NOT NULL')) {
    try {
      const s = t.load(r.owner_id, Date.now());
      let changed = false;
      for (const p of E.allPlayers(s)) if (p.card === r.id && (p.talent !== E.cardTalent(r.ovr) || p.ovr !== r.ovr)) { p.talent = E.cardTalent(r.ovr); p.ovr = r.ovr; changed = true; }
      if (changed) t.save(r.owner_id, s);
    } catch (e) { console.warn('[Tycoon] Mercato, talent :', e.message); }
  }
}
// Après chaque achat : s'il reste peu de joueurs libres, une nouvelle vague arrive
function refill() {
  const free = dbGet('SELECT COUNT(*) AS n FROM tycoon_cards WHERE active=1 AND owner_id IS NULL').n;
  if (free < FREE_MIN) { generate(REFILL); console.log(`[Tycoon] Mercato : ${REFILL} nouveaux joueurs (il en restait ${free} libres)`); }
}

function parse(row) {
  if (!row) return null;
  let stats = {}; try { stats = JSON.parse(row.stats || '{}'); } catch {}
  return { id: row.id, name: row.name, club: row.club || '', ovr: row.ovr, stats, rarity: row.rarity || E.cardRarity(row.ovr), price: row.price > 0 ? row.price : E.cardPrice(row.ovr), owner_id: row.owner_id || null, list_price: row.list_price || null, active: !!row.active, game: row.game || 'dropzone', coach: row.coach ? 1 : 0, ...(row.nat ? { nat: row.nat } : {}), ...(row.role ? { role: row.role } : {}), pro: row.pro ? 1 : 0 };
}
const card = id => parse(dbGet('SELECT * FROM tycoon_cards WHERE id=?', [Number(id)]));
const nameOf = id => { const u = dbGet('SELECT username, discord_username FROM users WHERE id=?', [id]); return u ? u.discord_username || u.username : '?'; };

function list(userId) {
  seed();
  const rows = dbAll('SELECT c.*, u.username, u.discord_username FROM tycoon_cards c LEFT JOIN users u ON u.id=c.owner_id WHERE c.active=1 ORDER BY c.ovr DESC, c.id');
  return rows.map(r => ({ ...parse(r), ...E.cardTraits(r), owner: r.owner_id ? (r.discord_username || r.username) : null, mine: r.owner_id === userId }));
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
    // Cartes sacrifiées : elles quittent l'orga et repartent au mercato
    for (const id of e.used || []) {
      dbRun('UPDATE tycoon_cards SET owner_id=NULL, list_price=NULL WHERE id=? AND owner_id=?', [id, userId]);
      dbRun('INSERT INTO tycoon_transfers (card_id, from_id, to_id, price) VALUES (?,?,NULL,?)', [id, userId, 0]);
    }
    if (c) {
      const st = Object.fromEntries(Object.entries(c.stats || {}).map(([key, v]) => [key, Math.min(99, v + E.EVO_STEP)]));
      dbRun('UPDATE tycoon_cards SET ovr=?, stats=? WHERE id=?', [e.to, JSON.stringify(st), c.id]);
    }
    t.save(userId, s);
    return { message: e.rTo !== e.rFrom ? `🎉 ${p.name} passe ${({ argent: 'Argent', or: 'Or', legende: 'Légende', icone: 'Icône' })[e.rTo] || e.rTo} : ${e.to} !` : `⬆️ ${p.name} évolue : ${e.from} → ${e.to}`, evolved: e };
  }
  if (a.type === 'pack') {
    const s = await open(userId, now);
    const { pack, price, cur } = E.payPack(s, String(a.pack || ''), a.cur === 'gems' ? 'gems' : a.cur === 'earn' ? 'earn' : undefined);
    const ovrs = E.rollPack(pack);
    const ids = generate(ovrs.length, { ovrs, owner: userId });
    const got = ids.map(id => card(id));
    for (const c2 of got) E.benchCard(s, c2, now);
    t.save(userId, s);
    for (const c2 of got) dbRun('INSERT INTO tycoon_transfers (card_id, from_id, to_id, price) VALUES (?,?,?,?)', [c2.id, null, userId, 0]);
    try { dbRun('INSERT INTO tycoon_events (user_id, name, data, session, at) VALUES (?,?,?,?,?)', [userId, 'pack_open', JSON.stringify({ pack: pack.id, cur, price, ovrs }), '', now]); } catch (e) { console.warn('[Tycoon] pack_open :', e.message); }
    const best = got.reduce((a2, b2) => (b2.ovr > a2.ovr ? b2 : a2));
    return { message: `${pack.name} : ${got.length} joueurs dans ta réserve (meilleur : ${best.name}, ${best.ovr})`, pack: { id: pack.id, cards: got } };
  }
  const c = card(a.card);
  if (!c || !c.active) fail('Joueur introuvable au mercato.');

  if (a.type === 'buy') {
    if (c.owner_id === userId) fail('Ce joueur est déjà dans ton orga.');
    const price = c.owner_id ? c.list_price : c.price;
    if (c.owner_id && !price) fail(`${c.name} n'est pas à vendre.`);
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
    if (c.owner_id) notifySale(c, c.owner_id, userId, price);
    refill();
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
    takeOut(w);
    const back = Math.floor(c.price * RELEASE);
    box.earnings = (box.earnings || 0) + back;
    t.save(userId, s);
    dbRun('UPDATE tycoon_cards SET owner_id=NULL, list_price=NULL WHERE id=?', [c.id]);
    dbRun('INSERT INTO tycoon_transfers (card_id, from_id, to_id, price) VALUES (?,?,NULL,?)', [c.id, userId, back]);
    return { message: `${c.name} repart au mercato : +${E.usd(back)}.` };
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
  return dbAll('SELECT c.*, u.username, u.discord_username FROM tycoon_cards c LEFT JOIN users u ON u.id=c.owner_id ORDER BY c.active DESC, c.ovr DESC').map(r => ({ ...parse(r), owner: r.owner_id ? (r.discord_username || r.username) : null, autoPrice: !(r.price > 0) }));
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

function adminGenerate(n, opts = {}) {
  seed();
  const k = Math.max(1, Math.min(500, Math.round(Number(n) || 0)));
  return { generated: generate(k, { min: Number(opts.min) || undefined, max: Math.min(94, Number(opts.max) || 94) }) };
}

module.exports = { _rollGame: rollGame, list, act, generate, adminList, adminSaveCard, adminRemoveCard, adminGenerate, START, FREE_MIN, TAX, RELEASE, LIST_MIN, LIST_MAX, _seed: () => { seeded = false; seed(); } };
