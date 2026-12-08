'use strict';
/**
 * Idées de contenu : sources (API simulées, filtre gaming des tendances), banque de modèles, digest du lundi,
 * /idees en réponse privée.
 */
const test = require('node:test');
const assert = require('node:assert');
const { memoryDb } = require('./helpers');
const S = require('../backend/services/ideas/sources');
const { BANK, PLATFORMS, pickIdeas, varsOf } = require('../backend/services/ideas/idea-bank');
const { SCHEMA, createIdeasStore, createIdeasService } = require('../backend/services/ideas/ideas-service');
const { createDiscordIdeas, digestEmbed } = require('../backend/services/ideas/discord-ideas');

const VALUES = {
  news: ['Une nouvelle ère commence', 'Tenues Drake'], version: '44.00', skin: ['Catrin des neiges', 'Usada Pekora'],
  competition: [{ name: 'Trios Cash Cup', day: 'Jeudi 10 déc' }], result: ['Top 3 en Cash Cup'], joueur: ['Blykko', 'Zuki'], trend: ['fortnite chapitre 7'],
};

test('sources : actu, version, nouveautés et tendances filtrées sur le gaming', async () => {
  const http = async url => ({
    ok: true,
    json: async () => (url.includes('/news/') ? { data: { motds: [{ title: 'Une nouvelle ère', body: 'Explorez…' }, { title: '-', body: '-' }] } }
      : { data: { build: '++Fortnite+Release-44.00-CL-61084164', items: { br: [{ name: 'Sac', type: { value: 'backpack' } }, { name: 'Catrin', type: { value: 'outfit', displayValue: 'Tenue' }, rarity: { displayValue: 'Épique' } }] } } }),
    text: async () => `<rss><channel>
      <item><title>salah abdeslam</title><ht:approx_traffic>100+</ht:approx_traffic></item>
      <item><title>fortnite chapitre 7</title><ht:approx_traffic>5000+</ht:approx_traffic></item>
      <item><title>zevent 2026</title><ht:approx_traffic>2000+</ht:approx_traffic></item>
      <item><title>virginie efira</title></item></channel></rss>`,
  });
  assert.deepEqual((await S.fortniteNews({ http })).map(n => n.title), ['Une nouvelle ère']);
  const f = await S.fortniteNew({ http });
  assert.equal(f.version, '44.00');
  assert.equal(f.items[0].name, 'Catrin', 'tenues d\'abord');
  assert.deepEqual((await S.gamingTrends({ http })).map(t => t.title), ['fortnite chapitre 7', 'zevent 2026'], 'les sujets hors gaming sont écartés');
});

test('banque : modèles valides, trois plateformes, variables connues', () => {
  const known = new Set(['news', 'version', 'skin', 'competition', 'jour', 'result', 'joueur', 'trend']);
  assert.ok(BANK.length >= 45);
  assert.equal(new Set(BANK.map(t => t.id)).size, BANK.length, 'ids uniques');
  for (const t of BANK) {
    assert.ok(PLATFORMS.includes(t.platform), t.id);
    for (const v of varsOf(t.hook)) assert.ok(known.has(v), `${t.id} : {${v}}`);
  }
  for (const p of PLATFORMS) assert.ok(BANK.filter(t => t.platform === p && !varsOf(t.hook).length).length >= 3, `${p} : des idées même sans actu`);
});

test('idées : 5, une par plateforme au moins, complètes, variées, sans répétition récente', () => {
  const ideas = pickIdeas(VALUES, { seed: '2026-12-07' });
  assert.equal(ideas.length, 5);
  for (const p of PLATFORMS) assert.ok(ideas.some(i => i.platform === p), p);
  assert.ok(ideas.every(i => !/\{\w+\}/.test(i.hook)), 'aucune variable non remplie');
  assert.deepEqual(pickIdeas(VALUES, { seed: '2026-12-07' }), ideas, 'même semaine → même sélection');
  const next = pickIdeas(VALUES, { seed: '2026-12-14', recent: ideas.map(i => i.id) });
  assert.equal(next.filter(i => ideas.some(x => x.id === i.id)).length, 0, 'pas les mêmes modèles la semaine suivante');
  // Sans actu : uniquement des modèles sans variable
  const bare = pickIdeas({}, { seed: 'x' });
  assert.equal(bare.length, 5);
  assert.ok(bare.every(i => !varsOf(BANK.find(t => t.id === i.id).hook).length));
  const jour = pickIdeas(VALUES, { seed: 'y', count: 40 }).find(i => i.id === 'tt-comp-prono');
  assert.match(jour.hook, /^Jeudi 10 déc, Trios Cash Cup/);
});

async function setup(now = new Date('2026-12-07T09:30:00Z')) {
  const db = await memoryDb();
  db.dbRun(SCHEMA);
  const sent = [];
  const clock = { now };
  const service = createIdeasService({
    sources: { news: async () => [{ title: 'Une nouvelle ère', body: '' }], fresh: async () => { throw new Error('HTTP 503'); }, trends: async () => [] },
    context: { competitions: () => VALUES.competition, results: () => VALUES.result, players: () => VALUES.joueur },
    store: createIdeasStore(db), notifier: { async send(d) { sent.push(d); } }, now: () => clock.now,
  });
  return { service, sent, clock };
}

test('digest : le lundi à l\'heure choisie, une fois, malgré une source en panne', async () => {
  const { service, sent, clock } = await setup(new Date('2026-12-07T08:00:00Z')); // lundi 9 h à Paris
  assert.equal(await service.tick({ hour: 10 }), null, 'trop tôt');
  clock.now = new Date('2026-12-07T09:30:00Z');
  const d = await service.tick({ hour: 10 });
  assert.equal(d.week, '2026-12-07');
  assert.deepEqual(d.errors, ['Nouveautés Fortnite : HTTP 503']);
  assert.equal(d.ideas.length, 5);
  assert.equal(sent.length, 1);
  assert.equal(await service.tick({ hour: 10 }), null, 'une seule fois par semaine');
  clock.now = new Date('2026-12-08T09:30:00Z');
  assert.equal(await service.tick({ hour: 10 }), null, 'pas le mardi');
  const e = digestEmbed(d).toJSON();
  assert.ok(e.fields.some(f => f.name.includes('Actu')));
  assert.ok(e.fields.some(f => f.name.includes('Compétitions') && f.value.includes('Trios Cash Cup')));
  assert.match(e.footer.text, /Rien n'est publié/);
});

test('/idees : réponse privée, réservée à l\'équipe comm', async () => {
  const { service } = await setup();
  const d = createDiscordIdeas({ service, channelId: 'c', roleIds: ['comm'], getClient: () => null });
  const replies = [];
  const i = (roles, opts = {}) => ({
    commandName: 'idees', isChatInputCommand: () => true, user: { id: '1' },
    member: { roles: { cache: new Set(roles) } }, memberPermissions: { has: () => false },
    options: { getBoolean: k => opts[k] ?? null },
    reply: async r => replies.push(r), deferReply: async r => replies.push(r), editReply: async r => replies.push(r),
  });
  await d.handle(i([]));
  assert.match(replies.at(-1).content, /Réservé/);
  await d.handle(i(['comm']));
  assert.equal(replies.at(-2).flags, 64, 'éphémère');
  assert.match(replies.at(-1).content, /5 idées/);
  await d.handle(i(['comm'], { digest: true }));
  assert.ok(replies.at(-1).embeds);
});
