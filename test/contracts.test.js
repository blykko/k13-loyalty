'use strict';
/**
 * Rappels de fin de contrat : extraction minimale (nom + dates), confidentialité (rien d'autre n'est stocké
 * ni journalisé), saisie par le staff, rappels J-60 / J-30 / J-7 / J-0, commandes éphémères.
 */
const test = require('node:test');
const assert = require('node:assert');
const { memoryDb } = require('./helpers');
const { parseContract, findDates } = require('../backend/services/contracts/contract-parser');
const { SCHEMA, createContractStore } = require('../backend/services/contracts/contract-store');
const { createContractService, ContractError, parseDate } = require('../backend/services/contracts/contract-service');
const { createDiscordContracts } = require('../backend/services/contracts/discord-contracts');

const SECRET_PDF = `CONTRAT DE PRESTATION
Entre l'association K13 Esport et M. Jean DUPONT, ci-après « le joueur ».
Article 3 : Rémunération : 750 € brut par mois, prime de 2 000 € en cas de victoire.
Le présent contrat prend effet le 1er septembre 2026 et prendra fin le 31 août 2027.`;

async function setup(now = new Date('2026-12-08T10:00:00Z')) {
  const db = await memoryDb();
  db.dbRun(SCHEMA);
  const store = createContractStore(db);
  const calls = { remind: [], ask: [] };
  const notifier = { async remind(c, s) { calls.remind.push([c.id, s]); }, async askDate(c) { calls.ask.push(c.id); } };
  const clock = { now };
  const service = createContractService({ store, readPdf: async buf => buf.toString('utf8'), notifier, now: () => clock.now });
  return { db, store, service, calls, clock };
}
const pdf = (name, text) => ({ name, size: text.length, load: async () => Buffer.from(text, 'utf8') });

// ── Extraction ────────────────────────────────────────────────────────────────
test('extraction : nom et dates seulement, formulations courantes', () => {
  assert.deepEqual(parseContract({ message: 'Contrat de Jean Dupont', pdfText: SECRET_PDF }), { person: 'Jean Dupont', start: '2026-09-01', end: '2027-08-31' });
  assert.deepEqual(parseContract({ fileName: 'Contrat_lucas_martin_signe.pdf', pdfText: 'Contrat conclu du 01/09/2026 au 31/08/2027' }), { person: 'Lucas Martin', start: '2026-09-01', end: '2027-08-31' });
  assert.deepEqual(parseContract({ message: 'contrat joueur : Lucas Martin du 1er septembre 2026 au 31 août 2027' }).person, 'Lucas Martin');
  assert.deepEqual(findDates('date de fin : 30/06/27, date de début : 01/07/2026'), { start: '2026-07-01', end: '2027-06-30' });
  assert.deepEqual(findDates('Signé le 12/03/2026'), { start: null, end: null }, 'une date sans mot-clé n\'est pas devinée');
  assert.equal(findDates('du 01/09/2027 au 31/08/2026').end, null, 'fin avant début : on demande au staff');
  assert.equal(findDates('date de fin : 31/02/2027').end, null, 'date impossible');
});

// ── Confidentialité ───────────────────────────────────────────────────────────
test('confidentialité : ni texte, ni rémunération stockés ou journalisés', async () => {
  const { db, service } = await setup();
  const logs = [];
  const orig = { log: console.log, warn: console.warn, error: console.error };
  for (const k of Object.keys(orig)) console[k] = (...a) => logs.push(a.join(' '));
  try {
    const r = await service.ingest({ id: '111', url: 'https://discord.com/channels/1/2/111', content: 'Contrat de Jean Dupont', attachments: [pdf('contrat.pdf', SECRET_PDF)] });
    assert.equal(r.sure, true);
    assert.equal(r.contract.end_date, '2027-08-31');
  } finally { Object.assign(console, orig); }
  const dump = JSON.stringify(db.dbAll('SELECT * FROM contracts'));
  for (const secret of ['750', '2 000', 'Rémunération', 'prime', 'Article', 'K13 Esport']) assert.ok(!dump.includes(secret), `« ${secret} » ne doit pas être stocké`);
  assert.ok(!logs.join('\n').match(/750|Rémunération|Dupont/), 'aucun contenu dans les logs');
  const cols = db.dbAll('PRAGMA table_info(contracts)').map(c => c.name);
  assert.deepEqual(cols, ['id', 'person', 'start_date', 'end_date', 'message_id', 'message_url', 'status', 'reminders', 'asked', 'created_at']);
});

test('ingestion : doublons ignorés, messages hors contrat ignorés, date incertaine demandée au staff', async () => {
  const { service, calls } = await setup();
  assert.equal((await service.ingest({ id: '1', content: 'Salut l\'équipe' })).skipped, 'pas un contrat');
  const a = await service.ingest({ id: '2', url: 'u', content: 'Nouveau contrat staff — Emma Leroy', attachments: [pdf('scan.pdf', 'illisible')] });
  assert.equal(a.sure, false);
  assert.equal(a.contract.person, 'Emma Leroy');
  assert.equal(a.contract.end_date, null);
  assert.equal((await service.ingest({ id: '2', content: 'contrat' })).skipped, 'déjà connu');
  // PDF illisible : pas d'erreur, juste « à confirmer »
  const broken = createContractService({ store: createContractStore((await setup()).db), readPdf: async () => { throw new Error('Invalid PDF'); } });
  assert.equal((await broken.ingest({ id: '9', content: '', attachments: [pdf('x.pdf', '')] })).contract.person, 'Nom à préciser');

  await service.tick();
  assert.deepEqual(calls.ask, [a.contract.id]);
  await service.tick();
  assert.deepEqual(calls.ask, [a.contract.id], 'demandé une seule fois');
  const fixed = service.setDates(a.contract.id, { end: '30/06/2027' });
  assert.equal(fixed.end_date, '2027-06-30');
});

