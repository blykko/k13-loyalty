'use strict';
/**
 * Comptabilité : saisies /depense et /recette, synchro Stripe (nette des frais, maillots, remboursements,
 * virements hors totaux), synthèses, miroir Google Sheet et récap mensuel.
 */
const test = require('node:test');
const assert = require('node:assert');
const { memoryDb } = require('./helpers');
const { SCHEMA, createLedgerStore } = require('../backend/services/compta/ledger-store');
const { createComptaService, ComptaError, parseAmount, parseDay } = require('../backend/services/compta/compta-service');
const { toEntry } = require('../backend/services/compta/stripe-sync');
const { tables, createComptaSheet, TABS } = require('../backend/services/compta/compta-sheet');
const { monthSummary } = require('../backend/services/compta/summary');
const { createDiscordCompta } = require('../backend/services/compta/discord-compta');

const ts = iso => Math.floor(Date.parse(iso) / 1000);
const TXS = [
  { id: 'txn_1', type: 'charge', amount: 8999, fee: 155, net: 8844, created: ts('2026-11-03T10:00:00Z'), description: 'Commande K13-0042', source: { payment_intent: 'pi_jersey' } },
  { id: 'txn_2', type: 'charge', amount: 1500, fee: 48, net: 1452, created: ts('2026-11-05T10:00:00Z'), description: null, source: { payment_intent: 'pi_shop', description: 'Code promo' } },
  { id: 'txn_3', type: 'refund', amount: -1500, fee: 0, net: -1500, created: ts('2026-11-06T10:00:00Z'), description: null, source: { payment_intent: 'pi_shop' } },
  { id: 'txn_4', type: 'payout', amount: -8796, fee: 0, net: -8796, created: ts('2026-11-10T10:00:00Z'), source: {} },
  { id: 'txn_5', type: 'stripe_fee', amount: -200, fee: 0, net: -200, created: ts('2026-11-15T10:00:00Z'), description: 'Radar', source: null },
];

async function setup({ now = new Date('2026-12-01T09:30:00Z'), withSheet = false } = {}) {
  const db = await memoryDb();
  for (const s of SCHEMA.split(';').filter(x => x.trim())) db.dbRun(s);
  const store = createLedgerStore(db);
  const saved = new Map();
  const files = {
    async saveImage(prefix, buf) { const n = `${prefix}-abc.pdf`; saved.set(n, buf); return n; },
    async read(n) { return saved.get(n); }, async remove(n) { saved.delete(n); }, contentType: () => 'application/pdf',
  };
  const stripeCalls = [];
  const stripe = { async get(path, q) { stripeCalls.push([path, q]); return q.starting_after ? { data: TXS.slice(3), has_more: false } : { data: TXS.slice(0, 3), has_more: true }; } };
  const writes = [];
  const sheet = withSheet ? { async write(all) { writes.push(all.length); } } : null;
  const recaps = [];
  const clock = { now };
  const service = createComptaService({ store, stripe, isJersey: pi => pi === 'pi_jersey', sheet, files, notifier: { async recap(s) { recaps.push(s); } }, stripeSince: '2026-11-01', now: () => clock.now });
  return { db, store, service, saved, stripeCalls, writes, recaps, clock };
}

test('saisie : montants, dates, catégories', () => {
  assert.equal(parseAmount('49,90'), 4990);
  assert.equal(parseAmount('1 200 €'), 120000);
  assert.throws(() => parseAmount('-5'), ComptaError);
  assert.throws(() => parseAmount('abc'), ComptaError);
  assert.equal(parseDay('', '2026-12-08'), '2026-12-08');
  assert.equal(parseDay('3/12', '2026-12-08'), '2026-12-03');
  assert.equal(parseDay('03/12/25', '2026-12-08'), '2025-12-03');
  assert.throws(() => parseDay('31/12/2026', '2026-12-08'), /futur/);
  assert.throws(() => parseDay('30/02/2026', '2026-12-08'), ComptaError);
});

