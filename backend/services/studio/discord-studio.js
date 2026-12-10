'use strict';
/**
 * Studio côté Discord :
 *  - message de validation dans le salon du Studio (affiche + texte + boutons) ;
 *  - boutons Valider et publier / Modifier le texte (modal) / Régénérer / Refuser,
 *    menu des variantes et des retouches (plus court, plus hype, plus sobre) ;
 *  - commande /studio pour créer un post depuis Discord ;
 *  - pilote automatique : gameday et résultats proposés avec un ping de l'équipe com ; rien ne part sans « Valider »
 *    (gameday : programmé 1 h avant la cup ; résultats : publiés tout de suite), bouton « Entrer les tops » après chaque cup.
 * Réservé aux rôles du Studio (CM, marketing) et au rôle admin.
 */
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, AttachmentBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, SlashCommandBuilder, PermissionFlagsBits, MessageFlags,
} = require('discord.js');
const { CUPS, FORMATS, KINDS, AUTO_KINDS, TONES } = require('./cups');
const { MODIFIERS, autoTone } = require('./caption-engine');

const COLOR = { pending: 0x22D3EE, published: 0x059669, refused: 0xDC2626 };
// « Validé » ne publie rien : le texte est prêt dans le lien X, la com poste elle-même
const STATUS = { pending: '🕓 À valider', published: '✅ Validé : à poster sur X', refused: '❌ Refusé' };
const unix = iso => Math.floor(Date.parse(iso) / 1000);
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ── Message de validation ──────────────────────────────────────────────────────
function validationMessage(post, { image, xUrl, adminUrl }) {
  const d = post.data;
  // Post du pilote automatique : à valider, puis programmé (publishAt) jusqu'à l'heure prévue
  const auto = !!d.eventId && post.status === 'pending';
  const scheduled = auto && !!d.publishAt;
  const planned = d.plannedAt && Date.parse(d.plannedAt) > Date.now() ? ` · partira à <t:${unix(d.plannedAt)}:t> (<t:${unix(d.plannedAt)}:R>)` : ' · publié dès la validation';
  const status = scheduled ? `⏰ Validé, programmé : <t:${unix(d.publishAt)}:t> (<t:${unix(d.publishAt)}:R>)`
    : auto ? `🕓 À valider${planned}`
    : (post.status === 'refused' && d.eventId ? '❌ Annulé' : STATUS[post.status]);
  const cup = d.week ? d.week.period : d.cupName || [FORMATS[d.format], CUPS[d.cup]?.label].filter(Boolean).join(' ');
  const embed = new EmbedBuilder()
    .setColor(COLOR[post.status])
    .setTitle(`🎬 Studio · ${KINDS[post.kind]}${cup ? ` · ${cut(cup, 60)}` : ''}`)
    .setDescription(cut(post.caption, 4000))
    .setImage('attachment://affiche.png') // salon com : l'affiche dans l'embed
    .addFields({ name: 'Statut', value: status, inline: true })
    .setFooter({ text: `Publication #${post.id}${post.created_by ? ` · proposée par ${post.created_by}` : ''}${post.decided_by ? ` · traitée par ${post.decided_by}` : ''}` });
  if (post.kind === 'result') embed.addFields({ name: 'Ton du texte', value: TONES[d.tone] || `${TONES[autoTone(d)]} (auto)`, inline: true });

  const rows = [];
  if (post.status === 'pending') {
    rows.push(new ActionRowBuilder().addComponents([
      scheduled ? null : auto
        ? new ButtonBuilder().setCustomId(`studio:ok:${post.id}`).setLabel('Valider').setEmoji('✅').setStyle(ButtonStyle.Success)
        : new ButtonBuilder().setCustomId(`studio:pub:${post.id}`).setLabel('Valider (go X)').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`studio:edit:${post.id}`).setLabel('Modifier le texte').setEmoji('✏️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`studio:regen:${post.id}`).setLabel(auto ? 'Autre texte' : 'Régénérer').setEmoji('🔄').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`studio:refuse:${post.id}`).setLabel(auto ? 'Annuler' : 'Refuser').setEmoji('❌').setStyle(ButtonStyle.Danger),
    ].filter(Boolean)));
    if (post.variants.length > 1) {
      rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
        .setCustomId(`studio:pick:${post.id}`).setPlaceholder('Choisir une autre variante')
        .addOptions(post.variants.map((v, i) => ({ label: cut(`${i + 1}. ${v.split('\n')[0]}`, 100), value: String(i), default: v === post.caption })))));
    }
    if (post.kind === 'result') {
      rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
        .setCustomId(`studio:tone:${post.id}`).setPlaceholder('Changer le ton : exceptionnel, positif, neutre, négatif')
        .addOptions([{ label: 'Auto (d’après les places)', value: 'auto', default: !TONES[d.tone] }, ...Object.entries(TONES).map(([value, label]) => ({ label, value, default: d.tone === value }))])));
    }
    rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
      .setCustomId(`studio:mod:${post.id}`).setPlaceholder('Retoucher : plus court, plus hype, plus sobre…')
      .addOptions(Object.entries(MODIFIERS).map(([value, label]) => ({ label, value })))));
  }
  const links = [];
  if (post.status === 'published' && xUrl) links.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(xUrl).setLabel('Poster sur X'));
  if (adminUrl) links.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(adminUrl).setLabel('Ouvrir dans le Studio'));
  if (links.length) rows.push(new ActionRowBuilder().addComponents(links));

  return { embeds: [embed], components: rows, files: image ? [new AttachmentBuilder(image, { name: 'affiche.png' })] : [] };
}

