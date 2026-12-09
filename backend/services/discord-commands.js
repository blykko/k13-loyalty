'use strict';
/**
 * Commandes slash du bot : /daily /points /classement /defis /parrainage /badges /post-x
 * et jeux : /pileouface /roulette /blackjack (boutons Tirer / Rester / Doubler / Séparer).
 * Enregistrées sur le serveur DISCORD_GUILD_ID au démarrage du bot.
 */
const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits } = require('discord.js');
const { dbGet } = require('../models/db');

const RANK_LABEL = { bronze: '🥉 Bronze', silver: '🥈 Silver', gold: '🥇 Gold' };
const fmt = n => Number(n || 0).toLocaleString('fr-FR');
const site = () => require('./notify').siteUrl();

const COMMANDS = [
  new SlashCommandBuilder().setName('daily').setDescription('Récupère ton bonus quotidien et fais grimper ta série 🔥'),
  new SlashCommandBuilder().setName('cadeau').setDescription('Cadeau du jour : choisis 1 cadeau parmi 3 🎁'),
  new SlashCommandBuilder().setName('points').setDescription('Affiche tes points (ou ceux d\'un membre)')
    .addUserOption(o => o.setName('membre').setDescription('Membre à consulter')),
  new SlashCommandBuilder().setName('classement').setDescription('Top 10 des membres')
    .addStringOption(o => o.setName('periode').setDescription('Période').addChoices({ name: 'Solde actuel', value: 'points' }, { name: 'Ce mois', value: 'month' }, { name: 'Depuis toujours', value: 'all' })),
  new SlashCommandBuilder().setName('defis').setDescription('Tes défis du jour restants'),
  new SlashCommandBuilder().setName('parrainage').setDescription('Ton lien de parrainage'),
  new SlashCommandBuilder().setName('badges').setDescription('Tes badges débloqués'),
  new SlashCommandBuilder().setName('pileouface').setDescription('Pile ou face : mise doublée si tu gagnes')
    .addIntegerOption(o => o.setName('mise').setDescription('Points misés').setRequired(true).setMinValue(1))
    .addStringOption(o => o.setName('choix').setDescription('Pile ou face').setRequired(true).addChoices({ name: 'Pile', value: 'pile' }, { name: 'Face', value: 'face' })),
  new SlashCommandBuilder().setName('roulette').setDescription('Roulette européenne')
    .addIntegerOption(o => o.setName('mise').setDescription('Points misés').setRequired(true).setMinValue(1))
    .addStringOption(o => o.setName('pari').setDescription('Sur quoi parier').setRequired(true).addChoices(
      { name: 'Rouge (×2)', value: 'rouge' }, { name: 'Noir (×2)', value: 'noir' }, { name: 'Pair (×2)', value: 'pair' },
      { name: 'Impair (×2)', value: 'impair' }, { name: '1-18 (×2)', value: 'manque' }, { name: '19-36 (×2)', value: 'passe' },
      { name: 'Douzaine (×3)', value: 'douzaine' }, { name: 'Numéro (×36)', value: 'numero' }))
    .addIntegerOption(o => o.setName('valeur').setDescription('Numéro (0-36) ou douzaine (1-3)').setMinValue(0).setMaxValue(36)),
  new SlashCommandBuilder().setName('post-x').setDescription('Annonce un post X de K13 dans le salon réseaux avec @Notifs Réseaux (staff)')
    .addStringOption(o => o.setName('lien').setDescription('Lien du post X (https://x.com/K13esport/status/…)').setRequired(true))
    .addStringOption(o => o.setName('message').setDescription('Texte optionnel ajouté au-dessus du lien').setMaxLength(1500)),
  new SlashCommandBuilder().setName('blackjack').setDescription('Blackjack contre le croupier')
    .addIntegerOption(o => o.setName('mise').setDescription('Points misés').setRequired(true).setMinValue(1)),
].map(c => c.toJSON());

async function register(client) {
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) return console.warn('[Bot Discord] DISCORD_GUILD_ID manquant : commandes slash non enregistrées');
  try {
    const guild = await client.guilds.fetch(guildId);
    // /studio seulement si le module Studio est actif
    const studio = require('./studio').get();
    const planning = require('./planning').get();
    const contracts = require('./contracts').get();
    const commands = [...COMMANDS, studio?.discord.command, planning?.discord.command, ...(contracts?.discord.commands || []), ...(require('./compta').get()?.discord.commands || []), require('./ideas').get()?.discord.command, require('./launch-command').COMMAND, ...require('./community').commands()].filter(Boolean);
    await guild.commands.set(commands);
    console.log(`[Bot Discord] ${commands.length} commandes slash enregistrées`);
  } catch (e) {
    console.warn('[Bot Discord] Enregistrement des commandes impossible :', e.message,
      '→ réinvite le bot avec le scope "applications.commands"');
  }
  // /planning aussi sur le serveur des casters s'il est différent
  const planningGuild = require('./planning').config().guildId;
  if (require('./planning').get() && planningGuild && planningGuild !== guildId) {
    try {
      const guild = await client.guilds.fetch(planningGuild);
      await guild.commands.set([require('./planning').get().discord.command]);
      console.log('[Planning] /planning enregistrée sur le serveur des casters');
    } catch (e) {
      console.warn('[Planning] /planning non enregistrée sur le serveur des casters :', e.message, '→ invite le bot sur ce serveur');
    }
  }
}

