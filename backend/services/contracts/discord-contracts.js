'use strict';
/**
 * Contrats côté Discord : lecture du salon privé, rappels (salon staff + MP au rôle admin), commandes éphémères.
 * Aucun message n'est jamais écrit dans le salon des contrats, et aucune commande ne réaffiche un document :
 * seuls le nom, les dates et le lien du message d'origine apparaissent, en réponse visible par l'auteur seul.
 */
const { EmbedBuilder, SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { ContractError } = require('./contract-service');

const frDate = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : 'à saisir');
const when = d => (d === null ? '' : d > 0 ? `dans ${d} jour${d > 1 ? 's' : ''}` : d === 0 ? 'aujourd\'hui' : `terminé depuis ${-d} jour${d < -1 ? 's' : ''}`);
const line = c => `**#${c.id} ${c.person}** · fin ${frDate(c.end_date)}${c.daysLeft !== null ? ` (${when(c.daysLeft)})` : ''}${c.message_url ? ` · [message](${c.message_url})` : ''}`;

// Rappel : nom, date de fin et lien seulement
const buildReminder = (c, stage) => new EmbedBuilder().setColor(stage === 0 ? 0xDC2626 : stage <= 7 ? 0xF59E0B : 0x12AAAA)
  .setTitle(stage === 0 ? `📄 Fin de contrat aujourd'hui · ${c.person}` : `📄 Fin de contrat dans ${c.daysLeft} jours · ${c.person}`)
  .setDescription(`Fin : **${frDate(c.end_date)}**${c.message_url ? `\n[Voir le contrat](${c.message_url})` : ''}`)
  .setFooter({ text: '/contrat archiver une fois traité' });

