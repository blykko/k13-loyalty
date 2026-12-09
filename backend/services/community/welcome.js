'use strict';
/**
 * Arrivée guidée : une fois l'onboarding Discord terminé (langue + jeux), le bot ouvre un fil privé
 * « Bienvenue » avec UNE carte qui se met à jour toute seule (pas de messages éphémères) :
 *   - présentation de K13 et du serveur (avec le grind mis en avant parmi le reste) ;
 *   - mission faisable sans quitter le fil : lire le règlement, dire ce qui l'intéresse (menu),
 *     se présenter (formulaire → présentation postée par le bot dans #discussion) → points K13 Loyalty ;
 *   - selon ses choix, une section « Pour toi » ; s'il choisit le grind : tag K13 vérifié + bouton Postuler.
 * Langue (FR/EN) et jeux repris des rôles de l'onboarding (Français / English, Fortnite / Brawl Stars).
 */
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require('discord.js');
const { k13Embed, quote, COLORS } = require('./embeds');

const PATHS = { fortnite: { label: 'Fortnite', emoji: '🎮' }, brawlstars: { label: 'Brawl Stars', emoji: '⭐' }, fan: { label: 'Suivre K13', emoji: '💙' } };
const INTERESTS = {
  grind: { emoji: '🎯', fr: 'Devenir grinder K13', en: 'Become a K13 grinder' },
  mates: { emoji: '🎮', fr: 'Trouver des mates', en: 'Find teammates' },
  lives: { emoji: '📺', fr: 'Lives, concours et pronos', en: 'Streams, giveaways, predictions' },
  shop: { emoji: '👕', fr: 'Maillots et points K13', en: 'Jerseys and K13 points' },
  chill: { emoji: '💬', fr: 'Discuter avec la commu', en: 'Chat with the community' },
};
const iso = d => new Date(d).toISOString();
const ACCENT = 0x45E0D2;

