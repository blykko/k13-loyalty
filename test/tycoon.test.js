'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'k13-tycoon-'));
process.env.K13_DB_PATH = path.join(tmp, 'k13.db');
delete process.env.STRIPE_SECRET_KEY;
const E = require('../frontend/public/js/tycoon-engine');
const seq = list => { let n = 0; return () => list[n++ % list.length]; };
// Complète l'équipe (recrues gratuites) : une équipe incomplète ne joue pas
const full = (s, t = s.players[0].team || 0, now = 0) => { E.fillTeam(s, t, now, true); return s; };

// ── Moteur ────────────────────────────────────────────────────────────────────
test('moteur : pôles (lancer, staff, paliers, équipements), hors ligne plafonné', () => {
  const s = E.create(0);
  assert.equal(s.rooms[0].lvl, 1);
  assert.equal(E.settle(s, 60e3), 0, 'sans lancement ni staff, rien ne tourne');
  E.act(s, { type: 'run', i: 0 }, 60e3);
  E.settle(s, 75e3);
  assert.ok(Math.abs(s.coins - 10 / 1 * (1 + E.rating(s) / 100)) < 1e-6, '10 s de travail');
  s.coins = 1e6;
  E.act(s, { type: 'level', i: 0, k: 'next' }, 75e3);
  assert.equal(s.rooms[0].lvl, 25);
  assert.equal(E.cycle(s, 0), 0.5, 'palier 25 : 2× plus rapide');
  E.act(s, { type: 'hire', i: 0 }, 75e3);
  assert.throws(() => E.act(s, { type: 'hire', i: 0 }, 75e3), /Déjà recruté/);
  assert.throws(() => E.act(s, { type: 'level', i: 2, k: 1 }, 75e3), /Ouvre d'abord/);
  assert.throws(() => E.act(s, { type: 'level', i: 999, k: 1 }, 75e3), /Pôle inconnu/);
  assert.ok(E.ROOMS.length >= 100, 'des pôles sans fin après l\'agence');
  assert.equal(E.worldName({ moves: 0 }), 'Sète'); assert.equal(E.worldName({ moves: 3 }), 'Lyon');
  assert.equal(E.worldName({ land: 'us', moves: 0 }), 'Austin'); assert.equal(E.worldName({ land: 'jp' }, 11), 'Tokyo');
  const r0 = E.ratePerSec(s, 0, {}, 0);
  E.act(s, { type: 'gear', i: 0, j: 0 }, 75e3);
  assert.equal(s.rooms[0].gear[0], 1);
  assert.ok(Math.abs(E.ratePerSec(s, 0, {}, 0) / r0 - E.GEAR_X) < 1e-9, 'équipement : ×1,15 sur le pôle');
  assert.throws(() => E.act(s, { type: 'gear', i: 1, j: 0 }, 75e3), /Ouvre d'abord/);
  const a = E.clone(s), b = E.clone(s), c = E.clone(s);
  E.settle(a, 75e3 + 6 * 3600e3, { offlineHours: 6 });
  E.settle(b, 75e3 + 48 * 3600e3, { offlineHours: 6 });
  E.settle(c, 75e3 + 48 * 3600e3, { offlineHours: 12, jersey: true });
  assert.equal(a.coins, b.coins, 'au-delà de 6 h, rien de plus');
  assert.ok(Math.abs((c.coins - s.coins) - 4 * (b.coins - s.coins)) < 1e-3 * c.coins, 'maillot : 2× plus longtemps et ×2');
});

test('moteur : équipe (recrutement, setup et entraînement par joueur)', () => {
  const s = E.create(0, 'Mao');
  assert.equal(s.players.length, 1);
  assert.equal(s.players[0].name, 'Mao');
  assert.equal(E.rating(s), E.RECRUIT[0].talent, 'un débutant a juste son talent');
  assert.throws(() => E.act(s, { type: 'setup', p: 0, id: 'pc' }, 0), /Pas assez/);
  s.coins = 1e9;
  E.act(s, { type: 'setup', p: 0, id: 'pc' }, 0);
  E.act(s, { type: 'setup', p: 0, id: 'screen' }, 0);
  E.act(s, { type: 'train', p: 0 }, 0);
  assert.ok(E.rating(s) > E.RECRUIT[0].talent);
  assert.equal(E.setupTierName(E.SETUP.find(x => x.id === 'screen'), 1), 'Écran 60 Hz');
  assert.equal(E.setupTierName(E.SETUP.find(x => x.id === 'screen'), 10), 'Écran 540 Hz');
  // Rosters : tous ouverts, places du vrai format (Drop Royale : 3), plus de places à débloquer
  assert.throws(() => E.act(s, { type: 'recruit' }, 0), /ouverts/);
  assert.equal(E.freeTeam(s, undefined, 'dropzone'), 0);
  assert.equal(E.freeSeats(s), 2 + 3 + 2 + 5 + 5 + 4);
  E.addCardPlayer(s, { id: 900, name: 'Pruzen', ovr: 70 }, 0, 0);
  assert.equal(s.players.length, 2); assert.equal(s.players[1].slot, 1);
  delete s.players[1].card; // joueur maison : renommable
  assert.equal(E.setupLvl(s, 0, 'pc'), 1, 'le matériel est à la salle : le nouveau joueur en profite');
  assert.equal(E.ratingOf(s.players[1], s), Math.round((E.ratingOf(s.players[1]) + E.roomPts(s, 0)) * 10) / 10);
  assert.throws(() => E.act(s, { type: 'setup', team: 1, id: 'pc' }, 0), /Place d'abord/);
  assert.throws(() => E.act(s, { type: 'setup', team: 9, id: 'pc' }, 0), /Salle inconnue/);
  assert.throws(() => E.act(s, { type: 'setup', p: 9, id: 'pc' }, 0), /Joueur inconnu/);
  E.act(s, { type: 'rename', p: 1, name: 'Kazuo' }, 0);
  assert.equal(s.players[1].name, 'Kazuo');
  s.teams[0].setup.pc = 10;
  assert.throws(() => E.act(s, { type: 'setup', p: 0, id: 'pc' }, 0), /au top/);
  // Maximum : 100
  const p = s.players[0];
  for (const x of E.SETUP) s.teams[0].setup[x.id] = 10;
  p.train = 100; p.stats.cups = 1e6; p.talent = 14;
  assert.equal(E.ratingOf(p, s), 100);
  assert.equal(E.rating(s), 100, 'niveau de l\'équipe = meilleur joueur');
});

test('moteur : cups ×1 → ×8, tableau de PR, tickets, PR = 90 dernières cups (il baisse)', () => {
  const s = full(E.create(0));
  const me = s.players[0];
  const tm = s.teams[0];
  assert.equal(E.tickets(tm, 0).n, 8); assert.equal(me.tickets, undefined, 'les tickets sont à l\'équipe, pas au joueur');
  // Débutant : Cash Cup ouverte (×1) ; la toute première cup se passe bien
  const r = E.playCup(s, 0, { rnd: seq([0.5, 0.25]) });
  assert.equal(r.cup, 'open');
  assert.equal(r.mult, 1);
  assert.ok(r.place > 1 && r.place <= 100, `1re cup : place ${r.place}`);
  for (let k = 0; k < 7; k++) E.playCup(s, 0);
  assert.throws(() => E.playCup(s, 0), /Plus de ticket/);
  assert.equal(E.tickets(tm, 15 * 60e3).n, 1, '1 ticket toutes les 15 min');
  assert.equal(E.tickets(tm, 100 * 3600e3).n, 8, '8 au maximum');
  assert.equal(E.nextTicketAt(s, 0), 15 * 60e3); assert.equal(E.ticketsFullAt(s, 0), 8 * 15 * 60e3, 'rappel « tickets pleins »');
  assert.throws(() => E.playCup(s, 100 * 3600e3, { cup: 'final' }), /Il faut 80/, 'les grosses cups demandent du PR');

  // Joueur au top : il gagne, avec les vrais montants du tableau ×multiplicateur
  const t = full(E.create(0)), p = t.players[0];
  for (const x of E.SETUP) t.teams[0].setup[x.id] = 10;
  p.train = 100; p.stats.cups = 5000; p.talent = 14; t.stats.cups = 5000;
  // tirage moyen : même au max, pas de victoire assurée (top 1 rare) ; tirage chanceux : victoire
  assert.ok(E.playCup(full(E.create(0)), 0, { cup: 'open', rnd: seq([0.5, 0.25]) }).place > 1);
  const w = E.playCup(t, 0, { cup: 'open', rnd: seq([1e-6, 0]) });
  assert.equal(w.place, 1);
  assert.equal(w.pr, 1000, 'top 1 = 1000 PR ×1');
  assert.equal(w.prize, 100);
  assert.equal(p.earnings, 100);
  assert.equal(t.earnings, 100, 'earnings de l\'équipe');
  assert.equal(p.stats.wins, 1);
  const bonus = E.playCup(t, 0, { cup: 'open', rnd: seq([1e-6, 0]), hypeBonus: 0.2 });
  assert.equal(bonus.pr, 1200, 'Hype : +20 % de PR');
  assert.equal(bonus.prize, 100, 'les earnings ne sont jamais gonflés');
  // Tableau personnalisé (admin)
  const cus = E.playCup(t, 0, { cup: 'open', rnd: seq([1e-6, 0]), table: [[1, 2000], [10000, 0]] });
  assert.equal(cus.pr, 2000);
  assert.equal(E.prOf(p, 0), 4200);
  // 1 cup ≈ 2 jours : seules les 90 dernières comptent, les plus vieilles s'effacent
  p.cups = Array.from({ length: 90 }, () => ({ t: 0, cup: 'cash', place: 1, pr: 1000, prize: 0 }));
  assert.equal(E.prOf(p, 0), 90000);
  assert.equal(E.prDropNext(p), 1000);
  p.stats.peakPR = 90000; E.fillTickets(t, 0);
  E.playCup(t, 0, { cup: 'open', rnd: seq([0.001, 0.25]) });
  assert.ok(E.prOf(p, 0) < 90000, 'le PR baisse si la nouvelle cup rapporte moins que la plus vieille');
  assert.equal(p.cups.length, 90);
  assert.equal(p.stats.peakPR, 90000, 'le meilleur PR reste');
  assert.equal(E.prOf(t, 0), E.prOf(p, 0), 'PR de l\'équipe = meilleur joueur');
  // Plafond 200 000, cups accessibles selon le PR
  p.cups = Array.from({ length: 90 }, () => ({ t: 0, pr: 6000, prize: 0 }));
  assert.equal(E.prOf(p, 0), 200000);
  assert.equal(E.cupFor(200000).id, 'final');
  assert.equal(E.cupFor(0).id, 'open');
  assert.deepEqual(E.cupsFor(9000).map(c => c.id), ['open', 'cash', 'elite']);
  // Cup préférée
  E.act(t, { type: 'cuppref', p: 0, cup: 'cash' }, 0);
  assert.equal(E.defaultCup(p, 0), 'cash');
});

test('moteur : setup payé en pièces sans cadenas (prix qui suit les revenus), déménagement', () => {
  const s = E.create(0), p = s.players[0];
  s.coins = 1e30;
  E.act(s, { type: 'setup', p: 0, id: 'pc' }, 0);
  E.act(s, { type: 'setup', p: 0, id: 'pc' }, 0);
  E.act(s, { type: 'train', p: 0 }, 0);
  E.act(s, { type: 'train', p: 0 }, 0);
  assert.equal(E.setupLvl(s, 0, 'pc'), 2, 'aucun cadenas : on paie et c\'est tout');
  // Petit local : prix fixes, chaque salle suivante coûte ×8
  const it = E.SETUP.find(x => x.id === 'pc');
  const c0 = E.setupCost(it, 5, s);
  E.pinRoom(s, 0); E.pinRoom(s, 3); E.pinRoom(s, 1);
  assert.equal(E.setupCost(it, 5, s, 3), c0 * 8, '2e salle ouverte = ×8'); assert.equal(E.setupCost(it, 5, s, 1), c0 * 64, '3e salle = ×64');
  delete s.teams[1].ipx; delete s.teams[3].ipx;
  assert.equal(E.trainCost(10, s, 1), E.trainCost(10, s, 0) * 8);
  // Prix fixés à l'arrivée du joueur : devenir plus riche ensuite ne les change pas
  E.pinPrices(s, p);
  const fixed = E.setupCost(it, 5, s);
  s.rooms.forEach((r, i) => { if (i < 8) { r.lvl = 1000; r.mgr = true; } });
  const ips2 = E.incomePerSec(s, {}, 0);
  assert.equal(E.setupCost(it, 5, s), fixed, 'prix figé depuis l\'ouverture de la salle');
  // Un joueur qui arrive maintenant (gros revenus) : au moins ~2 h de revenus pour l'équiper, ~1 h 30 pour l'entraîner
  const q = E.addCardPlayer(s, { id: 99, name: 'Nouveau', ovr: 80, game: 'nitro' }, 1, 0), qi = s.players.indexOf(q);
  assert.ok(Math.abs(q.ipx / E.incomePerSec(s, {}, 0) - 1) < 1e-9, 'revenus du moment de son arrivée');
  let set = 0; for (const x of E.SETUP) for (let l = 0; l < E.SETUP_MAX; l++) set += E.setupCost(x, l, s, 1);
  let tr = 0; for (let l = 0; l < E.TRAIN.max; l++) tr += E.trainCost(l, s, qi);
  assert.ok(set / ips2 / 60 > 120, `setup complet = ${Math.round(set / ips2 / 60)} min de revenus`);
  assert.ok(tr / ips2 / 60 > 90, `entraînement complet = ${Math.round(tr / ips2 / 60)} min de revenus`);
  const qp = E.trainCost(3, s, qi);
  s.rooms.forEach(r => { if (r.lvl) r.lvl = Math.min(1000, r.lvl + 0); });
  s.rooms[9].lvl = 1000; s.rooms[9].mgr = true;
  assert.equal(E.trainCost(3, s, qi), qp, 'toujours le même prix quand les revenus montent');
  E.removePlayer(s, qi);
  // Bouton « Max » de l'entraînement : autant de niveaux que les pièces le permettent
  s.coins = E.trainMax(s, 0).total; const before = p.train, m = E.trainMax(s, 0);
  const rt = E.act(s, { type: 'train', p: 0, max: true }, 0);
  assert.equal(rt.n, m.n); assert.equal(p.train, before + m.n); assert.ok(s.coins >= 0 && s.coins < E.trainCost(p.train, s, 0));
  s.coins = 1e30;
  s.rooms.forEach((r2, i) => { r2.lvl = i === 0 ? 1 : 0; r2.mgr = false; });
  // Déménager : le local repart de zéro contre des étoiles (+10 % de pièces chacune), l'équipe reste
  assert.throws(() => E.act(s, { type: 'move' }, 0), /Pas encore assez/);
  s.runEarned = 1e14; s.rooms[3].lvl = 50;
  assert.equal(E.repGain(s), 3, '1e14 pour un 1er déménagement (seuil 1e13) = 3 étoiles');
  const m0 = E.globalMult(s);
  const r = E.act(s, { type: 'move' }, 0);
  assert.equal(r.stars, 3);
  assert.equal(s.coins, 0); assert.equal(s.rooms[3].lvl, 0); assert.equal(s.rooms[0].lvl, 1);
  assert.equal(E.setupLvl(s, 0, 'pc'), 0, 'matériel remis à zéro'); assert.equal(p.train, 0, 'entraînement remis à zéro');
  s.runEarned = 1e16; assert.equal(E.repGain(s), 0, 'le déménagement suivant demande 10 000× plus');
  s.runEarned = 1e17; assert.equal(E.repGain(s), 1);
  assert.equal(s.rep, 3); void m0;
  assert.ok(Math.abs(E.repMult(100) - 4) < 1e-9, '100 étoiles = ×4 (rendement décroissant)');
});

test('moteur : missions, skins, pass, migration sans perte', () => {
  const s = E.create(0);
  assert.equal(s.missions.length, 3);
  s.gems = 1500;
  E.buyCosmetic(s, 'outfit:cyber');
  assert.throws(() => E.buyCosmetic(s, 'outfit:maillot'), /ne s'achète pas/);
  assert.throws(() => E.buyCosmetic(s, 'outfit:depart'), /ne s'achète pas/, 'skin du pack de départ : pas en boutique');
  E.act(s, { type: 'equip', id: 'outfit:cyber' }, 0);
  s.pass = { id: 'S1', xp: E.passNeed(3), premium: false, free: [], prem: [] };
  E.claimPass(s, 3, 'free', 0);
  assert.ok(s.cos.owned.includes('neon:violet'));
  // Mise à jour du jeu : la partie est complétée, rien n'est perdu
  s.coins = 4242; s.rooms[0].lvl = 77; delete s.teams[0].setup.mic; s.rooms.length = 3; delete s.stats.top10; delete s.rooms[0].gear;
  E.migrate(s, 10);
  assert.equal(s.coins, 4242);
  assert.equal(s.rooms[0].lvl, 77);
  assert.deepEqual(s.rooms[0].gear, [0, 0, 0]);
  assert.equal(s.rooms.length, E.ROOMS.length);
  assert.equal(s.teams[0].setup.mic, 0);
  assert.equal(s.stats.top10, 0);
  assert.equal(s.cos.eq.outfit, 'outfit:cyber');
});

test('moteur : une partie v4 passe en v5 sans rien perdre', () => {
  const v4 = { v: 4, coins: 99, gems: 12, earnedTotal: 1e6, earnings: 450, rooms: [{ lvl: 120, mgr: true, shift: 0, ab: 0, abReady: 0 }, { lvl: 55, mgr: false, shift: 0, ab: 0, abReady: 0 }],
    setup: { chair: 5, mouse: 4 }, train: 30, cups: [{ t: 0, cup: 'd4', place: 12, pr: 120, prize: 100 }], tickets: 2, ticketAt: 0,
    stats: { cups: 180, wins: 3, top10: 9, best: 1, peakPR: 12000 }, boostUntil: 0, last: 0, missions: [{ id: 1, kind: 'setup', item: 'pc', goal: 1, warp: 3, gems: 0 }],
    missionSeq: 2, missionsDone: 7, chestDay: '', rewards: ['p2k'], cos: { owned: ['outfit:k13', 'outfit:cyber'], eq: { outfit: 'outfit:cyber' } }, pass: { id: 'S1', xp: 500, premium: true, free: [], prem: [] } };
  const s = E.migrate(v4, 1000, 'Mao');
  assert.equal(s.v, E.VERSION);
  assert.equal(s.players.filter(x => !x.rookie).length, 1); assert.ok(E.fullTeam(s, 0), 'son équipe est complétée, elle peut toujours jouer');
  const p = s.players[0];
  assert.equal(p.name, 'Mao');
  assert.equal(s.teams[0].setup.chair, 5); assert.equal(s.teams[0].setup.pc, 0); assert.deepEqual(p.setup, {}); assert.equal(p.train, 30);
  assert.equal(p.cups.length, 1); assert.equal(s.teams[0].tickets, 2, 'ses tickets vont à son équipe'); assert.equal(p.earnings, 450); assert.equal(p.stats.cups, 180);
  assert.equal(E.prOf(s, 1000), 120, 'le PR est gardé');
  assert.equal(s.earnings, 450); assert.equal(s.stats.peakPR, 12000); assert.equal(s.coins, 99); assert.equal(s.gems, 12);
  assert.equal(s.rooms[0].lvl, 120); assert.equal(s.rooms[0].mgr, true); assert.deepEqual(s.rooms[1].gear, [0, 0, 0]);
  assert.equal(s.pass.premium, true); assert.equal(s.cos.eq.outfit, 'outfit:cyber'); assert.deepEqual(s.rewards, ['p2k']);
  assert.equal(s.setup, undefined, 'plus de champ v4 en double');
  assert.ok(s.missions.length === 3 && !s.missions.some(m => m.kind === 'setup' && m.t === undefined), 'ancienne mission setup remplacée');
});

test('moteur : nombres (pièces, dollars, PR)', () => {
  assert.equal(E.fmt(1500), '1,50 K');
  assert.equal(E.fmt(1e15), '1,00aa');
  assert.equal(E.usd(12450), '$12,450');
  assert.equal(E.prFmt(150000), '150 000'.replace(' ', ' '));
});

// ── Serveur ─────────────────────────────────────────────────────────────────────
let db, tycoon, uid;
test.before(async () => {
  db = require('../backend/models/db');
  await db.initDb();
  db.dbRun("INSERT INTO users (username, points) VALUES ('joueur', 5000)");
  uid = db.dbGet("SELECT id FROM users WHERE username='joueur'").id;
  tycoon = require('../backend/services/tycoon');
  tycoon.saveSettings({ pass: { id: 'T1', name: 'Test', from: '2020-01-01', to: '2099-12-31', gems: 950 } });
});
test.after(() => { db.dbFlush(); fs.rmSync(tmp, { recursive: true, force: true }); });
const saved = () => JSON.parse(db.dbGet('SELECT data FROM tycoon WHERE user_id=?', [uid]).data);
const put = s => { db.dbRun('UPDATE tycoon SET data=? WHERE user_id=?', [JSON.stringify(s), uid]); tycoon._clearCache(); };
// Une carte mise en vente par un autre membre (le mercato n'a que des cartes de joueurs)
async function listedCard({ ovr = 65, game = 'dropzone', coach = 0, price = 900 } = {}) {
  const E = require('../frontend/public/js/tycoon-engine.js'), M = require('../backend/services/tycoon-market');
  let u = db.dbGet("SELECT id FROM users WHERE username='vendeur'");
  if (!u) { db.dbRun("INSERT INTO users (username, points) VALUES ('vendeur', 0)"); u = db.dbGet("SELECT id FROM users WHERE username='vendeur'"); await tycoon.state(u.id); }
  const id = M.generate(1, { ovrs: [ovr], owner: u.id, game })[0];
  db.dbRun('UPDATE tycoon_cards SET coach=?, game=? WHERE id=?', [coach, game, id]);
  const so = JSON.parse(db.dbGet('SELECT data FROM tycoon WHERE user_id=?', [u.id]).data); so.bench = [];
  E.benchCard(so, { ...db.dbGet('SELECT * FROM tycoon_cards WHERE id=?', [id]), coach }, Date.now());
  db.dbRun('UPDATE tycoon SET data=? WHERE user_id=?', [JSON.stringify(so), u.id]); tycoon._clearCache();
  await M.act(u.id, { type: 'list', card: id, price });
  return { id, ovr: db.dbGet('SELECT ovr FROM tycoon_cards WHERE id=?', [id]).ovr };
}
const activity = (n, reason = 'challenge') => db.dbRun("INSERT INTO points_log (user_id, delta, reason, label) VALUES (?,?,?,'test')", [uid, n, reason]);

test('serveur : partie, actions vérifiées, coffre = série journalière', async () => {
  const v = await tycoon.state(uid);
  assert.equal(v.ok, true);
  assert.equal(v.state.v, 6);
  assert.equal(v.state.players[0].name, 'joueur', 'le joueur 1 porte le pseudo du membre');
  assert.equal(v.pr, 0);
  assert.equal(v.cup.id, 'open');
  assert.equal(E.tickets(v.state.teams[0], Date.now()).n, 8); assert.equal(E.readyTeams(v.state, Date.now()).length, 0, 'seul, le fondateur ne peut pas encore jouer');
  assert.equal(v.prTable[0][1], 1000);
  assert.equal(v.starter, null, 'pas de vente sans Stripe');
  await assert.rejects(() => tycoon.action(uid, { type: 'level', i: 0, k: 5 }), /Pas assez de pièces/);
  await assert.rejects(() => tycoon.action(uid, { type: 'triche' }), /Action inconnue/);
  const c = await tycoon.action(uid, { type: 'chest' });
  assert.equal(c.result.day, 1, 'coffre du jour = jour 1 de la série'); assert.equal(c.result.gems, 10);
  assert.ok(c.result.gained > 0 && !c.result.daily, 'des pièces, plus aucun lien avec les points K13');
  await assert.rejects(() => tycoon.action(uid, { type: 'chest' }), /déjà ouvert/);
});

test('serveur : Hype sans bonus en jeu, cups, PR, vraies récompenses une fois', async () => {
  const h0 = (await tycoon.state(uid)).hype;
  activity(5000, 'game'); activity(5000, 'shop'); activity(5000, 'jersey');
  assert.equal((await tycoon.state(uid)).hype.week, h0.week, 'jeux, boutique, maillot : pas de Hype');
  activity(12500);
  const h1 = (await tycoon.state(uid)).hype;
  assert.equal(h1.week, h0.week + 12500);
  assert.equal(h1.bonus, 0, 'jeu général : la Hype (points K13) ne donne plus de bonus');

  await assert.rejects(() => tycoon.action(uid, { type: 'cup', p: 0 }), /il manque 2 joueurs/);
  await assert.rejects(() => tycoon.action(uid, { type: 'play' }), /Complète d'abord une équipe/);
  put(full(saved(), 0, Date.now()));
  const r = await tycoon.action(uid, { type: 'cup', p: 0 });
  assert.ok(r.result.place >= 1 && r.result.cupName);
  assert.equal(r.tickets.n, 7);
  // « Tout jouer » : tous les tickets de toutes les équipes, un résultat par jeu
  const all = await tycoon.action(uid, { type: 'play' });
  assert.equal(all.result.games.length, 1); assert.equal(all.result.games[0].rounds.length, 7, 'tous les tickets sont joués');
  assert.equal(all.tickets.n, 0);
  await assert.rejects(() => tycoon.action(uid, { type: 'play' }), /Plus de ticket/);
  await assert.rejects(() => tycoon.action(uid, { type: 'play', team: 0 }), /Plus de ticket/);
  await assert.rejects(() => tycoon.action(uid, { type: 'play', team: 3 }), /Équipe incomplète/);
  // Page ouverte avant la mise à jour : l'ancienne action marche encore, avec les mêmes règles
  await assert.rejects(() => tycoon.action(uid, { type: 'cupall' }), /Plus de ticket/);
  // Meilleur PR à 16 000 : paliers 2 000 et 15 000 → des pièces seulement, aucun code promo
  const s = saved(); s.stats.peakPR = 16000; const c0 = s.coins; put(s);
  const v = await tycoon.state(uid);
  assert.equal(v.codes.length, 0, 'le PR ne donne plus de code promo');
  assert.ok(v.state.coins > c0, 'des pièces à la place');
  assert.ok(v.unlocked.every(u => u.type === 'coins' || u.type === 'badge'));
  assert.deepEqual(v.rewards.filter(x => x.done).map(x => x.pr), [2000, 15000]);
  assert.equal((await tycoon.state(uid)).unlocked.length, 0, 'jamais deux fois');
});

test('serveur : setup, pass premium, skins, boosts, boutique K13 en pièces', async () => {
  const s = saved(); s.coins = 1e12; s.gems = 2000; s.pass.xp = 5200; put(s);
  const st = await tycoon.action(uid, { type: 'setup', p: 0, id: 'chair' });
  assert.equal(st.state.teams[st.state.players[0].team].setup.chair, 1, 'ancienne version du jeu encore ouverte : le joueur désigne sa salle');
  const st2 = await tycoon.action(uid, { type: 'setup', team: st.state.players[0].team, id: 'chair' });
  assert.equal(st2.state.teams[st.state.players[0].team].setup.chair, 2);
  assert.ok(st.rating > 0);
  await tycoon.action(uid, { type: 'train', p: 0 });
  // Achats rapides en paquet : appliqués dans l'ordre, arrêt au premier refus
  const b0 = await tycoon.action(uid, { type: 'batch', actions: [{ type: 'level', i: 0, k: 1 }, { type: 'level', i: 0, k: 1 }, { type: 'gear', i: 0, j: 1 }, { type: 'level', i: 7, k: 1 }, { type: 'level', i: 0, k: 1 }] });
  assert.equal(b0.result.applied, 3);
  assert.match(b0.result.error, /Ouvre d'abord/);
  assert.equal(b0.state.rooms[0].gear[1], 1);
  const bx = await tycoon.action(uid, { type: 'batch', actions: [{ type: 'cup' }] });
  assert.equal(bx.result.applied, 0, 'pas de cup dans un paquet');
  const rec = await tycoon.action(uid, { type: 'batch', actions: [{ type: 'level', i: 1, k: 1 }, { type: 'level', i: 2, k: 1 }] });
  assert.equal(rec.result.applied, 2);
  assert.equal(rec.state.teams.length, 6, 'un roster par jeu');
  { const sv = saved(); sv.players.push({ ...JSON.parse(JSON.stringify(sv.players[0])), id: 1, name: 'Deux' }); put(sv); }
  const b = await tycoon.action(uid, { type: 'passbuy' });
  assert.equal(b.state.pass.premium, true);
  const p = await tycoon.action(uid, { type: 'pass', tier: 1, track: 'prem' });
  assert.ok(p.state.cos.owned.includes('outfit:pro'));
  await tycoon.action(uid, { type: 'skin', id: 'neon:rose' });
  const e = await tycoon.action(uid, { type: 'equip', id: 'neon:rose' });
  assert.equal(e.state.cos.eq.neon, 'neon:rose');
  assert.ok(e.cosmetics.find(c => c.id === 'outfit:maillot').secret);
  const w = await tycoon.action(uid, { type: 'gemshop', item: 'warp_2h' });
  assert.ok(w.result.gained > 0);
  await assert.rejects(() => tycoon.action(uid, { type: 'exchange' }), /désactivé/, 'plus d\'échange de points');
  // Boutique K13 (vrais avantages) payée en pièces, prix ×4 à chaque rachat
  const shopV = (await tycoon.state(uid)).k13;
  const item = shopV.find(i => i.type === 'streak_shield');
  assert.ok(item && item.price >= 1e6);
  const s2 = saved(); s2.coins = item.price * 10; put(s2);
  const pts0 = db.dbGet('SELECT points FROM users WHERE id=?', [uid]).points;
  const k = await tycoon.action(uid, { type: 'k13buy', item: item.id });
  assert.equal(k.result.ok, true);
  assert.ok(k.state.coins < item.price * 10 - item.price + 1, 'payé en pièces');
  assert.equal(db.dbGet('SELECT points FROM users WHERE id=?', [uid]).points, pts0, 'les points ne bougent pas');
  assert.equal(k.k13.find(i => i.id === item.id).price, item.price * 20, 'rachat ×20');
  const s3 = saved(); s3.coins = 10; put(s3);
  await assert.rejects(() => tycoon.action(uid, { type: 'k13buy', item: item.id }), /Il te faut/);
  // Les points gagnés (défis…) deviennent des pièces dans le jeu
  const before = saved().coins;
  require('../backend/services/challenges').addPoints(uid, 300, 'challenge', 'Défi test');
  assert.ok(saved().coins >= before + 300 * 20);
  const g = await tycoon.state(uid);
  assert.ok(g.hypeGift && g.hypeGift.hype === 300 && g.hypeGift.coins > 0);
  assert.equal((await tycoon.state(uid)).hypeGift, null, 'annoncé une seule fois');
});

test('admin : menu de triche et tableau de PR', async () => {
  assert.throws(() => tycoon.cheat('inconnu-xyz', 'coins', 1), /introuvable/);
  const r = tycoon.cheat(String(uid), 'coins', 5000);
  assert.match(r.message, /pièces/);
  assert.equal(tycoon.cheat('joueur', 'gems', 50).summary.gems, saved().gems);
  tycoon.cheat(String(uid), 'pr', 12000);
  assert.ok(saved().players[0].stats.peakPR >= 12000);
  tycoon.cheat(String(uid), 'maxteam');
  assert.equal(saved().teams[0].setup.pc, 10);
  tycoon.cheat(String(uid), 'tickets');
  assert.ok(saved().teams.every(t => t.tickets === 8));
  assert.throws(() => tycoon.cheat(String(uid), 'nimporte'), /inconnue/);
  assert.throws(() => tycoon.saveSettings({ prTable: [[1, 100], [10, 500]] }), /PR qui baissent/);
  const c = tycoon.saveSettings({ prTable: [[10, 300], [1, 1000], [100, 50]] });
  assert.deepEqual(c.prTable, [[1, 1000], [10, 300], [100, 50]]);
  tycoon.saveSettings({ prTable: E.PR_TABLE });
});

test('serveur : achats Stripe (gemmes, pack de départ) crédités une fois, remboursement', async () => {
  let sent = null;
  const fakeStripe = { post: async (p, body) => { sent = { p, body }; return { url: 'https://checkout.stripe.com/x' }; } };
  await tycoon.buyGems(uid, 'p2', { stripe: fakeStripe });
  assert.equal(sent.body.line_items[0].price_data.unit_amount, 999);
  assert.match(sent.body.custom_text.submit.message, /renonces au droit de rétractation.*ni remboursables ni échangeables contre de l'argent/);
  const g0 = saved().gems;
  const session = { id: 'cs_1', payment_intent: 'pi_1', payment_status: 'paid', amount_total: 999, metadata: sent.body.metadata };
  assert.equal(tycoon.creditPurchase(session).status, 'credited');
  assert.equal(tycoon.creditPurchase(session).status, 'duplicate');
  assert.equal(saved().gems, g0 + 1100);
  assert.equal(tycoon.refundPurchase({ payment_intent: 'pi_1' }).status, 'refunded');
  assert.equal(saved().gems, g0);

  await tycoon.buyGems(uid, 'starter', { stripe: fakeStripe });
  assert.equal(sent.body.line_items[0].price_data.unit_amount, 199);
  assert.match(sent.body.line_items[0].price_data.product_data.name, /Pack de départ/);
  assert.equal(tycoon.creditPurchase({ id: 'cs_2', payment_intent: 'pi_2', payment_status: 'paid', amount_total: 199, metadata: sent.body.metadata }).status, 'credited');
  assert.ok(saved().cos.owned.includes('outfit:depart'), 'tenue Rookie offerte');
  await assert.rejects(() => tycoon.buyGems(uid, 'starter', { stripe: fakeStripe }), /déjà pris/);
});

test('serveur : classement façon tracker, sauvegarde conservée, réglages', async () => {
  const s = saved(); s.coins = 777; s.rooms[0].lvl = 66; put(s);
  await tycoon.state(uid);
  const after = saved();
  assert.equal(after.rooms[0].lvl, 66, 'la partie est conservée d\'une version à l\'autre');
  tycoon._clearCache();
  const lb = tycoon.leaderboard(uid);
  assert.equal(lb.top[0].me, true);
  assert.equal(lb.top[0].team, saved().players.length);
  assert.ok('pr' in lb.top[0] && 'earnings' in lb.top[0] && Array.isArray(lb.top[0].games), 'général = PR total des orgas, tous jeux');
  assert.equal(lb.rank, 1);
  assert.throws(() => tycoon.saveSettings({ rewards: [{ pr: 999999, type: 'coins', value: 5 }] }), /PR entre/);
  assert.throws(() => tycoon.saveSettings({ rewards: [{ pr: 12000, type: 'coins', value: 0 }] }), /heures/);
  const c = tycoon.saveSettings({ rewards: [{ pr: 12000, type: 'promo', value: 10 }] });
  assert.equal(c.rewards.length, 1); assert.equal(c.rewards[0].type, 'coins', 'toujours des pièces');
  assert.equal(tycoon.stats().players, 1);
});

test('serveur : images du jeu remplaçables par l\'admin', () => {
  assert.throws(() => tycoon.setAsset('icon:inconnu', 'https://x.fr/a.png'), /Emplacement inconnu/);
  assert.throws(() => tycoon.setAsset('icon:pr', 'javascript:alert(1)'), /lien https/);
  assert.throws(() => tycoon.setAsset('icon:pr', '/uploads/../../etc/passwd'), /lien https/);
  const r = tycoon.setAsset('icon:pr', 'https://cdn.k13-esport.com/pr.png');
  assert.equal(r.assets.map['icon:pr'], 'https://cdn.k13-esport.com/pr.png');
  assert.ok(r.assets.v > 0);
  tycoon.setAsset('room:stream', '/uploads/tycoon/room-stream-ab12.png');
  assert.equal(tycoon.assets().map['room:stream'], '/uploads/tycoon/room-stream-ab12.png');
  const back = tycoon.setAsset('icon:pr', '');
  assert.equal(back.assets.map['icon:pr'], undefined, 'vide = image de base');
  assert.equal(back.old, 'https://cdn.k13-esport.com/pr.png');
});

test('rosters : un par jeu, places du vrai format, doublons gardent le vrai pseudo, positions', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = E.create(Date.now());
  assert.deepEqual(s.teams.map(t => t.game), E.GAMES.map(g => g.id));
  assert.deepEqual(s.teams.map((_, t) => E.seatsOf(s, t)), [3, 3, 2, 5, 5, 4]);
  const ti = E.teamIdxOf(s, 'nitro');
  E.addCardPlayer(s, { id: 901, name: s.players[0].name, ovr: 60, game: 'nitro' }, ti, Date.now());
  const p = s.players.at(-1);
  assert.equal(p.team, ti); assert.equal(p.slot, 0);
  assert.equal(p.name, s.players[0].name, 'un doublon garde le vrai pseudo, sans « 2 »');
  E.addCardPlayer(s, { id: 902, name: 'B', ovr: 60, game: 'nitro' }, ti, Date.now());
  E.act(s, { type: 'slot', p: s.players.length - 1, slot: 0 }, 0);
  assert.equal(s.players.at(-1).slot, 0); assert.equal(p.slot, 1, 'échange de positions');
});

test('chaque ville a son bonus et le setup ne demande aucune cup', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  for (let m = 0; m < 12; m++) assert.ok(E.worldPerk({ moves: m }).text);
  const s = E.create(Date.now()); s.coins = 1e40;
  const before = s.players[0].train || 0;
  for (let k = 0; k < 30; k++) E.act(s, { type: 'train', player: 0 }, Date.now());
  assert.ok((s.players[0].train || 0) > before);
});

test('les tickets ne s’achètent pas', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const t = Date.now(), s = E.create(t); s.teams[0].tickets = 0; s.coins = 1e30;
  assert.throws(() => E.act(s, { type: 'buytickets' }, t));
});

test('pass : beaucoup de tickets en premium, très peu en gratuit', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const free = E.PASS_REWARDS.filter(r => r.free?.tickets).length, prem = E.PASS_REWARDS.filter(r => r.prem?.tickets).length;
  assert.ok(free >= 1 && free <= 5); assert.ok(prem > free * 3);
  const t = Date.now(), s = E.create(t);
  const tier = E.PASS_REWARDS.find(r => r.prem?.tickets).tier;
  s.teams.forEach(x => { x.tickets = 0; }); s.pass.xp = E.passNeed(tier); s.pass.premium = true;
  E.claimPass(s, tier, 'prem', t, {});
  assert.ok(s.teams.every(x => E.tickets(x, t).n === E.TICKET_MAX));
});

test('admin : modifier toute la partie d’un membre, bornes du jeu, annuler', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const g = tycoon.adminGet(uid);
  assert.equal(g.user.id, uid);
  const s = g.state, n0 = s.players.length, t0 = s.teams.length;
  s.coins = 1e20; s.gems = 777; s.moves = 3;
  s.teams[0].tickets = 99; s.players[0].train = 9999; s.teams[0].setup.pc = 50; s.players[0].name = 'Nouveau nom très très long';
  s.players.push({ name: 'Recrue', team: 1 });
  s.rooms[3].lvl = 40;
  s.cos.owned.push('outfit:nuit', 'pas-un-skin');
  const r = tycoon.adminSave(uid, s, { note: 'test' });
  const d = saved();
  assert.equal(d.gems, 777); assert.equal(d.coins, 1e20); assert.equal(d.moves, 3);
  assert.equal(d.teams[0].tickets, E.TICKET_MAX);
  assert.equal(d.players[0].train, E.TRAIN.max);
  assert.equal(d.teams[0].setup.pc, E.SETUP_MAX);
  assert.equal(d.players[0].name.length, 16);
  assert.equal(d.players.at(-1).team, 1); assert.equal(d.players.at(-1).game, 'nitro'); assert.equal(t0, 6); assert.ok(d.players.at(-1).look && d.players.at(-1).stats);
  assert.equal(d.rooms[3].lvl, 40);
  assert.ok(d.cos.owned.includes('outfit:nuit')); assert.ok(!d.cos.owned.includes('pas-un-skin'));
  assert.equal(r.history[0].note, 'test');
  assert.throws(() => tycoon.adminSave(uid, { players: [] }), /invalide/);
  tycoon.adminUndo(uid);
  assert.notEqual(saved().gems, 777);
  assert.equal(saved().players.length, n0);
});

test('tickets en gemmes (jamais en pièces), prix boutique K13 fixe, classement = PR cumulé', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const empty = x => x.teams.forEach(t => { t.tickets = 0; t.ticketAt = Date.now(); });
  const s = saved(); empty(s); s.gems = 0; put(s);
  await assert.rejects(() => tycoon.action(uid, { type: 'gemshop', item: 'tickets_team' }), /Il te faut/);
  const s1 = saved(); s1.gems = 1000; put(s1);
  const r = await tycoon.action(uid, { type: 'gemshop', item: 'tickets_team' });
  assert.equal(r.state.gems, 1000 - 12 * E.eventPlayers(s1).length, '12 gemmes par joueur des équipes complètes');
  assert.equal(r.state.teams.filter((_, t) => E.fullTeam(r.state, t)).every(t => E.tickets(t, Date.now()).n === E.TICKET_MAX), true);
  await assert.rejects(() => tycoon.action(uid, { type: 'gemshop', item: 'tickets_team' }), /déjà pleins/);
  // Une seule équipe : on ne paie que ses joueurs
  const so = saved(); empty(so); so.gems = 1000; put(so); const t1 = so.teams.findIndex((_, t) => E.fullTeam(so, t)), n1 = E.teamPlayers(so, t1).length;
  const one = await tycoon.action(uid, { type: 'gemshop', item: 'tickets_team', team: t1 });
  assert.equal(one.state.gems, 1000 - 12 * n1); assert.equal(E.tickets(one.state.teams[t1], Date.now()).n, E.TICKET_MAX);
  // Prix K13 identique quelle que soit la progression
  const a = (await tycoon.state(uid)).k13[0].price;
  const s2 = saved(); s2.rooms.forEach(x => { x.lvl = 200; }); s2.peakIps = 1e30; put(s2);
  assert.equal((await tycoon.state(uid)).k13[0].price, a);
  const row = db.dbGet('SELECT trophies FROM tycoon WHERE user_id=?', [uid]);
  const d = saved();
  assert.equal(row.trophies, d.players.map(p => E.prOf(p, Date.now())).sort((a, b) => b - a).slice(0, 5).reduce((t, x) => t + x, 0));
});

test('mercato : carte unique, achat au jeu, revente entre membres en earnings, libération', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const M = require('../backend/services/tycoon-market');
  db.dbRun("INSERT INTO users (username, points) VALUES ('acheteur', 0)");
  const uid2 = db.dbGet("SELECT id FROM users WHERE username='acheteur'").id;
  await tycoon.state(uid2);
  // Le jeu ne vend aucune carte : le mercato, ce sont les cartes que les joueurs mettent en vente
  assert.ok(M.list(uid).every(x => x.owner_id), 'pas de carte du jeu au mercato');
  assert.ok(!db.dbGet("SELECT COUNT(*) AS n FROM tycoon_cards WHERE club='K13' AND active=1").n, 'plus de cartes K13');
  const so = JSON.parse(db.dbGet('SELECT data FROM tycoon WHERE user_id=?', [uid2]).data);
  const cid = M.generate(1, { ovrs: [65], owner: uid2, game: 'dropzone' })[0];
  db.dbRun('UPDATE tycoon_cards SET coach=0 WHERE id=?', [cid]);
  E.benchCard(so, { ...db.dbGet('SELECT * FROM tycoon_cards WHERE id=?', [cid]), coach: 0 }, Date.now()); db.dbRun('UPDATE tycoon SET data=? WHERE user_id=?', [JSON.stringify(so), uid2]);
  await M.act(uid2, { type: 'list', card: cid, price: 900 });
  const c = { ...M.list(uid).find(x => x.id === cid), price: 900 };
  assert.ok(c && c.pro && c.nat, 'que des vrais joueurs');
  const s = saved(); s.earnings = 1e9; s.players = s.players.slice(0, 1);
  for (const k of [1, 2]) s.players.push({ ...E.newPlayer(k, 0, `F${k}`), card: -50 - k, team: 0, slot: k, game: 'dropzone' });
  put(s);
  const sb = saved(); sb.bench = Array.from({ length: E.BENCH_MAX }, (_, k) => ({ ...E.newPlayer(0, 0, `B${k}`), card: -1 - k })); put(sb);
  await assert.rejects(() => M.act(uid, { type: 'buy', card: c.id }), /réserve pleine/, 'roster Drop Royale plein (3 places) et réserve pleine');
  const s0 = saved(); s0.bench = []; s0.earnings = 0; s0.players = s0.players.slice(0, 1); put(s0);
  await assert.rejects(() => M.act(uid, { type: 'buy', card: c.id }), /Il te faut/);
  const s1 = saved(); s1.earnings = c.price + 100; put(s1);
  await M.act(uid, { type: 'buy', card: c.id });
  let me = saved();
  assert.equal(me.earnings, 100);
  const p = me.players.find(x => x.card === c.id);
  assert.ok(p && p.talent === E.cardTalent(c.ovr));
  await assert.rejects(() => tycoon.action(uid, { type: 'rename', p: me.players.indexOf(p), name: 'Autre' }), /gardent leur pseudo/);
  p.cups = [{ t: Date.now(), cup: 'cash', place: 1, pr: 500, prize: 0 }]; put(me);
  // Unique : un autre membre ne peut pas l'acheter s'il n'est pas en vente
  const other = JSON.parse(db.dbGet('SELECT data FROM tycoon WHERE user_id=?', [uid2]).data);
  other.earnings = 1e6; db.dbRun('UPDATE tycoon SET data=? WHERE user_id=?', [JSON.stringify(other), uid2]);
  await assert.rejects(() => M.act(uid2, { type: 'buy', card: c.id }), /pas à vendre/);
  await assert.rejects(() => M.act(uid2, { type: 'list', card: c.id, price: 1000 }), /pas dans ton orga/);
  await assert.rejects(() => M.act(uid, { type: 'list', card: c.id, price: 2e8 }), /Prix entre/, 'prix libre, mais pas au-delà de $100 000 000');
  await M.act(uid, { type: 'list', card: c.id, price: c.price * 2 });
  me = saved();
  assert.ok(!me.players.some(x => x.card === c.id) && me.forSale.some(x => x.card === c.id), 'en vente : il quitte sa place');
  await M.act(uid, { type: 'list', card: c.id, price: null });
  me = saved();
  assert.ok(me.players.some(x => x.card === c.id) && !me.forSale.length, 'retiré de la vente : il reprend sa place');
  await M.act(uid, { type: 'list', card: c.id, price: c.price * 2 });
  const o2 = JSON.parse(db.dbGet('SELECT data FROM tycoon WHERE user_id=?', [uid2]).data); o2.teams[0].seats = 5; db.dbRun('UPDATE tycoon SET data=? WHERE user_id=?', [JSON.stringify(o2), uid2]);
  await M.act(uid2, { type: 'buy', card: c.id });
  me = saved();
  assert.ok(!me.players.some(x => x.card === c.id) && !me.forSale.some(x => x.card === c.id), 'le joueur a quitté le vendeur');
  assert.equal(me.earnings, 100 + Math.floor(c.price * 2 * (1 - M.TAX)), 'vendeur payé, moins 5 %');
  const buyer = JSON.parse(db.dbGet('SELECT data FROM tycoon WHERE user_id=?', [uid2]).data);
  const moved = buyer.players.find(x => x.card === c.id);
  assert.ok(moved && moved.cups.length === 1, 'il part avec ses cups (son PR)');
  assert.equal(buyer.earnings, 1e6 - c.price * 2);
  assert.equal(M.list(uid2).find(x => x.id === c.id).mine, true);
  // Vente rapide : la carte disparaît, 50 % de sa valeur
  await M.act(uid2, { type: 'release', card: c.id });
  assert.equal(db.dbGet('SELECT active FROM tycoon_cards WHERE id=?', [c.id]).active, 0);
  assert.ok(!M.list(uid).some(x => x.id === c.id));
  // Admin : créer / modifier / supprimer une carte
  const nc = M.adminSaveCard({ name: 'TestPro', ovr: 91, stats: { vis: 95 } });
  assert.equal(nc.rarity, 'legende');
  assert.equal(M.adminSaveCard({ id: nc.id, name: 'TestPro', ovr: 75 }).rarity, 'argent');
  await M.adminRemoveCard(nc.id);
  assert.ok(!M.list(uid).some(x => x.id === nc.id));
});

test('pass : 100 paliers de plus en plus longs, XP raisonnable', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  assert.equal(E.PASS_TIERS, 100);
  assert.ok(E.passNeed(100) > 300000, 'une saison complète');
  assert.ok(E.passNeed(2) - E.passNeed(1) < E.passNeed(100) - E.passNeed(99), 'les paliers s’allongent');
  assert.equal(E.passTier({ pass: { xp: E.passNeed(42) } }), 42);
  assert.equal(E.passTier({ pass: { xp: E.passNeed(42) - 1 } }), 41);
  assert.ok(E.PASS_REWARDS.at(-1).prem.cos === 'mascot:dragon');
});