const idOption = o => o.setName('contrat').setDescription('Contrat (tape un nom)').setRequired(true).setAutocomplete(true);
const COMMANDS = [
  new SlashCommandBuilder().setName('contrats').setDescription('Contrats en cours et dates de fin (staff, réponse privée)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addBooleanOption(o => o.setName('archives').setDescription('Afficher les contrats archivés')),
  new SlashCommandBuilder().setName('contrat').setDescription('Gérer les rappels de fin de contrat (staff, réponse privée)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(s => s.setName('ajouter').setDescription('Ajoute un contrat à suivre')
      .addStringOption(o => o.setName('nom').setDescription('Nom de la personne').setRequired(true).setMaxLength(80))
      .addStringOption(o => o.setName('fin').setDescription('Date de fin (JJ/MM/AAAA)').setRequired(true).setMaxLength(10))
      .addStringOption(o => o.setName('debut').setDescription('Date de début (JJ/MM/AAAA)').setMaxLength(10))
      .addStringOption(o => o.setName('lien').setDescription('Lien du message du contrat').setMaxLength(200)))
    .addSubcommand(s => s.setName('date').setDescription('Corrige ou saisit les dates d\'un contrat')
      .addStringOption(idOption)
      .addStringOption(o => o.setName('fin').setDescription('Date de fin (JJ/MM/AAAA)').setMaxLength(10))
      .addStringOption(o => o.setName('debut').setDescription('Date de début (JJ/MM/AAAA)').setMaxLength(10))
      .addStringOption(o => o.setName('nom').setDescription('Corriger le nom').setMaxLength(80)))
    .addSubcommand(s => s.setName('archiver').setDescription('Archive un contrat terminé (plus de rappels)').addStringOption(idOption)),
];

function createDiscordContracts({ service, channelId, alertChannelId, roleIds, getClient }) {
  const hasRole = i => roleIds.some(r => i.member?.roles?.cache?.has?.(r) || i.member?.roles?.includes?.(r));
  const isStaff = i => hasRole(i) || i.memberPermissions?.has(PermissionFlagsBits.Administrator);
  const ephemeral = content => ({ content, flags: MessageFlags.Ephemeral });
  const reminderEmbed = (c, stage) => buildReminder(c, stage);

  // Membres qui ont le rôle (MP) : lus dans le serveur du salon des contrats
  async function roleMembers() {
    const cl = getClient();
    const channel = await cl.channels.fetch(channelId);
    const members = await channel.guild.members.fetch();
    return [...members.filter(m => !m.user.bot && roleIds.some(r => m.roles.cache.has(r))).values()];
  }

  const notifier = {
    async remind(c, stage) {
      const cl = getClient();
      if (!cl?.isReady()) throw new Error('bot non connecté');
      const embed = reminderEmbed(c, stage);
      if (alertChannelId) await (await cl.channels.fetch(alertChannelId)).send({ embeds: [embed] });
      for (const m of await roleMembers().catch(() => [])) await m.send({ embeds: [embed] }).catch(() => {}); // MP fermés : ignoré
    },
    async askDate(c) {
      const cl = getClient();
      if (!cl?.isReady()) throw new Error('bot non connecté');
      if (!alertChannelId) return;
      await (await cl.channels.fetch(alertChannelId)).send({ embeds: [new EmbedBuilder().setColor(0xF59E0B)
        .setTitle(`📄 Date de fin à confirmer · ${c.person}`)
        .setDescription(`Je n'ai pas trouvé de date de fin sûre${c.message_url ? ` dans [ce contrat](${c.message_url})` : ''}.\nÀ saisir avec \`/contrat date contrat:#${c.id} fin:JJ/MM/AAAA\`.`)] });
    },
  };

  // Message Discord → objet minimal pour le service (le contenu n'est jamais copié ailleurs)
  const toInput = (message, fetchFile) => ({
    id: message.id, url: message.url, content: message.content || '',
    attachments: [...(message.attachments?.values?.() || [])].map(a => ({ name: a.name, size: a.size, load: () => fetchFile(a.url) })),
  });

  async function handle(i) {
    if (i.isAutocomplete?.() && i.commandName === 'contrat') {
      if (!isStaff(i)) return i.respond([]).then(() => true);
      const q = String(i.options.getFocused() || '').toLowerCase().replace(/^#/, '');
      const all = [...service.list(), ...(i.options.getSubcommand() === 'date' ? service.list({ archived: true }) : [])];
      await i.respond(all.filter(c => !q || c.person.toLowerCase().includes(q) || String(c.id) === q).slice(0, 25)
        .map(c => ({ name: `#${c.id} ${c.person} · fin ${frDate(c.end_date)}`.slice(0, 100), value: String(c.id) })));
      return true;
    }
    if (!i.isChatInputCommand?.() || !['contrat', 'contrats'].includes(i.commandName)) return false;
    if (!isStaff(i)) { await i.reply(ephemeral('⛔ Réservé au staff.')); return true; }
    try {
      if (i.commandName === 'contrats') {
        const archived = !!i.options.getBoolean('archives');
        const list = service.list({ archived });
        await i.reply(ephemeral(list.length ? `${archived ? '🗄️ Contrats archivés' : '📄 Contrats en cours'}\n${list.map(line).join('\n')}`.slice(0, 1990) : 'Aucun contrat.'));
        return true;
      }
      const sub = i.options.getSubcommand();
      const id = () => parseInt(String(i.options.getString('contrat')).replace('#', ''), 10);
      let c;
      if (sub === 'ajouter') c = service.add({ person: i.options.getString('nom'), end: i.options.getString('fin'), start: i.options.getString('debut'), url: i.options.getString('lien') });
      if (sub === 'date') c = service.setDates(id(), { end: i.options.getString('fin'), start: i.options.getString('debut'), person: i.options.getString('nom') });
      if (sub === 'archiver') c = service.archive(id());
      await i.reply(ephemeral(`${sub === 'archiver' ? '🗄️ Archivé' : '✅ Enregistré'} : ${line(c)}`));
    } catch (e) {
      if (!(e instanceof ContractError)) console.warn('[Contrats] commande :', e.message);
      await i.reply(ephemeral(e instanceof ContractError ? `⚠️ ${e.message}` : '⚠️ Erreur, réessaie.')).catch(() => {});
    }
    return true;
  }

  return { commands: COMMANDS, handle, notifier, toInput, frDate, line };
}

module.exports = { createDiscordContracts, COMMANDS, frDate, buildReminder };
