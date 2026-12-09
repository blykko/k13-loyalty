'use strict';
/**
 * Candidatures grinder : panneau avec un bouton par jeu → formulaire → salon privé avec le candidat et les
 * managers (capture du code créateur) + fiche dans le salon staff avec Accepter / Refuser / Lever le délai.
 * Le tag de serveur K13 est vérifié automatiquement. Les deux fiches (salon staff et salon privé) et la carte
 * de bienvenue du candidat restent synchronisées. Les tickets grind sans réponse du staff sont relancés.
 */
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { SETTINGS } = require('./defaults');
const { GAMES } = require('./defaults');
const { k13Embed, COLORS } = require('./embeds');

const D = 86400e3;
const iso = d => new Date(d).toISOString();
const clip = (s, n) => String(s || '').trim().slice(0, n);
const frDate = d => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric' });
const link = s => (/^https?:\/\/\S+$/.test(String(s || '').trim()) ? `[${clip(s, 60)}](${clip(s, 300)})` : clip(s, 200) || '—');

class AppError extends Error { constructor(m) { super(m); this.user = true; } }

function createApplications({ store, config, guild, grinders, onChange = async () => {}, readCode = null, now = () => new Date() }) {
  const S = () => config.settings();
  // Le code créateur est une condition (Fortnite) : à valider avant d'accepter
  const needsCode = app => app.game === 'fortnite' && S().applications.requireCode;
  const codeLine = app => {
    const code = S().applications.creatorCode;
    if (app.game !== 'fortnite') return null;
    if (app.code_ok === 1) return `Code créateur ${code} : ✅ ${app.code_by === 'auto' ? 'repéré automatiquement sur la capture' : `validé par ${app.code_by}`}`;
    if (app.code_ok === 0) return `Code créateur ${code} : ❌ pas bon (${app.code_by})`;
    return `Code créateur ${code} : ⏳ ${app.code_note || `en attente de la capture${app.channel_id ? ` dans <#${app.channel_id}>` : ''}`}`;
  };
  const tagAsk = id => ({ content: config.text('apply.tag.missing'), allowedMentions: { parse: [] },
    components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`k13c:app:tag:${id}`).setLabel("J'ai mis le tag").setEmoji('🏷️').setStyle(ButtonStyle.Primary))] });
  // Catégorie du salon de candidature (si le réglage a été vidé, on reprend celle par défaut)
  const categoryFor = g => { const k = g === 'brawlstars' ? 'grindBrawl' : 'grindFortnite'; return S().categories[k] || SETTINGS.categories[k] || null; };

  function panel() {
    return {
      embeds: [k13Embed({ title: config.text('apply.panel.title'), intro: config.text('apply.panel.body') })],
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('k13c:apply:fortnite').setLabel('Postuler Fortnite').setEmoji('🎮').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('k13c:apply:brawlstars').setLabel('Postuler Brawl Stars').setEmoji('⭐').setStyle(ButtonStyle.Success))],
    };
  }

  // Où en est ce membre pour ce jeu ? can | grinder | pending | cooldown | closed
  async function state(discordId, gameId) {
    const s = S(), g = grinders.game(gameId);
    if (!s.applications.enabled) return { state: 'closed' };
    const m = await guild.member(discordId);
    if (m && g.role && m.roles.has(g.role)) return { state: 'grinder' };
    const pending = store.pendingApplicationOf(discordId);
    if (pending) return { state: 'pending', app: pending };
    const refused = store.lastRefusalOf(discordId, gameId);
    if (refused && !refused.waived && now() - new Date(refused.decided_at) < s.applications.retryDays * D) {
      return { state: 'cooldown', app: refused, until: new Date(+new Date(refused.decided_at) + s.applications.retryDays * D) };
    }
    return { state: 'can' };
  }

  function card(app) {
    const s = S(), game = GAMES[app.game];
    const statusLine = {
      pending: '⏳ **En attente** d\'un manager',
      accepted: `✅ **Acceptée** par ${app.decided_by || '—'}`,
      refused: `❌ **Refusée** par ${app.decided_by || '—'}${app.reason ? ` : *${clip(app.reason, 300)}*` : ''}`,
      cancelled: '🚫 **Annulée** (salon fermé)',
    }[app.status] || app.status;
    const next = app.status !== 'refused' ? null : app.waived ? '⏩ Délai levé : peut repostuler tout de suite'
      : `🗓️ Peut repostuler le ${frDate(+new Date(app.decided_at) + s.applications.retryDays * D)} (ou délai levé par un manager)`;
    const e = k13Embed({
      color: { pending: COLORS.amber, accepted: COLORS.green, refused: COLORS.red }[app.status] || COLORS.grey,
      title: `🎯 Candidature grinder ${game} · n°${app.id}`,
      intro: `<@${app.discord_id}> veut rejoindre les **K13 Grinders | ${game}** ${app.lang === 'en' ? '🇬🇧' : '🇫🇷'}`,
      sections: [
        { icon: '👤', title: 'Profil', lines: [`Pseudo en jeu : **${clip(app.epic, 60) || '—'}**`, `Tracker : ${link(app.tracker)}`, `Niveau : ${clip(app.level, 200) || '—'}`, `Dispos : ${clip(app.dispo, 200) || '—'}`] },
        { icon: '📋', title: 'Conditions', lines: [`Tag K13 : ${app.tag_ok ? '✅ vérifié' : '⏳ pas encore sur son profil (demandé dans le salon)'}`, codeLine(app)] },
        app.motivation ? { icon: '💬', title: 'Motivation', text: `> ${clip(app.motivation, 900).replace(/\n+/g, '\n> ')}` } : null,
        { icon: '📌', title: 'Statut', lines: [statusLine, next].filter(Boolean) },
      ],
      footer: `K13 Esport · candidature du ${frDate(app.created_at)}`,
    });
    const btn = (id, label, emoji, style) => new ButtonBuilder().setCustomId(`k13c:app:${id}:${app.id}`).setLabel(label).setEmoji(emoji).setStyle(style);
    const blocked = app.status === 'pending' && needsCode(app) && app.code_ok !== 1;
    const row = app.status === 'pending'
      ? [btn('accept', blocked ? 'Accepter (code à valider)' : 'Accepter', '✅', ButtonStyle.Success).setDisabled(blocked), btn('refuse', 'Refuser', '✖️', ButtonStyle.Danger),
        ...(app.game === 'fortnite' ? [app.code_ok === 1 ? btn('codeko', 'Code pas bon', '🚫', ButtonStyle.Secondary) : btn('codeok', 'Code OK', '🧾', ButtonStyle.Primary)] : [])]
      : app.status === 'refused' && !app.waived ? [btn('waive', 'Lever le délai', '⏩', ButtonStyle.Primary)] : [];
    if (app.channel_id && app.status !== 'cancelled') row.push(btn('close', 'Fermer le salon', '🗑️', ButtonStyle.Secondary));
    return { embeds: [e], components: row.length ? [new ActionRowBuilder().addComponents(row)] : [], allowedMentions: { parse: [] } };
  }

  // Met à jour les deux fiches (staff + salon privé) et prévient la carte de bienvenue
  async function sync(app) {
    const s = S(), payload = card(app);
    if (app.review_message_id && s.channels.grindApplications) await guild.editMessage(s.channels.grindApplications, app.review_message_id, payload).catch(() => {});
    if (app.ticket_message_id && app.channel_id && app.status !== 'cancelled') await guild.editMessage(app.channel_id, app.ticket_message_id, payload).catch(() => {});
    await onChange(app.discord_id).catch(() => {});
  }
  const get = id => {
    const app = store.application(id);
    if (!app) throw new AppError('Candidature introuvable.');
    return app;
  };
  const markAnswered = app => { if (app.channel_id && !store.ticket(app.channel_id)?.first_staff_at) store.setTicket(app.channel_id, { first_staff_at: iso(now()) }); };

  return {
    panel, card, state, AppError,

    // Peut-il postuler ? Renvoie un message d'erreur (FR ou EN) ou null
    async canApply(discordId, gameId, lang = 'fr') {
      const st = await state(discordId, gameId), en = lang === 'en', g = GAMES[gameId];
      if (st.state === 'can') return null;
      if (st.state === 'closed') return en ? 'Applications are closed for now.' : 'Les candidatures sont fermées pour le moment.';
      if (st.state === 'grinder') return en ? `You're already a ${g} grinder 😉` : `Tu es déjà grinder ${g} 😉`;
      if (st.state === 'pending') return en ? `You already have an application in progress${st.app.channel_id ? `: <#${st.app.channel_id}>` : ''}.` : `Tu as déjà une candidature en cours${st.app.channel_id ? ` : <#${st.app.channel_id}>` : ''}.`;
      return en ? `Your last application was declined: you can apply again on ${frDate(st.until)}.` : `Ta dernière candidature a été refusée : tu pourras retenter à partir du ${frDate(st.until)}.`;
    },

    // Formulaire envoyé : enregistrement, salon privé, fiches
    async submit({ discordId, username, gameId, lang, fields, tagOk }) {
      const s = S();
      const g = grinders.game(gameId);
      const err = await this.canApply(discordId, gameId, lang);
      if (err) throw new AppError(err);
      const id = store.addApplication({ discord_id: discordId, game: g.id, lang, epic: clip(fields.epic, 100), tracker: clip(fields.tracker, 300), level: clip(fields.level, 200), dispo: clip(fields.dispo, 200), motivation: clip(fields.motivation, 1000), tag_ok: tagOk, created_at: iso(now()) });
      const allow = [s.roles.grindManager, ...(s.roles.moderators || [])].filter(Boolean);
      const name = `grind-${String(username || discordId).toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20) || discordId}`;
      const channel = await guild.createPrivateChannel({ name, parentId: categoryFor(g.id) || null, memberId: discordId, roleIds: allow }).catch(e => { console.warn('[Communauté] salon de candidature :', e.message); return null; });
      if (channel) {
        store.setApplication(id, { channel_id: channel.id });
        store.addTicket({ channel_id: channel.id, category: g.id === 'brawlstars' ? 'grindBrawl' : 'grindFortnite', opener_id: discordId, created_at: iso(now()) });
        await guild.send(channel.id, { embeds: [k13Embed({ title: `🎯 Candidature grinder ${g.label}`, intro: config.render('apply.ticket.intro', { membre: `<@${discordId}>`, jeu: g.label }) })], content: `<@${discordId}>`, allowedMentions: { users: [discordId] } }).catch(() => {});
        const t = await guild.send(channel.id, card(store.application(id))).catch(() => null);
        if (t) store.setApplication(id, { ticket_message_id: t.id });
        // Ce qu'il manque, demandé directement dans le chat
        if (tagOk !== true) await guild.send(channel.id, tagAsk(id)).catch(() => {});
        if (g.id === 'fortnite') await guild.send(channel.id, { content: config.render('apply.ask.code', { code: s.applications.creatorCode }), allowedMentions: { parse: [] } }).catch(() => {});
      }
      if (s.channels.grindApplications) {
        const ping = s.logs.pingRoles && s.roles.grindManager;
        const msg = await guild.send(s.channels.grindApplications, { ...card(store.application(id)), content: ping ? `<@&${s.roles.grindManager}>` : undefined, allowedMentions: { parse: [], roles: ping ? [s.roles.grindManager] : [] } }).catch(() => null);
        if (msg) store.setApplication(id, { review_message_id: msg.id });
      }
      await onChange(discordId).catch(() => {});
      return { app: store.application(id), channel };
    },

    async accept(appId, { by, guildId }) {
      const app = get(appId);
      if (app.status !== 'pending') throw new AppError(`Candidature n°${app.id} déjà traitée.`);
      if (needsCode(app) && app.code_ok !== 1) throw new AppError(`Le code créateur ${S().applications.creatorCode} n'est pas encore validé (capture à vérifier).`);
      const r = await grinders.accept({ memberId: app.discord_id, gameId: app.game, lang: app.lang, channelId: app.channel_id, guildId });
      store.setApplication(app.id, { status: 'accepted', decided_by: by, decided_at: iso(now()) });
      markAnswered(app);
      if (app.channel_id) await guild.send(app.channel_id, r.welcomePayload || { content: r.welcome, allowedMentions: { users: [app.discord_id] } }).catch(() => {});
      await guild.dm(app.discord_id, r.dmPayload || { content: r.dm }).catch(() => {});
      await sync(store.application(app.id));
      return store.application(app.id);
    },

    async refuse(appId, { by, reason }) {
      const app = get(appId);
      if (app.status !== 'pending') throw new AppError(`Candidature n°${app.id} déjà traitée.`);
      store.setApplication(app.id, { status: 'refused', decided_by: by, reason: clip(reason, 500) || null, decided_at: iso(now()), waived: 0 });
      markAnswered(app);
      const member = await guild.member(app.discord_id);
      const text = config.render(app.lang === 'en' ? 'apply.refused.dm.en' : 'apply.refused.dm', { membre: member?.name || '', jeu: GAMES[app.game], raison: clip(reason, 500) || '—', jours: S().applications.retryDays });
      await guild.dm(app.discord_id, { content: text }).catch(() => {});
      if (app.channel_id) await guild.send(app.channel_id, { content: text, allowedMentions: { parse: [] } }).catch(() => {});
      await sync(store.application(app.id));
      return store.application(app.id);
    },

    // Lève le délai avant une nouvelle candidature après un refus (sans effet si déjà levé)
    async waive(appId, { by } = {}) {
      const app = get(appId);
      if (app.status !== 'refused') throw new AppError('Seule une candidature refusée a un délai.');
      if (app.waived) { await sync(app); return app; }
      store.setApplication(app.id, { waived: 1 });
      await guild.dm(app.discord_id, { content: config.render(app.lang === 'en' ? 'apply.waived.dm.en' : 'apply.waived.dm', { jeu: GAMES[app.game] }) }).catch(() => {});
      console.log(`[Communauté] Délai levé pour la candidature n°${app.id}${by ? ` par ${by}` : ''}`);
      await sync(store.application(app.id));
      return store.application(app.id);
    },

    // Bouton « J'ai mis le tag » : le candidat → on revérifie son profil ; un manager/modo → validé à la main
    async checkTag(appId, { by = null } = {}) {
      const app = get(appId);
      if (app.status !== 'pending') throw new AppError(`Candidature n°${app.id} déjà traitée.`);
      const ok = by ? true : (await guild.hasServerTag(app.discord_id)) === true;
      if (ok) { store.setApplication(app.id, { tag_ok: 1 }); await sync(store.application(app.id)); }
      return { ok, app: store.application(app.id) };
    },
    tagDone: by => ({ content: `${config.text('apply.tag.ok')}${by ? ` (validé par ${by})` : ''}`, components: [], allowedMentions: { parse: [] } }),

    // Code créateur validé (ou pas) : à la main par un manager, ou « auto » quand la capture est lue
    async setCode(appId, ok, { by, note = null } = {}) {
      const app = get(appId);
      if (app.status !== 'pending') throw new AppError(`Candidature n°${app.id} déjà traitée.`);
      store.setApplication(app.id, { code_ok: ok ? 1 : 0, code_by: by, code_note: note });
      await sync(store.application(app.id));
      return store.application(app.id);
    },
    // Image envoyée par le candidat dans son salon : on cherche le code créateur dessus
    async onCandidateImage(channelId, authorId, urls) {
      const s = S();
      const app = store.applicationByChannel(channelId);
      if (!app || app.status !== 'pending' || app.discord_id !== authorId || app.game !== 'fortnite' || app.code_ok === 1 || !urls.length) return null;
      if (!s.applications.readScreenshots || !readCode) {
        store.setApplication(app.id, { code_note: 'capture reçue, à vérifier' });
        await sync(store.application(app.id));
        return { found: false, read: false };
      }
      let found = false;
      for (const url of urls.slice(0, 3)) {
        const r = await readCode(url, s.applications.creatorCode).catch(e => { console.warn('[Communauté] lecture de capture :', e.message); return { found: false }; });
        if (r.found) { found = true; break; }
      }
      if (found) store.setApplication(app.id, { code_ok: 1, code_by: 'auto', code_note: null });
      else store.setApplication(app.id, { code_note: 'capture reçue, code pas lu automatiquement : à vérifier' });
      await guild.send(channelId, { content: config.render(found ? 'apply.code.found' : 'apply.code.unreadable', { code: s.applications.creatorCode }), allowedMentions: { parse: [] } }).catch(() => {});
      await sync(store.application(app.id));
      return { found, read: true };
    },

    async close(appId) {
      const app = get(appId);
      if (app.status === 'pending') store.setApplication(app.id, { status: 'cancelled', decided_at: iso(now()) });
      if (app.channel_id) {
        await guild.deleteChannel(app.channel_id).catch(() => {});
        store.setTicket(app.channel_id, { closed_at: iso(now()) });
        store.setApplication(app.id, { ticket_message_id: null });
      }
      await sync(store.application(app.id));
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
      const ping = s.logs.pingRoles && s.roles.grindManager;
      const embed = k13Embed({
        color: COLORS.amber, title: `⏰ ${late.length} ticket(s) grind sans réponse`,
        intro: config.render('apply.reminder', { nombre: late.length, heures: hours, liste: '' }).trim(),
        sections: [{ icon: '🎫', title: 'À traiter', lines: late.map(t => `<#${t.channel_id}> · depuis ${Math.floor((now() - new Date(t.created_at)) / 3600e3)} h${t.opener_id ? ` · <@${t.opener_id}>` : ''}`) }],
      });
      await guild.send(s.channels.logs, { content: ping ? `<@&${s.roles.grindManager}>` : undefined, embeds: [embed], allowedMentions: { parse: [], roles: ping ? [s.roles.grindManager] : [] } });
      for (const t of late) store.setTicket(t.channel_id, { reminded_at: iso(now()) });
      return late.length;
    },
  };
}

module.exports = { createApplications, AppError };
