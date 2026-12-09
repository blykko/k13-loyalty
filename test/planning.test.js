'use strict';
/**
 * Planning hebdo : lecture du copier-coller Fortnite Tracker, semaines, compétitions et events perso,
 * DAY OFF, réponses des casters, message Discord, publication du lundi, envoi au Studio et visuel.
 */
const test = require('node:test');
const assert = require('node:assert');
const initSqlJs = require('sql.js');
const W = require('../backend/services/planning/week');
const { parseTrackerText, describe } = require('../backend/services/planning/tracker-parser');
const { SCHEMA, createPlanningStore } = require('../backend/services/planning/planning-store');
const { createPlanningService, PlanningError } = require('../backend/services/planning/planning-service');
const { weekMessage } = require('../backend/services/planning/discord-planning');
const { renderPlanning } = require('../backend/services/planning/planning-render');
const { normalize } = require('../backend/services/studio/studio-service');
const { createCaptionEngine } = require('../backend/services/studio/caption-engine');
const { loadBank } = require('../backend/services/studio/captions');

const NOW = new Date('2026-12-08T10:00:00Z'); // mardi 8 décembre 2026, 11 h à Paris
const MONDAY = '2026-12-07';

// ── Semaines et horaires ──────────────────────────────────────────────────────
test('semaines : lundi → dimanche, libellés et saisies libres', () => {
  assert.equal(W.weekStart('2026-12-08'), MONDAY);
  assert.equal(W.weekStart('2026-12-13'), MONDAY, 'le dimanche appartient à la semaine du lundi précédent');
  assert.equal(W.periodLabel(MONDAY), '7 DÉC – 13 DÉC');
  assert.equal(W.timeLabel('19:00', '21:30'), '19h-21h30');
  assert.equal(W.parseDay('jeudi', MONDAY), '2026-12-10');
  assert.equal(W.parseDay('Mercredi', MONDAY), '2026-12-09');
  assert.equal(W.parseDay('05/01', MONDAY), '2027-01-05', 'janvier suivant depuis décembre');
  assert.equal(W.parseDay('2026-12-31'), '2026-12-31');
  assert.equal(W.parseDay('n\'importe quoi'), null);
  assert.deepEqual(W.parseRange('19h-22h'), { start: '19:00', end: '22:00' });
  assert.deepEqual(W.parseRange('7:00 PM - 9:30 PM'), { start: '19:00', end: '21:30' });
  assert.deepEqual(W.parseRange('18h30'), { start: '18:30', end: null });
  assert.equal(W.parseRange('demain'), null);
});

// ── Copier-coller Fortnite Tracker ────────────────────────────────────────────
test('import : page Fortnite Tracker en anglais, régions et doublons', () => {
  const text = [
    'Fortnite Tracker', 'Events', 'Upcoming',
    'Trios Cash Cup', 'EU', 'Open', 'Mon, Dec 7, 2026 7:00 PM - 10:00 PM',
    'Duos Reload Cash Cup', 'NAC', 'Dec 8 7:00 PM - 9:30 PM',
    'Duos Reload Cash Cup', 'EU', 'Dec 8 7:00 PM - 9:30 PM',
    'Duos Reload Cash Cup', 'EU', 'Dec 8 7:00 PM - 9:30 PM',
    'Performance Evaluation Cup', '10 déc. 18:00 – 23:00',
    'Starts in 2 days',
  ].join('\n');
  assert.deepEqual(parseTrackerText(text, { now: NOW }), [
    { name: 'Trios Cash Cup Open', date: '2026-12-07', start: '19:00', end: '22:00' },
    { name: 'Duos Reload Cash Cup', date: '2026-12-08', start: '19:00', end: '21:30' },
    { name: 'Performance Evaluation Cup', date: '2026-12-10', start: '18:00', end: '23:00' },
  ]);
});