const userOf = discordId => dbGet('SELECT * FROM users WHERE discord_id=?', [discordId]);
const notLinked = i => i.reply({ content: `Tu n'as pas encore de compte K13 Loyalty 👉 connecte-toi avec Discord sur ${site() || 'le site'} !`, flags: MessageFlags.Ephemeral });

// ── /post-x : annonce d'un post X dans le salon réseaux ───────────────────────
// Réservée au staff : rôle DISCORD_ADMIN_ROLE_ID ou permission « Gérer les messages »
const SOCIAL_CHANNEL_DEFAULT = '1309924454645633025';
async function postX(i) {
  const adminRole = process.env.DISCORD_ADMIN_ROLE_ID;
  const allowed = (adminRole && i.member?.roles?.cache?.has(adminRole))
    || i.memberPermissions?.has(PermissionFlagsBits.ManageMessages);
  if (!allowed) return i.reply({ content: '⛔ Commande réservée au staff.', flags: MessageFlags.Ephemeral });

  const m = i.options.getString('lien').trim().match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w{1,15})\/status(?:es)?\/(\d+)/i);
  if (!m) return i.reply({ content: '❌ Lien invalide : colle le lien d\'un post, du type https://x.com/K13esport/status/123…', flags: MessageFlags.Ephemeral });
  const url = `https://x.com/${m[1]}/status/${m[2]}`; // sans les paramètres de partage (?s=20…)

  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const channel = await i.client.channels.fetch(process.env.DISCORD_SOCIAL_CHANNEL_ID || SOCIAL_CHANNEL_DEFAULT);
  // Rôle : ID du .env, sinon le rôle « Notifs Réseaux » trouvé par son nom
  let roleId = process.env.DISCORD_SOCIAL_ROLE_ID;
  if (!roleId) {
    const roles = await channel.guild.roles.fetch();
    const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    roleId = roles.find(r => /notifs? ?reseaux/.test(norm(r.name)))?.id;
  }
  const text = i.options.getString('message');
  const msg = await channel.send({
    content: `${text ? text + '\n' : ''}${url}${roleId ? `\n\n<@&${roleId}>` : ''}`,
    allowedMentions: { roles: roleId ? [roleId] : [] },
  });
  return i.editReply(`✅ Annonce publiée dans ${channel} : ${msg.url}${roleId ? '' : '\n⚠️ Rôle « Notifs Réseaux » introuvable : personne n\'a été mentionné.'}`);
}

