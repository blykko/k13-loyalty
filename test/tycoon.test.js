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
  assert.throws(() => E.act(s, { type: 'open' }, 0), /Pas assez/);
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

// ── Serveur ─────────────────────────────────────────────────────────────────────
let db, tycoon, uid;
test.before(async () => {
  db = require('../backend/models/db');
  await db.initDb();
  db.dbRun("INSERT INTO users (username, points) VALUES ('joueur', 5000)");
  uid = db.dbGet("SELECT id FROM users WHERE username='joueur'").id;
  tycoon = require('../backend/services/tycoon');
});
test.after(() => { db.dbFlush(); fs.rmSync(tmp, { recursive: true, force: true }); });
const saved = () => JSON.parse(db.dbGet('SELECT data FROM tycoon WHERE user_id=?', [uid]).data);
const put = s => { db.dbRun('UPDATE tycoon SET data=? WHERE user_id=?', [JSON.stringify(s), uid]); tycoon._clearCache(); };

test('serveur : partie créée, actions vérifiées, coffre du jour', async () => {
  const v = await tycoon.state(uid);
  assert.equal(v.ok, true);
  assert.equal(v.state.rooms.length, 1);
  assert.equal(v.chestReady, true);
  assert.deepEqual(v.packs, [], 'pas de vente sans Stripe configuré');
  await assert.rejects(() => tycoon.action(uid, { type: 'level', target: '0', k: 5 }), /Pas assez de pièces/);
  await assert.rejects(() => tycoon.action(uid, { type: 'triche' }), /Action inconnue/);
  const c = await tycoon.action(uid, { type: 'chest' });
  assert.equal(c.result.gems, 5);
  assert.equal(c.state.gems, 5);
  await assert.rejects(() => tycoon.action(uid, { type: 'chest' }), /déjà ouvert/);
  assert.ok(saved().coins < 1e6, 'le navigateur ne peut pas s\'inventer des pièces');
});

test('serveur : récompenses réelles aux paliers (codes promo, gemmes, points), une seule fois', async () => {
  const s = saved();
  E.earn(s, 2e15); // passe 1B, 1T et 1aa
  put(s);
  const pts0 = db.dbGet('SELECT points FROM users WHERE id=?', [uid]).points;
  const v = await tycoon.state(uid);
  const texts = v.unlocked.map(u => u.text).join(' | ');
  assert.match(texts, /\+50 💎/);
  assert.match(texts, /\+1.000 pts K13 Loyalty/);
  assert.match(texts, /Code -5 % : K13T-[A-Z0-9]{6}/);
  assert.match(texts, /Badge 🚀 Magnat/);
  assert.equal(db.dbGet('SELECT points FROM users WHERE id=?', [uid]).points, pts0 + 1000);
  assert.equal(v.codes.length, 1);
  assert.equal(v.codes[0].discount, 5);
  assert.deepEqual(v.rewards.filter(r => r.done).map(r => r.at), ['1B', '1T', '1aa']);
  const again = await tycoon.state(uid);
  assert.equal(again.unlocked.length, 0, 'jamais deux fois');
  assert.equal(db.dbGet("SELECT COUNT(*) AS n FROM promo_codes WHERE user_id=? AND tier='tycoon'", [uid]).n, 1);
});

test('serveur : gemmes (boutique, échange de points), achats Stripe crédités une fois, remboursement', async () => {
  const s = saved(); s.gems = 35; put(s);
  await assert.rejects(() => tycoon.action(uid, { type: 'gemshop', item: 'x2_4h' }), /Il te faut 40/);
  const w = await tycoon.action(uid, { type: 'gemshop', item: 'warp_2h' });
  assert.equal(w.state.gems, 5);
  assert.ok(w.result.gained > 0);

  // Points → gemmes (sens unique, plafond par jour)
  db.dbRun('UPDATE users SET points=2000 WHERE id=?', [uid]);
  for (let n = 0; n < 4; n++) await tycoon.action(uid, { type: 'exchange' });
  assert.equal(db.dbGet('SELECT points FROM users WHERE id=?', [uid]).points, 0);
  db.dbRun('UPDATE users SET points=2000 WHERE id=?', [uid]);
  await tycoon.action(uid, { type: 'exchange' });
  await assert.rejects(() => tycoon.action(uid, { type: 'exchange' }), /Maximum 50 💎 par jour/);
  assert.equal(saved().gems, 55);

  // Achat : session Stripe vérifiée, crédit par le webhook une seule fois
  let sent = null;
  const fakeStripe = { post: async (p, body) => { sent = { p, body }; return { url: 'https://checkout.stripe.com/x' }; } };
  const r = await tycoon.buyGems(uid, 'p2', { stripe: fakeStripe });
  assert.equal(r.url, 'https://checkout.stripe.com/x');
  assert.equal(sent.p, '/checkout/sessions');
  assert.equal(sent.body.line_items[0].price_data.unit_amount, 999);
  assert.deepEqual(sent.body.metadata, { k13_kind: 'gems', user_id: String(uid), gems: '550', pack: 'p2' });
  assert.match(sent.body.custom_text.submit.message, /renonces au droit de rétractation.*ni remboursables ni échangeables contre de l'argent/);
  await assert.rejects(() => tycoon.buyGems(uid, 'p9', { stripe: fakeStripe }), /Pack introuvable/);

  const session = { id: 'cs_1', payment_intent: 'pi_1', payment_status: 'paid', amount_total: 999, metadata: sent.body.metadata };
  assert.equal(tycoon.creditPurchase({ ...session, payment_status: 'unpaid' }).status, 'ignored');
  assert.equal(tycoon.creditPurchase(session).status, 'credited');
  assert.equal(tycoon.creditPurchase(session).status, 'duplicate', 'webhook rejoué : pas de double crédit');
  assert.equal(saved().gems, 605);
  assert.equal(tycoon.refundPurchase({ payment_intent: 'pi_1' }).status, 'refunded');
  assert.equal(saved().gems, 55);
  assert.equal(tycoon.refundPurchase({ payment_intent: 'pi_1' }).status, 'ignored');
});

test('serveur : saison, classement, réglages des récompenses', async () => {
  const s = saved(); E.earn(s, 1e18); put(s);
  const p = await tycoon.action(uid, { type: 'prestige' });
  assert.ok(p.state.trophies > 0);
  assert.equal(p.state.rooms.length, 1);
  const lb = tycoon.leaderboard(uid);
  assert.equal(lb.top[0].me, true);
  assert.equal(lb.rank, 1);
  assert.throws(() => tycoon.saveSettings({ rewards: [{ at: 'n\'importe quoi', type: 'promo', value: 5 }] }), /Palier invalide/);
  assert.throws(() => tycoon.saveSettings({ rewards: [{ at: '1ae', type: 'promo', value: 15 }] }), /5, 10 ou 20/);
  const c = tycoon.saveSettings({ rewards: [{ at: '1ae', type: 'promo', value: 10 }] });
  assert.equal(c.rewards.length, 1);
  const st = tycoon.stats();
  assert.equal(st.players, 1);
  assert.equal(st.codes.n, 1);
});
