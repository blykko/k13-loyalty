'use strict';
/**
 * Module Communauté (ex-accueil_bot) : textes et réglages modifiables, rétention, grinders (validation,
 * rapport, paliers, inactifs), arrivée guidée et quête, candidatures, pronos.
 */
const test = require('node:test');
const assert = require('node:assert');
const { memoryDb } = require('./helpers');
const { SCHEMA, createCommunityStore } = require('../backend/services/community/store');
const { createConfig } = require('../backend/services/community/config');
const { createRetention } = require('../backend/services/community/retention');
const { createGrinders } = require('../backend/services/community/grinders');
const { createWelcome } = require('../backend/services/community/welcome');
const { createApplications } = require('../backend/services/community/applications');
const { createPronos, answerFor } = require('../backend/services/community/pronos');
const { SETTINGS } = require('../backend/services/community/defaults');

const FN = SETTINGS.roles.grinderFortnite, TIER1 = SETTINGS.roles.tiersFortnite[0], TIER2 = SETTINGS.roles.tiersFortnite[1];

function fakeGuild(members = {}) {
  const sent = [], dms = [], deleted = [], edits = [], channels = [];
  let n = 0;
  const g = {
    sent, dms, deleted, edits, channels, absences: new Set(), tag: true,
    name: () => 'K13 Esport',
    async member(id) { return members[id] || null; },
    async membersWithRole(role) { return Object.values(members).filter(m => m.roles.has(role)); },
    async allMembers() { return Object.values(members); },
    async addRole(id, role) { members[id].roles.add(role); },
    async removeRole(id, role) { members[id].roles.delete(role); },
    async send(channelId, payload) { const m = { id: `m${++n}`, channelId, ...payload }; sent.push(m); return m; },
    async dm(id, payload) { dms.push({ id, ...payload }); return { id: `d${++n}` }; },
    async editMessage(channelId, id, payload) { edits.push({ channelId, id, ...payload }); },
    async deleteMessage(channelId, id) { deleted.push(id); },
    async deleteChannel(id) { deleted.push(id); },
    async createPrivateChannel(o) { const c = { id: `c${++n}`, ...o }; channels.push(c); return c; },
    async createPrivateThread(parent, o) { const c = { id: `th${++n}`, parent, ...o }; channels.push(c); return c; },
    async recentAuthors() { return g.absences; },
    async hasServerTag() { return g.tag; },
  };
  return g;
}
const member = (id, name, roles = []) => ({ id, name, username: name.toLowerCase(), roles: new Set(roles), joinedAt: new Date('2026-01-01T00:00:00Z'), bot: false });

