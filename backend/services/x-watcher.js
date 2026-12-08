'use strict';
/**
 * Veille du compte X (Twitter) de K13 :
 * dès qu'un nouveau post est publié, le bot l'annonce dans un salon Discord
 * en mentionnant le rôle @notif reseaux.
 *
 * Fonctionne avec l'API officielle X v2 (pay-per-use) :
 *   GET /2/users/:id/tweets?since_id=…  → on ne paie que les posts renvoyés
 *   (≈ 0,005 $ par post, dédupliqué sur 24 h : quelques centimes par mois).
 *
 * .env :
 *   X_BEARER_TOKEN             Bearer token de l'app X (console.x.com → ton app → Keys and tokens)
 *   X_USERNAME                 @ du compte à surveiller, sans le @ (ex : K13Esport)
 *   X_USER_ID                  (optionnel) ID numérique du compte : évite un appel de résolution
 *   X_POLL_SECONDS             (optionnel) intervalle de vérification, 120 s par défaut (minimum 60 s)
 *   X_INCLUDE_RETWEETS         (optionnel) "1" pour annoncer aussi les reposts
 *   DISCORD_SOCIAL_CHANNEL_ID  salon où poster les annonces
 *   DISCORD_SOCIAL_ROLE_ID     ID du rôle @notif reseaux
 *
 * Le rôle doit être « mentionnable par tout le monde » OU le bot doit avoir la
 * permission « Mentionner @everyone, @here et tous les rôles » dans le salon.
 */
const fetch = require('node-fetch');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');
const { dbGet, dbRun } = require('../models/db');

const API = 'https://api.x.com/2';
const X_COLOR = 0x000000;
const KEY_LAST = 'x_last_tweet_id';
const KEY_UID  = 'x_user_id';

let timer = null;
let running = false;
let pausedUntil = 0;

const cfg = () => ({
  token:    process.env.X_BEARER_TOKEN,
  username: (process.env.X_USERNAME || '').replace(/^@/, '').trim(),
  userId:   (process.env.X_USER_ID || '').trim(),
  channel:  process.env.DISCORD_SOCIAL_CHANNEL_ID,
  role:     process.env.DISCORD_SOCIAL_ROLE_ID,
  every:    Math.max(60, parseInt(process.env.X_POLL_SECONDS, 10) || 120) * 1000,
  retweets: process.env.X_INCLUDE_RETWEETS === '1',
});

const getSetting = k => dbGet('SELECT value FROM app_settings WHERE key=?', [k])?.value;
const setSetting = (k, v) => dbRun('INSERT INTO app_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [k, String(v)]);
const client = () => require('./discord-bot').getClient();

// Les IDs X dépassent 2^53 : comparaison en BigInt
const newer = (a, b) => !b || BigInt(a) > BigInt(b);

async function xGet(path, params = {}) {
  const url = `${API}${path}?${new URLSearchParams(params)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${cfg().token}` } });
  if (res.status === 429) {
    const reset = Number(res.headers.get('x-rate-limit-reset')) * 1000;
    pausedUntil = reset > Date.now() ? reset + 1000 : Date.now() + 15 * 60_000;
    throw new Error(`limite de requêtes atteinte, reprise à ${new Date(pausedUntil).toLocaleTimeString('fr-FR')}`);
  }
  if (res.status === 402 || res.status === 403) {
    // Crédits épuisés / accès refusé : inutile d'insister toutes les 2 min
    pausedUntil = Date.now() + 60 * 60_000;
    throw new Error(`accès refusé par X (${res.status}) : vérifie les crédits et le token sur console.x.com. ${await res.text()}`);
  }
  if (!res.ok) throw new Error(`X ${res.status} : ${await res.text()}`);
  return res.json();
}

async function resolveUserId() {
  const { userId, username } = cfg();
  if (userId) return userId;
  const cached = getSetting(KEY_UID);
  if (cached && cached.startsWith(username.toLowerCase() + ':')) return cached.split(':')[1];
  const data = await xGet(`/users/by/username/${encodeURIComponent(username)}`);
  if (!data.data?.id) throw new Error(`compte @${username} introuvable`);
  setSetting(KEY_UID, `${username.toLowerCase()}:${data.data.id}`);
  return data.data.id;
}

async function fetchNewPosts(uid, sinceId) {
  const params = {
    max_results: '10',
    'tweet.fields': 'created_at,referenced_tweets,attachments',
    expansions: 'attachments.media_keys',
    'media.fields': 'type,url,preview_image_url',
    exclude: cfg().retweets ? 'replies' : 'replies,retweets',
  };
  if (sinceId) params.since_id = sinceId;
  const data = await xGet(`/users/${uid}/tweets`, params);
  const media = new Map((data.includes?.media || []).map(m => [m.media_key, m]));
  return (data.data || [])
    .map(t => ({ ...t, media: (t.attachments?.media_keys || []).map(k => media.get(k)).filter(Boolean) }))
    .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1)); // du plus ancien au plus récent
}

