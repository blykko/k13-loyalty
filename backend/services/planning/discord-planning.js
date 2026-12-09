'use strict';
/**
 * Planning côté Discord :
 *  - message de la semaine dans le salon des casters : une ligne par compétition, avec les noms
 *    de ceux qui castent (✅) et de ceux qui ne sont pas dispo (❌) ; mis à jour à chaque réponse ;
 *  - menus « ✅ Je caste… » et « ❌ Pas dispo… » (plusieurs compétitions d'un coup) ;
 *  - commande /planning pour le staff : import du copier-coller Fortnite Tracker, events perso
 *    (texte, horaire, image), DAY OFF, publication et envoi du visuel au Studio.
 */
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, AttachmentBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, SlashCommandBuilder, PermissionFlagsBits, MessageFlags,
} = require('discord.js');
const W = require('./week');

const COLOR = 0x12AAAA; // turquoise K13
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const names = list => cut(list.join(', '), 300);

// ── Message de la semaine ──────────────────────────────────────────────────────
// image : visuel du planning (PNG), joint hors de l'embed pour qu'il s'affiche en grand
function weekMessage(week, { adminUrl = null, image = null } = {}) {
  const lines = week.days.map(d => {
    const head = `**${d.dayLabel}**`;
    if (d.off || !d.events.length) return `${head} — 😴 Day off`;
    return [head, ...d.events.map(e => {
      const who = [e.yes.length ? `✅ ${names(e.yes)}` : '✅ *personne pour l\'instant*', e.no.length ? `❌ ${names(e.no)}` : ''].filter(Boolean).join(' · ');
      return `${e.name}${e.time ? ` · **${e.time}**` : ''}\n> ${who}`;
    })].join('\n');
  });
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(`🗓️ Planning des compétitions · ${week.period}`)
    .setDescription(cut(lines.join('\n\n'), 4000))
    .setFooter({ text: 'Choisis les cups que tu peux caster ci-dessous · heures de Paris' });

  const events = week.days.flatMap(d => (d.off ? [] : d.events.map(e => ({ ...e, day: d.label })))).slice(0, 25);
  const option = e => ({ label: cut(`${e.day.slice(0, 3)}. ${e.time ? `${e.time} · ` : ''}${e.name}`, 100), value: String(e.id) });
  const rows = [];
  if (events.length) {
    rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`planning:yes:${week.start}`)
      .setPlaceholder('✅ Je caste…').setMinValues(0).setMaxValues(events.length).addOptions(events.map(option))));
    rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`planning:no:${week.start}`)
      .setPlaceholder('❌ Pas dispo…').setMinValues(0).setMaxValues(events.length).addOptions(events.map(option))));
  }
  const buttons = [
    new ButtonBuilder().setCustomId(`planning:visual:${week.start}`).setLabel('Visuel → Studio').setEmoji('🖼️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`planning:refresh:${week.start}`).setLabel('Actualiser').setEmoji('🔄').setStyle(ButtonStyle.Secondary),
  ];
  if (adminUrl) buttons.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(adminUrl).setLabel('Modifier dans l\'admin'));
  rows.push(new ActionRowBuilder().addComponents(buttons));
  return { embeds: [embed], components: rows, files: image ? [new AttachmentBuilder(image, { name: 'planning.png' })] : [] };
}

// ── Commande /planning ─────────────────────────────────────────────────────────
const WEEK_CHOICES = [{ name: 'Cette semaine', value: 'actuelle' }, { name: 'Semaine prochaine', value: 'prochaine' }];
const eventOptions = (sub, required) => sub
  .addStringOption(o => o.setName('jour').setDescription('lundi, 08/12 ou 2026-12-08').setRequired(required))
  .addStringOption(o => o.setName('nom').setDescription('Nom de la compétition ou de l\'event').setRequired(required).setMaxLength(80))
  .addStringOption(o => o.setName('heure').setDescription('19h, 19h-22h, 18h30-21h'))
  .addStringOption(o => o.setName('ligne1').setDescription('Texte de la carte, ligne 1 (ex. CASH CUP)').setMaxLength(40))
  .addStringOption(o => o.setName('ligne2').setDescription('Texte de la carte, ligne 2 (ex. TRIO OPEN)').setMaxLength(40))
  .addAttachmentOption(o => o.setName('image').setDescription('Image de la carte (PNG, JPEG, WebP)'));
