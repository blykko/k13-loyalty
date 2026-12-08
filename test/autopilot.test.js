'use strict';
/**
 * Pilote automatique de la com : gameday proposé 3 h avant la cup (ping), publié 1 h avant seulement si validé,
 * demande des tops après la cup, affiche des résultats ; bibliothèque d'affiches par cup ; joueurs et casters.
 * Base SQLite en mémoire, Discord / Instagram / fichiers simulés.
 */
const test = require('node:test');
const assert = require('node:assert');
const initSqlJs = require('sql.js');
const { SCHEMA: POSTS } = require('../backend/services/studio/post-store');
const { SCHEMA: LIB, createLibrary, LibraryError } = require('../backend/services/studio/library');
const { SCHEMA: PLANNING } = require('../backend/services/planning/planning-store');
const { createPostStore } = require('../backend/services/studio/post-store');
const { createPlanningStore } = require('../backend/services/planning/planning-store');
const { createPlanningService } = require('../backend/services/planning/planning-service');
const { createStudioService } = require('../backend/services/studio/studio-service');
const { createCaptionEngine, footer } = require('../backend/services/studio/caption-engine');
const { loadBank } = require('../backend/services/studio/captions');
const { createAutopilot, parseTops } = require('../backend/services/studio/autopilot');
const { guessCup, guessFormat } = require('../backend/services/studio/cups');
const { validationMessage } = require('../backend/services/studio/discord-studio');
const { renderK13, twoLines } = require('../backend/services/studio/k13-poster');

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

async function fixture() {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.exec(POSTS); db.exec(LIB); db.exec(PLANNING);
  const rows = (sql, p) => { const r = db.exec(sql, p); return r.length ? r[0].values.map(v => Object.fromEntries(r[0].columns.map((c, i) => [c, v[i]]))) : []; };
  const dbApi = {
    dbGet: (sql, p = []) => rows(sql, p)[0], dbAll: (sql, p = []) => rows(sql, p),
    dbRun(sql, p = []) { db.run(sql, p); const [[id, ch]] = db.exec('SELECT last_insert_rowid(), changes()')[0].values; return { lastInsertRowid: id, changes: ch }; },
  };
  let clock = new Date('2026-12-10T12:00:00Z'); // jeudi 13h à Paris
  const now = () => clock;
  const calls = { sent: [], asked: [], published: [], ig: [], renders: [] };
  let n = 0;
  const files = {
    save: async id => `studio/${id}-${++n}.png`, saveBackground: async id => `templates/${id}-${++n}.png`,
    read: async () => Buffer.from('img'), remove: async () => {}, url: f => `https://k13.test/uploads/${f}`,
  };
  const library = createLibrary({ ...dbApi, files });
  const studio = createStudioService({
    store: createPostStore(dbApi),
    captions: createCaptionEngine({ bank: loadBank(), random: seeded(5) }),
    render: async data => { calls.renders.push(data); return Buffer.from('png'); },
    files,
    notifier: { send: async p => { calls.sent.push(p); return `msg-${p.id}`; }, refresh: async () => {} },
    instagram: { publish: async a => { calls.ig.push(a); return { id: 'ig' }; } },
    xLink: p => `https://k13.test/studio/x/${p.id}/sig`,
  });
  const planning = createPlanningService({ store: createPlanningStore(dbApi), files, render: async () => Buffer.from(''), now });
  const autopilot = createAutopilot({
    studio: () => studio, planning: () => planning, library, now,
    notifier: { askResults: async e => calls.asked.push(e.name), published: async p => calls.published.push(p.id) },
  });
  return { studio, planning, library, autopilot, calls, setClock: iso => { clock = new Date(iso); } };
}

test('cup et format devinés depuis le nom', () => {
  assert.equal(guessCup('Performance Evaluation'), 'eval');
  assert.equal(guessCup('Reload Cash Cup'), 'reload');
  assert.equal(guessCup('Trio Cash Cup'), 'cash');
  assert.equal(guessCup('FNCS Divisional Cup'), 'div');
  assert.equal(guessCup('Truc'), 'autre');
  assert.equal(guessFormat('Trio Cash Cup'), 'trio');
  assert.deepEqual(parseTops('Firen : 74\nZuki #80\nFreqs 1 108\nAsa : '), [{ name: 'Firen', place: 74 }, { name: 'Zuki', place: 80 }, { name: 'Freqs', place: 1108 }]);
});