test('stripe : recettes nettes des frais, maillots, remboursement, virement, frais', () => {
  const e = TXS.map(t => toEntry(t, pi => pi === 'pi_jersey'));
  assert.deepEqual([e[0].kind, e[0].category, e[0].gross_cents, e[0].fee_cents, e[0].net_cents], ['recette', 'maillots', 8999, 155, 8844]);
  assert.equal(e[0].date, '2026-11-03');
  assert.equal(e[1].category, 'boutique');
  assert.equal(e[1].label, 'Code promo');
  assert.deepEqual([e[2].kind, e[2].net_cents], ['recette', -1500]);
  assert.deepEqual([e[3].kind, e[3].net_cents], ['virement', 8796]);
  assert.deepEqual([e[4].kind, e[4].category, e[4].net_cents], ['depense', 'frais_bancaires', 200]);
});

test('synchro Stripe : pagination, doublons ignorés, totaux sans double comptage des virements', async () => {
  const { service, stripeCalls, store } = await setup();
  assert.equal(await service.syncStripe(), 5);
  assert.equal(stripeCalls.length, 2);
  assert.deepEqual(stripeCalls[0][1].expand, ['data.source']);
  assert.equal(stripeCalls[1][1].starting_after, 'txn_3');
  assert.equal(await service.syncStripe(), 0, 'déjà importés');
  assert.equal(store.meta('stripe_since'), '2026-12-01');
  const s = service.month('2026-11');
  assert.equal(s.recettes, 8844 + 1452 - 1500);
  assert.equal(s.depenses, 200);
  assert.equal(s.frais, 155 + 48);
  assert.equal(s.virements, 8796);
  assert.equal(s.solde, 8844 + 1452 - 1500 - 200, 'le virement n\'est ni une recette ni une dépense');
  assert.deepEqual(s.recettesBy, { maillots: 8844, boutique: -48 });
});

test('dépenses et recettes manuelles : justificatif privé, suppression, Stripe protégé', async () => {
  const { service, saved, writes } = await setup({ withSheet: true });
  const d = await service.addDepense({ amount: '120', category: 'materiel', label: 'Casque', receipt: Buffer.from('%PDF-1.4'), by: 'blykko', date: '20/11/2026' });
  assert.equal(d.net_cents, 12000);
  assert.ok(saved.has(d.receipt));
  await assert.rejects(service.addDepense({ amount: '10', category: 'pizza', label: 'x' }), /Catégorie/);
  await assert.rejects(service.addDepense({ amount: '10', category: 'autre', label: ' ' }), /Description/);
  const r = await service.addRecette({ amount: '500', category: 'sponsor', label: 'Acme', date: '15/11/2026' });
  await assert.rejects(service.addRecette({ amount: '5', category: 'boutique', label: 'x' }), /automatiquement/);
  assert.equal(writes.length, 2, 'Sheet réécrit après chaque saisie');
  await service.syncStripe();
  const stripeEntry = service.recent(1)[0];
  await assert.rejects(service.remove(stripeEntry.id), /Stripe/);
  await service.remove(d.id);
  assert.ok(!saved.has(d.receipt), 'justificatif supprimé avec la dépense');
  assert.equal(service.month('2026-11').recettesBy.sponsor, 50000);
  assert.ok(r.id);
});

test('récap : le 1er du mois à l\'heure choisie, une seule fois', async () => {
  const { service, recaps, clock } = await setup({ now: new Date('2026-12-01T06:00:00Z') }); // 7 h à Paris
  await service.tick({ recapHour: 9 });
  assert.equal(recaps.length, 0);
  clock.now = new Date('2026-12-01T08:05:00Z');
  const d = await service.tick({ recapHour: 9 });
  assert.equal(d.recap, '2026-11');
  assert.equal(recaps[0].monthLabel, 'novembre 2026');
  await service.tick({ recapHour: 9 });
  assert.equal(recaps.length, 1);
});