// ── Commande /studio ───────────────────────────────────────────────────────────
const choices = obj => Object.entries(obj).map(([value, name]) => ({ name: typeof name === 'string' ? name : name.label, value }));
const COMMAND = new SlashCommandBuilder().setName('studio').setDescription('Prépare un post X / Instagram (affiche + texte) à valider (CM)')
  .addStringOption(o => o.setName('type').setDescription('Ce que raconte le post').setRequired(true).addChoices(...choices(Object.fromEntries(Object.entries(KINDS).filter(([k]) => !AUTO_KINDS.includes(k))))))
  .addStringOption(o => o.setName('cup').setDescription('Type de compétition').setRequired(true).addChoices(...choices(CUPS)))
  .addStringOption(o => o.setName('joueurs').setDescription('Ex. : Asa @Asafnr #12, Firen @Firenfn1 #31'))
  .addStringOption(o => o.setName('format').setDescription('Solo, duo, trio, squad').addChoices(...choices(FORMATS)))
  .addStringOption(o => o.setName('nom').setDescription('Nom exact de la cup (ex. FNCS Solo Reload Round 2)'))
  .addIntegerOption(o => o.setName('top').setDescription('Classement (ex. 7 pour Top #7)').setMinValue(1).setMaxValue(9999))
  .addStringOption(o => o.setName('heure').setDescription('Heure (gameday / finale), ex. 19h00'))
  .addStringOption(o => o.setName('cast').setDescription('Pseudo X du caster (vide = pas de cast)'))
  .addStringOption(o => o.setName('gain').setDescription('Gain, ex. 50$'))
  .addStringOption(o => o.setName('qualifies').setDescription('Qualifiés, ex. 3/6'))
  .addAttachmentOption(o => o.setName('fond').setDescription('Image de fond de l\'affiche (PNG, JPEG, WebP)'));

