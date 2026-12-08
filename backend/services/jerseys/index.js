'use strict';
/**
 * Module « Commandes maillots » : assemble les briques avec les vraies dépendances.
 *
 * .env (VPS uniquement) :
 *   STRIPE_WEBHOOK_SECRET        active le module (secret whsec_… du webhook Stripe)
 *   STRIPE_SECRET_KEY            déjà utilisé par la boutique
 *   GOOGLE_SERVICE_ACCOUNT_FILE  clé JSON du compte de service (ex. /app/data/google-service-account.json)
 *   JERSEY_SHEET_ID              ID du Google Sheet des commandes (sans lui : pas d'écriture Sheet)
 *   JERSEY_REWARD_POINTS         points offerts par commande de maillots (défaut 20000)
 *   JERSEY_ROLE_ID               rôle Discord offert (défaut K13 Ultra)
 *   JERSEY_STAFF_CHANNEL_ID      salon staff (défaut DISCORD_ADMIN_CHANNEL_ID)
 */
const { dbGet, dbAll, dbRun } = require('../../models/db');
const { createStripeApi } = require('../shop/stripe-api');
const { createGoogleAuth, loadServiceAccount } = require('../google/auth');
const { createSheetsClient } = require('../google/sheets');
const { parseOrder } = require('./order-parser');
const { createOrderStore } = require('./order-store');
const { createBuyerMatcher } = require('./buyer-matcher');
const { createRewarder } = require('./rewards');
const { createJerseySheet } = require('./jersey-sheet');
const { createStaffNotifier } = require('./staff-notifier');
const { createJerseyService } = require('./jersey-service');

const DEFAULT_ROLE_ID = '1247947119638085772'; // K13 Ultra
const DEFAULT_POINTS = 20000;

const config = () => ({
  webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  stripeKey: process.env.STRIPE_SECRET_KEY || '',
  points: Number.parseInt(process.env.JERSEY_REWARD_POINTS, 10) || DEFAULT_POINTS,
  roleId: process.env.JERSEY_ROLE_ID || DEFAULT_ROLE_ID,
  staffChannelId: process.env.JERSEY_STAFF_CHANNEL_ID || process.env.DISCORD_ADMIN_CHANNEL_ID || '',
  serviceAccountFile: process.env.GOOGLE_SERVICE_ACCOUNT_FILE || '',
  sheetId: process.env.JERSEY_SHEET_ID || '',
});

const isEnabled = () => { const c = config(); return !!(c.webhookSecret && c.stripeKey); };

function buildSheet(c) {
  if (!c.serviceAccountFile || !c.sheetId) {
    console.log('[Maillots] Google Sheet désactivé (GOOGLE_SERVICE_ACCOUNT_FILE ou JERSEY_SHEET_ID manquant)');
    return null;
  }
  try {
    const accessToken = createGoogleAuth({ serviceAccount: loadServiceAccount(c.serviceAccountFile), scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
    return createJerseySheet({ sheets: createSheetsClient({ spreadsheetId: c.sheetId, accessToken }) });
  } catch (e) {
    console.warn('[Maillots] Google Sheet désactivé :', e.message);
    return null;
  }
}

// Recherche d'un pseudo parmi les membres du serveur (nom d'utilisateur, nom global ou surnom)
async function findGuildMemberId(name) {
  const client = require('../discord-bot').getClient();
  if (!client?.isReady() || !process.env.DISCORD_GUILD_ID) return null;
  const guild = await client.guilds.fetch(process.env.DISCORD_GUILD_ID);
  const found = await guild.members.search({ query: name, limit: 10 });
  const n = name.toLowerCase();
  const m = found.find(x => [x.user.username, x.user.globalName, x.nickname].some(v => v && v.toLowerCase() === n));
  return m?.id || null;
}

function build() {
  const c = config();
  const stripe = createStripeApi({ key: c.stripeKey });
  const store = createOrderStore({ dbGet, dbAll, dbRun });
  const getUser = id => (id ? dbGet('SELECT id,username,discord_id,discord_username,email FROM users WHERE id=?', [id]) : undefined);
  const { addPoints } = require('../challenges');
  const { assignRole } = require('../discord');
  const notify = require('../notify');

  return createJerseyService({
    store,
    getUser,
    sheet: buildSheet(c),
    async loadOrder(sessionId) {
      const id = encodeURIComponent(sessionId);
      const [session, items] = await Promise.all([
        stripe.get(`/checkout/sessions/${id}`),
        stripe.get(`/checkout/sessions/${id}/line_items`, { limit: 100, expand: ['data.price.product'] }),
      ]);
      return parseOrder(session, items.data);
    },
    matchBuyer: createBuyerMatcher({
      userByDiscordId: did => dbGet('SELECT id,discord_id FROM users WHERE discord_id=?', [did]),
      userByDiscordName: name => dbGet('SELECT id,discord_id FROM users WHERE LOWER(discord_username)=LOWER(?) OR LOWER(username)=LOWER(?)', [name, name]),
      userByEmail: email => dbGet('SELECT id,discord_id FROM users WHERE email=?', [email]),
      findGuildMemberId,
    }),
    reward: createRewarder({ store, addPoints, assignRole, points: c.points, roleId: c.roleId }),
    notifier: createStaffNotifier({
      points: c.points,
      adminUrl: notify.siteUrl,
      async getChannel() {
        if (!c.staffChannelId || !notify.ready()) return null;
        return require('../discord-bot').getClient().channels.fetch(c.staffChannelId);
      },
    }),
  });
}

let service = null;
// Service unique, créé à la première utilisation (après initDb) ; null si le module est désactivé
function get() {
  if (!isEnabled()) return null;
  service ||= build();
  return service;
}

function logStatus() {
  if (isEnabled()) console.log('[Maillots] Module actif (webhook Stripe /api/shop/webhook)');
  else console.log('[Maillots] Module désactivé (STRIPE_WEBHOOK_SECRET ou STRIPE_SECRET_KEY manquant)');
}

module.exports = { get, isEnabled, logStatus, config };