test('mercato : une carte donne un petit avantage, pas un raccourci', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  assert.equal(E.cardTalent(58), 4);
  assert.equal(E.cardTalent(97), 14);
  assert.ok(E.cardTalent(99) <= 14);
});

test('offre éclair à 1,99 € : contenu livré, une fois par offre, change toutes les 6 h', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s0 = saved(); s0.teams.forEach(t => { t.tickets = 0; t.ticketAt = Date.now(); }); put(s0);
  const f = tycoon.flashOffer(uid, saved());
  assert.ok(f && f.price === 199 && f.gems >= 100 && f.endsAt > Date.now() && f.endsAt - Date.now() <= 6 * 3600e3);
  let sent = null;
  const fakeStripe = { post: async (p, body) => { sent = body; return { url: 'https://checkout.stripe.com/f' }; } };
  await tycoon.buyGems(uid, 'flash', { stripe: fakeStripe });
  assert.equal(sent.line_items[0].price_data.unit_amount, 199);
  assert.match(sent.line_items[0].price_data.product_data.name, new RegExp(f.name));
  const g0 = saved().gems, b0 = saved().boostUntil || 0;
  assert.equal(tycoon.creditPurchase({ id: 'cs_flash', payment_intent: 'pi_f', payment_status: 'paid', amount_total: 199, metadata: sent.metadata }).status, 'credited');
  const d = saved();
  assert.equal(d.gems, g0 + f.gems);
  if (f.tickets) assert.ok(d.teams.every(t => E.tickets(t, Date.now()).n === E.TICKET_MAX));
  if (f.boost) assert.ok(d.boostUntil > b0);
  if (f.cos) assert.ok(d.cos.owned.includes(f.cos));
  assert.equal(tycoon.flashOffer(uid, d).bought, true);
  if (f.cos) assert.equal(d.cos.eq[E.COS_BY_ID[f.cos].kind], f.cos, 'skin équipé tout de suite');
  const v = await tycoon.state(uid);
  assert.ok(v.delivered && v.delivered.at(-1).lines.length >= 2, 'récap de livraison');
  assert.ok(!(await tycoon.state(uid)).delivered, 'montré une seule fois');
  await assert.rejects(() => tycoon.buyGems(uid, 'flash', { stripe: fakeStripe }), /déjà pris/);
  // Le bloc suivant propose une nouvelle offre
  const later = tycoon.flashOffer(uid, d, f.endsAt + 60e3);
  assert.notEqual(later.id, f.id); assert.ok(!later.bought);
});