test('bibliothèque : affiche trouvée par le nom de la cup, remplacée si même nom, défaut sans nom', async () => {
  const { library } = await fixture();
  await library.addTemplate({ kind: 'gameday', label: 'Eval', mode: 'complete' }, Buffer.from('a'));
  await library.addTemplate({ kind: 'gameday', label: '', mode: 'clean' }, Buffer.from('b'));
  await library.addTemplate({ kind: 'gameday', label: 'Reload Cash Cup', mode: 'complete' }, Buffer.from('c'));
  await library.addTemplate({ kind: 'gameday', label: 'eval', mode: 'clean' }, Buffer.from('d'));
  assert.equal(library.templates('gameday').length, 3, 'même nom : remplacée');
  assert.equal(library.findTemplate('gameday', 'Performance Evaluation').label, '', 'pas de mot « eval » seul → défaut');
  assert.equal(library.findTemplate('gameday', 'Eval Cup').label, 'eval');
  assert.equal(library.findTemplate('gameday', 'Reload Cash Cup Solo').label, 'Reload Cash Cup');
  assert.equal(library.findTemplate('result', 'Eval Cup'), null);
  await assert.rejects(library.addTemplate({ kind: 'autre' }, Buffer.from('x')), LibraryError);

  const p = library.addPerson({ name: 'Sfam', handle: '@SfamNinja', role: 'caster' });
  assert.equal(library.handleFor('sfam', 'caster'), 'SfamNinja');
  library.updatePerson(p.id, { handle: 'Sfam_K13' });
  assert.equal(library.handleFor('Sfam'), 'Sfam_K13');
});

test('pied du tweet : cast → lien Twitch puis @caster ; pas de cast → pas de lien', () => {
  assert.equal(footer({ kind: 'gameday', time: '18h-23h', cast: 'SfamNinja' }), '⏰ • 18h-23h\n📺 • https://Twitch.tv/k13esport\n🎙️ • @SfamNinja\n\n#K13WIN 🩵');
  assert.equal(footer({ kind: 'gameday', time: '18h-23h' }), '⏰ • 18h-23h\n🎙️ • Pas de cast\n\n#K13WIN 🩵');
});

