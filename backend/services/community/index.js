'use strict';
/**
 * Module « Communauté » : reprend tout l'ancien accueil_bot (/grinder, /rapportvoc, /stats, /reply, relais des
 * MP, suivi des tickets, arrivées) et ajoute l'arrivée guidée, les candidatures grinder, la progression des
 * grinders, les pronos, la relance des inactifs et les statistiques de rétention.
 * Tout se règle dans l'admin (onglet Communauté) : salons, rôles, textes, commandes. Aucune variable .env
 * obligatoire (COMMUNITY_ENABLED=0 pour couper le module).
 */
const { dbGet, dbAll, dbRun } = require('../../models/db');
const T = require('../time');
const { createCommunityStore } = require('./store');
const { createConfig } = require('./config');
const { createRetention } = require('./retention');
const { createGrinders } = require('./grinders');
const { createJersey } = require('./jersey');
const { createWelcome } = require('./welcome');
const { createApplications } = require('./applications');
const { createPronos } = require('./pronos');
const { createDiscordAdapter } = require('./discord-adapter');
const { createDiscordCommunity } = require('./discord-community');

const D = 86400e3;
const isEnabled = () => process.env.COMMUNITY_ENABLED !== '0' && !!process.env.DISCORD_GUILD_ID;
const getClient = () => require('../discord-bot').getClient();

// Pont vers K13 Loyalty : points pour un membre Discord (s'il a un compte lié)
const loyalty = {
  isLinked: discordId => !!dbGet('SELECT 1 AS x FROM users WHERE discord_id=?', [discordId]),
  reward(discordId, pts, label) {
    const u = dbGet('SELECT id FROM users WHERE discord_id=?', [discordId]);
    if (!u) return false;
    require('../challenges').addPoints(u.id, pts, 'community', label);
    return true;
  },
};

// Compétitions du planning qui commencent dans les 24 h (pronos)
function upcomingCups(now = new Date()) {
  const p = require('../planning').get?.();
  if (!p) return [];
  const { startOf } = require('../studio/autopilot');
  const today = T.parisDate(now), tomorrow = T.parisDate(new Date(+now + D));
  return p.service.eventsBetween(today, tomorrow).filter(e => e.start).map(e => ({ eventId: e.id, name: e.name, startsAt: startOf(e) }));
}
// Meilleure place K13 saisie dans le Studio pour une compétition
function resultFor(eventId) {
  for (const r of dbAll("SELECT data FROM studio_posts WHERE kind='result' ORDER BY id DESC LIMIT 200")) {
    try { const d = JSON.parse(r.data); if (Number(d.eventId) === Number(eventId) && Number.isFinite(d.top)) return d.top; } catch {}
  }
  return null;
}

function build() {
  const guildId = process.env.DISCORD_GUILD_ID;
  const store = createCommunityStore({ dbGet, dbAll, dbRun });
  if (!store.getKV('community_tracking_since')) store.setKV('community_tracking_since', T.parisDate());
  const config = createConfig(store);
  const guild = createDiscordAdapter({ getClient, guildId });
  const retention = createRetention({ store });
  // Maillot : ventes (commandes Stripe payées) et acheteurs, lus dans la table des commandes si elle existe
  const jerseyRows = (sql, args) => { try { return dbGet(sql, args); } catch { return null; } };
  const jersey = createJersey({
    config, guild, siteUrl: () => require('../notify').siteUrl(),
    soldSince: from => jerseyRows("SELECT COALESCE(SUM(MAX(jersey_count,1)),0) AS n FROM jersey_orders WHERE status='paid' AND date(created_at) >= date(?)", [from])?.n || 0,
    ownsOrder: id => !!jerseyRows("SELECT 1 AS x FROM jersey_orders WHERE discord_id=? AND status='paid'", [id]),
  });
  const grinders = createGrinders({ store, config, guild, loyalty, jersey });
  // Carte de bienvenue ↔ candidatures : la carte affiche l'état réel de la candidature et se met à jour avec elle
  let welcome = null;
  const applications = createApplications({ store, config, guild, grinders, onChange: id => welcome?.refresh(id), readCode: (url, code) => require('./creator-code').detectUrl(url, code) });
  welcome = createWelcome({ store, config, guild, loyalty, applyState: (id, g) => applications.state(id, g), siteUrl: () => require('../notify').siteUrl() });
  const pronos = createPronos({ store, config, guild, loyalty, upcomingCups, resultFor });
  const discord = createDiscordCommunity({ store, config, retention, grinders, applications, welcome, pronos, guild, guildId, charts: require('../charts'), parisDate: () => T.parisDate(), jersey });
  return { store, config, guild, retention, grinders, welcome, applications, pronos, discord, guildId, jersey };
}