// ── Saisie staff ──────────────────────────────────────────────────────────────
test('saisie : ajout, dates, archivage, validations', async () => {
  const { service } = await setup();
  assert.equal(parseDate('31/8/27'), '2027-08-31');
  assert.equal(parseDate('2027-08-31'), '2027-08-31');
  assert.throws(() => parseDate('32/01/2027'), ContractError);
  assert.throws(() => service.add({ person: 'X', end: '' }), ContractError);
  assert.throws(() => service.add({ person: 'X', end: '01/01/2027', url: 'https://exemple.com' }), ContractError);
  const c = service.add({ person: '  Lucas   Martin ', end: '31/08/2027', start: '01/09/2026', url: 'https://discord.com/channels/1/2/3' });
  assert.equal(c.person, 'Lucas Martin');
  assert.equal(c.daysLeft, 266);
  assert.equal(service.archive(c.id).status, 'archived');
  assert.equal(service.list().length, 0);
  assert.equal(service.list({ archived: true }).length, 1);
  assert.throws(() => service.archive(999), ContractError);
});

// ── Rappels ───────────────────────────────────────────────────────────────────
test('rappels : J-60, J-30, J-7, J-0, une fois chacun, le plus urgent seulement au déploiement', async () => {
  const { service, calls, clock } = await setup(new Date('2027-01-01T08:00:00Z'));
  const far = service.add({ person: 'A B', end: '01/03/2027' }); // J-59
  const near = service.add({ person: 'C D', end: '06/01/2027' }); // J-5
  await service.tick();
  assert.deepEqual(calls.remind, [[near.id, 7], [far.id, 60]], 'par date de fin');
  await service.tick();
  assert.equal(calls.remind.length, 2, 'pas de doublon');

  clock.now = new Date('2027-01-06T08:00:00Z');
  await service.tick();
  assert.deepEqual(calls.remind.at(-1), [near.id, 0]);
  clock.now = new Date('2027-01-30T08:00:00Z'); // far : J-30
  await service.tick();
  assert.deepEqual(calls.remind.at(-1), [far.id, 30]);
  const before = calls.remind.length;
  clock.now = new Date('2027-02-01T08:00:00Z');
  await service.tick();
  assert.equal(calls.remind.length, before, 'near est terminé et déjà prévenu');

  // Nouvelle date de fin : les rappels repartent
  service.setDates(near.id, { end: '10/02/2027' });
  await service.tick();
  assert.deepEqual(calls.remind.at(-1), [near.id, 30]);
});

test('rappels : échéance dépassée depuis longtemps marquée sans prévenir', async () => {
  const { service, calls } = await setup(new Date('2027-03-01T08:00:00Z'));
  service.add({ person: 'Old One', end: '01/01/2027' });
  await service.tick();
  assert.equal(calls.remind.length, 0);
});

// ── Discord ───────────────────────────────────────────────────────────────────
function fakeInteraction({ command, sub = null, options = {}, staff = true, autocomplete = false, focused = '' }) {
  const replies = [];
  return {
    replies,
    commandName: command,
    isAutocomplete: () => autocomplete,
    isChatInputCommand: () => !autocomplete,
    member: { roles: { cache: new Set(staff ? ['admin'] : []) } },
    memberPermissions: { has: () => false },
    options: {
      getSubcommand: () => sub,
      getString: k => options[k] ?? null,
      getBoolean: k => options[k] ?? null,
      getFocused: () => focused,
    },
    reply: async r => replies.push(r),
    respond: async r => replies.push(r),
  };
}

test('commandes : réponses éphémères, staff uniquement, aucun texte de contrat', async () => {
  const { service } = await setup();
  const d = createDiscordContracts({ service, channelId: 'c', alertChannelId: 'a', roleIds: ['admin'], getClient: () => null });
  const commandNames = d.commands.map(c => c.toJSON().name);
  assert.deepEqual(commandNames, ['contrats', 'contrat']);
  assert.deepEqual(d.commands[1].toJSON().options.map(o => o.name), ['ajouter', 'date', 'archiver']);

  let i = fakeInteraction({ command: 'contrat', sub: 'ajouter', options: { nom: 'Jean Dupont', fin: '31/08/2027', lien: 'https://discord.com/channels/1/2/3' } });
  assert.equal(await d.handle(i), true);
  assert.equal(i.replies[0].flags, 64, 'éphémère');
  assert.match(i.replies[0].content, /Jean Dupont.*31\/08\/2027/);

  i = fakeInteraction({ command: 'contrats', staff: false });
  await d.handle(i);
  assert.match(i.replies[0].content, /Réservé au staff/);

  i = fakeInteraction({ command: 'contrats' });
  await d.handle(i);
  assert.equal(i.replies[0].flags, 64);
  assert.match(i.replies[0].content, /#1 Jean Dupont/);

  i = fakeInteraction({ command: 'contrat', sub: 'date', autocomplete: true, focused: 'jean' });
  await d.handle(i);
  assert.deepEqual(i.replies[0].map(o => o.value), ['1']);

  i = fakeInteraction({ command: 'contrat', sub: 'date', options: { contrat: '1', fin: 'demain' } });
  await d.handle(i);
  assert.match(i.replies[0].content, /Date invalide/);

  i = fakeInteraction({ command: 'contrat', sub: 'archiver', options: { contrat: '#1' } });
  await d.handle(i);
  assert.match(i.replies[0].content, /Archivé/);
  assert.equal(await d.handle(fakeInteraction({ command: 'points' })), false, 'autres commandes ignorées');
});
