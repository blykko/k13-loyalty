'use strict';
/**
 * Arrivée : une fois l'onboarding Discord terminé, le bot ouvre un fil privé avec UNE carte très courte
 * (2 lignes) qui mène au grind : bouton « Devenir grinder » (formulaire de candidature) et « Plus tard ».
 * La carte suit l'état réel de la candidature (en cours, refusée avec date, délai levé, grinder) et se met
 * à jour toute seule. Langue (FR/EN) et jeux repris des rôles de l'onboarding (English, Fortnite, Brawl Stars).
 */
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { k13Embed, COLORS } = require('./embeds');

const PATHS = { fortnite: { label: 'Fortnite', emoji: '🎮' }, brawlstars: { label: 'Brawl Stars', emoji: '⭐' } };
const iso = d => new Date(d).toISOString();
const dm = d => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit' });

function createWelcome({ store, config, guild, applyState = async () => ({ state: 'can' }), siteUrl = () => '', now = () => new Date() }) {
  const S = () => config.settings();
  const L = (key, lang) => `welcome.${key}${lang === 'en' ? '.en' : ''}`;

  // Langue et jeux d'après les rôles de l'onboarding
  function profile(member) {
    const s = S(), has = (id, name) => (id && member?.roles.has(id)) || member?.roleNames?.has(name);
    const games = [has(s.roles.onboardingFortnite, 'Fortnite') && 'fortnite', has(s.roles.onboardingBrawl, 'Brawl Stars') && 'brawlstars'].filter(Boolean);
    return { lang: has(s.roles.langEn, 'English') ? 'en' : 'fr', games: games.length ? games : ['fortnite', 'brawlstars'] };
  }

  async function card(discordId) {
    const q = store.quest(discordId);
    if (!q) return null;
    const s = S(), lang = q.lang || 'fr', en = lang === 'en';
    const games = (q.games || 'fortnite,brawlstars').split(',').filter(g => PATHS[g]);
    const m = await guild.member(discordId).catch(() => null);
    const states = {};
    for (const g of games) states[g] = await applyState(discordId, g).catch(() => ({ state: 'can' }));
    const vars = { membre: `<@${discordId}>`, pseudo: m?.name || '', salon: s.channels.grindLeaderboard ? `<#${s.channels.grindLeaderboard}>` : '#grind' };

    // Une ligne d'état par jeu, seulement s'il y a quelque chose à dire
    const lines = games.map(g => {
      const st = states[g], lab = PATHS[g].label;
      return {
        pending: en ? `📨 ${lab}: application sent${st.app?.channel_id ? `, see <#${st.app.channel_id}>` : ''}` : `📨 ${lab} : candidature envoyée${st.app?.channel_id ? `, ça se passe dans <#${st.app.channel_id}>` : ''}`,
        grinder: en ? `✅ ${lab}: you're a K13 grinder! See you in ${vars.salon}` : `✅ ${lab} : tu es grinder K13 ! Rendez-vous dans ${vars.salon}`,
        cooldown: en ? `🗓️ ${lab}: you can apply again on ${dm(st.until)}` : `🗓️ ${lab} : tu pourras repostuler le ${dm(st.until)}`,
      }[st.state];
    }).filter(Boolean);
    const isGrinder = games.some(g => states[g].state === 'grinder');
    const body = q.path === 'later' && !lines.length ? config.render(L('card.later', lang), vars) : config.render(L('card.body', lang), vars);
    const embed = k13Embed({
      color: isGrinder ? COLORS.green : COLORS.turquoise,
      title: config.render(L('card.title', lang), vars),
      intro: [body, lines.join('\n')].filter(Boolean).join('\n\n'),
      thumbnail: m?.avatar || undefined, footer: null,
    });
    const btns = games.map(g => {
      const st = states[g].state, lab = PATHS[g].label;
      const label = { can: en ? `Become a ${lab} grinder` : `Devenir grinder ${lab}`, pending: en ? `${lab}: in progress` : `${lab} : en cours`,
        grinder: `Grinder ${lab} ✅`, cooldown: `${lab} : ${dm(states[g].until)}`, closed: en ? 'Applications closed' : 'Candidatures fermées' }[st] || lab;
      return new ButtonBuilder().setCustomId(`k13c:wl:apply:${g}:${discordId}`).setEmoji(PATHS[g].emoji).setLabel(label)
        .setStyle(st === 'can' ? ButtonStyle.Success : ButtonStyle.Secondary).setDisabled(st !== 'can');
    });
    // Devenu grinder : direction K13 Loyalty (points chaque semaine validée)
    const site = typeof siteUrl === 'function' ? siteUrl() : '';
    if (isGrinder && site) btns.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(`${site}/?src=fil-bienvenue`).setEmoji('💎').setLabel('Mon espace K13 Loyalty'));
    if (!isGrinder && q.path !== 'later' && games.some(g => states[g].state === 'can')) {
      btns.push(new ButtonBuilder().setCustomId(`k13c:wl:later:${discordId}`).setLabel(en ? 'Later' : 'Plus tard').setStyle(ButtonStyle.Secondary));
    }
    return { embeds: [embed], components: [new ActionRowBuilder().addComponents(btns.slice(0, 5))], allowedMentions: { users: [discordId] } };
  }

  async function refresh(discordId) {
    const q = store.quest(discordId);
    if (!q?.message_id || ['none', 'pending'].includes(q.message_id) || !q.channel_id) return false;
    await guild.editMessage(q.channel_id, q.message_id, await card(discordId)).catch(() => {});
    return true;
  }

  return {
    PATHS, card, profile, refresh,

    // Arrivée : le fil s'ouvre à la fin de l'onboarding (ou après quelques minutes)
    async onJoin(discordId) {
      if (!S().welcome.enabled) return null;
      store.startQuest(discordId, iso(now()));
      return null;
    },

    async openThread(discordId, member = null, username = '') {
      const s = S();
      const q = store.quest(discordId);
      if (!s.welcome.enabled || !q || q.message_id) return null;
      const m = member || await guild.member(discordId);
      if (!m) return null;
      const p = profile(m);
      store.setQuest(discordId, { lang: p.lang, games: p.games.join(','), message_id: 'pending' });
      const payload = await card(discordId);
      let msg = null, place = null;
      if (s.channels.welcome && s.welcome.mode !== 'channel') {
        place = await guild.createPrivateThread(s.channels.welcome, { name: `👋 ${p.lang === 'en' ? 'Welcome' : 'Bienvenue'} ${username || m.name || ''}`.trim().slice(0, 90), memberId: discordId })
          .catch(e => { console.warn('[Communauté] fil de bienvenue :', e.message); return null; });
        if (place) msg = await guild.send(place.id, payload).catch(e => { console.warn('[Communauté] carte de bienvenue :', e.message); return null; });
      } else if (s.channels.welcome) msg = await guild.send(s.channels.welcome, payload).catch(() => null);
      if (!msg && s.welcome.dmFallback) msg = await guild.dm(discordId, payload).catch(() => null);
      store.setQuest(discordId, { message_id: msg?.id || 'none', channel_id: place?.id || msg?.channelId || null });
      return msg;
    },
    async openPending(minutes = 10) {
      const list = store.questsWithoutThreadBefore(iso(+now() - minutes * 60e3)).filter(q => now() - new Date(q.joined_at) < 24 * 3600e3);
      let n = 0;
      for (const q of list) if (await this.openThread(q.discord_id)) n++;
      return n;
    },

    // « Plus tard » : la carte se réduit, le bouton reste
    async button(discordId, action) {
      if (!store.quest(discordId)) return null;
      if (action === 'later') { store.setQuest(discordId, { path: 'later' }); store.setJoinPath(discordId, 'later'); }
      return { payload: await card(discordId) };
    },
    async onApplied(discordId, gameId) {
      if (!store.quest(discordId)) return false;
      store.setJoinPath(discordId, gameId);
      store.setQuest(discordId, { applied: 1, path: 'grind' });
      await refresh(discordId);
      return true;
    },
    // Anciennes étapes (règlement, présentation, vocal) supprimées : plus rien à suivre
    async onMessage() { return false; },
    async onVocal() { return false; },
    onLoyaltyLinked() { return false; },

    async cleanup() {
      const hours = S().welcome.deleteAfterHours;
      if (!hours) return 0;
      const old = store.questsWithMessageBefore(iso(+now() - hours * 3600e3)).filter(q => !['none', 'pending'].includes(q.message_id));
      for (const q of old) {
        if (q.channel_id === S().channels.welcome) await guild.deleteMessage(q.channel_id, q.message_id).catch(() => {});
        else if (q.channel_id) await guild.deleteChannel(q.channel_id).catch(() => {});
        store.setQuest(q.discord_id, { message_id: 'none', channel_id: null });
      }
      return old.length;
    },
  };
}

module.exports = { createWelcome, PATHS };
