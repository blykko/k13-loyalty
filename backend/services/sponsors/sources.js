'use strict';
/**
 * Sources des statistiques quotidiennes. Chaque source renvoie { indicateur: valeur } pour un jour donné
 * et peut échouer sans bloquer les autres. Toutes les API utilisées sont gratuites :
 *  - Twitch Helix (jeton d'application) : followers (total), lives (relevés de viewers toutes les 10 min) ;
 *  - YouTube Data API v3 (clé gratuite, quota large) : abonnés et vues ;
 *  - Instagram Graph API (jeton du Studio) : abonnés ;
 *  - Discord (bot) et base locale : membres, messages, vocal, inscrits, boutique.
 * X et TikTok n'ont pas d'API gratuite utilisable : saisie mensuelle dans l'admin.
 */
const fetch = require('node-fetch');
const { parisDayBounds } = require('../time');

const getJson = async (http, url, opts) => {
  const res = await http(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || data.message || `HTTP ${res.status}`);
  return data;
};

// ── Twitch ────────────────────────────────────────────────────────────────────
function twitchSource({ clientId, getAppToken, getBroadcasterId, http = fetch }) {
  if (!clientId) return null;
  const helix = async path => getJson(http, `https://api.twitch.tv/helix${path}`, { headers: { Authorization: `Bearer ${await getAppToken()}`, 'Client-Id': clientId } });
  return {
    name: 'Twitch',
    // Avec un jeton d'application, Twitch renvoie le total des followers (sans la liste)
    async daily() { return { twitch_followers: (await helix(`/channels/followers?broadcaster_id=${await getBroadcasterId()}&first=1`)).total }; },
    // Viewers du live en cours (null hors live)
    async liveViewers() {
      const s = (await helix(`/streams?user_id=${await getBroadcasterId()}`)).data?.[0];
      return s ? s.viewer_count : null;
    },
  };
}

// Heures regardées, pic et durée de live à partir des relevés (un relevé = 10 minutes)
function twitchFromSamples(samples, stepMinutes = 10) {
  if (!samples.length) return { twitch_hours: 0, twitch_peak: 0, twitch_stream_hours: 0 };
  return {
    twitch_hours: Math.round(samples.reduce((s, x) => s + x.viewers, 0) * stepMinutes / 60 * 10) / 10,
    twitch_peak: Math.max(...samples.map(x => x.viewers)),
    twitch_stream_hours: Math.round(samples.length * stepMinutes / 60 * 10) / 10,
  };
}

// ── YouTube ───────────────────────────────────────────────────────────────────
function youtubeSource({ apiKey, channelId, http = fetch }) {
  if (!apiKey || !channelId) return null;
  return {
    name: 'YouTube',
    async daily() {
      const data = await getJson(http, `https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${encodeURIComponent(channelId)}&key=${encodeURIComponent(apiKey)}`);
      const st = data.items?.[0]?.statistics;
      if (!st) throw new Error('chaîne YouTube introuvable');
      return { youtube_subscribers: Number(st.subscriberCount), youtube_views: Number(st.viewCount) };
    },
  };
}

// ── Instagram ─────────────────────────────────────────────────────────────────
function instagramSource({ userId, accessToken, version = 'v21.0', http = fetch }) {
  if (!userId || !accessToken) return null;
  return {
    name: 'Instagram',
    async daily() {
      const data = await getJson(http, `https://graph.facebook.com/${version}/${userId}?fields=followers_count&access_token=${encodeURIComponent(accessToken)}`);
      return { instagram_followers: Number(data.followers_count) };
    },
  };
}

// ── Discord et base locale ────────────────────────────────────────────────────
function discordSource({ getMemberCount }) {
  return { name: 'Discord', async daily() { const n = await getMemberCount(); return Number.isFinite(n) ? { discord_members: n } : {}; } };
}

// Activité et ventes du jour (date de Paris « YYYY-MM-DD ») lues dans la base
function localSource({ dbGet }) {
  return {
    name: 'Base K13',
    async daily(date) {
      const act = dbGet('SELECT COALESCE(SUM(messages),0) AS m, COALESCE(SUM(vocal_seconds),0) AS v FROM discord_activity WHERE date=?', [date]);
      // Les dates SQLite sont en UTC : bornes UTC du jour de Paris
      const [from, to] = parisDayBounds(date);
      const members = dbGet('SELECT COUNT(*) AS n FROM users WHERE created_at<?', [to]).n;
      const fresh = dbGet('SELECT COUNT(*) AS n FROM users WHERE created_at>=? AND created_at<?', [from, to]).n;
      const shop = dbGet("SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS c FROM jersey_orders WHERE status!='refunded' AND created_at>=? AND created_at<?", [from, to]);
      return {
        discord_messages: act.m, discord_vocal_hours: Math.round(act.v / 360) / 10,
        loyalty_members: members, loyalty_new: fresh,
        shop_orders: shop.n, shop_revenue: shop.c / 100,
      };
    },
  };
}

module.exports = { twitchSource, twitchFromSamples, youtubeSource, instagramSource, discordSource, localSource };
