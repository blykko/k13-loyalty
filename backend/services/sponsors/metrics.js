'use strict';
/**
 * Catalogue des indicateurs suivis pour les rapports sponsors.
 *  type « total » : niveau à une date (abonnés…) → valeur de fin de mois, progression mois par mois
 *  type « sum »   : activité du jour (messages…) → somme sur le mois
 *  type « max »   : pic du jour → maximum sur le mois
 * manual : indicateur saisi à la main dans l'admin (API payante ou inexistante, ex. X, TikTok)
 */
const METRICS = {
  twitch_followers:    { label: 'Followers Twitch', platform: 'Twitch', type: 'total' },
  twitch_hours:        { label: 'Heures regardées (Twitch)', platform: 'Twitch', type: 'sum' },
  twitch_peak:         { label: 'Pic de viewers (Twitch)', platform: 'Twitch', type: 'max' },
  twitch_stream_hours: { label: 'Heures de live', platform: 'Twitch', type: 'sum' },
  youtube_subscribers: { label: 'Abonnés YouTube', platform: 'YouTube', type: 'total' },
  youtube_views:       { label: 'Vues YouTube (cumul)', platform: 'YouTube', type: 'total' },
  discord_members:     { label: 'Membres Discord', platform: 'Discord', type: 'total' },
  discord_messages:    { label: 'Messages Discord', platform: 'Discord', type: 'sum' },
  discord_vocal_hours: { label: 'Heures en vocal (Discord)', platform: 'Discord', type: 'sum' },
  instagram_followers: { label: 'Abonnés Instagram', platform: 'Instagram', type: 'total' },
  x_followers:         { label: 'Abonnés X', platform: 'X', type: 'total', manual: true },
  tiktok_followers:    { label: 'Abonnés TikTok', platform: 'TikTok', type: 'total', manual: true },
  loyalty_members:     { label: 'Inscrits K13 Loyalty', platform: 'K13 Loyalty', type: 'total' },
  loyalty_new:         { label: 'Nouveaux inscrits K13 Loyalty', platform: 'K13 Loyalty', type: 'sum' },
  shop_orders:         { label: 'Commandes boutique', platform: 'Boutique', type: 'sum' },
  shop_revenue:        { label: 'Ventes boutique (€)', platform: 'Boutique', type: 'sum' },
};
// Audience par plateforme (camembert du rapport)
const AUDIENCE = ['twitch_followers', 'youtube_subscribers', 'discord_members', 'instagram_followers', 'x_followers', 'tiktok_followers'];

module.exports = { METRICS, AUDIENCE };
