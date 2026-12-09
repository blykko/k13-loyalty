'use strict';
/**
 * Candidatures grinder : panneau avec un bouton par jeu → formulaire → salon privé avec le candidat et les
 * managers (capture du code créateur) + fiche dans le salon staff avec les boutons Accepter / Refuser.
 * Le tag de serveur K13 est vérifié automatiquement. Les tickets grind (les nôtres et ceux de l'ancien bot
 * de tickets) sans réponse du staff sont relancés.
 */
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const { GAMES } = require('./defaults');

const D = 86400e3;
const iso = d => new Date(d).toISOString();
const clip = (s, n) => String(s || '').trim().slice(0, n);

function createApplications({ store, config, guild, grinders, now = () => new Date() }) {
  const S = () => config.settings();
  const categoryFor = g => (g === 'brawlstars' ? S().categories.grindBrawl : S().categories.grindFortnite);

  function panel() {
    return {
      embeds: [new EmbedBuilder().setColor(0x45E0D2).setTitle(config.text('apply.panel.title')).setDescription(config.text('apply.panel.body'))],
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('k13c:apply:fortnite').setLabel('Postuler Fortnite').setEmoji('🎮').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId('k13c:apply:brawlstars').setLabel('Postuler Brawl Stars').setEmoji('⭐').setStyle(ButtonStyle.Primary))],
    };
  }

  function card(app) {
    const status = { pending: '⏳ En attente', accepted: '✅ Acceptée', refused: '❌ Refusée', cancelled: '🚫 Annulée' }[app.status];
    const e = new EmbedBuilder()
      .setColor({ pending: 0xD97706, accepted: 0x059669, refused: 0xDC2626 }[app.status] || 0x6B7280)
      .setTitle(`Candidature grinder ${GAMES[app.game]} #${app.id}`)
      .addFields(
        { name: 'Membre', value: `<@${app.discord_id}>`, inline: true },
        { name: 'Langue', value: app.lang.toUpperCase(), inline: true },
        { name: 'Tag K13', value: app.tag_ok ? '✅ vérifié' : app.tag_ok === 0 ? '❌ absent' : '❔ inconnu', inline: true },
        { name: 'Pseudo en jeu', value: clip(app.epic, 100) || '—', inline: true },
        { name: 'Niveau', value: clip(app.level, 200) || '—', inline: true },
        { name: 'Dispos', value: clip(app.dispo, 200) || '—', inline: true },
        { name: 'Tracker', value: clip(app.tracker, 300) || '—' },
      )
      .setFooter({ text: `${status}${app.decided_by ? ` par ${app.decided_by}` : ''}` })
      .setTimestamp(new Date(app.created_at));
    if (app.motivation) e.addFields({ name: 'Motivation', value: clip(app.motivation, 1000) });
    if (app.reason) e.addFields({ name: 'Raison du refus', value: clip(app.reason, 500) });
    if (app.status === 'refused') e.addFields({ name: 'Nouvelle candidature', value: app.waived ? '✅ possible tout de suite (délai levé)' : `après ${S().applications.retryDays} jours (ou délai levé par un manager)` });
    if (app.channel_id) e.addFields({ name: 'Salon', value: `<#${app.channel_id}>` });
    const components = app.status === 'pending' ? [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`k13c:app:accept:${app.id}`).setLabel('Accepter').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`k13c:app:refuse:${app.id}`).setLabel('Refuser').setEmoji('✖️').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`k13c:app:close:${app.id}`).setLabel('Fermer le salon').setEmoji('🗑️').setStyle(ButtonStyle.Secondary))]
      : [new ActionRowBuilder().addComponents(
        ...(app.status === 'refused' && !app.waived ? [new ButtonBuilder().setCustomId(`k13c:app:waive:${app.id}`).setLabel('Lever le délai').setEmoji('⏩').setStyle(ButtonStyle.Primary)] : []),
        new ButtonBuilder().setCustomId(`k13c:app:close:${app.id}`).setLabel('Fermer le salon').setEmoji('🗑️').setStyle(ButtonStyle.Secondary))];
    return { embeds: [e], components };
  }

  async function refreshCards(app) {
    const s = S();
    const payload = card(app);
    if (app.review_message_id && s.channels.grindApplications) await guild.editMessage(s.channels.grindApplications, app.review_message_id, payload).catch(() => {});
  }

  return {
    panel, card,

    // Peut-il postuler ? Renvoie un message d'erreur ou null
    async canApply(discordId, gameId) {
      const s = S();
      if (!s.applications.enabled) return 'Les candidatures sont fermées pour le moment.';
      const g = grinders.game(gameId);
      const m = await guild.member(discordId);
      if (m?.roles.has(g.role)) return `Tu es déjà grinder ${g.label} 😉`;
      const pending = store.pendingApplicationOf(discordId);
      if (pending) return `Tu as déjà une candidature en cours${pending.channel_id ? ` : <#${pending.channel_id}>` : ''}.`;
      const refused = store.lastRefusalOf(discordId);
      if (refused && now() - new Date(refused.decided_at) < s.applications.retryDays * D) {
        const next = new Date(+new Date(refused.decided_at) + s.applications.retryDays * D);
        return `Ta dernière candidature a été refusée : tu pourras retenter à partir du ${next.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}.`;
      }
      return null;
    },

    // Formulaire envoyé : enregistrement, salon privé, fiche staff
    async submit({ discordId, username, gameId, lang, fields, tagOk }) {
      const s = S();
      const g = grinders.game(gameId);
      const id = store.addApplication({ discord_id: discordId, game: g.id, lang, epic: clip(fields.epic, 100), tracker: clip(fields.tracker, 300), level: clip(fields.level, 200), dispo: clip(fields.dispo, 200), motivation: clip(fields.motivation, 1000), tag_ok: tagOk, created_at: iso(now()) });
      const allow = [s.roles.grindManager].filter(Boolean);
      const name = `grind-${String(username || discordId).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20) || discordId}`;
      const channel = await guild.createPrivateChannel({ name, parentId: categoryFor(g.id) || null, memberId: discordId, roleIds: allow }).catch(e => { console.warn('[Communauté] salon de candidature :', e.message); return null; });
      if (channel) {
        store.setApplication(id, { channel_id: channel.id });
        store.addTicket({ channel_id: channel.id, category: g.id === 'brawlstars' ? 'grindBrawl' : 'grindFortnite', opener_id: discordId, created_at: iso(now()) });
        const tag = config.text(tagOk ? 'apply.tag.ok' : 'apply.tag.missing');
        await guild.send(channel.id, { content: config.render('apply.ticket.intro', { membre: `<@${discordId}>`, jeu: g.label, tag }), allowedMentions: { users: [discordId] } }).catch(() => {});
        await guild.send(channel.id, card(store.application(id))).catch(() => {});
      }
      if (s.channels.grindApplications) {
        const ping = s.logs.pingRoles && s.roles.grindManager;
        const msg = await guild.send(s.channels.grindApplications, { content: ping ? `<@&${s.roles.grindManager}>` : undefined, ...card(store.application(id)), allowedMentions: { parse: [], roles: ping ? [s.roles.grindManager] : [] } }).catch(() => null);
        if (msg) store.setApplication(id, { review_message_id: msg.id });
      }
      return { app: store.application(id), channel };
    },

    async accept(appId, { by, guildId }) {
      const app = store.application(appId);
      if (!app) throw new Error('Candidature introuvable.');
      if (app.status !== 'pending') throw new Error(`Candidature déjà traitée (${app.status}).`);
      const r = await grinders.accept({ memberId: app.discord_id, gameId: app.game, lang: app.lang, channelId: app.channel_id, guildId });
      store.setApplication(app.id, { status: 'accepted', decided_by: by, decided_at: iso(now()) });
      if (app.channel_id && !store.ticket(app.channel_id)?.first_staff_at) store.setTicket(app.channel_id, { first_staff_at: iso(now()) });
      if (app.channel_id) await guild.send(app.channel_id, { content: r.welcome, allowedMentions: { users: [app.discord_id] } }).catch(() => {});
      await guild.dm(app.discord_id, { content: r.dm }).catch(() => {});
      await refreshCards(store.application(app.id));
      return store.application(app.id);
    },

    async refuse(appId, { by, reason }) {
      const app = store.application(appId);
      if (!app) throw new Error('Candidature introuvable.');
      if (app.status !== 'pending') throw new Error(`Candidature déjà traitée (${app.status}).`);
      store.setApplication(app.id, { status: 'refused', decided_by: by, reason: clip(reason, 500) || null, decided_at: iso(now()) });
      if (app.channel_id && !store.ticket(app.channel_id)?.first_staff_at) store.setTicket(app.channel_id, { first_staff_at: iso(now()) });
      const member = await guild.member(app.discord_id);
      const text = config.render('apply.refused.dm', { membre: member?.name || '', jeu: GAMES[app.game], raison: clip(reason, 500) || '—', jours: S().applications.retryDays });
      await guild.dm(app.discord_id, { content: text }).catch(() => {});
      if (app.channel_id) await guild.send(app.channel_id, { content: text }).catch(() => {});
      await refreshCards(store.application(app.id));
      return store.application(app.id);
    },

    // Lève le délai avant une nouvelle candidature après un refus
    async waive(appId, { by } = {}) {
      const app = store.application(appId);
      if (!app) throw new Error('Candidature introuvable.');
      if (app.status !== 'refused') throw new Error('Seule une candidature refusée a un délai.');
      store.setApplication(app.id, { waived: 1 });
      await guild.dm(app.discord_id, { content: app.lang === 'en' ? `⏩ Good news: you can apply again as a ${GAMES[app.game]} grinder right now!` : `⏩ Bonne nouvelle : tu peux de nouveau postuler grinder ${GAMES[app.game]} dès maintenant !` }).catch(() => {});
      console.log(`[Communauté] Délai levé pour la candidature #${app.id}${by ? ` par ${by}` : ''}`);
      await refreshCards(store.application(app.id));
      return store.application(app.id);
    },

    async close(appId) {
      const app = store.application(appId);
      if (!app) throw new Error('Candidature introuvable.');
      if (app.status === 'pending') store.setApplication(app.id, { status: 'cancelled', decided_at: iso(now()) });
      if (app.channel_id) {
        await guild.deleteChannel(app.channel_id).catch(() => {});
        store.setTicket(app.channel_id, { closed_at: iso(now()) });
      }
      await refreshCards(store.application(app.id));
      return store.application(app.id);
    },

    // ── Suivi des tickets grind (ceux du bot de tickets compris) ────────────
    categoryKey(parentId) {
      const c = S().categories;
      return Object.keys(c).find(k => c[k] && c[k] === parentId) || null;
    },
    onChannelCreate({ id, parentId }) {
      const key = this.categoryKey(parentId);
      if (key) store.addTicket({ channel_id: id, category: key, created_at: iso(now()) });
      return key;
    },
    onChannelDelete(id) { if (store.ticket(id)) store.setTicket(id, { closed_at: iso(now()) }); },
    // Message dans un ticket : première réponse du staff, ou auteur du ticket
    onTicketMessage(channelId, authorId, isStaff) {
      const t = store.ticket(channelId);
      if (!t || t.closed_at) return;
      if (isStaff && !t.first_staff_at) store.setTicket(channelId, { first_staff_at: iso(now()) });
      else if (!isStaff && !t.opener_id) store.setTicket(channelId, { opener_id: authorId });
    },
    // Tickets grind ouverts sans réponse du staff depuis X heures (une relance par jour et par ticket)
    async remind() {
      const s = S(), hours = s.applications.ticketReminderHours;
      if (!hours || !s.channels.logs) return 0;
      const late = store.openTickets().filter(t => /^grind/.test(t.category || '') && !t.first_staff_at
        && now() - new Date(t.created_at) >= hours * 3600e3 && (!t.reminded_at || now() - new Date(t.reminded_at) >= D));
      if (!late.length) return 0;
      const list = late.map(t => `• <#${t.channel_id}> (${Math.floor((now() - new Date(t.created_at)) / 3600e3)} h)${t.opener_id ? ` — <@${t.opener_id}>` : ''}`).join('\n');
      const ping = s.logs.pingRoles && s.roles.grindManager;
      const content = `${ping ? `<@&${s.roles.grindManager}> ` : ''}${config.render('apply.reminder', { nombre: late.length, heures: hours, liste: list })}`;
      await guild.send(s.channels.logs, { content: content.slice(0, 1990), allowedMentions: { parse: [], roles: ping ? [s.roles.grindManager] : [] } });
      for (const t of late) store.setTicket(t.channel_id, { reminded_at: iso(now()) });
      return late.length;
    },
  };
}

module.exports = { createApplications };
