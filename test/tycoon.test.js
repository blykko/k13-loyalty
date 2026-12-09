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

// ── Moteur ────────────────────────────────────────────────────────────────────
test('moteur : salles → régie → boutique, le plus lent fixe le rythme', () => {
  const s = E.create(0);
  assert.equal(s.rooms.length, 1);
  assert.equal(E.settle(s, 60e3), 0, 'sans manager ni lancement, rien ne tourne');
  E.act(s, { type: 'run', target: '0' }, 60e3);
  E.settle(s, 70e3);
  assert.equal(s.coins, 0, 'la salle produit, mais la régie et la boutique dorment');
  assert.ok(s.stock > 9.99 && s.stock < 10.01, '10 s de production en attente');
  E.act(s, { type: 'runall' }, 70e3);
  E.settle(s, 80e3);
  // Salle 1/s, régie 3/s, boutique 3/s : tout le stock (10) + la production (10) vendus en 10 s
  assert.ok(Math.abs(s.coins - 20) < 1e-6, `pièces : ${s.coins}`);
  E.settle(s, 200e3);
  assert.ok(Math.abs(s.coins - 20) < 1e-6, 'fin du lancement : tout s\'arrête');

  // Goulot : la salle produit plus que la régie ne collecte
  s.rooms[0].lvl = 50;
  const b = E.bottleneck(s, {}, 0);
  assert.equal(b.who, 'regie');
  assert.equal(E.incomePerSec(s, {}, 0), b.E);
});

test('moteur : managers, coups de boost, hors ligne plafonné, bonus maillot', () => {
  const s = E.create(0);
  s.coins = 1e6;
  for (const tg of ['0', 'regie', 'boutique']) E.act(s, { type: 'hire', target: tg }, 0);
  assert.throws(() => E.act(s, { type: 'hire', target: '0' }, 0), /déjà/);
  const start = s.coins;
  E.settle(s, 10e3);
  assert.ok(Math.abs(s.coins - start - 10) < 1e-6, 'manager : tourne tout seul (1 pièce/s, goulot = salle)');

  // Coup de boost ×3 pendant 5 min, recharge 1 h
  const a = E.clone(s);
  E.act(a, { type: 'ability', target: '0' }, 10e3);
  assert.throws(() => E.act(a, { type: 'ability', target: '0' }, 20e3), /recharge/);
  const c0 = a.coins; E.settle(a, 20e3);
  assert.ok(Math.abs(a.coins - c0 - 30) < 1e-6, 'salle ×3 (la régie suit : 3/s)');

  // Hors ligne : 6 h max, 12 h et ×2 avec le maillot
  const x = E.clone(s), y = E.clone(s), z = E.clone(s);
  E.settle(x, 10e3 + 6 * 3600e3, { offlineHours: 6 });
  E.settle(y, 10e3 + 48 * 3600e3, { offlineHours: 6 });
  E.settle(z, 10e3 + 48 * 3600e3, { offlineHours: 12, jersey: true });
  assert.equal(x.coins, y.coins, 'au-delà de 6 h, rien de plus');
  assert.ok(Math.abs((z.coins - s.coins) - 4 * (y.coins - s.coins)) < 1e-3, 'maillot : 2× plus longtemps et ×2');
  assert.equal(y.last, 10e3 + 48 * 3600e3, 'la partie reprend à l\'heure actuelle');
});