let instance = null;
const get = () => {
  if (!isEnabled()) return null;
  instance ||= build();
  return instance;
};
const safe = (label, fn) => Promise.resolve().then(fn).catch(e => console.warn(`[Communauté] ${label} :`, e.message));

// ── Invitations : comptées seulement après X jours de présence, compte Discord assez ancien ─────────────
const accountAgeDays = id => { try { return (Date.now() - Number((BigInt(id) >> 22n) + 1420070400000n)) / D; } catch { return 0; } };
async function validateInvites() {
  const m = get();
  if (!m) return 0;
  const { minStayDays, minAccountDays } = m.config.settings().invites;
  const due = dbAll("SELECT * FROM discord_invites WHERE status='pending' AND invited_at<=datetime('now', ?)", [`-${minStayDays} days`]);
  let ok = 0;
  for (const inv of due) {
    const member = await m.guild.member(inv.invited_discord_id).catch(() => null);
    const status = !member ? 'left' : accountAgeDays(inv.invited_discord_id) < minAccountDays ? 'rejected' : 'valid';
    dbRun("UPDATE discord_invites SET status=?, validated_at=datetime('now') WHERE id=?", [status, inv.id]);
    if (status === 'valid') { ok++; require('../challenges').autoCheck(inv.inviter_id, { types: ['invite'] }); }
  }
  if (due.length) console.log(`[Communauté] Invitations vérifiées : ${ok} validée(s) sur ${due.length}`);
  return ok;
}

// ── Relance des membres inactifs (option, désactivée par défaut) ─────────────────────────────────────────
async function reengage() {
  const m = get();
  const r = m?.config.settings().reengage;
  if (!m || !r.enabled) return 0;
  const today = T.parisDate(), sent0 = m.store.nudgesSince('reengage', new Date(Date.now() - D).toISOString());
  const limit = T.parisDate(new Date(Date.now() - r.inactiveDays * D)), floor = T.parisDate(new Date(Date.now() - (r.inactiveDays + 60) * D));
  const cups = upcomingCups().map(c => c.name).slice(0, 3);
  const p = require('../planning').get?.();
  const week = p ? p.service.eventsBetween(today, T.parisDate(new Date(Date.now() + 7 * D))).map(e => e.name).slice(0, 4) : cups;
  let sent = 0;
  for (const mem of await m.guild.allMembers()) {
    if (sent0 + sent >= r.maxPerDay) break;
    const last = m.store.lastActive(mem.id);
    if (!last || last > limit || last < floor) continue;
    const prev = m.store.lastNudge(mem.id, 'reengage');
    if (prev && Date.now() - new Date(prev) < r.cooldownDays * D) continue;
    const days = Math.round((Date.now() - new Date(`${last}T12:00:00Z`)) / D);
    const text = m.config.render('reengage.dm', { membre: mem.name, jours: days, cups: week.length ? week.join(', ') : 'des lives et des cups tous les jours' });
    m.store.addNudge(mem.id, 'reengage', new Date().toISOString());
    if (await m.guild.dm(mem.id, { content: text }).then(() => true).catch(() => false)) sent++;
  }
  if (sent) console.log(`[Communauté] ${sent} membre(s) inactif(s) relancé(s)`);
  return sent;
}