function createDiscordStudio({ service, channelId, roleIds, getClient, links, fetchImage, pingRoleId = '', autopilot = () => null }) {
  const by = u => u.globalName || u.username;
  const allowed = i => roleIds.some(id => i.member?.roles?.cache?.has(id)) || i.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
  const deny = i => i.reply({ content: '⛔ Réservé aux CM et au staff marketing.', flags: MessageFlags.Ephemeral });
  const ping = () => (pingRoleId ? `<@&${pingRoleId}> ` : '');
  // Premier message d'un post du pilote : ping de l'équipe com, qui vérifie et valide
  const announce = post => {
    if (!post.data.eventId) return {};
    const later = post.data.plannedAt && Date.parse(post.data.plannedAt) > Date.now();
    const what = post.kind === 'result' ? '🏆 Résultats prêts' : '🗓️ Gameday prêt';
    return {
      content: `${ping()}${what} : vérifie l'affiche et le texte, puis clique « Valider »${later ? ` (il partira à <t:${unix(post.data.plannedAt)}:t>)` : ' (publié tout de suite)'}. Rien ne part sans validation.`,
      allowedMentions: { roles: pingRoleId ? [pingRoleId] : [] },
    };
  };

  async function messageFor(post) {
    const image = post.image ? await links.image(post) : null;
    return validationMessage(post, { image, xUrl: links.x(post), adminUrl: links.admin(post) });
  }

  const notifier = {
    async send(post) {
      const client = getClient();
      if (!client?.isReady()) return null;
      const channel = await client.channels.fetch(channelId);
      const msg = await channel.send({ ...(await messageFor(post)), ...announce(post) });
      return msg.id;
    },
    // Publication validée faite : ping de la com pour X (pas d'API gratuite, on poste via le lien)
    async published(post) {
      const client = getClient();
      if (!client?.isReady()) return;
      const channel = await client.channels.fetch(channelId);
      const what = post.kind === 'result' ? 'Résultats' : 'Gameday';
      await channel.send({
        content: `${ping()}📣 C'est l'heure : ${what.toLowerCase()} « ${cut(post.data.cupName || '', 80)} » prêt à poster.
👉 « Poster sur X » : sur téléphone, « Partager » envoie l'affiche + le texte à l'appli X ; sur PC, X s'ouvre avec le texte et l'affiche est copiée (Ctrl+V). Le bot ne poste rien lui-même.`,
        components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(links.x(post)).setLabel('Poster sur X'))],
        reply: post.discord_message_id ? { messageReference: post.discord_message_id, failIfNotExists: false } : undefined,
        allowedMentions: { roles: pingRoleId ? [pingRoleId] : [] },
      });
    },
    // Fin de cup : la com entre les tops, l'affiche des résultats est proposée (à valider)
    async askResults(event) {
      const client = getClient();
      if (!client?.isReady()) return;
      const channel = await client.channels.fetch(channelId);
      await channel.send({
        content: `${ping()}🏁 **${cut(event.name, 80)}** est terminée : entre les tops des joueurs pour l'affiche des résultats.`,
        components: [new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`studio:tops:${event.id}`).setLabel('Entrer les tops').setEmoji('🏆').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId(`studio:notops:${event.id}`).setLabel('Pas de résultats').setStyle(ButtonStyle.Secondary),
        )],
        allowedMentions: { roles: pingRoleId ? [pingRoleId] : [] },
      });
    },
    async refresh(post) {
      const client = getClient();
      if (!client?.isReady() || !post.discord_message_id) return;
      const channel = await client.channels.fetch(channelId);
      const msg = await channel.messages.fetch(post.discord_message_id);
      await msg.edit({ ...(await messageFor(post)), attachments: [] });
    },
  };

  async function onCommand(i) {
    if (!allowed(i)) return deny(i);
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const fond = i.options.getAttachment('fond');
    const post = await service.create({
      kind: i.options.getString('type'), cup: i.options.getString('cup'), format: i.options.getString('format') || '',
      cupName: i.options.getString('nom') || '', players: service.parsePlayers(i.options.getString('joueurs')),
      top: i.options.getInteger('top'), time: i.options.getString('heure') || '', cast: i.options.getString('cast') || '',
      gain: i.options.getString('gain') || '', qual: i.options.getString('qualifies') || '',
    }, { by: by(i.user), background: fond ? await fetchImage(fond.url) : null });
    return i.editReply(`✅ Post #${post.id} prêt à valider dans <#${channelId}>.`);
  }

  async function onComponent(i) {
    const [, action, rawId] = i.customId.split(':');
    const id = Number(rawId);
    if (!allowed(i)) return deny(i);
    if (action === 'edit') {
      const post = service.get(id);
      return i.showModal(new ModalBuilder().setCustomId(`studio:save:${id}`).setTitle(`Texte du post #${id}`).addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('caption').setLabel('Texte').setStyle(TextInputStyle.Paragraph)
          .setValue(post.caption.slice(0, 4000)).setMaxLength(2200).setRequired(true))));
    }
    if (action === 'tops') {
      return i.showModal(new ModalBuilder().setCustomId(`studio:topsave:${id}`).setTitle('Tops des joueurs').addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('tops').setLabel('Un joueur par ligne : « Firen : 74 »')
          .setStyle(TextInputStyle.Paragraph).setPlaceholder('Firen : 74\nZuki : 80').setMaxLength(1500).setRequired(true))));
    }
    if (action === 'topsave') {
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      const post = await autopilot().submitResults(id, i.fields.getTextInputValue('tops'), { by: by(i.user) });
      await i.message?.edit({ components: [] }).catch(() => {});
      return i.editReply(`✅ Affiche des résultats prête (post #${post.id}) : vérifie-la et clique « Valider » pour la publier.`);
    }
    if (action === 'notops') {
      autopilot()?.skipResults(id);
      return i.update({ content: `${i.message.content}\n➖ Pas de résultats (${by(i.user)}).`, components: [] });
    }
    await i.deferUpdate();
    const who = by(i.user);
    if (action === 'pub') {
      await service.publish(id, { by: who });
      return i.followUp({
        content: `✅ Post #${id} validé. Rien n'a été posté : ouvre « Poster sur X » : l'affiche et le texte partent ensemble vers X, tu n'as plus qu'à poster.`,
        flags: MessageFlags.Ephemeral,
      });
    }
    if (action === 'tone') return service.update(id, { data: { tone: i.values[0] } }, { by: who });
    if (action === 'ok') {
      const post = await autopilot().approve(id, { by: who });
      return i.followUp({
        content: post.status === 'published' ? `✅ Post #${id} validé : ouvre « Poster sur X » : affiche + texte ensemble, tu n'as plus qu'à poster (le bot ne poste rien).` : `✅ Post #${id} validé : il partira à <t:${unix(post.data.publishAt)}:t>.`,
        flags: MessageFlags.Ephemeral,
      });
    }
    if (action === 'regen') return service.regenerate(id);
    if (action === 'refuse') return service.refuse(id, { by: who });
    if (action === 'pick') return service.choose(id, Number(i.values[0]));
    if (action === 'mod') return service.regenerate(id, { modifier: i.values[0] });
    if (action === 'save') return service.update(id, { caption: i.fields.getTextInputValue('caption') }, { by: who });
    return null;
  }

  // Renvoie true si l'interaction concernait le Studio
  async function handle(i) {
    const isCommand = i.isChatInputCommand?.() && i.commandName === 'studio';
    const isComponent = (i.isButton?.() || i.isStringSelectMenu?.() || i.isModalSubmit?.()) && i.customId?.startsWith('studio:');
    if (!isCommand && !isComponent) return false;
    try {
      await (isCommand ? onCommand(i) : onComponent(i));
    } catch (e) {
      const msg = { content: `⚠️ ${e.message}`, flags: MessageFlags.Ephemeral };
      if (i.deferred || i.replied) await i.followUp(msg).catch(() => {}); else await i.reply(msg).catch(() => {});
    }
    return true;
  }

  return { notifier, handle, command: COMMAND };
}

module.exports = { createDiscordStudio, validationMessage, COMMAND };