test('moteur : niveaux (×1, palier, max), salles, saisons', () => {
  const s = E.create(0);
  s.coins = 1000;
  assert.throws(() => E.act(s, { type: 'level', target: '0', k: -2 }, 0), /Quantité invalide/);
  assert.throws(() => E.act(s, { type: 'level', target: '7', k: 1 }, 0), /Poste inconnu/);
  assert.throws(() => E.act(s, { type: 'level', target: '__proto__', k: 1 }, 0), /Poste inconnu/);
  E.act(s, { type: 'level', target: '0', k: 'next' }, 0);
  assert.equal(s.rooms[0].lvl, 10, 'jusqu\'au palier 10 (×2)');
  assert.equal(E.roomRate(s, 0, {}, 0), 20);
  const k = E.maxLevels(s, 'regie');
  E.act(s, { type: 'level', target: 'regie', k: 'max' }, 0);
  assert.equal(s.regie.lvl, 1 + k);
  assert.ok(s.coins >= 0);
  s.coins = E.ROOMS[1].unlock;
  assert.throws(() => E.act(s, { type: 'open' }, 0), /Ton QG accueille 1 salle/);
  // QG : pièces + Hype (activité réelle) obligatoires
  s.coins = 1e9;
  assert.throws(() => E.act(s, { type: 'hq', hype: 100 }, 0), /Il te faut 1.300 ⚡ Hype/);
  E.act(s, { type: 'hq', hype: 1300 }, 0);
  assert.equal(s.hq, 2);
  assert.equal(s.hypeSpent, 1300);
  assert.equal(E.maxRooms(2), 2);
  assert.equal(E.capOf(s), 75);
  assert.throws(() => E.act(s, { type: 'level', target: '0', k: 70 }, 0), /Niveau max 75/);
  s.coins = E.ROOMS[1].unlock;
  E.act(s, { type: 'open' }, 0);
  assert.equal(s.rooms.length, 2);
  assert.ok(E.ROOMS.length >= 40, 'toujours une salle de plus à ouvrir (antennes)');

  assert.throws(() => E.act(s, { type: 'prestige' }, 0), /Pas encore de trophée/);
  E.earn(s, 1e15);
  assert.equal(E.trophiesGain(s), 392, '8 × (15 − 8)²');
  s.gems = 7;
  E.act(s, { type: 'prestige' }, 5);
  assert.equal(s.trophies, 392);
  assert.equal(s.coins, 0);
  assert.equal(s.rooms.length, 1);
  assert.equal(s.gems, 7, 'les gemmes restent');
  assert.equal(s.hq, 2, 'le QG reste (il vient de l\'activité réelle)');
  assert.equal(E.divisionName(s.prestiges), 'Division 4');
  assert.equal(s.earnedTotal, 1e15, 'le total reste (récompenses, trophées suivants)');
  assert.ok(Math.abs(E.globalMult(s) - 8.84) < 1e-9, '+2 % par trophée');
});

test('moteur : toujours 3 missions, récompense = pièces + gemmes', () => {
  const s = E.create(0);
  assert.equal(s.missions.length, 3);
  for (let n = 0; n < 12; n++) {
    const m = s.missions[0];
    if (n === 0) assert.throws(() => E.claimMission(s, m.id, 0), /pas encore terminée/);
    if (m.kind === 'earn') E.earn(s, m.goal);
    else if (m.kind === 'level') E.postOf(s, m.target).lvl = m.goal;
    else if (m.kind === 'hire') E.postOf(s, m.target).mgr = true;
    else if (m.kind === 'open') while (s.rooms.length < m.goal) s.rooms.push({ lvl: 1, mgr: false, shift: 0, ab: 0, abReady: 0 });
    const gems = s.gems;
    const r = E.claimMission(s, m.id, 0);
    assert.ok(r.gained > 0 && s.gems === gems + r.gems);
    assert.equal(s.missions.length, 3);
    for (const x of s.missions) assert.ok(E.missionLabel(x).length > 5, E.missionLabel(x));
  }
});

test('moteur : grands nombres façon Idle Miner', () => {
  assert.equal(E.fmt(999), '999');
  assert.equal(E.fmt(1500), '1,50 K');
  assert.equal(E.fmt(2.5e9), '2,50 B');
  assert.equal(E.fmt(1e15), '1,00aa');
  assert.equal(E.fmt(3e27), '3,00ae');
  assert.equal(E.parseBig('1aa'), 1e15);
  assert.equal(E.parseBig('1ae'), 1e27);
  assert.equal(E.parseBig('500T'), 5e14);
  assert.ok(Number.isNaN(E.parseBig('1zzz')));
});