// ── Tâches planifiées ────────────────────────────────────────────────────────────────────────────────────
function once(key, value) {
  const m = get();
  if (m.store.getKV(key) === value) return false;
  m.store.setKV(key, value);
  return true;
}
async function tick() {
  const m = get();
  if (!m || !getClient()?.isReady()) return;
  const now = new Date(), today = T.parisDate(now), hour = T.parisHour(now);
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  await safe('pronos', () => m.pronos.tick());
  await safe('bienvenue', () => m.welcome.cleanup());
  await safe('bienvenue', () => m.welcome.openPending(10));
  if (once('community_hourly', `${today} ${hour}`)) {
    await safe('tickets', () => m.applications.remind());
    await safe('invitations', () => validateInvites());
  }
  if (hour >= 18 && once('community_daily', today)) {
    await safe('grinders inactifs', () => m.discord.inactiveAlerts());
    await safe('relances', () => reengage());
  }
  if (dow === 0 && hour >= 22 && m.config.settings().grind.weekly && once('community_weekly', today)) await safe('rapport hebdo', () => m.discord.weekly());
}
let timer = null;
function startScheduler() {
  if (!get() || timer) return;
  setTimeout(() => tick(), 60_000);
  timer = setInterval(() => tick(), 10 * 60_000);
}

// ── Événements Discord (appelés par discord-bot.js) ─────────────────────────────────────────────────────
async function onReady(client) {
  const m = get();
  if (!m) return console.log('[Communauté] Module désactivé');
  try {
    const g = await client.guilds.fetch(m.guildId);
    await g.members.fetch(); // rôles à jour pour les grinders et les départs
    console.log(`[Communauté] Actif : ${g.memberCount} membres, accueil ${m.config.settings().welcome.enabled ? 'activé' : 'désactivé'}`);
  } catch (e) { console.warn('[Communauté] chargement des membres :', e.message); }
  startScheduler();
}
const isStaffMember = (member, s) => !!member && (member.permissions?.has?.('Administrator') || [s.roles.staff, s.roles.grindManager, ...(s.roles.moderators || [])].some(r => r && member.roles?.cache?.has(r)));

