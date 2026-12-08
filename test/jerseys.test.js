'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { memoryDb, stripeSession, lineItem } = require('./helpers');
const { parseOrder } = require('../backend/services/jerseys/order-parser');
const { createOrderStore } = require('../backend/services/jerseys/order-store');
const { createBuyerMatcher } = require('../backend/services/jerseys/buyer-matcher');
const { createRewarder } = require('../backend/services/jerseys/rewards');
const { createJerseyService } = require('../backend/services/jerseys/jersey-service');
const { createJerseySheet, orderRows, parisDateFormula, separatorFor } =require('../backend/services/jerseys/jersey-sheet');
const { paidEmbed } = require('../backend/services/jerseys/staff-notifier');

const silent = { log() {}, warn() {} };

// ── Lecture d'une session Stripe ───────────────────────────────────────────────
test('parser : session complète', () => {
  const o = parseOrder(stripeSession(), [lineItem({ quantity: 2, amount: 15998 }), lineItem({ name: 'Casquette', metadata: { k13_type: 'article' } })]);
  assert.equal(o.ref, 'K13-0042');
  assert.equal(o.email, 'jean.dupont@example.com');
  assert.deepEqual(o.name, { full: 'Jean De La Fontaine', first: 'Jean', last: 'De La Fontaine' });
  assert.deepEqual(o.address, { line: '1 rue des Lilas, Bât. B', postalCode: '34000', city: 'Montpellier', country: 'FR' });
  assert.equal(o.discordHint, '@Blykko');
  assert.equal(o.items.length, 1, 'la casquette est ignorée');
  assert.equal(o.jerseyCount, 2);
  assert.deepEqual([o.items[0].size, o.items[0].flocageName, o.items[0].flocageNumber], ['M', 'BLYKKO', '7']);
  assert.ok(o.paid && o.isJersey);
});

test('parser : ancienne session (description seule) et point relais', () => {
  const s = stripeSession({ collected_information: null, metadata: { relais: 'BE-0042 Librairie' }, custom_fields: [] });
  const o = parseOrder(s, [lineItem({ metadata: {}, description: 'Taille XL · Flocage MAO 13' })]);
  assert.deepEqual([o.items[0].size, o.items[0].flocageName, o.items[0].flocageNumber], ['XL', 'MAO', '13']);
  assert.equal(o.address.line, 'Point relais BE-0042 Librairie');
  assert.equal(o.address.country, 'FR', 'pays de facturation Stripe en priorité');
  assert.equal(o.discordHint, null);
  assert.equal(o.name.first, 'Jean');
});

test('parser : panier sans maillot ou non payé', () => {
  assert.equal(parseOrder(stripeSession(), [lineItem({ name: 'Casquette', metadata: { k13_type: 'article' } })]).isJersey, false);
  assert.equal(parseOrder(stripeSession({ payment_status: 'unpaid' }), [lineItem()]).paid, false);
});

// ── Recherche de l'acheteur ────────────────────────────────────────────────────
test('matcher : ID Discord, pseudo connu, pseudo du serveur, e-mail', async () => {
  const users = [{ id: 1, discord_id: '111111111111111111', discord_username: 'Blykko' }, { id: 2, discord_id: '222222222222222222', email: 'x@y.fr' }];
  const match = createBuyerMatcher({
    userByDiscordId: id => users.find(u => u.discord_id === id),
    userByDiscordName: n => users.find(u => u.discord_username?.toLowerCase() === n.toLowerCase()),
    userByEmail: e => users.find(u => u.email === e),
    findGuildMemberId: async n => (n === 'nouveau' ? '333333333333333333' : null),
  });
  assert.deepEqual(await match({ discordHint: '<@111111111111111111>' }), { userId: 1, discordId: '111111111111111111' });
  assert.deepEqual(await match({ discordHint: '@blykko' }), { userId: 1, discordId: '111111111111111111' });
  assert.deepEqual(await match({ discordHint: 'nouveau', email: 'X@Y.fr' }), { userId: 2, discordId: '333333333333333333' });
  assert.deepEqual(await match({ discordHint: 'inconnu', email: 'x@y.fr' }), { userId: 2, discordId: '222222222222222222' });
  assert.deepEqual(await match({ discordHint: null, email: 'personne@k13.fr' }), { userId: null, discordId: null });
});