test('pilote : gameday proposé 3 h avant (ping), rien ne part sans « Valider », puis tops et résultats à valider', async () => {
  const { planning, library, autopilot, studio, calls, setClock } = await fixture();
  const ev = await planning.addEvent({ date: '2026-12-10', time: '18h-23h', name: 'Performance Evaluation' }, { by: 'Mao' });
  await planning.answer('2026-12-07', { id: 'u1', name: 'Sfam' }, 'yes', [ev.id]);
  library.addPerson({ name: 'Sfam', handle: 'SfamNinja', role: 'caster' });

  assert.deepEqual(await autopilot.tick(), { gamedays: 0, asked: 0, published: 0 }, '13h : trop tôt');
  setClock('2026-12-10T14:05:00Z'); // 15h05 à Paris, cup à 18h
  assert.equal((await autopilot.tick()).gamedays, 1);
  assert.equal((await autopilot.tick()).gamedays, 0, 'un seul gameday par cup');
  const post = calls.sent[0];
  assert.equal(post.kind, 'gameday');
  assert.equal(post.data.cup, 'eval');
  assert.equal(post.data.cupName, 'Performance Evaluation');
  assert.equal(post.data.time, '18h-23h');
  assert.equal(post.data.plannedAt, '2026-12-10T16:00:00.000Z', 'prévu 1 h avant (17h à Paris)');
  assert.equal(post.data.publishAt, '', 'pas programmé tant que personne n’a validé');
  assert.match(post.caption, /📺 • https:\/\/Twitch\.tv\/k13esport\n🎙️ • @SfamNinja/);

  // Message Discord : Valider / Modifier / Autre texte / Annuler, et l'heure prévue
  let msg = validationMessage(post, { image: null, xUrl: 'https://k13.test/x', adminUrl: null });
  assert.deepEqual(msg.components[0].components.map(b => b.data.label), ['Valider', 'Modifier le texte', 'Autre texte', 'Annuler']);
  assert.match(msg.embeds[0].data.fields[0].value, /À valider/);

  // Sans validation, rien n'est publié, même après l'heure prévue
  setClock('2026-12-10T16:30:00Z');
  assert.equal((await autopilot.tick()).published, 0);
  assert.equal(studio.get(post.id).status, 'pending');
  assert.equal(calls.ig.length, 0);

  // Validé avant l'heure : programmé, puis publié à l'heure
  setClock('2026-12-10T15:00:00Z');
  const ok = await autopilot.approve(post.id, { by: 'Mao' });
  assert.equal(ok.status, 'pending');
  assert.equal(ok.data.publishAt, '2026-12-10T16:00:00.000Z');
  msg = validationMessage(ok, { image: null, xUrl: 'https://k13.test/x', adminUrl: null });
  assert.deepEqual(msg.components[0].components.map(b => b.data.label), ['Modifier le texte', 'Autre texte', 'Annuler']);
  assert.match(msg.embeds[0].data.fields[0].value, /Validé, programmé : <t:\d+:t>/);
  assert.equal((await autopilot.tick()).published, 0, 'pas encore l’heure');
  setClock('2026-12-10T16:00:00Z');
  assert.equal((await autopilot.tick()).published, 1);
  assert.equal(studio.get(post.id).status, 'published');
  assert.deepEqual(calls.published, [post.id]);
  assert.equal(calls.ig.length, 0, 'le bot ne poste jamais lui-même');

  setClock('2026-12-10T22:05:00Z'); // 23h05 : cup finie
  assert.equal((await autopilot.tick()).asked, 1);
  assert.deepEqual(calls.asked, ['Performance Evaluation']);
  assert.equal((await autopilot.tick()).asked, 0, 'une seule demande');

  const res = await autopilot.submitResults(ev.id, 'Firen : 74\nZuki : 80\n', { by: 'Mao' });
  assert.equal(res.kind, 'result');
  assert.deepEqual(res.data.players.map(p => [p.name, p.place]), [['Firen', 74], ['Zuki', 80]]);
  assert.equal(res.data.publishAt, '');
  assert.doesNotMatch(res.caption, /#74|#80|Top/, 'les tops sont sur l’affiche, pas dans le texte');
  setClock('2026-12-10T23:30:00Z');
  assert.equal((await autopilot.tick()).published, 0, 'résultats non validés : rien n’est publié');
  const pub = await autopilot.approve(res.id, { by: 'Mao' });
  assert.equal(pub.status, 'published', 'validé après l’heure prévue : publié tout de suite');
  assert.deepEqual(calls.published, [post.id, res.id]);
});

test('pilote : sans caster, pas de lien Twitch ; cup déjà commencée : rien', async () => {
  const { planning, autopilot, calls, setClock } = await fixture();
  await planning.addEvent({ date: '2026-12-10', time: '19h-22h', name: 'Trio Cash Cup' });
  await planning.addEvent({ date: '2026-12-10', time: '15h', name: 'Duo Cash Cup' });
  setClock('2026-12-10T15:30:00Z'); // 16h30 : la Duo a commencé, la Trio est dans 2h30
  await autopilot.tick();
  assert.equal(calls.sent.length, 1);
  assert.equal(calls.sent[0].data.format, 'trio');
  assert.match(calls.sent[0].caption, /🎙️ • Pas de cast/);
  assert.doesNotMatch(calls.sent[0].caption, /Twitch/);
});

test('affiches K13 : gameday et résultats en PNG 1080×1350', async () => {
  assert.deepEqual(twoLines('Performance Evaluation'), ['PERFORMANCE', 'EVALUATION']);
  const sig = b => b.subarray(1, 4).toString();
  const g = await renderK13({ kind: 'gameday', cup: 'eval', cupName: 'Eval Cup', time: '18h-23h' });
  const r = await renderK13({ kind: 'result', cup: 'cash', cupName: 'Trio Cash Cup', players: [{ name: 'Firen', place: 74 }, { name: 'Freqs', place: 1108 }] });
  assert.equal(sig(g), 'PNG');
  assert.equal(sig(r), 'PNG');
  assert.equal(g.readUInt32BE(16), 1080);
  assert.equal(g.readUInt32BE(20), 1350);
});