// Tout message du serveur (avant l'anti-spam) : tickets et quête d'arrivée
function onAnyMessage(message) {
  const m = get();
  if (!m || message.author?.bot) return;
  if (!message.guild) return safe('MP', () => m.discord.onDirectMessage(message));
  if (message.guild.id !== m.guildId) return;
  const s = m.config.settings();
  m.applications.onTicketMessage(message.channelId, message.author.id, isStaffMember(message.member, s));
  // Capture envoyée dans un salon de candidature : lecture du code créateur
  const images = [...(message.attachments?.values?.() || [])].filter(a => /^image\//.test(a.contentType || '') || /\.(png|jpe?g|webp)$/i.test(a.name || '')).map(a => a.url);
  if (images.length) safe('capture', () => m.applications.onCandidateImage(message.channelId, message.author.id, images));
  return safe('quête', () => m.welcome.onMessage(message.author.id, message.channelId));
}
// Message compté (après l'anti-spam)
function recordMessage(discordId) { get()?.retention.recordMessage(discordId); }
function recordVocal(discordId, seconds) {
  const m = get();
  if (!m) return;
  m.retention.recordVocal(discordId, seconds);
  const today = T.parisDate();
  const total = m.store.activityBetween(today, today, [discordId]).get(discordId).vocal;
  safe('quête', () => m.welcome.onVocal(discordId, total));
}
async function onMemberAdd(member, inviterId = null, inviteCode = null) {
  const m = get();
  if (!m || member.user?.bot) return;
  m.retention.onJoin({ discordId: member.id, joinedAt: member.joinedAt || new Date(), accountCreated: member.user?.createdAt, inviterId, inviteCode });
  const age = Math.floor(accountAgeDays(member.id));
  await m.discord.logJoinLeave('join', { id: member.id, tag: member.user?.tag || member.user?.username || member.id, avatar: member.user?.displayAvatarURL?.() },
    [`Compte Discord créé il y a **${age} j**${age < 14 ? ' ⚠️' : ''}`, inviterId ? `Invité par <@${inviterId}>` : inviteCode ? `Lien : discord.gg/${inviteCode}` : 'Venu par l\'URL du serveur ou la découverte', `Membres : **${member.guild?.memberCount ?? '?'}**`]);
  await safe('accueil', () => m.welcome.onJoin(member.id));
  // Onboarding déjà terminé (ou absent) : fil tout de suite
  const { GuildMemberFlags } = require('discord.js');
  if (member.flags?.has?.(GuildMemberFlags.CompletedOnboarding)) await safe('accueil', () => openThreadFor(member));
}
const openThreadFor = member => get()?.welcome.openThread(member.id, require('./discord-adapter').toMember(member), member.displayName || member.user?.globalName || member.user?.username || '');
// Fin de l'onboarding Discord (langue + jeux choisis) : ouverture du fil de bienvenue
async function onMemberUpdate(oldMember, newMember) {
  const m = get();
  if (!m || newMember.user?.bot || newMember.guild?.id !== m.guildId) return;
  const { GuildMemberFlags } = require('discord.js');
  const done = f => !!f?.has?.(GuildMemberFlags.CompletedOnboarding);
  if (done(newMember.flags) && !done(oldMember?.flags)) await safe('accueil', () => openThreadFor(newMember));
}
async function onMemberRemove(member) {
  const m = get();
  if (!m || member.user?.bot) return;
  const s = m.config.settings();
  const roles = member.roles?.cache;
  const wasGrinder = !!roles && [s.roles.grinderFortnite, s.roles.grinderBrawl].some(r => r && roles.has(r));
  const tenure = m.retention.onLeave({ discordId: member.id, joinedAt: member.joinedAt, wasGrinder });
  dbRun("UPDATE discord_invites SET status='left', validated_at=datetime('now') WHERE invited_discord_id=? AND status='pending'", [member.id]);
  const t = tenure == null ? 'ancienneté inconnue' : tenure < 3600 ? `${Math.round(tenure / 60)} min` : tenure < 86400 ? `${Math.round(tenure / 3600)} h` : `${Math.round(tenure / 86400)} j`;
  await m.discord.logJoinLeave('leave', { id: member.id, tag: member.user?.tag || member.user?.username || member.id, avatar: member.user?.displayAvatarURL?.() },
    [`Resté **${t}** sur le serveur`, wasGrinder ? '🎯 Était grinder' : null, `Membres : **${member.guild?.memberCount ?? '?'}**`].filter(Boolean));
}
function onChannelCreate(channel) { get()?.applications.onChannelCreate({ id: channel.id, parentId: channel.parentId }); }
function onChannelDelete(channel) { get()?.applications.onChannelDelete(channel.id); }
async function handle(i) {
  const m = get();
  if (!m) return false;
  if (i.isChatInputCommand?.()) return m.discord.onCommand(i);
  if ((i.isButton?.() || i.isModalSubmit?.() || i.isStringSelectMenu?.()) && (i.customId || '').startsWith('k13c:')) return m.discord.onComponent(i);
  return false;
}
const commands = () => (get() ? get().discord.COMMANDS : []);
// Compte K13 Loyalty lié à un Discord : récompense de quête mise de côté
function onLoyaltyLinked(discordId) { try { return get()?.welcome.onLoyaltyLinked(discordId) || false; } catch { return false; } }

module.exports = { get, isEnabled, onReady, onAnyMessage, recordMessage, recordVocal, onMemberAdd, onMemberUpdate, onMemberRemove, onChannelCreate, onChannelDelete, handle, commands, onLoyaltyLinked, validateInvites, reengage, tick };