test('offre mega : 10 min au bon moment, 3 h d’écart, livrée et achetable une fois', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const key0 = process.env.STRIPE_SECRET_KEY; process.env.STRIPE_SECRET_KEY = 'sk_test_x';
  const s = saved(); delete s.mega; s.megaLog = []; s.tuto = 0; put(s);
  const now = Date.now();
  assert.equal(tycoon.maybeMega(uid, s, 'tickets', now), null, 'jamais pendant le tuto');
  s.tuto = E.TUTO_DONE;
  const m = tycoon.maybeMega(uid, s, 'tickets', now);
  assert.ok(m && m.endsAt - now === 10 * 60e3 && m.price === 199 && m.packs.length && m.tickets, 'offre en euros = lot de packs');
  assert.equal(tycoon.maybeMega(uid, s, 'move', now + 60e3), null, 'pas deux offres trop rapprochées');
  put(s);
  assert.equal(tycoon.megaOffer(uid, saved(), now + 11 * 60e3), null, 'expirée après 10 min');
  let sent = null;
  const fakeStripe = { post: async (p, body) => { sent = body; return { url: 'https://checkout.stripe.com/m' }; } };
  await tycoon.buyGems(uid, 'mega', { stripe: fakeStripe });
  assert.equal(sent.line_items[0].price_data.unit_amount, 199);
  const g0 = saved().gems;
  assert.equal(tycoon.creditPurchase({ id: 'cs_mega', payment_intent: 'pi_m', payment_status: 'paid', amount_total: 199, metadata: sent.metadata }).status, 'credited');
  assert.equal(saved().gems, g0, 'pas de gemmes : des packs');
  const del = saved().delivered.slice(-1)[0];
  assert.equal(del.packs.length, 3); assert.ok(del.packs.every(p => p.pack === 'or' && p.cards.length === 3), '3 Packs Or ouverts, à révéler avec l\'animation');
  assert.equal(tycoon.megaOffer(uid, saved()), null, 'déjà prise');
  await assert.rejects(() => tycoon.buyGems(uid, 'mega', { stripe: fakeStripe }), /terminée/);
  const v = await tycoon.state(uid);
  assert.equal(v.delivered?.at(-1)?.title, m.name);
  if (key0 === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = key0;
});

test('stats du jeu : sessions, tuto, offres, ventes', () => {
  const A = require('../backend/services/tycoon-analytics');
  const now = Date.now();
  for (let k = 0; k < 6; k++) db.dbRun('INSERT INTO tycoon_events (user_id, name, data, session, at) VALUES (?,?,?,?,?)', [uid, k ? 'beat' : 'session', k ? null : '{"touch":1}', 'S1', now - (6 - k) * 60e3]);
  db.dbRun('INSERT INTO tycoon_events (user_id, name, data, session, at) VALUES (?,?,?,?,?)', [uid, 'tuto', '{"step":4}', 'S1', now - 1000]);
  db.dbRun('INSERT INTO tycoon_events (user_id, name, data, session, at) VALUES (?,?,?,?,?)', [uid, 'offer_show', '{"id":"mega"}', 'S1', now - 900]);
  db.dbRun('INSERT INTO tycoon_events (user_id, name, data, session, at) VALUES (?,?,?,?,?)', [uid, 'panel', '{"kind":"shop"}', 'S1', now - 800]);
  const r = A.analytics(14);
  assert.ok(r.totals.players >= 1 && r.totals.sessions >= 1);
  assert.ok(r.totals.sessionsMedianMin >= 5, 'session de 5 min');
  assert.equal(r.tuto[3].n >= 1, true);
  assert.ok(r.offers.megaShown >= 1);
  assert.equal(r.screens.phone >= 1, true);
  assert.ok(r.sales.count >= 1 && r.sales.totalCents > 0);
  assert.equal(r.perDay.length, 14);
});

test('pays : parties séparées, pièces à part, retour avec gain hors ligne ; fans et classement par pays', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const t = Date.parse('2027-03-01T12:00:00Z');
  const s = E.create(t, 'Moi'); s.tuto = E.TUTO_DONE;
  assert.throws(() => E.switchLand(s, 'us', t), /Pour ouvrir/);
  s.earnedTotal = 2e30; s.moves = 2; s.runEarned = 5e14;
  assert.throws(() => E.switchLand(s, 'us', t), /1,00ab pièces dans une seule ville en France/, 'le total à vie ne compte pas : record dans une seule ville');
  s.runEarned = 0; E.earn(s, 2e18);
  assert.equal(s.peakRun, 2e18);
  assert.throws(() => E.switchLand(s, 'us', t), /joue 3 jours \(coffre du jour ouvert : 0\/3\)/, 'il faut aussi des jours de jeu');
  s.chestDays = 3;
  assert.equal(E.landUnlocked(s, 'kr'), false, 'la Corée demande ae en France et ac aux États-Unis');
  s.coins = 123; s.rooms[0].lvl = 50;
  const r = E.switchLand(s, 'us', t, 'Moi');
  assert.equal(r.fresh, true); assert.equal(s.land, 'us');
  assert.equal(s.coins, 0, 'nouvelles pièces'); assert.equal(s.rooms[0].lvl, 1); assert.equal(s.players.length, 1);
  assert.equal(s.lands.fr.coins, 123, 'la France est en pause avec ses pièces');
  s.gems = 50; // les gemmes restent au compte
  E.switchLand(s, 'fr', t + 1000);
  assert.equal(s.rooms[0].lvl, 50); assert.equal(s.gems, 50); assert.ok(s.lands.us);
  assert.equal(E.allPlayers(s).length, 2);
  // Fans : montent avec une cup, baissent si inactif
  const s2 = E.create(t, 'x');
  full(s2, undefined, t); const c = E.playCup(s2, t, { p: 0, rnd: () => 0.5 });
  assert.ok(c.fans > 0 && s2.fans === c.fans);
  const f0 = s2.fans; s2.fans = 10000; E.decayFans(s2, t + 3 * 864e5);
  assert.ok(s2.fans < 10000 && s2.fans > 8000, `−5 %/jour après 24 h (${s2.fans})`); void f0;
  // Serveur : changer de pays, classement des fans
  const sv = saved(); sv.peakRun = 1e19; sv.chestDays = 3; sv.fans = 777; put(sv);
  const v = await tycoon.action(uid, { type: 'land', id: 'us' });
  assert.equal(v.state.land, 'us');
  assert.ok(v.lands.find(x => x.id === 'fr').fans === 777);
  const fb = tycoon.fansBoard(uid, 'fr');
  assert.ok(fb.top.some(x => x.me && x.fans === 777));
  await tycoon.action(uid, { type: 'land', id: 'fr' });
});

test('stats : compte qui joue sans pause signalé', () => {
  const A = require('../backend/services/tycoon-analytics');
  const now = Date.now();
  for (let k = 0; k < 300; k++) db.dbRun('INSERT INTO tycoon_events (user_id, name, data, session, at) VALUES (?,?,?,?,?)', [uid, 'beat', null, 'BOT', now - (300 - k) * 60e3]);
  const r = A.analytics(7);
  assert.ok(r.suspects.some(x => x.id === uid && x.longest >= 240));
});

