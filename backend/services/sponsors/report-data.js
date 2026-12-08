'use strict';
/**
 * Données d'un rapport mensuel : chiffres clés (avec progression), séries sur 12 mois, détail du mois,
 * répartition de l'audience, résultats sportifs et utilisations du code promo du sponsor.
 * Fonctions pures : elles reçoivent les lignes de stats_daily, rien n'est lu ici.
 */
const { METRICS, AUDIENCE } = require('./metrics');

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const SHORT = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];
const isMonth = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m));
const monthLabel = m => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const shortLabel = m => `${SHORT[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`;
function shiftMonth(m, n) { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1)); return d.toISOString().slice(0, 7); }
const monthsUpTo = (m, n) => Array.from({ length: n }, (_, i) => shiftMonth(m, i - n + 1));
const daysIn = m => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).getUTCDate();
const monthRange = m => [`${m}-01`, `${m}-${String(daysIn(m)).padStart(2, '0')}`];

// Valeur d'un indicateur sur un mois selon son type (null s'il n'y a aucune donnée)
function aggregate(rows, metric, month) {
  const values = rows.filter(r => r.metric === metric && r.date.startsWith(month)).map(r => r.value);
  if (!values.length) return null;
  const type = METRICS[metric]?.type;
  if (type === 'sum') return Math.round(values.reduce((s, v) => s + v, 0) * 10) / 10;
  if (type === 'max') return Math.max(...values);
  return rows.filter(r => r.metric === metric && r.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date)).pop().value;
}
const delta = (cur, prev) => (Number.isFinite(cur) && Number.isFinite(prev) && prev !== 0 ? (cur - prev) / Math.abs(prev) * 100 : null);

const TILES = ['twitch_followers', 'discord_members', 'twitch_hours', 'twitch_peak', 'discord_messages', 'loyalty_members',
  'youtube_subscribers', 'instagram_followers', 'x_followers', 'tiktok_followers', 'discord_vocal_hours', 'shop_orders'];

/**
 * @param rows   lignes stats_daily couvrant au moins les 12 mois jusqu'à `month`
 * @param month  « YYYY-MM »
 * @param extra  { sponsor, promoHistory: [{ month, uses, revenue_cents, note }], results: [texte] }
 */
function buildReport(rows, month, { sponsor = null, promoHistory = [], results = [] } = {}) {
  // 12 derniers mois, sans les mois d'avant le début de la collecte (au moins 3 mois affichés)
  const all = monthsUpTo(month, 12);
  const first = all.findIndex(m => rows.some(r => r.date.startsWith(m)));
  const months = all.slice(Math.min(first < 0 ? 9 : first, 9));
  const prev = shiftMonth(month, -1);
  const value = (metric, m = month) => aggregate(rows, metric, m);
  const has = metric => months.some(m => value(metric, m) !== null);
  const series = (metric, name = METRICS[metric].label) => ({ name, values: months.map(m => value(metric, m) ?? NaN) });

  const tiles = TILES.filter(k => value(k) !== null).slice(0, 9)
    .map(k => ({ key: k, label: METRICS[k].label, value: value(k), delta: METRICS[k].type === 'total' || value(k, prev) !== null ? delta(value(k), value(k, prev)) : null }));

  const charts = [];
  const growth = AUDIENCE.filter(has);
  if (growth.length) charts.push({ type: 'line', title: 'Croissance de la communauté', labels: months.map(shortLabel), series: growth.map(k => series(k, METRICS[k].platform)) });
  for (const [metric, title] of [['twitch_hours', 'Heures regardées sur Twitch, mois par mois'], ['discord_messages', 'Messages sur le Discord, mois par mois'],
    ['loyalty_new', 'Nouveaux inscrits K13 Loyalty, mois par mois'], ['shop_revenue', 'Ventes boutique (€), mois par mois']]) {
    if (has(metric)) charts.push({ type: 'bar', title, labels: months.map(shortLabel), series: [series(metric)] });
  }
  // Détail du mois, jour par jour
  const [from] = monthRange(month);
  const days = Array.from({ length: daysIn(month) }, (_, i) => `${from.slice(0, 8)}${String(i + 1).padStart(2, '0')}`);
  const daily = metric => days.map(d => rows.find(r => r.metric === metric && r.date === d)?.value ?? NaN);
  const dailyMetrics = ['discord_messages', 'twitch_hours'].filter(k => daily(k).some(Number.isFinite));
  if (dailyMetrics.length) charts.push({ type: 'line', title: `Activité jour par jour (${monthLabel(month)})`, labels: days.map(d => String(Number(d.slice(8)))), series: dailyMetrics.map(k => ({ name: METRICS[k].label, values: daily(k) })) });
  const audience = AUDIENCE.map(k => ({ name: METRICS[k].platform, value: value(k) || 0 })).filter(i => i.value > 0);
  if (audience.length) charts.push({ type: 'pie', title: 'Audience par plateforme', items: audience });
  const time = [['Twitch (heures regardées)', value('twitch_hours')], ['Discord (heures en vocal)', value('discord_vocal_hours')]].filter(([, v]) => v > 0);
  if (time.length > 1) charts.push({ type: 'pie', title: 'Temps passé avec K13 ce mois-ci (heures)', items: time.map(([name, v]) => ({ name, value: v })) });

  const promo = sponsor?.promo_code ? {
    code: sponsor.promo_code,
    current: promoHistory.find(p => p.month === month) || null,
    history: months.map(m => promoHistory.find(p => p.month === m)?.uses ?? 0),
  } : null;
  if (promo && promo.history.some(v => v > 0)) charts.push({ type: 'bar', title: `Utilisations du code ${promo.code}`, labels: months.map(shortLabel), series: [{ name: 'Utilisations', values: promo.history }] });

  return { month, monthLabel: monthLabel(month), sponsor, tiles, charts, results, promo };
}

module.exports = { buildReport, aggregate, monthLabel, shortLabel, shiftMonth, monthsUpTo, monthRange, isMonth };
