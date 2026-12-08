'use strict';
/**
 * Module « Comptabilité » : assemble les briques avec les vraies dépendances. Gratuit.
 *
 * .env (VPS uniquement) :
 *   COMPTA_CHANNEL_ID     active le module : salon staff privé du récap mensuel
 *   COMPTA_SHEET_ID       Google Sheet « Compta K13 » partagé avec le compte de service (GOOGLE_SERVICE_ACCOUNT_FILE)
 *   COMPTA_STRIPE_SINCE   début de la synchro Stripe, AAAA-MM-JJ (défaut : 1er janvier de l'année en cours)
 *   COMPTA_RECAP_HOUR     heure du récap le 1er du mois, heure de Paris (défaut : 9)
 *   COMPTA_ROLE_IDS       rôles autorisés pour /depense, /recette, /compta (défaut : DISCORD_ADMIN_ROLE_ID)
 *
 * Justificatifs : stockés en privé sur le VPS (data/compta), lien dans le Sheet vers l'admin du site
 * (connexion admin obligatoire). Un compte de service n'a pas d'espace Google Drive : pas de dépôt Drive.
 */
const path = require('path');
const fetch = require('node-fetch');
const { dbGet, dbAll, dbRun } = require('../../models/db');
const { createPrivateFiles } = require('../private-files');
const { createLedgerStore } = require('./ledger-store');
const { createComptaService } = require('./compta-service');
const { createComptaSheet } = require('./compta-sheet');
const { createDiscordCompta } = require('./discord-compta');

const MAX = 8 * 1024 * 1024;
const list = v => (v || '').split(',').map(s => s.trim()).filter(Boolean);
const config = () => ({
  channelId: process.env.COMPTA_CHANNEL_ID || '',
  sheetId: process.env.COMPTA_SHEET_ID || '',
  serviceAccountFile: process.env.GOOGLE_SERVICE_ACCOUNT_FILE || '',
  stripeKey: process.env.STRIPE_SECRET_KEY || '',
  stripeSince: /^\d{4}-\d{2}-\d{2}$/.test(process.env.COMPTA_STRIPE_SINCE || '') ? process.env.COMPTA_STRIPE_SINCE : null,
  recapHour: Math.min(23, Math.max(0, parseInt(process.env.COMPTA_RECAP_HOUR, 10) || 9)),
  roleIds: process.env.COMPTA_ROLE_IDS ? list(process.env.COMPTA_ROLE_IDS) : list(process.env.DISCORD_ADMIN_ROLE_ID),
});
const isEnabled = () => !!config().channelId;
const siteUrl = () => require('../notify').siteUrl();

async function fetchFile(url) {
  if (!/^https:\/\/(cdn|media)\.discordapp\.(com|net)\//.test(url)) throw Object.assign(new Error('Justificatif : fichier Discord attendu.'), { user: true });
  const res = await fetch(url, { size: MAX });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.buffer();
}

function buildSheet(c) {
  if (!c.sheetId || !c.serviceAccountFile) return null;
  try {
    const { createGoogleAuth, loadServiceAccount } = require('../google/auth');
    const { createSheetsClient } = require('../google/sheets');
    const accessToken = createGoogleAuth({ serviceAccount: loadServiceAccount(c.serviceAccountFile), scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
    return createComptaSheet({
      sheets: createSheetsClient({ spreadsheetId: c.sheetId, accessToken }),
      receiptUrl: name => `${siteUrl() || ''}/api/admin/compta/receipts/${name}`,
    });
  } catch (e) { console.warn('[Compta] Google Sheet désactivé :', e.message); return null; }
}

function build() {
  const c = config();
  const store = createLedgerStore({ dbGet, dbAll, dbRun });
  const sheet = buildSheet(c);
  let discord;
  const service = createComptaService({
    store,
    stripe: c.stripeKey ? require('../shop/stripe-api').createStripeApi({ key: c.stripeKey }) : null,
    isJersey: pi => { try { return !!dbGet('SELECT 1 AS x FROM jersey_orders WHERE payment_intent=?', [pi]); } catch { return false; } },
    sheet,
    files: createPrivateFiles({ root: path.join(__dirname, '../../../data/compta') }),
    notifier: { recap: s => discord.notifier.recap(s) },
    stripeSince: c.stripeSince,
  });
  discord = createDiscordCompta({ service, store, channelId: c.channelId, roleIds: c.roleIds, getClient: () => require('../discord-bot').getClient(), fetchFile });
  return { service, discord, sheet: !!sheet, stripe: !!c.stripeKey };
}

let instance = null;
const get = () => {
  if (!isEnabled()) return null;
  instance ||= build();
  return instance;
};

function logStatus() {
  if (!isEnabled()) return console.log('[Compta] Module désactivé (COMPTA_CHANNEL_ID manquant)');
  const m = get();
  console.log(`[Compta] Module actif : Stripe ${m.stripe ? 'oui' : 'non'}, Google Sheet ${m.sheet ? 'oui' : 'non (COMPTA_SHEET_ID ou GOOGLE_SERVICE_ACCOUNT_FILE manquant)'}, récap le 1er à ${config().recapHour}h`);
}

function startScheduler() {
  const m = get();
  if (!m) return;
  // Au démarrage : réécrit le Sheet (onglets créés si besoin)
  setTimeout(() => m.service.mirror(), 45_000);
  const run = () => m.service.tick({ recapHour: config().recapHour })
    .then(d => { if (d.stripe) console.log(`[Compta] ${d.stripe} mouvement(s) Stripe ajouté(s)`); if (d.recap) console.log(`[Compta] Récap ${d.recap} envoyé`); })
    .catch(e => console.warn('[Compta] tâche planifiée :', e.message));
  setTimeout(run, 2 * 60_000);
  setInterval(run, 60 * 60_000);
}

module.exports = { get, isEnabled, logStatus, startScheduler, config };