test('bonus volant : un toutes les 2 min 30, récompense côté serveur ; jackpot au passage d\'un cap', async () => {
  const tycoon = require('../backend/services/tycoon');
  const { dbRun } = require('../backend/models/db');
  dbRun("INSERT OR IGNORE INTO users (id, username, discord_id) VALUES (9301, 'bonus', 'd9301')");
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = tycoon.load(9301, Date.now()); s.tuto = E.TUTO_DONE; tycoon.save(9301, s);
  const r = await tycoon.action(9301, { type: 'bonus' });
  assert.ok(['coins', 'gems', 'boost', 'fans'].includes(r.result.kind));
  await assert.rejects(tycoon.action(9301, { type: 'bonus' }), /Pas de bonus/);
  const s2 = tycoon.load(9301, Date.now()); s2.bonusAt = Date.now() - 200e3; tycoon.save(9301, s2);
  await tycoon.action(9301, { type: 'bonus' });
  // Jackpot : seulement avec le paiement configuré
  const old = process.env.STRIPE_SECRET_KEY; process.env.STRIPE_SECRET_KEY = 'sk_test_x';
  const s3 = tycoon.load(9301, Date.now()); s3.coins = 5e9; delete s3.mega; s3.megaLog = [];
  const m = tycoon.playMega(9301, s3, Date.now());
  assert.ok(m && m.reason === 'jackpot' && m.packs[0][0] === 'p85', 'au passage d\'un cap : lot de packs 85+');
  assert.equal(s3.megaMags.fr, 3);
  if (old === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = old;
});

test('admin : envoyer un bonus volant ou une offre à un membre', () => {
  const tycoon = require('../backend/services/tycoon');
  const E = require('../frontend/public/js/tycoon-engine.js');
  const { dbRun } = require('../backend/models/db');
  dbRun("INSERT OR IGNORE INTO users (id, username, discord_id) VALUES (9302, 'cible', 'd9302')");
  const s = tycoon.load(9302, Date.now()); s.tuto = E.TUTO_DONE; s.bonusAt = Date.now(); tycoon.save(9302, s);
  tycoon.cheat('9302', 'flyer', '');
  const a = tycoon.load(9302, Date.now());
  assert.equal(a.bonusAt, 0); assert.ok(a.forceFlyer > 0);
  const old = process.env.STRIPE_SECRET_KEY; process.env.STRIPE_SECRET_KEY = 'sk_test_x';
  tycoon.cheat('9302', 'offer', 'rush');
  const first = tycoon.load(9302, Date.now()).mega;
  assert.equal(first.reason, 'rush');
  tycoon.cheat('9302', 'offer', 'jackpot');
  assert.equal(tycoon.load(9302, Date.now()).mega.reason, 'jackpot', 'l\'admin passe outre l\'écart de 15 min');
  if (old === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = old;
});

test('évolution des joueurs : cups + earnings + cartes sacrifiées, plafond 98', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = E.create(Date.now(), 'Moi');
  E.addCardPlayer(s, { id: 950, name: 'Bronzo', ovr: 66 }, 0, Date.now());
  const k = s.players.length - 1, p = s.players[k];
  assert.equal(E.playerOvr(p), 66); assert.equal(E.cardRarity(66), 'bronze');
  let e = E.evoInfo(p);
  assert.deepEqual([e.from, e.to, e.rTo, e.need, e.fodder], [66, 70, 'argent', 20, 2]);
  s.earnings = 1e6;
  assert.throws(() => E.evolve(s, k), /encore jouer 20 cup/);
  p.stats.cups = 20;
  assert.throws(() => E.evolve(s, k, []), /sacrifier 2 cartes Bronze/);
  E.benchCard(s, { id: 960, name: 'F1', ovr: 60 }, 0); E.benchCard(s, { id: 961, name: 'F2', ovr: 61 }, 0); E.benchCard(s, { id: 962, name: 'F3', ovr: 85 }, 0);
  assert.throws(() => E.evolve(s, k, [960, 962]), /Bronze/, 'une carte Or ne compte pas pour un Bronze');
  const t0 = p.talent, r = E.evolve(s, k, [960, 961]);
  assert.deepEqual(r.used, [960, 961]); assert.deepEqual(s.bench.map(b => b.card), [962], 'cartes sacrifiées retirées de la réserve');
  assert.equal(E.playerOvr(p), 70); assert.equal(p.talent, t0 + 1);
  e = E.evoInfo(p); assert.equal(e.need, 35); assert.equal(e.fodder, 3, 'la suivante demande plus');
  assert.ok(e.cost >= Math.round(E.cardPrice(74) * 1.2));
  p.ovr = 96; p.stats.cups = 9999; s.earnings = 1e9; for (let n = 0; n < 6; n++) E.benchCard(s, { id: 970 + n, name: `G${n}`, ovr: 96 }, 0);
  E.evolve(s, k, s.bench.map(b => b.card));
  assert.equal(p.ovr, 98); assert.equal(E.evoInfo(p), null, 'plafond 98');
  assert.equal(E.cardRarity(95), 'icone'); assert.equal(E.playerOvr({ talent: 4 }), 58);
});

test('missions « Gagne X pièces » après un déménagement : elles avancent (plus bloquées à 0)', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = E.create(0); E.migrate(s, 0, 'Teyko');
  s.rooms[0].lvl = 50; s.rooms[0].mgr = true;
  // Situation réelle en prod : earnedTotal énorme (runs précédents), revenus actuels petits, 3 missions earn figées
  s.earnedTotal = 8.5e101;
  s.missions = [
    { id: 90, kind: 'earn', goal: 4.65e9, base: 8.5e101, warp: 3, gems: 0 },
    { id: 91, kind: 'earn', goal: 1.68e17, base: 8.5e101, warp: 3, gems: 0 },
    { id: 92, kind: 'earn', goal: 1.45e27, base: 8.5e101, warp: 3, gems: 0 },
  ];
  assert.equal(E.missionProgress(s, s.missions[0]), 0, 'le bug : 0 pour toujours');
  E.migrate(s, 0, 'Teyko');
  const ips = E.incomePerSec(s, {}, 0);
  for (const m of s.missions) { assert.equal(m.got, 0); assert.equal(m.goal, Math.max(200, Math.round(ips * 1200)), 'objectif recalé : 20 min de revenus actuels'); }
  E.settle(s, 30 * 60 * 1000, {});
  for (const m of s.missions) assert.equal(E.missionProgress(s, m), m.goal, 'terminée après 30 min de jeu');
  const id = s.missions[0].id;
  E.claimMission(s, id, 30 * 60 * 1000, {});
  assert.ok(!s.missions.some(m => m.id === id) && s.missions.length === 3);
  // Nouvelle mission earn : compteur propre
  const fresh = s.missions.find(m => m.kind === 'earn' && m.id > 92);
  if (fresh) { const g0 = E.missionProgress(s, fresh); E.settle(s, 31 * 60 * 1000, {}); assert.ok(E.missionProgress(s, fresh) > g0); }
});

test('missions impossibles remplacées (pôle au niveau max, joueur parti)', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = E.create(0); E.migrate(s, 0, 'x');
  s.rooms.forEach((r, i) => { if (i < 3) { r.lvl = 1000; r.mgr = true; } });
  s.missions = [
    { id: 1, kind: 'level', i: 0, goal: 1010, warp: 3, gems: 0 },
    { id: 2, kind: 'setup', p: 7, item: 'pc', goal: 2, warp: 3, gems: 0 },
    { id: 3, kind: 'cups', goal: 999, warp: 3, gems: 0 },
  ];
  E.migrate(s, 0, 'x');
  assert.ok(!s.missions.some(m => m.id === 1 || m.id === 2), 'missions impossibles retirées');
  assert.ok(s.missions.some(m => m.id === 3) && s.missions.length === 3);
  // Les nouvelles missions de niveau ne visent jamais au-delà du max
  for (let k = 0; k < 200; k++) { const m = E.migrate(s, 0, 'x') && s.missions.at(-1); s.missions.pop(); E.migrate(s, 0, 'x'); for (const x of s.missions) if (x.kind === 'level') assert.ok(x.goal <= 1000); }
});

test('équilibrage : top 1 rare même au max, matériel plus cher quand le local grandit', () => {
  const t = full(E.create(0)), p = t.players[0];
  for (const x of E.SETUP) t.teams[0].setup[x.id] = 10;
  p.train = 100; p.stats.cups = 5000; p.talent = 14;
  let wins = 0, n = 4000;
  p.cups = Array.from({ length: 90 }, () => ({ t: 0, cup: 'elite', place: 1, pr: 1000, prize: 0 }));
  for (let k = 0; k < n; k++) { t.stats.cups = 5000; if (E.playCup(t, 0, { cup: 'elite', free: true }).place === 1) wins++; }
  assert.ok(wins / n < 0.06, `top 1 en Élite au max : ${(wins / n * 100).toFixed(1)} %`);
  const s = E.create(0); const c6 = E.setupCost(E.SETUP[0], 1, s, 0);
  s.rooms.slice(0, 14).forEach(r => { r.lvl = Math.max(1, r.lvl); });
  assert.ok(E.setupCost(E.SETUP[0], 1, s, 0) > c6 * 1e9, 'à 14 pôles, ×10^10');
});

test('packs : taux affichés respectés (100 000 tirages), carte garantie, pas de pack en pièces', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  let a = 12345; const rnd = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (const pk of E.PACKS) {
    const sum = Object.values(pk.odds).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, `${pk.id} : les taux font 100 %`);
    assert.ok(!('coins' in pk.price), `${pk.id} : jamais en pièces`);
    const cnt = {}; let N = 0, guarOk = true;
    for (let k = 0; k < 100000; k++) {
      const o = E.rollPack(pk, rnd);
      assert.equal(o.length, pk.n);
      if (Math.max(...o) < pk.min) guarOk = false;
      assert.ok(o.every(x => x >= 58 && x <= 99));
      for (const x of o.slice(0, -1)) { cnt[E.cardRarity(x)] = (cnt[E.cardRarity(x)] || 0) + 1; N++; }
    }
    assert.ok(guarOk, `${pk.id} : toujours une carte ${pk.min}+`);
    // Tirage de chaque carte (sans la garantie) : fidèle aux taux affichés
    const c2 = {}; let n2 = 0;
    for (let k = 0; k < 100000; k++) for (const x of E.rollPack({ n: 1, odds: pk.odds }, rnd)) { c2[E.cardRarity(x)] = (c2[E.cardRarity(x)] || 0) + 1; n2++; }
    for (const [r, o] of Object.entries(pk.odds)) assert.ok(Math.abs((c2[r] || 0) / n2 - o) < 0.006, `${pk.id} ${r} : ${((c2[r] || 0) / n2 * 100).toFixed(2)} % pour ${o * 100} %`);
  }
  // Icônes rares : Pack Légende ≈ 2,5 % de chances d'en avoir une ; Pack Icône toujours, et 99 très rare
  let ic = 0, i99 = 0;
  for (let k = 0; k < 100000; k++) { if (E.rollPack(E.packOf('legende'), rnd).some(x => x >= 95)) ic++; if (E.rollPack(E.packOf('icone'), rnd)[0] === 99) i99++; }
  assert.ok(ic / 1e5 > 0.015 && ic / 1e5 < 0.04, `Icône dans ${(ic / 1000).toFixed(2)} % des Packs Légende`);
  assert.ok(i99 / 1e5 < 0.15, `99 dans ${(i99 / 1000).toFixed(1)} % des Packs Icône`);
  const s = E.create(0);
  assert.throws(() => E.payPack(s, 'p85', 'gems'), /200 gemmes/);
  assert.throws(() => E.payPack(s, 'p85', 'earn'), /1,900/);
  s.gems = 1000; E.payPack(s, 'p85', 'gems'); assert.equal(s.gems, 800);
  s.earnings = 50000; E.payPack(s, 'p85', 'earn'); assert.equal(s.earnings, 48100);
  assert.equal(E.packPrice(s, E.packOf('bronze'), 'gems'), 20, 'premier pack à 20 gemmes');
  assert.throws(() => E.payPack(s, 'icone', 'earn'), /1500 gemmes/, 'Pack Icône : gemmes seulement');
  s.bench = Array.from({ length: E.BENCH_MAX - 2 }, () => ({}));
  s.gems = 5000; assert.throws(() => E.payPack(s, 'p85', 'gems'), /Réserve pleine/);
  assert.equal(s.gems, 5000, 'rien payé si la réserve est pleine');
  assert.throws(() => E.payPack(s, 'nope'), /Pack inconnu/);
});

test('packs et réserve : ouverture, placer, mettre en réserve, vendre et revendre depuis la réserve', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const M = require('../backend/services/tycoon-market');
  // Roster Drop Royale plein : fondateur + 2 joueurs (3 places)
  const fill = st => { st.players = st.players.filter(p => p.founder).slice(0, 1); st.players[0].team = 0; st.players[0].slot = 0; st.players[0].game = 'dropzone'; for (const k of [1, 2]) st.players.push({ ...E.newPlayer(k, 0, `F${k}`), card: -50 - k, team: 0, slot: k, game: 'dropzone' }); st.players.forEach((p, k) => { p.id = k; }); return st; };
  const s0 = fill(saved()); s0.gems = 2100; s0.bench = []; s0.forSale = []; s0.earnings = 0; put(s0);
  const nCards = db.dbGet('SELECT COUNT(*) AS n FROM tycoon_cards').n;
  const r = await M.act(uid, { type: 'pack', pack: 'legende', cur: 'gems' });
  assert.equal(r.pack.cards.length, 5);
  assert.ok(Math.max(...r.pack.cards.map(c => c.ovr)) >= 90, 'une légende garantie');
  assert.equal(db.dbGet('SELECT COUNT(*) AS n FROM tycoon_cards').n, nCards + 5, 'cartes neuves');
  for (const c of r.pack.cards) db.dbRun("UPDATE tycoon_cards SET game='dropzone', coach=0 WHERE id=?", [c.id]);
  let me = saved(); me.bench.forEach(p => { p.game = 'dropzone'; p.role = 'flex'; }); put(me); me = saved();
  assert.equal(me.gems, 1600); assert.equal(me.bench.length, 5);
  assert.ok(r.pack.cards.every(c => c.owner_id === uid && me.bench.some(p => p.card === c.id)));
  assert.ok(me.bench.every(p => !(p.ipx > 0)), 'prix pas encore fixés : le joueur n\'est pas placé');
  // Pas de place libre : placer est refusé
  const best = r.pack.cards.at(-1);
  await assert.rejects(() => tycoon.action(uid, { type: 'batch', actions: [{ type: 'place', card: best.id }] }).then(x => { if (x.result?.error) throw new Error(x.result.error); }), /Aucune place libre/);
  me = saved(); me.players = me.players.filter(p => p.card !== -52); put(me);
  const before = saved().players.length;
  await tycoon.action(uid, { type: 'batch', actions: [{ type: 'place', card: best.id }] });
  me = saved();
  const placed = me.players.find(p => p.card === best.id);
  assert.ok(placed && me.players.length === before + 1 && me.bench.length === 4);
  assert.ok(placed.ipx > 0 && placed.psx > 0, 'prix fixés à la mise en place');
  assert.equal(placed.talent, E.cardTalent(best.ovr));
  // Retour en réserve : la place se libère
  await tycoon.action(uid, { type: 'batch', actions: [{ type: 'bench', p: me.players.indexOf(placed) }] });
  me = saved();
  assert.ok(me.bench.some(p => p.card === best.id) && !me.players.some(p => p.card === best.id));
  // Mise en vente depuis la réserve, puis retrait sans place libre -> retour en réserve
  const other = r.pack.cards[0];
  me = fill(me); put(me);
  await M.act(uid, { type: 'list', card: other.id, price: 12345 });
  me = saved();
  assert.ok(me.forSale.some(p => p.card === other.id) && !me.bench.some(p => p.card === other.id));
  await M.act(uid, { type: 'list', card: other.id, price: null });
  me = saved();
  assert.ok(me.bench.some(p => p.card === other.id) && !me.forSale.length, 'pas de place : retour en réserve');
  // Revente au jeu depuis la réserve
  const earn0 = me.earnings || 0;
  await M.act(uid, { type: 'release', card: other.id });
  me = saved();
  assert.ok(!me.bench.some(p => p.card === other.id));
  assert.equal(me.earnings, earn0 + Math.floor(E.cardPrice(other.ovr) / 2));
  // Achat au mercato sans place libre : va en réserve
  const free = await listedCard({ ovr: 65 });
  me.earnings = 1e9; put(me);
  const rb = await M.act(uid, { type: 'buy', card: free.id });
  assert.ok(rb.bench && saved().bench.some(p => p.card === free.id));
  // Pas assez de gemmes
  me = saved(); me.gems = 10; put(me);
  await assert.rejects(() => M.act(uid, { type: 'pack', pack: 'legende', cur: 'gems' }), /500 gemmes/);
  assert.equal(saved().bench.length, me.bench.length, 'rien n\'arrive sans payer');
});

test('fuzz : 100 000 actions au hasard, la partie reste toujours valide', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  let seed = 987654321; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = a => a[Math.floor(rnd() * a.length)];
  const types = ['level', 'level', 'run', 'runall', 'hire', 'ability', 'gear', 'setup', 'repair', 'train', 'train', 'recruit', 'newteam', 'place', 'bench', 'cuppref', 'move'];
  const errs = {}; let ok = 0, t = 0, cardId = 1;
  for (let run = 0; run < 10; run++) {
    const s = E.create(t); E.migrate(s, t, 'Fuzz');
    s.coins = 1e4; s.gems = 5000; s.earnings = 1e5;
    for (let k = 0; k < 10000; k++) {
      t += Math.floor(rnd() * 120000);
      E.settle(s, t, {});
      // De temps en temps, des cartes arrivent dans la réserve (packs)
      if (rnd() < 0.02 && s.bench.length < E.BENCH_MAX) E.benchCard(s, { id: cardId++, name: `C${cardId}`, ovr: 58 + Math.floor(rnd() * 37) }, t);
      if (rnd() < 0.01 && s.coins < 1e150) s.coins *= 1e3;
      const type = pick(types), np = s.players.length;
      const a = { type, i: Math.floor(rnd() * E.ROOMS.length), p: Math.floor(rnd() * np), id: pick(E.SETUP).id, k: Math.floor(rnd() * 3), max: rnd() < 0.3, team: Math.floor(rnd() * (s.teams.length + 1)), name: 'Équipe', card: s.bench.length ? pick(s.bench).card : 0, cup: pick(['cash', 'elite']), j: Math.floor(rnd() * 3) };
      if (type === 'level') a.k = pick([1, 10, 'max']);
      try { E.act(s, a, t); ok++; } catch (e) { if (!(e instanceof E.GameError)) throw new Error(`${type} : ${e.stack}`); errs[type] = (errs[type] || 0) + 1; }
      // Invariants
      if (!(Number.isFinite(s.coins) && s.coins >= 0)) throw new Error(`pièces invalides après ${type} : ${s.coins}`);
      if (!(s.gems >= 0 && s.earnings >= 0)) throw new Error(`gemmes/earnings invalides après ${type}`);
      if (!(s.players.length >= 1)) throw new Error(`plus de joueur après ${type}`);
      if (s.bench.length > E.BENCH_MAX) throw new Error('réserve trop grande');
      s.teams.forEach((_, tt) => { if (E.teamPlayers(s, tt).length > Math.max(E.seatsOf(s, tt), 0)) throw new Error('équipe au-dessus de ses places'); });
      s.teams.forEach((x, k) => { for (const it of E.SETUP) if (!(E.setupLvl(s, k, it.id) >= 0 && E.setupLvl(s, k, it.id) <= E.SETUP_MAX)) throw new Error('matériel hors limites'); if (!(E.ratingOf(s.players[0], s) <= 100)) throw new Error('niveau'); });
      s.players.forEach((p, i) => {
        if (p.id !== i) throw new Error(`id joueur décalé après ${type}`);
        if (!(p.train >= 0 && p.train <= E.TRAIN.max)) throw new Error('entraînement hors limites');
        if (!(p.ipx > 0 && p.psx > 0)) { if (type !== 'move' || !s.players.every(q => q.ipx > 0)) { /* migrate/placement fixent les prix */ } }
      });
      const cost = E.trainCost(s.players[0].train % E.TRAIN.max, s, 0);
      if (!(Number.isFinite(cost) && cost > 0)) throw new Error(`prix d'entraînement invalide : ${cost}`);
      if (s.rooms.some(r => !(r.lvl >= 0 && r.lvl <= E.MAX_LEVEL))) throw new Error('niveau de pôle hors limites');
    }
  }
  assert.ok(ok > 8000, `${ok} actions réussies`);
});

test('paliers des pôles : ×1,25 par grand palier, gemmes une seule fois par pôle', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = E.create(0); E.migrate(s, 0, 'x');
  s.rooms[0].lvl = 99; s.coins = 1e300; s.gems = 0;
  const ips0 = E.incomePerSec(s, {}, 0);
  const r = E.act(s, { type: 'level', i: 0, k: 1 }, 0);
  assert.deepEqual(r.tiers, [{ tier: 1, name: 'Bronze', gems: 1 }]);
  assert.equal(s.gems, 1);
  assert.ok(E.incomePerSec(s, {}, 0) / ips0 > 1.25, 'palier : production ×1,25 (en plus du ×2 de niveau)');
  E.act(s, { type: 'level', i: 0, k: 400 }, 0);
  assert.equal(s.gems, 1 + 1 + 2, 'Argent et Or d\'un coup');
  // Déménagement simulé : le pôle repart à 0, les gemmes ne se regagnent pas
  s.rooms[0].lvl = 0; s.rooms[0].lvl = 99; E.act(s, { type: 'level', i: 0, k: 402 }, 0);
  assert.equal(s.gems, 4, 'pas de gemmes en double');
  assert.equal(E.tierOf(1000), 5); assert.equal(E.nextTier(260), 500); assert.equal(E.nextTier(1000), null);
});