const COMMAND = new SlashCommandBuilder().setName('planning').setDescription('Planning hebdo des compétitions et des casts (staff)')
  .addSubcommand(s => s.setName('import').setDescription('Joins le .ics de Fortnite Tracker (Download iCal), ou colle la page Events')
    .addAttachmentOption(o => o.setName('fichier').setDescription('Fichier .ics (Download iCal) ou .txt du copier-coller (sinon une fenêtre s\'ouvre)')))
  .addSubcommand(s => eventOptions(s.setName('ajouter').setDescription('Ajoute une compétition ou un event perso'), true))
  .addSubcommand(s => eventOptions(s.setName('modifier').setDescription('Modifie une compétition')
    .addStringOption(o => o.setName('competition').setDescription('Compétition (tape son nom)').setRequired(true).setAutocomplete(true)), false))
  .addSubcommand(s => s.setName('retirer').setDescription('Retire une compétition')
    .addStringOption(o => o.setName('competition').setDescription('Compétition (tape son nom)').setRequired(true).setAutocomplete(true)))
  .addSubcommand(s => s.setName('dayoff').setDescription('Marque un jour DAY OFF (ou l\'annule)')
    .addStringOption(o => o.setName('jour').setDescription('lundi, 08/12…').setRequired(true))
    .addBooleanOption(o => o.setName('actif').setDescription('false pour annuler le DAY OFF')))
  .addSubcommand(s => s.setName('publier').setDescription('Poste (ou met à jour) le planning dans le salon des casters')
    .addStringOption(o => o.setName('semaine').setDescription('Semaine').addChoices(...WEEK_CHOICES)))
  .addSubcommand(s => s.setName('visuel').setDescription('Envoie le visuel et le texte au Studio pour validation')
    .addStringOption(o => o.setName('semaine').setDescription('Semaine').addChoices(...WEEK_CHOICES)))
  .addSubcommand(s => s.setName('voir').setDescription('Aperçu du visuel (visible par toi seul)')
    .addStringOption(o => o.setName('semaine').setDescription('Semaine').addChoices(...WEEK_CHOICES)));