test('matcher : une panne de la recherche Discord ne bloque pas', async () => {
  const match = createBuyerMatcher({ userByDiscordId: () => undefined, userByDiscordName: () => undefined,
    userByEmail: () => ({ id: 9, discord_id: null }), findGuildMemberId: async () => { throw new Error('API Discord HS'); } });
  assert.deepEqual(await match({ discordHint: 'quelqu1', email: 'a@b.fr' }), { userId: 9, discordId: null });
});

// ── Service complet avec base en mémoire et doublures ──────────────────────────
async function setup({ session = stripeSession(), items = [lineItem()], sheetFails = false, users = [] } = {}) {
  const db = await memoryDb();
  for (const u of users) db.dbRun('INSERT INTO users (id,username,discord_id,discord_username,email) VALUES (?,?,?,?,?)', [u.id, u.username, u.discord_id, u.discord_username, u.email]);
  const store = createOrderStore(db);
  const calls = { points: [], roles: [], sheet: [], status: [], staff: [], refunds: [] };
  const addPoints = (userId, pts, reason) => { calls.points.push([userId, pts, reason]); db.dbRun('UPDATE users SET points=points+? WHERE id=?', [pts, userId]); };
  const assignRole = async (discordId, roleId) => { calls.roles.push([discordId, roleId]); return true; };
  const sheet = {
    async appendOrder(order, label) { if (sheetFails) throw new Error('quota'); calls.sheet.push([order.ref, label]); },
    async setStatus(sid, status) { calls.status.push([sid, status]); },
  };
  const notifier = { async orderPaid(o) { calls.staff.push(o.order_ref); return true; }, async orderRefunded(o) { calls.refunds.push(o.order_ref); } };
  const getUser = id => db.dbGet('SELECT * FROM users WHERE id=?', [id]);
  const service = createJerseyService({
    store, getUser, sheet, notifier, log: silent,
    loadOrder: async () => parseOrder(session, items),
    matchBuyer: createBuyerMatcher({
      userByDiscordId: id => db.dbGet('SELECT id,discord_id FROM users WHERE discord_id=?', [id]),
      userByDiscordName: n => db.dbGet('SELECT id,discord_id FROM users WHERE LOWER(discord_username)=LOWER(?)', [n]),
      userByEmail: e => db.dbGet('SELECT id,discord_id FROM users WHERE email=?', [e]),
      findGuildMemberId: async () => null,
    }),
    reward: createRewarder({ store, addPoints, assignRole, points: 20000, roleId: 'ROLE_ULTRA' }),
  });
  const paidEvent = { type: 'checkout.session.completed', data: { object: { id: session.id } } };
  return { db, store, calls, service, paidEvent };
}

const MEMBER = { id: 7, username: 'blykko', discord_id: '111111111111111111', discord_username: 'Blykko', email: 'autre@k13.fr' };

test('service : commande payée → points, rôle, Sheet, staff, une seule fois', async () => {
  const { db, calls, service, paidEvent } = await setup({ users: [MEMBER] });
  const r = await service.handleEvent(paidEvent);
  assert.equal(r.status, 'processed');
  assert.deepEqual(calls.points, [[7, 20000, 'jersey']]);
  assert.deepEqual(calls.roles, [['111111111111111111', 'ROLE_ULTRA']]);
  assert.deepEqual(calls.sheet, [['K13-0042', '@Blykko']]);
  assert.deepEqual(calls.staff, ['K13-0042']);

  // Stripe renvoie le même événement (et l'événement « async » de la même session) : rien n'est refait
  await service.handleEvent(paidEvent);
  await service.handleEvent({ ...paidEvent, type: 'checkout.session.async_payment_succeeded' });
  assert.equal(calls.points.length, 1);
  assert.equal(calls.roles.length, 1);
  assert.equal(calls.sheet.length, 1);
  assert.equal(calls.staff.length, 1);
  assert.equal(db.dbGet('SELECT points FROM users WHERE id=7').points, 20000);
  assert.equal(db.dbGet('SELECT COUNT(*) AS c FROM jersey_orders').c, 1);
});