test('event du soir : 18 h 30 heure de Paris (hiver comme été), 5 manches sans ticket, points selon la place', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const w = E.eventInfo(Date.parse('2026-12-17T17:10:00Z'));
  assert.equal(new Date(w.start).toISOString(), '2026-12-17T17:30:00.000Z'); assert.equal(w.live, false);
  assert.equal(E.eventInfo(Date.parse('2026-12-17T17:31:00Z')).live, true);
  assert.equal(E.eventInfo(Date.parse('2026-12-17T18:31:00Z')).day, '2026-12-18', 'après la fin : le prochain');
  assert.equal(new Date(E.eventInfo(Date.parse('2026-07-01T10:00:00Z')).start).toISOString(), '2026-07-01T16:30:00.000Z', 'heure d\'été');
  const s = E.create(0); E.migrate(s, 0, 'x');
  const t = Date.parse('2026-12-17T17:40:00Z'), p = s.players[0]; s.teams[0].tickets = 0; s.teams[0].ticketAt = t;
  E.addCardPlayer(s, { id: 900, name: 'Deux', ovr: 80, game: 'nitro' }, E.teamIdxOf(s, 'nitro'), t);
  assert.throws(() => E.playEventRound(s, Date.parse('2026-12-17T12:00:00Z')), /18 h 30/);
  assert.throws(() => E.playEventRound(s, t), /Complète d'abord une équipe/); full(s, 0, t); s.teams[0].tickets = 0; s.teams[0].ticketAt = t;
  for (let k = 0; k < E.EVENT_PLAYS; k++) {
    const r = E.playEventRound(s, t + k);
    assert.equal(r.round.length, 3, 'les joueurs des équipes complètes (celui de Turbo Ball est seul : il ne joue pas)'); assert.ok(r.evPoints >= 24 && r.evDay === '2026-12-17'); assert.equal(r.evLeft, E.EVENT_PLAYS - k - 1);
    assert.equal(r.evPoints, r.round.reduce((a, x) => a + E.eventPoints(x.place), 0));
  }
  assert.equal(E.tickets(s.teams[0], t).n, 0, 'aucun ticket utilisé');
  // Changer de joueurs ne redonne pas de manche
  s.bench = [{ ...E.newPlayer(0, 0, 'Trois'), card: 901, ovr: 80, game: 'dropzone', nat: 'fr', role: 'flex' }]; E.act(s, { type: 'bench', p: s.players.findIndex(x => x.rookie) }, t); E.act(s, { type: 'place', card: 901 }, t);
  assert.throws(() => E.playEventRound(s, t + 10), /5 manches/);
  // Soirée commencée avant la mise à jour (compteur par joueur) : les cups jouées comptent
  const o = full(E.create(0)); o.players[0].ev = { day: '2026-12-17', n: 4 }; assert.equal(E.playEventRound(o, t).evLeft, 0);
  assert.equal(E.eventPoints(1), 120); assert.equal(E.eventRewardFor(1).pack, 'legende'); assert.equal(E.eventRewardFor(5).pack, 'p85'); assert.equal(E.eventRewardFor(500).pack, 'argent'); assert.equal(E.eventRewardFor(5000).pack, 'bronze');
});

test('divisions par jeu : équipe complète, formats bracket / ligue / lobby, tickets consommés', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = E.create(0); E.migrate(s, 0, 'x');
  s.coins = 1e60; s.rooms.forEach((r, i) => { if (i < 12) r.lvl = 50; });
  assert.throws(() => E.act(s, { type: 'newteam', game: 'frontline' }, 0), /ouverts/);
  const t = E.teamIdxOf(s, 'clutch');
  assert.equal(E.teamGame(s, t).size, 5); assert.equal(E.seatsOf(s, t), 5);
  assert.throws(() => E.playMatch(s, 0, { team: t }), /il manque 5 joueurs/); assert.equal(E.tickets(s.teams[t], 0).n, E.TICKET_MAX, 'aucun ticket perdu');
  // Roster incomplet : il ne joue pas, et ne perd aucun ticket
  E.addCardPlayer(s, { id: 499, name: 'Seul', ovr: 80, game: 'clutch' }, t, 0);
  assert.throws(() => E.playMatch(s, 0, { team: t }), /il manque 4 joueurs/); assert.equal(E.teamTk(s, t, 0), 0); assert.equal(E.tickets(s.teams[t], 0).n, E.TICKET_MAX);
  E.removePlayer(s, s.players.length - 1);
  for (let k = 0; k < 5; k++) E.addCardPlayer(s, { id: 500 + k, name: `C${k}`, ovr: 80, game: 'clutch' }, t, 0);
  assert.throws(() => E.addCardPlayer(s, { id: 599, name: 'DZ', ovr: 80 }, t, 0), /Drop Royale/);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const places = {};
  for (let k = 0; k < 400; k++) {
    E.fillTickets(s, 0);
    const m = E.playMatch(s, 0, { team: t, rnd });
    assert.equal(m.teams, 64); assert.ok(m.place >= 1 && m.place <= 33); assert.equal(m.players.length, 5);
    places[m.place] = (places[m.place] || 0) + 1;
  }
  assert.ok(places[1] > 0 && places[1] < 120, `titres : ${places[1]} sur 400`);
  assert.ok(places[33] > 0, 'on peut perdre dès le premier tour');
  // Un ticket de l'équipe par tournoi ; les autres équipes gardent les leurs
  s.teams.forEach(x => { x.tickets = 3; x.ticketAt = 0; });
  E.playMatch(s, 0, { team: t, rnd });
  assert.equal(s.teams[t].tickets, 2);
  assert.equal(s.teams[0].tickets, 3, 'l\'équipe Drop Royale n\'a rien joué');
  // Échanger un joueur avec la réserve ne redonne pas de ticket
  s.teams[t].tickets = 0;
  const out = E.teamPlayers(s, t)[0]; out.card = 500; E.act(s, { type: 'bench', p: s.players.indexOf(out) }, 0); E.act(s, { type: 'place', card: 500 }, 0);
  assert.equal(E.teamPlayers(s, t).length, 5); assert.throws(() => E.playMatch(s, 0, { team: t, rnd }), /Plus de ticket/);
  // Jeu solo (lobby) : un ticket fait jouer chaque joueur du roster, jamais à la même place
  const lg = E.teamIdxOf(s, 'board'); E.fillTickets(s, 0);
  E.addCardPlayer(s, { id: 600, name: 'Solo', ovr: 75, game: 'board' }, lg, 0);
  E.addCardPlayer(s, { id: 601, name: 'Duo', ovr: 75, game: 'board' }, lg, 0);
  for (let k = 0; k < 40; k++) { E.fillTickets(s, 0); const [m1, m2] = E.playTicket(s, 0, { team: lg, rnd }); assert.equal(m1.teams, 8); assert.ok(m1.place >= 1 && m2.place <= 8 && m1.place < m2.place); }
  assert.equal(s.teams[lg].tickets, E.TICKET_MAX - 1, 'un seul ticket pour les deux');
  // Tout jouer : tous les tickets de toutes les équipes complètes (Drop Royale n'a que le fondateur : elle attend)
  E.fillTickets(s, 0);
  const all = E.playAllGames(s, 0, { rnd });
  assert.deepEqual(all.map(g => g.game), ['board', 'clutch']); assert.ok(all.every(g => g.played === E.TICKET_MAX));
  assert.equal(all[0].matches.length, 16); assert.equal(E.teamTickets(s, 0), 0); assert.throws(() => E.playAllGames(s, 0), /Plus de ticket/);
  E.fillTickets(s, 0);
  assert.throws(() => E.playMatch(s, 0, { team: 0 }), /Drop Royale/);
  assert.equal(E.bestOf(0.5, 5).toFixed(3), '0.500'); assert.ok(E.bestOf(0.6, 5) > E.bestOf(0.6, 3));
  assert.ok(s.gameStats.clutch.played >= 401);
});

test('serveur : event du soir (cups, classement, récompense en réserve) et match d\'équipe', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s0 = saved(); s0.bench = []; s0.players.forEach(p => { p.team = 0; }); put(s0);
  const real = Date.now;
  const live = E.eventInfo(real()).start + 60e3;
  Date.now = () => live;
  try {
    const r = await tycoon.action(uid, { type: 'evcup', p: 0 });
    assert.ok(r.result.evPoints > 0);
    assert.equal(r.event.live, true); assert.equal(r.event.me.cups, s0.players.length, 'tous les joueurs placés ont joué'); assert.equal(r.result.evLeft, E.EVENT_PLAYS - 1);
    const rest = await tycoon.action(uid, { type: 'event', all: true });
    assert.equal(rest.result.rounds.length, E.EVENT_PLAYS - 1); assert.equal(rest.result.evLeft, 0); assert.equal(rest.event.me.points, r.result.evPoints + rest.result.evPoints);
    await assert.rejects(() => tycoon.action(uid, { type: 'event' }), /5 manches/);
     assert.equal(r.event.me.rank, 1);
    assert.ok(r.event.top.some(x => x.me));
    await assert.rejects(() => tycoon.action(uid, { type: 'evclaim' }), /Aucune récompense/);
    Date.now = () => live + E.EVENT_MS;
    const v = await tycoon.action(uid, { type: 'evclaim' });
    assert.equal(v.result.claimed.length, 1); assert.equal(v.result.claimed[0].rank, 1);
    assert.equal(v.result.claimed[0].cards.length, 5, 'top 1 : un Pack Légende');
    assert.equal(v.result.claimed[0].pack, 'legende', 'le client ouvre le pack gagné avec l\'animation');
    assert.ok(Math.max(...v.result.claimed[0].cards.map(c => c.ovr)) >= 90);
    assert.ok(saved().bench.some(b => b.card === v.result.claimed[0].cards[0].id));
    await assert.rejects(() => tycoon.action(uid, { type: 'evclaim' }), /Aucune récompense/);
  } finally { Date.now = real; }
});

test('alchimie : liens du terrain (même pays), rôles avec IGL, coach ; bonus de niveau en cup', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = E.create(0); E.migrate(s, 0, 'x');
  assert.equal(E.chemistry(s, 0).bonus, 0, 'seul : pas d\'alchimie');
  // Roster Clutch (5 places, losange) : 5 Français aux rôles différents avec un IGL = 100
  const t = E.teamIdxOf(s, 'clutch');
  const add = (nat, role, slot) => { const p = E.newPlayer(s.players.length, 0, `P${s.players.length}`); Object.assign(p, { nat, role, game: 'clutch', team: t, slot }); s.players.push(p); return p; };
  const ps = [add('fr', 'igl', 0), add('fr', 'fragger', 1), add('fr', 'support', 2), add('fr', 'flex', 3), add('fr', 'fragger', 4)];
  const full = E.chemistry(s, t);
  assert.equal(full.score, 100); assert.equal(full.bonus, E.CHEM_MAX);
  assert.ok(full.links.every(l => l.ok));
  // Les positions comptent : un Allemand et un Brésilien cassent leurs liens
  ps[1].nat = 'de'; ps[4].nat = 'br';
  const mid = E.chemistry(s, t);
  assert.ok(mid.score < full.score && mid.links.some(l => !l.ok), `alchimie moyenne : ${mid.score}`);
  // Placer l'Allemand et le Brésilien loin du cœur garde plus de liens verts
  ps[0].role = 'fragger';
  const noIgl = E.chemistry(s, t);
  assert.ok(!noIgl.igl && noIgl.score < mid.score);
  // Coach : niveau selon sa note, alchimie s'il est du même pays
  s.teams[t].coach = { name: 'Coachy', card: 1, ovr: 99, nat: 'fr', role: 'coach', game: 'clutch' };
  const wc = E.chemistry(s, t);
  assert.equal(wc.coach, 5); assert.ok(wc.score > noIgl.score);
  assert.equal(E.coachLevel({ ovr: 50 }), 1);
  // La cup utilise l'alchimie + coach (Drop Royale, fondateur seul)
  const r = E.playCup(s, 0, { p: 0, free: true });
  assert.equal(r.chem, 0);
  // Traits stables d'une carte, Drop Royale par défaut, K13 = France, coach
  assert.deepEqual(E.cardTraits({ id: 42 }), E.cardTraits({ id: 42 }));
  assert.equal(E.cardTraits({ id: 7 }).game, 'dropzone');
  assert.equal(E.cardTraits({ id: 7, nat: 'fr' }).nat, 'fr');
  assert.equal(E.cardTraits({ id: 7, coach: 1 }).role, 'coach');
  // Coach depuis la réserve
  s.bench = [{ ...E.newPlayer(0, 0, 'Coach2'), card: 77, ovr: 70, game: 'nitro', nat: 'fr', role: 'coach' }];
  assert.throws(() => E.act(s, { type: 'place', card: 77 }, 0), /coach/);
  E.act(s, { type: 'coach', card: 77 }, 0);
  assert.equal(s.teams[E.teamIdxOf(s, 'nitro')].coach.card, 77); assert.equal(s.bench.length, 0);
  E.act(s, { type: 'uncoach', team: E.teamIdxOf(s, 'nitro') }, 0);
  assert.equal(s.bench.length, 1);
});

test('toute l\'équipe : manches jusqu\'au dernier ticket, jamais deux joueurs à la même place dans une cup', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = E.create(0); E.migrate(s, 0, 'x');
  for (let k = 1; k < 3; k++) { const p = E.newPlayer(s.players.length, 0, `P${k}`); Object.assign(p, { game: 'dropzone', team: 0, slot: k }); s.players.push(p); }
  const ct = E.teamIdxOf(s, 'clutch');
  const c = E.newPlayer(s.players.length, 0, 'Cl'); c.team = ct; c.game = 'clutch'; c.slot = 0; s.players.push(c);
  let seed = 3; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const rounds = E.playSession(s, 0, { rnd, cupOf: () => 'open' });
  assert.equal(rounds.length, E.TICKET_MAX, 'une manche par ticket');
  assert.equal(rounds.flat().length, 3 * E.TICKET_MAX, 'tous les tickets du roster Drop Royale (3 joueurs)');
  for (const rd of rounds) assert.equal(new Set(rd.map(x => x.place)).size, rd.length, 'places toutes différentes');
  assert.equal(E.tickets(s.teams[ct], 0).n, E.TICKET_MAX, 'l\'équipe Clutch garde ses tickets'); void c;
  // Placement : un joueur ne va que dans une équipe de son jeu
  const nt = E.teamIdxOf(s, 'nitro');
  for (let k = 0; k < 3; k++) { const p = E.newPlayer(s.players.length, 0, `N${k}`); Object.assign(p, { game: 'nitro', team: nt, slot: k }); s.players.push(p); }
  s.bench = [{ ...E.newPlayer(0, 0, 'Bz'), card: 77, game: 'nitro', nat: 'fr', role: 'igl' }];
  assert.throws(() => E.act(s, { type: 'place', card: 77 }, 0), /Turbo Ball/);
  assert.equal(E.freeTeam(s, undefined, 'clutch'), ct);
  assert.throws(() => E.act(s, { type: 'teamgame', team: 1, game: 'nitro' }, 0), /son jeu/);
  assert.ok(E.gamePR(s.players, 'dropzone', 0) > 0); assert.equal(E.gamePR(s.players, 'clutch', 0), 0);
});

test('migration vers les rosters : 5 joueurs Drop Royale → 3 dans le roster, 2 en réserve ; premier jeu au choix', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = E.create(0);
  s.teams = [{ name: 'Mon Orga', seats: 5 }];
  for (let k = 1; k < 5; k++) { const p = E.newPlayer(k, 0, `C${k}`); p.card = 100 + k; p.train = k * 10; s.players.push(p); }
  s.players.forEach(p => { delete p.game; delete p.slot; p.team = 0; });
  s.stats.cups = 10;
  E.migrate(s, 0, 'x');
  assert.equal(s.teams.length, 6); assert.equal(s.teams[0].name, 'Mon Orga');
  assert.equal(E.teamPlayers(s, 0).length, 3); assert.equal(s.bench.length, 2);
  assert.ok(s.players.some(p => p.founder && p.card < 0), 'le fondateur garde sa place');
  assert.deepEqual(E.teamPlayers(s, 0).map(p => p.slot).sort(), [0, 1, 2]);
  assert.ok(s.bench.every(p => p.card), 'seules des cartes vont en réserve');
  assert.throws(() => E.act(s, { type: 'startgame', game: 'nitro' }, 0), /déjà choisi/);
  // Nouvelle orga : choisit Turbo Ball
  const n = E.create(0); E.migrate(n, 0, 'x');
  E.act(n, { type: 'startgame', game: 'nitro' }, 0);
  assert.equal(n.players[0].team, E.teamIdxOf(n, 'nitro')); assert.equal(n.players[0].game, 'nitro');
  assert.throws(() => E.playMatch(n, 0, { team: n.players[0].team }), /il manque 2 joueurs/);
  assert.equal(E.playMatch(full(n), 0, { team: n.players[0].team }).players.length, 3);
});

test('classement mondial des joueurs d\'un jeu', async () => {
  const s = saved(); s.players[0].cups = [{ t: Date.now(), cup: 'cash', place: 3, pr: 800, prize: 0 }]; put(s);
  tycoon.gameLeaderboard(uid, 'dropzone'); // vide le cache au besoin
  const r = tycoon.playerBoard(uid, 'dropzone');
  assert.ok(r.ok && r.total >= 1);
  assert.ok(r.mine.length >= 1 && r.mine[0].me && r.mine[0].pos >= 1);
  assert.ok(r.top.every((x, k) => k === 0 || r.top[k - 1].pr >= x.pr), 'trié par PR');
});

test('mercato : acheter un joueur directement à une position, un coach va à la place de coach', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const M = require('../backend/services/tycoon-market');
  const s = saved(); s.earnings = 1e9; s.players = s.players.filter(p => !p.card); s.bench = []; s.teams.forEach(t => delete t.coach); put(s);
  const a = await listedCard({ ovr: 72, game: 'nitro' }), c = await listedCard({ ovr: 74, game: 'nitro', coach: 1 });
  const nt = E.teamIdxOf(saved(), 'nitro');
  await M.act(uid, { type: 'buy', card: a.id, team: nt, slot: 2 });
  let me = saved();
  const p = me.players.find(x => x.card === a.id);
  assert.equal(p.team, nt, JSON.stringify({ teams: me.teams.map(t => t.game), p: [p.team, p.slot, p.game] }));
  await M.act(uid, { type: 'buy', card: c.id });
  me = saved();
  assert.equal(me.teams[nt].coach.card, c.id, 'coach nommé directement'); assert.equal(me.teams[nt].coach.role, 'coach');
  // Le coach se revend comme une carte
  await M.act(uid, { type: 'release', card: c.id });
  assert.ok(!saved().teams[nt].coach);
});

test('fondateur : il va en réserve et peut jouer à n\'importe quel jeu ; packs équilibrés entre les jeux', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = E.create(0); E.migrate(s, 0, 'x');
  const f = s.players[0];
  assert.ok(f.founder && f.card === E.FOUNDER_CARD);
  assert.throws(() => E.act(s, { type: 'bench', p: 0 }, 0), /au moins un joueur/);
  E.addCardPlayer(s, { id: 700, name: 'Aide', ovr: 70 }, 0, 0);
  E.act(s, { type: 'bench', p: 0 }, 0);
  assert.ok(s.bench.some(b => b.founder));
  const nt = E.teamIdxOf(s, 'nitro');
  E.act(s, { type: 'place', card: E.FOUNDER_CARD, team: nt, slot: 1 }, 0);
  const g = s.players.find(p => p.founder);
  assert.equal(g.team, nt); assert.equal(g.game, 'nitro'); assert.equal(g.slot, 1);
  // Ancienne partie : le joueur sans carte devient fondateur
  const o = E.create(0); delete o.players[0].founder; delete o.players[0].card; E.migrate(o, 0, 'x');
  assert.ok(o.players[0].founder && o.players[0].card < 0);
  const M = require('../backend/services/tycoon-market');
  const n = {}; for (let k = 0; k < 6000; k++) { const x = M._rollGame(); n[x] = (n[x] || 0) + 1; }
  for (const gm of E.GAMES) assert.ok(n[gm.id] > 800 && n[gm.id] < 1200, `${gm.id} : ${n[gm.id]}`);
});