function buildMessage(post) {
  const { username, role } = cfg();
  const url = `https://x.com/${username}/status/${post.id}`;
  const kind = post.referenced_tweets?.[0]?.type;
  const label = kind === 'retweeted' ? 'a reposté' : kind === 'quoted' ? 'a cité un post' : 'vient de poster';
  // Le texte d'un repost est tronqué par X ("RT @… : …") : on le garde tel quel
  const text = (post.text || '').replace(/\s*https:\/\/t\.co\/\w+$/, '').slice(0, 4000);

  const embed = new EmbedBuilder()
    .setColor(X_COLOR)
    .setAuthor({ name: `@${username} sur X`, url: `https://x.com/${username}` })
    .setURL(url)
    .setDescription(text || null)
    .setFooter({ text: 'K13 Esport · X' })
    .setTimestamp(post.created_at ? new Date(post.created_at) : new Date());
  const img = post.media.find(m => m.url || m.preview_image_url);
  if (img) embed.setImage(img.url || img.preview_image_url);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(url).setLabel('Voir sur X'),
    new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(`https://x.com/intent/like?tweet_id=${post.id}`).setLabel('Liker').setEmoji('❤️'),
    new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(`https://x.com/intent/retweet?tweet_id=${post.id}`).setLabel('Repost').setEmoji('🔁'),
  );
  return {
    content: `${role ? `<@&${role}> ` : ''}**K13 ${label} sur X !** 🔥`,
    embeds: [embed],
    components: [row],
    allowedMentions: { roles: role ? [role] : [] },
  };
}

async function check({ force = false } = {}) {
  const c = cfg();
  if (running || (!force && Date.now() < pausedUntil)) return { skipped: true };
  if (!client()?.isReady()) return { skipped: true };
  running = true;
  try {
    const uid = await resolveUserId();
    const last = getSetting(KEY_LAST);
    const posts = await fetchNewPosts(uid, last);

    // Premier lancement : on mémorise le dernier post sans rien annoncer
    // (évite de spammer le serveur avec les anciens posts)
    if (!last) {
      if (posts.length) setSetting(KEY_LAST, posts[posts.length - 1].id);
      console.log(`[X] Veille de @${c.username} initialisée (dernier post : ${posts.at(-1)?.id || 'aucun'})`);
      return { initialized: true, posted: 0 };
    }

    const channel = await client().channels.fetch(c.channel);
    let posted = 0;
    for (const post of posts) {
      if (!newer(post.id, getSetting(KEY_LAST))) continue;
      await channel.send(buildMessage(post));
      setSetting(KEY_LAST, post.id); // posté → mémorisé tout de suite (pas de doublon si crash)
      posted++;
    }
    if (posted) console.log(`[X] ${posted} nouveau(x) post(s) annoncé(s) dans #${channel.name}`);
    return { posted };
  } catch (e) {
    console.warn('[X] Vérification échouée :', e.message);
    return { error: e.message };
  } finally {
    running = false;
  }
}

function start() {
  const c = cfg();
  if (!c.token || !c.username || !c.channel) {
    console.log('[X] X_BEARER_TOKEN, X_USERNAME ou DISCORD_SOCIAL_CHANNEL_ID manquant : veille X désactivée.');
    return;
  }
  if (!c.role) console.warn('[X] DISCORD_SOCIAL_ROLE_ID non défini : les annonces ne mentionneront aucun rôle');
  stop();
  setTimeout(() => check(), 5000);
  timer = setInterval(() => check(), c.every);
  console.log(`[X] Veille de @${c.username} toutes les ${c.every / 1000} s`);
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

// Lignes de diagnostic pour le bouton « Tester Discord » de l'admin
async function diagnose(add) {
  const c = cfg();
  if (!c.token || !c.username || !c.channel) return add(false, 'Veille X désactivée (X_BEARER_TOKEN, X_USERNAME ou DISCORD_SOCIAL_CHANNEL_ID manquant)');
  try {
    const channel = await client().channels.fetch(c.channel);
    const perms = channel.permissionsFor(client().user);
    add(!!perms?.has(PermissionFlagsBits.SendMessages), `Veille X : salon #${channel.name}, permission « Envoyer des messages »`);
    if (c.role) {
      const role = await channel.guild.roles.fetch(c.role);
      if (!role) add(false, `Veille X : rôle ${c.role} introuvable`);
      else add(role.mentionable || !!perms?.has(PermissionFlagsBits.MentionEveryone),
        `Veille X : mention de @${role.name} possible (rôle mentionnable ou permission « Mentionner tous les rôles »)`);
    }
  } catch (e) { add(false, `Veille X : salon d'annonces inaccessible (${e.message})`); }
  try { add(true, `Veille X : compte @${c.username} trouvé (ID ${await resolveUserId()})`); }
  catch (e) { add(false, `Veille X : ${e.message}`); }
}

module.exports = { start, stop, check, diagnose, buildMessage };