test('import : en-têtes de jour en français, plusieurs cups le même jour', () => {
  const text = 'Dimanche 13 décembre\nCash Cup Duo ZB Reload Open 15h-17h30\nTrio Cash Cup Finals 19h-21h40\n5 janvier\nFNCS Solo Reload Heats 18:00';
  assert.deepEqual(parseTrackerText(text, { now: NOW }), [
    { name: 'Cash Cup Duo ZB Reload Open', date: '2026-12-13', start: '15:00', end: '17:30' },
    { name: 'Trio Cash Cup Finals', date: '2026-12-13', start: '19:00', end: '21:40' },
    { name: 'FNCS Solo Reload Heats', date: '2027-01-05', start: '18:00', end: null },
  ]);
  assert.deepEqual(parseTrackerText('Bonjour\nRien à voir', { now: NOW }), []);
});

test('cartes : nom de la cup puis format / mode / phase', () => {
  assert.deepEqual(describe('Trios Cash Cup Open'), { line1: 'CASH CUP', line2: 'TRIO OPEN' });
  assert.deepEqual(describe('Duos Zero Build Reload Cash Cup Round 1'), { line1: 'CASH CUP', line2: 'DUO ZB RELOAD OPEN' });
  assert.deepEqual(describe('Performance Evaluation Cup Finals'), { line1: 'PERF CUP', line2: 'FINALE' });
  assert.deepEqual(describe('Showmatch K13'), { line1: 'SHOWMATCH K13', line2: '' });
});

// ── Service avec base en mémoire, faux Discord, faux fichiers, faux Studio ────
async function fixture({ now = NOW, ...extra } = {}) {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.exec(SCHEMA);
  const rows = (sql, p) => { const r = db.exec(sql, p); return r.length ? r[0].values.map(v => Object.fromEntries(r[0].columns.map((c, i) => [c, v[i]]))) : []; };
  const dbApi = {
    dbGet: (sql, p = []) => rows(sql, p)[0], dbAll: (sql, p = []) => rows(sql, p),
    dbRun(sql, p = []) { db.run(sql, p); const [[id, ch]] = db.exec('SELECT last_insert_rowid(), changes()')[0].values; return { lastInsertRowid: id, changes: ch }; },
  };
  const calls = { sent: [], refreshed: [], studio: [], removed: [], renders: [] };
  let n = 0;
  const studioService = { create: async (input, opts) => { calls.studio.push({ input, opts }); return { id: 42 }; } };
  let studioOn = true;
  const service = createPlanningService({
    store: createPlanningStore(dbApi),
    files: { saveBackground: async id => `planning/bg-${id}-${++n}.png`, read: async () => Buffer.from('img'), remove: async f => calls.removed.push(f) },
    render: async w => { calls.renders.push(w); return Buffer.from('png'); },
    notifier: { send: async w => { calls.sent.push(w.start); return { channelId: 'c1', messageId: 'm1' }; }, refresh: async w => calls.refreshed.push(w.start) },
    studio: () => (studioOn ? studioService : null),
    now: () => now,
    ...extra,
  });
  return { service, calls, studioOff: () => { studioOn = false; } };
}
const TRACKER = 'Trios Cash Cup Open\nDec 7 7:00 PM - 10:00 PM\nPerformance Evaluation Cup\nDec 10 6:00 PM - 11:00 PM\nCash Cup Duo ZB Reload Open\nDec 13 3:00 PM - 5:30 PM\nTrio Cash Cup Finals\nDec 13 7:00 PM - 9:40 PM';

test('service : import puis semaine avec DAY OFF automatiques ; un 2e import ne double rien', async () => {
  const { service } = await fixture();
  assert.deepEqual(await service.importText(TRACKER, { by: 'Mao' }), { found: 4, ignored: 0, added: 4, skipped: 0, weeks: [MONDAY] });
  assert.deepEqual(await service.importText(TRACKER), { found: 4, ignored: 0, added: 0, skipped: 4, weeks: [MONDAY] });
  const w = service.week();
  assert.equal(w.start, MONDAY);
  assert.equal(w.period, '7 DÉC – 13 DÉC');
  assert.deepEqual(w.days.map(d => d.events.length), [1, 0, 0, 1, 0, 0, 2]);
  assert.deepEqual(w.days[6].events.map(e => [e.line1, e.line2, e.time]), [['CASH CUP', 'DUO ZB RELOAD OPEN', '15h-17h30'], ['CASH CUP', 'TRIO FINALE', '19h-21h40']]);
  await assert.rejects(service.importText('rien'), PlanningError);
});

