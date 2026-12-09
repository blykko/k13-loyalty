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
const { k13Embed, quote, COLORS } = require('./embeds');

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
    .addSubcommand(s => s.setName('moi').setDescription('Ta progression de grinder (semaine, série, palier)').addStringOption(o => gameChoice(o)))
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

function createDiscordCommunity({ store, config, retention, grinders, applications, welcome, pronos, guild, charts, guildId, parisDate, jersey = null }) {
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
    return has(s.roles.grindManager) || (s.roles.moderators || []).some(has) || (cmd === 'reply' && has(s.roles.staff));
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
    const active = rows.filter(r => r.score), idle = rows.filter(r => !r.score);
    const line = (r, n) => `**${n + 1}.** <@${r.id}> · ${fmtH(r.vocal)} voc · ${r.messages} msg · score **${r.score}**${r.tier ? ` · P${r.tier}` : ''}`;
    const sections = [];
    for (let k = 0; k < active.length; k += 20) sections.push({ icon: k ? '' : '🔥', title: k ? 'Suite' : `Actifs (${active.length})`, lines: active.slice(k, k + 20).map((r, n) => line(r, k + n)) });
    if (idle.length) sections.push({ icon: '💤', title: `Sans activité (${idle.length})`, lines: idle.slice(0, 30).map(r => `<@${r.id}> · vu ${fmtDay(r.last)}`) });
    const embed = k13Embed({
      title: `📊 Activité des grinders ${g.label} · ${days} jour${days > 1 ? 's' : ''}`,
      intro: rows.length ? `**${rows.length}** grinders · **${active.length}** actifs · **${idle.length}** sans activité` : 'Aucun grinder pour l\'instant.',
      sections, footer: 'K13 Esport · score = vocal + messages', image: rows.length ? 'attachment://grinders.png' : undefined,
    });
    return { rows, embeds: [embed] };
  }
  async function chartFile(rows, title) {
    const top = rows.filter(r => r.score).slice(0, 15);
    if (!top.length || !charts) return [];
    const png = await charts.barChart({ title, labels: top.map(r => r.name.slice(0, 10)), series: [{ name: 'Score', values: top.map(r => r.score) }] }, { width: 1200, height: 520 });
    return [new AttachmentBuilder(png, { name: 'grinders.png' })];
  }
  // Ajoute « Commander mon maillot » à une ligne de boutons (si les commandes sont ouvertes)
  const withJersey = (row, source) => {
    if (!jersey?.live()) return row;
    const j = jersey.buttons(source, { site: false })[0]?.components?.[0];
    return j ? row.addComponents(j) : row;
  };
  const meButton = gameId => new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`k13c:me:${gameId}`).setLabel('Ma progression').setEmoji('📈').setStyle(ButtonStyle.Primary));
  async function leaderboard(gameId, validated = null) {
    const rows = await grinders.report(gameId, 7);
    const medals = ['🥇', '🥈', '🥉'];
    const top = rows.filter(r => r.score > 0).slice(0, 10);
    const streaks = new Map((validated?.validated || []).map(v => [v.id, v.streak]));
    const week = `${new Date(Date.now() - 6 * 86400e3).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} → ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`;
    const files = await chartFile(top, `Top grinders ${GAMES[gameId]} de la semaine`);
    const g = S().grind;
    const recap = validated ? `✅ **${validated.validated.length}** grinder(s) ont validé leur semaine (+${g.weeklyReward.toLocaleString('fr-FR')} pts chacun)` : null;
    return {
      embeds: [k13Embed({
        color: COLORS.gold, title: `${config.render('grinder.leaderboard.title', { semaine: week })} · ${GAMES[gameId]}`,
        intro: top.length ? top.map((r, n) => `${medals[n] || `**${n + 1}.**`} <@${r.id}> · **${r.score}**${streaks.get(r.id) > 1 ? ` · 🔥 ${streaks.get(r.id)} sem.` : ''}`).join('\n') : 'Personne cette semaine… on se réveille ? 😴',
        outro: [recap, config.text('grinder.leaderboard.footer') || null].filter(Boolean).join('\n'), image: files.length ? 'attachment://grinders.png' : undefined,
      })],
      components: [withJersey(meButton(gameId), 'classement')], files, allowedMentions: { parse: [] },
    };
  }

  // Ma progression (réponse privée : c'est perso)
  async function meEmbed(memberId, gameId) {
    const p = await grinders.me(memberId, gameId);
    if (!p) return null;
    p.owns = jersey?.live() ? await jersey.owns(memberId) : true;
    const pts = n => n.toLocaleString('fr-FR');
    return k13Embed({
      color: p.done ? COLORS.green : COLORS.turquoise, title: `📈 Ta progression · ${p.game}`,
      intro: `**Cette semaine** : ${p.weekScore} / ${p.min} ${p.bar(p.weekScore, p.min)} ${p.done ? '✅ validée' : `· encore **${Math.max(0, p.min - p.weekScore)}** pour valider (+${pts(p.weeklyReward)} pts)`}`,
      sections: [
        { icon: '🔥', title: 'Ta série', lines: [`**${p.streak}** semaine(s) validée(s) d'affilée`, p.nextBonusIn ? `Bonus de **${pts(p.streakBonus)} pts** dans ${p.nextBonusIn} semaine(s)` : null] },
        { icon: '🏆', title: 'Classement', lines: [`**${p.rank}e** sur ${p.of} grinders cette semaine`, `${fmtH(p.vocal)} de vocal · ${p.messages} messages`] },
        { icon: '🎯', title: 'Palier', lines: p.next ? [`Palier actuel : **${p.tier || 'aucun'}** → palier **${p.next}**`, `${p.monthScore} / ${p.need} sur 30 jours ${p.bar(p.monthScore, p.need)}`] : ['🏅 Tu es au palier maximum, respect !'] },
        { icon: '💎', title: 'Déjà gagné', lines: [`${p.weeksValidated} semaine(s) validée(s) · **${pts(p.pointsEarned)} pts** K13 Loyalty`, p.linked === false ? 'Lie ton Discord sur K13 Loyalty pour toucher tes points 👇' : null] },
        ...(jersey?.live() ? [{ icon: '👕', title: 'Ton maillot', lines: [p.owns ? 'Tu portes les couleurs K13, merci 💙' : config.render('jersey.me', { points: pts(Number(process.env.JERSEY_REWARD_POINTS) || 20000) }), p.owns ? null : jersey.progressLine() || null] }] : []),
      ],
      footer: 'K13 Esport · score = vocal + messages sur le Discord',
    });
  }

  async function weekly() {
    const s = S(), out = [];
    for (const gameId of ['fortnite', 'brawlstars']) {
      const g = grinders.game(gameId);
      if (!g.role) continue;
      // Semaines validées : points, série, petit MP de félicitations
      const v = await grinders.validateWeek(gameId).catch(e => { console.warn('[Communauté] semaine grind :', e.message); return null; });
      for (const x of v?.validated || []) {
        const content = config.render('grinder.week.dm', {
          jeu: g.label, score: x.score,
          points: x.points ? `+${x.points.toLocaleString('fr-FR')} pts sur K13 Loyalty${x.bonus ? ` (dont ${x.bonus.toLocaleString('fr-FR')} de bonus pour ta série)` : ''} 💎` : 'Lie ton Discord sur K13 Loyalty pour toucher tes points chaque semaine 💡',
          serie: x.streak > 1 ? `🔥 ${x.streak} semaines d'affilée, continue !` : '',
        }).replace(/\n+$/, '');
        const owns = !jersey?.live() || await jersey.owns(x.id);
        await guild.dm(x.id, { content: owns ? content : `${content}\n\n${config.render('jersey.week', { points: (Number(process.env.JERSEY_REWARD_POINTS) || 20000).toLocaleString('fr-FR') })}`, components: [owns ? meButton(gameId) : withJersey(meButton(gameId), 'semaine-validee')] }).catch(() => {});
      }
      if (s.channels.grindLeaderboard) await guild.send(gameId === 'fortnite' ? s.channels.grindLeaderboard : (s.channels.grindLeaderboardBrawl || s.channels.grindLeaderboard), await leaderboard(gameId, v)).catch(e => console.warn('[Communauté] classement :', e.message));
      if (s.channels.grindReport) {
        const { rows, embeds } = await reportEmbeds(gameId, 7);
        const files = await chartFile(rows, `Score des grinders ${g.label} (7 jours)`);
        if (!files.length) embeds[0].setImage(null);
        await guild.send(s.channels.grindReport, { embeds, files, allowedMentions: { parse: [] } }).catch(e => console.warn('[Communauté] rapport :', e.message));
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
        embeds: [k13Embed({ color: COLORS.gold, title: `⬆️ Palier ${p.next} proposé · ${GAMES[gameId]}`, intro: `<@${p.id}> mérite peut-être le **${p.label}**.`, sections: [{ icon: '📈', title: '30 derniers jours', lines: [`Score : **${p.score}** (seuil ${p.need})`, `Vocal : ${fmtH(p.vocal)} · Messages : ${p.messages}`] }] })],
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
        // Relance automatique (réglable) ; sinon bouton pour le staff
        const auto = s.grind.autoNudge && await guild.dm(m.id, { content: grinders.inactiveDm(m.id, gameId, m.days), components: [meButton(gameId)] }).then(() => true).catch(() => false);
        await guild.send(s.channels.logs, {
          embeds: [k13Embed({ color: COLORS.grey, title: `💤 Grinder ${GAMES[gameId]} inactif`, intro: `<@${m.id}> n'a rien fait sur le Discord depuis **${m.days} jours**.`, sections: [{ icon: '🔎', title: 'Détail', lines: [`Dernière activité : ${fmtDay(m.last)}`, 'Aucune absence déclarée', auto ? '📩 Relancé automatiquement en MP' : null] }] })],
          components: auto ? [] : [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`k13c:nudge:${gameId}:${m.id}:${m.days}`).setLabel('Relancer en MP').setEmoji('📩').setStyle(ButtonStyle.Primary))],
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
    const e = k13Embed({ title: `📊 Statistiques du serveur · ${days} derniers jours`, footer: 'K13 Esport · détail et graphiques : admin → Communauté' })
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
        { name: '🎯 Nouveaux qui postulent', value: `${st.welcome.applied} / ${st.welcome.quests} (« plus tard » : ${st.welcome.later})`, inline: true },
        { name: '🎫 Tickets', value: `${st.tickets.created} créés · ${st.tickets.open} ouverts${st.tickets.avgFirstResponseHours != null ? ` · 1re réponse ${st.tickets.avgFirstResponseHours} h` : ''}`, inline: true },
      );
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
    // /grind moi : ouvert à tous les grinders
    if (name === 'grind' && i.options.getSubcommand() === 'moi') return showMe(i, i.options.getString('jeu'));
    if (await deny(i, name)) return true;

    if (name === 'grinder') {
      const user = i.options.getUser('user'), gameId = i.options.getString('jeu'), lang = i.options.getString('langue') || 'fr';
      const r = await grinders.accept({ memberId: user.id, gameId, lang, channelId: i.channelId, guildId });
      await i.reply({ content: `✅ ${user.tag || user.username} validé grinder ${r.game.label}.`, flags: EPH });
      await i.channel.send(r.welcomePayload || { content: r.welcome, allowedMentions: { users: [user.id] } });
      await guild.dm(user.id, r.dmPayload || { content: r.dm }).catch(() => {});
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
        await guild.dm(u.id, { content: r.dm, ...(await grinders.push(u.id, 'palier')) }).catch(() => {});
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

  async function openApplyModal(i, gameId, lang, fromCard = false) {
    const err = await applications.canApply(i.user.id, gameId, lang);
    if (err) { await i.reply({ content: err, flags: EPH }); return true; }
    const en = lang === 'en';
    const modal = new ModalBuilder().setCustomId(`k13c:applyform:${gameId}:${en ? 'en' : 'fr'}${fromCard ? ':card' : ''}`).setTitle(en ? `${GAMES[gameId]} grinder application` : `Candidature grinder ${GAMES[gameId]}`).addComponents(
      input('epic', gameId === 'fortnite' ? (en ? 'Epic username' : 'Pseudo Epic') : (en ? 'Brawl Stars username' : 'Pseudo Brawl Stars'), TextInputStyle.Short, { max: 60 }),
      input('tracker', gameId === 'fortnite' ? (en ? 'Fortnite Tracker link' : 'Lien Fortnite Tracker') : (en ? 'Profile link (Brawlify…)' : 'Lien du profil (Brawlify…)'), TextInputStyle.Short, { max: 300, placeholder: 'https://fortnitetracker.com/profile/…' }),
      input('level', gameId === 'fortnite' ? (en ? 'PR / earnings / best result' : 'PR / earnings / meilleur résultat') : (en ? 'Trophies / rank' : 'Trophées / rang'), TextInputStyle.Short, { max: 200 }),
      input('dispo', en ? 'Your availability' : 'Tes disponibilités', TextInputStyle.Short, { max: 200, placeholder: en ? 'Weeknights, weekends…' : 'Soirs de semaine, week-end…' }),
      input('motivation', en ? 'Why K13? (optional)' : 'Pourquoi K13 ? (optionnel)', TextInputStyle.Paragraph, { required: false, max: 1000 }));
    await i.showModal(modal);
    return true;
  }

  async function showMe(i, gameId) {
    const s = S();
    const m = await guild.member(i.user.id);
    const game = gameId || (m?.roles.has(s.roles.grinderBrawl) && !m?.roles.has(s.roles.grinderFortnite) ? 'brawlstars' : 'fortnite');
    const e = await meEmbed(i.user.id, game);
    const extra = e ? await grinders.push(i.user.id, 'progression') : { components: [] };
    await i.reply({ embeds: e ? [e] : undefined, components: extra.components, content: e ? undefined : `Tu n'es pas grinder ${GAMES[game]} (pour l'instant 😉).`, flags: EPH });
    return true;
  }

  async function onComponent(i) {
    const id = i.customId || '';
    if (!id.startsWith('k13c:')) return false;
    const [, kind, a, b, c, d] = id.split(':');

    // Anciens boutons « parcours » (messages postés avant la nouvelle carte)
    if (kind === 'me') return showMe(i, a);
    if (kind === 'path') {
      await i.reply({ content: config.render(`welcome.path.${['fortnite', 'brawlstars', 'fan'].includes(a) ? a : 'fan'}`, { membre: `<@${i.user.id}>` }), flags: EPH });
      return true;
    }
    // Carte du fil de bienvenue : boutons propres au nouveau membre, la carte se met à jour (pas d'éphémère)
    if (kind === 'wl') {
      const owner = a === 'apply' ? c : b;
      if (owner !== i.user.id) { await i.reply({ content: '👋 Cette carte appartient à un autre membre.', flags: EPH }); return true; }
      if (a === 'apply') return openApplyModal(i, b, store.quest(i.user.id)?.lang || 'fr', true);
      const r = await welcome.button(i.user.id, a);
      if (!r) { await i.reply({ content: 'Carte introuvable.', flags: EPH }); return true; }
      await i.update(r.payload);
      return true;
    }
    if (kind === 'apply' && i.isButton()) return openApplyModal(i, a, /^en/.test(i.locale || 'fr') ? 'en' : 'fr');
    if (kind === 'applyform' && i.isModalSubmit()) {
      // Depuis la carte de bienvenue : la carte se met à jour et la confirmation reste dans le fil (pas d'éphémère)
      const fromCard = c === 'card' && !!i.message;
      if (fromCard) await i.deferUpdate(); else await i.deferReply({ flags: EPH });
      const f = k => i.fields.getTextInputValue(k) || '';
      const tagOk = await guild.hasServerTag(i.user.id);
      let r;
      try {
        r = await applications.submit({ discordId: i.user.id, username: i.user.username, gameId: a, lang: b, tagOk, fields: { epic: f('epic'), tracker: f('tracker'), level: f('level'), dispo: f('dispo'), motivation: f('motivation') } });
      } catch (e) {
        if (!e.user) throw e;
        if (fromCard) await i.followUp({ content: e.message, flags: EPH }); else await i.editReply(e.message);
        return true;
      }
      const text = config.render(b === 'en' ? 'apply.received.en' : 'apply.received', { salon: r.channel ? `<#${r.channel.id}>` : (b === 'en' ? '(the staff will DM you)' : '(le staff te contacte en MP)') });
      if (fromCard) {
        await welcome.onApplied(i.user.id, a);
        await i.channel?.send({ content: text, allowedMentions: { parse: [] } }).catch(() => {});
      } else await i.editReply(text);
      return true;
    }
    if (kind === 'app' && a === 'tag') {
      const app = store.application(+b);
      if (!app) { await i.reply({ content: '❌ Candidature introuvable.', flags: EPH }); return true; }
      const staff = isManager(i);
      if (!staff && i.user.id !== app.discord_id) { await i.reply({ content: '⛔ Ce bouton est pour le candidat.', flags: EPH }); return true; }
      if (app.status !== 'pending' || app.tag_ok === 1) { await i.update(applications.tagDone()).catch(() => {}); return true; }
      await i.deferUpdate();
      const r = await applications.checkTag(app.id, { by: staff && i.user.id !== app.discord_id ? by(i) : null });
      if (r.ok) await i.editReply(applications.tagDone(staff && i.user.id !== app.discord_id ? by(i) : null)).catch(() => {});
      else await i.followUp({ content: config.text('apply.tag.notyet'), flags: EPH });
      return true;
    }
    if (kind === 'app') {
      if (!isManager(i)) { await i.reply({ content: '⛔ Réservé aux managers grind.', flags: EPH }); return true; }
      const current = store.application(+b);
      if (!current) { await i.reply({ content: '❌ Candidature introuvable.', flags: EPH }); return true; }
      // Fiche périmée (déjà traitée ailleurs) : on la remet à jour au lieu d'afficher une erreur
      const stale = ['accept', 'refuse', 'codeok', 'codeko'].includes(a) && current.status !== 'pending';
      if (stale) {
        await i.update(applications.card(current)).catch(() => {});
        await i.followUp({ content: `ℹ️ Cette candidature a déjà été traitée (${{ accepted: 'acceptée', refused: 'refusée', cancelled: 'annulée' }[current.status] || current.status}${current.decided_by ? ` par ${current.decided_by}` : ''}). La fiche est à jour.`, flags: EPH });
        return true;
      }
      if (a === 'refuse') {
        await i.showModal(new ModalBuilder().setCustomId(`k13c:refuseform:${b}`).setTitle(`Refuser la candidature n°${b}`)
          .addComponents(input('reason', 'Raison (envoyée au candidat)', TextInputStyle.Paragraph, { max: 500, placeholder: 'Ex. niveau encore un peu juste, reviens après la prochaine saison !' })));
        return true;
      }
      await i.deferUpdate();
      try {
        const app = a === 'accept' ? await applications.accept(+b, { by: by(i), guildId }) : a === 'waive' ? await applications.waive(+b, { by: by(i) })
          : a === 'codeok' ? await applications.setCode(+b, true, { by: by(i) }) : a === 'codeko' ? await applications.setCode(+b, false, { by: by(i) }) : await applications.close(+b);
        if (a !== 'close' || i.channelId !== app.channel_id) await i.editReply(applications.card(app)).catch(() => {});
        if (a === 'waive') await i.followUp({ content: `⏩ Délai levé : <@${app.discord_id}> peut repostuler tout de suite (MP envoyé).`, flags: EPH, allowedMentions: { parse: [] } });
      } catch (e) {
        if (!e.user) throw e;
        const now = store.application(+b);
        if (now) await i.editReply(applications.card(now)).catch(() => {});
        await i.followUp({ content: `ℹ️ ${e.message}`, flags: EPH });
      }
      return true;
    }
    if (kind === 'refuseform' && i.isModalSubmit()) {
      if (!isManager(i)) { await i.reply({ content: '⛔ Réservé aux managers grind.', flags: EPH }); return true; }
      try {
        const app = await applications.refuse(+a, { by: by(i), reason: i.fields.getTextInputValue('reason') });
        if (i.message) await i.update(applications.card(app)); else await i.reply({ content: '✅ Candidature refusée.', flags: EPH });
      } catch (e) {
        if (!e.user) throw e;
        const cur = store.application(+a);
        if (i.message && cur) await i.update(applications.card(cur)).catch(() => {});
        const msg = { content: `ℹ️ ${e.message}`, flags: EPH };
        if (i.replied || i.deferred) await i.followUp(msg); else await i.reply(msg);
      }
      return true;
    }
    if (kind === 'tier') {
      if (!isManager(i)) { await i.reply({ content: '⛔ Réservé aux managers grind.', flags: EPH }); return true; }
      if (a === 'promote') {
        const r = await grinders.promote(c, b, +d);
        await guild.dm(c, { content: r.dm, ...(await grinders.push(c, 'palier')) }).catch(() => {});
        await i.update({ embeds: i.message.embeds, content: `✅ Palier validé par ${by(i)}.`, components: [] });
      } else await i.update({ embeds: i.message.embeds, content: `⏸️ Pas encore (${by(i)}).`, components: [] });
      return true;
    }
    if (kind === 'nudge') {
      if (!isManager(i)) { await i.reply({ content: '⛔ Réservé aux managers grind.', flags: EPH }); return true; }
      try { await guild.dm(b, { content: grinders.inactiveDm(b, a, c), components: [meButton(a)] }); await i.update({ embeds: i.message.embeds, content: `📩 Relancé par ${by(i)}.`, components: [] }); } catch { await i.reply({ content: '❌ MP impossible (MP fermés).', flags: EPH }); }
      return true;
    }
    if (kind === 'prono') {
      try {
        const r = await pronos.vote(+a, i.user.id, b);
        await i.update({ embeds: r.embeds, components: r.components });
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
        const embed = i.message?.embeds?.[0] ? EmbedBuilder.from(i.message.embeds[0]).setColor(COLORS.green).addFields({ name: `↩️ Réponse de ${by(i)}`, value: content.slice(0, 1000).split('\n').map(l => `> ${l}`).join('\n') }) : null;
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
    const embed = k13Embed({
      color: COLORS.blue, title: '📩 MP reçu par le bot',
      author: { name: message.author.tag || message.author.username, iconURL: message.author.displayAvatarURL?.() || undefined },
      intro: `${(message.content || '*message vide (image, sticker…)*').slice(0, 3000).split('\n').map(l => `> ${l}`).join('\n')}`,
      sections: [{ icon: '👤', title: 'Expéditeur', lines: [`<@${message.author.id}> · \`${message.author.id}\``] }, files.length ? { icon: '📎', title: 'Pièces jointes', lines: files } : null],
      timestamp: true,
    });
    await guild.send(s.channels.logs, {
      content: s.logs.pingRoles && s.roles.staff ? `<@&${s.roles.staff}>` : undefined, embeds: [embed],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`k13c:dm:reply:${message.author.id}`).setLabel('Répondre').setEmoji('↩️').setStyle(ButtonStyle.Primary))],
      allowedMentions: { parse: [], roles: s.logs.pingRoles && s.roles.staff ? [s.roles.staff] : [] },
    }).catch(e => console.warn('[Communauté] relais MP :', e.message));
  }

  async function logJoinLeave(type, member, lines = []) {
    const s = S();
    if (!s.channels.logs) return;
    const e = k13Embed({
      color: type === 'join' ? COLORS.green : COLORS.red, title: type === 'join' ? '🟢 Nouveau membre' : '🔴 Départ',
      intro: `<@${member.id}> · **${member.tag}** ${type === 'join' ? 'a rejoint' : 'a quitté'} le serveur`,
      sections: lines.length ? [{ icon: type === 'join' ? '🔎' : '📉', title: 'Infos', lines }] : [], thumbnail: member.avatar || undefined, timestamp: true,
    });
    await guild.send(s.channels.logs, { embeds: [e], allowedMentions: { parse: [] } }).catch(() => {});
  }

  return { COMMANDS, meEmbed, onCommand, onComponent, onDirectMessage, logJoinLeave, weekly, inactiveAlerts, statsPayload, leaderboard, allowed };
}

module.exports = { createDiscordCommunity, COMMANDS };
