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
  assert.throws(() => E.act(s, { type: 'level', i: 99, k: 1 }, 75e3), /Pôle inconnu/);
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
  // Recrutement : il faut des pôles ouverts
  assert.throws(() => E.act(s, { type: 'recruit' }, 0), /Ouvre 3 pôles/);
  s.rooms[1].lvl = 1; s.rooms[2].lvl = 1;
  const r = E.act(s, { type: 'recruit', name: 'Pruzen<script>' }, 0);
  assert.equal(r.name, 'Pruzenscript');
  assert.equal(s.players.length, 2);
  assert.equal(s.players[1].setup.pc, 0, 'chaque joueur a son setup');
  assert.throws(() => E.act(s, { type: 'setup', p: 9, id: 'pc' }, 0), /Joueur inconnu/);
  E.act(s, { type: 'rename', p: 1, name: 'Kazuo' }, 0);
  assert.equal(s.players[1].name, 'Kazuo');
  s.players[0].setup.pc = 10;
  assert.throws(() => E.act(s, { type: 'setup', p: 0, id: 'pc' }, 0), /au top/);
  // Maximum : 100
  const p = s.players[0];
  for (const x of E.SETUP) p.setup[x.id] = 10;
  p.train = 100; p.stats.cups = 1e6;
  assert.equal(E.ratingOf(p), 100);
  assert.equal(E.rating(s), 100, 'niveau de l\'équipe = meilleur joueur');
});

test('moteur : cash cups → PR et earnings réalistes, tickets, PR sur 28 jours (il baisse)', () => {
  const s = E.create(0);
  const me = s.players[0];
  assert.equal(E.tickets(me, 0).n, 5);
  // Débutant en Division 4 : la toute première cup se passe bien, puis place moyenne, peu de PR
  const r = E.playCup(s, 0, { rnd: seq([0.5, 0.25]) });
  assert.equal(r.cup, 'd4');
  assert.ok(r.place > 1 && r.place <= 2000, `1re cup : place ${r.place}`);
  assert.ok(r.pr > 0 && r.prize >= 0);
  for (let k = 0; k < 4; k++) E.playCup(s, 0);
  assert.throws(() => E.playCup(s, 0), /plus de ticket/);
  assert.equal(E.tickets(me, 45 * 60e3).n, 1, '1 ticket toutes les 45 min');
  assert.equal(E.tickets(me, 100 * 3600e3).n, 5, '5 au maximum');

  // Joueur au top : il gagne souvent, avec de vrais montants
  const t = E.create(0), p = t.players[0];
  for (const x of E.SETUP) p.setup[x.id] = 10;
  p.train = 100; p.stats.cups = 5000; t.stats.cups = 5000;
  const w = E.playCup(t, 0, { rnd: seq([0.999, 0.25]) });
  assert.equal(w.place, 1);
  assert.equal(w.pr, 300);
  assert.equal(w.prize, 250);
  assert.equal(p.earnings, 250);
  assert.equal(t.earnings, 250, 'earnings de l\'équipe');
  assert.equal(p.stats.wins, 1);
  const bonus = E.playCup(t, 0, { rnd: seq([0.999, 0.25]), hypeBonus: 0.2 });
  assert.equal(bonus.pr, 360, 'Hype : +20 % de PR');
  assert.equal(bonus.prize, 250, 'les earnings ne sont jamais gonflés');
  // Le PR ne compte que 28 jours : il redescend
  assert.equal(E.prOf(p, 0), 660);
  assert.equal(E.prOf(p, 29 * 86400e3), 0);
  assert.equal(p.stats.peakPR, 660, 'le meilleur PR reste');
  assert.equal(t.stats.peakPR, 660);
  assert.equal(E.prOf(t, 0), 660, 'PR de l\'équipe = meilleur joueur');
  // Plafond 200 000
  p.cups = Array.from({ length: 100 }, () => ({ t: 0, pr: 6000, prize: 0 }));
  assert.equal(E.prOf(p, 0), 200000);
  assert.equal(E.cupFor(200000).id, 'fncs');
  assert.equal(E.cupFor(0).id, 'd4');
});

