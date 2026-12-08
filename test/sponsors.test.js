'use strict';
/**
 * Rapports sponsors : sources (API simulées), calcul du rapport, collecte quotidienne (une saisie manuelle
 * n'est jamais écrasée), codes promo, génération HTML + PDF et déclenchement le 1er du mois.
 */
const test = require('node:test');
const assert = require('node:assert');
const { memoryDb } = require('./helpers');
const { SCHEMA, createStatsStore } = require('../backend/services/sponsors/stats-store');
const { createSponsorService, SponsorError } = require('../backend/services/sponsors/sponsor-service');
const S = require('../backend/services/sponsors/sources');
const { buildReport, aggregate, shiftMonth, monthsUpTo } = require('../backend/services/sponsors/report-data');

async function setup({ now = new Date('2026-12-08T10:00:00Z'), sources = [], twitch = null } = {}) {
  const db = await memoryDb();
  for (const stmt of SCHEMA.split(';').filter(s => s.trim())) db.dbRun(stmt);
  const store = createStatsStore(db);
  const saved = new Map();
  const files = {
    async save(name, buf) { saved.set(name, buf); return name; },
    async saveImage(prefix, buf) { const n = `${prefix}-abc.png`; saved.set(n, buf); return n; },
    async read(name) { if (!saved.has(name)) throw new Error('absent'); return saved.get(name); },
    async remove(name) { saved.delete(name); },
    contentType: () => 'application/pdf',
  };
  const render = {
    async renderImages(r) { return { tiles: Buffer.from('t'), charts: r.charts.map(c => ({ title: c.title, png: Buffer.from('c') })), logo: Buffer.from('l') }; },
    renderHtml: r => `<html>${r.monthLabel} ${r.sponsor?.name || ''}</html>`,
    async renderPdf() { return Buffer.from('%PDF-1.7 faux'); },
  };
  const sent = [];
  const notifier = { async send(report, f) { sent.push({ report, f }); return true; } };
  const clock = { now };
  const service = createSponsorService({ store, sources, twitch, render, files, notifier, results: () => ['12/11 · Cash Cup : Top 3'], now: () => clock.now });
  return { db, store, service, saved, sent, clock };
}

const res = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });

// ── Sources ───────────────────────────────────────────────────────────────────
test('sources : Twitch, YouTube et Instagram via des API simulées', async () => {
  const urls = [];
  const http = async url => {
    urls.push(url);
    if (url.includes('/channels/followers')) return res({ total: 1234, data: [] });
    if (url.includes('/streams')) return res({ data: [{ viewer_count: 87 }] });
    if (url.includes('youtube')) return res({ items: [{ statistics: { subscriberCount: '560', viewCount: '98000' } }] });
    if (url.includes('graph.facebook')) return res({ followers_count: 4321 });
    return res({}, false, 404);
  };
  const tw = S.twitchSource({ clientId: 'id', getAppToken: async () => 'tok', getBroadcasterId: async () => '42', http });
  assert.deepEqual(await tw.daily(), { twitch_followers: 1234 });
  assert.equal(await tw.liveViewers(), 87);
  assert.deepEqual(await S.youtubeSource({ apiKey: 'k', channelId: 'UC1', http }).daily(), { youtube_subscribers: 560, youtube_views: 98000 });
  assert.deepEqual(await S.instagramSource({ userId: '9', accessToken: 'a', http }).daily(), { instagram_followers: 4321 });
  assert.equal(S.youtubeSource({ apiKey: '', channelId: 'x' }), null, 'sans clé : source absente');
  assert.equal(S.twitchSource({ clientId: '' }), null);
  await assert.rejects(S.youtubeSource({ apiKey: 'k', channelId: 'UC1', http: async () => res({ error: { message: 'quota' } }, false, 403) }).daily(), /quota/);
});

test('sources : heures regardées et pic à partir des relevés de 10 minutes', () => {
  const r = S.twitchFromSamples([{ viewers: 60 }, { viewers: 120 }, { viewers: 90 }]);
  assert.deepEqual(r, { twitch_hours: 45, twitch_peak: 120, twitch_stream_hours: 0.5 });
  assert.deepEqual(S.twitchFromSamples([]), { twitch_hours: 0, twitch_peak: 0, twitch_stream_hours: 0 });
});