// ── Skins et pass (moteur) ──────────────────────────────────────────────────────
test('moteur : skins (achat, équipement), boutique du jour, pass saison', () => {
  const s = E.create(0);
  assert.equal(s.cos.eq.outfit, 'outfit:k13');
  assert.throws(() => E.buyCosmetic(s, 'outfit:cyber'), /Il te faut 800/);
  assert.throws(() => E.buyCosmetic(s, 'outfit:maillot'), /ne s'achète pas/, 'le skin maillot ne s\'achète jamais');
  assert.throws(() => E.buyCosmetic(s, 'outfit:pro'), /ne s'achète pas/, 'skins du pass : pas en boutique');
  s.gems = 1000;
  E.buyCosmetic(s, 'outfit:cyber');
  assert.equal(s.gems, 200);
  assert.throws(() => E.act(s, { type: 'equip', id: 'outfit:or' }, 0), /n'as pas/);
  E.act(s, { type: 'equip', id: 'outfit:cyber' }, 0);
  assert.equal(s.cos.eq.outfit, 'outfit:cyber');
  const shop = E.dailyShop('2026-12-10');
  assert.equal(shop.length, 4);
  assert.deepEqual(E.dailyShop('2026-12-10'), shop, 'la même pour tout le monde');
  assert.ok(shop.every(id => E.COS_BY_ID[id].src === 'shop'));

  s.pass = { id: 'S1', xp: 3500, premium: false, free: [], prem: [] };
  assert.equal(E.passTier(s), 3);
  E.claimPass(s, 3, 'free', 0);
  assert.ok(s.cos.owned.includes('neon:violet'));
  assert.throws(() => E.claimPass(s, 3, 'free', 0), /Déjà/);
  assert.throws(() => E.claimPass(s, 4, 'free', 0), /pas encore atteint/);
  assert.throws(() => E.claimPass(s, 1, 'prem', 0), /premium/);
  s.pass.premium = true;
  E.claimPass(s, 1, 'prem', 0);
  assert.ok(s.cos.owned.includes('outfit:pro'));
});

// ── Serveur ─────────────────────────────────────────────────────────────────────
let db, tycoon, uid;
test.before(async () => {
  db = require('../backend/models/db');
  await db.initDb();
  db.dbRun("INSERT INTO users (username, points) VALUES ('joueur', 5000)");
  uid = db.dbGet("SELECT id FROM users WHERE username='joueur'").id;
  tycoon = require('../backend/services/tycoon');
  tycoon.saveSettings({ launch: '2020-01-01', pass: { id: 'T1', name: 'Test', from: '2020-01-01', to: '2099-12-31', gems: 950 } });
});
test.after(() => { db.dbFlush(); fs.rmSync(tmp, { recursive: true, force: true }); });
const saved = () => JSON.parse(db.dbGet('SELECT data FROM tycoon WHERE user_id=?', [uid]).data);
const put = s => { db.dbRun('UPDATE tycoon SET data=? WHERE user_id=?', [JSON.stringify(s), uid]); tycoon._clearCache(); };
const activity = (n, reason = 'challenge') => db.dbRun("INSERT INTO points_log (user_id, delta, reason, label) VALUES (?,?,?,'test')", [uid, n, reason]);

test('serveur : partie créée, actions vérifiées, coffre = bonus quotidien + jeu', async () => {
  const v = await tycoon.state(uid);
  assert.equal(v.ok, true);
  assert.equal(v.state.hq, 1);
  assert.equal(v.hype.available, 0);
  assert.equal(v.chestReady, true);
  assert.deepEqual(v.packs, [], 'pas de vente sans Stripe configuré');
  await assert.rejects(() => tycoon.action(uid, { type: 'level', target: '0', k: 5 }), /Pas assez de pièces/);
  await assert.rejects(() => tycoon.action(uid, { type: 'triche' }), /Action inconnue/);
  const pts0 = db.dbGet('SELECT points FROM users WHERE id=?', [uid]).points;
  const c = await tycoon.action(uid, { type: 'chest' });
  assert.equal(c.result.gems, 5);
  assert.ok(c.result.daily && c.result.daily.points > 0 && c.result.daily.streak === 1, 'série du jour K13 Loyalty incluse');
  assert.ok(db.dbGet('SELECT points FROM users WHERE id=?', [uid]).points > pts0);
  assert.ok(c.hype.total > 0, 'la série du jour donne de la Hype');
  await assert.rejects(() => tycoon.action(uid, { type: 'chest' }), /déjà ouvert/);
});

test('serveur : Hype = activité réelle seulement, QG, vraies récompenses une fois', async () => {
  const v0 = await tycoon.state(uid);
  activity(5000, 'game'); activity(5000, 'shop'); activity(5000, 'tycoon'); activity(5000, 'jersey');
  const v1 = await tycoon.state(uid);
  assert.equal(v1.hype.total, v0.hype.total, 'jeux, boutique, maillot, tycoon : pas de Hype');
  activity(60000);
  const v2 = await tycoon.state(uid);
  assert.equal(v2.hype.total, v0.hype.total + 60000);
  assert.ok(v2.hype.sources.some(x => x.reason === 'challenge'));
  assert.ok(v2.state.pass.xp >= 60000, 'la Hype fait avancer le pass');

  // Monter le QG jusqu'au niveau 10 : code -5 %
  const s = saved(); s.coins = 1e30; put(s);
  let last;
  for (let n = 0; n < 9; n++) last = await tycoon.action(uid, { type: 'hq' });
  assert.equal(last.state.hq, 10);
  const all = [];
  for (const x of [last]) all.push(...x.unlocked);
  const v3 = await tycoon.state(uid);
  assert.equal(v3.codes.length, 1);
  assert.equal(v3.codes[0].discount, 5);
  assert.match(v3.codes[0].code, /^K13Q-[A-Z0-9]{6}$/);
  assert.ok(v3.state.gems >= 100, 'QG 5 : 100 gemmes');
  assert.deepEqual(v3.rewards.filter(r => r.done).map(r => r.hq), [5, 10]);
  const again = await tycoon.state(uid);
  assert.equal(again.unlocked.length, 0, 'jamais deux fois');
  assert.equal(db.dbGet("SELECT COUNT(*) AS n FROM promo_codes WHERE user_id=? AND tier='tycoon'", [uid]).n, 1);
  // Plus assez de Hype : bloqué
  const s2 = saved(); s2.hypeSpent = v3.hype.total; put(s2);
  await assert.rejects(() => tycoon.action(uid, { type: 'hq' }), /Hype/);
});

test('serveur : pass premium en gemmes, skins, boosts, échange de points', async () => {
  const s = saved(); s.gems = 2000; s.pass.xp = 5200; put(s);
  const b = await tycoon.action(uid, { type: 'passbuy' });
  assert.equal(b.state.pass.premium, true);
  assert.equal(b.state.gems, 1050);
  await assert.rejects(() => tycoon.action(uid, { type: 'passbuy' }), /déjà/);
  const p = await tycoon.action(uid, { type: 'pass', tier: 1, track: 'prem' });
  assert.ok(p.state.cos.owned.includes('outfit:pro'));
  const k = await tycoon.action(uid, { type: 'skin', id: 'neon:rose' });
  assert.ok(k.state.cos.owned.includes('neon:rose'));
  const e = await tycoon.action(uid, { type: 'equip', id: 'neon:rose' });
  assert.equal(e.state.cos.eq.neon, 'neon:rose');
  assert.ok(e.cosmetics.find(c => c.id === 'outfit:maillot').secret, 'skin maillot secret avant les précommandes');
  const w = await tycoon.action(uid, { type: 'gemshop', item: 'warp_2h' });
  assert.ok(w.result.gained > 0);
  db.dbRun('UPDATE users SET points=2000 WHERE id=?', [uid]);
  await tycoon.action(uid, { type: 'exchange' });
  assert.equal(db.dbGet('SELECT points FROM users WHERE id=?', [uid]).points, 1500);
});

test('serveur : achats Stripe crédités une fois, remboursement', async () => {
  let sent = null;
  const fakeStripe = { post: async (p, body) => { sent = { p, body }; return { url: 'https://checkout.stripe.com/x' }; } };
  const r = await tycoon.buyGems(uid, 'p2', { stripe: fakeStripe });
  assert.equal(r.url, 'https://checkout.stripe.com/x');
  assert.equal(sent.body.line_items[0].price_data.unit_amount, 999);
  assert.deepEqual(sent.body.metadata, { k13_kind: 'gems', user_id: String(uid), gems: '1100', pack: 'p2' });
  assert.match(sent.body.custom_text.submit.message, /renonces au droit de rétractation.*ni remboursables ni échangeables contre de l'argent/);
  await assert.rejects(() => tycoon.buyGems(uid, 'p9', { stripe: fakeStripe }), /Pack introuvable/);
  const g0 = saved().gems;
  const session = { id: 'cs_1', payment_intent: 'pi_1', payment_status: 'paid', amount_total: 999, metadata: sent.body.metadata };
  assert.equal(tycoon.creditPurchase({ ...session, payment_status: 'unpaid' }).status, 'ignored');
  assert.equal(tycoon.creditPurchase(session).status, 'credited');
  assert.equal(tycoon.creditPurchase(session).status, 'duplicate');
  assert.equal(saved().gems, g0 + 1100);
  assert.equal(tycoon.refundPurchase({ payment_intent: 'pi_1' }).status, 'refunded');
  assert.equal(saved().gems, g0);
});

test('serveur : division, classement, réglages', async () => {
  const s = saved(); E.earn(s, 1e18); put(s);
  const p = await tycoon.action(uid, { type: 'prestige' });
  assert.ok(p.state.trophies > 0);
  assert.equal(p.state.hq, 10, 'le QG reste');
  const lb = tycoon.leaderboard(uid);
  assert.equal(lb.top[0].me, true);
  assert.equal(lb.top[0].hq, 10);
  assert.equal(lb.top[0].division, 'Division 4');
  assert.throws(() => tycoon.saveSettings({ rewards: [{ hq: 99, type: 'promo', value: 5 }] }), /Niveau de QG/);
  assert.throws(() => tycoon.saveSettings({ rewards: [{ hq: 12, type: 'promo', value: 15 }] }), /5, 10 ou 20/);
  assert.throws(() => tycoon.saveSettings({ rewards: [{ hq: 12, type: 'cos', value: 'outfit:inconnu' }] }), /Skin inconnu/);
  const c = tycoon.saveSettings({ rewards: [{ hq: 12, type: 'promo', value: 10 }] });
  assert.equal(c.rewards.length, 1);
  assert.equal(tycoon.stats().players, 1);
});