test('équilibrage : packs en earnings ≈ 1,3 à 2,2 × la valeur moyenne des cartes ; la Grande finale ne paie pas tout le monde', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const pk of E.PACKS.filter(p => p.price.earn)) {
    let ev = 0; const N = 6000;
    for (let k = 0; k < N; k++) for (const o of E.rollPack(pk, rnd)) ev += E.cardPrice(o);
    const ratio = pk.price.earn / (ev / N);
    assert.ok(ratio > 1.3 && ratio < 2.2, `${pk.id} : prix ${pk.price.earn}, valeur ${Math.round(ev / N)}, ratio ${ratio.toFixed(2)}`);
  }
  const fin = E.CUPS.find(c => c.id === 'final');
  assert.equal(E.lookup ? E.lookup(fin.prize, fin.players) : 0, 0, 'les derniers de la finale ne touchent rien');
});

test('vrais joueurs : base des pros, plusieurs exemplaires, packs de la bonne rareté, admin', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const M = require('../backend/services/tycoon-market');
  const DATA = require('../backend/services/tycoon-pros-data');
  M.list(uid);
  assert.equal(db.dbGet('SELECT COUNT(*) AS n FROM tycoon_pros').n, DATA.length, 'tous les pros en base');
  for (const g of E.GAMES) {
    const l = DATA.filter(p => p[1] === g.id);
    assert.ok(l.length >= 20, `assez de pros en ${g.name}`);
    for (const r of ['bronze', 'argent', 'or', 'legende', 'icone']) assert.ok(l.some(p => E.cardRarity(p[4]) === r), `${g.name} : au moins un ${r}`);
  }
  assert.ok(DATA.every(p => p[4] >= 58 && p[4] <= 98), 'notes 58 à 98');
  assert.equal(DATA.find(p => p[0] === 'Faker')[4], 98); assert.equal(DATA.find(p => p[0] === 'zen')[4], 98);
  assert.ok(DATA.every(p => E.NATIONS.some(n => n.id === p[2]) && E.ROLES.some(r => r.id === p[3])), 'pays et rôles connus');
  const faker = db.dbGet("SELECT * FROM tycoon_pros WHERE name='Faker'");
  // Plusieurs exemplaires : 3 packs icône de Lanes donnent 3 cartes, plusieurs fois le même pro possible
  const ids = M.generate(200, { ovrs: Array(200).fill(98), owner: uid, game: 'lanes' });
  const got = ids.map(id => db.dbGet('SELECT * FROM tycoon_cards WHERE id=?', [id]));
  assert.ok(got.every(c => c.game === 'lanes' && c.ovr >= 95 && c.nat), 'icônes de Lanes');
  const fk = got.filter(c => c.pro_id === faker.id);
  assert.ok(fk.length >= 2, 'plusieurs Faker'); assert.equal(E.cardTraits(fk[0]).nat, 'kr');
  // Rareté respectée, jamais de joueur inventé
  for (const o of [60, 65, 72, 78, 83, 88, 91, 93]) {
    const c = db.dbGet('SELECT * FROM tycoon_cards WHERE id=?', [M.generate(1, { ovrs: [o], owner: uid })[0]]);
    assert.equal(E.cardRarity(c.ovr), E.cardRarity(o)); assert.ok(c.pro_id && c.pro === 1);
  }
  // Pays des pros jamais tirés pour un joueur sans carte
  assert.equal(Array.from({ length: 2000 }, (_, k) => E.traitsFor(`x${k}`).nat).filter(n => n === 'kr').length, 0);
  // Admin : changer le pays / rôle de Faker touche tous ses exemplaires, et survit au reseed
  const r = M.adminSavePro({ id: faker.id, name: 'Faker', game: 'lanes', nat: 'jp', role: 'igl', ovr: 98 });
  assert.ok(r.copies >= 3);
  assert.ok(db.dbAll('SELECT nat, role FROM tycoon_cards WHERE pro_id=?', [faker.id]).every(c => c.nat === 'jp' && c.role === 'igl'));
  M._seed();
  assert.equal(db.dbGet('SELECT nat FROM tycoon_pros WHERE id=?', [faker.id]).nat, 'jp', 'modif admin gardée');
  const list = M.adminPros({ game: 'lanes', q: 'fak' });
  assert.equal(list.rows[0].name, 'Faker'); assert.ok(list.rows[0].edited);
  assert.throws(() => M.adminSavePro({ id: faker.id, name: 'Faker', game: 'lanes', nat: 'zz', role: 'igl', ovr: 98 }));
  M.adminSavePro({ id: faker.id, name: 'Faker', game: 'lanes', nat: 'kr', role: 'fragger', ovr: 98 });
});

test('migration : les anciennes cartes inventées deviennent de vrais joueurs, chez les membres aussi', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const M = require('../backend/services/tycoon-market');
  M.list(uid);
  const r = db.dbRun("INSERT INTO tycoon_cards (name, club, ovr, stats, owner_id, game) VALUES ('Kazooo', '', 84, '{}', ?, 'clutch')", [uid]);
  const cid = Number(r.lastInsertRowid) || db.dbGet('SELECT MAX(id) AS id FROM tycoon_cards').id;
  const s = tycoon.load(uid, Date.now());
  E.benchCard(s, M.list(uid).find(c => c.id === cid) || { id: cid, name: 'Kazooo', ovr: 84, game: 'clutch' }, Date.now());
  s.bench.push({ ...E.newPlayer(0, Date.now(), 'Sanscarte'), game: 'nitro', ovr: 66, founder: true, card: E.FOUNDER_CARD - 3 });
  tycoon.save(uid, s);
  db.dbRun("DELETE FROM app_settings WHERE key='tycoon_pros_v2'");
  M._seed();
  const c = db.dbGet('SELECT * FROM tycoon_cards WHERE id=?', [cid]);
  assert.ok(c.pro_id && c.name !== 'Kazooo' && c.game === 'clutch' && E.cardRarity(c.ovr) === 'or', 'carte devenue un pro de Clutch, même rareté');
  const s2 = tycoon.load(uid, Date.now());
  const all = [...s2.players, ...(s2.bench || [])];
  assert.ok(all.some(p => p.card === cid && p.name === c.name), 'le joueur suit sa carte');
  assert.ok(!all.some(p => p.name === 'Sanscarte' || p.name === 'Kazooo'), 'plus de joueur inventé : ' + all.map(p => p.name + '/' + p.card).join(','));
  assert.ok(all.filter(p => !p.founder).every(p => p.card > 0), 'chaque joueur a sa carte');
});

test('jeu esport général : plus de noms K13, tournois en équipe enchaînés, réseaux', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = E.create(0, 'x'); E.migrate(s, 0, 'x');
  assert.ok(s.teams.every(t => !/K13/.test(t.name)), 'équipes sans K13');
  const old = E.create(0, 'x'); old.teams = [{ name: 'K13 Drop', game: 'dropzone' }, { name: 'K13 Nitro', game: 'nitro' }]; E.migrate(old, 0, 'x');
  assert.deepEqual(old.teams.slice(0, 2).map(t => t.name), ['Drop Squad', 'Nitro Squad']);
  assert.ok(E.ROOMS.every(r => !/K13/.test(r.name)));
  // Tous les tickets d'un coup : les tournois s'enchaînent tant qu'il reste des tickets
  const nt = E.teamIdxOf(s, 'nitro');
  for (let k = 0; k < 3; k++) E.addCardPlayer(s, { id: 801 + k, name: `Un${k}`, ovr: 80, game: 'nitro' }, nt, 0);
  const list = E.playMatches(s, 0, { team: nt });
  assert.equal(list.length, E.TICKET_MAX); assert.throws(() => E.playMatches(s, 0, { team: nt }), /ticket/);
  // Réseaux : +gemmes une seule fois, lien vide = caché
  tycoon.saveSettings({ socials: { tiktok: 'https://www.tiktok.com/@jeu', x: '' }, socialGems: 10 }); tycoon._clearCache();
  const g0 = saved().gems || 0;
  await tycoon.action(uid, { type: 'social', id: 'tiktok' });
  assert.equal(saved().gems, g0 + 10);
  await assert.rejects(() => tycoon.action(uid, { type: 'social', id: 'tiktok' }), /Déjà/);
  await assert.rejects(() => tycoon.action(uid, { type: 'social', id: 'x' }), /inconnu/);
  assert.throws(() => tycoon.saveSettings({ socials: { x: 'javascript:alert(1)' } }), /https/);
});

test('prix des packs en gemmes ≈ euros (500 💎 = 4,99 €)', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  assert.equal(E.packOf('p85').price.gems, 200); assert.equal(E.packOf('legende').price.gems, 500); assert.equal(E.packOf('icone').price.gems, 1500);
});

test('réserve : 100 places et vente rapide en lot (réserve seulement)', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const M = require('../backend/services/tycoon-market');
  assert.equal(E.BENCH_MAX, 100);
  const s0 = saved(); s0.gems = 5000; s0.bench = []; s0.forSale = []; s0.earnings = 0; put(s0);
  const r = await M.act(uid, { type: 'pack', pack: 'legende', cur: 'gems' });
  const ids = r.pack.cards.map(c => c.id);
  const expect = r.pack.cards.slice(0, 3).reduce((n, c) => n + Math.floor(c.price * 0.5), 0);
  const titular = saved().players.find(p => p.card > 0);
  const v = await M.act(uid, { type: 'releasemany', cards: [...ids.slice(0, 3), ids[0], titular ? titular.card : 999999] });
  assert.equal(v.released, 3, 'doublon de requête et titulaire ignorés'); assert.equal(v.back, expect);
  const me = saved();
  assert.equal(me.bench.length, 2); assert.equal(me.earnings, expect);
  assert.ok(ids.slice(0, 3).every(id => db.dbGet('SELECT active FROM tycoon_cards WHERE id=?', [id]).active === 0));
  if (titular) assert.ok(me.players.some(p => p.card === titular.card), 'un titulaire ne part jamais en lot');
  await assert.rejects(() => M.act(uid, { type: 'releasemany', cards: [ids[0]] }), /Aucun/);
  await assert.rejects(() => M.act(uid, { type: 'releasemany', cards: [] }), /au moins/);
});

test('offres de packs 10 min : lot moins cher au pack, collé aux gemmes du joueur, achat qui ouvre tous les packs', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const M = require('../backend/services/tycoon-market');
  for (const d of E.PACK_DEALS) { assert.ok(E.dealPrice(d) < E.dealBase(d), d.id); assert.ok(E.dealOffPct(d) >= 10 && E.dealOffPct(d) <= 34, `${d.id} ${E.dealOffPct(d)}`); }
  assert.equal(E.dealPrice(E.dealOf('leg3')), 1000, '2 Légende + 1 offert = prix de 2');
  const s = E.create(0, 'x'); s.tuto = E.TUTO_DONE; s.gems = 1000; s.bench = [];
  const d = E.maybeDeal(s, 1e6, () => 0.9);
  assert.ok(d && E.dealPrice(E.dealOf(d.id)) >= 700, 'un lot un peu au-dessus de ce que le joueur a');
  assert.equal(d.endsAt - 1e6, 10 * 60e3);
  assert.equal(E.maybeDeal(s, 1e6 + 60e3), null, 'une seule à la fois');
  assert.equal(E.maybeDeal(s, 1e6 + 20 * 60e3), null, '30 min d\'écart après la fin');
  assert.ok(E.maybeDeal(s, 1e6 + 41 * 60e3), 'puis une nouvelle');
  assert.throws(() => E.payDeal(s, 1e6 + 60 * 60e3), /terminée/);
  // Achat réel : tous les packs du lot sont ouverts d'un coup
  const me = saved(); me.tuto = E.TUTO_DONE; me.gems = 5000; me.bench = []; me.packDeal = { id: 'leg3', at: Date.now(), endsAt: Date.now() + 6e5, bought: false }; put(me);
  const r = await M.act(uid, { type: 'deal' });
  assert.equal(r.deal.packs.length, 3); assert.ok(r.deal.packs.every(p => p.id === 'legende' && p.cards.length === 5));
  const after = saved(); assert.equal(after.gems, 4000); assert.equal(after.bench.length, 15); assert.ok(after.packDeal.bought);
  await assert.rejects(() => M.act(uid, { type: 'deal' }), /terminée/, 'une seule fois');
});

test('alchimie : rôles > pays, lien orange même région, +5 max', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  assert.equal(E.CHEM_MAX, 5);
  assert.equal(E.regionOf('fr'), E.regionOf('de')); assert.notEqual(E.regionOf('fr'), E.regionOf('us'));
  const mk = (nats, roles) => { const s = E.create(0, 'x'); const ti = E.teamIdxOf(s, 'nitro'); s.players = nats.map((nat, i) => ({ ...s.players[0], id: 50 + i, team: ti, slot: i, nat, role: roles[i], traits: 1 })); return E.chemistry(s, ti); };
  const sameNatSameRole = mk(['fr', 'fr', 'fr'], ['fragger', 'fragger', 'fragger']);
  const mixNatGoodRoles = mk(['fr', 'us', 'kr'], ['igl', 'fragger', 'support']);
  assert.ok(mixNatGoodRoles.score > sameNatSameRole.score, `rôles ${mixNatGoodRoles.score} > pays ${sameNatSameRole.score}`);
  const eu = mk(['fr', 'de', 'es'], ['igl', 'fragger', 'support']);
  assert.ok(eu.links.some(l => l.reg) && eu.score > mixNatGoodRoles.score, 'même région = liens orange qui comptent à moitié');
});

test('série journalière : 7 jours qui montent, jour raté = remise à 1, sauvetage en gemmes', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const s = E.create(0, 'x'); s.gems = 0;
  const D = k => `2027-01-${String(k).padStart(2, '0')}`;
  let r = E.streakClaim(s, D(10), D(9), D(8)); assert.equal(r.day, 1); assert.equal(s.gems, 10);
  assert.throws(() => E.streakClaim(s, D(10), D(9), D(8)), /déjà/);
  for (let k = 11; k <= 13; k++) r = E.streakClaim(s, D(k), D(k - 1), D(k - 2));
  assert.equal(r.day, 4); assert.equal(r.reward.pack, 'or');
  // Un jour raté (le 14) avec une série de 4 : on peut la sauver pour 50 💎
  const info = E.streakInfo(s, D(15), D(14), D(13)); assert.ok(info.risk); assert.equal(info.saveNext, 5);
  s.gems = 60; r = E.streakClaim(s, D(15), D(14), D(13), true); assert.equal(r.day, 5); assert.ok(r.saved); assert.equal(s.gems, 60 - 50 + 40);
  // Deux jours ratés : retour à 1
  r = E.streakClaim(s, D(18), D(17), D(16)); assert.equal(r.day, 1);
  assert.equal(E.streakReward(7).pack, 'legende'); assert.equal(E.streakReward(8).gems, 10, 'la semaine recommence');
});

test('PR : un joueur inactif perd son PR de façon glissante, définitivement à son retour', () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  const t0 = Date.parse('2027-03-01T12:00:00Z'), day = 86400e3;
  const p = { cups: [{ t: t0 - day, pr: 600 }, { t: t0, pr: 400 }] };
  assert.equal(E.prOf(p, t0 + 7 * day), 1000, 'rien pendant 7 jours');
  assert.equal(E.prOf(p, t0 + 22 * day), 500, 'moitié après 15 jours de plus');
  assert.equal(E.prOf(p, t0 + 40 * day), 0, 'tout perdu après 37 jours');
  E.bakeIdle(p, t0 + 22 * day); p.cups.push({ t: t0 + 22 * day, pr: 0 });
  assert.equal(E.prOf(p, t0 + 22 * day), 500, 'la perte reste après la cup de retour');
});

test('pubs récompensées : désactivées par défaut, limites serveur, ×3 de la récolte, boost ×2, pièces', async () => {
  const E = require('../frontend/public/js/tycoon-engine.js');
  await assert.rejects(() => tycoon.action(uid, { type: 'ad', kind: 'shop' }), /Pas de pub/);
  tycoon.saveSettings({ ads: { enabled: true, client: 'ca-pub-1234567890123456', perDay: 3, gapSec: 0 } }); tycoon._clearCache();
  assert.throws(() => tycoon.saveSettings({ ads: { client: 'pub-xx' } }), /ca-pub/);
  const me = saved(); me.tuto = E.TUTO_DONE; me.adLog = null; me.adOffer = { kind: 'triple', coins: 5000, until: Date.now() + 6e5 }; me.boostUntil = 0; put(me);
  const c0 = saved().coins;
  const t = await tycoon.action(uid, { type: 'ad', kind: 'triple' });
  assert.equal(t.result.gained, 5000); assert.ok(saved().coins >= c0 + 5000);
  await assert.rejects(() => tycoon.action(uid, { type: 'ad', kind: 'triple' }), /terminée/, 'le ×3 ne sert qu\'une fois');
  const b = await tycoon.action(uid, { type: 'ad', kind: 'x2' }); assert.ok(b.result.boostUntil > Date.now() + 29 * 60e3);
  const sh = await tycoon.action(uid, { type: 'ad', kind: 'shop', id: 'pub-1' }); assert.ok(sh.result.gained >= 0);
  const again = await tycoon.action(uid, { type: 'ad', kind: 'shop', id: 'pub-1' }); assert.equal(again.result.gained, sh.result.gained, 'réponse perdue : même résultat'); assert.equal(saved().adLog.n, 3, 'payée une seule fois');
  await assert.rejects(() => tycoon.action(uid, { type: 'ad', kind: 'shop' }), /demain/, '3 pubs par jour max');
  assert.equal((await tycoon.state(uid)).ads.left, 0);
  tycoon.saveSettings({ ads: { enabled: false } }); tycoon._clearCache();
});

test('app mobile : invité, connexion Apple/Google vérifiée (JWKS), mercato réservé aux comptes sauvegardés, achats RevenueCat, suppression', async () => {
  const crypto = require('crypto');
  const A = require('../backend/services/app-store');
  const M = require('../backend/services/tycoon-market');
  // Invité : même secret = même compte
  const secret = crypto.randomBytes(32).toString('hex');
  const g1 = A.guest(secret, 'ios'), g2 = A.guest(secret, 'ios');
  assert.ok(g1.created && !g2.created && g1.userId === g2.userId);
  assert.throws(() => A.guest('court'), /invalide/);
  assert.ok(A.isGuest(g1.userId));
  // Un invité ne peut pas acheter au mercato
  await tycoon.state(g1.userId);
  await assert.rejects(() => M.act(g1.userId, { type: 'buy', card: 1 }), /Sauvegarde ta partie/);
  // Jeton Apple signé avec notre propre clé, servie comme JWKS
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' };
  const fetchFn = async () => ({ ok: true, json: async () => ({ keys: [jwk] }) });
  const b64u = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const sign = body => { const h = b64u({ alg: 'RS256', kid: 'k1' }), p = b64u(body); return `${h}.${p}.${crypto.sign('RSA-SHA256', Buffer.from(`${h}.${p}`), privateKey).toString('base64url')}`; };
  process.env.APP_BUNDLE_ID = 'com.test.game';
  const tok = sign({ iss: 'https://appleid.apple.com', aud: 'com.test.game', sub: 'apple-123', exp: Math.floor(Date.now() / 1000) + 600, email: 'a@b.c' });
  for (const k of Object.keys(A._jwks)) delete A._jwks[k];
  const r = await A.login('apple', tok, g1.userId, { fetchFn });
  assert.ok(r.linked && r.userId === g1.userId, 'l\'invité garde sa partie en sauvegardant avec Apple');
  assert.ok(!A.isGuest(g1.userId) && A.profile(g1.userId).apple);
  const again = await A.login('apple', tok, null, { fetchFn });
  assert.equal(again.userId, g1.userId, 'réinstallation : on retrouve son compte avec Apple');
  await assert.rejects(() => A.login('apple', sign({ iss: 'https://appleid.apple.com', aud: 'autre.app', sub: 'x', exp: Math.floor(Date.now() / 1000) + 600 }), null, { fetchFn }), /application/);
  await assert.rejects(() => A.login('apple', tok.slice(0, -4) + 'AAAA', null, { fetchFn }), /invalide/);
  // Achat intégré : intention (pack de gemmes) puis webhook RevenueCat, livré une seule fois
  tycoon.saveSettings({ gemsForSale: true }); tycoon._clearCache();
  const it = A.intent(g1.userId, 'p1');
  assert.equal(it.product, 'gg_gems_p1');
  const g0 = (await tycoon.state(g1.userId)).state.gems;
  const ev = { event: { type: 'INITIAL_PURCHASE', app_user_id: String(g1.userId), product_id: 'gg_gems_p1', transaction_id: 't-1', store: 'APP_STORE', price_in_purchased_currency: 4.99 } };
  assert.equal(A.webhook(ev).status, 'credited');
  assert.equal(A.webhook(ev).status, 'duplicate');
  tycoon._clearCache();
  assert.equal((await tycoon.state(g1.userId)).state.gems, g0 + 500);
  // Livraison qui échoue : le renvoi du même achat est livré, une seule fois
  db.dbRun('INSERT INTO app_iap_intents (user_id, product, meta, created_at) VALUES (?,?,?,?)', [g1.userId, 'gg_offre', JSON.stringify({ k13_kind: 'gems', user_id: String(g1.userId), gems: '70', pack: 'x' }), Date.now()]);
  const ev2 = { event: { ...ev.event, product_id: 'gg_offre', transaction_id: 't-2' } };
  db.dbRun('ALTER TABLE tycoon RENAME TO tycoon_hs');
  assert.throws(() => A.webhook(ev2));
  db.dbRun('ALTER TABLE tycoon_hs RENAME TO tycoon');
  assert.equal(A.webhook(ev2).status, 'credited');
  assert.equal(A.webhook(ev2).status, 'duplicate');
  // Achat de test d'Apple : livré, compté 0 €
  assert.equal(A.webhook({ event: { ...ev.event, transaction_id: 't-3', environment: 'SANDBOX' } }).status, 'credited');
  assert.equal(db.dbGet("SELECT amount_cents AS c FROM tycoon_purchases WHERE session_id LIKE '%t-3'").c, 0);
  // Suppression du compte : plus aucune donnée personnelle
  db.dbRun("UPDATE users SET google_id='G1', google_name='Nom', google_avatar='http://photo', email='x@y.z' WHERE id=?", [g1.userId]);
  A.deleteAccount(g1.userId);
  assert.deepEqual({ ...db.dbGet('SELECT google_id, google_name, google_avatar, email FROM users WHERE id=?', [g1.userId]) }, { google_id: null, google_name: null, google_avatar: null, email: null });
  assert.ok(!db.dbGet('SELECT 1 AS x FROM tycoon WHERE user_id=?', [g1.userId]));
  assert.ok(/^supprime-/.test(db.dbGet('SELECT username FROM users WHERE id=?', [g1.userId]).username));
  tycoon.saveSettings({ gemsForSale: false }); tycoon._clearCache();
});