// ── Commandes ──────────────────────────────────────────────────────────────────
async function handleCommand(i) {
  const loyalty = require('./loyalty'), games = require('./games');
  const name = i.commandName;
  if (name === 'post-x') return postX(i);
  const u = userOf(i.user.id);
  if (name !== 'classement' && name !== 'points' && !u) return notLinked(i);

  if (name === 'daily') {
    const r = loyalty.claimDaily(u.id);
    const embed = new EmbedBuilder().setColor(r.ok ? 0xF59E0B : 0x6B7280)
      .setTitle(r.ok ? `🔥 Série de ${r.streak} jour${r.streak > 1 ? 's' : ''} !` : '⏳ Déjà récupéré aujourd\'hui')
      .setDescription(r.message + (r.badges?.length ? `\n🏅 Nouveau badge : ${r.badges.map(b => `${b.icon} ${b.name}`).join(', ')}` : '')
        + (loyalty.giftStatus(userOf(i.user.id)).available ? '\n\n🎁 Ton **cadeau du jour** t\'attend : `/cadeau`' : ''));
    return i.reply({ embeds: [embed] });
  }

  if (name === 'cadeau') {
    const st = loyalty.giftStatus(u);
    if (!st.available) return i.reply({ content: `🎁 Déjà ouvert aujourd'hui ! Prochain cadeau <t:${Math.floor(new Date(st.resetsAt) / 1000)}:R>.`, flags: MessageFlags.Ephemeral });
    return i.reply({ embeds: [new EmbedBuilder().setColor(0xA855F7).setTitle('🎁 Cadeau du jour')
      .setDescription(`Choisis un cadeau… l'un d'eux peut contenir jusqu'à **${fmt(st.max)} pts** 💎`)],
      components: [new ActionRowBuilder().addComponents([0, 1, 2].map(n =>
        new ButtonBuilder().setCustomId(`gift:${i.user.id}:${n}`).setLabel(`Cadeau ${n + 1}`).setEmoji('🎁').setStyle(ButtonStyle.Primary)))] });
  }

  if (name === 'points') {
    const target = i.options.getUser('membre') || i.user;
    const t = userOf(target.id);
    if (!t) return i.reply({ content: target.id === i.user.id ? `Tu n'as pas encore de compte 👉 ${site()}` : 'Ce membre n\'a pas de compte K13 Loyalty.', flags: MessageFlags.Ephemeral });
    const pos = loyalty.positionOf(t.id, 'month'), bal = loyalty.positionOf(t.id, 'points');
    const d = loyalty.dailyStatus(t);
    return i.reply({ embeds: [new EmbedBuilder().setColor(0x2563EB).setTitle(`⭐ ${t.discord_username || t.username}`)
      .addFields(
        { name: 'Points', value: fmt(t.points) + (bal ? ` (#${bal.position})` : ''), inline: true },
        { name: 'Rang', value: RANK_LABEL[t.rank] || t.rank, inline: true },
        { name: 'Série', value: `${d.streak} 🔥${d.shields ? ` · 🧊 ${d.shields}` : ''}`, inline: true },
        { name: 'Ce mois', value: pos ? `#${pos.position} (${fmt(pos.points)} pts)` : '–', inline: true },
        { name: 'Total gagné', value: fmt(t.lifetime_points), inline: true })] });
  }

  if (name === 'classement') {
    const period = i.options.getString('periode') || 'points';
    const list = loyalty.leaderboard(period, 10);
    const medals = ['🥇', '🥈', '🥉'];
    const lines = list.map((r, n) => `${medals[n] || `**${n + 1}.**`} ${r.discord_id ? `<@${r.discord_id}>` : (r.discord_username || r.username)} — ${fmt(r.points)} pts`);
    const me = u && loyalty.positionOf(u.id, period);
    return i.reply({ embeds: [new EmbedBuilder().setColor(0xF59E0B)
      .setTitle({ points: '💰 Classement des soldes', month: '🏆 Classement du mois', all: '🏆 Classement général' }[period])
      .setDescription((lines.join('\n') || 'Personne pour l\'instant, fonce !') + (me ? `\n\nToi : **#${me.position}** (${fmt(me.points)} pts)` : ''))
      .setFooter({ text: { points: 'Points actuellement sur le compte (jeux et achats compris)', month: 'Points gagnés ce mois (hors jeux) · remis à zéro le 1er', all: 'Points gagnés depuis l\'inscription' }[period] })],
      allowedMentions: { parse: [] } });
  }

  if (name === 'defis') {
    const stats = require('./challenges').getUserStats(u.id);
    const todo = stats.challenges.filter(c => !c.completed && c.repeat_seconds === 86400);
    const other = stats.challenges.filter(c => !c.completed && !c.pending && c.repeat_seconds !== 86400).length;
    const lines = todo.map(c => `• **${c.name}** (+${c.points})${c.progress ? ` — ${c.progress.current}/${c.progress.required}` : ''}`);
    return i.reply({ embeds: [new EmbedBuilder().setColor(0x2563EB).setTitle('🎯 Tes défis du jour')
      .setDescription((lines.join('\n') || 'Tous les défis du jour sont faits 🎉') + `\n\n${other} autre(s) défi(s) disponible(s) sur ${site()}/#challenges`)],
      flags: MessageFlags.Ephemeral });
  }

  if (name === 'parrainage') {
    const r = loyalty.referralInfo(u.id);
    return i.reply({ embeds: [new EmbedBuilder().setColor(0x059669).setTitle('🤝 Ton lien de parrainage')
      .setDescription(`${r.link}\n\nQuand un ami s'inscrit avec ce lien et valide son premier défi : **+${fmt(r.referrerReward)} pts** pour toi, **+${fmt(r.refereeReward)} pts** pour lui.\n\n**Paliers bonus :**\n${r.milestones.map(m => `${r.rewarded >= m.count ? '✅' : '🎯'} ${m.count} filleuls actifs → +${fmt(m.bonus)} pts`).join('\n')}\n\nFilleuls : ${r.count} (dont ${r.rewarded} actifs)`)],
      flags: MessageFlags.Ephemeral });
  }

  if (name === 'badges') {
    const list = loyalty.badgesOf(u.id);
    const have = list.filter(b => b.unlocked);
    return i.reply({ embeds: [new EmbedBuilder().setColor(0xA855F7).setTitle(`🏅 Badges de ${u.discord_username || u.username} (${have.length}/${list.length})`)
      .setDescription(list.map(b => `${b.unlocked ? b.icon : '🔒'} **${b.name}** — ${b.desc}`).join('\n'))] });
  }

  const dg = require('./discord-games');
  if (name === 'pileouface') return dg.playCoin(i, u, i.options.getInteger('mise'), i.options.getString('choix'));
  if (name === 'roulette') {
    const type = i.options.getString('pari');
    const value = i.options.getInteger('valeur');
    if ((type === 'numero' || type === 'douzaine') && value === null)
      return i.reply({ content: type === 'numero' ? 'Indique le numéro (0-36) dans « valeur ».' : 'Indique la douzaine (1, 2 ou 3) dans « valeur ».', flags: MessageFlags.Ephemeral });
    return dg.playRoulette(i, u, i.options.getInteger('mise'), type, value ?? 0);
  }
  if (name === 'blackjack') return dg.playBlackjack(i, u, i.options.getInteger('mise'));
}

