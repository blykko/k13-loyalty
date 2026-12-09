'use strict';
/**
 * Adaptateur entre le module Communauté et discord.js : le reste du module ne manipule que ces fonctions,
 * ce qui permet de le tester avec un faux serveur.
 */
const { ChannelType, PermissionFlagsBits } = require('discord.js');

const toMember = m => m && ({
  id: m.id, name: m.displayName || m.user?.globalName || m.user?.username || m.id, username: m.user?.username || '',
  avatar: m.displayAvatarURL?.({ size: 256 }) || null,
  roles: new Set(m.roles?.cache?.keys?.() || []), roleNames: new Set([...(m.roles?.cache?.values?.() || [])].map(r => r.name)), joinedAt: m.joinedAt || null, bot: !!m.user?.bot,
});

function createDiscordAdapter({ getClient, guildId }) {
  const client = () => {
    const c = getClient();
    if (!c?.isReady()) throw new Error('Bot Discord non connecté.');
    return c;
  };
  const guild = () => client().guilds.cache.get(guildId) || client().guilds.fetch(guildId);
  const channel = async id => client().channels.fetch(id);

  return {
    name: () => getClient()?.guilds.cache.get(guildId)?.name || 'K13 Esport',
    async member(id) { return toMember(await (await guild()).members.fetch(id).catch(() => null)); },
    async membersWithRole(roleId) {
      if (!roleId) return [];
      const g = await guild();
      const role = g.roles.cache.get(roleId) || await g.roles.fetch(roleId).catch(() => null);
      return role ? [...role.members.values()].map(toMember).filter(m => !m.bot) : [];
    },
    async allMembers() { return [...(await guild()).members.cache.values()].map(toMember).filter(m => !m.bot); },
    async addRole(id, roleId) { await (await (await guild()).members.fetch(id)).roles.add(roleId); },
    async removeRole(id, roleId) {
      const m = await (await guild()).members.fetch(id);
      if (m.roles.cache.has(roleId)) await m.roles.remove(roleId);
    },
    async send(channelId, payload) { return (await channel(channelId)).send(payload); },
    async dm(userId, payload) { return (await client().users.fetch(userId)).send(payload); },
    async editMessage(channelId, messageId, payload) { return (await (await channel(channelId)).messages.fetch(messageId)).edit(payload); },
    async deleteMessage(channelId, messageId) { return (await (await channel(channelId)).messages.fetch(messageId)).delete(); },
    async deleteChannel(channelId) { return (await channel(channelId)).delete('Candidature grinder fermée'); },
    async createPrivateChannel({ name, parentId, memberId, roleIds = [] }) {
      const g = await guild();
      const view = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks];
      return g.channels.create({
        name, type: ChannelType.GuildText, parent: parentId || undefined,
        permissionOverwrites: [
          { id: g.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: memberId, allow: view },
          { id: client().user.id, allow: [...view, PermissionFlagsBits.ManageChannels] },
          ...[...new Set(roleIds)].filter(id => !g.roles.cache.size || g.roles.cache.has(id)).map(id => ({ id, allow: view })), // rôles supprimés ignorés
        ],
      });
    },
    // Fil privé dans un salon, avec un seul membre ajouté (non invitable par les autres)
    async createPrivateThread(channelId, { name, memberId }) {
      const ch = await channel(channelId);
      const thread = await ch.threads.create({ name, type: ChannelType.PrivateThread, invitable: false, autoArchiveDuration: 1440, reason: 'Bienvenue d\'un nouveau membre' });
      await thread.members.add(memberId);
      return thread;
    },
    // Auteurs des messages d'un salon depuis une date (absences déclarées)
    async recentAuthors(channelId, since) {
      const out = new Set();
      try {
        const ch = await channel(channelId);
        let before;
        for (let page = 0; page < 3; page++) {
          const batch = await ch.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
          if (!batch.size) break;
          let old = false;
          for (const m of batch.values()) { if (m.createdAt < since) { old = true; continue; } out.add(m.author.id); }
          if (old || batch.size < 100) break;
          before = batch.last().id;
        }
      } catch (e) { console.warn('[Communauté] absences illisibles :', e.message); }
      return out;
    },
    // Tag de serveur K13 affiché sur le profil (données à jour demandées à Discord)
    async hasServerTag(userId) {
      try {
        const u = await client().users.fetch(userId, { force: true });
        if (!u.primaryGuild?.identityGuildId) return false;
        return u.primaryGuild.identityGuildId === guildId && u.primaryGuild.identityEnabled !== false;
      } catch { return null; }
    },
    meta() {
      const g = getClient()?.guilds.cache.get(guildId);
      if (!g) return null;
      return {
        roles: [...g.roles.cache.values()].filter(r => r.id !== g.id && !r.managed).sort((a, b) => b.position - a.position).map(r => ({ id: r.id, name: r.name })),
        channels: [...g.channels.cache.values()].filter(c => [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum].includes(c.type))
          .sort((a, b) => a.rawPosition - b.rawPosition).map(c => ({ id: c.id, name: c.name, parent: c.parent?.name || '' })),
        categories: [...g.channels.cache.values()].filter(c => c.type === ChannelType.GuildCategory).sort((a, b) => a.rawPosition - b.rawPosition).map(c => ({ id: c.id, name: c.name })),
        members: g.memberCount,
      };
    },
  };
}

module.exports = { createDiscordAdapter, toMember };