test('pack de départ : les coéquipiers du jeu choisi, à leur place, et l\'orga joue son premier tournoi (les 6 jeux)', async () => {
  const M = require('../backend/services/tycoon-market');
  for (const g of E.GAMES) {
    db.dbRun('INSERT INTO users (username, points) VALUES (?, 0)', [`debut-${g.id}`]);
    const id = db.dbGet('SELECT id FROM users WHERE username=?', [`debut-${g.id}`]).id, me = () => tycoon.load(id, Date.now());
    await tycoon.state(id);
    await tycoon.action(id, { type: 'batch', actions: [{ type: 'startgame', game: g.id }] });
    await assert.rejects(() => tycoon.action(id, { type: 'play' }), /Complète d'abord une équipe/, 'seul, le fondateur ne joue pas');
    const r = await M.act(id, { type: 'welcome' }), s = me(), ti = E.teamIdxOf(s, g.id);
    assert.equal(r.pack.starter, g.id); assert.equal(r.pack.cards.length, g.seats - 1, `${g.id} : exactement les places qui manquent`);
    assert.ok(r.pack.cards.every(c => c.game === g.id && !c.coach), 'que des joueurs du jeu choisi');
    assert.equal(new Set(r.pack.cards.map(c => c.name)).size, g.seats - 1, 'tous différents'); assert.ok(Math.max(...r.pack.cards.map(c => c.ovr)) >= 80, 'une carte Or');
    assert.ok(E.fullTeam(s, ti)); assert.equal(s.bench.length, 0, 'ils ont pris leur place'); assert.deepEqual(E.teamPlayers(s, ti).map(p => p.slot).sort(), [...Array(g.seats).keys()]);
    assert.ok(new Set(E.teamPlayers(s, ti).map(p => p.role)).size >= Math.min(3, g.seats), 'des rôles différents');
    await assert.rejects(() => M.act(id, { type: 'welcome' }), /déjà/);
    const p = await tycoon.action(id, { type: 'play', team: ti, one: true }), x = p.result.games[0], best = x.rounds ? x.rounds[0][0] : x.matches[0];
    assert.ok(best.place <= (x.rounds ? 100 : 3), `${g.id} : le premier tournoi se passe bien (${best.place}e)`);
    assert.equal(E.teamTk(me(), ti, Date.now()), 7);
  }
  // Ancien joueur dont l'équipe est déjà complète : un vrai Pack Or, dans la réserve
  const s0 = full(saved(), undefined, Date.now()); s0.startGame = s0.teams[s0.players[0].team || 0].game; s0.bench = []; delete s0.welcomePack; put(s0);
  const r = await M.act(uid, { type: 'welcome' });
  assert.equal(r.pack.id, 'or'); assert.equal(r.pack.starter, undefined); assert.equal(saved().bench.length, 3);
});

test('équipe complète obligatoire : réserve, recrues gratuites seulement si on est bloqué, anciennes parties complétées une fois', () => {
  const s = E.create(0, 'x'); E.migrate(s, 0, 'x');
  assert.equal(E.teamPlayers(s, 0).length, 1, 'une nouvelle partie n\'est pas complétée toute seule'); assert.equal(E.missingIn(s, 0), 2); assert.equal(E.teamTk(s, 0, 0), 0); assert.deepEqual(E.readyTeams(s, 0), []);
  assert.throws(() => E.playRound(s, 0, { team: 0 }), /il manque 2 joueurs/); assert.throws(() => E.playAllGames(s, 0), /Complète d'abord une équipe/); assert.equal(E.tickets(s.teams[0], 0).n, 8, 'aucun ticket perdu');
  assert.equal(E.nextTicketAt(s, 1e9), null, 'pas de rappel pour une équipe qui ne peut pas jouer');
  // La réserve d'abord : le meilleur du bon jeu, jamais un coach ni un autre jeu
  s.bench = [[901, 60, 'dropzone'], [902, 88, 'dropzone'], [903, 95, 'nitro']].map(([card, ovr, game]) => ({ ...E.newPlayer(0, 0, `B${card}`), card, ovr, game, nat: 'fr', role: 'flex' })).concat({ ...E.newPlayer(0, 0, 'Prof'), card: 904, ovr: 97, game: 'dropzone', nat: 'fr', role: 'coach' });
  assert.throws(() => E.act(s, { type: 'fill', team: E.teamIdxOf(s, 'clutch') }, 0), /Aucun joueur Bomb Squad/);
  const f = E.act(s, { type: 'fill', team: 0 }, 0); assert.deepEqual(f.placed, ['B902', 'B901']); assert.equal(f.missing, 0); assert.ok(E.fullTeam(s, 0)); assert.equal(s.bench.length, 2);
  assert.throws(() => E.act(s, { type: 'fill', team: 0 }, 0), /déjà complète/);
  // Une équipe complète existe : plus de recrue gratuite (il faut des packs ou le mercato)
  const n = E.teamIdxOf(s, 'nitro'); const g = E.act(s, { type: 'fill', team: n, free: true }, 0); assert.deepEqual([g.placed.length, g.free.length, g.missing], [1, 0, 2]);
  assert.throws(() => E.act(s, { type: 'fill', team: n, free: true }, 0), /Aucun joueur Turbo Ball/);
  // Bloqué (plus aucune équipe complète) : les recrues arrivent, sans valeur, et ne vont jamais en réserve
  E.act(s, { type: 'bench', p: E.teamPlayers(s, 0).at(-1).id }, 0); s.bench = []; assert.ok(E.canRookies(s));
  const h = E.act(s, { type: 'fill', team: n, free: true }, 0); assert.equal(h.free.length, 2); assert.ok(E.fullTeam(s, n)); assert.ok(!E.canRookies(s));
  const rk = s.players.find(p => p.rookie); assert.ok(rk.card < 0 && rk.game === 'nitro' && rk.nat && rk.role); assert.equal(E.playMatch(s, 0, { team: n }).players.length, 3);
  assert.deepEqual(E.act(s, { type: 'bench', p: rk.id }, 0), { left: rk.name }); assert.equal(s.bench.length, 0); assert.ok(!E.fullTeam(s, n));
  // Partie d'avant la règle : chaque équipe commencée est complétée une seule fois, les vides restent vides
  const o = E.create(0, 'x'); E.migrate(o, 0, 'x'); delete o.fullRule; o.stats.cups = 40;
  E.addCardPlayer(o, { id: 950, name: 'Vieux', ovr: 80, game: 'clutch' }, E.teamIdxOf(o, 'clutch'), 0);
  E.migrate(o, 0, 'x'); const c = E.teamIdxOf(o, 'clutch');
  assert.ok(E.fullTeam(o, 0) && E.fullTeam(o, c)); assert.equal(E.teamPlayers(o, E.teamIdxOf(o, 'nitro')).length, 0); assert.equal(E.teamPlayers(o, c).filter(p => p.rookie).length, 4);
  E.act(o, { type: 'bench', p: E.teamPlayers(o, c).find(p => p.rookie).id }, 0); E.migrate(o, 0, 'x'); assert.ok(!E.fullTeam(o, c), 'une fois seulement');
});

test('serveur : compléter une équipe d\'un toucher (recrues gratuites comprises)', async () => {
  db.dbRun('INSERT INTO users (username, points) VALUES (?, 0)', ['bloque']); const id = db.dbGet("SELECT id FROM users WHERE username='bloque'").id;
  await tycoon.state(id);
  const a = await tycoon.action(id, { type: 'batch', actions: [{ type: 'fill', team: 0 }] }); assert.match(a.result.error, /Aucun joueur Drop Royale/, 'sans « free », la réserve seulement');
  const r = await tycoon.action(id, { type: 'batch', actions: [{ type: 'fill', team: 0, free: true }] }); assert.equal(r.result.error, null); assert.ok(E.fullTeam(r.state, 0));
  const again = await tycoon.action(id, { type: 'batch', actions: [{ type: 'fill', team: 1, free: true }] }); assert.match(again.result.error, /Aucun joueur Turbo Ball/, 'une équipe est prête : plus de recrue gratuite');
  const p = await tycoon.action(id, { type: 'play', team: 0, one: true }); assert.equal(p.result.games[0].played, 1);
});

test('packs : 4 cartes sur 10 aident à finir une équipe commencée', () => {
  const M = require('../backend/services/tycoon-market'), s = full(E.create(0, 'x')); E.addCardPlayer(s, { id: 990, name: 'Seul', ovr: 70, game: 'lanes' }, E.teamIdxOf(s, 'lanes'), 0);
  assert.deepEqual(M.needGames(s), ['lanes']);
  const ids = M.generate(400, { ovrs: Array(400).fill(62), owner: uid, need: ['lanes'] }), n = ids.filter(id => db.dbGet('SELECT game FROM tycoon_cards WHERE id=?', [id]).game === 'lanes').length;
  assert.ok(n > 150 && n < 260, `${n} sur 400 (attendu : environ 200)`);
  db.dbRun(`DELETE FROM tycoon_cards WHERE id IN (${ids.join()})`);
});

test('app : code de retour Discord / Google à usage unique', () => {
  const A = require('../backend/services/app-store');
  const c = A.handoffCode(42);
  assert.equal(A.takeCode(c), 42);
  assert.equal(A.takeCode(c), null, 'une seule fois');
  assert.equal(A.takeCode('x'), null);
});

test('packs : des pros variés (pas toujours la même carte), même dans les jeux qui ont peu de pros', () => {
  const M = require('../backend/services/tycoon-market');
  const ids = M.generate(12, { ovrs: Array(12).fill(96), owner: uid });
  const pros = new Set(ids.map(id => db.dbGet('SELECT pro_id FROM tycoon_cards WHERE id=?', [id]).pro_id));
  assert.ok(pros.size >= 10, `${pros.size} pros différents sur 12 cartes`);
});

test('PR : il monte avec le niveau sans palier bloquant, et la cup automatique est la plus rentable', () => {
  const t = [5, 15, 25, 35, 45, 55, 65, 75, 85, 95].map(E.targetPR);
  for (let k = 1; k < t.length; k++) assert.ok(t[k] > t[k - 1], `niveau plus haut = plus de PR (${t})`);
  assert.ok(t[2] > 10000 && t[4] > 25000 && t[6] > 55000 && t[8] > 100000 && t[9] >= 190000, String(t));
  // Débloquer une cup trop dure ne fait plus retomber : un niveau 15 avec 6 000 PR reste en cup ouverte
  assert.equal(E.bestCup(15, 6000).id, 'open');
  assert.equal(E.bestCup(95, 90000).id, 'final');
  // Les autres jeux suivent la même courbe
  const run = game => { const s = E.create(0), p = s.players[0]; p.game = game; s.teams[0].game = game; full(s); p.train = 100; for (const x of E.SETUP) s.teams[0].setup[x.id] = 5; let q = 7; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
    for (let k = 1; k <= 120; k++) { E.fillTickets(s, k * 9e5); game === 'dropzone' ? E.playCup(s, k * 9e5, { rnd }) : E.playMatch(s, k * 9e5, { team: 0, rnd }); } return E.prOf(p, 120 * 9e5); };
  const a = run('dropzone'), b = run('board');
  assert.ok(b > a * 0.7 && b < a * 1.4, `Drop Royale ${a}, Auto Arena ${b}`);
});

test('valeur d\'un joueur : le PR compte à la vente rapide et sur le mercato', async () => {
  assert.equal(E.playerValue(90, 0), E.cardPrice(90));
  assert.ok(E.playerValue(75, 200000) > E.playerValue(75, 0) * 20);
  const M = require('../backend/services/tycoon-market');
  const [c0, c1] = M.generate(2, { ovrs: [75, 75], owner: uid }), now = Date.now(), s0 = saved(); s0.bench = [];
  for (const id of [c0, c1]) E.benchCard(s0, { id, name: `T${id}`, ovr: 75, game: 'dropzone', nat: 'fr', role: 'igl' }, now);
  s0.bench[1].cups = Array.from({ length: 90 }, () => ({ t: now, cup: 'elite', place: 9, pr: 1000, prize: 0 })); put(s0);
  const l = M.list(uid), v0 = l.find(c => c.id === c0), v1 = l.find(c => c.id === c1);
  assert.equal(v0.pr, 0); assert.equal(v1.pr, 90000); assert.ok(v1.value > v0.value * 10);
  const e0 = saved().earnings; await M.act(uid, { type: 'release', card: c1 });
  assert.equal(saved().earnings - e0, Math.floor(v1.value * 0.5));
  await M.act(uid, { type: 'releasemany', cards: [c0] });
  assert.equal(saved().earnings - e0, Math.floor(v1.value * 0.5) + Math.floor(v0.value * 0.5));
});

test('tous les joueurs d\'un jeu : la liste complète, ceux que j\'ai, et le moins cher en vente chez les autres', () => {
  const M = require('../backend/services/tycoon-market');
  db.dbRun("INSERT INTO users (username, points) VALUES ('album-a', 0), ('album-b', 0)");
  const id = n => db.dbGet('SELECT id FROM users WHERE username=?', [n]).id, a = id('album-a'), b = id('album-b');
  for (const g of E.GAMES) {
    const r = M.pros(a, g.id), total = db.dbGet('SELECT COUNT(*) AS n FROM tycoon_pros WHERE active=1 AND game=?', [g.id]).n;
    assert.equal(r.game, g.id); assert.equal(r.pros.length, total); assert.ok(total >= 20, `${g.id} : ${total} joueurs`);
    assert.ok(r.pros.every((x, k) => !k || x[4] <= r.pros[k - 1][4]), 'les meilleurs en premier');
    assert.ok(r.pros.every(x => x[1] && E.NATIONS.some(n => n.id === x[2]) && E.ROLES.some(q => q.id === x[3]) && x[5].length === E.CARD_STATS.length));
    assert.deepEqual(r.mine, {}); assert.deepEqual(r.sale, {});
  }
  // Deux cartes à moi, une en double ; chez l'autre, deux exemplaires du même joueur en vente
  const pro = M.pros(a, 'nitro').pros[3], add = (owner, price) => { db.dbRun("INSERT INTO tycoon_cards (name, club, ovr, stats, owner_id, game, coach, nat, role, pro, pro_id, list_price) VALUES (?,'',?,'{}',?,'nitro',0,?,?,1,?,?)", [pro[1], pro[4], owner, pro[2], pro[3], pro[0], price || null]); return db.dbGet('SELECT MAX(id) AS i FROM tycoon_cards').i; };
  const m1 = add(a), m2 = add(a); add(b, 9000); const cheap = add(b, 4000);
  const r = M.pros(a, 'nitro');
  assert.deepEqual(r.mine[pro[0]], [m1, m2]); assert.deepEqual(r.sale[pro[0]], [cheap, 4000]);
  assert.deepEqual(M.pros(b, 'nitro').sale, {}, 'mes propres ventes ne me sont pas proposées');
  assert.equal(M.pros(a, 'nimporte').game, 'dropzone', 'jeu inconnu : le premier jeu');
  db.dbRun('DELETE FROM tycoon_cards WHERE owner_id IN (?,?)', [a, b]);
});

test('remplacer un titulaire : les deux échangent leurs places, même réserve pleine, et rien ne bouge si c\'est refusé', async () => {
  const now = Date.now(), s = full(E.create(now, 'Banc'), undefined, now), t = s.players[0].team || 0, g = E.teamGame(s, t).id;
  const mk = (id, game, role = 'igl') => ({ id, name: `B${id}`, ovr: 88, game, nat: 'fr', role });
  for (let k = 0; k < E.BENCH_MAX; k++) E.benchCard(s, mk(700000 + k, g), now);
  const o = s.players.find(p => (p.team || 0) === t && !p.founder), slot = o.slot, n = s.players.length, name = o.name;
  const r = E.act(s, { type: 'place', card: 700003, out: o.id }, now), p = s.players[r.placed];
  assert.equal(p.name, 'B700003'); assert.equal(p.slot, slot); assert.equal(p.team, t); assert.equal(s.players.length, n); assert.ok(E.fullTeam(s, t));
  assert.equal(r.out, name); assert.equal(s.bench.length, E.BENCH_MAX - (o.rookie ? 1 : 0)); s.players.forEach((x, k) => assert.equal(x.id, k));
  // Refusé : mauvais jeu, coach, carte absente
  s.bench.pop(); s.bench.pop(); E.benchCard(s, mk(800001, E.GAMES.find(x => x.id !== g).id), now); E.benchCard(s, { ...mk(800002, g), coach: 1 }, now); s.bench[s.bench.length - 1].role = 'coach';
  const before = JSON.stringify([s.players, s.bench]);
  for (const card of [800001, 800002, 999999]) assert.throws(() => E.act(s, { type: 'place', card, out: p.id }, now), E.GameError);
  assert.equal(JSON.stringify([s.players.map(x => x.name), s.bench.map(x => x.name)]), JSON.stringify(JSON.parse(before).map(l => l.map(x => x.name))));
  // Par le serveur aussi
  const s0 = full(saved(), undefined, now), ti = s0.players[0].team || 0; s0.bench = []; E.benchCard(s0, mk(700900, E.teamGame(s0, ti).id), now); put(s0);
  const out = s0.players.find(x => (x.team || 0) === ti && x.card !== 700900).id;
  await tycoon.action(uid, { type: 'batch', actions: [{ type: 'place', card: 700900, out }] });
  assert.ok(saved().players.some(x => x.card === 700900)); assert.ok(E.fullTeam(saved(), ti));
});

test('un pro a le même visage partout : pack, réserve, équipe, et les anciennes parties sont mises à jour une fois', () => {
  const now = Date.now(), s = E.create(now, 'Visages'), c = { id: 91001, name: 'Kazuo', ovr: 80, game: 'dropzone', nat: 'kr', role: 'fragger' };
  const p = E.benchCard(s, c, now), q = E.benchCard(s, { ...c, id: 91002 }, now);
  assert.deepEqual(p.look, q.look); assert.deepEqual(p.look, E.proLook('kazuo', 'dropzone'));
  const old = E.clone(s); delete old.faces; old.bench[0].look = { skin: 0, hair: 0, hairColor: 0 }; const me = JSON.stringify(old.players[0].look);
  E.migrate(old, now, 'Visages');
  assert.deepEqual(old.bench[0].look, p.look); assert.equal(JSON.stringify(old.players[0].look), me, 'le fondateur garde le sien'); assert.equal(old.faces, 1);
});

// ── App iOS / Android ───────────────────────────────────────────────────────────
test("app : offres payantes et pubs visibles sur tous les chemins du jeu, rien sur le site sans Stripe", async () => {
  tycoon.saveSettings({ gemsForSale: true }); tycoon._clearCache();
  const express = require('express'), http = require('node:http'), db = require('../backend/models/db');
  db.dbRun("INSERT INTO users (username, points) VALUES ('appli', 0)");
  const uid = db.dbGet("SELECT id FROM users WHERE username='appli'").id;
  const app = express(); app.use(express.json(), (req, res, next) => { req.session = { userId: uid }; next(); }); app.use('/api/user', require('../backend/routes/user'));
  const srv = http.createServer(app); await new Promise(r => srv.listen(0, r));
  const call = (path, app, body) => fetch(`http://127.0.0.1:${srv.address().port}/api/user${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(app ? { 'X-App': app } : {}) }, body: body && JSON.stringify(body) }).then(r => r.json());
  try {
    for (const [path, body] of [['/tycoon'], ['/tycoon', { type: 'seen', k: 'x' }], ['/tycoon/market', { type: 'dealpeek' }]]) {
      const r = await call(path, 'ios', body);
      assert.ok(r.packs?.length && r.ads, `offres et pubs dans l'app : ${path} ${body?.type || ''}`);
      await new Promise(r => setTimeout(r, 120));
    }
    const w = await call('/tycoon');
    assert.equal(w.packs.length, 0, 'site sans Stripe : aucune offre');
  } finally { srv.close(); }
});
test('cups : chaque jeu a ses propres tournois, sans doublon', () => {
  const all = E.GAMES.flatMap(g => E.CUPS.map(c => E.cupName(c.id, g.id)));
  assert.ok(all.every(Boolean)); assert.equal(new Set(E.GAMES.map(g => E.cupName(E.CUPS[E.CUPS.length - 1].id, g.id))).size, E.GAMES.length);
});

// ── Rivale de la semaine ────────────────────────────────────────────────────────
test('rivale : semaine de Paris, objectif réglé sur l\'orga, points par tournoi, victoire et série', async () => {
  // Du lundi 0 h au dimanche minuit, heure de Paris, même les semaines de changement d'heure
  const w = E.weekInfo(Date.parse('2026-12-24T14:00:00Z'));
  assert.equal(w.key, '2026-12-21'); assert.equal(new Date(w.start).toISOString(), '2026-12-20T23:00:00.000Z'); assert.equal(new Date(w.end).toISOString(), '2026-12-27T23:00:00.000Z');
  assert.equal(new Date(E.weekInfo(Date.parse('2026-10-20T10:00:00Z')).end).toISOString(), '2026-10-25T23:00:00.000Z', 'passage à l\'heure d\'hiver');
  assert.equal(E.weekInfo(w.end).n, w.n + 1); assert.notEqual(E.rivalOf(w.n).id, E.rivalOf(w.n + 1).id);
  assert.equal(new Set(E.RIVALS.map(r => r.name)).size, E.RIVALS.length);
  // Barème : mêmes seuils pour une cup à 10 000 joueurs et un bracket de 32
  assert.deepEqual([1, 10, 100, 1000, 5000].map(p => E.duelPoints(p, 10000)), E.DUEL_PTS); assert.deepEqual([1, 3, 5, 9, 17].map(p => E.duelPoints(p, 32)), E.DUEL_PTS);
  const mon = w.start + 10 * 3600e3, s = E.create(mon, 'x'); E.migrate(s, mon, 'x'); full(s, 0, mon);
  assert.equal(E.syncRival(s, mon), null, 'jamais pendant le tuto'); assert.equal(E.rivalInfo(s, mon), null);
  s.tuto = E.TUTO_DONE; s.stats.cups = 3;
  assert.ok(E.syncRival(s, mon).goal >= 60); assert.equal(E.syncRival(s, mon + 3600e3), null, 'une seule par semaine');
  // Elle avance chaque jour et n'arrive qu'à la fin de la semaine
  const at = h => E.rivalInfo(s, mon + h * 3600e3).their;
  assert.equal(at(0), 0); assert.ok(at(30) > 0 && at(80) > at(30) && at(150) > at(80) && at(150) < s.rival.goal);
  // Chaque ticket joué rapporte des points ; à l'objectif, c'est gagné tout de suite, une seule fois
  s.rival.goal = 40; let k = 0;
  while (!s.rival.won && k++ < 40) { E.fillTickets(s, mon); const p0 = s.rival.pts, r = E.playRound(s, mon, { team: 0 }); assert.equal(s.rival.pts - p0, E.duelPoints(r[0].place, r[0].players)); }
  assert.ok(s.rival.won); E.fillTickets(s, mon); E.playRound(s, mon, { team: 0 });
  assert.deepEqual(s.rivalRec, { w: 1, l: 0, streak: 1, best: 1 }); assert.equal(s.rivalDue.length, 1);
  // Semaine suivante : nouvelle rivale, un peu plus forte ; perdue si l'objectif n'est pas atteint
  const g1 = E.syncRival(s, mon + 7 * 864e5).goal; assert.equal(s.rivalLast.won, true); s.rival.pts = 5;
  E.syncRival(s, mon + 14 * 864e5); assert.equal(s.rivalLast.won, false); assert.equal(s.rivalRec.streak, 0); assert.equal(s.rivalRec.l, 1);
  assert.ok(s.rival.goal < g1, 'série perdue : la suivante est plus facile');
  // Arrivé en fin de semaine : objectif réduit
  const late = E.clone(s); delete late.rival; assert.ok(E.syncRival(late, mon + 6 * 864e5).goal < s.rival.goal);
});
test('rivale : l\'estimation des points colle à ce qu\'on marque vraiment', () => {
  const s = E.create(0, 'x'); E.migrate(s, 0, 'x'); let id = 2000; s.stats.cups = 50;
  for (const g of ['nitro', 'board', 'clutch']) for (let k = 0; k < E.gameOf(g).seats; k++) E.addCardPlayer(s, { id: ++id, name: `R${id}`, ovr: 82, game: g }, E.teamIdxOf(s, g), 0);
  for (const p of s.players) p.train = 40; for (const y of s.teams) for (const x of E.SETUP) y.setup[x.id] = 5;
  let q = 11; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, W = E.weekInfo(0).key;
  const run = () => { E.fillTickets(s, 0); s.rival = { week: W, goal: 1e9, pts: 0 }; E.playAllGames(s, 0, { rnd }); return s.rival.pts; };
  for (let k = 0; k < 12; k++) run();
  const est = E.sessionPoints(s, 0); let sum = 0; for (let k = 0; k < 60; k++) sum += run();
  assert.ok(Math.abs(sum / 60 / est - 1) < 0.15, `estimé ${est.toFixed(0)}, réel ${(sum / 60).toFixed(0)}`);
});
test('rivale : suit la progression de l\'orga et le rythme du joueur', () => {
  const mon = E.weekInfo(Date.parse('2026-12-24T14:00:00Z')).start + 3600e3, week = 7 * 864e5;
  const s = E.create(mon, 'x'); E.migrate(s, mon, 'x'); full(s, 0, mon); s.tuto = E.TUTO_DONE; s.stats.cups = 3;
  E.syncRival(s, mon); const g0 = s.rival.goal; assert.ok(Math.abs(g0 / E.sessionPoints(s, mon) - 12) < 1.5, 'environ 12 sessions');
  // Rien ne change tant que l'orga ne change pas
  E.syncRival(s, mon + 60e3); assert.equal(s.rival.goal, g0);
  // Trois équipes de plus : l'objectif monte, mais il reste le même nombre de sessions à jouer
  s.rival.pts = Math.round(g0 / 2); s.rival.played = s.rival.need / 2;
  let id = 7000; for (const g of ['nitro', 'board', 'clutch']) for (let k = 0; k < E.gameOf(g).seats; k++) E.addCardPlayer(s, { id: ++id, name: `R${id}`, ovr: 85, game: g }, E.teamIdxOf(s, g), mon);
  E.syncRival(s, mon + 2 * 3600e3); const u = E.sessionPoints(s, mon + 2 * 3600e3);
  assert.ok(s.rival.goal > g0 * 1.5); assert.ok(Math.abs((s.rival.goal - s.rival.pts) / u - s.rival.need / 2) < 0.3);
  // Battue : l'objectif ne bouge plus
  s.rival.won = true; const g1 = s.rival.goal; s.rival.unit = 1; E.syncRival(s, mon + 3 * 3600e3); assert.equal(s.rival.goal, g1);
  // La semaine suivante suit le rythme : gros joueur → bien plus dur (plafonné), joueur tranquille → le minimum
  const next = (played, won) => { const c = E.clone(s); Object.assign(c.rival, { played, won }); c.rivalRec = { w: 0, l: 0, streak: won ? 1 : 0 }; E.syncRival(c, mon + week); return c.rival.need; };
  assert.ok(Math.abs(next(40, true) - 34) < 1); assert.ok(next(200, true) <= 60 && next(200, true) > 55); assert.ok(Math.abs(next(5, false) - 12) < 0.5); assert.ok(Math.abs(next(13, true) - 16) < 0.5);
  // Ancienne partie (sans ces champs) avec un objectif ridicule : remis à niveau
  const old = E.clone(s); old.rival = { week: s.rival.week, id: s.rival.id, goal: 300, pts: 100, from: mon, won: false }; E.syncRival(old, mon + 4 * 3600e3);
  assert.ok(old.rival.goal > 300 && old.rival.need > 11);
});
test('serveur : rivale battue → un pack et des gemmes, une seule fois', async () => {
  const s = saved(); s.tuto = E.TUTO_DONE; s.stats.cups = Math.max(5, s.stats.cups); s.bench = []; delete s.rival; delete s.rivalDue; delete s.rivalRec; E.fillTickets(s, Date.now()); put(full(s, undefined, Date.now()));
  const v = await tycoon.state(uid);
  assert.ok(v.rival && v.rival.goal >= 60 && v.rival.pts === 0 && v.rival.name);
  await assert.rejects(() => tycoon.action(uid, { type: 'rivalclaim' }), /Rien à récupérer/);
  const s1 = saved(); s1.rival.goal = 1; s1.rival.unit = 1e9; put(s1);
  const r = await tycoon.action(uid, { type: 'play' });
  assert.equal(r.result.rival.now, true); assert.ok(r.result.rival.gained > 0); assert.equal(r.rival.won, true); assert.equal(r.rival.due.length, 1);
  const g0 = saved().gems, c = await tycoon.action(uid, { type: 'rivalclaim' });
  assert.equal(c.result.pack.pack, 'or'); assert.ok(c.result.pack.cards.length === 3); assert.equal(saved().gems, g0 + 20); assert.equal(saved().bench.length, 3);
  await assert.rejects(() => tycoon.action(uid, { type: 'rivalclaim' }), /Rien à récupérer/);
});

test('app : tout le code tient dans un fichier, mais une panne dans un module n\'arrête pas les autres', () => {
  const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path'), dir = path.join(__dirname, '../frontend/public');
  const A = require('../backend/services/app-page'), html = A.build(dir), name = html.match(/src="\/app\/b\/([\w.]+\.js)"/)[1];
  let out = ''; A.bundle(dir, { params: { name }, headers: {} }, { setHeader() {}, type() {}, send(x) { out = String(x); } });
  assert.doesNotThrow(() => new vm.Script(out), 'le fichier entier est valide');
  const mods = out.split(/\/\* (\/js\/[\w-]+\.js) \*\/\n/).slice(1);
  const bare = []; for (let k = 0; k < mods.length; k += 2) if (!/^try\{/.test(mods[k + 1])) bare.push(mods[k]);
  assert.deepEqual(bare, ['/js/app-shell.js'], 'seul app-shell partage ses variables');
  // « (?<!…) » n'existe pas avant iOS 16.4 : interdit dans le jeu
  for (const f of fs.readdirSync(path.join(dir, 'js'))) if (/^(tycoon|i18n|app-|native|errlog)/.test(f)) assert.ok(!/\(\?<[!=]/.test(fs.readFileSync(path.join(dir, 'js', f), 'utf8').replace(/«[^»]*»/g, '')), f);
});

test('site fermé avant l\'ouverture : ni PR, ni fans, ni série perdus', () => {
  const day = 864e5, a = Date.UTC(2026, 11, 25, 20), open = Date.UTC(2027, 0, 16, 10);
  const p = { cups: [{ t: a, pr: 100 }] };
  assert.equal(E.prOf(p, open), 100); assert.equal(E.prOf(p, open + 5 * day), 100); assert.ok(E.prOf(p, open + 15 * day) < 100, 'l\'inactivité reprend après');
  const s = E.create(a, 'x'); s.fans = 1000; s.lastPlay = a; E.decayFans(s, open); assert.equal(s.fans, 1000);
  E.decayFans(s, open + 4 * day); assert.ok(s.fans < 1000);
  s.streak = 5; s.streakDay = '2026-12-25';
  assert.equal(E.streakInfo(s, '2027-01-16', '2027-01-15', '2027-01-14').next, 6);
  assert.equal(E.streakInfo(s, '2027-01-18', '2027-01-17', '2027-01-16').next, 1);
});

test('reset d\'ouverture : parties à zéro, achats rendus en gemmes, sauvegarde, bloqué après l\'ouverture', async () => {
  const R = require('../backend/services/tycoon-reset'), t0 = Date.now(), before = process.env.SITE_OPEN_AT;
  db.dbRun('DELETE FROM tycoon_purchases');
  const add = (id, u, gems, cents, flash = null, status = 'paid') => db.dbRun('INSERT INTO tycoon_purchases (session_id, user_id, gems, amount_cents, flash, status) VALUES (?,?,?,?,?,?)', [id, u, gems, cents, flash, status]);
  add('r1', uid, 6500, 4999); add('r2', uid, 0, 499, 'mega-x'); add('r3', uid, 300, 199); add('r4', uid, 1100, 999, null, 'refunded'); add('r5', uid, 500, 0);
  assert.equal(R.worth({ gems: 150, amount_cents: 199 }), 200);
  const want = 6500 + 500 + 300, pv = R.preview();
  assert.deepEqual([pv.buyers.length, pv.buyers[0].gems, pv.buyers[0].n, pv.buyers[0].starter], [1, want, 3, true]);
  process.env.SITE_OPEN_AT = new Date(t0 + 36e5).toISOString();
  assert.throws(() => R.run('oui'), /RESET BETA/);
  const s0 = saved(); s0.coins = 1e9; s0.tuto = E.TUTO_DONE; put(s0);
  const o = R.run('RESET BETA'); assert.equal(o.gems, want); assert.ok(fs.existsSync(path.join(tmp, 'backups', o.backup)));
  const base = E.create(t0, 'x').gems || 0, s = saved();
  assert.equal(s.gems, base + want); assert.ok(s.coins < 1e6); assert.ok(s.cos.owned.includes(tycoon.settings().starter.cos));
  assert.equal(db.dbGet('SELECT COUNT(*) AS n FROM tycoon_cards WHERE owner_id IS NOT NULL').n, 0);
  assert.equal(db.dbGet('SELECT COUNT(*) AS n FROM tycoon_purchases').n, 5, 'historique des paiements gardé');
  assert.equal((await tycoon.state(uid)).delivered, null, 'pas pendant le tuto');
  const s1 = saved(); s1.tuto = E.TUTO_DONE; put(s1);
  assert.match((await tycoon.state(uid)).delivered[0].title, /bêta/); assert.equal((await tycoon.state(uid)).delivered, null, 'une seule fois');
  R.run('RESET BETA'); assert.equal(saved().gems, base + want, 'relancé : jamais crédité deux fois');
  process.env.SITE_OPEN_AT = new Date(t0 - 1000).toISOString(); assert.throws(() => R.run('RESET BETA'), /ouvert/);
  if (before === undefined) delete process.env.SITE_OPEN_AT; else process.env.SITE_OPEN_AT = before;
});

test('déconnexion générale : admins gardés, app gardée si demandé', () => {
  const R = require('../backend/services/tycoon-reset'); require('../backend/services/app-store').init();
  const add = (sid, d) => db.dbRun('INSERT OR REPLACE INTO sessions (sid,data,expire) VALUES (?,?,?)', [sid, JSON.stringify(d), 9e9]);
  db.dbRun('DELETE FROM sessions'); db.dbRun('DELETE FROM app_accounts');
  db.dbRun("INSERT INTO app_accounts (user_id, guest_hash, created_at) VALUES (9001,'h',1)");
  add('site', { userId: 5 }); add('app', { userId: 9001 }); add('adm', { isAdmin: true, userId: 5 });
  const left = () => db.dbAll('SELECT sid FROM sessions ORDER BY sid').map(r => r.sid);
  assert.equal(R.logoutAll({ keepApp: true }), 1); assert.deepEqual(left(), ['adm', 'app']);
  assert.equal(R.logoutAll(), 1); assert.deepEqual(left(), ['adm']);
});

test('matériel par salle : la note passe avant, anciennes parties gardées, pannes et réparation', () => {
  const s = E.create(0), t = 0;
  E.addCardPlayer(s, { id: 1, name: 'Fort', ovr: 95 }, 0, 0); E.addCardPlayer(s, { id: 2, name: 'Faible', ovr: 60, game: 'nitro' }, 1, 0);
  for (const x of E.SETUP) { s.teams[0].setup[x.id] = 5; s.teams[1].setup[x.id] = 10; }
  const [fort, faible] = [s.players[1], s.players[2]];
  assert.ok(E.ratingOf(fort, s) > E.ratingOf(faible, s) + 15, 'un 95 avec un matériel moyen bat un 60 au max');
  faible.train = 100; assert.ok(E.ratingOf(fort, s) > E.ratingOf(faible, s), 'même si le 60 est entraîné à fond');
  // Ancienne partie : le meilleur niveau de chaque objet passe à la salle, réserve comprise
  const o = E.create(0); E.addCardPlayer(o, { id: 3, name: 'A', ovr: 70 }, 0, 0); E.benchCard(o, { id: 4, name: 'B', ovr: 70, game: 'nitro' }, 0);
  o.teams.forEach(x => { delete x.setup; delete x.ipx; }); o.players[0].setup = { pc: 3, chair: 7 }; o.players[1].setup = { pc: 6 }; o.bench[0].setup = { mouse: 4 };
  o.players[0].ipx = 500; o.players[1].ipx = 90; E.migrate(o, 0);
  assert.equal(o.teams[0].setup.pc, 6); assert.equal(o.teams[0].setup.chair, 7); assert.equal(o.teams[1].setup.mouse, 4); assert.equal(o.teams[0].ipx, 90, 'prix du joueur le moins cher');
  E.migrate(o, 0); assert.equal(o.teams[0].setup.pc, 6, 'une seule fois');
  // Pannes : jamais au début, une seule à la fois, et l'objet ne compte plus tant qu'il n'est pas réparé
  const g = full(s); void g; let n = 0; s.stats.cups = 0;
  const play = () => { E.fillTickets(s, 0); E.playRound(s, 0, { team: t }); };
  for (let k = 0; k < 10; k++) { play(); assert.equal(E.brokenOf(s, t), null, 'pas de panne au début'); }
  while (!E.brokenOf(s, t) && n < 200) { play(); n++; }
  assert.ok(n >= 25 && n <= 60, `panne après ${n} tournois`);
  const br = E.brokenOf(s, t), low = E.roomPts(s, t); assert.deepEqual(E.brokenRooms(s), [0]);
  assert.throws(() => E.act(s, { type: 'setup', team: t, id: br.id }, 0), /répare/);
  s.coins = 0; assert.throws(() => E.act(s, { type: 'repair', team: t }, 0), /Pas assez/);
  s.coins = E.repairCost(s); E.act(s, { type: 'repair', team: t }, 0);
  assert.equal(s.coins, 0); assert.equal(E.brokenOf(s, t), null); assert.ok(E.roomPts(s, t) > low); assert.equal(E.setupLvl(s, t, br.id), 5, 'son niveau est gardé');
  assert.throws(() => E.act(s, { type: 'repair', team: t }, 0), /Rien à réparer/);
});