async function setup(now = new Date('2026-12-09T15:00:00Z'), members = {}) {
  const db = await memoryDb();
  db.dbRun('CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  for (const stmt of SCHEMA.split(';').map(x => x.trim()).filter(Boolean)) db.dbRun(stmt);
  const clock = { now };
  const store = createCommunityStore(db);
  const config = createConfig(store);
  const guild = fakeGuild(members);
  const rewards = [];
  const linked = new Set(['u1']);
  const loyalty = { isLinked: id => linked.has(id), reward(id, pts, label) { if (!linked.has(id)) return false; rewards.push({ id, pts, label }); return true; } };
  const now$ = () => clock.now;
  const grinders = createGrinders({ store, config, guild, now: now$ });
  return {
    db, store, config, guild, clock, rewards, linked, loyalty, grinders,
    retention: createRetention({ store, now: now$ }),
    welcome: createWelcome({ store, config, guild, loyalty, siteUrl: () => 'https://loyalty.k13-esport.com', now: now$ }),
    applications: createApplications({ store, config, guild, grinders, now: now$ }),
  };
}

// ── Réglages et textes ────────────────────────────────────────────────────────
test('textes : défauts, modification, variables, retour au texte d\'origine', async () => {
  const { config } = await setup();
  assert.match(config.render('grinder.welcome.fortnite.fr', { membre: '<@1>' }), /^Bienvenue parmi les \*\*grinders K13\*\* <@1> !/);
  assert.match(config.text('grinder.welcome.fortnite.fr'), /<@&1330616818573906093> => être repéré par les managers/);
  assert.match(config.text('grinder.welcome.brawlstars.en'), /"K13 \| nickname" must always stay active/);
  config.saveText('grinder.dm.fr', 'Salut {membre}, bienvenue chez les grinders {jeu} ! {inconnue}');
  assert.equal(config.render('grinder.dm.fr', { membre: 'Pruzen', jeu: 'Fortnite' }), 'Salut Pruzen, bienvenue chez les grinders Fortnite ! {inconnue}');
  assert.equal(config.texts().find(t => t.key === 'grinder.dm.fr').custom, true);
  config.resetText('grinder.dm.fr');
  assert.match(config.text('grinder.dm.fr'), /^✅ Tu as été accepté/);
  assert.throws(() => config.saveText('nexiste.pas', 'x'), /inconnu/);
});

test('réglages : fusion avec les défauts, IDs vérifiés, commandes configurables', async () => {
  const { config } = await setup();
  assert.equal(config.settings().channels.logs, '1398962773786103900');
  config.saveSettings({ channels: { welcome: '' }, welcome: { questReward: 2000 }, commands: { stats: { enabled: false, roles: ['1274411826410422385', 'abc'] } }, inconnu: 1 });
  const s = config.settings();
  assert.equal(s.channels.welcome, '');
  assert.equal(s.channels.logs, '1398962773786103900', 'le reste garde sa valeur');
  assert.equal(s.welcome.questReward, 2000);
  assert.deepEqual(s.commands.stats, { enabled: false, roles: ['1274411826410422385'] });
  assert.throws(() => config.saveSettings({ channels: { logs: 'pas-un-id' } }), /ID Discord invalide/);
  assert.throws(() => config.saveSettings({ welcome: { questReward: -5 } }), /nombre positif/);
});

// ── Rétention ─────────────────────────────────────────────────────────────────
test('rétention : arrivées, départs, ancienneté, cohortes et activation', async () => {
  const t = await setup(new Date('2026-12-01T10:00:00Z'));
  const { retention, clock } = t;
  retention.onJoin({ discordId: 'a', joinedAt: clock.now, inviterId: 'inv1' });
  retention.onJoin({ discordId: 'b', joinedAt: clock.now, inviterId: 'inv1' });
  retention.onJoin({ discordId: 'c', joinedAt: clock.now });
  retention.recordMessage('a');
  clock.now = new Date('2026-12-01T10:30:00Z');
  assert.equal(retention.onLeave({ discordId: 'b' }), 1800, 'ancienneté calculée depuis l\'arrivée enregistrée');
  clock.now = new Date('2026-12-09T10:00:00Z');
  retention.onLeave({ discordId: 'old', joinedAt: new Date('2026-01-01T00:00:00Z'), wasGrinder: true });
  const st = retention.stats({ days: 30 });
  assert.equal(st.joins, 3);
  assert.equal(st.leaves, 2);
  assert.equal(st.leftWithin24h, 1);
  assert.equal(st.grinderLeaves, 1);
  assert.deepEqual(st.byTenure.map(x => x.count), [1, 0, 0, 0, 1]);
  assert.deepEqual(st.retention.d7, { eligible: 3, stayed: 2, rate: 66.7 });
  assert.equal(st.activation.active, 1);
  const inv = st.inviters.find(x => x.inviterId === 'inv1');
  assert.equal(inv.joins, 2);
  assert.equal(inv.left7Rate, 50);
});

// ── Grinders ──────────────────────────────────────────────────────────────────
test('grinders : validation, rapport, palier proposé puis promotion, inactifs hors absence', async () => {
  const members = { g1: member('g1', 'Pruzen', [FN]), g2: member('g2', 'Firen', [FN, TIER1]), g3: member('g3', 'Absent', [FN]), new1: member('new1', 'Nouveau') };
  const t = await setup(new Date('2026-12-09T15:00:00Z'), members);
  const { grinders, store, guild, clock } = t;

  const r = await grinders.accept({ memberId: 'new1', gameId: 'fortnite', lang: 'en', channelId: '55', guildId: '99' });
  assert.ok(members.new1.roles.has(FN));
  assert.match(r.welcome, /^Welcome among the \*\*K13 grinders\*\* <@new1>!/);
  assert.match(r.dm, /https:\/\/discord\.com\/channels\/99\/55/);

  store.addActivity('g1', '2026-12-08', { messages: 40, vocal: 5 * 3600 });
  store.addActivity('g2', '2026-12-07', { messages: 10, vocal: 3600 });
  const rep = await grinders.report('fortnite', 7);
  assert.deepEqual(rep.map(x => [x.id, x.score]), [['g1', 90], ['g2', 20], ['g3', 0], ['new1', 0]]);
  assert.equal(rep.find(x => x.id === 'g2').tier, 1);

  // g1 : score 90 ≥ seuil du palier 1 (30) → proposé ; g2 (palier 1, score 20 < 100) et les scores nuls : non
  const props = await grinders.tierProposals('fortnite');
  assert.deepEqual(props.map(p => [p.id, p.next]), [['g1', 1]]);
  assert.equal((await grinders.tierProposals('fortnite')).length, 0, 'pas de nouvelle proposition pendant 14 jours');
  const pr = await grinders.promote('g2', 'fortnite', 2);
  assert.ok(members.g2.roles.has(TIER2) && !members.g2.roles.has(TIER1), 'un seul palier à la fois');
  assert.match(pr.dm, /palier 2/);

  // Inactifs : g3 n'a rien fait, g1 actif, g2 a déclaré une absence ; suivi démarré il y a 20 jours
  store.setKV('community_tracking_since', '2026-11-19');
  guild.absences = new Set(['g2']);
  store.upsertTier('new1', 'fortnite', { updated_at: '2026-12-09T15:00:00Z' }); // validé aujourd'hui : pas encore
  const ina = await grinders.inactive('fortnite');
  assert.deepEqual(ina.map(x => x.id), ['g3']);
  assert.equal((await grinders.inactive('fortnite')).length, 0, 'une alerte par période');
  clock.now = new Date('2026-12-20T15:00:00Z');
  assert.deepEqual((await grinders.inactive('fortnite')).map(x => x.id).sort(), ['g1', 'g3', 'new1']);
  assert.match(grinders.inactiveDm('g3', 'fortnite', 12), /12 jours.*<#1349671958630891540>/s);
});

// ── Arrivée guidée ────────────────────────────────────────────────────────────
test('arrivée : fil privé après l\'onboarding, visite du serveur, mission faisable depuis le fil, grind en option', async () => {
  const en = member('u1', 'Koya'); en.roleNames = new Set(['English', 'Fortnite']);
  const fr = member('u2', 'PasLié'); fr.roleNames = new Set(['Français']);
  const t = await setup(new Date('2026-12-09T15:00:00Z'), { u1: en, u2: fr });
  const { welcome, guild, store, rewards, config, clock } = t;
  const hello = config.settings().channels.hello;
  const flat = p => JSON.stringify(p.components.map(c => c.toJSON()));

  assert.equal(await welcome.onJoin('u1'), null, 'pas de fil avant la fin de l\'onboarding');
  guild.tag = false;
  const msg = await welcome.openThread('u1', en, 'Koya');
  assert.equal(await welcome.openThread('u1', en, 'Koya'), null, 'un seul fil');
  const thread = guild.channels.at(-1);
  assert.deepEqual([thread.parent, thread.name, thread.memberId], [config.settings().channels.welcome, '👋 Welcome Koya', 'u1']);
  let j = flat(msg);
  assert.match(j, /Welcome <@u1> to K13 Esport!.*The server at a glance.*become a K13 grinder.*Read the rules/);
  assert.match(j, /k13c:wl:rules:u1.*k13c:wl:intro:u1.*k13c:wl:interest:u1/);
  assert.ok(!/k13c:wl:apply/.test(j), 'pas de bouton Postuler tant que le grind n\'est pas choisi');

  await welcome.button('u1', 'rules');
  let r = await welcome.button('u1', 'interest', ['mates', 'grind']);
  j = flat(r.payload);
  assert.match(j, /For you.*Teammates.*K13 grinder/);
  assert.match(j, /k13c:wl:apply:fortnite:u1/);
  assert.ok(!/apply:brawlstars/.test(j), 'seulement le jeu choisi à l\'onboarding');
  assert.match(j, /k13c:wl:tag:u1/);
  guild.tag = true;
  r = await welcome.button('u1', 'tag');
  assert.ok(r.tag && /K13 tag detected/.test(flat(r.payload)));
  // Présentation depuis le fil : postée par le bot dans #discussion, la mission se termine
  const before = guild.sent.length;
  const intro = await welcome.introduce('u1', { pseudo: 'K13 Koya', jeux: 'Fortnite ranked', bio: 'Unreal\nzone wars' });
  assert.equal(guild.sent[before].channelId, hello);
  assert.match(guild.sent[before].content, /New in the community: <@u1>.*Fortnite ranked · K13 Koya\n> Unreal zone wars/s);
  assert.match(flat(intro.payload), /Mission complete!/);
  assert.deepEqual(rewards, [{ id: 'u1', pts: 1500, label: 'Quête d\'arrivée Discord' }]);
  await welcome.onApplied('u1', 'fortnite');
  assert.match(flat(welcome.card('u1')), /Application sent/);

  // Membre FR sans compte lié : écrire spontanément dans #discussion compte aussi ; points versés à la connexion
  await welcome.onJoin('u2');
  await welcome.openThread('u2', fr, 'PasLié');
  await welcome.button('u2', 'rules');
  await welcome.button('u2', 'interest', ['chill']);
  assert.equal(await welcome.onMessage('u2', 'autre'), false);
  assert.equal(await welcome.onMessage('u2', hello), true);
  assert.equal(rewards.length, 1);
  t.linked.add('u2');
  assert.equal(welcome.onLoyaltyLinked('u2'), true);
  assert.equal(welcome.onLoyaltyLinked('u2'), false);

  // Onboarding jamais terminé : fil ouvert au bout de 10 min ; fils supprimés au bout de 48 h
  await welcome.onJoin('u3');
  t.guild.member = async id => ({ ...member(id, 'Trois'), roleNames: new Set() });
  clock.now = new Date('2026-12-09T15:05:00Z');
  assert.equal(await welcome.openPending(10), 0);
  clock.now = new Date('2026-12-09T15:11:00Z');
  assert.equal(await welcome.openPending(10), 1);
  clock.now = new Date('2026-12-11T16:00:00Z');
  assert.equal(await welcome.cleanup(), 3);
  assert.ok(guild.deleted.includes(thread.id));
});

// ── Candidatures ──────────────────────────────────────────────────────────────
test('candidatures : formulaire, salon privé, acceptation, refus avec délai, relance des tickets', async () => {
  const members = { c1: member('c1', 'Candidat'), c2: member('c2', 'Refusé'), already: member('already', 'Déjà', [FN]) };
  const t = await setup(new Date('2026-12-09T15:00:00Z'), members);
  const { applications: A, guild, store, clock, config } = t;

  assert.match(await A.canApply('already', 'fortnite'), /déjà grinder/);
  assert.equal(await A.canApply('c1', 'fortnite'), null);
  const r = await A.submit({ discordId: 'c1', username: 'Candidat!', gameId: 'fortnite', lang: 'fr', tagOk: false, fields: { epic: 'K13 Candidat', tracker: 'https://fortnitetracker.com/x', level: 'PR 1200', dispo: 'soirs' } });
  assert.equal(r.channel.name, 'grind-candidat');
  assert.equal(r.channel.parentId, config.settings().categories.grindFortnite);
  assert.deepEqual(r.channel.roleIds, [config.settings().roles.grindManager]);
  assert.match(guild.sent.find(m => m.channelId === r.channel.id).content, /tag \*\*K13\*\*/);
  assert.match(await A.canApply('c1', 'fortnite'), /candidature en cours/);
  assert.ok(store.app === undefined && store.application(r.app.id).review_message_id);

  const done = await A.accept(r.app.id, { by: 'Manager', guildId: '99' });
  assert.equal(done.status, 'accepted');
  assert.ok(members.c1.roles.has(FN));
  assert.ok(guild.dms.some(d => d.id === 'c1' && /accepté/.test(d.content)));
  await assert.rejects(() => A.accept(r.app.id, { by: 'X' }), /déjà traitée/);

  const r2 = await A.submit({ discordId: 'c2', username: 'c2', gameId: 'brawlstars', lang: 'fr', tagOk: true, fields: {} });
  await A.refuse(r2.app.id, { by: 'Manager', reason: 'Niveau un peu juste' });
  assert.match(guild.dms.at(-1).content, /Niveau un peu juste.*7 jours/s);
  assert.match(await A.canApply('c2', 'brawlstars'), /retenter à partir du 16\/12\/2026/);
  const w = await A.waive(r2.app.id, { by: 'Manager' });
  assert.equal(w.waived, 1);
  assert.match(guild.dms.at(-1).content, /de nouveau postuler/);
  assert.equal(await A.canApply('c2', 'brawlstars'), null, 'délai levé : candidature possible tout de suite');
  await assert.rejects(() => A.waive(r.app.id), /refusée/);

  // Relance : ticket grind du bot de tickets sans réponse depuis plus de 24 h
  clock.now = new Date('2026-12-10T10:00:00Z');
  assert.equal(A.onChannelCreate({ id: 't1', parentId: config.settings().categories.grindFortnite }), 'grindFortnite');
  A.onChannelCreate({ id: 't2', parentId: config.settings().categories.question });
  A.onTicketMessage('t1', 'joueur', false);
  clock.now = new Date('2026-12-11T12:00:00Z');
  const before = guild.sent.length;
  assert.equal(await A.remind(), 1, 'seulement t1 : candidatures traitées, ticket « question » hors grind');
  assert.match(guild.sent[before].content, /<#t1> \(26 h\) — <@joueur>/);
  assert.equal(await A.remind(), 0, 'une relance par jour');
  A.onTicketMessage('t1', 'staff', true);
  assert.ok(store.ticket('t1').first_staff_at);
});

// ── Pronos ────────────────────────────────────────────────────────────────────
test('pronos : ouverture avant la cup, vote, clôture, résolution avec les tops du Studio', async () => {
  const t = await setup(new Date('2026-12-13T12:00:00Z'));
  const { store, config, guild, loyalty, rewards, clock } = t;
  const results = {};
  const cups = [{ eventId: 7, name: 'Cash Cup Trio', startsAt: new Date('2026-12-13T18:00:00Z') }, { eventId: 8, name: 'Plus tard', startsAt: new Date('2026-12-14T18:00:00Z') }];
  const P = createPronos({ store, config, guild, loyalty, upcomingCups: () => cups, resultFor: id => results[id] ?? null, now: () => clock.now });
  assert.deepEqual([1, 10, 11, 50, 99, 500, 501].map(answerFor), ['top10', 'top10', 'top50', 'top50', 'top100', 'top500', 'plus']);

  assert.equal((await P.tick()).created, 1, 'seule la cup qui commence dans moins de 6 h');
  const p = store.pronoForEvent(7);
  assert.match(guild.sent.at(-1).content, /Prono : Cash Cup Trio/);
  const v = await P.vote(p.id, 'u1', 'top50');
  assert.equal(v.linked, true);
  await P.vote(p.id, 'u2', 'top50');
  await P.vote(p.id, 'u3', 'top10');
  await P.vote(p.id, 'u3', 'top100'); // change d'avis
  assert.match(v.components[0].components[1].data.label, /Top 50 · 1/);
  await assert.rejects(() => P.vote(p.id, 'u1', 'nimporte'), /Choix inconnu/);

  clock.now = new Date('2026-12-13T18:01:00Z');
  assert.equal((await P.tick()).closed, 1);
  await assert.rejects(() => P.vote(p.id, 'u4', 'top10'), /clôturés/);
  results[7] = 37;
  assert.equal((await P.tick()).resolved, 1);
  const done = store.prono(p.id);
  assert.equal(done.answer, 'top50');
  assert.deepEqual(rewards, [{ id: 'u1', pts: 1000, label: 'Prono Cash Cup Trio' }], 'u2 a bon mais pas de compte lié');
  assert.match(guild.sent.at(-1).content, /meilleure place K13 \*\*37\*\*.*2 gagnant/);
  await assert.rejects(() => P.resolve(p.id, 3), /déjà résolu/);
});

// ── Couche Discord (fausses interactions) ─────────────────────────────────────
test('discord : droits des commandes, /grinder, /stats, /rapportvoc, boutons d\'arrivée et de candidature', async () => {
  const { createDiscordCommunity } = require('../backend/services/community/discord-community');
  const { PermissionFlagsBits } = require('discord.js');
  const members = { m1: member('m1', 'Nouveau'), g1: member('g1', 'Pruzen', [FN]) };
  const t = await setup(new Date(), members);
  const pr = createPronos({ store: t.store, config: t.config, guild: t.guild, loyalty: t.loyalty });
  t.guild.meta = () => ({ members: 4475 });
  const dc = createDiscordCommunity({ store: t.store, config: t.config, retention: t.retention, grinders: t.grinders, applications: t.applications, welcome: t.welcome, pronos: pr, guild: t.guild, guildId: '99', charts: require('../backend/services/charts'), parisDate: () => '2026-12-09' });
  const manager = SETTINGS.roles.grindManager;
  const replies = [];
  const ix = ({ name, opts = {}, sub, roles = [], admin = false, customId, fields = {}, kind = 'command', userId = 'staff1' }) => ({
    commandName: name, customId, user: { id: userId, username: 'blykko', tag: 'blykko' }, channelId: 'ch1', locale: 'fr',
    member: { displayName: 'Blykko', roles: { cache: new Set(roles) } },
    memberPermissions: { has: p => admin && p === PermissionFlagsBits.Administrator },
    options: { getUser: k => (opts[k] ? { id: opts[k], username: opts[k] } : null), getString: k => opts[k] ?? null, getInteger: k => opts[k] ?? null, getSubcommand: () => sub },
    channel: { send: async p => { replies.push(['channel', p]); } },
    fields: { getTextInputValue: k => fields[k] || '' },
    isButton: () => kind === 'button', isModalSubmit: () => kind === 'modal', isChatInputCommand: () => kind === 'command',
    reply: async p => replies.push(['reply', p]), deferReply: async () => {}, editReply: async p => replies.push(['edit', p]),
    showModal: async m => replies.push(['modal', m]), deferUpdate: async () => {}, update: async p => replies.push(['update', p]), followUp: async p => replies.push(['follow', p]),
  });

  await dc.onCommand(ix({ name: 'grinder', opts: { user: 'm1', jeu: 'fortnite' } }));
  assert.match(replies.pop()[1].content, /Permission refusée/);
  await dc.onCommand(ix({ name: 'grinder', opts: { user: 'm1', jeu: 'fortnite' }, roles: [manager] }));
  assert.ok(members.m1.roles.has(FN));
  assert.ok(replies.some(([k, p]) => k === 'channel' && /grinders K13/.test(p.content)));

  t.config.saveSettings({ commands: { stats: { enabled: false } } });
  await dc.onCommand(ix({ name: 'stats', admin: true }));
  assert.match(replies.pop()[1].content, /désactivée/);
  t.config.saveSettings({ commands: { stats: { enabled: true } } });
  t.retention.onJoin({ discordId: 'x', joinedAt: new Date(Date.now() - 86400e3) });
  await dc.onCommand(ix({ name: 'stats', admin: true }));
  const st = replies.pop()[1];
  assert.match(st.embeds[0].data.fields[0].value, /4475/);
  assert.equal(st.files.length, 1, 'graphique joint');

  t.store.addActivity('g1', require('../backend/services/time').parisDate(), { messages: 12, vocal: 7200 });
  await dc.onCommand(ix({ name: 'rapportvoc', opts: { jeu: 'fortnite' }, roles: [manager] }));
  const rep = replies.pop()[1];
  assert.match(rep.embeds[0].data.description, /<@g1> — 2 h voc · 12 msg · score \*\*32\*\*/);

  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:path:fan:m1', userId: 'm1' }));
  assert.match(replies.pop()[1].content, /Suivre K13/);
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:apply:brawlstars', userId: 'm1' }));
  assert.equal(replies.at(-1)[0], 'modal');
  await dc.onComponent(ix({ kind: 'modal', customId: 'k13c:applyform:brawlstars:fr', userId: 'm1', fields: { epic: 'K13 New', tracker: 'x', level: '30k', dispo: 'WE' } }));
  assert.match(replies.pop()[1], /Candidature envoyée ! Ton salon avec les managers : <#c\d+>/);
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:app:accept:1', userId: 'm1' }));
  assert.match(replies.pop()[1].content, /Réservé aux managers/);

  // Carte de bienvenue : les boutons mettent à jour la carte, la candidature confirme dans le fil
  members.m3 = member('m3', 'Arrivant');
  await t.welcome.onJoin('m3');
  await t.welcome.openThread('m3', members.m3, 'Arrivant');
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:wl:rules:m3', userId: 'other' }));
  assert.match(replies.pop()[1].content, /autre membre/);
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:wl:rules:m3', userId: 'm3' }));
  assert.equal(replies.at(-1)[0], 'update');
  const sel = ix({ kind: 'select', customId: 'k13c:wl:interest:m3', userId: 'm3' });
  sel.values = ['grind'];
  await dc.onComponent(sel);
  assert.match(JSON.stringify(replies.at(-1)[1].components.map(x => x.toJSON())), /k13c:wl:apply:fortnite:m3/);
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:wl:intro:m3', userId: 'm3' }));
  assert.equal(replies.at(-1)[0], 'modal');
  const introIx = ix({ kind: 'modal', customId: 'k13c:introform:m3', userId: 'm3', fields: { pseudo: 'Arr', jeux: 'BR', bio: '' } });
  await dc.onComponent(introIx);
  assert.equal(replies.at(-1)[0], 'edit', 'la carte est mise à jour, pas de message éphémère');
  assert.equal(t.store.quest('m3').said_hello, 1);
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:wl:apply:fortnite:m3', userId: 'm3' }));
  assert.equal(replies.at(-1)[0], 'modal');
  const cardIx = ix({ kind: 'modal', customId: 'k13c:applyform:fortnite:fr', userId: 'm3', fields: { epic: 'K13 Arrivant' } });
  cardIx.message = { components: [{}], flags: { has: () => true } };
  await dc.onComponent(cardIx);
  assert.match(replies.at(-1)[1].content, /Candidature envoyée/);
  assert.equal(replies.at(-1)[0], 'channel', 'confirmation postée dans le fil, pas en éphémère');
  assert.equal(t.store.quest('m3').applied, 1);
});
