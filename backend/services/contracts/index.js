'use strict';
/**
 * Module « Rappels de fin de contrat » (confidentiel) : assemble les briques avec les vraies dépendances.
 *
 * .env (VPS uniquement) :
 *   CONTRACTS_CHANNEL_ID        active le module : salon privé où le staff dépose les contrats (le bot le LIT seulement)
 *   CONTRACTS_ALERT_CHANNEL_ID  salon staff privé des rappels (défaut : DISCORD_ADMIN_CHANNEL_ID)
 *   CONTRACTS_ROLE_IDS          rôles qui reçoivent les rappels en MP et gèrent /contrat (défaut : DISCORD_ADMIN_ROLE_ID)
 *
 * Seuls le nom, les dates de début et de fin et le lien du message sont conservés. Le texte du message et
 * du PDF est lu en mémoire puis oublié ; rien de son contenu n'est écrit dans les logs.
 */
const fetch = require('node-fetch');
const { PermissionFlagsBits } = require('discord.js');
const { dbGet, dbAll, dbRun } = require('../../models/db');
const { createContractStore } = require('./contract-store');
const { createContractService } = require('./contract-service');
const { createDiscordContracts } = require('./discord-contracts');

const MAX_PDF = 15 * 1024 * 1024;
const list = v => (v || '').split(',').map(s => s.trim()).filter(Boolean);
const config = () => ({
  channelId: process.env.CONTRACTS_CHANNEL_ID || '',
  alertChannelId: process.env.CONTRACTS_ALERT_CHANNEL_ID || process.env.DISCORD_ADMIN_CHANNEL_ID || '',
  roleIds: process.env.CONTRACTS_ROLE_IDS ? list(process.env.CONTRACTS_ROLE_IDS) : list(process.env.DISCORD_ADMIN_ROLE_ID),
});
const isEnabled = () => !!config().channelId;

// PDF lu en mémoire : rien n'est écrit sur le disque
async function readPdf(buffer) {
  const { PDFParse } = require('pdf-parse');
  const parser = new PDFParse({ data: buffer });
  try { return (await parser.getText()).text || ''; } finally { await parser.destroy().catch(() => {}); }
}
async function fetchFile(url) {
  if (!/^https:\/\/(cdn|media)\.discordapp\.(com|net)\//.test(url)) throw new Error('lien Discord attendu');
  const res = await fetch(url, { size: MAX_PDF });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.buffer();
}

function build() {
  const c = config();
  let discord;
  const service = createContractService({
    store: createContractStore({ dbGet, dbAll, dbRun }),
    readPdf,
    notifier: { remind: (ct, s) => discord.notifier.remind(ct, s), askDate: ct => discord.notifier.askDate(ct) },
  });
  discord = createDiscordContracts({ service, channelId: c.channelId, alertChannelId: c.alertChannelId, roleIds: c.roleIds, getClient: () => require('../discord-bot').getClient() });
  return { service, discord };
}

let instance = null;
const get = () => {
  if (!isEnabled()) return null;
  instance ||= build();
  return instance;
};

// Nouveau message dans le salon des contrats (appelé par discord-bot.js) ; journal sans contenu
async function onMessage(message) {
  const m = get();
  if (!m || message.channelId !== config().channelId || message.author?.bot) return false;
  try {
    const r = await m.service.ingest(m.discord.toInput(message, fetchFile));
    if (r.contract) console.log(`[Contrats] Contrat #${r.contract.id} enregistré${r.sure ? '' : ' (date à confirmer par le staff)'}`);
  } catch (e) { console.warn('[Contrats] lecture d\'un message impossible :', e.constructor.name); }
  return true;
}

// Au démarrage : vérifie que le bot ne peut pas écrire dans le salon, puis lit l'historique
async function onReady(client) {
  const m = get();
  if (!m) return;
  try {
    const channel = await client.channels.fetch(config().channelId);
    const perms = channel.permissionsFor(client.user);
    if (!perms?.has(PermissionFlagsBits.ViewChannel) || !perms.has(PermissionFlagsBits.ReadMessageHistory)) {
      return console.warn('[Contrats] Le bot ne peut pas lire le salon des contrats (Voir le salon + Lire l\'historique)');
    }
    if (perms.has(PermissionFlagsBits.SendMessages)) {
      console.warn('[Contrats] ⚠️ Le bot peut écrire dans le salon des contrats : retire-lui « Envoyer des messages » dans ce salon (il n\'y écrit jamais).');
    }
    let before, count = 0;
    for (let page = 0; page < 20; page++) { // 2 000 messages au plus
      const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
      if (!batch.size) break;
      for (const msg of [...batch.values()].reverse()) if (await onMessage(msg)) count++;
      before = batch.last().id;
      if (batch.size < 100) break;
    }
    console.log(`[Contrats] Salon lu (${count} message(s) vérifié(s)), ${m.service.list().length} contrat(s) suivi(s)`);
  } catch (e) { console.warn('[Contrats] lecture du salon impossible :', e.message); }
}

function logStatus() {
  if (!isEnabled()) return console.log('[Contrats] Module désactivé (CONTRACTS_CHANNEL_ID manquant)');
  const c = config();
  console.log(`[Contrats] Module actif : rappels J-60, J-30, J-7, J-0${c.alertChannelId ? '' : ' (aucun salon de rappel : MP seulement)'}${c.roleIds.length ? '' : ' — aucun rôle admin pour les MP'}`);
}

function startScheduler() {
  const m = get();
  if (!m) return;
  const run = () => m.service.tick()
    .then(r => { if (r.sent.length || r.asked.length) console.log(`[Contrats] ${r.sent.length} rappel(s), ${r.asked.length} date(s) demandée(s)`); })
    .catch(e => console.warn('[Contrats] rappels :', e.message));
  setTimeout(run, 2 * 60_000);
  setInterval(run, 60 * 60_000);
}

module.exports = { get, isEnabled, logStatus, startScheduler, onMessage, onReady, config };