test('service : event perso avec image, modification, DAY OFF manuel, retrait', async () => {
  const { service, calls } = await fixture();
  const ev = await service.addEvent({ date: 'samedi', time: '20h-22h', name: 'Showmatch K13 x ATK', line2: 'en direct' }, { by: 'Mao', image: Buffer.from('png') });
  assert.equal(ev.date, '2026-12-12');
  assert.equal(ev.source, 'perso');
  assert.equal(ev.line1, 'SHOWMATCH K13 X ATK');
  assert.equal(ev.line2, 'EN DIRECT');
  assert.equal(ev.image, `planning/bg-ev${ev.id}-1.png`);
  const upd = await service.updateEvent(ev.id, { time: '21h', image: undefined }, { image: Buffer.from('png2') });
  assert.equal(upd.start, '21:00');
  assert.equal(upd.end_time, null);
  assert.deepEqual(calls.removed, [`planning/bg-ev${ev.id}-1.png`], 'ancienne image supprimée');
  await assert.rejects(service.addEvent({ date: 'demain', name: 'X' }), /Jour invalide/);
  await assert.rejects(service.addEvent({ date: 'lundi', time: 'tard', name: 'X' }), /Horaire invalide/);
  await service.setDayOff('samedi', true);
  assert.equal(service.week().days[5].off, true);
  await service.setDayOff('samedi', false);
  assert.equal(service.week().days[5].off, false);
  await service.removeEvent(ev.id);
  assert.equal(service.week().days[5].events.length, 0);
  await assert.rejects(service.removeEvent(ev.id), /introuvable/);
});

test('casters : « je caste » / « pas dispo », changement d\'avis, message mis à jour', async () => {
  const { service, calls } = await fixture();
  await service.importText(TRACKER);
  await service.post(MONDAY);
  assert.deepEqual(calls.sent, [MONDAY]);
  const [a, b, c] = service.week().days.flatMap(d => d.events).map(e => e.id);
  const sfam = { id: 'u1', name: 'Sfam' }, vio = { id: 'u2', name: 'Vio' };
  await service.answer(MONDAY, sfam, 'yes', [a, b]);
  await service.answer(MONDAY, vio, 'no', [a]);
  await service.answer(MONDAY, vio, 'yes', [c]);
  let ev = service.week().days.flatMap(d => d.events);
  assert.deepEqual([ev[0].yes, ev[0].no, ev[1].yes, ev[2].yes], [['Sfam'], ['Vio'], ['Sfam'], ['Vio']]);
  // Sfam ne caste plus que b : a est libéré ; Vio passe a en « je caste »
  await service.answer(MONDAY, sfam, 'yes', [b]);
  await service.answer(MONDAY, vio, 'yes', [a, c]);
  ev = service.week().days.flatMap(d => d.events);
  assert.deepEqual([ev[0].yes, ev[0].no, ev[1].yes], [['Vio'], [], ['Sfam']]);
  assert.ok(calls.refreshed.length >= 4, 'le message Discord suit chaque réponse');
});

test('publication du lundi : une seule fois, à partir de l\'heure choisie', async () => {
  const monday8h = await fixture({ now: new Date('2026-12-07T07:00:00Z') }); // 8 h à Paris
  assert.equal(await monday8h.service.tick({ hour: 9 }), null);
  const monday9h = await fixture({ now: new Date('2026-12-07T08:30:00Z') }); // 9 h 30 à Paris
  assert.equal((await monday9h.service.tick({ hour: 9 })).start, MONDAY);
  assert.equal(await monday9h.service.tick({ hour: 9 }), null, 'déjà publié');
  assert.deepEqual(monday9h.calls.sent, [MONDAY]);
  const tuesday = await fixture();
  assert.equal(await tuesday.service.tick({ hour: 9 }), null);
});

