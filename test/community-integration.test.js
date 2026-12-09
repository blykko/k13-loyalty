'use strict';
/**
 * Module Communauté de bout en bout, avec le vrai câblage (index.js, adaptateur Discord, base sql.js) et un faux
 * client discord.js : arrivée → fin d'onboarding → fil privé → mission → candidature depuis le fil → refus →
 * levée du délai → nouvelle candidature → acceptation ; départ ; invitations validées après 7 jours ; MP relayés.
 */
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const fs = require('fs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'k13-int-'));
process.env.K13_DB_PATH = path.join(tmp, 'k13.db');
process.env.DISCORD_GUILD_ID = '900000000000000099';
process.env.SITE_URL = 'https://loyalty.k13-esport.com';

const { GuildMemberFlags, ChannelType, MessageFlags } = require('discord.js');
const { SETTINGS } = require('../backend/services/community/defaults');
const GID = process.env.DISCORD_GUILD_ID;

// ── Faux client discord.js (juste ce que l'adaptateur utilise) ───────────────
function fakeDiscord() {
  let n = 1000;
  const id = () => String(++n).padStart(18, '1');
  const log = { sent: [], dms: [], deleted: [], threads: [], channelsCreated: [], edits: [] };
  const roles = new Map();
  const role = (rid, name) => roles.set(rid, { id: rid, name, position: roles.size, managed: false, get members() { return new Map([...members.values()].filter(m => m.roles.cache.has(rid)).map(m => [m.id, m])); } });
  for (const [k, v] of Object.entries(SETTINGS.roles)) if (typeof v === 'string' && v) role(v, k);
  role('r-english', 'English'); role('r-fortnite', 'Fortnite');
  const members = new Map();
  const messages = new Map();
  function makeChannel(cid, name, extra = {}) {
    const ch = {
      id: cid, name, type: ChannelType.GuildText, rawPosition: 0, parent: null, ...extra,
      async send(p) {
        const m = { id: id(), channelId: cid, ...p, async edit(q) { log.edits.push({ id: m.id, channelId: cid, ...q }); Object.assign(m, q); return m; }, async delete() { log.deleted.push(m.id); } };
        messages.set(m.id, m); log.sent.push(m); return m;
      },
      messages: { fetch: async mid => { if (typeof mid === 'object') return new Map(); const m = messages.get(mid); if (!m) throw new Error('Unknown Message'); return m; } },
      threads: { async create(o) { const th = makeChannel(id(), o.name, { type: o.type, invitable: o.invitable, parentId: cid, members: { add: async uid => { th.added = uid; } } }); channels.set(th.id, th); log.threads.push(th); return th; } },
      async delete() { log.deleted.push(cid); channels.delete(cid); },
      permissionsFor: () => ({ has: () => true }),
    };
    return ch;
  }
  const channels = new Map();
  for (const [k, v] of Object.entries(SETTINGS.channels)) if (v && !channels.has(v)) channels.set(v, makeChannel(v, k));
  const guild = {
    id: GID, name: 'K13 Esport', get memberCount() { return members.size; },
    roles: { cache: roles, everyone: { id: GID }, fetch: async rid => roles.get(rid) || null },
    members: { cache: members, fetch: async mid => { if (!mid) return members; const m = members.get(mid); if (!m) throw new Error('Unknown Member'); return m; } },
    channels: { cache: channels, async create(o) { const c = makeChannel(id(), o.name, { parentId: o.parent || null, overwrites: o.permissionOverwrites }); channels.set(c.id, c); log.channelsCreated.push(c); return c; } },
  };
  const users = new Map();
  function addMember(uid, name, roleIds = [], { tag = true } = {}) {
    const rc = new Map(roleIds.map(r => [r, roles.get(r)]));
    const user = { id: uid, username: name.toLowerCase(), tag: `${name}#0`, globalName: name, bot: false, createdAt: new Date('2024-01-01'), displayAvatarURL: () => `https://cdn/${uid}.png`,
      primaryGuild: tag ? { identityGuildId: GID, identityEnabled: true } : null, async send(p) { log.dms.push({ id: uid, ...p }); } };
    users.set(uid, user);
    const m = {
      id: uid, user, displayName: name, joinedAt: new Date(), guild, flags: { bits: 0, has(f) { return (this.bits & f) === f; } },
      displayAvatarURL: () => `https://cdn/${uid}.png`,
      roles: { cache: rc, add: async r => rc.set(r, roles.get(r)), remove: async r => rc.delete(r) },
    };
    members.set(uid, m);
    return m;
  }
  const client = {
    user: { id: 'bot', tag: 'K13 Loyalty#1510' }, ws: { ping: 42 }, isReady: () => true,
    guilds: { cache: new Map([[GID, guild]]), fetch: async () => guild },
    channels: { fetch: async cid => { const c = channels.get(cid); if (!c) throw new Error('Unknown Channel'); return c; } },
    users: { fetch: async uid => users.get(uid) },
  };
  return { client, guild, log, addMember, channels, members, messages };
}

const fake = fakeDiscord();
require.cache[require.resolve('../backend/services/discord-bot')] = { exports: { getClient: () => fake.client, startBot() {}, stopBot() {} } };

let db, community, store;
test.before(async () => {
  db = require('../backend/models/db');
  await db.initDb();
  community = require('../backend/services/community');
  store = community.get().store;
});
test.after(() => { db.dbFlush(); fs.rmSync(tmp, { recursive: true, force: true }); });

// Fausse interaction minimale
function interaction(kind, customId, userId, extra = {}) {
  const replies = [];
  const i = {
    customId, user: { id: userId, username: userId, globalName: userId }, locale: 'fr', channelId: extra.channelId || 'x', replies,
    member: { displayName: extra.name || userId, roles: { cache: new Set(extra.roles || []) } }, memberPermissions: { has: () => !!extra.admin },
    isChatInputCommand: () => kind === 'command', isButton: () => kind === 'button', isModalSubmit: () => kind === 'modal', isStringSelectMenu: () => kind === 'select',
    values: extra.values, message: extra.message, fields: { getTextInputValue: k => (extra.fields || {})[k] || '' },
    channel: { send: async p => { replies.push(['channel', p]); } },
    replied: false, deferred: false,
    async reply(p) { this.replied = true; replies.push(['reply', p]); }, async update(p) { this.replied = true; replies.push(['update', p]); },
    async deferUpdate() { this.deferred = true; }, async deferReply() { this.deferred = true; }, async editReply(p) { replies.push(['edit', p]); },
    async followUp(p) { replies.push(['follow', p]); }, async showModal(m) { replies.push(['modal', m]); },
  };
  return i;
}
const text = m => JSON.stringify({ c: m.content, e: (m.embeds || []).map(e => (e.toJSON ? e.toJSON() : e)), k: (m.components || []).map(c => (c.toJSON ? c.toJSON() : c)) });

test('parcours complet d\'un nouveau membre jusqu\'à grinder, avec refus et levée du délai', async () => {
  const s = community.get().config.settings();
  const koya = fake.addMember('300000000000000001', 'Koya', ['r-fortnite']);

  // Arrivée : log dans le salon des logs, pas encore de fil (onboarding en cours)
  await community.onMemberAdd(koya, null, 'zeU6huc779');
  const joinLog = fake.log.sent.find(m => m.channelId === s.channels.logs);
  assert.match(text(joinLog), /Nouveau membre.*Koya#0.*discord.gg\/zeU6huc779/s);
  assert.equal(joinLog.content, undefined, 'pas de ping');
  assert.equal(fake.log.threads.length, 0);

  // Fin de l'onboarding → fil privé dans le salon d'accueil, invité seul, carte K13
  const before = { flags: { has: () => false } };
  koya.flags.bits = GuildMemberFlags.CompletedOnboarding;
  await community.onMemberUpdate(before, koya);
  assert.equal(fake.log.threads.length, 1);
  const th = fake.log.threads[0];
  assert.equal(th.parentId, s.channels.welcome);
  assert.equal(th.type, ChannelType.PrivateThread);
  assert.equal(th.invitable, false);
  assert.equal(th.added, koya.id);
  const card = fake.log.sent.find(m => m.channelId === th.id);
  assert.match(text(card), /Bienvenue chez K13, Koya.*Ici on grind ensemble.*Devenir grinder Fortnite.*Plus tard/s);
  await community.onMemberUpdate(koya, koya);
  assert.equal(fake.log.threads.length, 1, 'pas de second fil');

  // « Plus tard » : la carte se réduit, le bouton reste
  let i = interaction('button', `k13c:wl:later:${koya.id}`, koya.id);
  assert.equal(await community.handle(i), true);
  assert.match(text(i.replies[0][1]), /Ça marche.*Devenir grinder Fortnite/s);

  // Candidature depuis le fil → salon privé + fiche staff
  i = interaction('button', `k13c:wl:apply:fortnite:${koya.id}`, koya.id);
  await community.handle(i);
  assert.equal(i.replies[0][0], 'modal');
  i = interaction('modal', 'k13c:applyform:fortnite:fr:card', koya.id, { message: card, fields: { epic: 'K13 Koya', tracker: 'https://fortnitetracker.com/x', level: 'PR 900', dispo: 'soirs' } });
  await community.handle(i);
  assert.equal(i.replies.at(-1)[0], 'channel');
  const app1 = store.applications()[0];
  assert.equal(app1.status, 'pending');
  const ticket = fake.log.channelsCreated.at(-1);
  assert.equal(ticket.parentId, s.categories.grindFortnite);
  const ow = ticket.overwrites.map(o => o.id);
  for (const id of [GID, koya.id, 'bot', s.roles.grindManager]) assert.ok(ow.includes(id), 'salon privé : candidat + bot + managers');
  assert.ok(ow.every(id => [GID, koya.id, 'bot'].includes(id) || fake.guild.roles.cache.has(id)), 'rôles inexistants ignorés (sinon Discord refuse le salon)');
  assert.match(text(fake.messages.get(app1.review_message_id)), /Candidature grinder Fortnite · n°1/);

  // Refus par un manager
  const mgr = { roles: [s.roles.grindManager], name: 'Mynox' };
  i = interaction('modal', `k13c:refuseform:${app1.id}`, 'mgr', { ...mgr, fields: { reason: 'flop' }, message: fake.messages.get(app1.review_message_id) });
  await community.handle(i);
  assert.equal(store.application(app1.id).status, 'refused');
  assert.match(text(fake.log.dms.at(-1)), /on ne prend pas ta candidature.*flop.*7 jours/s);
  assert.match(text(fake.messages.get(card.id)), /Fortnite : \d\d\/\d\d/, 'la carte du fil affiche la date de la prochaine candidature');

  // Le candidat retente : bloqué
  i = interaction('button', `k13c:wl:apply:fortnite:${koya.id}`, koya.id);
  await community.handle(i);
  assert.match(i.replies[0][1].content, /retenter à partir du/);

  // Levée du délai : DM, fiche à jour, carte du fil réactivée
  i = interaction('button', `k13c:app:waive:${app1.id}`, 'mgr', { ...mgr, message: fake.messages.get(app1.review_message_id) });
  await community.handle(i);
  assert.match(i.replies.at(-1)[1].content, /Délai levé/);
  assert.match(text(fake.log.dms.at(-1)), /repostuler grinder Fortnite dès maintenant/);
  assert.match(text(fake.messages.get(app1.review_message_id)), /Délai levé : peut repostuler/);
  assert.match(text(fake.messages.get(card.id)), /"label":"Devenir grinder Fortnite","style":3,"disabled":false/);

  // Nouvelle candidature → acceptée → rôle grinder + message d'accueil + carte « Grinder Fortnite ✅ »
  i = interaction('button', `k13c:wl:apply:fortnite:${koya.id}`, koya.id);
  await community.handle(i);
  assert.equal(i.replies[0][0], 'modal', 'le formulaire s\'ouvre de nouveau');
  i = interaction('modal', 'k13c:applyform:fortnite:fr:card', koya.id, { message: card, fields: { epic: 'K13 Koya' } });
  await community.handle(i);
  const app2 = store.applications()[0];
  assert.equal(app2.status, 'pending');
  // Code créateur pas encore validé : Accepter refusé avec un message clair
  i = interaction('button', `k13c:app:accept:${app2.id}`, 'mgr', { ...mgr, message: fake.messages.get(app2.review_message_id) });
  await community.handle(i);
  assert.equal(store.application(app2.id).status, 'pending');
  assert.match(JSON.stringify(i.replies), /pas encore validé/);
  // Le manager a vu la capture : « Code OK », puis Accepter
  i = interaction('button', `k13c:app:codeok:${app2.id}`, 'mgr', { ...mgr, message: fake.messages.get(app2.review_message_id) });
  await community.handle(i);
  assert.equal(store.application(app2.id).code_ok, 1);
  assert.match(text(fake.messages.get(app2.review_message_id)), /Code créateur K13E : ✅ validé par/);
  i = interaction('button', `k13c:app:accept:${app2.id}`, 'mgr', { ...mgr, message: fake.messages.get(app2.review_message_id) });
  await community.handle(i);
  assert.equal(store.application(app2.id).status, 'accepted');
  assert.ok(koya.roles.cache.has(s.roles.grinderFortnite));
  assert.match(text(fake.messages.get(card.id)), /Grinder Fortnite ✅/);
  // Grinder : « Ma progression » depuis le bouton du classement, semaine validée le dimanche
  db.dbRun("INSERT INTO users (username, discord_id) VALUES ('koya', ?)", [koya.id]);
  community.get().store.addActivity(koya.id, require('../backend/services/time').parisDate(), { messages: 40 });
  i = interaction('button', 'k13c:me:fortnite', koya.id);
  await community.handle(i);
  assert.match(text(i.replies[0][1]), /Ta progression · Fortnite.*40 \/ 30.*validée/s);
  const v = await community.get().grinders.validateWeek('fortnite');
  assert.deepEqual(v.validated.map(x => [x.id, x.points]), [[koya.id, 500]], 'points versés (compte K13 Loyalty lié)');
  assert.equal(db.dbGet('SELECT points FROM users WHERE discord_id=?', [koya.id]).points, 500);
  // Fiche périmée de la 1re candidature : pas d'erreur
  i = interaction('button', `k13c:app:accept:${app1.id}`, 'mgr', { ...mgr, message: fake.messages.get(app1.review_message_id) });
  await community.handle(i);
  assert.match(i.replies.at(-1)[1].content, /déjà été traitée/);
});

test('départ, rétention et invitations comptées après 7 jours', async () => {
  const s = community.get().config.settings();
  const inviter = fake.addMember('300000000000000010', 'Parrain');
  db.dbRun("INSERT INTO users (username, discord_id) VALUES ('parrain', ?)", [inviter.id]);
  const uid = db.dbGet('SELECT id FROM users WHERE discord_id=?', [inviter.id]).id;
  const stay = fake.addMember('300000000000000011', 'Reste');
  const leave = fake.addMember('300000000000000012', 'Part');
  require('../backend/services/discord').recordInvite(inviter.id, stay.id);
  require('../backend/services/discord').recordInvite(inviter.id, leave.id);
  await community.onMemberAdd(stay, inviter.id);
  await community.onMemberAdd(leave, inviter.id);
  assert.equal(require('../backend/services/discord').getInviteCount(uid), 0, 'pas comptées tout de suite');
  assert.equal(require('../backend/services/discord').getPendingInviteCount(uid), 2);

  // Départ : log, invitation annulée, rétention
  fake.members.delete(leave.id);
  await community.onMemberRemove(leave);
  assert.match(text(fake.log.sent.filter(m => m.channelId === s.channels.logs).at(-1)), /Départ.*Part#0.*Resté/s);
  assert.equal(db.dbGet('SELECT status FROM discord_invites WHERE invited_discord_id=?', [leave.id]).status, 'left');

  // 8 jours plus tard : l'invitation de celui qui est resté est validée
  db.dbRun("UPDATE discord_invites SET invited_at=datetime('now','-8 days') WHERE invited_discord_id=?", [stay.id]);
  assert.equal(await community.validateInvites(), 1);
  assert.equal(require('../backend/services/discord').getInviteCount(uid), 1);
  const st = community.get().retention.stats({ days: 30 });
  assert.ok(st.joins >= 3 && st.leaves >= 1 && st.leftWithin24h >= 1);
});

test('MP relayés, commandes routées, tâches planifiées sans erreur', async () => {
  const s = community.get().config.settings();
  await community.onAnyMessage({ author: { id: '300000000000000020', bot: false, tag: 'Fan#0', username: 'fan', displayAvatarURL: () => null }, guild: null, content: 'Bonjour le staff', attachments: new Map() });
  await new Promise(r => setTimeout(r, 20));
  const dm = fake.log.sent.filter(m => m.channelId === s.channels.logs).at(-1);
  assert.match(text(dm), /MP reçu par le bot.*> Bonjour le staff/s);

  // /grind panneau par un admin
  const i = interaction('command', null, 'admin', { admin: true });
  i.commandName = 'grind';
  i.options = { getSubcommand: () => 'panneau', getString: () => null, getInteger: () => null, getUser: () => null };
  assert.equal(await community.handle(i), true);
  assert.match(text(i.replies.find(r => r[0] === 'channel')[1]), /Rejoins les grinders K13/);
  // Commande d'un autre module : non gérée ici
  const other = interaction('command', null, 'x');
  other.commandName = 'daily';
  assert.equal(await community.handle(other), false);

  // Tâches planifiées : passage complet sans exception
  await community.tick();
  assert.ok(true);
});
