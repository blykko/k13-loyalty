'use strict';
/**
 * Partie Discord du module Communauté : commandes slash (/grinder, /rapportvoc, /stats, /reply, /grind, /prono),
 * boutons et formulaires (arrivée, candidatures, paliers, relances, pronos, réponse aux MP), relais des MP
 * reçus par le bot, rapport hebdo des grinders.
 */
const {
  SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder,
  TextInputStyle, PermissionFlagsBits, MessageFlags, AttachmentBuilder,
} = require('discord.js');
const { GAMES, PRONO_CHOICES } = require('./defaults');

const EPH = MessageFlags.Ephemeral;
const fmtH = s => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h} h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`; };
const fmtDay = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) : 'jamais');
const gameChoice = o => o.setName('jeu').setDescription('Jeu').addChoices({ name: 'Fortnite', value: 'fortnite' }, { name: 'Brawl Stars', value: 'brawlstars' });

const COMMANDS = [
  new SlashCommandBuilder().setName('grinder').setDescription('Accepte un grinder (rôle + message + MP)')
    .addUserOption(o => o.setName('user').setDescription('Utilisateur').setRequired(true))
    .addStringOption(o => gameChoice(o).setRequired(true))
    .addStringOption(o => o.setName('langue').setDescription('Langue du message (optionnel)').addChoices({ name: 'English', value: 'en' }, { name: 'Français', value: 'fr' })),
  new SlashCommandBuilder().setName('rapportvoc').setDescription('Activité des grinders (vocal + messages)')
    .addStringOption(o => gameChoice(o))
    .addIntegerOption(o => o.setName('jours').setDescription('Période en jours (7 par défaut)').setMinValue(1).setMaxValue(90)),
  new SlashCommandBuilder().setName('stats').setDescription('Arrivées, départs, rétention et tickets')
    .addIntegerOption(o => o.setName('jours').setDescription('Période en jours (30 par défaut)').setMinValue(1).setMaxValue(120)),
  new SlashCommandBuilder().setName('reply').setDescription('Répondre à un MP reçu par le bot')
    .addStringOption(o => o.setName('userid').setDescription('ID de l\'utilisateur').setRequired(true))
    .addStringOption(o => o.setName('message').setDescription('Message à envoyer').setRequired(true)),
  new SlashCommandBuilder().setName('grind').setDescription('Grinders K13')
    .addSubcommand(s => s.setName('panneau').setDescription('Poste le panneau « Devenir grinder » dans ce salon'))
    .addSubcommand(s => s.setName('classement').setDescription('Classement de la semaine').addStringOption(o => gameChoice(o)))
    .addSubcommand(s => s.setName('fiche').setDescription('Fiche d\'un grinder').addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true)))
    .addSubcommand(s => s.setName('palier').setDescription('Change le palier d\'un grinder').addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true))
      .addStringOption(o => gameChoice(o).setRequired(true)).addIntegerOption(o => o.setName('niveau').setDescription('Palier (1 = premier)').setRequired(true).setMinValue(1).setMaxValue(10)))
    .addSubcommand(s => s.setName('rapport').setDescription('Lance tout de suite le rapport hebdo (classement + rapport staff)')),
  new SlashCommandBuilder().setName('prono').setDescription('Pronos des cups')
    .addSubcommand(s => s.setName('creer').setDescription('Crée un prono à la main').addStringOption(o => o.setName('cup').setDescription('Nom de la cup').setRequired(true))
      .addStringOption(o => o.setName('heure').setDescription('Heure de début (ex. 19:00)').setRequired(true))
      .addStringOption(o => o.setName('date').setDescription('Date AAAA-MM-JJ (aujourd\'hui par défaut)')))
    .addSubcommand(s => s.setName('resoudre').setDescription('Donne la meilleure place K13 et récompense les gagnants')
      .addIntegerOption(o => o.setName('place').setDescription('Meilleure place K13').setRequired(true).setMinValue(1))
      .addIntegerOption(o => o.setName('id').setDescription('N° du prono (le dernier clôturé par défaut)')))
    .addSubcommand(s => s.setName('annuler').setDescription('Annule un prono').addIntegerOption(o => o.setName('id').setDescription('N° du prono').setRequired(true))),
].map(c => c.toJSON());

function createDiscordCommunity({ store, config, retention, grinders, applications, welcome, pronos, guild, charts, guildId, parisDate }) {
  const S = () => config.settings();
  const by = i => i.member?.displayName || i.user.globalName || i.user.username;

  // Droits : réglages de l'admin, sinon Administrateur + rôle manager (ou staff pour /reply)
  function allowed(i, cmd) {
    const c = S().commands[cmd] || { enabled: true, roles: [] };
    if (!c.enabled) return 'disabled';
    if (i.memberPermissions?.has(PermissionFlagsBits.Administrator)) return true;
    const has = r => r && i.member?.roles?.cache?.has(r);
    if (c.roles.length) return c.roles.some(has);
    const s = S();
    return has(s.roles.grindManager) || (cmd === 'reply' && has(s.roles.staff));
  }
  async function deny(i, cmd) {
    const r = allowed(i, cmd);
    if (r === true) return false;
    await i.reply({ content: r === 'disabled' ? '⛔ Cette commande est désactivée (admin → Communauté → Commandes).' : '⛔ Permission refusée.', flags: EPH });
    return true;
  }

  // ── Rapports ───────────────────────────────────────────────────────────────
  async function reportEmbeds(gameId, days) {
    const rows = await grinders.report(gameId, days);
    const g = grinders.game(gameId);
    const lines = rows.map((r, n) => `${r.score ? `**${n + 1}.**` : '💤'} <@${r.id}> — ${fmtH(r.vocal)} voc · ${r.messages} msg · score **${r.score}** · vu ${fmtDay(r.last)}${r.tier ? ` · P${r.tier}` : ''}`);
    const chunks = [];
    for (let k = 0; k < lines.length; k += 25) chunks.push(lines.slice(k, k + 25).join('\n'));
    const embeds = (chunks.length ? chunks : ['Aucun grinder.']).slice(0, 8).map((d, k) => new EmbedBuilder().setColor(0x45E0D2)
      .setTitle(k ? `${g.label} (suite)` : `📊 Activité des grinders ${g.label} — ${days} jour${days > 1 ? 's' : ''}`).setDescription(d));
    embeds[embeds.length - 1].setFooter({ text: `${rows.length} grinder(s) · ${rows.filter(r => !r.score).length} sans activité · score = vocal + messages` });
    return { rows, embeds };
  }
  async function chartFile(rows, title) {
    const top = rows.slice(0, 15);
    if (!top.length || !charts) return [];
    const png = await charts.barChart({ title, labels: top.map(r => r.name.slice(0, 10)), series: [{ name: 'Score', values: top.map(r => r.score) }] }, { width: 1200, height: 520 });
    return [new AttachmentBuilder(png, { name: 'grinders.png' })];
  }
  async function leaderboard(gameId) {
    const { rows } = await reportEmbeds(gameId, 7);
    const medals = ['🥇', '🥈', '🥉'];
    const top = rows.filter(r => r.score > 0).slice(0, 10);
    const week = `${new Date(Date.now() - 6 * 86400e3).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} → ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`;
    return {
      embeds: [new EmbedBuilder().setColor(0xF2B84B).setTitle(`${config.render('grinder.leaderboard.title', { semaine: week })} · ${GAMES[gameId]}`)
        .setDescription(top.map((r, n) => `${medals[n] || `**${n + 1}.**`} <@${r.id}> — **${r.score}** (${fmtH(r.vocal)} voc, ${r.messages} msg)`).join('\n') || 'Personne cette semaine… on se réveille ? 😴')
        .setFooter({ text: config.text('grinder.leaderboard.footer') || ' ' })],
      files: await chartFile(top, `Top grinders ${GAMES[gameId]} de la semaine`),
      allowedMentions: { parse: [] },
    };
  }

  async function weekly() {
    const s = S(), out = [];
    for (const gameId of ['fortnite', 'brawlstars']) {
      const g = grinders.game(gameId);
      if (!g.role) continue;
      if (s.channels.grindLeaderboard) await guild.send(gameId === 'fortnite' ? s.channels.grindLeaderboard : (s.channels.grindLeaderboardBrawl || s.channels.grindLeaderboard), await leaderboard(gameId)).catch(e => console.warn('[Communauté] classement :', e.message));
      if (s.channels.grindReport) {
        const { rows, embeds } = await reportEmbeds(gameId, 7);
        await guild.send(s.channels.grindReport, { embeds, files: await chartFile(rows, `Score des grinders ${g.label} (7 jours)`), allowedMentions: { parse: [] } }).catch(e => console.warn('[Communauté] rapport :', e.message));
        out.push(`${g.label} : ${rows.length} grinders`);
      }
      await proposeTiers(gameId);
    }
    return out;
  }

  async function proposeTiers(gameId) {
    const s = S();
    if (!s.channels.grindReport) return 0;
    const list = await grinders.tierProposals(gameId);
    for (const p of list) {
      await guild.send(s.channels.grindReport, {
        content: `⬆️ <@${p.id}> mérite peut-être le **${p.label}** (${GAMES[gameId]}) : score ${p.score} sur 30 jours (seuil ${p.need}).`,
        components: [new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`k13c:tier:promote:${gameId}:${p.id}:${p.next}`).setLabel(`Passer palier ${p.next}`).setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId(`k13c:tier:ignore:${gameId}:${p.id}:${p.next}`).setLabel('Pas encore').setStyle(ButtonStyle.Secondary))],
        allowedMentions: { parse: [] },
      }).catch(() => {});
    }
    return list.length;
  }

  async function inactiveAlerts() {
    const s = S();
    if (!s.channels.logs) return 0;
    let n = 0;
    for (const gameId of ['fortnite', 'brawlstars']) {
      if (!grinders.game(gameId).role) continue;
      for (const m of await grinders.inactive(gameId)) {
        n++;
        await guild.send(s.channels.logs, {
          content: `💤 Grinder ${GAMES[gameId]} <@${m.id}> sans activité depuis **${m.days} jours** (dernière activité : ${fmtDay(m.last)}), sans absence déclarée.`,
          components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`k13c:nudge:${gameId}:${m.id}:${m.days}`).setLabel('Relancer en MP').setEmoji('📩').setStyle(ButtonStyle.Primary))],
          allowedMentions: { parse: [] },
        }).catch(() => {});
      }
    }
    return n;
  }

  // ── /stats ────────────────────────────────────────────────────────────────
  async function statsPayload(days) {
    const meta = guild.meta?.();
    const s = S();
    const grinderCount = (await guild.membersWithRole(s.roles.grinderFortnite).catch(() => [])).length + (await guild.membersWithRole(s.roles.grinderBrawl).catch(() => [])).length;
    const st = retention.stats({ days, members: meta?.members ?? null, grinders: grinderCount });
    const r = x => (x.rate == null ? '—' : `${x.rate} % (${x.stayed}/${x.eligible})`);
    const e = new EmbedBuilder().setColor(0x2563EB).setTitle(`📊 Statistiques — ${days} derniers jours`)
      .addFields(
        { name: '👥 Membres', value: `${st.members ?? '?'} (grinders : ${st.grinders})`, inline: true },
        { name: '🟢 Arrivées', value: String(st.joins), inline: true },
        { name: '🔴 Départs', value: `${st.leaves} (net ${st.net >= 0 ? '+' : ''}${st.net})`, inline: true },
        { name: '⚡ Partis en < 24 h', value: String(st.leftWithin24h), inline: true },
        { name: '⏳ Partis en < 7 j', value: String(st.leftWithin7d), inline: true },
        { name: '🎯 Grinders partis', value: String(st.grinderLeaves), inline: true },
        { name: 'Encore là à J+1', value: r(st.retention.d1), inline: true },
        { name: 'Encore là à J+7', value: r(st.retention.d7), inline: true },
        { name: 'Encore là à J+30', value: r(st.retention.d30), inline: true },
        { name: '💬 Actifs dès le 1er jour', value: st.activation.rate == null ? '—' : `${st.activation.rate} %`, inline: true },
        { name: '🎯 Nouveaux qui postulent', value: `${st.welcome.applied} / ${st.welcome.quests} (quête finie : ${st.welcome.completed})`, inline: true },
        { name: '🎫 Tickets', value: `${st.tickets.created} créés · ${st.tickets.open} ouverts${st.tickets.avgFirstResponseHours != null ? ` · 1re réponse ${st.tickets.avgFirstResponseHours} h` : ''}`, inline: true },
      ).setFooter({ text: 'Données du bot depuis la fusion avec accueil_bot · détail et graphiques : admin → Communauté' });
    const files = [];
    if (charts && st.series.length > 1) {
      const png = await charts.barChart({ title: 'Arrivées et départs par jour', labels: st.series.map(x => x.date.slice(5)), series: [{ name: 'Arrivées', values: st.series.map(x => x.joins) }, { name: 'Départs', values: st.series.map(x => x.leaves), color: '#E07A5F' }] }, { width: 1200, height: 480 });
      files.push(new AttachmentBuilder(png, { name: 'stats.png' }));
      e.setImage('attachment://stats.png');
    }
    return { embeds: [e], files };
  }

  // ── Commandes ──────────────────────────────────────────────────────────────
  async function onCommand(i) {
    const name = i.commandName;
    if (!['grinder', 'rapportvoc', 'stats', 'reply', 'grind', 'prono'].includes(name)) return false;
    if (await deny(i, name)) return true;

    if (name === 'grinder') {
      const user = i.options.getUser('user'), gameId = i.options.getString('jeu'), lang = i.options.getString('langue') || 'fr';
      const r = await grinders.accept({ memberId: user.id, gameId, lang, channelId: i.channelId, guildId });
      await i.reply({ content: `✅ ${user.tag || user.username} validé grinder ${r.game.label}.`, flags: EPH });
      await i.channel.send({ content: r.welcome, allowedMentions: { users: [user.id] } });
      await guild.dm(user.id, { content: r.dm }).catch(() => {});
      // Candidature en attente pour ce jeu : marquée acceptée
      const app = store.pendingApplicationOf(user.id);
      if (app && app.game === gameId) store.setApplication(app.id, { status: 'accepted', decided_by: by(i), decided_at: new Date().toISOString() });
      return true;
    }
    if (name === 'rapportvoc') {
      const gameId = i.options.getString('jeu') || 'fortnite', days = i.options.getInteger('jours') || 7;
      await i.deferReply();
      const { rows, embeds } = await reportEmbeds(gameId, days);
      await i.editReply({ embeds, files: await chartFile(rows, `Score des grinders ${GAMES[gameId]} (${days} j)`), allowedMentions: { parse: [] } });
      return true;
    }
    if (name === 'stats') {
      await i.deferReply();
      await i.editReply(await statsPayload(i.options.getInteger('jours') || 30));
      return true;
    }
    if (name === 'reply') {
      const id = i.options.getString('userid').replace(/\D/g, ''), content = i.options.getString('message');
      try { await guild.dm(id, { content }); await i.reply({ content: '✅ Message envoyé.', flags: EPH }); } catch { await i.reply({ content: '❌ Impossible d\'envoyer le message (MP fermés ou ID invalide).', flags: EPH }); }
      return true;
    }
    if (name === 'grind') {
      const sub = i.options.getSubcommand();
      if (sub === 'panneau') {
        await i.channel.send(applications.panel());
        await i.reply({ content: '✅ Panneau posté.', flags: EPH });
      } else if (sub === 'classement') {
        await i.deferReply();
        await i.editReply(await leaderboard(i.options.getString('jeu') || 'fortnite'));
      } else if (sub === 'fiche') {
        const u = i.options.getUser('membre');
        const lines = [];
        for (const gameId of ['fortnite', 'brawlstars']) {
          const g = grinders.game(gameId);
          const row = (await grinders.report(gameId, 30)).find(r => r.id === u.id);
          if (row) lines.push(`**${g.label}** : ${grinders.tierLabel(g, row.tier)} · 30 j : ${fmtH(row.vocal)} voc, ${row.messages} msg, score **${row.score}** · vu ${fmtDay(row.last)}`);
        }
        await i.reply({ content: lines.length ? `🎯 <@${u.id}>\n${lines.join('\n')}` : `<@${u.id}> n'est pas grinder.`, flags: EPH, allowedMentions: { parse: [] } });
      } else if (sub === 'palier') {
        const u = i.options.getUser('membre'), gameId = i.options.getString('jeu'), lvl = i.options.getInteger('niveau');
        const r = await grinders.promote(u.id, gameId, lvl);
        await guild.dm(u.id, { content: r.dm }).catch(() => {});
        await i.reply({ content: `✅ <@${u.id}> passe palier ${lvl} (${GAMES[gameId]}).`, flags: EPH, allowedMentions: { parse: [] } });
      } else if (sub === 'rapport') {
        await i.deferReply({ flags: EPH });
        const r = await weekly();
        await i.editReply(`✅ Rapport envoyé${r.length ? ` (${r.join(', ')})` : ''}.`);
      }
      return true;
    }
    if (name === 'prono') {
      const sub = i.options.getSubcommand();
      if (sub === 'creer') {
        const m = (i.options.getString('heure') || '').match(/^(\d{1,2})[:h](\d{2})?$/);
        if (!m) { await i.reply({ content: 'Heure invalide (ex. 19:00).', flags: EPH }); return true; }
        const date = i.options.getString('date') || parisDate();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { await i.reply({ content: 'Date invalide (AAAA-MM-JJ).', flags: EPH }); return true; }
        const startsAt = require('../time').parisAt(date, `${m[1].padStart(2, '0')}:${m[2] || '00'}`);
        const p = await pronos.create({ cup: i.options.getString('cup'), startsAt });
        await i.reply({ content: `✅ Prono n°${p.id} posté dans <#${p.channel_id}>.`, flags: EPH });
      } else if (sub === 'resoudre') {
        const id = i.options.getInteger('id') || store.pronos('closed').slice(-1)[0]?.id || store.pronos('open').slice(-1)[0]?.id;
        if (!id) { await i.reply({ content: 'Aucun prono à résoudre.', flags: EPH }); return true; }
        const r = await pronos.resolve(id, i.options.getInteger('place'));
        await i.reply({ content: `✅ Prono n°${id} résolu : ${r.winners} gagnant(s).`, flags: EPH });
      } else if (sub === 'annuler') {
        await pronos.cancel(i.options.getInteger('id'));
        await i.reply({ content: '✅ Prono annulé.', flags: EPH });
      }
      return true;
    }
    return false;
  }

  // ── Boutons et formulaires ─────────────────────────────────────────────────
  const input = (id, label, style, { required = true, max = 200, placeholder } = {}) => new ActionRowBuilder().addComponents(
    new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required).setMaxLength(max).setPlaceholder(placeholder || ''));
  const isManager = i => allowed(i, 'grinder') === true;

  async function openApplyModal(i, gameId, lang) {
    const err = await applications.canApply(i.user.id, gameId);
    if (err) { await i.reply({ content: err, flags: EPH }); return true; }
    const en = lang === 'en';
    const modal = new ModalBuilder().setCustomId(`k13c:applyform:${gameId}:${en ? 'en' : 'fr'}`).setTitle(en ? `${GAMES[gameId]} grinder application` : `Candidature grinder ${GAMES[gameId]}`).addComponents(
      input('epic', gameId === 'fortnite' ? (en ? 'Epic username' : 'Pseudo Epic') : (en ? 'Brawl Stars username' : 'Pseudo Brawl Stars'), TextInputStyle.Short, { max: 60 }),
      input('tracker', gameId === 'fortnite' ? (en ? 'Fortnite Tracker link' : 'Lien Fortnite Tracker') : (en ? 'Profile link (Brawlify…)' : 'Lien du profil (Brawlify…)'), TextInputStyle.Short, { max: 300, placeholder: 'https://fortnitetracker.com/profile/…' }),
      input('level', gameId === 'fortnite' ? (en ? 'PR / earnings / best result' : 'PR / earnings / meilleur résultat') : (en ? 'Trophies / rank' : 'Trophées / rang'), TextInputStyle.Short, { max: 200 }),
      input('dispo', en ? 'Your availability' : 'Tes disponibilités', TextInputStyle.Short, { max: 200, placeholder: en ? 'Weeknights, weekends…' : 'Soirs de semaine, week-end…' }),
      input('motivation', en ? 'Why K13? (optional)' : 'Pourquoi K13 ? (optionnel)', TextInputStyle.Paragraph, { required: false, max: 1000 }));
    await i.showModal(modal);
    return true;
  }

  async function onComponent(i) {
    const id = i.customId || '';
    if (!id.startsWith('k13c:')) return false;
    const [, kind, a, b, c, d] = id.split(':');

    if (kind === 'path') {
      const text = await welcome.choosePath(i.user.id, a, b);
      await i.reply({ content: text, flags: EPH });
      return true;
    }
    // Carte du fil de bienvenue : boutons propres au nouveau membre, la carte se met à jour (pas d'éphémère)
    if (kind === 'wl') {
      const owner = a === 'apply' ? c : b;
      if (owner !== i.user.id) { await i.reply({ content: '👋 Cette carte appartient à un autre membre.', flags: EPH }); return true; }
      const lang = store.quest(i.user.id)?.lang || 'fr', en = lang === 'en';
      if (a === 'apply') return openApplyModal(i, b, lang);
      if (a === 'intro') {
        await i.showModal(new ModalBuilder().setCustomId(`k13c:introform:${i.user.id}`).setTitle(en ? 'Introduce yourself' : 'Présente-toi').addComponents(
          input('pseudo', en ? 'Your in-game name' : 'Ton pseudo en jeu', TextInputStyle.Short, { max: 60, required: false }),
          input('jeux', en ? 'What do you play? (game, mode, rank…)' : 'Tu joues à quoi ? (jeu, mode, rang…)', TextInputStyle.Short, { max: 80, required: false }),
          input('bio', en ? 'A few words about you (optional)' : 'Un mot sur toi (optionnel)', TextInputStyle.Paragraph, { max: 300, required: false })));
        return true;
      }
      const r = await welcome.button(i.user.id, a, i.values || []);
      if (!r) { await i.reply({ content: 'Mission introuvable.', flags: EPH }); return true; }
      await i.update(r.payload);
      if (a === 'tag' && !r.tag) {
        await i.followUp({ content: en ? '🏷️ I can\'t see the **K13** tag on your profile yet: Settings → Profile → Server tag → K13, then click again.' : '🏷️ Je ne vois pas encore le tag **K13** sur ton profil : Paramètres → Profil → Tag de serveur → K13, puis reclique.', flags: EPH });
      }
      return true;
    }
    if (kind === 'introform' && i.isModalSubmit()) {
      if (a !== i.user.id) { await i.reply({ content: '👋 Cette carte appartient à un autre membre.', flags: EPH }); return true; }
      await i.deferUpdate();
      const r = await welcome.introduce(i.user.id, { pseudo: i.fields.getTextInputValue('pseudo') || '', jeux: i.fields.getTextInputValue('jeux') || '', bio: i.fields.getTextInputValue('bio') || '' });
      if (r) await i.editReply(r.payload);
      return true;
    }
    if (kind === 'apply' && i.isButton()) return openApplyModal(i, a, /^en/.test(i.locale || 'fr') ? 'en' : 'fr');
    if (kind === 'applyform' && i.isModalSubmit()) {
      // Depuis la carte de bienvenue : la carte se met à jour et la confirmation reste dans le fil (pas d'éphémère)
      const fromCard = !!i.message && (i.message.components?.length || 0) > 0 && i.message.flags?.has?.(MessageFlags.IsComponentsV2);
      if (fromCard) await i.deferUpdate(); else await i.deferReply({ flags: EPH });
      const err = await applications.canApply(i.user.id, a);
      if (err) { if (fromCard) await i.followUp({ content: err, flags: EPH }); else await i.editReply(err); return true; }
      const f = k => i.fields.getTextInputValue(k) || '';
      const tagOk = await guild.hasServerTag(i.user.id);
      const r = await applications.submit({ discordId: i.user.id, username: i.user.username, gameId: a, lang: b, tagOk, fields: { epic: f('epic'), tracker: f('tracker'), level: f('level'), dispo: f('dispo'), motivation: f('motivation') } });
      const text = config.render(b === 'en' ? 'apply.received.en' : 'apply.received', { salon: r.channel ? `<#${r.channel.id}>` : (b === 'en' ? '(the staff will DM you)' : '(le staff te contacte en MP)') });
      if (fromCard) {
        await welcome.onApplied(i.user.id, a);
        await i.channel?.send({ content: text, allowedMentions: { parse: [] } }).catch(() => {});
      } else await i.editReply(text);
      return true;
    }
    if (kind === 'app') {
      if (!isManager(i)) { await i.reply({ content: '⛔ Réservé aux managers grind.', flags: EPH }); return true; }
      if (a === 'refuse') {
        await i.showModal(new ModalBuilder().setCustomId(`k13c:refuseform:${b}`).setTitle('Refuser la candidature')
          .addComponents(input('reason', 'Raison (envoyée au candidat)', TextInputStyle.Paragraph, { max: 500, placeholder: 'Ex. niveau encore un peu juste, reviens après la prochaine saison !' })));
        return true;
      }
      await i.deferUpdate();
      const app = a === 'accept' ? await applications.accept(+b, { by: by(i), guildId }) : a === 'waive' ? await applications.waive(+b, { by: by(i) }) : await applications.close(+b);
      if (a !== 'close' || i.channelId !== app.channel_id) await i.message.edit(applications.card(app)).catch(() => {});
      return true;
    }
    if (kind === 'refuseform' && i.isModalSubmit()) {
      if (!isManager(i)) { await i.reply({ content: '⛔ Réservé aux managers grind.', flags: EPH }); return true; }
      const app = await applications.refuse(+a, { by: by(i), reason: i.fields.getTextInputValue('reason') });
      if (i.message) await i.update(applications.card(app)); else await i.reply({ content: '✅ Candidature refusée.', flags: EPH });
      return true;
    }
    if (kind === 'tier') {
      if (!isManager(i)) { await i.reply({ content: '⛔ Réservé aux managers grind.', flags: EPH }); return true; }
      if (a === 'promote') {
        const r = await grinders.promote(c, b, +d);
        await guild.dm(c, { content: r.dm }).catch(() => {});
        await i.update({ content: `${i.message.content}\n✅ Fait par ${by(i)}.`, components: [] });
      } else await i.update({ content: `${i.message.content}\n⏸️ Pas encore (${by(i)}).`, components: [] });
      return true;
    }
    if (kind === 'nudge') {
      if (!isManager(i)) { await i.reply({ content: '⛔ Réservé aux managers grind.', flags: EPH }); return true; }
      try { await guild.dm(b, { content: grinders.inactiveDm(b, a, c) }); await i.update({ content: `${i.message.content}\n📩 Relancé par ${by(i)}.`, components: [] }); } catch { await i.reply({ content: '❌ MP impossible (MP fermés).', flags: EPH }); }
      return true;
    }
    if (kind === 'prono') {
      try {
        const r = await pronos.vote(+a, i.user.id, b);
        await i.update({ components: r.components });
        await i.followUp({ content: `🔮 Prono enregistré : **${PRONO_CHOICES[b]}**.${r.linked ? '' : `\n💡 Lie ton Discord sur K13 Loyalty pour toucher les points si tu as bon : ${require('../notify').siteUrl() || 'le site K13 Loyalty'}`}`, flags: EPH });
      } catch (e) { await i.reply({ content: `❌ ${e.message}`, flags: EPH }); }
      return true;
    }
    if (kind === 'dm' && a === 'reply') {
      if (allowed(i, 'reply') !== true) { await i.reply({ content: '⛔ Permission refusée.', flags: EPH }); return true; }
      await i.showModal(new ModalBuilder().setCustomId(`k13c:dmform:${b}`).setTitle('Répondre en MP').addComponents(input('message', 'Message', TextInputStyle.Paragraph, { max: 1900 })));
      return true;
    }
    if (kind === 'dmform' && i.isModalSubmit()) {
      const content = i.fields.getTextInputValue('message');
      try {
        await guild.dm(a, { content });
        const embed = i.message?.embeds?.[0] ? EmbedBuilder.from(i.message.embeds[0]).addFields({ name: `↩️ Réponse de ${by(i)}`, value: content.slice(0, 1000) }) : null;
        if (embed) await i.update({ embeds: [embed] }); else await i.reply({ content: '✅ Message envoyé.', flags: EPH });
      } catch { await i.reply({ content: '❌ Impossible d\'envoyer le message (MP fermés).', flags: EPH }); }
      return true;
    }
    return false;
  }

  // ── MP reçus par le bot → salon de logs avec ping du staff ─────────────────
  async function onDirectMessage(message) {
    const s = S();
    if (!s.channels.logs) return;
    const files = [...message.attachments.values()].map(a => a.url).slice(0, 5);
    const embed = new EmbedBuilder().setTitle('📩 Nouveau MP reçu').setColor(0x2563EB)
      .setDescription(`👤 **${message.author.tag || message.author.username}** (<@${message.author.id}> · ${message.author.id})\n\n💬 ${(message.content || 'Message vide / embed / image').slice(0, 3500)}${files.length ? `\n\n📎 ${files.join('\n')}` : ''}`)
      .setTimestamp();
    await guild.send(s.channels.logs, {
      content: s.logs.pingRoles && s.roles.staff ? `<@&${s.roles.staff}>` : undefined, embeds: [embed],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`k13c:dm:reply:${message.author.id}`).setLabel('Répondre').setEmoji('↩️').setStyle(ButtonStyle.Primary))],
      allowedMentions: { parse: [], roles: s.logs.pingRoles && s.roles.staff ? [s.roles.staff] : [] },
    }).catch(e => console.warn('[Communauté] relais MP :', e.message));
  }

  async function logJoinLeave(type, member, extra = '') {
    const s = S();
    if (!s.channels.logs) return;
    const e = new EmbedBuilder().setTimestamp()
      .setTitle(type === 'join' ? '🟢 Nouveau membre' : '🔴 Départ')
      .setColor(type === 'join' ? 0x059669 : 0xDC2626)
      .setDescription(`${member.tag} ${type === 'join' ? 'a rejoint' : 'a quitté'} le serveur${extra ? `\n${extra}` : ''}`);
    await guild.send(s.channels.logs, { embeds: [e], allowedMentions: { parse: [] } }).catch(() => {});
  }

  return { COMMANDS, onCommand, onComponent, onDirectMessage, logJoinLeave, weekly, inactiveAlerts, statsPayload, leaderboard, allowed };
}

module.exports = { createDiscordCommunity, COMMANDS };
