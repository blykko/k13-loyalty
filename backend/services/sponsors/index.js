'use strict';
/**
 * Module « Rapports sponsors » : assemble les briques avec les vraies dépendances.
 * Sans frais : Twitch, YouTube et Instagram par leurs API gratuites, X et TikTok saisis à la main.
 *
 * .env (VPS uniquement) :
 *   SPONSOR_REPORT_CHANNEL_ID  active le module : salon staff où sont déposés les rapports à relire
 *   SPONSOR_REPORT_HOUR        heure de génération le 1er du mois, heure de Paris (défaut : 9)
 *   YOUTUBE_API_KEY            clé API YouTube Data v3 (gratuite, Google Cloud) — optionnelle
 *   YOUTUBE_CHANNEL_ID         ID de la chaîne YouTube K13 (UC…) — optionnel
 *   (Twitch : TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET / TWITCH_CHANNEL_LOGIN ; Instagram : INSTAGRAM_USER_ID / INSTAGRAM_ACCESS_TOKEN)
 */
const path = require('path');
const { EmbedBuilder, AttachmentBuilder } = require('discord.js');
const { dbGet, dbAll, dbRun } = require('../../models/db');
const { createPrivateFiles } = require('../private-files');
const { createStatsStore } = require('./stats-store');
const { createSponsorService } = require('./sponsor-service');
const S = require('./sources');
const render = require('./report-render');
const { monthRange } = require('./report-data');

const config = () => ({
  channelId: process.env.SPONSOR_REPORT_CHANNEL_ID || '',
  hour: Math.min(23, Math.max(0, parseInt(process.env.SPONSOR_REPORT_HOUR, 10) || 9)),
  youtubeKey: process.env.YOUTUBE_API_KEY || '',
  youtubeChannel: process.env.YOUTUBE_CHANNEL_ID || '',
});
const isEnabled = () => !!config().channelId;
const client = () => require('../discord-bot').getClient();

// Résultats sportifs du mois : posts du Studio validés (résultats, qualifs, cash, top 1)
function studioResults(month) {
  const [from, to] = monthRange(month);
  let rows = [];
  try {
    rows = dbAll(`SELECT kind, data, caption, created_at FROM studio_posts WHERE status='published' AND kind IN ('result','qualif','cash','live_top1','final')
      AND date(created_at) BETWEEN ? AND ? ORDER BY created_at`, [from, to]);
  } catch { return []; }
  const { CUPS, FORMATS } = require('../studio/cups');
  return rows.map(r => {
    const d = JSON.parse(r.data || '{}');
    const cup = d.cupName || [FORMATS[d.format], CUPS[d.cup]?.label].filter(Boolean).join(' ');
    const line = String(r.caption || '').split('\n')[0].replace(/\s+/g, ' ').trim();
    return `${r.created_at.slice(8, 10)}/${r.created_at.slice(5, 7)} · ${cup} : ${line}`;
  });
}

function build() {
  const c = config();
  const tw = require('../twitch');
  const twitch = process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CHANNEL_LOGIN
    ? S.twitchSource({ clientId: process.env.TWITCH_CLIENT_ID, getAppToken: tw.getAppToken, getBroadcasterId: tw.getBroadcasterId }) : null;
  const sources = [
    twitch,
    S.youtubeSource({ apiKey: c.youtubeKey, channelId: c.youtubeChannel }),
    S.instagramSource({ userId: process.env.INSTAGRAM_USER_ID, accessToken: process.env.INSTAGRAM_ACCESS_TOKEN }),
    S.discordSource({ getMemberCount: async () => {
      const cl = client();
      if (!cl?.isReady() || !process.env.DISCORD_GUILD_ID) throw new Error('bot non connecté');
      return (await cl.guilds.fetch({ guild: process.env.DISCORD_GUILD_ID, withCounts: true })).approximateMemberCount;
    } }),
    S.localSource({ dbGet }),
  ].filter(Boolean);

  // Dépôt dans le salon staff : relecture avant envoi au sponsor (jamais d'envoi automatique au sponsor)
  const notifier = {
    async send(report, { pdf, html, base }) {
      const cl = client();
      if (!cl?.isReady()) return false;
      const channel = await cl.channels.fetch(c.channelId);
      const embed = new EmbedBuilder().setColor(0x12AAAA)
        .setTitle(`📊 Rapport ${report.monthLabel}${report.sponsor ? ` · ${report.sponsor.name}` : ''}`)
        .setDescription('À relire avant de l\'envoyer au sponsor (rien n\'est envoyé automatiquement).')
        .addFields(report.tiles.slice(0, 6).map(t => ({ name: t.label, value: `${Math.round(t.value).toLocaleString('fr-FR')}${Number.isFinite(t.delta) ? ` (${t.delta >= 0 ? '+' : ''}${t.delta.toFixed(1)} %)` : ''}`, inline: true })));
      await channel.send({ embeds: [embed], files: [new AttachmentBuilder(pdf, { name: `${base}.pdf` }), new AttachmentBuilder(html, { name: `${base}.html` })] });
      return true;
    },
  };

  const service = createSponsorService({
    store: createStatsStore({ dbGet, dbAll, dbRun }),
    sources, twitch, render,
    files: createPrivateFiles({ root: path.join(__dirname, '../../../data/sponsors') }),
    notifier,
    results: studioResults,
  });
  return { service, sources: sources.map(s => s.name) };
}

let instance = null;
const get = () => {
  if (!isEnabled()) return null;
  instance ||= build();
  return instance;
};

function logStatus() {
  if (!isEnabled()) return console.log('[Sponsors] Module désactivé (SPONSOR_REPORT_CHANNEL_ID manquant)');
  console.log(`[Sponsors] Module actif : sources ${get().sources.join(', ')} ; rapports le 1er du mois à ${config().hour}h`);
}

function startScheduler() {
  const s = get();
  if (!s) return;
  const run = () => s.service.tick({ reportHour: config().hour })
    .then(d => { if (d.collected?.errors?.length) console.warn('[Sponsors] collecte :', d.collected.errors.join(' | ')); if (d.reports) console.log(`[Sponsors] ${d.reports.length} rapport(s) généré(s)`); })
    .catch(e => console.warn('[Sponsors] tâche planifiée :', e.message));
  setTimeout(run, 90_000);
  setInterval(run, 10 * 60_000);
}

module.exports = { get, isEnabled, logStatus, startScheduler, config, studioResults };