test('service : acheteur inconnu → file « à rattacher », points donnés à la connexion (même e-mail)', async () => {
  const session = stripeSession({ custom_fields: [] });
  const { db, calls, service, paidEvent } = await setup({ session });
  await service.handleEvent(paidEvent);
  assert.equal(service.countUnlinked(), 1);
  assert.equal(calls.points.length, 0);
  assert.equal(calls.staff.length, 1, 'le staff est prévenu même sans rattachement');

  // Le membre s'inscrit avec un e-mail Discord vérifié identique
  db.dbRun('INSERT INTO users (id,username,discord_id,email) VALUES (12,?,?,?)', ['jean', '999999999999999999', 'jean.dupont@example.com']);
  await service.onUserLogin(12);
  assert.deepEqual(calls.points, [[12, 20000, 'jersey']]);
  assert.deepEqual(calls.roles, [['999999999999999999', 'ROLE_ULTRA']]);
  assert.equal(service.countUnlinked(), 0);
  await service.onUserLogin(12);
  assert.equal(calls.points.length, 1, 'pas de double crédit à la connexion suivante');
});

test('service : rattachement manuel depuis l\'admin', async () => {
  const { db, calls, service, paidEvent, store } = await setup({ session: stripeSession({ custom_fields: [] }) });
  await service.handleEvent(paidEvent);
  db.dbRun('INSERT INTO users (id,username,discord_id) VALUES (3,?,?)', ['mao', '444444444444444444']);
  const id = store.bySession('cs_test_123').id;
  const o = await service.linkUser(id, 3);
  assert.equal(o.points_awarded, 1);
  assert.equal(o.role_given, 1);
  await assert.rejects(service.linkUser(id, 3), /déjà rattachée/);
  assert.equal(calls.points.length, 1);
});

test('service : panier sans maillot ignoré, paiement différé attendu', async () => {
  const a = await setup({ items: [lineItem({ name: 'Casquette', metadata: { k13_type: 'article' } })] });
  assert.equal((await a.service.handleEvent(a.paidEvent)).status, 'ignored');
  const b = await setup({ session: stripeSession({ payment_status: 'unpaid' }) });
  assert.equal((await b.service.handleEvent(b.paidEvent)).status, 'unpaid');
  assert.equal(b.db.dbGet('SELECT COUNT(*) AS c FROM jersey_orders').c, 0);
  assert.equal((await b.service.handleEvent({ type: 'customer.created', data: { object: {} } })).status, 'ignored');
});

test('service : Sheet en panne → erreur pour que Stripe rejoue, points déjà donnés une seule fois', async () => {
  const ctx = await setup({ users: [MEMBER], sheetFails: true });
  await assert.rejects(ctx.service.handleEvent(ctx.paidEvent), /Sheet : quota/);
  assert.equal(ctx.calls.points.length, 1);
  assert.equal(ctx.calls.staff.length, 1);
  await assert.rejects(ctx.service.handleEvent(ctx.paidEvent));
  assert.equal(ctx.calls.points.length, 1, 'le rejeu ne recrédite pas');
  assert.equal(ctx.calls.staff.length, 1, 'le rejeu ne renvoie pas le message staff');
});

test('service : remboursement → statut, Sheet et staff', async () => {
  const { calls, service, paidEvent, store } = await setup({ users: [MEMBER] });
  await service.handleEvent(paidEvent);
  const refund = { type: 'charge.refunded', data: { object: { payment_intent: 'pi_123', refunded: true } } };
  assert.equal((await service.handleEvent(refund)).status, 'refund');
  assert.equal(store.bySession('cs_test_123').status, 'refunded');
  assert.deepEqual(calls.status, [['cs_test_123', 'refunded']]);
  assert.deepEqual(calls.refunds, ['K13-0042']);
  assert.equal((await service.handleEvent(refund)).status, 'unchanged');
  assert.equal((await service.handleEvent({ type: 'charge.refunded', data: { object: { payment_intent: 'pi_autre', refunded: true } } })).status, 'ignored');
});

// ── Google Sheet ───────────────────────────────────────────────────────────────
function fakeSheets(locale) {
  const state = { tabs: [{ sheetId: 0, title: 'Feuille 1' }], values: {}, appended: [], requests: [] };
  return {
    state,
    ...(locale && { locale: async () => locale }),
    async sheets() { return state.tabs; },
    async batchUpdate(reqs) {
      state.requests.push(...reqs);
      for (const r of reqs) if (r.addSheet) state.tabs.push({ sheetId: state.tabs.length + 10, title: r.addSheet.properties.title });
    },
    async setValues(range, values) { state.values[range] = values; },
    async getValues() { return [['cs_autre'], ['cs_test_123'], ['cs_test_123']]; },
    async append(range, rows) { state.appended.push(...rows); },
  };
}