test('sources : activité Discord, inscrits et ventes lus dans la base (jour de Paris)', async () => {
  const db = await memoryDb();
  db.dbRun('ALTER TABLE users ADD COLUMN created_at TEXT');
  db.dbRun('CREATE TABLE discord_activity (user_id INTEGER, date TEXT, messages INTEGER, vocal_seconds INTEGER)');
  db.dbRun("INSERT INTO users (username,created_at) VALUES ('a','2026-11-01 10:00:00'),('b','2026-12-06 23:30:00'),('c','2026-12-08 09:00:00')");
  db.dbRun("INSERT INTO discord_activity VALUES (1,'2026-12-07',40,3600),(2,'2026-12-07',10,1800)");
  db.dbRun("INSERT INTO jersey_orders (stripe_session_id,order_ref,amount_cents,status,created_at) VALUES ('cs1','K1',8999,'paid','2026-12-07 12:00:00'),('cs2','K2',8999,'refunded','2026-12-07 13:00:00')");
  const r = await S.localSource(db).daily('2026-12-07');
  // 06/12 23:30 UTC = 07/12 00:30 à Paris : compté comme inscrit du 7
  assert.deepEqual(r, { discord_messages: 50, discord_vocal_hours: 1.5, loyalty_members: 2, loyalty_new: 1, shop_orders: 1, shop_revenue: 89.99 });
});

// ── Données du rapport ────────────────────────────────────────────────────────
test('rapport : agrégats par type, progression, graphiques et code promo', () => {
  const rows = [];
  for (const [m, followers, hours] of [['2026-09', 900, 100], ['2026-10', 1000, 150], ['2026-11', 1200, 200]]) {
    rows.push({ date: `${m}-01`, metric: 'twitch_followers', value: followers - 50 }, { date: `${m}-28`, metric: 'twitch_followers', value: followers });
    rows.push({ date: `${m}-05`, metric: 'twitch_hours', value: hours / 2 }, { date: `${m}-06`, metric: 'twitch_hours', value: hours / 2 });
    rows.push({ date: `${m}-05`, metric: 'twitch_peak', value: hours }, { date: `${m}-06`, metric: 'twitch_peak', value: hours / 4 });
    rows.push({ date: `${m}-10`, metric: 'discord_members', value: followers / 2 });
  }
  assert.equal(aggregate(rows, 'twitch_followers', '2026-11'), 1200, 'total : dernière valeur du mois');
  assert.equal(aggregate(rows, 'twitch_hours', '2026-11'), 200, 'somme');
  assert.equal(aggregate(rows, 'twitch_peak', '2026-11'), 200, 'maximum');
  assert.equal(aggregate(rows, 'twitch_hours', '2026-08'), null);
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.deepEqual(monthsUpTo('2026-02', 3), ['2025-12', '2026-01', '2026-02']);

  const sponsor = { id: 1, name: 'Acme', promo_code: 'K13ACME' };
  const r = buildReport(rows, '2026-11', { sponsor, promoHistory: [{ month: '2026-10', uses: 4 }, { month: '2026-11', uses: 9, revenue_cents: 12000 }], results: ['Top 3'] });
  assert.equal(r.monthLabel, 'novembre 2026');
  const tile = r.tiles.find(t => t.key === 'twitch_followers');
  assert.equal(tile.value, 1200);
  assert.equal(Math.round(tile.delta), 20);
  assert.ok(r.charts.some(c => c.type === 'line' && c.title.includes('Croissance')));
  assert.ok(r.charts.some(c => c.type === 'bar' && c.title.includes('Heures regardées')));
  assert.ok(r.charts.some(c => c.type === 'pie'));
  const promo = r.charts.find(c => c.title.includes('K13ACME'));
  assert.ok(promo, 'graphique du code promo');
  assert.equal(r.promo.current.uses, 9);
  // Pas de mois vides avant le début de la collecte (au moins 3 mois affichés)
  assert.deepEqual(r.charts[0].labels, ['sept 26', 'oct 26', 'nov 26']);
  assert.deepEqual(r.results, ['Top 3']);
});

// ── Service ───────────────────────────────────────────────────────────────────
test('collecte : sources indépendantes, saisie manuelle jamais écrasée', async () => {
  const sources = [
    { name: 'OK', daily: async () => ({ twitch_followers: 500, x_followers: 10, inconnu: 3 }) },
    { name: 'Panne', daily: async () => { throw new Error('HTTP 500'); } },
  ];
  const { service, store } = await setup({ sources });
  service.setManualStat('2026-12-07', 'x_followers', '2 500');
  const r = await service.collect('2026-12-07');
  assert.deepEqual(r.errors, ['Panne : HTTP 500']);
  const rows = store.statsBetween('2026-12-07', '2026-12-07');
  assert.equal(rows.find(x => x.metric === 'twitch_followers').value, 500);
  assert.equal(rows.find(x => x.metric === 'x_followers').value, 2500, 'la valeur manuelle reste');
  assert.ok(!rows.some(x => x.metric === 'inconnu'));
  assert.throws(() => service.setManualStat('2026-12-07', 'pas_un_indicateur', 1), SponsorError);
  assert.throws(() => service.setManualStat('2026-12-07', 'x_followers', '-3'), SponsorError);
  // Seule la saisie manuelle peut être supprimée
  assert.equal(service.removeManualStat('2026-12-07', 'twitch_followers'), false);
  assert.equal(service.removeManualStat('2026-12-07', 'x_followers'), true);
});

