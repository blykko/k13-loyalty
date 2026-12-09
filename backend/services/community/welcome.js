'use strict';
/**
 * Arrivée guidée vers le grind : une fois l'onboarding Discord terminé (langue + jeux choisis), le bot ouvre
 * un fil privé « Bienvenue » avec UNE carte qui se met à jour toute seule (pas de messages éphémères) :
 *   - parcours grinder (par défaut) : tag K13 sur le profil (vérifié automatiquement), bonjour dans
 *     #discussion, candidature envoyée avec le bouton « Postuler » → points K13 Loyalty ;
 *   - « Juste suivre K13 » : bonjour + 1 min de vocal.
 * Langue (FR/EN) et jeux repris des rôles de l'onboarding (Français / English, Fortnite / Brawl Stars).
 */
const { ContainerBuilder, ButtonBuilder, ButtonStyle, MessageFlags, SeparatorSpacingSize } = require('discord.js');

const PATHS = { fortnite: { label: 'Fortnite', emoji: '🎮' }, brawlstars: { label: 'Brawl Stars', emoji: '⭐' }, fan: { label: 'Suivre K13', emoji: '💙' } };
const iso = d => new Date(d).toISOString();
const ACCENT = 0x45E0D2;

function createWelcome({ store, config, guild, loyalty, siteUrl = () => '', now = () => new Date() }) {
  const S = () => config.settings();
  const L = (key, lang) => `welcome.${key}${lang === 'en' ? '.en' : ''}`;

  // Langue et jeux d'après les rôles de l'onboarding
  function profile(member) {
    const s = S(), has = (id, name) => (id && member?.roles.has(id)) || member?.roleNames?.has(name);
    const games = [has(s.roles.onboardingFortnite, 'Fortnite') && 'fortnite', has(s.roles.onboardingBrawl, 'Brawl Stars') && 'brawlstars'].filter(Boolean);
    return { lang: has(s.roles.langEn, 'English') ? 'en' : 'fr', games: games.length ? games : ['fortnite', 'brawlstars'] };
  }

  function steps(q) {
    const s = S(), en = q.lang === 'en', ok = v => (v ? '✅' : '⬜');
    const hello = `<#${s.channels.hello}>`;
    if (q.path === 'fan') return [
      `${ok(q.said_hello)} ${en ? `Say hi in ${hello}` : `Dis bonjour dans ${hello}`}`,
      `${ok(q.active)} ${en ? 'Spend 1 minute in a voice channel' : 'Passe 1 minute dans un salon vocal'}`,
    ];
    return [
      `${ok(q.tag_ok)} ${en ? 'Put the **K13** server tag on your profile (Settings → Profile → Server tag)' : 'Mets le tag de serveur **K13** sur ton profil (Paramètres → Profil → Tag de serveur)'}`,
      `${ok(q.said_hello)} ${en ? `Say hi in ${hello}` : `Dis bonjour dans ${hello}`}`,
      `${ok(q.applied)} ${en ? 'Apply as a grinder with the button below' : 'Postule comme grinder avec le bouton ci-dessous'}`,
    ];
  }
  const isDone = q => (q.path === 'fan' ? q.said_hello && q.active : q.tag_ok && q.said_hello && q.applied);

  // Carte du fil (composants Discord v2) : se met à jour à chaque étape
  function card(discordId) {
    const q = store.quest(discordId);
    if (!q) return null;
    const s = S(), lang = q.lang || 'fr', en = lang === 'en';
    const games = (q.games || 'fortnite,brawlstars').split(',').filter(g => PATHS[g]);
    const vars = { membre: `<@${discordId}>`, serveur: guild.name(), points: s.welcome.questReward.toLocaleString('fr-FR'), site: siteUrl() || 'K13 Loyalty' };
    const c = new ContainerBuilder().setAccentColor(q.completed_at ? 0x059669 : ACCENT);
    c.addTextDisplayComponents(t => t.setContent(config.render(L('card.title', lang), vars)));
    c.addTextDisplayComponents(t => t.setContent(config.render(L(q.path === 'fan' ? 'card.fan' : 'card.grind', lang), vars)));
    c.addSeparatorComponents(x => x.setSpacing(SeparatorSpacingSize.Small));
    c.addTextDisplayComponents(t => t.setContent(`${config.render(L('card.quest', lang), vars)}\n${steps(q).join('\n')}`));
    if (q.completed_at) c.addTextDisplayComponents(t => t.setContent(config.render(L('quest.done', lang), vars)));
    const buttons = [];
    if (q.path !== 'fan') {
      for (const g of games) buttons.push(new ButtonBuilder().setCustomId(`k13c:wl:apply:${g}:${discordId}`).setEmoji(PATHS[g].emoji)
        .setLabel(`${en ? 'Apply' : 'Postuler'} ${PATHS[g].label}`).setStyle(q.applied ? ButtonStyle.Secondary : ButtonStyle.Success));
      if (!q.tag_ok) buttons.push(new ButtonBuilder().setCustomId(`k13c:wl:tag:${discordId}`).setEmoji('🏷️').setLabel(en ? 'I added the tag' : 'J\'ai mis le tag').setStyle(ButtonStyle.Primary));
      buttons.push(new ButtonBuilder().setCustomId(`k13c:wl:fan:${discordId}`).setLabel(en ? 'Just follow K13' : 'Juste suivre K13').setStyle(ButtonStyle.Secondary));
    } else {
      buttons.push(new ButtonBuilder().setCustomId(`k13c:wl:grind:${discordId}`).setEmoji('🎯').setLabel(en ? 'Become a grinder' : 'Devenir grinder').setStyle(ButtonStyle.Success));
    }
    c.addSeparatorComponents(x => x.setSpacing(SeparatorSpacingSize.Small));
    c.addActionRowComponents(r => r.addComponents(buttons.slice(0, 5)));
    return { components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { users: [discordId] } };
  }

  async function refresh(discordId) {
    const q = store.quest(discordId);
    if (!q?.message_id || q.message_id === 'none' || !q.channel_id) return;
    await guild.editMessage(q.channel_id, q.message_id, card(discordId)).catch(() => {});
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
    PATHS, card, profile,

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
      store.setQuest(discordId, { lang: p.lang, games: p.games.join(','), path: 'grind', tag_ok: tag ? 1 : 0, message_id: 'pending' });
      const payload = card(discordId);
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

    // Boutons de la carte (réponse = carte mise à jour, jamais de message éphémère)
    async button(discordId, action) {
      const q = store.quest(discordId);
      if (!q) return null;
      if (action === 'tag') {
        const tag = await guild.hasServerTag(discordId).catch(() => null);
        if (tag && !q.completed_at) { store.setQuest(discordId, { tag_ok: 1 }); await checkDone(discordId); }
        return { tag: !!tag, payload: card(discordId) };
      }
      if (action === 'fan' || action === 'grind') {
        store.setQuest(discordId, { path: action });
        store.setJoinPath(discordId, action);
        if (action === 'fan' && S().roles.pathFan) await guild.addRole(discordId, S().roles.pathFan).catch(() => {});
        await checkDone(discordId);
        return { payload: card(discordId) };
      }
      return null;
    },
    async onApplied(discordId, gameId) {
      if (!store.quest(discordId)) return false;
      store.setJoinPath(discordId, gameId);
      return step(discordId, { applied: 1, path: 'grind' });
    },
    async onMessage(discordId, channelId) {
      const q = store.quest(discordId);
      if (!q || q.said_hello || q.completed_at || channelId !== S().channels.hello) return false;
      return step(discordId, { said_hello: 1 });
    },
    async onVocal(discordId, seconds) {
      const q = store.quest(discordId);
      if (!q || q.active || q.completed_at || seconds < 60) return false;
      return step(discordId, { active: 1 });
    },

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

module.exports = { createWelcome, PATHS };