function createDiscordPlanning({ service, channelId, staffRoleIds, casterRoleIds, getClient, fetchFile, adminUrl = () => null, today }) {
  const by = u => u.globalName || u.username;
  const hasRole = (i, ids) => ids.some(id => i.member?.roles?.cache?.has(id));
  const isStaff = i => hasRole(i, staffRoleIds) || i.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
  const isCaster = i => isStaff(i) || !casterRoleIds.length || hasRole(i, casterRoleIds);
  const ephemeral = content => ({ content, flags: MessageFlags.Ephemeral });
  const weekOf = choice => W.addDays(W.weekStart(today()), choice === 'prochaine' ? 7 : 0);

  // Visuel de la semaine (si le rendu échoue, le message part sans image)
  const visual = week => service.preview(week.start).catch(e => { console.warn('[Planning] visuel :', e.message); return null; });
  const notifier = {
    async send(week) {
      const client = getClient();
      if (!client?.isReady()) return null;
      const channel = await client.channels.fetch(channelId);
      const msg = await channel.send(weekMessage(week, { adminUrl: adminUrl(), image: await visual(week) }));
      return { channelId: channel.id, messageId: msg.id };
    },
    // Rappel à un caster : ping dans le salon des casters (seul lui est mentionné)
    async remind({ userId, name, time, minutes }) {
      const client = getClient();
      if (!client?.isReady()) return false;
      const channel = await client.channels.fetch(channelId);
      const h = Math.floor(minutes / 60), m = minutes % 60;
      const left = h ? `${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''}` : `${m} min`;
      await channel.send({ content: `⏰ <@${userId}> rappel : tu castes **${name}** aujourd'hui à **${time}** (dans ${left}).`, allowedMentions: { users: [userId] } });
      return true;
    },
    // Met à jour le message de la semaine. false s'il est dans un autre salon (PLANNING_CHANNEL_ID changé)
    // ou introuvable (supprimé) : il faut alors en poster un nouveau dans le bon salon.
    async refresh(week) {
      const client = getClient();
      if (!client?.isReady() || !week.saved?.message_id) return false;
      if (week.saved.channel_id && week.saved.channel_id !== channelId) return false;
      const channel = await client.channels.fetch(channelId);
      const msg = await channel.messages.fetch(week.saved.message_id).catch(() => null);
      if (!msg) return false;
      await msg.edit({ ...weekMessage(week, { adminUrl: adminUrl(), image: await visual(week) }), attachments: [] });
      return true;
    },
  };

  const eventInput = async i => {
    const input = {};
    for (const [opt, key] of [['jour', 'date'], ['nom', 'name'], ['heure', 'time'], ['ligne1', 'line1'], ['ligne2', 'line2']]) {
      const v = i.options.getString(opt);
      if (v !== null) input[key] = v;
    }
    const att = i.options.getAttachment('image');
    return { input, image: att ? await fetchFile(att.url) : null };
  };
  const summary = e => `${e.name} —${W.dayLabel(e.date)}${e.start ? ` · ${W.timeLabel(e.start, e.end_time)}` : ''}`;

  // Valeur de l'option « competition » : id choisi dans l'autocomplétion (ou nom tapé)
  const eventId = i => {
    const v = i.options.getString('competition');
    const id = Number(v) || service.search(v)[0]?.id;
    if (!id) throw new Error('Compétition introuvable : choisis-la dans la liste.');
    return id;
  };
  const choice = e => ({ name: cut(`${W.dayLabel(e.date)}${e.start ? ` · ${W.timeLabel(e.start, e.end_time)}` : ''} · ${e.name}`, 100), value: String(e.id) });

  async function onCommand(i) {
    if (!isStaff(i)) return i.reply(ephemeral('⛔ Réservé au staff.'));
    const sub = i.options.getSubcommand();
    if (sub === 'import' && !i.options.getAttachment('fichier')) {
      return i.showModal(new ModalBuilder().setCustomId('planning:import').setTitle('Import Fortnite Tracker').addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('text').setStyle(TextInputStyle.Paragraph)
          .setLabel('Page Events copiée (Ctrl+A, Ctrl+C)').setMaxLength(4000).setRequired(true))));
    }
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const who = by(i.user);
    if (sub === 'import') return i.editReply(importReport(await service.importText((await fetchFile(i.options.getAttachment('fichier').url)).toString('utf8'), { by: who })));
    if (sub === 'ajouter') { const { input, image } = await eventInput(i); return i.editReply(`✅ Ajouté : ${summary(await service.addEvent(input, { by: who, image }))}`); }
    if (sub === 'modifier') { const { input, image } = await eventInput(i); return i.editReply(`✅ Modifié : ${summary(await service.updateEvent(eventId(i), input, { image }))}`); }
    if (sub === 'retirer') return i.editReply(`🗑️ Retiré : ${summary(await service.removeEvent(eventId(i)))}`);
    if (sub === 'dayoff') {
      const off = i.options.getBoolean('actif') ?? true;
      const date = await service.setDayOff(i.options.getString('jour'), off);
      return i.editReply(`${off ? '😴 DAY OFF' : '✅ Jour rétabli'} : ${W.dayLabel(date)}`);
    }
    const start = weekOf(i.options.getString('semaine'));
    if (sub === 'publier') { await service.post(start); return i.editReply(`✅ Planning du ${W.periodLabel(start)} publié dans <#${channelId}>.`); }
    if (sub === 'visuel') { const post = await service.toStudio(start, { by: who }); return i.editReply(`🖼️ Visuel envoyé au Studio (post #${post.id}) pour validation.`); }
    if (sub === 'voir') return i.editReply({ content: `Aperçu du ${W.periodLabel(start)}`, files: [new AttachmentBuilder(await service.preview(start), { name: 'planning.png' })] });
    return null;
  }
  const importReport = r => `📥 ${r.found} cup(s) à caster : ${r.added} ajoutée(s), ${r.skipped} déjà présente(s)${r.ignored ? `, ${r.ignored} ignorée(s) (ranked, skin…)` : ''}.\nSemaines : ${r.weeks.map(W.periodLabel).join(', ')}.\nVérifie avec \`/planning voir\` puis \`/planning publier\`.`;

  async function onComponent(i) {
    const [, action, start] = i.customId.split(':');
    if (action === 'import') {
      if (!isStaff(i)) return i.reply(ephemeral('⛔ Réservé au staff.'));
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      return i.editReply(importReport(await service.importText(i.fields.getTextInputValue('text'), { by: by(i.user) })));
    }
    if (action === 'yes' || action === 'no') {
      if (!isCaster(i)) return i.reply(ephemeral('⛔ Réservé aux casters.'));
      await i.deferUpdate();
      await service.answer(start, { id: i.user.id, name: by(i.user) }, action, i.values);
      return i.followUp(ephemeral(action === 'yes' ? `✅ Noté : tu castes ${i.values.length} compétition(s).` : `❌ Noté : pas dispo sur ${i.values.length} compétition(s).`));
    }
    if (!isStaff(i)) return i.reply(ephemeral('⛔ Réservé au staff.'));
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    if (action === 'visual') { const post = await service.toStudio(start, { by: by(i.user) }); return i.editReply(`🖼️ Visuel envoyé au Studio (post #${post.id}).`); }
    if (action === 'refresh') { await service.post(start); return i.editReply('🔄 Planning actualisé.'); }
    return null;
  }

  // Renvoie true si l'interaction concernait le planning
  async function handle(i) {
    if (i.isAutocomplete?.() && i.commandName === 'planning') {
      await i.respond(isStaff(i) ? service.search(String(i.options.getFocused() || '')).map(choice) : []).catch(() => {});
      return true;
    }
    const isCommand = i.isChatInputCommand?.() && i.commandName === 'planning';
    const isComponent = (i.isButton?.() || i.isStringSelectMenu?.() || i.isModalSubmit?.()) && i.customId?.startsWith('planning:');
    if (!isCommand && !isComponent) return false;
    try {
      await (isCommand ? onCommand(i) : onComponent(i));
    } catch (e) {
      const msg = ephemeral(`⚠️ ${e.message}`);
      if (i.deferred || i.replied) await i.followUp(msg).catch(() => {}); else await i.reply(msg).catch(() => {});
    }
    return true;
  }

  return { notifier, handle, command: COMMAND };
}

module.exports = { createDiscordPlanning, weekMessage, COMMAND };
