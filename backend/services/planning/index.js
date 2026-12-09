'use strict';
/**
 * Module « Planning hebdo des compétitions et des casts » : assemble les briques avec les vraies dépendances.
 * Gratuit : les compétitions viennent du copier-coller de Fortnite Tracker (le site bloque les robots).
 *
 * .env (VPS uniquement) :
 *   PLANNING_CHANNEL_ID        active le module : salon des casters (sur ce serveur ou un autre où est le bot)
 *   PLANNING_GUILD_ID          serveur de ce salon, si ce n'est pas DISCORD_GUILD_ID (pour la commande /planning)
 *   PLANNING_CASTER_ROLE_IDS   rôles qui peuvent répondre « Je caste » (vide = tout le monde dans le salon)
 *   PLANNING_STAFF_ROLE_IDS    rôles qui gèrent le planning (défaut : rôles du Studio + rôle admin)
 *   PLANNING_POST_HOUR         heure de publication du lundi, heure de Paris (défaut : 9)
 *   PLANNING_REMIND_HOURS      rappel aux casters « Je caste », en heures avant la cup (défaut : 5 ; 0 = aucun rappel)
 *   PLANNING_ICS_URL           lien iCal Fortnite Tracker, importé chaque lundi avant la publication (optionnel :
 *                              le site peut refuser le serveur ; sinon on importe le fichier .ics à la main)
 */
const path = require('path');
const fetch = require('node-fetch');
const { dbGet, dbAll, dbRun } = require('../../models/db');
const { parisDate } = require('../time');
const { createStudioFiles } = require('../studio/files');
const { createPlanningStore } = require('./planning-store');
const { createPlanningService } = require('./planning-service');
const { renderPlanning } = require('./planning-render');
const { createDiscordPlanning } = require('./discord-planning');
const { createEpicImages } = require('./epic-images');

const UPLOADS = path.join(__dirname, '../../../frontend/public/uploads');
const MAX_DOWNLOAD = 8 * 1024 * 1024;
const list = v => (v || '').split(',').map(s => s.trim()).filter(Boolean);

const config = () => ({
  channelId: process.env.PLANNING_CHANNEL_ID || '',
  guildId: process.env.PLANNING_GUILD_ID || '',
  casterRoleIds: list(process.env.PLANNING_CASTER_ROLE_IDS),
  staffRoleIds: [...(process.env.PLANNING_STAFF_ROLE_IDS ? list(process.env.PLANNING_STAFF_ROLE_IDS) : require('../studio').config().roleIds),
    process.env.DISCORD_ADMIN_ROLE_ID].filter(Boolean),
  postHour: Math.min(23, Math.max(0, parseInt(process.env.PLANNING_POST_HOUR, 10) || 9)),
  icsUrl: process.env.PLANNING_ICS_URL || '',
  remindHours: Math.max(0, parseFloat(process.env.PLANNING_REMIND_HOURS ?? '5') || 0),
});
const isEnabled = () => !!config().channelId;
const siteUrl = () => require('../notify').siteUrl();

// Fichier ou image envoyé sur Discord : téléchargé depuis le CDN Discord uniquement
async function fetchFile(url) {
  if (!/^https:\/\/(cdn|media)\.discordapp\.(com|net)\//.test(url)) throw new Error('Fichier : lien Discord attendu.');
  const res = await fetch(url, { size: MAX_DOWNLOAD });
  if (!res.ok) throw new Error('Fichier introuvable.');
  return res.buffer();
}

// Image officielle d'une cup : CDN d'Epic uniquement, 8 Mo au plus
async function downloadImage(url) {
  if (!/^https:\/\/[\w.-]+\.(unrealengine|epicgames)\.com\//.test(url)) throw new Error('lien Epic attendu');
  const res = await fetch(url, { size: MAX_DOWNLOAD, timeout: 20000 });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.buffer();
}

// Calendrier iCal Fortnite Tracker (seul hôte autorisé), 2 Mo au plus
async function fetchCalendar(url) {
  if (!/^https:\/\/(www\.)?fortnitetracker\.com\//i.test(url)) throw new Error('lien Fortnite Tracker attendu');
  const res = await fetch(url, { size: 2 * 1024 * 1024, timeout: 20000, headers: { 'User-Agent': 'K13-Loyalty (planning)', Accept: 'text/calendar' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

function build() {
  const c = config();
  const epic = createEpicImages({ fetchJson: url => fetch(url, { timeout: 20000, size: 8 * 1024 * 1024 }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }) });
  const files = createStudioFiles({ root: UPLOADS, publicUrl: siteUrl, folder: 'planning' });
  const notifier = { send: w => discord.notifier.send(w), refresh: w => discord.notifier.refresh(w), remind: r => discord.notifier.remind(r) };
  const service = createPlanningService({
    store: createPlanningStore({ dbGet, dbAll, dbRun }),
    files,
    render: renderPlanning,
    notifier,
    studio: () => require('../studio').get()?.service || null,
    fetchCalendar,
    calendarUrl: c.icsUrl,
    officialImage: name => epic.find(name),
    downloadImage,
  });
  const discord = createDiscordPlanning({
    service,
    channelId: c.channelId,
    staffRoleIds: c.staffRoleIds,
    casterRoleIds: c.casterRoleIds,
    getClient: () => require('../discord-bot').getClient(),
    fetchFile,
    adminUrl: () => (siteUrl() ? `${siteUrl()}/admin.html#planning` : null),
    today: () => parisDate(),
  });
  return { service, discord, files };
}

let instance = null;
const get = () => {
  if (!isEnabled()) return null;
  instance ||= build();
  return instance;
};

function logStatus() {
  if (!isEnabled()) return console.log('[Planning] Module désactivé (PLANNING_CHANNEL_ID manquant)');
  const c = config();
  console.log(`[Planning] Module actif : salon ${c.channelId}, publication le lundi à ${c.postHour}h, ${c.remindHours ? `rappel aux casters ${c.remindHours} h avant` : 'sans rappel aux casters'}`);
}

// Vérifie toutes les 10 minutes s'il faut poster le planning du lundi
function startScheduler() {
  const p = get();
  if (!p) return;
  const run = () => p.service.tick({ hour: config().postHour })
    .then(w => w && console.log(`[Planning] Planning du ${w.period} publié`))
    .catch(e => console.warn('[Planning] publication du lundi :', e.message));
  // Au démarrage puis toutes les 6 h : cups importées remises aux règles actuelles (cash seulement, rounds
  // rassemblés) et images officielles Fortnite ajoutées aux cartes qui n'en ont pas
  const tidy = () => p.service.tidy()
    .then(r => (r.removed || r.merged || r.renamed || r.images) && console.log(`[Planning] Nettoyage : ${r.removed} cup(s) retirée(s), ${r.merged} round(s) rassemblé(s), ${r.renamed} nom(s) simplifié(s), ${r.images} image(s) Fortnite`))
    .catch(e => console.warn('[Planning] nettoyage :', e.message));
  setTimeout(tidy, 20_000);
  setInterval(tidy, 6 * 60 * 60_000);
  // Rappels aux casters « Je caste » (vérifiés toutes les 10 minutes)
  const remind = () => p.service.remind({ hours: config().remindHours })
    .then(n => n && console.log(`[Planning] ${n} rappel(s) envoyé(s) aux casters`))
    .catch(e => console.warn('[Planning] rappels :', e.message));
  setTimeout(run, 60_000);
  setInterval(run, 10 * 60_000);
  setTimeout(remind, 90_000);
  setInterval(remind, 10 * 60_000);
}

module.exports = { get, isEnabled, logStatus, config, startScheduler };
