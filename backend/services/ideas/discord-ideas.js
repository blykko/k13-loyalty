'use strict';
/**
 * Idées de contenu côté Discord : digest du lundi dans le salon comm et /idees (5 nouvelles idées,
 * réponse visible par l'auteur seul). Rien n'est publié sur les réseaux.
 */
const { EmbedBuilder, SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');

const ICON = { TikTok: '🎵', X: '𝕏', Instagram: '📸' };
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const ideaLines = ideas => ideas.map((i, k) => `**${k + 1}. ${ICON[i.platform] || ''} ${i.platform}** · ${i.format}\n> ${i.hook.replace(/\n+/g, ' ')}`).join('\n\n');

const COMMAND = new SlashCommandBuilder().setName('idees').setDescription('5 idées de posts avec l\'actu de la semaine (réponse privée)')
  .addBooleanOption(o => o.setName('digest').setDescription('Avec l\'actu Fortnite et les tendances'));

function digestEmbed(d, { title = '💡 Idées de contenu de la semaine' } = {}) {
  const e = new EmbedBuilder().setColor(0x12AAAA).setTitle(title)
    .setFooter({ text: 'Rien n\'est publié automatiquement · /idees pour d\'autres idées' });
  if (d.news.length) e.addFields({ name: '🗞️ Actu Fortnite', value: cut(d.news.map(n => `• **${n.title}**${n.body ? ` · ${cut(n.body, 110)}` : ''}`).join('\n'), 1024) });
  if (d.fresh.version || d.fresh.count) {
    const skins = d.fresh.items.filter(i => i.type === 'outfit').slice(0, 4).map(i => i.name);
    e.addFields({ name: '🆕 Version et nouveautés', value: cut(`${d.fresh.version ? `Version **${d.fresh.version}**` : ''}${d.fresh.count ? ` · ${d.fresh.count} nouveaux cosmétiques` : ''}${skins.length ? `\nTenues : ${skins.join(', ')}` : ''}`, 1024) });
  }
  if (d.competitions.length) e.addFields({ name: '🏆 Compétitions de la semaine', value: cut(d.competitions.map(c => `• ${c.day} : ${c.name}`).join('\n'), 1024) });
  e.addFields({ name: '📈 Tendances gaming', value: d.trends.length ? cut(d.trends.map(t => `• ${t.title}${t.traffic ? ` (${t.traffic} recherches)` : ''}`).join('\n'), 1024) : 'Rien de gaming dans les tendances Google du jour.' });
  e.setDescription(cut(ideaLines(d.ideas), 4000) || 'Pas d\'idée cette semaine.');
  return e;
}

function createDiscordIdeas({ service, channelId, roleIds, getClient }) {
  const allowed = i => !roleIds.length || roleIds.some(r => i.member?.roles?.cache?.has?.(r)) || i.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
  const notifier = {
    async send(d) {
      const cl = getClient();
      if (!cl?.isReady()) throw new Error('bot non connecté');
      await (await cl.channels.fetch(channelId)).send({ embeds: [digestEmbed(d)] });
    },
  };
  async function handle(i) {
    if (!i.isChatInputCommand?.() || i.commandName !== 'idees') return false;
    if (!allowed(i)) { await i.reply({ content: '⛔ Réservé à l\'équipe comm.', flags: MessageFlags.Ephemeral }); return true; }
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const d = await service.build({ seed: `${Date.now()}-${i.user?.id || ''}` });
    await i.editReply(i.options.getBoolean('digest')
      ? { embeds: [digestEmbed(d, { title: '💡 Idées de contenu' })] }
      : { content: cut(`💡 **5 idées** (rien n'est publié)\n\n${ideaLines(d.ideas)}`, 1990) });
    return true;
  }
  return { command: COMMAND, handle, notifier };
}

module.exports = { createDiscordIdeas, digestEmbed, COMMAND };