test('sponsors : ajout avec logo, code promo, utilisations du mois', async () => {
  const { service, saved } = await setup();
  await assert.rejects(service.saveSponsor(null, { name: ' ' }), SponsorError);
  const sp = await service.saveSponsor(null, { name: 'Acme Energy', promo_code: 'k13acme' }, { logo: Buffer.from('png') });
  assert.equal(sp.promo_code, 'K13ACME');
  assert.ok(saved.has(sp.logo));
  const promo = service.setPromo(sp.id, '2026-11', { uses: '12', revenue: '149,90', note: 'Shopify' });
  assert.equal(promo.uses, 12);
  assert.equal(promo.revenue_cents, 14990);
  assert.throws(() => service.setPromo(sp.id, '2026-13', { uses: 1 }), SponsorError);
  const off = await service.saveSponsor(sp.id, { active: false });
  assert.equal(off.active, 0);
  await service.removeSponsor(sp.id);
  assert.equal(service.sponsors().length, 0);
  assert.ok(!saved.has(sp.logo), 'le logo est supprimé avec le sponsor');
});

test('rapport : génération HTML + PDF privés, dépôt dans le salon staff', async () => {
  const { service, store, saved, sent } = await setup();
  store.setStat('2026-11-15', 'twitch_followers', 800);
  const sp = await service.saveSponsor(null, { name: 'Acme', promo_code: 'ACME' });
  const r = await service.generate(sp.id, '2026-11', { post: true });
  assert.equal(r.pdf, '2026-11-acme.pdf');
  assert.equal(r.html, '2026-11-acme.html');
  assert.ok(saved.get(r.pdf).toString().startsWith('%PDF'));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].report.sponsor.name, 'Acme');
  assert.equal(service.report(r.id).posted, 1);
  await assert.rejects(service.generate(sp.id, 'novembre'), SponsorError);
});

test('tâche planifiée : relevé Twitch, stats de la veille, rapports le 1er du mois à l\'heure choisie', async () => {
  let calls = 0;
  const twitch = { liveViewers: async () => 50 };
  const sources = [{ name: 'Fake', daily: async () => { calls++; return { twitch_followers: 100 }; } }];
  const { service, store, sent, clock } = await setup({ now: new Date('2026-12-01T06:00:00Z'), sources, twitch }); // 7 h à Paris
  await service.saveSponsor(null, { name: 'Acme' });

  let d = await service.tick({ reportHour: 9 });
  assert.equal(d.viewers, 50);
  assert.equal(calls, 1);
  assert.ok(store.hasDay('2026-11-30'));
  assert.equal(d.reports, undefined, 'avant 9 h : pas encore de rapport');

  clock.now = new Date('2026-12-01T08:10:00Z'); // 9 h 10 à Paris
  d = await service.tick({ reportHour: 9 });
  assert.equal(calls, 1, 'la veille est déjà relevée');
  assert.equal(d.reports.length, 1);
  assert.equal(d.reports[0].month, '2026-11');
  assert.equal(sent.length, 1);

  clock.now = new Date('2026-12-01T08:20:00Z');
  d = await service.tick({ reportHour: 9 });
  assert.equal(d.reports, undefined, 'un seul rapport par sponsor et par mois');
});

test('rendu réel : PDF et HTML autonomes à partir de données fictives', async () => {
  const render = require('../backend/services/sponsors/report-render');
  const rows = [];
  for (const m of ['2026-09', '2026-10', '2026-11']) for (const [k, v] of [['twitch_followers', 1000], ['discord_members', 600], ['twitch_hours', 40], ['discord_messages', 900]]) rows.push({ date: `${m}-15`, metric: k, value: v + Math.round(Math.random() * 100) });
  const report = buildReport(rows, '2026-11', { results: ['Top 3 Cash Cup'] });
  const images = await render.renderImages(report);
  const html = render.renderHtml(report, images, { generatedAt: new Date() });
  assert.match(html, /^<!DOCTYPE html>/i);
  assert.ok(!/src="(?!data:)/.test(html), 'aucune ressource externe : images intégrées');
  const pdf = await render.renderPdf(report, images, { generatedAt: new Date() });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
});