test('moteur : missions, skins, pass, migration sans perte', () => {
  const s = E.create(0);
  assert.equal(s.missions.length, 3);
  s.gems = 1000;
  E.buyCosmetic(s, 'outfit:cyber');
  assert.throws(() => E.buyCosmetic(s, 'outfit:maillot'), /ne s'achète pas/);
  assert.throws(() => E.buyCosmetic(s, 'outfit:depart'), /ne s'achète pas/, 'skin du pack de départ : pas en boutique');
  E.act(s, { type: 'equip', id: 'outfit:cyber' }, 0);
  s.pass = { id: 'S1', xp: 3500, premium: false, free: [], prem: [] };
  E.claimPass(s, 3, 'free', 0);
  assert.ok(s.cos.owned.includes('neon:violet'));
  // Mise à jour du jeu : la partie est complétée, rien n'est perdu
  s.coins = 4242; s.rooms[0].lvl = 77; delete s.players[0].setup.mic; s.rooms.length = 3; delete s.stats.top10; delete s.rooms[0].gear;
  E.migrate(s, 10);
  assert.equal(s.coins, 4242);
  assert.equal(s.rooms[0].lvl, 77);
  assert.deepEqual(s.rooms[0].gear, [0, 0, 0]);
  assert.equal(s.rooms.length, E.ROOMS.length);
  assert.equal(s.players[0].setup.mic, 0);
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
  assert.equal(s.players.length, 1);
  const p = s.players[0];
  assert.equal(p.name, 'Mao');
  assert.equal(p.setup.chair, 5); assert.equal(p.setup.pc, 0); assert.equal(p.train, 30);
  assert.equal(p.cups.length, 1); assert.equal(p.tickets, 2); assert.equal(p.earnings, 450); assert.equal(p.stats.cups, 180);
  assert.equal(E.prOf(s, 1000), 120, 'le PR est gardé');
  assert.equal(s.earnings, 450); assert.equal(s.stats.peakPR, 12000); assert.equal(s.coins, 99); assert.equal(s.gems, 12);
  assert.equal(s.rooms[0].lvl, 120); assert.equal(s.rooms[0].mgr, true); assert.deepEqual(s.rooms[1].gear, [0, 0, 0]);
  assert.equal(s.pass.premium, true); assert.equal(s.cos.eq.outfit, 'outfit:cyber'); assert.deepEqual(s.rewards, ['p2k']);
  assert.equal(s.setup, undefined, 'plus de champ v4 en double');
  assert.equal(E.missionProgress(s, s.missions[0]), 0, 'ancienne mission setup → joueur 1');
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
const activity = (n, reason = 'challenge') => db.dbRun("INSERT INTO points_log (user_id, delta, reason, label) VALUES (?,?,?,'test')", [uid, n, reason]);

test('serveur : partie, actions vérifiées, coffre = bonus quotidien + jeu', async () => {
  const v = await tycoon.state(uid);
  assert.equal(v.ok, true);
  assert.equal(v.state.v, 5);
  assert.equal(v.state.players[0].name, 'joueur', 'le joueur 1 porte le pseudo du membre');
  assert.equal(v.pr, 0);
  assert.equal(v.cup.id, 'd4');
  assert.equal(v.tickets.n, 5);
  assert.equal(v.starter, null, 'pas de vente sans Stripe');
  await assert.rejects(() => tycoon.action(uid, { type: 'level', i: 0, k: 5 }), /Pas assez de pièces/);
  await assert.rejects(() => tycoon.action(uid, { type: 'triche' }), /Action inconnue/);
  const c = await tycoon.action(uid, { type: 'chest' });
  assert.equal(c.result.gems, 5);
  assert.ok(c.result.daily && c.result.daily.points > 0);
  await assert.rejects(() => tycoon.action(uid, { type: 'chest' }), /déjà ouvert/);
});

test('serveur : Hype = bonus (7 jours), cups, PR, vraies récompenses une fois', async () => {
  const h0 = (await tycoon.state(uid)).hype;
  activity(5000, 'game'); activity(5000, 'shop'); activity(5000, 'jersey');
  assert.equal((await tycoon.state(uid)).hype.week, h0.week, 'jeux, boutique, maillot : pas de Hype');
  activity(12500);
  const h1 = (await tycoon.state(uid)).hype;
  assert.equal(h1.week, h0.week + 12500);
  assert.ok(h1.bonus > 0.12 && h1.bonus <= 0.25, `bonus ${h1.bonus}`);
  activity(100000);
  assert.equal((await tycoon.state(uid)).hype.bonus, 0.25, 'bonus plafonné à +25 %');

  const r = await tycoon.action(uid, { type: 'cup', p: 0 });
  assert.ok(r.result.place >= 1 && r.result.cupName);
  assert.equal(r.tickets.n, 4);
  const all = await tycoon.action(uid, { type: 'cupall' });
  assert.equal(all.result.results.length, 4, 'toute l\'équipe joue ses tickets');
  await assert.rejects(() => tycoon.action(uid, { type: 'cupall' }), /Plus de ticket/);
  // Meilleur PR à 16 000 : récompenses 2 000 PR (100 💎) et 15 000 PR (code -5 %)
  const s = saved(); s.stats.peakPR = 16000; put(s);
  const v = await tycoon.state(uid);
  assert.equal(v.codes.length, 1);
  assert.equal(v.codes[0].discount, 5);
  assert.deepEqual(v.rewards.filter(x => x.done).map(x => x.pr), [2000, 15000]);
  assert.equal((await tycoon.state(uid)).unlocked.length, 0, 'jamais deux fois');
});

test('serveur : setup, pass premium, skins, boosts, échange de points', async () => {
  const s = saved(); s.coins = 1e12; s.gems = 2000; s.pass.xp = 5200; put(s);
  const st = await tycoon.action(uid, { type: 'setup', p: 0, id: 'chair' });
  assert.equal(st.state.players[0].setup.chair, 1);
  assert.ok(st.rating > 0);
  await tycoon.action(uid, { type: 'train', p: 0 });
  // Achats rapides en paquet : appliqués dans l'ordre, arrêt au premier refus
  const b0 = await tycoon.action(uid, { type: 'batch', actions: [{ type: 'level', i: 0, k: 1 }, { type: 'level', i: 0, k: 1 }, { type: 'gear', i: 0, j: 1 }, { type: 'level', i: 7, k: 1 }, { type: 'level', i: 0, k: 1 }] });
  assert.equal(b0.result.applied, 3);
  assert.match(b0.result.error, /Ouvre d'abord/);
  assert.equal(b0.state.rooms[0].gear[1], 1);
  const bx = await tycoon.action(uid, { type: 'batch', actions: [{ type: 'cup' }] });
  assert.equal(bx.result.applied, 0, 'pas de cup dans un paquet');
  const rec = await tycoon.action(uid, { type: 'batch', actions: [{ type: 'level', i: 1, k: 1 }, { type: 'level', i: 2, k: 1 }, { type: 'recruit' }] });
  assert.equal(rec.state.players.length, 2);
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
  db.dbRun('UPDATE users SET points=2000 WHERE id=?', [uid]);
  await tycoon.action(uid, { type: 'exchange' });
  assert.equal(db.dbGet('SELECT points FROM users WHERE id=?', [uid]).points, 1500);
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
  const lb = tycoon.leaderboard(uid);
  assert.equal(lb.top[0].me, true);
  assert.equal(lb.top[0].team, 2);
  assert.ok(lb.top[0].star);
  assert.ok('pr' in lb.top[0] && 'earnings' in lb.top[0] && 'rating' in lb.top[0]);
  assert.throws(() => tycoon.saveSettings({ rewards: [{ pr: 999999, type: 'promo', value: 5 }] }), /PR entre/);
  assert.throws(() => tycoon.saveSettings({ rewards: [{ pr: 12000, type: 'promo', value: 15 }] }), /5, 10 ou 20/);
  const c = tycoon.saveSettings({ rewards: [{ pr: 12000, type: 'promo', value: 10 }] });
  assert.equal(c.rewards.length, 1);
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
