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
  const grinders = createGrinders({ store, config, guild, loyalty, now: now$ });
  // Même câblage qu'en production : la carte de bienvenue suit l'état réel des candidatures
  let welcome = null;
  const changes = [];
  const applications = createApplications({ store, config, guild, grinders, now: now$, readCode: async url => ({ found: /k13e/i.test(url) }), onChange: async id => { changes.push(id); return welcome?.refresh(id); } });
  welcome = createWelcome({ store, config, guild, loyalty, applyState: (id, g) => applications.state(id, g), siteUrl: () => 'https://loyalty.k13-esport.com', now: now$ });
  return { db, store, config, guild, clock, rewards, linked, loyalty, grinders, retention: createRetention({ store, now: now$ }), welcome, applications, changes };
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
  assert.match(config.text('grinder.dm.fr'), /^Bienvenue chez les grinders/);
  assert.throws(() => config.saveText('nexiste.pas', 'x'), /inconnu/);
});

test('réglages : fusion avec les défauts, IDs vérifiés, commandes configurables', async () => {
  const { config } = await setup();
  assert.equal(config.settings().channels.logs, '1398962773786103900');
  config.saveSettings({ channels: { welcome: '' }, grind: { weeklyReward: 2000 }, commands: { stats: { enabled: false, roles: ['1274411826410422385', 'abc'] } }, inconnu: 1 });
  const s = config.settings();
  assert.equal(s.channels.welcome, '');
  assert.equal(s.channels.logs, '1398962773786103900', 'le reste garde sa valeur');
  assert.equal(s.grind.weeklyReward, 2000);
  assert.deepEqual(s.commands.stats, { enabled: false, roles: ['1274411826410422385'] }, 'IDs gardés en texte (pas convertis en nombres)');
  assert.equal(typeof s.commands.stats.roles[0], 'string');
  config.saveSettings({ grind: { tierThresholds: ['10', 20, 'x'] } });
  assert.deepEqual(config.settings().grind.tierThresholds, [10, 20], 'les seuils restent des nombres');
  assert.throws(() => config.saveSettings({ channels: { logs: 'pas-un-id' } }), /ID Discord invalide/);
  assert.throws(() => config.saveSettings({ grind: { weeklyReward: -5 } }), /nombre positif/);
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

// Texte complet d'un message (embeds + composants) pour les vérifications
const flat = p => JSON.stringify({ c: p.content || '', e: (p.embeds || []).map(e => (e.toJSON ? e.toJSON() : e)), k: (p.components || []).map(c => (c.toJSON ? c.toJSON() : c)) });
const buttonsOf = p => (p.components || []).flatMap(r => (r.toJSON ? r.toJSON() : r).components || []);

// ── Arrivée guidée ────────────────────────────────────────────────────────────
test('arrivée : fil privé après l\'onboarding, carte de 2 lignes qui mène au grind, « Plus tard »', async () => {
  const en = member('u1', 'Koya'); en.roleNames = new Set(['English', 'Fortnite']);
  const fr = member('u2', 'Fan'); fr.roleNames = new Set(['Français']);
  const t = await setup(new Date('2026-12-09T15:00:00Z'), { u1: en, u2: fr });
  const { welcome, guild, config, clock } = t;

  assert.equal(await welcome.onJoin('u1'), null, 'pas de fil avant la fin de l\'onboarding');
  const msg = await welcome.openThread('u1', en, 'Koya');
  assert.equal(await welcome.openThread('u1', en, 'Koya'), null, 'un seul fil');
  const thread = guild.channels.at(-1);
  assert.deepEqual([thread.parent, thread.name, thread.memberId], [config.settings().channels.welcome, '👋 Welcome Koya', 'u1']);
  const e = msg.embeds[0].toJSON();
  assert.equal(e.title, 'Welcome to K13, Koya 👋');
  assert.equal(e.description, 'We grind together here. Want to play under our colors? Apply as a grinder, it takes 2 minutes 👇', 'carte très courte, rien à lire');
  assert.ok(!/r[eè]gle|rules/i.test(flat(msg)), 'plus rien sur le règlement');
  assert.deepEqual(buttonsOf(msg).map(b => [b.custom_id, b.label]), [['k13c:wl:apply:fortnite:u1', 'Become a Fortnite grinder'], ['k13c:wl:later:u1', 'Later']], 'seulement le jeu de l\'onboarding + Plus tard');

  // FR sans jeu choisi : les deux jeux ; « Plus tard » : carte réduite, le bouton reste
  await welcome.onJoin('u2');
  const m2 = await welcome.openThread('u2', fr, 'Fan');
  assert.equal(guild.channels.at(-1).name, '👋 Bienvenue Fan');
  assert.deepEqual(buttonsOf(m2).map(b => b.label), ['Devenir grinder Fortnite', 'Devenir grinder Brawl Stars', 'Plus tard']);
  const later = await welcome.button('u2', 'later');
  assert.match(later.payload.embeds[0].toJSON().description, /Ça marche 👌 Le bouton reste là/);
  assert.deepEqual(buttonsOf(later.payload).map(b => b.label), ['Devenir grinder Fortnite', 'Devenir grinder Brawl Stars']);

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
  assert.equal(await welcome.cleanup(), 0, 'rien à supprimer deux fois');
});

// ── Candidatures : tous les cas ───────────────────────────────────────────────
const FIELDS = { epic: 'K13 Test', tracker: 'https://fortnitetracker.com/profile/all/test', level: 'PR 1200', dispo: 'soirs', motivation: 'Je veux grind\navec vous' };

test('candidatures Brawl Stars : salon dans « Tickets Grind BS », même si le réglage a été vidé', async () => {
  const { applications: A, config } = await setup(new Date('2026-12-09T15:00:00Z'), { b1: member('b1', 'BS1'), b2: member('b2', 'BS2') });
  const r = await A.submit({ discordId: 'b1', username: 'b1', gameId: 'brawlstars', lang: 'fr', tagOk: true, fields: FIELDS });
  assert.equal(r.channel.parentId, '1477683265543475414');
  config.saveSettings({ categories: { grindBrawl: '' } });
  const r2 = await A.submit({ discordId: 'b2', username: 'b2', gameId: 'brawlstars', lang: 'fr', tagOk: true, fields: FIELDS });
  assert.equal(r2.channel.parentId, '1477683265543475414');
});

test('candidatures : envoi, salon privé, fiches synchronisées, acceptation, doublons', async () => {
  const members = { c1: member('c1', 'Candidat'), already: member('already', 'Déjà', [FN]) };
  const t = await setup(new Date('2026-12-09T15:00:00Z'), members);
  const { applications: A, guild, store, config, changes } = t;
  const s = config.settings();

  assert.deepEqual(await A.state('already', 'fortnite'), { state: 'grinder' });
  assert.match(await A.canApply('already', 'fortnite'), /déjà grinder/);
  assert.match(await A.canApply('already', 'fortnite', 'en'), /already a Fortnite grinder/);
  assert.equal(await A.canApply('c1', 'fortnite'), null);

  const r = await A.submit({ discordId: 'c1', username: 'Candidat!', gameId: 'fortnite', lang: 'fr', tagOk: false, fields: FIELDS });
  assert.equal(r.channel.name, 'grind-candidat');
  assert.equal(r.channel.parentId, s.categories.grindFortnite);
  assert.deepEqual(r.channel.roleIds, [s.roles.grindManager, ...s.roles.moderators], 'managers + modos voient le salon');
  // Ce qu'il manque est demandé directement dans le chat, en bas : tag (avec bouton) puis capture
  const inTicket = guild.sent.filter(m => m.channelId === r.channel.id);
  assert.doesNotMatch(flat(inTicket[0]), /tag|capture/i, 'l\'embed d\'accueil ne liste plus les conditions');
  const tagMsg = inTicket.find(m => /Mets le tag \*\*K13\*\*/.test(m.content || ''));
  assert.deepEqual(buttonsOf(tagMsg).map(b => b.custom_id), [`k13c:app:tag:${r.app.id}`]);
  assert.ok(inTicket.indexOf(tagMsg) > inTicket.findIndex(m => m.id === store.application(r.app.id).ticket_message_id), 'demandes postées après la fiche');
  assert.ok(inTicket.some(m => /capture de la boutique Fortnite.*K13E/.test(m.content || '')));
  const app = store.application(r.app.id);
  assert.ok(app.review_message_id && app.ticket_message_id, 'fiche staff + fiche dans le salon privé');
  const staffCard = guild.sent.find(m => m.id === app.review_message_id);
  assert.equal(staffCard.channelId, s.channels.grindApplications);
  assert.equal(staffCard.content, undefined, 'aucun ping dans les logs par défaut');
  const e = staffCard.embeds[0].toJSON();
  assert.equal(e.color, 0xF59E0B);
  assert.equal(e.title, '🎯 Candidature grinder Fortnite · n°1');
  assert.match(e.description, /<@c1> veut rejoindre les \*\*K13 Grinders \| Fortnite\*\* 🇫🇷/);
  assert.match(e.description, /👤 \*\*Profil\*\*\n> - Pseudo en jeu : \*\*K13 Test\*\*\n> - Tracker : \[https:\/\/fortnitetracker/);
  assert.match(e.description, /Tag K13 : ⏳ pas encore sur son profil/);
  assert.match(e.description, /> Je veux grind\n> avec vous/);
  assert.deepEqual(buttonsOf(staffCard).map(b => b.custom_id), ['k13c:app:accept:1', 'k13c:app:refuse:1', 'k13c:app:codeok:1', 'k13c:app:close:1']);
  assert.equal(buttonsOf(staffCard)[0].disabled, true, 'Accepter bloqué tant que le code n\'est pas validé');
  assert.match(e.description, /Code créateur K13E : ⏳ en attente de la capture/);
  assert.deepEqual(changes, ['c1'], 'carte de bienvenue prévenue');

  // Doublons : impossible de postuler deux fois, ni sur l'autre jeu pendant une candidature en cours
  assert.match(await A.canApply('c1', 'fortnite'), /candidature en cours/);
  assert.match(await A.canApply('c1', 'brawlstars'), /candidature en cours/);
  await assert.rejects(() => A.submit({ discordId: 'c1', username: 'c1', gameId: 'fortnite', lang: 'fr', tagOk: true, fields: FIELDS }), /candidature en cours/);

  const lastStaffCard = () => { const a = store.application(r.app.id); return guild.edits.filter(x => x.id === a.review_message_id).at(-1); };
  // Code créateur : condition pour accepter
  await assert.rejects(() => A.accept(r.app.id, { by: 'Manager', guildId: '99' }), /code créateur K13E n'est pas encore validé/);
  assert.equal(await A.onCandidateImage(r.channel.id, 'autre', ['https://cdn/k13e.png']), null, 'image d\'un autre membre ignorée');
  const unread = await A.onCandidateImage(r.channel.id, 'c1', ['https://cdn/flou.png']);
  assert.deepEqual(unread, { found: false, read: true });
  assert.ok(guild.sent.some(m => m.channelId === r.channel.id && /n'arrive pas à lire le code \*\*K13E\*\*/.test(m.content || '')));
  assert.match(flat(lastStaffCard()), /code pas lu automatiquement : à vérifier/);
  assert.equal(store.application(r.app.id).code_ok, null);
  const read = await A.onCandidateImage(r.channel.id, 'c1', ['https://cdn/boutique-k13e.png']);
  assert.deepEqual(read, { found: true, read: true });
  assert.ok(guild.sent.some(m => m.channelId === r.channel.id && /je vois le code \*\*K13E\*\*/.test(m.content || '')));
  assert.equal(store.application(r.app.id).code_by, 'auto');
  assert.match(flat(lastStaffCard()), /✅ repéré automatiquement/);
  assert.equal(buttonsOf(lastStaffCard())[0].disabled, false, 'Accepter débloqué');
  await A.setCode(r.app.id, false, { by: 'Manager' });
  assert.match(flat(lastStaffCard()), /❌ pas bon \(Manager\)/);
  await assert.rejects(() => A.accept(r.app.id, { by: 'Manager', guildId: '99' }), /pas encore validé/);
  await A.setCode(r.app.id, true, { by: 'Manager' });
  assert.match(flat(lastStaffCard()), /✅ validé par Manager/);

  const editsBefore = guild.edits.length;
  const done = await A.accept(r.app.id, { by: 'Manager', guildId: '99' });
  assert.equal(done.status, 'accepted');
  assert.ok(members.c1.roles.has(FN));
  assert.ok(guild.dms.some(d => d.id === 'c1' && /Bienvenue chez les grinders/.test(d.content)));
  const edited = guild.edits.slice(editsBefore).filter(x => [app.review_message_id, app.ticket_message_id].includes(x.id));
  assert.equal(edited.length, 2, 'les deux fiches mises à jour');
  assert.match(flat(edited[0]), /Acceptée\*\* par Manager/);
  assert.deepEqual(buttonsOf(edited[0]).map(b => b.custom_id), ['k13c:app:close:1'], 'plus de boutons Accepter/Refuser');
  await assert.rejects(() => A.accept(r.app.id, { by: 'X' }), /déjà traitée/);
  await assert.rejects(() => A.refuse(r.app.id, { by: 'X' }), /déjà traitée/);
  await assert.rejects(() => A.waive(r.app.id), /refusée/);
  assert.equal((await A.state('c1', 'fortnite')).state, 'grinder');
  assert.ok(store.ticket(r.channel.id).first_staff_at, 'le ticket compte comme traité');
});

test('candidatures : refus, délai de 7 jours, levée du délai, nouvelle candidature, refus multiples', async () => {
  const members = { c2: member('c2', 'Refusé') };
  const t = await setup(new Date('2026-12-09T15:00:00Z'), members);
  const { applications: A, guild, store, clock, config } = t;

  const r1 = await A.submit({ discordId: 'c2', username: 'c2', gameId: 'fortnite', lang: 'en', tagOk: true, fields: FIELDS });
  await A.refuse(r1.app.id, { by: 'Manager', reason: 'Level a bit low' });
  assert.match(guild.dms.at(-1).content, /not taking your Fortnite grinder application.*Level a bit low.*7 days/s, 'MP de refus dans la langue du candidat');
  let st = await A.state('c2', 'fortnite');
  assert.equal(st.state, 'cooldown');
  assert.equal(st.until.toISOString(), '2026-12-16T15:00:00.000Z');
  assert.match(await A.canApply('c2', 'fortnite'), /retenter à partir du 16\/12\/2026/);
  assert.equal(await A.canApply('c2', 'brawlstars'), null, 'un refus Fortnite ne bloque pas Brawl Stars');
  const refusedCard = guild.edits.at(-1);
  assert.match(flat(refusedCard), /Refusée\*\* par Manager : \*Level a bit low\*.*Peut repostuler le 16\/12\/2026/s);
  assert.deepEqual(buttonsOf(refusedCard).map(b => b.custom_id), ['k13c:app:waive:1', 'k13c:app:close:1']);

  // Levée du délai : candidature possible tout de suite, MP une seule fois
  const dmsBefore = guild.dms.length;
  const w = await A.waive(r1.app.id, { by: 'Manager' });
  assert.equal(w.waived, 1);
  assert.equal(guild.dms.length, dmsBefore + 1);
  assert.match(guild.dms.at(-1).content, /apply again as a Fortnite grinder/);
  assert.match(flat(guild.edits.at(-1)), /Délai levé/);
  assert.deepEqual(buttonsOf(guild.edits.at(-1)).map(b => b.custom_id), ['k13c:app:close:1'], 'bouton « Lever le délai » retiré');
  await A.waive(r1.app.id, { by: 'Manager' });
  assert.equal(guild.dms.length, dmsBefore + 1, 'deuxième clic : pas de second MP');
  assert.deepEqual(await A.state('c2', 'fortnite'), { state: 'can' });
  assert.equal(await A.canApply('c2', 'fortnite'), null);

  // Nouvelle candidature après la levée, puis nouveau refus : le délai repart (la levée ne compte que pour l'ancien refus)
  const r2 = await A.submit({ discordId: 'c2', username: 'c2', gameId: 'fortnite', lang: 'fr', tagOk: true, fields: FIELDS });
  assert.equal(r2.app.status, 'pending');
  clock.now = new Date('2026-12-10T10:00:00Z');
  await A.refuse(r2.app.id, { by: 'Manager', reason: 'Toujours un peu juste' });
  assert.equal((await A.state('c2', 'fortnite')).state, 'cooldown');
  assert.match(await A.canApply('c2', 'fortnite'), /17\/12\/2026/);
  // Le plus récent refus compte : on lève le délai du dernier → possible, même si un ancien refus non levé existe
  await A.waive(r2.app.id, { by: 'Manager' });
  assert.equal(await A.canApply('c2', 'fortnite'), null);

  // Sans levée : possible après 7 jours pile
  const r3 = await A.submit({ discordId: 'c2', username: 'c2', gameId: 'fortnite', lang: 'fr', tagOk: true, fields: FIELDS });
  await A.refuse(r3.app.id, { by: 'Manager', reason: '' });
  clock.now = new Date('2026-12-17T09:59:00Z');
  assert.equal((await A.state('c2', 'fortnite')).state, 'cooldown');
  clock.now = new Date('2026-12-17T10:00:00Z');
  assert.equal((await A.state('c2', 'fortnite')).state, 'can');

  // Délai réglable (0 = jamais de délai) et candidatures fermées
  const r4 = await A.submit({ discordId: 'c2', username: 'c2', gameId: 'fortnite', lang: 'fr', tagOk: true, fields: FIELDS });
  await A.refuse(r4.app.id, { by: 'Manager' });
  config.saveSettings({ applications: { retryDays: 0 } });
  assert.equal((await A.state('c2', 'fortnite')).state, 'can');
  config.saveSettings({ applications: { enabled: false } });
  assert.match(await A.canApply('c2', 'fortnite'), /fermées/);
  assert.equal(store.applications().length, 4);
});

test('candidatures : fermeture du salon, annulation, relance des tickets sans réponse', async () => {
  const members = { c3: member('c3', 'Annule') };
  const t = await setup(new Date('2026-12-09T15:00:00Z'), members);
  const { applications: A, guild, store, clock, config } = t;

  const r = await A.submit({ discordId: 'c3', username: 'c3', gameId: 'brawlstars', lang: 'fr', tagOk: true, fields: FIELDS });
  assert.equal(r.channel.parentId, '1477683265543475414', 'catégorie « Tickets Grind BS »');
  const c = await A.close(r.app.id);
  assert.equal(c.status, 'cancelled');
  assert.ok(guild.deleted.includes(r.channel.id));
  assert.ok(store.ticket(r.channel.id).closed_at);
  assert.equal(await A.canApply('c3', 'brawlstars'), null, 'candidature annulée : on peut repostuler');
  await assert.rejects(() => A.accept(r.app.id, { by: 'X' }), /déjà traitée/);
  await assert.rejects(() => A.close(999), /introuvable/);

  clock.now = new Date('2026-12-10T10:00:00Z');
  assert.equal(A.onChannelCreate({ id: 't1', parentId: config.settings().categories.grindFortnite }), 'grindFortnite');
  A.onChannelCreate({ id: 't2', parentId: config.settings().categories.question });
  assert.equal(A.onChannelCreate({ id: 't3', parentId: 'autre' }), null);
  A.onTicketMessage('t1', 'joueur', false);
  clock.now = new Date('2026-12-11T12:00:00Z');
  const before = guild.sent.length;
  assert.equal(await A.remind(), 1, 'seulement t1 : ticket « question » hors grind');
  const rem = guild.sent[before];
  assert.equal(rem.content, undefined, 'relance sans ping par défaut');
  assert.match(flat(rem), /1 ticket\(s\) grind sans réponse.*<#t1> · depuis 26 h · <@joueur>/s);
  assert.equal(await A.remind(), 0, 'une relance par jour');
  config.saveSettings({ logs: { pingRoles: true } });
  clock.now = new Date('2026-12-12T13:00:00Z');
  await A.remind();
  assert.equal(guild.sent.at(-1).content, `<@&${config.settings().roles.grindManager}>`, 'ping réactivable');
  A.onTicketMessage('t1', 'staff', true);
  assert.ok(store.ticket('t1').first_staff_at);
  A.onChannelDelete('t1');
  assert.ok(store.ticket('t1').closed_at);
});

test('carte de bienvenue : le bouton suit l\'état réel (en cours, refus, délai levé, grinder)', async () => {
  const k = member('k', 'Koya'); k.roleNames = new Set(['Fortnite']);
  const t = await setup(new Date('2026-12-09T15:00:00Z'), { k });
  const { welcome, applications: A, guild } = t;
  await welcome.onJoin('k');
  const msg = await welcome.openThread('k', k, 'Koya');
  const applyBtn = p => buttonsOf(p).find(b => /wl:apply:fortnite/.test(b.custom_id || ''));
  const lastCard = () => guild.edits.filter(e => e.id === msg.id).at(-1);

  assert.deepEqual([applyBtn(msg).label, applyBtn(msg).disabled], ['Devenir grinder Fortnite', false]);
  const r = await A.submit({ discordId: 'k', username: 'k', gameId: 'fortnite', lang: 'fr', tagOk: true, fields: FIELDS });
  assert.deepEqual([applyBtn(lastCard()).label, applyBtn(lastCard()).disabled], ['Fortnite : en cours', true], 'la carte se met à jour toute seule');
  assert.match(flat(lastCard()), new RegExp(`candidature envoyée, ça se passe dans <#${r.channel.id}>`));
  assert.ok(!buttonsOf(lastCard()).some(b => /later/.test(b.custom_id || '')), '« Plus tard » disparaît une fois candidaté');
  await A.refuse(r.app.id, { by: 'M' });
  assert.deepEqual([applyBtn(lastCard()).label, applyBtn(lastCard()).disabled], ['Fortnite : 16/12', true]);
  assert.match(flat(lastCard()), /tu pourras repostuler le 16\/12/);
  await A.waive(r.app.id, { by: 'M' });
  assert.deepEqual([applyBtn(lastCard()).label, applyBtn(lastCard()).disabled], ['Devenir grinder Fortnite', false], 'délai levé : le bouton se réactive');
  const r2 = await A.submit({ discordId: 'k', username: 'k', gameId: 'fortnite', lang: 'fr', tagOk: true, fields: FIELDS });
  await A.setCode(r2.app.id, true, { by: 'M' });
  await A.accept(r2.app.id, { by: 'M', guildId: '99' });
  assert.deepEqual([applyBtn(lastCard()).label, applyBtn(lastCard()).disabled], ['Grinder Fortnite ✅', true]);
  assert.match(flat(lastCard()), /tu es grinder K13 ! Rendez-vous dans <#1341188044321194050>/);
  assert.equal(lastCard().embeds[0].toJSON().color, 0x22C55E);
});

// ── Fidélisation des grinders ─────────────────────────────────────────────────
test('grinders : semaine validée → points + série + bonus toutes les 4 semaines, progression personnelle', async () => {
  const members = { a: member('a', 'Actif', [FN, TIER1]), b: member('b', 'Mou', [FN]), c: member('c', 'Absent', [FN]) };
  const t = await setup(new Date('2026-12-13T21:00:00Z'), members); // dimanche soir
  const { grinders: G, store, rewards, linked } = t;
  linked.add('a');
  assert.equal(G.weekOf(new Date('2026-12-13T21:00:00Z')), '2026-12-07', 'semaine du lundi');
  assert.equal(G.weekOf(new Date('2026-12-07T00:30:00+01:00')), '2026-12-07');

  // 3 semaines déjà validées d'affilée pour a
  for (const w of ['2026-11-16', '2026-11-23', '2026-11-30']) store.addWeek('a', 'fortnite', w, 50, 500, 'x');
  store.addActivity('a', '2026-12-08', { messages: 20, vocal: 2 * 3600 }); // 40
  store.addActivity('b', '2026-12-09', { messages: 10 });                  // 10 < 30
  store.addActivity('b', '2026-12-01', { messages: 100 });                 // semaine d'avant : ne compte pas

  const v = await G.validateWeek('fortnite');
  assert.equal(v.week, '2026-12-07');
  assert.deepEqual(v.validated.map(x => [x.id, x.score, x.streak, x.bonus, x.points]), [['a', 40, 4, 1500, 2000]], '4e semaine d\'affilée : bonus');
  assert.deepEqual(rewards, [{ id: 'a', pts: 2000, label: 'Semaine grind Fortnite + série de 4' }]);
  assert.equal((await G.validateWeek('fortnite')).validated.length, 0, 'pas deux fois la même semaine');

  const me = await G.me('a', 'fortnite');
  assert.deepEqual([me.weekScore, me.min, me.done, me.rank, me.of, me.streak, me.nextBonusIn], [40, 30, true, 1, 3, 4, 4]);
  assert.deepEqual([me.tier, me.next, me.need, me.weeksValidated, me.pointsEarned], [1, 2, 100, 4, 3500]);
  assert.equal(me.bar(15, 30), '▰▰▰▰▰▱▱▱▱▱');
  const mb = await G.me('b', 'fortnite');
  assert.deepEqual([mb.weekScore, mb.done, mb.streak, mb.rank], [10, false, 0, 2]);
  assert.equal(await G.me('zz', 'fortnite'), null, 'pas grinder : pas de fiche');

  // Semaine suivante sans compte lié : semaine enregistrée sans points, série qui continue
  t.clock.now = new Date('2026-12-20T21:00:00Z');
  store.addActivity('b', '2026-12-15', { messages: 35 });
  const v2 = await G.validateWeek('fortnite');
  assert.deepEqual(v2.validated.map(x => [x.id, x.streak, x.points, x.linked]), [['b', 1, 0, false]]);
  assert.equal((await G.me('a', 'fortnite')).streak, 4, 'a n\'a pas encore validé cette semaine : série gardée jusqu\'à la fin');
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
  assert.equal((await P.tick()).created, 0, 'pas de doublon');
  const p = store.pronoForEvent(7);
  const card = guild.sent.at(-1).embeds[0].toJSON();
  assert.equal(card.title, '🔮 Prono · Cash Cup Trio');
  assert.match(card.description, /meilleure place K13.*Début : .*à 19h00.*1.000 pts/s);
  const v = await P.vote(p.id, 'u1', 'top50');
  assert.equal(v.linked, true);
  await P.vote(p.id, 'u2', 'top50');
  await P.vote(p.id, 'u3', 'top10');
  await P.vote(p.id, 'u3', 'top100'); // change d'avis
  const last = await P.vote(p.id, 'u4', 'top10');
  assert.match(last.components[0].components[1].data.label, /Top 50 · 2/);
  assert.match(last.embeds[0].toJSON().description, /🗳️ 4 vote\(s\)/);
  await assert.rejects(() => P.vote(p.id, 'u1', 'nimporte'), /Choix inconnu/);
  await assert.rejects(() => P.vote(999, 'u1', 'top10'), /introuvable/);

  clock.now = new Date('2026-12-13T18:01:00Z');
  assert.equal((await P.tick()).closed, 1);
  await assert.rejects(() => P.vote(p.id, 'u5', 'top10'), /clôturés/);
  assert.match(flat(guild.edits.at(-1)), /Pronos clôturés/);
  assert.equal((await P.tick()).resolved, 0, 'pas de résultat tant que les tops ne sont pas saisis');
  results[7] = 37;
  assert.equal((await P.tick()).resolved, 1);
  const done = store.prono(p.id);
  assert.equal(done.answer, 'top50');
  assert.deepEqual(rewards, [{ id: 'u1', pts: 1000, label: 'Prono Cash Cup Trio' }], 'u2 a bon mais pas de compte lié');
  assert.match(flat(guild.sent.at(-1)), /meilleure place K13 \*\*37\*\*.*2 gagnant/);
  await assert.rejects(() => P.resolve(p.id, 3), /déjà résolu/);

  // Sans résultat 3 jours après : annulé ; annulation manuelle
  const q = await P.create({ cup: 'Manuel', startsAt: new Date('2026-12-13T19:00:00Z') });
  clock.now = new Date('2026-12-17T10:00:00Z');
  await P.tick();
  assert.equal(store.prono(q.id).status, 'cancelled');
  const q2 = await P.create({ cup: 'Annulé', startsAt: new Date('2026-12-18T19:00:00Z') });
  await P.cancel(q2.id);
  assert.equal(store.prono(q2.id).status, 'cancelled');
});

// ── Couche Discord (fausses interactions) ─────────────────────────────────────
function fakeInteraction(replies, { name, opts = {}, sub, roles = [], admin = false, customId, fields = {}, kind = 'command', userId = 'staff1', values, message } = {}) {
  const { PermissionFlagsBits } = require('discord.js');
  const i = {
    commandName: name, customId, values, message, user: { id: userId, username: 'blykko', tag: 'blykko' }, channelId: 'ch1', locale: 'fr',
    member: { displayName: 'Blykko', roles: { cache: new Set(roles) } },
    memberPermissions: { has: p => admin && p === PermissionFlagsBits.Administrator },
    options: { getUser: k => (opts[k] ? { id: opts[k], username: opts[k] } : null), getString: k => opts[k] ?? null, getInteger: k => opts[k] ?? null, getSubcommand: () => sub },
    channel: { send: async p => { replies.push(['channel', p]); } },
    fields: { getTextInputValue: k => fields[k] || '' },
    isButton: () => kind === 'button', isModalSubmit: () => kind === 'modal', isChatInputCommand: () => kind === 'command', isStringSelectMenu: () => kind === 'select',
    replied: false, deferred: false,
    async reply(p) { this.replied = true; replies.push(['reply', p]); }, async deferReply() { this.deferred = true; }, async editReply(p) { replies.push(['edit', p]); },
    async showModal(m) { replies.push(['modal', m]); }, async deferUpdate() { this.deferred = true; }, async update(p) { this.replied = true; replies.push(['update', p]); }, async followUp(p) { replies.push(['follow', p]); },
  };
  return i;
}
async function discordSetup(members) {
  const { createDiscordCommunity } = require('../backend/services/community/discord-community');
  const t = await setup(new Date(), members);
  const pr = createPronos({ store: t.store, config: t.config, guild: t.guild, loyalty: t.loyalty });
  t.guild.meta = () => ({ members: 4475 });
  const dc = createDiscordCommunity({ store: t.store, config: t.config, retention: t.retention, grinders: t.grinders, applications: t.applications, welcome: t.welcome, pronos: pr, guild: t.guild, guildId: '99', charts: require('../backend/services/charts'), parisDate: () => '2026-12-09' });
  const replies = [];
  return { ...t, dc, replies, ix: o => fakeInteraction(replies, o), manager: SETTINGS.roles.grindManager };
}

test('discord : droits, /grinder, /stats, /rapportvoc, panneau, MP relayés', async () => {
  const members = { m1: member('m1', 'Nouveau'), g1: member('g1', 'Pruzen', [FN]) };
  const { dc, replies, ix, manager, guild, config, retention, store } = await discordSetup(members);

  await dc.onCommand(ix({ name: 'grinder', opts: { user: 'm1', jeu: 'fortnite' } }));
  assert.match(replies.pop()[1].content, /Permission refusée/);
  await dc.onCommand(ix({ name: 'grinder', opts: { user: 'm1', jeu: 'fortnite' }, roles: [manager] }));
  assert.ok(members.m1.roles.has(FN));
  assert.ok(replies.some(([k, p]) => k === 'channel' && /grinders K13/.test(p.content)));

  config.saveSettings({ commands: { stats: { enabled: false } } });
  await dc.onCommand(ix({ name: 'stats', admin: true }));
  assert.match(replies.pop()[1].content, /désactivée/);
  config.saveSettings({ commands: { stats: { enabled: true, roles: ['123456789012345678'] } } });
  await dc.onCommand(ix({ name: 'stats', roles: [manager] }));
  assert.match(replies.pop()[1].content, /Permission refusée/, 'rôles choisis dans l\'admin : le manager n\'y a plus accès');
  await dc.onCommand(ix({ name: 'stats', roles: ['123456789012345678'] }));
  const st = replies.pop()[1];
  assert.equal(st.embeds[0].toJSON().color, 0x21D4C6);
  assert.match(st.embeds[0].toJSON().fields[0].value, /4475/);
  assert.equal(st.files.length, 1, 'graphique joint');
  void retention;

  store.addActivity('g1', require('../backend/services/time').parisDate(), { messages: 12, vocal: 7200 });
  await dc.onCommand(ix({ name: 'rapportvoc', opts: { jeu: 'fortnite' }, roles: [manager] }));
  const rep = replies.pop()[1].embeds[0].toJSON();
  assert.match(rep.description, /\*\*1\*\* actifs.*🔥 \*\*Actifs \(1\)\*\*\n> - \*\*1\.\*\* <@g1> · 2 h voc · 12 msg · score \*\*32\*\*/s);
  assert.match(rep.description, /💤 \*\*Sans activité \(1\)\*\*\n> - <@m1>/);

  await dc.onCommand(ix({ name: 'grind', sub: 'panneau', roles: [manager] }));
  const panel = replies.find(([k, p]) => k === 'channel' && p.embeds)[1];
  assert.equal(panel.embeds[0].toJSON().title, '🎯 Rejoins les grinders K13');
  assert.match(panel.embeds[0].toJSON().description, /❔ \*\*Ce que t'as en étant grinder\*\*\n> - Des salons/);

  // MP reçu → embed dans les logs, sans ping, avec bouton Répondre
  await dc.onDirectMessage({ author: { id: 'x1', tag: 'x1#0', username: 'x1', displayAvatarURL: () => null }, content: 'Salut\nje veux grind', attachments: new Map() });
  const dm = guild.sent.at(-1);
  assert.equal(dm.content, undefined);
  assert.match(dm.embeds[0].toJSON().description, /> Salut\n> je veux grind.*<@x1>/s);
  assert.equal(buttonsOf(dm)[0].custom_id, 'k13c:dm:reply:x1');
});

test('discord : bouton « J\'ai mis le tag » (candidat, autre membre, modo) et droits des modos', async () => {
  const members = { c: member('c', 'Candidat'), x: member('x', 'Autre') };
  const { dc, replies, ix, store, guild, config } = await discordSetup(members);
  const modo = config.settings().roles.moderators[1];
  // Un modo a accès aux commandes et aux boutons des candidatures
  await dc.onCommand(ix({ name: 'stats', roles: [modo] }));
  assert.doesNotMatch(JSON.stringify(replies.at(-1)), /Permission refusée/);
  await dc.onCommand(ix({ name: 'stats', roles: [] }));
  assert.match(replies.pop()[1].content, /Permission refusée/);

  guild.tag = false;
  await dc.onComponent(ix({ kind: 'modal', customId: 'k13c:applyform:fortnite:fr', userId: 'c', fields: FIELDS }));
  const id = store.applications()[0].id;
  assert.equal(store.application(id).tag_ok, 0);
  // Un autre membre ne peut pas cliquer
  await dc.onComponent(ix({ kind: 'button', customId: `k13c:app:tag:${id}`, userId: 'x' }));
  assert.match(replies.pop()[1].content, /pour le candidat/);
  // Le candidat clique sans avoir mis le tag : message privé, rien ne change
  await dc.onComponent(ix({ kind: 'button', customId: `k13c:app:tag:${id}`, userId: 'c' }));
  assert.match(replies.pop()[1].content, /ne vois pas encore le tag/);
  assert.equal(store.application(id).tag_ok, 0);
  // Il met le tag puis reclique : vérifié, le message passe en ✅ sans bouton, la fiche suit
  guild.tag = true;
  await dc.onComponent(ix({ kind: 'button', customId: `k13c:app:tag:${id}`, userId: 'c' }));
  const done = replies.pop()[1];
  assert.match(done.content, /✅ Ton tag K13 est bon/);
  assert.deepEqual(done.components, []);
  assert.equal(store.application(id).tag_ok, 1);
  assert.match(flat(guild.edits.filter(e => e.id === store.application(id).review_message_id).at(-1)), /Tag K13 : ✅ vérifié/);

  // Un modo peut valider à la main sur une autre candidature
  guild.tag = false;
  await dc.onComponent(ix({ kind: 'modal', customId: 'k13c:applyform:fortnite:fr', userId: 'x', fields: FIELDS }));
  const id2 = store.applications().find(a => a.discord_id === 'x').id;
  await dc.onComponent(ix({ kind: 'button', customId: `k13c:app:tag:${id2}`, userId: 'modo1', roles: [modo] }));
  assert.match(replies.pop()[1].content, /validé par Blykko/);
  assert.equal(store.application(id2).tag_ok, 1);
  // Code OK par un modo
  await dc.onComponent(ix({ kind: 'button', customId: `k13c:app:codeok:${id2}`, userId: 'modo1', roles: [modo], message: { edit: async () => {} } }));
  assert.equal(store.application(id2).code_ok, 1);
});

test('discord : refus puis levée du délai de bout en bout, fiches périmées sans erreur', async () => {
  const members = { c: member('c', 'Candidat') };
  const { dc, replies, ix, manager, store, applications: A, guild } = await discordSetup(members);
  const fiche = () => ({ edit: async () => {} });

  // Le candidat postule depuis le panneau
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:apply:fortnite', userId: 'c' }));
  assert.equal(replies.at(-1)[0], 'modal');
  await dc.onComponent(ix({ kind: 'modal', customId: 'k13c:applyform:fortnite:fr', userId: 'c', fields: FIELDS }));
  assert.match(replies.at(-1)[1], /C'est envoyé ✅/);
  const id = store.applications()[0].id;

  // Un manager refuse via le formulaire
  await dc.onComponent(ix({ kind: 'button', customId: `k13c:app:refuse:${id}`, roles: [manager], message: fiche() }));
  assert.equal(replies.at(-1)[0], 'modal');
  await dc.onComponent(ix({ kind: 'modal', customId: `k13c:refuseform:${id}`, roles: [manager], fields: { reason: 'Pas encore' }, message: fiche() }));
  assert.equal(replies.at(-1)[0], 'update');
  assert.equal(store.application(id).status, 'refused');

  // Le candidat retente : bloqué avec la date
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:apply:fortnite', userId: 'c' }));
  assert.match(replies.at(-1)[1].content, /retenter à partir du/);

  // Un 2e manager clique sur une fiche périmée (Accepter / Refuser) : fiche mise à jour + message clair, pas d'erreur
  await dc.onComponent(ix({ kind: 'button', customId: `k13c:app:accept:${id}`, roles: [manager], message: fiche() }));
  assert.equal(replies.at(-2)[0], 'update');
  assert.match(replies.at(-1)[1].content, /déjà été traitée \(refusée par Blykko\)/);
  await dc.onComponent(ix({ kind: 'modal', customId: `k13c:refuseform:${id}`, roles: [manager], fields: { reason: 'x' }, message: fiche() }));
  assert.match(replies.at(-1)[1].content, /déjà traitée/);

  // Levée du délai par bouton, deux managers en même temps : un seul MP
  const dmsBefore = guild.dms.length;
  await dc.onComponent(ix({ kind: 'button', customId: `k13c:app:waive:${id}`, roles: [manager], message: fiche() }));
  assert.match(replies.at(-1)[1].content, /Délai levé/);
  await dc.onComponent(ix({ kind: 'button', customId: `k13c:app:waive:${id}`, roles: [manager], message: fiche() }));
  assert.equal(guild.dms.length, dmsBefore + 1);

  // Le candidat peut repostuler tout de suite
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:apply:fortnite', userId: 'c' }));
  assert.equal(replies.at(-1)[0], 'modal', 'le formulaire s\'ouvre de nouveau');
  await dc.onComponent(ix({ kind: 'modal', customId: 'k13c:applyform:fortnite:fr', userId: 'c', fields: FIELDS }));
  assert.match(replies.at(-1)[1], /C'est envoyé ✅/);
  assert.equal(store.applications().filter(a => a.status === 'pending').length, 1);
  assert.equal((await A.state('c', 'fortnite')).state, 'pending');

  // Un non-manager ne peut rien faire sur les fiches
  await dc.onComponent(ix({ kind: 'button', customId: `k13c:app:waive:${id}`, userId: 'c', message: fiche() }));
  assert.match(replies.at(-1)[1].content, /Réservé aux managers/);
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:app:accept:999', roles: [manager], message: fiche() }));
  assert.match(replies.at(-1)[1].content, /introuvable/);
});

test('discord : carte de bienvenue (Plus tard, candidature depuis le fil), « Ma progression », relance auto', async () => {
  const m3 = member('m3', 'Arrivant'); m3.roleNames = new Set(['Fortnite']);
  const g1 = member('g1', 'Grinder', [FN]);
  const { dc, replies, ix, store, welcome, guild, config, clock } = await discordSetup({ m3, g1 });
  await welcome.onJoin('m3');
  await welcome.openThread('m3', m3, 'Arrivant');

  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:wl:later:m3', userId: 'other' }));
  assert.match(replies.pop()[1].content, /autre membre/);
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:wl:later:m3', userId: 'm3' }));
  assert.equal(replies.at(-1)[0], 'update', 'la carte change, pas de message éphémère');
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:wl:apply:fortnite:m3', userId: 'm3' }));
  const modal = replies.at(-1)[1].toJSON();
  assert.equal(modal.custom_id, 'k13c:applyform:fortnite:fr:card');
  await dc.onComponent(ix({ kind: 'modal', customId: 'k13c:applyform:fortnite:fr:card', userId: 'm3', fields: FIELDS, message: {} }));
  assert.equal(replies.at(-1)[0], 'channel', 'confirmation dans le fil, pas en éphémère');
  assert.match(replies.at(-1)[1].content, /C'est envoyé ✅/);
  assert.equal(store.quest('m3').applied, 1);
  await dc.onComponent(ix({ kind: 'modal', customId: 'k13c:applyform:fortnite:fr:card', userId: 'm3', fields: FIELDS, message: {} }));
  assert.match(replies.at(-1)[1].content, /candidature en cours/);
  assert.equal(store.applications().length, 1, 'double envoi refusé');

  // « Ma progression » (bouton du classement et /grind moi), ouvert aux grinders
  store.addActivity('g1', require('../backend/services/time').parisDate(), { messages: 12 });
  await dc.onComponent(ix({ kind: 'button', customId: 'k13c:me:fortnite', userId: 'g1' }));
  const me = replies.at(-1)[1];
  assert.equal(me.flags, 64, 'réponse privée : c\'est perso');
  assert.match(me.embeds[0].toJSON().description, /Cette semaine\*\* : 12 \/ 30 ▰▰▰▰▱▱▱▱▱▱ · encore \*\*18\*\*/);
  const cmd = ix({ name: 'grind', sub: 'moi', userId: 'm3' });
  await dc.onCommand(cmd);
  assert.match(replies.at(-1)[1].content, /pas grinder Fortnite/, 'ouvert à tous, sans permission spéciale');

  // Classement hebdo : bouton « Ma progression », MP « semaine validée »
  store.addActivity('g1', require('../backend/services/time').parisDate(), { messages: 30 });
  const before = guild.dms.length;
  await dc.weekly();
  const lb = guild.sent.find(m => m.channelId === config.settings().channels.grindLeaderboard && /Classement grind/.test(flat(m)));
  assert.ok(buttonsOf(lb).some(b => b.custom_id === 'k13c:me:fortnite'));
  assert.match(flat(lb), /1\*\* grinder\(s\) ont validé leur semaine/);
  assert.match(guild.dms.slice(before).map(d => d.content).join('\n'), /Semaine validée ✅.*Lie ton Discord/s);

  // Inactif depuis 7 jours : MP automatique avec le bouton « Ma progression », log sans bouton
  store.setKV('community_tracking_since', '2026-01-01');
  members_m3_as_grinder: {
    m3.roles.add(FN);
  }
  clock.now = new Date(Date.now() + 30 * 86400e3);
  const n = await dc.inactiveAlerts();
  assert.ok(n >= 1);
  const nudge = guild.dms.at(-1);
  assert.match(nudge.content, /pas vu depuis \d+ jours/);
  assert.equal(buttonsOf(nudge)[0].custom_id, 'k13c:me:fortnite');
  assert.match(flat(guild.sent.at(-1)), /Relancé automatiquement en MP/);
  config.saveSettings({ grind: { autoNudge: false } });
});