test('Studio : la semaine part en validation avec le visuel ; erreurs claires', async () => {
  const { service, calls, studioOff } = await fixture();
  await assert.rejects(service.toStudio(MONDAY), /Aucune compétition/);
  await service.importText(TRACKER);
  const post = await service.toStudio(MONDAY, { by: 'Mao' });
  assert.equal(post.id, 42);
  const { input } = calls.studio[0];
  assert.equal(input.kind, 'planning');
  assert.equal(input.week.period, '7 DÉC – 13 DÉC');
  assert.equal(input.week.days[6].events.length, 2);
  // Le Studio garde une copie propre de la semaine ; le texte ne répète pas les cups (le visuel suffit), pas de lien
  const data = normalize(input);
  const [v] = createCaptionEngine({ bank: loadBank(), random: () => 0 }).variants(data, { count: 1 });
  assert.doesNotMatch(v.text, /Lundi|Trios Cash Cup|Twitch/);
  assert.match(v.text, /#K13WIN 🩵$/);
  assert.throws(() => normalize({ kind: 'planning' }), /onglet Planning/);
  studioOff();
  await assert.rejects(service.toStudio(MONDAY), /Studio désactivé/);
});

test('message Discord : une ligne par compétition, menus des casters, boutons staff', async () => {
  const { service } = await fixture();
  await service.importText(TRACKER);
  const [a] = service.week().days[0].events;
  await service.answer(MONDAY, { id: 'u1', name: 'Sfam' }, 'yes', [a.id]);
  const msg = weekMessage(service.week(), { adminUrl: 'https://k13.test/admin.html#planning' });
  const embed = msg.embeds[0].toJSON();
  assert.equal(embed.title, '🗓️ Planning des compétitions · 7 DÉC – 13 DÉC');
  assert.match(embed.description, /\*\*Lundi 7 déc\.\*\*\nTrios Cash Cup Open · \*\*19h-22h\*\*\n> ✅ Sfam/);
  assert.match(embed.description, /\*\*Mardi 8 déc\.\*\* — 😴 Day off/);
  const comps = msg.components.map(r => r.toJSON().components);
  assert.deepEqual(comps.map(r => r.map(c => c.custom_id || c.url)), [
    [`planning:yes:${MONDAY}`], [`planning:no:${MONDAY}`],
    [`planning:visual:${MONDAY}`, `planning:refresh:${MONDAY}`, 'https://k13.test/admin.html#planning']]);
  assert.equal(comps[0][0].options.length, 4);
  assert.equal(comps[0][0].min_values, 0);
});

test('visuel : PNG 1600×900, jours vides en DAY OFF, images manquantes sans plantage', async () => {
  const days = W.DAYS.map((label, i) => ({ label, off: i === 2, events: i === 6
    ? [{ line1: 'CASH CUP', line2: 'DUO ZB RELOAD OPEN', time: '15h-17h30', image: 'planning/x.png' }, { line1: 'CASH CUP', line2: 'TRIO FINALE', time: '19h-21h40' }]
    : i === 0 ? [{ line1: 'CASH CUP', line2: 'TRIO OPEN', time: '19h-22h' }] : [] }));
  const png = await renderPlanning({ period: '7 DÉC – 13 DÉC', days }, { readImage: async () => Buffer.from('pas une image') });
  assert.equal(png.readUInt32BE(16), 1600);
  assert.equal(png.readUInt32BE(20), 900);
});

// ── Calendrier iCal (bouton « Download iCal » de Fortnite Tracker) ─────────────
const { parseIcs, isIcs } = require('../backend/services/planning/ical-parser');
const ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fortnite Tracker//EN',
  'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Trios Cash Cup Open', 'DTSTART:20261207T180000Z', 'DTEND:20261207T210000Z', 'END:VEVENT',
  // Ligne repliée + caractères échappés
  'BEGIN:VEVENT', 'UID:2', 'SUMMARY:Fortnite Performance Evaluation\\, Event 1 ', ' Round 1', 'DTSTART;TZID=Europe/Paris:20261210T190000', 'END:VEVENT',
  // Heure de New York → Paris (+6 h en décembre)
  'BEGIN:VEVENT', 'UID:3', 'SUMMARY:Solo Ranked Cup Zero Build', 'DTSTART;TZID=America/New_York:20261212T130000', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:4', 'SUMMARY:Duo Cash Cup NA East', 'DTSTART:20261212T230000Z', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:5', 'SUMMARY:Ancienne cup', 'DTSTART:20261101T180000Z', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:6', 'SUMMARY:Cup annulée', 'STATUS:CANCELLED', 'DTSTART:20261209T180000Z', 'END:VEVENT',
  // Passage à l'heure d'été : 29 mars 2026, 18 h UTC = 20 h à Paris
  'BEGIN:VEVENT', 'UID:7', 'SUMMARY:Cup été', 'DTSTART:20260329T180000Z', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

test('iCal : fuseaux, lignes repliées, régions hors EU et annulations écartées', () => {
  assert.ok(isIcs(ICS));
  const all = parseIcs(ICS);
  assert.deepEqual(all.find(e => e.name === 'Trios Cash Cup Open'), { name: 'Trios Cash Cup Open', date: '2026-12-07', start: '19:00', end: '22:00' });
  assert.equal(all.find(e => e.date === '2026-12-10').name, 'Fortnite Performance Evaluation, Event 1 Round 1');
  assert.deepEqual(all.find(e => e.name.startsWith('Solo')), { name: 'Solo Ranked Cup Zero Build', date: '2026-12-12', start: '19:00', end: null });
  assert.equal(all.find(e => e.name === 'Cup été').start, '20:00');
  assert.ok(!all.some(e => /NA East|annulée/.test(e.name)));
  assert.deepEqual(parseIcs(ICS, { from: '2026-12-07', to: '2026-12-13' }).map(e => e.date), ['2026-12-07', '2026-12-10', '2026-12-12']);
});

test('service : import du fichier .ics (semaine en cours et suivantes), lien Fortnite Tracker bloqué → message clair', async () => {
  const { service } = await fixture();
  const r = await service.importText(ICS, { by: 'Mao' });
  assert.deepEqual(r, { found: 2, ignored: 1, added: 2, skipped: 0, weeks: [MONDAY] }, 'cups passées et Ranked Cup ignorées');
  const perf = service.week().days[3].events[0];
  assert.deepEqual([perf.name, perf.line1], ['Performance Evaluation', 'PERF'], 'nom simple, sans « Event 1 » ni « Round 1 »');
  await assert.rejects(service.importText('https://fortnitetracker.com/events.ics?region=EU&platform=PC'), /Download iCal/);

  let asked = null;
  const ok = await fixture({ fetchCalendar: async url => { asked = url; return ICS; } });
  assert.equal((await ok.service.importText('https://fortnitetracker.com/events.ics?region=EU&platform=PC')).added, 2);
  assert.match(asked, /region=EU/);
  const blocked = await fixture({ fetchCalendar: async () => '<!DOCTYPE html><title>Just a moment...</title>' });
  await assert.rejects(blocked.service.importText('https://fortnitetracker.com/events.ics'), /Download iCal/);
  await assert.rejects(ok.service.importText('https://exemple.com/cal.ics'), PlanningError, 'autre site : traité comme du texte, rien reconnu');
});

test('service : import iCal automatique le lundi avant la publication, sans bloquer si refusé', async () => {
  const monday = new Date('2026-12-07T09:30:00Z');
  const { service, calls } = await fixture({ now: monday, calendarUrl: 'https://fortnitetracker.com/events.ics?region=EU', fetchCalendar: async () => ICS });
  await service.tick({ hour: 9 });
  assert.equal(service.week().days[0].events.length, 1);
  assert.deepEqual(calls.sent, [MONDAY]);
  const refused = await fixture({ now: monday, calendarUrl: 'https://fortnitetracker.com/events.ics', fetchCalendar: async () => { throw new Error('HTTP 403'); } });
  const warn = console.warn; console.warn = () => {};
  try { await refused.service.tick({ hour: 9 }); } finally { console.warn = warn; }
  assert.deepEqual(refused.calls.sent, [MONDAY], 'publié quand même');
});

test('tri des cups : seulement le cash, rounds du même jour rassemblés, noms simples', () => {
  const { selectCups, isCastCup, cleanName } = require('../backend/services/planning/cup-filter');
  assert.ok(isCastCup('Reload Cash Cup'));
  assert.ok(isCastCup('FNCS Divisional Cup'));
  assert.ok(isCastCup('Eval Cup'));
  assert.ok(!isCastCup('Duos Ranked Cup'));
  assert.ok(!isCastCup('Icon Series Skin Cup'));
  assert.ok(!isCastCup('Mobile Cash Cup'));
  assert.equal(cleanName('[EU] Performance Evaluation - Round 2 (PC)'), 'Performance Evaluation');
  const out = selectCups([
    { date: '2026-12-10', start: '18:00', end: '20:00', name: 'Performance Evaluation Round 1' },
    { date: '2026-12-10', start: '21:00', end: '23:00', name: 'Performance Evaluation Round 2' },
    { date: '2026-12-10', start: '19:00', end: '22:00', name: 'Solo Ranked Cup' },
    { date: '2026-12-11', start: '18:00', end: '20:00', name: 'Performance Evaluation Round 1' },
  ]);
  assert.deepEqual(out, [
    { date: '2026-12-10', start: '18:00', end: '23:00', name: 'Performance Evaluation' },
    { date: '2026-12-11', start: '18:00', end: '20:00', name: 'Performance Evaluation' },
  ]);
});

test('image de carte : la banque est choisie par le nom de la cup', () => {
  const { matchByName } = require('../backend/services/planning/planning-service');
  const bank = [{ label: 'cash cup', file: 'a' }, { label: 'Reload Cash Cup', file: 'b' }, { label: 'éval', file: 'c' }];
  assert.equal(matchByName('Reload Cash Cup', bank).file, 'b');
  assert.equal(matchByName('Trio Cash Cup', bank).file, 'a');
  assert.equal(matchByName('Eval Cup', bank).file, 'c');
  assert.equal(matchByName('FNCS', bank), null);
});

test('nettoyage des cups déjà importées : Ranked retirée, rounds rassemblés avec les réponses des casters, noms simples', async () => {
  const { service } = await fixture();
  const add = (name, time) => service.addEvent({ date: '2026-12-10', time, name, source: 'import' });
  const r1 = await add('[EU] Performance Evaluation - Round 1', '18h-20h');
  const r2 = await add('[EU] Performance Evaluation - Round 2', '21h-23h');
  await add('Solo Ranked Cup', '19h-22h');
  await service.addEvent({ date: '2026-12-10', time: '20h', name: 'Soirée Ranked perso' });
  await service.answer(MONDAY, { id: 'u1', name: 'Sfam' }, 'yes', [r2.id]);
  const r = await service.tidy();
  assert.deepEqual([r.removed, r.merged, r.renamed], [1, 1, 1]);
  const day = service.week().days[3].events;
  assert.deepEqual(day.map(e => [e.name, e.time]), [['Performance Evaluation', '18h-23h'], ['Soirée Ranked perso', '20h']], 'events perso jamais touchés');
  assert.equal(day[0].id, r1.id);
  assert.deepEqual(day[0].yes, ['Sfam'], 'réponse du round 2 reportée');
  assert.deepEqual((await service.tidy()).merged, 0);
});

test('nettoyage : image officielle Fortnite ajoutée aux cups qui n’en ont pas (une seule fois par image)', async () => {
  const asked = [], downloaded = [];
  const { service } = await fixture({
    officialImage: async name => { asked.push(name); return /cash/i.test(name) ? 'https://cdn2.unrealengine.com/cash.jpg' : null; },
    downloadImage: async url => { downloaded.push(url); return Buffer.from('jpg'); },
  });
  const add = (date, name) => service.addEvent({ date, time: '19h-22h', name, source: 'import' });
  await add('2026-12-10', 'Trios Cash Cup');
  await add('2026-12-11', 'Duos Cash Cup');
  await add('2026-12-12', 'Performance Evaluation');
  const r = await service.tidy();
  assert.equal(r.images, 2);
  assert.deepEqual(downloaded, ['https://cdn2.unrealengine.com/cash.jpg'], 'même image : téléchargée une fois');
  const events = service.week().days.flatMap(d => d.events);
  assert.match(events.find(e => e.name === 'Trios Cash Cup').ownImage, /^planning\/bg-fn-/);
  assert.equal(events.find(e => e.name === 'Performance Evaluation').ownImage, null);
  asked.length = 0;
  await service.tidy();
  assert.deepEqual(asked, ['Performance Evaluation'], 'les cups qui ont déjà une image ne sont plus cherchées');
});

test('message des casters : visuel joint, nouveau message si le salon a changé ou si l’ancien est supprimé', async () => {
  const { createDiscordPlanning } = require('../backend/services/planning/discord-planning');
  const log = [];
  let exists = true;
  const channel = {
    id: 'casters',
    send: async m => { log.push(['send', m.files.length]); return { id: 'new' }; },
    messages: { fetch: async () => (exists ? { edit: async m => log.push(['edit', m.files.length]) } : Promise.reject(new Error('Unknown Message'))) },
  };
  const d = createDiscordPlanning({
    service: { preview: async () => Buffer.from('png') }, channelId: 'casters', staffRoleIds: [], casterRoleIds: [],
    getClient: () => ({ isReady: () => true, channels: { fetch: async () => channel } }), today: () => MONDAY,
  });
  const week = saved => ({ start: MONDAY, period: 'x', saved, days: [{ dayLabel: 'Lundi', label: 'LUNDI', off: true, events: [] }] });
  assert.equal(await d.notifier.refresh(week({ message_id: 'm', channel_id: 'ancien-salon' })), false, 'autre salon : on n’édite pas');
  assert.equal(await d.notifier.refresh(week({ message_id: 'm', channel_id: 'casters' })), true);
  exists = false;
  assert.equal(await d.notifier.refresh(week({ message_id: 'm', channel_id: 'casters' })), false, 'message supprimé');
  await d.notifier.send(week(null));
  assert.deepEqual(log, [['edit', 1], ['send', 1]], 'le visuel est joint à chaque fois');
});

// ── Rappel aux casters ────────────────────────────────────────────────────────
test('rappel : ping 5 h avant la cup, une seule fois, pas pour une inscription tardive ni un DAY OFF', async () => {
  const clock = new Date('2026-12-07T08:00:00Z'); // lundi 9 h à Paris (même objet, avancé avec setTime)
  const pings = [];
  const notifier = { send: async () => ({ channelId: 'c1', messageId: 'm1' }), refresh: async () => true, remind: async r => { pings.push(r); return true; } };
  const { service } = await fixture({ now: clock, notifier });
  await service.importText(TRACKER);
  const [trio] = service.week(MONDAY).days[0].events; // Trios Cash Cup Open, lundi 19h-22h
  await service.answer(MONDAY, { id: 'u1', name: 'Mao' }, 'yes', [trio.id]);
  await service.answer(MONDAY, { id: 'u2', name: 'Zuki' }, 'no', [trio.id]);

  assert.equal(await service.remind({ hours: 5 }), 0, 'trop tôt (9 h)');
  clock.setTime(Date.parse('2026-12-07T13:05:00Z')); // 14 h 05 à Paris : moins de 5 h avant 19 h
  assert.equal(await service.remind({ hours: 5 }), 1);
  assert.deepEqual(pings, [{ userId: 'u1', name: 'Trios Cash Cup Open', time: '19h', minutes: 295 }], 'seulement « Je caste »');
  assert.equal(await service.remind({ hours: 5 }), 0, 'une seule fois');
  assert.equal(await service.remind({ hours: 0 }), 0, '0 = désactivé');

  // Inscription après l'heure du rappel : déjà au courant, pas de ping
  await service.answer(MONDAY, { id: 'u3', name: 'Freqs' }, 'yes', [trio.id]);
  assert.equal(await service.remind({ hours: 5 }), 0);
  assert.equal(pings.length, 1);

  // Cup commencée : plus de rappel ; DAY OFF : pas de rappel
  const sunday = service.week(MONDAY).days[6].events[1]; // Trio Cash Cup Finals, dimanche 19h
  clock.setTime(Date.parse('2026-12-12T10:00:00Z'));
  await service.answer(MONDAY, { id: 'u1', name: 'Mao' }, 'yes', [trio.id, sunday.id]);
  await service.setDayOff('2026-12-13', true);
  clock.setTime(Date.parse('2026-12-13T15:00:00Z'));
  assert.equal(await service.remind({ hours: 5 }), 0);
  await service.setDayOff('2026-12-13', false);
  assert.equal(await service.remind({ hours: 5 }), 1);
  assert.equal(pings[1].name, 'Trio Cash Cup Finals');
});
