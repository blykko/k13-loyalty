'use strict';
/**
 * Stats du K13 Tycoon pour l'admin : qui joue, combien de temps, où les gens décrochent, ce qui se vend.
 * Sources : tycoon_events (sessions, minutes actives, tuto, fenêtres, offres), les parties (tycoon) et les achats.
 * Les événements n'existent que depuis leur mise en place : avant, seules les parties et les achats comptent.
 */
const E = require('../../frontend/public/js/tycoon-engine');
const { dbAll } = require('../models/db');

const DAY = 864e5;
const parisDay = t => new Date(t).toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' });
const sqlTime = s => Date.parse(String(s).replace(' ', 'T') + 'Z');
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

function analytics(days = 14) {
  const now = Date.now(), from = now - days * DAY;
  const games = dbAll('SELECT t.user_id, t.data, t.created_at, t.updated_at, u.discord_username, u.username FROM tycoon t LEFT JOIN users u ON u.id=t.user_id');
  const ev = dbAll('SELECT user_id, name, data, session, at FROM tycoon_events WHERE at>=? ORDER BY at', [now - 60 * DAY]);
  const buys = dbAll("SELECT user_id, amount_cents, gems, flash, created_at FROM tycoon_purchases WHERE status='paid'");

  // ── Joueurs ──
  const players = games.map(g => {
    let s = null; try { s = JSON.parse(g.data); } catch {}
    return { id: g.user_id, name: g.discord_username || g.username || `#${g.user_id}`, created: sqlTime(g.created_at), seen: sqlTime(g.updated_at), cups: s?.stats?.cups || 0, tuto: s?.tuto, moves: s?.moves || 0, poles: s ? E.openPoles(s) : 0, nPlayers: s?.players?.length || 0 };
  });
  const seenBy = new Map(players.map(p => [p.id, new Set()]));
  for (const e of ev) { if (!seenBy.has(e.user_id)) seenBy.set(e.user_id, new Set()); seenBy.get(e.user_id).add(parisDay(e.at)); }
  for (const p of players) { seenBy.get(p.id).add(parisDay(p.seen)); seenBy.get(p.id).add(parisDay(p.created)); }

  // ── Par jour : nouveaux, actifs, ventes ──
  const daysList = Array.from({ length: days }, (_, k) => parisDay(now - (days - 1 - k) * DAY));
  const perDay = daysList.map(d => ({
    day: d,
    new: players.filter(p => parisDay(p.created) === d).length,
    active: [...seenBy.values()].filter(set => set.has(d)).length,
    sessions: new Set(ev.filter(e => e.name === 'session' && parisDay(e.at) === d).map(e => e.session)).size,
    cents: buys.filter(b => parisDay(sqlTime(b.created_at)) === d).reduce((t, b) => t + b.amount_cents, 0),
  }));

  // ── Sessions : durée = minutes actives (1 « beat » par minute visible) ──
  const sess = new Map();
  for (const e of ev) {
    if (!e.session) continue;
    const x = sess.get(e.session) || { user: e.user_id, start: e.at, end: e.at, beats: 0 };
    x.end = Math.max(x.end, e.at); x.start = Math.min(x.start, e.at); if (e.name === 'beat') x.beats++;
    sess.set(e.session, x);
  }
  const sessList = [...sess.values()].filter(x => x.start >= from);
  const lengths = sessList.map(x => Math.max(x.beats, Math.round((x.end - x.start) / 60e3)));
  const buckets = [['< 1 min', 0, 1], ['1-3 min', 1, 3], ['3-10 min', 3, 10], ['10-30 min', 10, 30], ['30-60 min', 30, 60], ['> 1 h', 60, 1e9]]
    .map(([label, a, b]) => ({ label, n: lengths.filter(l => l >= a && l < b).length }));

  // ── Rétention : revenus le lendemain / 7 jours après la première partie ──
  const cohort = players.filter(p => p.created <= now - DAY);
  const back = (p, d) => seenBy.get(p.id).has(parisDay(p.created + d * DAY));
  const backAfter = (p, d) => [...seenBy.get(p.id)].some(day => day >= parisDay(p.created + d * DAY));
  const cohort7 = players.filter(p => p.created <= now - 7 * DAY);
  const retention = {
    d1: pct(cohort.filter(p => back(p, 1)).length, cohort.length), d1n: cohort.length,
    d1plus: pct(cohort.filter(p => backAfter(p, 1)).length, cohort.length),
    d7: pct(cohort7.filter(p => backAfter(p, 7)).length, cohort7.length), d7n: cohort7.length,
  };

  // ── Décrochage : où en étaient ceux qui ne sont plus revenus depuis 2 jours ──
  const gone = players.filter(p => p.seen < now - 2 * DAY);
  const dropAt = [
    ['Sans jouer une cup', p => p.cups === 0],
    ['1 à 20 cups', p => p.cups > 0 && p.cups <= 20],
    ['21 à 200 cups', p => p.cups > 20 && p.cups <= 200],
    ['Plus de 200 cups', p => p.cups > 200],
  ].map(([label, f]) => ({ label, n: gone.filter(f).length }));
  const quickQuit = players.filter(p => p.seen - p.created < 20 * 60e3 && p.seen < now - DAY).length;

  // ── Tuto : jusqu'où vont les nouveaux (événements tuto) ──
  const tutoMax = new Map();
  for (const e of ev.filter(x => x.name === 'tuto')) { let st = 0; try { st = JSON.parse(e.data).step; } catch {} tutoMax.set(e.user_id, Math.max(tutoMax.get(e.user_id) ?? 0, st)); }
  const tutoStarted = tutoMax.size;
  const tuto = Array.from({ length: 10 }, (_, k) => ({ step: k + 1, n: [...tutoMax.values()].filter(v => v >= k + 1).length }));
  const tutoSkipped = [...tutoMax.values()].filter(v => v === E.TUTO_DONE).length;

  // ── Fenêtres ouvertes, offres ──
  const count = (name, key) => { const m = {}; for (const e of ev.filter(x => x.name === name && x.at >= from)) { let k = '?'; try { k = JSON.parse(e.data)[key] || '?'; } catch {} m[k] = (m[k] || 0) + 1; } return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const offerShow = count('offer_show', 'id'), offerClick = count('offer_click', 'id');
  const offers = {
    shown: ev.filter(e => e.name === 'offer_show' && e.at >= from).length,
    clicked: ev.filter(e => e.name === 'offer_click' && e.at >= from).length,
    megaShown: ev.filter(e => e.name === 'offer_show' && e.at >= from && /"mega"/.test(e.data || '')).length,
    megaBought: buys.filter(b => /^mega-/.test(b.flash || '') && sqlTime(b.created_at) >= from).length,
    flashBought: buys.filter(b => /^flash-/.test(b.flash || '') && sqlTime(b.created_at) >= from).length,
  };

  // ── Ventes ──
  const recent = buys.filter(b => sqlTime(b.created_at) >= from);
  const payers = new Set(buys.map(b => b.user_id));
  const sales = {
    totalCents: buys.reduce((t, b) => t + b.amount_cents, 0), periodCents: recent.reduce((t, b) => t + b.amount_cents, 0),
    count: buys.length, payers: payers.size, payerRate: pct(payers.size, players.length),
    arppuCents: payers.size ? Math.round(buys.reduce((t, b) => t + b.amount_cents, 0) / payers.size) : 0,
    byPrice: Object.entries(buys.reduce((m, b) => { const k = (b.amount_cents / 100).toFixed(2).replace('.', ',') + ' €'; m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]),
    top: [...payers].map(id => ({ name: players.find(p => p.id === id)?.name || `#${id}`, cents: buys.filter(b => b.user_id === id).reduce((t, b) => t + b.amount_cents, 0) })).sort((a, b) => b.cents - a.cents).slice(0, 8),
  };

  // ── Écrans : téléphone ou PC ──
  const screens = { phone: 0, desktop: 0 };
  const lastScreen = new Map();
  for (const e of ev.filter(x => x.name === 'session')) { try { const d = JSON.parse(e.data); lastScreen.set(e.user_id, d.touch ? 'phone' : 'desktop'); } catch {} }
  for (const v of lastScreen.values()) screens[v]++;

  // ── Comptes à surveiller (agent IA / script qui joue sans arrêt) ──
  // minutes actives sur 24 h (1 « beat » par minute d'onglet visible) et plus longue période sans pause de plus de 3 min
  const beats = new Map();
  for (const e of ev) if (e.name === 'beat' && e.at >= now - DAY) { if (!beats.has(e.user_id)) beats.set(e.user_id, []); beats.get(e.user_id).push(e.at); }
  const suspects = [...beats.entries()].map(([id, ts]) => {
    ts.sort((a, b) => a - b);
    let run = 0, best = 0;
    for (let k = 1; k < ts.length; k++) { if (ts[k] - ts[k - 1] <= 3 * 60e3) { run += ts[k] - ts[k - 1]; best = Math.max(best, run); } else run = 0; }
    const p = players.find(x => x.id === id);
    return { id, name: p?.name || `#${id}`, minutes: ts.length, longest: Math.round(best / 60e3), cups: p?.cups || 0 };
  }).filter(x => x.minutes >= 12 * 60 || x.longest >= 4 * 60).sort((a, b) => b.minutes - a.minutes);

  // ── Parcours : boutons les plus touchés, entonnoir d'achat, packs ──
  const inP = ev.filter(e => e.at >= from), J = e => { try { return JSON.parse(e.data) || {}; } catch { return {}; } };
  const tapsM = {};
  for (const e of inP.filter(x => x.name === 'tap')) { const d = J(e), k = `${d.p || '?'} › ${d.a}${d.v && d.v.length < 14 && !/^\d+$/.test(d.v) ? ` (${d.v})` : ''}`; tapsM[k] = (tapsM[k] || 0) + 1; }
  const taps = Object.entries(tapsM).sort((a, b) => b[1] - a[1]).slice(0, 25);
  const usersWith = pred => new Set(inP.filter(pred).map(e => e.user_id)).size;
  const paidIds = new Set(buys.filter(b => sqlTime(b.created_at) >= from).map(b => b.user_id));
  const funnel = [
    ['A ouvert le jeu', usersWith(e => e.name === 'session')],
    ['A ouvert la boutique', usersWith(e => e.name === 'panel' && /shop/.test(e.data || ''))],
    ['A cliqué sur un achat', usersWith(e => e.name === 'buy_click' || e.name === 'offer_click')],
    ['A payé', paidIds.size],
  ];
  const packEv = inP.filter(e => e.name === 'pack_open'), packM = {};
  for (const e of packEv) { const d = J(e), k = `${d.id} (${d.cur === 'gems' ? 'gemmes' : 'earnings'})`; packM[k] = (packM[k] || 0) + 1; }
  const packs = { opened: packEv.length, buyers: new Set(packEv.map(e => e.user_id)).size, again: inP.filter(e => e.name === 'pack_again').length, fails: inP.filter(e => e.name === 'pack_fail').length, by: Object.entries(packM).sort((a, b) => b[1] - a[1]) };
  return {
    taps, funnel, packs, recent: [...players].sort((a, b) => b.seen - a.seen).slice(0, 60).map(p => ({ id: p.id, name: p.name, seen: p.seen })),
    since: ev.length ? ev[0].at : null, days, suspects,
    totals: {
      players: players.length, active24h: players.filter(p => p.seen > now - DAY).length, active7d: players.filter(p => p.seen > now - 7 * DAY).length,
      newToday: perDay.at(-1).new, sessionsMedianMin: median(lengths), sessions: sessList.length, quickQuit,
    },
    perDay, buckets, retention, dropAt, gone: gone.length, tuto, tutoStarted, tutoSkipped,
    panels: count('panel', 'kind').slice(0, 12), offerShow, offerClick, offers, sales, screens,
  };
}

// Parcours d'un joueur : ses dernières actions, dans l'ordre
function journey(userId, hours = 48) {
  const now = Date.now();
  const ev = dbAll('SELECT name, data, session, at FROM tycoon_events WHERE user_id=? AND at>=? ORDER BY at DESC LIMIT 600', [Number(userId), now - hours * 3600e3]);
  const buys = dbAll("SELECT amount_cents, gems, created_at FROM tycoon_purchases WHERE user_id=? AND status='paid' ORDER BY id DESC LIMIT 50", [Number(userId)]);
  return { events: ev.map(e => ({ at: e.at, name: e.name, session: e.session, data: (() => { try { return JSON.parse(e.data); } catch { return null; } })() })), buys: buys.map(b => ({ at: sqlTime(b.created_at), cents: b.amount_cents, gems: b.gems })) };
}

module.exports = { analytics, journey };
