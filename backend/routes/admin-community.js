'use strict';
/**
 * Admin → onglet Communauté (monté sous /api/admin/community, déjà protégé par requireAdmin) :
 * statistiques de rétention et graphiques, grinders, candidatures, pronos, textes, réglages et commandes.
 */
const express = require('express');
const community = require('../services/community');
const charts = require('../services/charts');
const { TEXTS, SETTINGS, PRONO_CHOICES } = require('../services/community/defaults');

const router = express.Router();
const mod = res => {
  const m = community.get();
  if (!m) res.json({ ok: true, enabled: false, message: 'Module Communauté désactivé (DISCORD_GUILD_ID manquant ou COMMUNITY_ENABLED=0).' });
  return m;
};
const route = fn => async (req, res) => {
  const m = mod(res); if (!m) return;
  try { res.json({ ok: true, enabled: true, ...(await fn(m, req)) }); }
  catch (e) { res.json({ ok: false, message: e.message }); }
};
const days = req => Math.min(120, Math.max(1, parseInt(req.query.days, 10) || 30));
async function grinderCount(m) {
  const s = m.config.settings();
  const n = async r => (r ? (await m.guild.membersWithRole(r).catch(() => [])).length : 0);
  return { fortnite: await n(s.roles.grinderFortnite), brawlstars: await n(s.roles.grinderBrawl) };
}

router.get('/', route(async m => {
  let meta = null;
  try { meta = m.guild.meta(); } catch {}
  return {
    settings: m.config.settings(), defaults: SETTINGS, texts: m.config.texts(), commandLabels: m.config.commandLabels(),
    meta, botReady: !!meta, pronoChoices: PRONO_CHOICES,
  };
}));

router.get('/stats', route(async (m, req) => {
  let members = null;
  try { members = m.guild.meta()?.members ?? null; } catch {}
  const g = await grinderCount(m);
  return { stats: m.retention.stats({ days: days(req), members, grinders: g.fortnite + g.brawlstars }), grinders: g, trackingSince: m.store.getKV('community_tracking_since') };
}));

// Graphiques PNG (charte K13) : arrivées/départs, ancienneté au départ, activité, parcours
router.get('/chart/:name', async (req, res) => {
  const m = community.get();
  if (!m) return res.status(404).end();
  try {
    const st = m.retention.stats({ days: days(req) });
    const lbl = d => d.slice(8, 10) + '/' + d.slice(5, 7);
    let png;
    switch (req.params.name.replace(/\.png$/, '')) {
      case 'flux': png = await charts.barChart({ title: 'Arrivées et départs par jour', labels: st.series.map(x => lbl(x.date)), series: [{ name: 'Arrivées', values: st.series.map(x => x.joins) }, { name: 'Départs', values: st.series.map(x => x.leaves), color: '#E07A5F' }] }, { width: 1200, height: 460 }); break;
      case 'anciennete': png = await charts.barChart({ title: 'Départs selon le temps passé sur le serveur', labels: st.byTenure.map(x => x.label), series: [{ name: 'Départs', values: st.byTenure.map(x => x.count), color: '#E07A5F' }] }, { width: 1000, height: 420 }); break;
      case 'activite': png = await charts.lineChart({ title: 'Membres actifs par jour (message ou vocal)', labels: st.activitySeries.map(x => lbl(x.date)), series: [{ name: 'Membres actifs', values: st.activitySeries.map(x => x.members) }] }, { width: 1200, height: 420 }); break;
      case 'messages': png = await charts.lineChart({ title: 'Messages par jour', labels: st.activitySeries.map(x => lbl(x.date)), series: [{ name: 'Messages', values: st.activitySeries.map(x => x.messages) }] }, { width: 1000, height: 420 }); break;
      case 'vocal': png = await charts.lineChart({ title: 'Heures de vocal par jour', labels: st.activitySeries.map(x => lbl(x.date)), series: [{ name: 'Heures de vocal', values: st.activitySeries.map(x => x.vocalHours) }] }, { width: 1000, height: 420 }); break;
      case 'parcours': png = await charts.pieChart({ title: 'Nouveaux : vers le grind ?', items: [{ name: 'Ont postulé grinder', value: st.paths[0].count }, { name: '« Plus tard »', value: st.paths[1].count }, { name: 'Pas de réponse', value: st.paths[2].count, color: '#9BB7B7' }] }, { width: 1000, height: 420 }); break;
      case 'retention': png = await charts.barChart({ title: 'Nouveaux encore présents (%)', labels: ['J+1', 'J+7', 'J+30'], series: [{ name: '%', values: [st.retention.d1.rate, st.retention.d7.rate, st.retention.d30.rate].map(v => v ?? 0) }] }, { width: 800, height: 420 }); break;
      default: return res.status(404).end();
    }
    res.set('Content-Type', 'image/png').set('Cache-Control', 'no-store').send(png);
  } catch (e) { res.status(500).json({ ok: false, message: e.message }); }
});

