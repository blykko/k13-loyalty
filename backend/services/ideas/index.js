'use strict';
/**
 * Module « Idées de contenu » : digest du lundi dans le salon comm. Gratuit et sans IA : les idées viennent
 * d'une banque de modèles complétée avec l'actu de la semaine (fortnite-api.com, Google Trends, planning,
 * résultats du Studio). Une génération par Claude serait possible mais payante : non activée.
 *
 * .env (VPS uniquement) :
 *   IDEAS_CHANNEL_ID   active le module : salon comm où part le digest
 *   IDEAS_POST_HOUR    heure du digest le lundi, heure de Paris (défaut : 10)
 *   (accès à /idees : rôles du Studio, STUDIO_ROLE_IDS)
 */
const { dbGet, dbAll, dbRun } = require('../../models/db');
const S = require('./sources');
const { createIdeasStore, createIdeasService } = require('./ideas-service');
const { createDiscordIdeas } = require('./discord-ideas');

const config = () => ({
  channelId: process.env.IDEAS_CHANNEL_ID || '',
  hour: Math.min(23, Math.max(0, parseInt(process.env.IDEAS_POST_HOUR, 10) || 10)),
});
const isEnabled = () => !!config().channelId;

// Données K13 : compétitions de la semaine (Planning), derniers résultats et joueurs (posts publiés du Studio)
const context = {
  competitions() {
    const p = require('../planning').get();
    if (!p) return [];
    return p.service.week().days.flatMap(d => d.events.map(e => ({ name: e.name, day: d.dayLabel.replace(/\.$/, '') })));
  },
  results() {
    const rows = dbAll(`SELECT kind, data FROM studio_posts WHERE status='published' AND kind IN ('result','qualif','cash','live_top1','final')
      AND created_at >= datetime('now','-30 days') ORDER BY id DESC LIMIT 10`);
    const { CUPS, FORMATS } = require('../studio/cups');
    return rows.map(r => {
      const d = JSON.parse(r.data || '{}');
      const cup = d.cupName || [CUPS[d.cup]?.label, FORMATS[d.format]].filter(Boolean).join(' ') || 'cup';
      if (r.kind === 'qualif') return `la qualif en ${cup}`;
      if (r.kind === 'live_top1') return 'le Top 1 en live';
      return d.top ? `Top ${d.top} en ${cup}` : `notre résultat en ${cup}`;
    });
  },
  players() {
    const rows = dbAll("SELECT data FROM studio_posts WHERE status='published' AND created_at >= datetime('now','-60 days') ORDER BY id DESC LIMIT 30");
    return [...new Set(rows.flatMap(r => (JSON.parse(r.data || '{}').players || []).map(p => p.name || p.handle)).filter(Boolean))].slice(0, 10);
  },
};

function build() {
  const c = config();
  let discord;
  const service = createIdeasService({
    sources: { news: () => S.fortniteNews(), fresh: () => S.fortniteNew(), trends: () => S.gamingTrends() },
    context,
    store: createIdeasStore({ dbGet, dbAll, dbRun }),
    notifier: { send: d => discord.notifier.send(d) },
  });
  discord = createDiscordIdeas({ service, channelId: c.channelId, roleIds: require('../studio').config().roleIds || [], getClient: () => require('../discord-bot').getClient() });
  return { service, discord };
}

let instance = null;
const get = () => {
  if (!isEnabled()) return null;
  instance ||= build();
  return instance;
};

function logStatus() {
  if (!isEnabled()) return console.log('[Idées] Module désactivé (IDEAS_CHANNEL_ID manquant)');
  console.log(`[Idées] Module actif : digest le lundi à ${config().hour}h (banque de modèles, sans IA payante)`);
}

function startScheduler() {
  const m = get();
  if (!m) return;
  const run = () => m.service.tick({ hour: config().hour })
    .then(d => { if (d) console.log(`[Idées] Digest de la semaine du ${d.week} envoyé${d.errors.length ? ` (sources en panne : ${d.errors.join(' | ')})` : ''}`); })
    .catch(e => console.warn('[Idées] digest :', e.message));
  setTimeout(run, 3 * 60_000);
  setInterval(run, 30 * 60_000);
}

module.exports = { get, isEnabled, logStatus, startScheduler, config, context };