test('sheet : onglets, formules et graphiques créés une seule fois, lignes ajoutées', async () => {
  const sheets = fakeSheets();
  const sheet = createJerseySheet({ sheets });
  const order = parseOrder(stripeSession(), [lineItem({ quantity: 2, amount: 15998 })]);
  await sheet.appendOrder(order, 'Blykko');
  await sheet.appendOrder(order, 'Blykko');
  assert.deepEqual(sheets.state.tabs.map(t => t.title), ['Feuille 1', 'Commandes', 'Stats']);
  assert.equal(sheets.state.requests.filter(r => r.addChart).length, 4);
  assert.equal(sheets.state.values['Commandes!A1:R1'][0][17], 'ID Stripe');
  assert.match(sheets.state.values['Stats!A2'][0][0], /^=IFERROR\(QUERY\(Commandes!A2:R, "select toDate\(A\), sum\(N\), sum\(O\) where A is not null and P != 'Remboursée'/);
  assert.equal(sheets.state.appended.length, 2);

  const rows = await sheet.setStatus('cs_test_123', 'refunded');
  assert.equal(rows, 2);
  assert.deepEqual(sheets.state.values.P3, undefined);
  assert.deepEqual(sheets.state.values['Commandes!P3'], [['Remboursée']]);
  assert.deepEqual(sheets.state.values['Commandes!P4'], [['Remboursée']]);
});

test('sheet : classeur en français → « ; » entre les arguments, Stats réécrit sans recréer les graphiques', async () => {
  assert.equal(separatorFor('fr_FR'), ';');
  assert.equal(separatorFor('en_US'), ',');
  const sheets = fakeSheets('fr_FR');
  sheets.state.tabs.push({ sheetId: 1, title: 'Commandes' }, { sheetId: 2, title: 'Stats' });
  sheets.state.values['Stats!L2'] = [['ancienne formule cassée']];
  await createJerseySheet({ sheets }).appendOrder(parseOrder(stripeSession(), [lineItem()]), 'Blykko');
  assert.equal(sheets.state.requests.filter(r => r.addChart).length, 0, 'graphiques existants conservés');
  assert.equal(sheets.state.values['Stats!L2'][0][1], '=SUMIF(Commandes!P2:P; "<>Remboursée"; Commandes!N2:N)');
  assert.match(sheets.state.values['Stats!A2'][0][0], /^=IFERROR\(QUERY\(Commandes!A2:R; "select toDate\(A\), sum\(N\)/, 'virgules gardées dans la requête');
  assert.equal(sheets.state.values['Stats!D2'][1][0], '=SCAN(0; C3:C; LAMBDA(acc; x; IF(x=""; ; acc + x)))');
  assert.equal(sheets.state.appended[0][0], '=DATE(2026;1;1)+TIME(1;0;0)');
});

test('sheet : ligne complète, texte protégé contre les formules', () => {
  const order = parseOrder(stripeSession({ customer_details: { email: 'a@b.fr', phone: '+33612345678', name: '=HYPERLINK("x") Pirate' }, collected_information: null }), [lineItem()]);
  const [row] = orderRows(order, 'Blykko');
  assert.equal(row.length, 18);
  assert.equal(row[0], '=DATE(2026,1,1)+TIME(1,0,0)', 'heure de Paris');
  assert.equal(row[3], `'=HYPERLINK("x")`, 'le prénom ne devient pas une formule');
  assert.equal(row[5], "'+33612345678");
  assert.equal(row[12], "'7");
  assert.equal(row[13], 1);
  assert.equal(row[14], 79.99);
  assert.equal(row[15], 'Payée');
  assert.equal(row[17], 'cs_test_123');
  assert.equal(parisDateFormula('2027-07-01T12:30:05Z'), '=DATE(2027,7,1)+TIME(14,30,5)', 'heure d\'été');
});

// ── Message staff ──────────────────────────────────────────────────────────────
test('message staff : aucune donnée personnelle', () => {
  const order = { order_ref: 'K13-0042', jersey_count: 2, amount_cents: 15998, user_id: 7, discord_id: '111', created_at: '2027-01-05 10:00:00' };
  const json = JSON.stringify(paidEmbed({ ...order, items: [{ quantity: 2, size: 'M' }] }, { points: 20000, adminUrl: 'https://loyalty.k13.test' }).toJSON());
  assert.match(json, /K13-0042/);
  assert.match(json, /2× M/);
  assert.match(json, /<@111>/);
  for (const secret of ['Dupont', 'Lilas', '34000', '+336', '@example.com']) assert.ok(!json.includes(secret), secret);
});