function createWelcome({ store, config, guild, loyalty, applyState = async () => ({ state: 'can' }), siteUrl = () => '', now = () => new Date() }) {
  const S = () => config.settings();
  const L = (key, lang) => `welcome.${key}${lang === 'en' ? '.en' : ''}`;

  // Langue et jeux d'après les rôles de l'onboarding
  function profile(member) {
    const s = S(), has = (id, name) => (id && member?.roles.has(id)) || member?.roleNames?.has(name);
    const games = [has(s.roles.onboardingFortnite, 'Fortnite') && 'fortnite', has(s.roles.onboardingBrawl, 'Brawl Stars') && 'brawlstars'].filter(Boolean);
    return { lang: has(s.roles.langEn, 'English') ? 'en' : 'fr', games: games.length ? games : ['fortnite', 'brawlstars'] };
  }

  const interestsOf = q => (q.interests || '').split(',').filter(k => INTERESTS[k]);
  function steps(q) {
    const s = S(), en = q.lang === 'en', ok = v => (v ? '✅' : '⬜');
    return [
      `${ok(q.rules_ok)} ${en ? `Read the rules in <#${s.channels.rules}>` : `Lis le règlement dans <#${s.channels.rules}>`}`,
      `${ok(interestsOf(q).length)} ${en ? 'Tell us what you\'re into (menu below)' : 'Dis-nous ce qui t\'intéresse (menu ci-dessous)'}`,
      `${ok(q.said_hello)} ${en ? 'Introduce yourself to the community (button below)' : 'Présente-toi à la commu (bouton ci-dessous)'}`,
    ];
  }
  const isDone = q => q.rules_ok && interestsOf(q).length && q.said_hello;

  const en = l => l === 'en';
  const frDate = d => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit' });

  // Carte du fil (embed au style K13 + boutons et menu) : se met à jour à chaque étape
  async function card(discordId) {
    const q = store.quest(discordId);
    if (!q) return null;
    const s = S(), lang = q.lang || 'fr', en = lang === 'en';
    const games = (q.games || 'fortnite,brawlstars').split(',').filter(g => PATHS[g]);
    const picked = interestsOf(q);
    const m = await guild.member(discordId).catch(() => null);
    const vars = { membre: `<@${discordId}>`, pseudo: m?.name || '', serveur: guild.name(), points: s.welcome.questReward.toLocaleString('fr-FR'), site: siteUrl() || 'K13 Loyalty' };
    const parts = [config.render(L('card.intro', lang), vars), config.render(L('card.tour', lang), vars),
      `${config.render(L('card.quest', lang), vars)}\n${quote(steps(q))}`];
    const rows = [];
    // État de candidature par jeu (calculé en direct : refus, délai levé, déjà grinder…)
    const states = {};
    if (picked.includes('grind')) for (const g of games) states[g] = await applyState(discordId, g).catch(() => ({ state: 'can' }));
    if (picked.length) {
      const lines = picked.map(k => config.render(L(`for.${k}`, lang), vars));
      if (picked.includes('grind')) {
        lines.push(q.tag_ok ? (en ? '🏷️ K13 tag: ✅ detected on your profile' : '🏷️ Tag K13 : ✅ détecté sur ton profil') : (en ? '🏷️ K13 tag: ⬜ not on your profile yet' : '🏷️ Tag K13 : ⬜ pas encore sur ton profil'));
        for (const g of games) {
          const st = states[g], L2 = PATHS[g].label;
          const txt = { pending: en ? `📨 ${L2}: application in progress${st.app?.channel_id ? ` in <#${st.app.channel_id}>` : ''}` : `📨 ${L2} : candidature en cours${st.app?.channel_id ? ` dans <#${st.app.channel_id}>` : ''}`,
            grinder: en ? `✅ ${L2}: you're a K13 grinder!` : `✅ ${L2} : tu es grinder K13 !`,
            cooldown: en ? `🗓️ ${L2}: new application possible on ${frDate(st.until)}` : `🗓️ ${L2} : nouvelle candidature possible le ${frDate(st.until)}` }[st.state];
          if (txt) lines.push(txt);
        }
      }
      parts.push(`✨ **${en ? 'For you' : 'Pour toi'}**\n${quote(lines)}`);
    }
    if (q.completed_at) parts.push(config.render(L('quest.done', lang), vars));
    const embed = k13Embed({ color: q.completed_at ? COLORS.green : COLORS.turquoise, title: config.render(L('card.title', lang), vars).replace(/\s+!$/, ' !').trim(), intro: parts.join('\n\n'), thumbnail: m?.avatar || undefined });

    const first = [];
    if (!q.rules_ok) first.push(new ButtonBuilder().setCustomId(`k13c:wl:rules:${discordId}`).setEmoji('📝').setLabel(en ? 'I read the rules' : 'J\'ai lu le règlement').setStyle(ButtonStyle.Primary));
    if (!q.said_hello) first.push(new ButtonBuilder().setCustomId(`k13c:wl:intro:${discordId}`).setEmoji('👋').setLabel(en ? 'Introduce myself' : 'Me présenter').setStyle(ButtonStyle.Primary));
    if (first.length) rows.push(new ActionRowBuilder().addComponents(first));
    rows.push(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`k13c:wl:interest:${discordId}`)
      .setPlaceholder(en ? 'What are you into? (several choices)' : 'Qu\'est-ce qui t\'intéresse ? (plusieurs choix)').setMinValues(1).setMaxValues(Object.keys(INTERESTS).length)
      .addOptions(Object.entries(INTERESTS).map(([k, v]) => ({ label: en ? v.en : v.fr, value: k, emoji: v.emoji, default: picked.includes(k) })))));
    if (picked.includes('grind')) {
      const btns = games.map(g => {
        const st = states[g].state, label = PATHS[g].label;
        const text = { can: `${en ? 'Apply' : 'Postuler'} ${label}`, pending: en ? `${label}: in progress` : `${label} : en cours`, grinder: en ? `${label} grinder ✅` : `Grinder ${label} ✅`,
          cooldown: `${label} : ${frDate(states[g].until)}`, closed: en ? 'Applications closed' : 'Candidatures fermées' }[st] || label;
        return new ButtonBuilder().setCustomId(`k13c:wl:apply:${g}:${discordId}`).setEmoji(PATHS[g].emoji).setLabel(text)
          .setStyle(st === 'can' ? ButtonStyle.Success : ButtonStyle.Secondary).setDisabled(st !== 'can');
      });
      if (!q.tag_ok) btns.push(new ButtonBuilder().setCustomId(`k13c:wl:tag:${discordId}`).setEmoji('🏷️').setLabel(en ? 'Check my K13 tag' : 'Vérifier mon tag K13').setStyle(ButtonStyle.Secondary));
      rows.push(new ActionRowBuilder().addComponents(btns.slice(0, 5)));
    }
    return { embeds: [embed], components: rows, allowedMentions: { users: [discordId] } };
  }

  async function refresh(discordId) {
    const q = store.quest(discordId);
    if (!q?.message_id || ['none', 'pending'].includes(q.message_id) || !q.channel_id) return false;
    await guild.editMessage(q.channel_id, q.message_id, await card(discordId)).catch(() => {});
    return true;
  }

  // Quête terminée : récompense (ou mise de côté jusqu'à la connexion au site)
  async function checkDone(discordId) {
    const s = S(), q = store.quest(discordId);
    if (!q || q.completed_at || !isDone(q)) return false;
    store.setQuest(discordId, { completed_at: iso(now()) });
    if (s.welcome.questReward > 0 && loyalty.reward(discordId, s.welcome.questReward, 'Quête d\'arrivée Discord')) store.setQuest(discordId, { rewarded_at: iso(now()) });
    return true;
  }
  async function step(discordId, fields) {
    const q = store.quest(discordId);
    if (!q || q.completed_at) return false;
    store.setQuest(discordId, fields);
    const done = await checkDone(discordId);
    await refresh(discordId);
    return done;
  }

  return {
    PATHS, INTERESTS, card, profile, refresh,

    // Arrivée : la quête démarre ; le fil s'ouvre à la fin de l'onboarding (ou après quelques minutes)
    async onJoin(discordId) {
      if (!S().welcome.enabled) return null;
      store.startQuest(discordId, iso(now()));
      return null;
    },

    // Ouvre le fil privé avec la carte (appelé quand l'onboarding est terminé)
    async openThread(discordId, member = null, username = '') {
      const s = S();
      const q = store.quest(discordId);
      if (!s.welcome.enabled || !q || q.message_id || q.rewarded_at) return null;
      const m = member || await guild.member(discordId);
      if (!m) return null;
      const p = profile(m);
      const tag = await guild.hasServerTag(discordId).catch(() => null);
      store.setQuest(discordId, { lang: p.lang, games: p.games.join(','), tag_ok: tag ? 1 : 0, message_id: 'pending' });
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
    // Arrivants dont la fin d'onboarding n'a pas été vue : fil ouvert quand même au bout de X minutes
    async openPending(minutes = 10) {
      const list = store.questsWithoutThreadBefore(iso(+now() - minutes * 60e3)).filter(q => now() - new Date(q.joined_at) < 24 * 3600e3);
      let n = 0;
      for (const q of list) if (await this.openThread(q.discord_id)) n++;
      return n;
    },

    // Boutons et menu de la carte (réponse = carte mise à jour, jamais de message éphémère)
    async button(discordId, action, values = []) {
      const q = store.quest(discordId);
      if (!q) return null;
      if (action === 'tag') {
        const tag = await guild.hasServerTag(discordId).catch(() => null);
        if (tag) store.setQuest(discordId, { tag_ok: 1 });
        return { tag: !!tag, payload: await card(discordId) };
      }
      if (action === 'rules') store.setQuest(discordId, { rules_ok: 1 });
      if (action === 'interest') {
        const list = values.filter(v => INTERESTS[v]);
        store.setQuest(discordId, { interests: list.join(',') });
        store.setJoinPath(discordId, list.includes('grind') ? 'grind' : list[0] || null);
        if (list.includes('grind') && !q.tag_ok) { const tag = await guild.hasServerTag(discordId).catch(() => null); if (tag) store.setQuest(discordId, { tag_ok: 1 }); }
        if (!list.includes('grind') && S().roles.pathFan) await guild.addRole(discordId, S().roles.pathFan).catch(() => {});
      }
      await checkDone(discordId);
      return { payload: await card(discordId) };
    },
    // Présentation (formulaire du fil) : postée par le bot dans le salon de discussion
    async introduce(discordId, { pseudo = '', jeux = '', bio = '' } = {}) {
      const s = S(), q = store.quest(discordId);
      if (!q) return null;
      const lang = q.lang || 'fr';
      const games = jeux.trim() || (q.games || '').split(',').filter(g => PATHS[g]).map(g => PATHS[g].label).join(' / ') || '—';
      const m = await guild.member(discordId).catch(() => null);
      const text = config.render(L('intro.post', lang), { membre: `<@${discordId}>`, pseudo: pseudo.trim().slice(0, 60) || '—', jeux: games.slice(0, 80), bio: bio.trim() ? `> ${bio.trim().slice(0, 300).replace(/\n+/g, ' ')}` : '' }).replace(/\n{2,}/g, '\n');
      const embed = k13Embed({ title: en(lang) ? '👋 New in the community!' : '👋 Nouveau dans la commu !', intro: text, thumbnail: m?.avatar || undefined, timestamp: true });
      const msg = s.channels.hello ? await guild.send(s.channels.hello, { content: `<@${discordId}>`, embeds: [embed], allowedMentions: { users: [discordId] } }).catch(() => null) : null;
      store.setQuest(discordId, { said_hello: 1 });
      await checkDone(discordId);
      return { posted: msg, payload: await card(discordId) };
    },
    async onApplied(discordId, gameId) {
      if (!store.quest(discordId)) return false;
      store.setJoinPath(discordId, gameId);
      store.setQuest(discordId, { applied: 1 });
      await refresh(discordId);
      return true;
    },
    // Un message spontané dans #discussion compte aussi comme « se présenter »
    async onMessage(discordId, channelId) {
      const q = store.quest(discordId);
      if (!q || q.said_hello || q.completed_at || channelId !== S().channels.hello) return false;
      return step(discordId, { said_hello: 1 });
    },
    async onVocal() { return false; },

    // Ancien bouton « parcours » (messages postés avant la nouvelle carte)
    async choosePath(discordId, pathId) {
      if (!PATHS[pathId]) throw new Error('Parcours inconnu.');
      store.setJoinPath(discordId, pathId);
      return config.render(`welcome.path.${pathId}`, { membre: `<@${discordId}>` });
    },

    // Compte K13 Loyalty lié plus tard : verse la récompense mise de côté
    onLoyaltyLinked(discordId) {
      const q = store.quest(discordId), pts = S().welcome.questReward;
      if (!q?.completed_at || q.rewarded_at || !pts) return false;
      if (!loyalty.reward(discordId, pts, 'Quête d\'arrivée Discord')) return false;
      store.setQuest(discordId, { rewarded_at: iso(now()) });
      return true;
    },
    // Supprime les fils (ou messages) de bienvenue au bout de X heures
    async cleanup() {
      const hours = S().welcome.deleteAfterHours;
      if (!hours) return 0;
      const old = store.questsWithMessageBefore(iso(+now() - hours * 3600e3)).filter(q => !['none', 'pending'].includes(q.message_id));
      for (const q of old) {
        if (q.channel_id === S().channels.welcome) await guild.deleteMessage(q.channel_id, q.message_id).catch(() => {});
        else if (q.channel_id) await guild.deleteChannel(q.channel_id).catch(() => {}); // fil privé
        store.setQuest(q.discord_id, { message_id: 'none', channel_id: null });
      }
      return old.length;
    },
  };
}

module.exports = { createWelcome, PATHS, INTERESTS };