test('Google Sheet : onglets, lignes, synthèse mensuelle et bilan annuel', async () => {
  const { service, store } = await setup();
  await service.syncStripe();
  await service.addDepense({ amount: '60', category: 'deplacements', label: 'Train LAN', receipt: Buffer.from('%PDF'), date: '02/10/2026' });
  const t = tables(store.all(), { receiptUrl: n => `https://k13.test/api/admin/compta/receipts/${n}` });
  assert.equal(t.recettes.length, 1 + 3);
  assert.equal(t.depenses.length, 1 + 2);
  assert.match(t.depenses[1][4], /receipts\/justif-2026-10-02/);
  assert.equal(t.virements.length, 2);
  assert.deepEqual(t.mensuel.map(r => r[0]), ['Mois', "'2026-10", "'2026-11"]);
  assert.equal(t.mensuel[2][4], (8844 + 1452 - 1500 - 200 - 6000) / 100, 'solde cumulé');
  const result = t.annuel.find(r => r[0] === 'RÉSULTAT');
  assert.equal(result[1], (8844 + 1452 - 1500 - 200 - 6000) / 100);
  assert.ok(t.depenses.every(r => !String(r[2]).startsWith('=')), 'aucune formule injectée');

  const calls = [];
  const sheets = {
    tabs: [{ sheetId: 0, title: 'Feuille 1' }],
    async sheets() { return this.tabs; },
    async batchUpdate(req) { calls.push(['batch', req]); for (const r of req) if (r.addSheet) this.tabs.push({ sheetId: this.tabs.length, title: r.addSheet.properties.title }); },
    async clear(r) { calls.push(['clear', r]); },
    async setValues(r, v) { calls.push(['set', r, v.length]); },
  };
  const sheet = createComptaSheet({ sheets, receiptUrl: n => n });
  await sheet.write(store.all());
  await sheet.write(store.all());
  const adds = calls.filter(c => c[0] === 'batch').flatMap(c => c[1]).filter(r => r.addSheet).map(r => r.addSheet.properties.title);
  assert.deepEqual(adds, Object.values(TABS), 'onglets créés une seule fois');
  assert.equal(calls.filter(c => c[0] === 'batch').flatMap(c => c[1]).filter(r => r.addChart).length, 3);
  assert.ok(calls.some(c => c[0] === 'set' && c[1].startsWith("'Synthèse mensuelle'!A1")));
});

test('discord : commandes staff, réponses éphémères, récap avec graphiques', async () => {
  const { service, store } = await setup();
  await service.syncStripe();
  const sent = [];
  const channel = { send: async m => sent.push(m) };
  const d = createDiscordCompta({ service, store, channelId: 'c', roleIds: ['admin'], getClient: () => ({ isReady: () => true, channels: { fetch: async () => channel } }), fetchFile: async () => Buffer.from('%PDF-1.4') });
  assert.deepEqual(d.commands.map(c => c.toJSON().name), ['depense', 'recette', 'compta']);
  const replies = [];
  const i = (command, opts, staff = true) => ({
    commandName: command, isChatInputCommand: () => true,
    member: { roles: { cache: new Set(staff ? ['admin'] : []) } }, memberPermissions: { has: () => false }, user: { username: 'blykko' },
    options: { getString: k => opts[k] ?? null, getInteger: k => opts[k] ?? null, getAttachment: k => opts[k] ?? null },
    reply: async r => replies.push(r), deferReply: async () => {}, editReply: async r => replies.push(r),
  });
  await d.handle(i('depense', { montant: '35', categorie: 'abonnements', description: 'Canva', justificatif: { url: 'https://cdn.discordapp.com/x.pdf' } }));
  assert.match(replies.at(-1), /Dépense n°\d+ : 35,00 €.*justificatif enregistré/);
  await d.handle(i('compta', {}, false));
  assert.match(replies.at(-1).content, /Réservé au staff/);
  await d.handle(i('compta', { mois: '2026-11' }));
  assert.ok(replies.at(-1).embeds[0].data.title.includes('novembre 2026'));
  await d.notifier.recap(monthSummary(store.all(), '2026-11'));
  assert.equal(sent[0].files.length, 2, 'camembert + barres');
  assert.equal(await d.handle({ isChatInputCommand: () => true, commandName: 'points' }), false);
});