router.get('/grinders', route(async (m, req) => {
  const game = req.query.game === 'brawlstars' ? 'brawlstars' : 'fortnite';
  const g = m.grinders.game(game);
  return { game, label: g.label, tiers: g.tiers.length, rows: g.role ? await m.grinders.report(game, days(req)) : [] };
}));
router.post('/grinders/:id/tier', route(async (m, req) => {
  const r = await m.grinders.promote(req.params.id, req.body.game, parseInt(req.body.tier, 10));
  if (req.body.dm !== false) await m.guild.dm(req.params.id, { content: r.dm }).catch(() => {});
  return {};
}));
router.post('/grinders/weekly', route(async m => ({ sent: await m.discord.weekly() })));

router.get('/applications', route(async m => ({ applications: m.store.applications({ limit: 100 }) })));
router.post('/applications/:id/:action', route(async (m, req) => {
  const id = parseInt(req.params.id, 10), by = 'Admin (site)';
  const a = req.params.action;
  if (a === 'accept') return { application: await m.applications.accept(id, { by, guildId: m.guildId }) };
  if (a === 'refuse') return { application: await m.applications.refuse(id, { by, reason: req.body.reason || '' }) };
  if (a === 'close') return { application: await m.applications.close(id) };
  if (a === 'waive') return { application: await m.applications.waive(id, { by }) };
  if (a === 'codeok') return { application: await m.applications.setCode(id, true, { by }) };
  if (a === 'codeko') return { application: await m.applications.setCode(id, false, { by }) };
  throw new Error('Action inconnue.');
}));
router.post('/panel', route(async (m, req) => {
  const channelId = String(req.body.channelId || '');
  if (!/^\d{15,21}$/.test(channelId)) throw new Error('Choisis un salon.');
  await m.guild.send(channelId, m.applications.panel());
  return {};
}));

router.get('/pronos', route(async m => ({ pronos: m.store.pronos().map(p => ({ ...p, votes: m.store.votes(p.id).length })) })));
router.post('/pronos/:id/resolve', route(async (m, req) => ({ result: await m.pronos.resolve(parseInt(req.params.id, 10), parseInt(req.body.place, 10)) })));
router.post('/pronos/:id/cancel', route(async (m, req) => { await m.pronos.cancel(parseInt(req.params.id, 10)); return {}; }));

router.put('/settings', route(async (m, req) => ({ settings: m.config.saveSettings(req.body || {}) })));
router.post('/settings/reset', route(async m => ({ settings: m.config.resetSettings() })));
router.put('/texts/:key', route(async (m, req) => {
  if (!TEXTS[req.params.key]) throw new Error('Texte inconnu.');
  m.config.saveText(req.params.key, req.body.text);
  return { texts: m.config.texts() };
}));
router.delete('/texts/:key', route(async (m, req) => { m.config.resetText(req.params.key); return { texts: m.config.texts() }; }));

module.exports = router;
