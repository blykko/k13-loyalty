'use strict';
/**
 * Arrivée guidée : fil privé « Bienvenue » ouvert pour chaque nouveau membre (lui seul et le bot le voient),
 * avec 3 boutons (Fortnite, Brawl Stars, Suivre K13), réponse privée
 * avec les bons salons, rôle de parcours optionnel, et quête du premier jour :
 *   1) choisir son parcours  2) dire bonjour dans le salon de discussion  3) passer 1 min en vocal
 * Récompense en points K13 Loyalty : versée tout de suite si le compte est lié, sinon à la connexion.
 */
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const PATHS = { fortnite: { label: 'Fortnite', emoji: '🎮' }, brawlstars: { label: 'Brawl Stars', emoji: '⭐' }, fan: { label: 'Suivre K13', emoji: '💙' } };
const iso = d => new Date(d).toISOString();

function createWelcome({ store, config, guild, loyalty, siteUrl = () => '', now = () => new Date() }) {
  const S = () => config.settings();

  function steps(q, s) {
    const tick = ok => (ok ? '✅' : '⬜');
    return [
      `${tick(q?.path)} Choisis ton parcours (boutons du message de bienvenue)`,
      `${tick(q?.said_hello)} Dis bonjour dans <#${s.channels.hello}>`,
      `${tick(q?.active)} Passe au moins 1 minute dans un salon vocal`,
    ].join('\n');
  }
  function questText(discordId) {
    const s = S(), q = store.quest(discordId);
    if (!q || q.rewarded_at) return '';
    return config.render('welcome.quest', { membre: `<@${discordId}>`, salon: `<#${s.channels.hello}>`, points: s.welcome.questReward.toLocaleString('fr-FR'), etapes: steps(q, s) });
  }

  // Quête terminée : récompense (ou mise de côté) + message de félicitations
  async function checkDone(discordId) {
    const s = S(), q = store.quest(discordId);
    if (!q || q.completed_at || !q.path || !q.said_hello || !q.active) return false;
    store.setQuest(discordId, { completed_at: iso(now()) });
    const rewarded = s.welcome.questReward > 0 && loyalty.reward(discordId, s.welcome.questReward, 'Quête d\'arrivée Discord');
    if (rewarded) store.setQuest(discordId, { rewarded_at: iso(now()) });
    const text = config.render('welcome.quest.done', { membre: `<@${discordId}>`, points: s.welcome.questReward.toLocaleString('fr-FR'), site: siteUrl() || 'le site K13 Loyalty' });
    const where = store.quest(discordId)?.channel_id || s.channels.hello;
    if (where) await guild.send(where, { content: text, allowedMentions: { users: [discordId] } }).catch(() => {});
    return true;
  }

  return {
    PATHS,
    // Nouveau membre : quête + message avec les 3 boutons
    async onJoin(discordId, username = '') {
      const s = S();
      if (!s.welcome.enabled) return null;
      store.startQuest(discordId, iso(now()));
      const payload = {
        content: [config.render('welcome.message', { membre: `<@${discordId}>`, serveur: guild.name() }), questText(discordId)].filter(Boolean).join('\n\n'),
        components: [new ActionRowBuilder().addComponents(Object.entries(PATHS).map(([id, p]) =>
          new ButtonBuilder().setCustomId(`k13c:path:${id}:${discordId}`).setLabel(p.label).setEmoji(p.emoji).setStyle(id === 'fan' ? ButtonStyle.Secondary : ButtonStyle.Primary)))],
        allowedMentions: { users: [discordId] },
      };
      let msg = null, place = null;
      // Fil privé dans le salon d'accueil : visible seulement par le nouveau membre (et le staff qui gère les fils)
      if (s.channels.welcome && s.welcome.mode !== 'channel') {
        place = await guild.createPrivateThread(s.channels.welcome, { name: `👋 Bienvenue ${username || ''}`.trim().slice(0, 90), memberId: discordId }).catch(e => { console.warn('[Communauté] fil de bienvenue :', e.message); return null; });
        if (place) msg = await guild.send(place.id, payload).catch(() => null);
      } else if (s.channels.welcome) msg = await guild.send(s.channels.welcome, payload).catch(() => null);
      if (!msg && s.welcome.dmFallback) msg = await guild.dm(discordId, payload).catch(() => null);
      if (msg?.id) store.setQuest(discordId, { message_id: msg.id, channel_id: place?.id || msg.channelId || null });
      return msg;
    },

    // Bouton de parcours (n'importe quel membre peut l'utiliser pour lui-même)
    async choosePath(discordId, pathId, targetId) {
      const s = S();
      if (!PATHS[pathId]) throw new Error('Parcours inconnu.');
      const roleKey = { fortnite: 'pathFortnite', brawlstars: 'pathBrawl', fan: 'pathFan' }[pathId];
      if (s.roles[roleKey]) await guild.addRole(discordId, s.roles[roleKey]).catch(() => {});
      store.setJoinPath(discordId, pathId);
      let q = store.quest(discordId);
      if (q && !q.rewarded_at) { store.setQuest(discordId, { path: pathId }); q = store.quest(discordId); }
      // En mode salon public, le message de bienvenue disparaît une fois le parcours choisi
      if (S().welcome.mode === 'channel' && discordId === targetId && q?.message_id) {
        await guild.deleteMessage(q.channel_id, q.message_id).catch(() => {});
        store.setQuest(discordId, { message_id: null });
      }
      await checkDone(discordId);
      const quest = questText(discordId);
      return [config.render(`welcome.path.${pathId}`, { membre: `<@${discordId}>` }), quest].filter(Boolean).join('\n\n');
    },

    async onMessage(discordId, channelId) {
      const q = store.quest(discordId);
      if (!q || q.said_hello || q.completed_at || channelId !== S().channels.hello) return false;
      store.setQuest(discordId, { said_hello: 1 });
      return checkDone(discordId);
    },
    async onVocal(discordId, seconds) {
      const q = store.quest(discordId);
      if (!q || q.active || q.completed_at || seconds < 60) return false;
      store.setQuest(discordId, { active: 1 });
      return checkDone(discordId);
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
      const old = store.questsWithMessageBefore(iso(+now() - hours * 3600e3));
      for (const q of old) {
        if (S().welcome.mode === 'channel' || q.channel_id === S().channels.welcome) await guild.deleteMessage(q.channel_id, q.message_id).catch(() => {});
        else await guild.deleteChannel(q.channel_id).catch(() => {}); // fil privé
        store.setQuest(q.discord_id, { message_id: null });
      }
      return old.length;
    },
    questText,
  };
}

module.exports = { createWelcome, PATHS };