// Ouverture du cadeau : petite animation puis révélation des 3 cadeaux
async function handleGift(i) {
  const [, ownerId, choice] = i.customId.split(':');
  if (i.user.id !== ownerId) {
    await i.reply({ content: 'Ce cadeau n\'est pas pour toi 😉 Ouvre le tien avec /cadeau.', flags: MessageFlags.Ephemeral });
    return true;
  }
  const u = userOf(i.user.id);
  if (!u) { await notLinked(i); return true; }
  const r = require('./loyalty').openGift(u.id, +choice);
  if (!r.ok) { await i.update({ components: [] }); await i.followUp({ content: r.message, flags: MessageFlags.Ephemeral }); return true; }
  await i.update({ embeds: [new EmbedBuilder().setColor(0xA855F7).setTitle('🎁 Cadeau du jour').setDescription(`Tu ouvres le cadeau ${+choice + 1}… ✨`)], components: [] });
  await new Promise(res => setTimeout(res, 1200));
  const icon = v => v >= 10000 ? '💎' : v >= 2500 ? '🏆' : v >= 1000 ? '⭐' : '🎁';
  const boxes = r.values.map((v, n) => n === r.choice ? `**【${icon(v)} ${fmt(v)}】**` : `${icon(v)} ${fmt(v)}`).join('\u2003│\u2003');
  await i.editReply({ embeds: [new EmbedBuilder().setColor(r.jackpot ? 0xF59E0B : r.won >= 1000 ? 0x059669 : 0x2563EB)
    .setTitle(r.jackpot ? '💎 JACKPOT !' : `🎁 +${fmt(r.won)} pts !`)
    .setDescription(`${boxes}\n\n${r.message}\nSolde : **${fmt(r.balance)} pts** · prochain cadeau demain`)] });
  return true;
}

async function handle(i) {
  // Communauté (ex-accueil_bot) : /grinder, /rapportvoc, /stats, /reply, /grind, /prono et boutons « k13c:… »
  if (await require('./community').handle(i)) return true;
  // /lancer : déclenche un module tout de suite (aperçu privé ou envoi réel, admin)
  if (await require('./launch-command').get().handle(i)) return true;
  // Studio de publication : /studio, boutons, menus et formulaire « studio:… »
  const studio = require('./studio').get();
  if (studio && await studio.discord.handle(i)) return true;
  // Planning des compétitions : /planning, menus « Je caste » / « Pas dispo »
  const planning = require('./planning').get();
  if (planning && await planning.discord.handle(i)) return true;
  // Contrats : /contrats, /contrat (réponses éphémères, staff seulement)
  const contracts = require('./contracts').get();
  if (contracts && await contracts.discord.handle(i)) return true;
  // Compta : /depense, /recette, /compta
  const compta = require('./compta').get();
  if (compta && await compta.discord.handle(i)) return true;
  // Idées de contenu : /idees
  const ideas = require('./ideas').get();
  if (ideas && await ideas.discord.handle(i)) return true;
  try {
    if (i.isButton() && i.customId.startsWith('gift:')) return await handleGift(i);
    if (i.isButton()) return await require('./discord-games').handleButton(i, userOf, notLinked);
    if (i.isChatInputCommand()) { await handleCommand(i); return true; }
  } catch (e) {
    console.error('[Commande Discord]', i.commandName || i.customId, e);
    const msg = { content: 'Oups, une erreur est survenue.', flags: MessageFlags.Ephemeral };
    if (i.replied || i.deferred) i.followUp(msg).catch(() => {}); else i.reply(msg).catch(() => {});
    return true;
  }
  return false;
}

module.exports = { register, handle, COMMANDS };
