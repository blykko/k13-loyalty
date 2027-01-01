'use strict';
/**
 * K13 Tycoon côté serveur : la partie de chaque membre est recalculée ici, le navigateur ne fait qu'afficher.
 *  - Tu diriges ton orga : pôles (pièces 🪙, staff, équipements) et une équipe de joueurs (setup, entraînement,
 *    cash cups → PR et earnings).
 *  - PR : par joueur, ses 90 dernières cups. Le classement = le PR cumulé de tous les joueurs.
 *    Les paliers de PR ne donnent que des pièces (aucune récompense réelle liée au PR).
 *  - Hype ⚡ : points gagnés par l'activité réelle sur K13 ces 7 derniers jours → bonus (jusqu'à +25 %).
 *  - Gemmes 💎 : skins, pass premium, boosts, pack de départ. Jamais d'argent ni de points en sortie.
 *    Tickets : avec le temps, le pass, ou en gemmes (jamais en pièces).
 *  - Boutique K13 (vrais avantages) : prix fixe en pièces, très fortement augmenté à chaque rachat.
 */
const crypto = require('crypto');
const E = require('../../frontend/public/js/tycoon-engine');
const { dbGet, dbAll, dbRun } = require('../models/db');
const { addPoints, logPoints } = require('./challenges');
const T = require('./time');

const HYPE_REASONS = ['challenge', 'daily', 'gift', 'referral', 'community'];
// Réseaux du jeu (façon Geometry Dash) : suivre / rejoindre = des gemmes, une fois par réseau. Lien vide = caché.
const SOCIALS = ['tiktok', 'x', 'instagram', 'youtube', 'twitch', 'discord'];
const DEFAULTS = {
  enabled: true,
  socials: { tiktok: '', x: '', instagram: '', youtube: '', twitch: '', discord: '' }, socialGems: 10,
  // Pubs récompensées (Google H5 Games Ads sur le web, AdMob dans l'app) : client = ca-pub-… ; test = pubs de test Google
  ads: { enabled: false, client: '', test: true, perDay: 15, gapSec: 40, shopMinutes: 20, boostMinutes: 30, tripleX: 3 },
  hypeFull: 25000, hypeMax: 0.25, // Hype des 7 derniers jours pour le bonus maximum
  chestMinutes: 30, chestGems: 5, chestGemChance: 0.1, // les gemmes sont rares : 1 coffre sur 10 en donne
  prTable: E.PR_TABLE, // PR de base (×1) par place, modifiable dans l'admin
  k13Escalate: 20, // boutique K13 : prix fixe (ne suit pas la progression), ×20 à chaque rachat du même article
  hypeCoinSec: 3, // 1 point de Hype gagné = 3 s de revenus (minimum 20 pièces)
  gemShop: {
    x2_4h:   { label: 'Boost ×2 pendant 4 h', gems: 60, kind: 'x2', hours: 4 },
    x2_24h:  { label: 'Boost ×2 pendant 24 h', gems: 200, kind: 'x2', hours: 24 },
    coins_30m: { label: 'Petit sac de pièces', gems: 15, kind: 'warp', hours: 0.5 },
    warp_2h: { label: 'Sac de pièces', gems: 50, kind: 'warp', hours: 2 },
    warp_8h: { label: 'Coffre de pièces', gems: 150, kind: 'warp', hours: 8 },
    coins_24h: { label: 'Montagne de pièces', gems: 400, kind: 'warp', hours: 24 },
    tickets_team: { label: 'Tickets pleins', gems: 12, kind: 'tickets', hours: 0 }, // prix par joueur des équipes rechargées
  },
  exchange: { points: 0, gems: 0, dailyGems: 0 }, // plus d'échange : les points n'existent plus pour les joueurs
  gemsForSale: true,
  starter: { gems: 300, price: 199, cos: 'outfit:depart' }, // une seule fois par compte
  packs: [
    { id: 'p1', gems: 500, price: 499 },
    { id: 'p2', gems: 1100, price: 999, tag: '+10 %' },
    { id: 'p3', gems: 2400, price: 1999, tag: '+20 %' },
    { id: 'p4', gems: 6500, price: 4999, tag: '+30 %' },
  ],
  pass: { id: 'S1', name: 'Saison 1 · Hiver', from: '2026-12-10', to: '2027-02-28', gems: 950 },
  // Paliers de PR (record d'un joueur, une fois par compte) : uniquement des pièces = X heures de revenus
  rewards: [
    { id: 'c2k', pr: 2000, type: 'coins', value: 2 },
    { id: 'c15k', pr: 15000, type: 'coins', value: 6 },
    { id: 'c30k', pr: 30000, type: 'coins', value: 12 },
    { id: 'c50k', pr: 50000, type: 'coins', value: 24 },
    { id: 'c80k', pr: 80000, type: 'coins', value: 48 },
    { id: 'c150k', pr: 150000, type: 'coins', value: 96 },
    { id: 'c200k', pr: 200000, type: 'coins', value: 168 },
  ],
  promoDays: 60,
  offlineHours: 6, jerseyOfflineHours: 12,
  sponsor: { name: '', url: '', logo: '' },
};
const KEY = 'tycoon_settings', ASSETS_KEY = 'tycoon_assets';
let cache = null; // les réglages sont lus à chaque action : gardés en mémoire, vidés à l'enregistrement
function settings() {
  if (cache) return cache;
  let saved = {};
  try { saved = JSON.parse(dbGet('SELECT value FROM app_settings WHERE key=?', [KEY])?.value || '{}'); } catch {}
  if (!(saved.v >= 4)) saved = {}; // réglages d'une ancienne version : on repart des défauts
  return (cache = {
    ...DEFAULTS, ...saved,
    socials: { ...DEFAULTS.socials, ...(saved.socials || {}) },
    ads: { ...DEFAULTS.ads, ...(saved.ads || {}) },
    gemShop: { ...DEFAULTS.gemShop, ...(saved.gemShop || {}) }, exchange: { ...DEFAULTS.exchange, ...(saved.exchange || {}) },
    sponsor: { ...DEFAULTS.sponsor, ...(saved.sponsor || {}) }, pass: { ...DEFAULTS.pass, ...(saved.pass || {}) }, starter: { ...DEFAULTS.starter, ...(saved.starter || {}) },
    packs: Array.isArray(saved.packs) ? saved.packs : DEFAULTS.packs,
    // Paliers de PR : pièces uniquement (les anciens paliers gemmes / codes / skins sont remplacés)
    rewards: Array.isArray(saved.rewards) && saved.rewards.length && saved.rewards.every(r => r.type === 'coins') ? saved.rewards : DEFAULTS.rewards,
    k13Escalate: saved.k13Escalate >= 10 ? saved.k13Escalate : DEFAULTS.k13Escalate,
    prTable: Array.isArray(saved.prTable) && saved.prTable.length ? saved.prTable : DEFAULTS.prTable,
    ...(saved.v < 6 ? { exchange: DEFAULTS.exchange, chestGems: DEFAULTS.chestGems } : {}),
  });
}
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function saveSettings(input) {
  const cur = settings();
  const num = (v, d) => (v === undefined ? d : Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : (() => { throw new Error('Nombre positif attendu'); })());
  const out = { ...cur, v: 6 };
  for (const k of ['chestMinutes', 'chestGems', 'promoDays', 'offlineHours', 'jerseyOfflineHours', 'k13Escalate', 'hypeCoinSec']) out[k] = num(input[k], cur[k]);
  if (input.chestGemChance !== undefined) out.chestGemChance = Math.min(1, num(input.chestGemChance, cur.chestGemChance));
  if (input.prTable !== undefined) {
    // [[place max, PR], …] : places croissantes, PR décroissants
    const t = (Array.isArray(input.prTable) ? input.prTable : []).map(r => [Math.round(num(r[0])), Math.round(num(r[1]))]).filter(r => r[0] >= 1).sort((a, b) => a[0] - b[0]);
    if (!t.length) throw new Error('Tableau de PR vide');
    for (let k = 1; k < t.length; k++) if (t[k][0] === t[k - 1][0] || t[k][1] > t[k - 1][1]) throw new Error('Tableau de PR : places différentes et PR qui baissent avec la place');
    out.prTable = t;
  }
  if (input.socials) for (const k of SOCIALS) { const u = String(input.socials[k] || '').trim(); if (u && !/^https:\/\/[^\s"<>]{4,300}$/.test(u)) throw new Error(`Lien ${k} : https://… attendu`); out.socials[k] = u; }
  if (input.ads) {
    const a = input.ads, cl = String(a.client ?? cur.ads.client).trim();
    if (cl && !/^ca-pub-\d{10,20}$/.test(cl)) throw new Error('Pubs : identifiant AdSense ca-pub-… attendu');
    out.ads = { ...cur.ads, client: cl, enabled: a.enabled === undefined ? cur.ads.enabled : !!a.enabled, test: a.test === undefined ? cur.ads.test : !!a.test };
    for (const k of ['perDay', 'gapSec', 'shopMinutes', 'boostMinutes', 'tripleX']) if (a[k] !== undefined) out.ads[k] = Math.min(1000, num(a[k], cur.ads[k]));
  }
  if (input.socialGems !== undefined) out.socialGems = Math.min(1000, Math.round(num(input.socialGems, cur.socialGems)));
  if (input.enabled !== undefined) out.enabled = !!input.enabled;
  if (input.gemsForSale !== undefined) out.gemsForSale = !!input.gemsForSale;
  if (input.hypeFull !== undefined) out.hypeFull = Math.max(1, num(input.hypeFull, cur.hypeFull));
  if (input.hypeMax !== undefined) out.hypeMax = Math.min(1, num(input.hypeMax, cur.hypeMax));
  if (input.exchange) out.exchange = { points: num(input.exchange.points, cur.exchange.points), gems: num(input.exchange.gems, cur.exchange.gems), dailyGems: num(input.exchange.dailyGems, cur.exchange.dailyGems) };
  if (input.gemShop) for (const [k, v] of Object.entries(input.gemShop)) if (out.gemShop[k]) out.gemShop[k] = { ...out.gemShop[k], gems: num(v.gems, out.gemShop[k].gems), hours: num(v.hours, out.gemShop[k].hours) };
  if (input.packs) out.packs = input.packs.slice(0, 6).map((p, n) => ({ id: `p${n + 1}`, gems: Math.round(num(p.gems)), price: Math.round(num(p.price)), tag: String(p.tag || '').slice(0, 12) })).filter(p => p.gems > 0 && p.price >= 50);
  if (input.pass) {
    const p = { ...cur.pass, ...input.pass };
    if (!DATE.test(p.from) || !DATE.test(p.to) || p.to < p.from) throw new Error('Pass : dates AAAA-MM-JJ, fin après le début');
    out.pass = { id: String(p.id).trim().slice(0, 20) || cur.pass.id, name: String(p.name).slice(0, 40), from: p.from, to: p.to, gems: Math.round(num(p.gems, cur.pass.gems)) };
  }
  if (input.rewards) {
    out.rewards = input.rewards.slice(0, 30).map((r, n) => {
      const pr = Math.round(Number(r.pr));
      if (!(pr >= 1 && pr <= E.PR_MAX)) throw new Error(`PR entre 1 et ${E.PR_MAX.toLocaleString('fr-FR')}`);
      const h = Number(r.value);
      if (!(h > 0 && h <= 10000)) throw new Error('Palier de PR : heures de revenus entre 0,1 et 10 000');
      return { id: r.id || `c${pr}-${n}`, pr, type: 'coins', value: h };
    });
  }
  if (input.sponsor) {
    out.sponsor = { name: String(input.sponsor.name || '').slice(0, 40), url: String(input.sponsor.url || '').slice(0, 300), logo: String(input.sponsor.logo || '').slice(0, 300) };
    if (out.sponsor.url && !/^https:\/\//.test(out.sponsor.url)) throw new Error('Lien du sponsor : https:// attendu');
    if (out.sponsor.logo && !/^https:\/\//.test(out.sponsor.logo)) throw new Error('Logo du sponsor : https:// attendu');
  }
  dbRun('INSERT INTO app_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [KEY, JSON.stringify(out)]);
  cache = null;
  return settings();
}

// ── Images du jeu remplaçables par l'admin (icône du PR, fond d'une salle, portrait du staff…) ──
let assetsCache = null;
function assets() {
  if (assetsCache) return assetsCache;
  let a = {};
  try { a = JSON.parse(dbGet('SELECT value FROM app_settings WHERE key=?', [ASSETS_KEY])?.value || '{}'); } catch {}
  const map = {};
  for (const slot of E.ASSET_SLOTS) if (typeof a.map?.[slot.key] === 'string') map[slot.key] = a.map[slot.key];
  return (assetsCache = { v: a.v || 0, map });
}
// value : chemin /uploads/tycoon/… (envoyé par l'admin), lien https://…, ou '' pour revenir à l'image de base
function setAsset(key, value) {
  if (!E.ASSET_SLOTS.some(x => x.key === key)) throw new E.GameError('Emplacement inconnu.');
  const v = String(value || '').trim();
  if (v && !/^\/uploads\/tycoon\/[\w.-]+$/.test(v) && !/^https:\/\/[^\s"'<>]{4,490}$/.test(v)) throw new E.GameError('Image : envoie un fichier ou un lien https://');
  const cur = assets(), map = { ...cur.map };
  const old = map[key];
  if (v) map[key] = v; else delete map[key];
  dbRun('INSERT INTO app_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [ASSETS_KEY, JSON.stringify({ v: Date.now(), map })]);
  assetsCache = null;
  return { assets: assets(), old: old && old !== v ? old : null };
}

// ── Bonus du membre (maillot, grinder) : 5 min en cache ─────────────────────────
const modsCache = new Map();
async function bonusesOf(userId) {
  const hit = modsCache.get(userId);
  if (hit && Date.now() - hit.at < 5 * 60e3) return hit.v;
  const u = dbGet('SELECT discord_id FROM users WHERE id=?', [userId]);
  let jersey = false, grinder = false, jerseyLive = false;
  try { jerseyLive = !!require('./community').get?.()?.jersey?.live(); } catch {}
  if (u?.discord_id) {
    try { jersey = !!dbGet("SELECT 1 AS x FROM jersey_orders WHERE discord_id=? AND status='paid'", [u.discord_id]); } catch {}
    try {
      const m = require('./community').get?.();
      if (m) {
        const s = m.config.settings(), mem = await m.guild.member(u.discord_id).catch(() => null);
        if (mem) {
          if (s.roles.ultra && mem.roles.has(s.roles.ultra)) jersey = true;
          grinder = [s.roles.grinderFortnite, s.roles.grinderBrawl].some(r => r && mem.roles.has(r));
        }
      }
    } catch {}
  }
  const v = { jersey, grinder, jerseyLive };
  modsCache.set(userId, { at: Date.now(), v });
  return v;
}
// Jeu esport général : plus aucun bonus lié à K13 (maillot, rôles Discord, Hype des points). Mêmes règles pour tout le monde.
const modsFor = (b, c = settings()) => ({ jersey: false, grinder: false, hype: 0, offlineHours: c.offlineHours });

// ── Hype : points gagnés par l'activité réelle ces 7 derniers jours → bonus ────
function hypeWeek(userId) {
  const from = T.toSql(new Date(Date.now() - 7 * 86400e3));
  return dbGet(`SELECT COALESCE(SUM(delta),0) AS n FROM points_log WHERE user_id=? AND delta>0 AND reason IN (${HYPE_REASONS.map(() => '?').join(',')}) AND created_at>=?`,
    [userId, ...HYPE_REASONS, from]).n;
}
function hypeSources(userId) {
  const from = T.toSql(new Date(Date.now() - 7 * 86400e3));
  const rows = dbAll(`SELECT reason, SUM(delta) AS n FROM points_log WHERE user_id=? AND delta>0 AND reason IN (${HYPE_REASONS.map(() => '?').join(',')}) AND created_at>=? GROUP BY reason`, [userId, ...HYPE_REASONS, from]);
  const label = { challenge: 'Défis (Discord, Twitch, réseaux…)', daily: 'Série du jour', gift: 'Cadeau du jour', referral: 'Invitations', community: 'Grind et pronos' };
  return rows.map(r => ({ reason: r.reason, label: label[r.reason] || r.reason, n: r.n })).sort((a, b) => b.n - a.n);
}
function hypeOf(userId, c = settings()) {
  const week = hypeWeek(userId);
  return { week, bonus: 0, full: c.hypeFull, max: c.hypeMax }; // la Hype (points K13) ne donne plus de bonus en jeu
}

// ── Sauvegarde ─────────────────────────────────────────────────────────────────
const pseudo = userId => {
  const u = dbGet('SELECT username, discord_username FROM users WHERE id=?', [userId]);
  return String(u?.discord_username || u?.username || '').replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16) || undefined;
};
function load(userId, now) {
  const row = dbGet('SELECT data FROM tycoon WHERE user_id=?', [userId]);
  let s = null;
  if (row) { try { s = JSON.parse(row.data); } catch {} }
  if (s && s.v >= 4) return E.migrate(s, now, s.players ? undefined : pseudo(userId)); // les mises à jour complètent la partie, sans jamais la remettre à zéro
  const fresh = E.create(now, pseudo(userId));
  if (s) { // ancienne version : nouvelle partie, mais on garde gemmes, skins et pass
    fresh.gems = Number(s.gems) || 0;
    if (s.cos?.owned) { for (const id of s.cos.owned) E.grantCosmetic(fresh, id); for (const [k, v] of Object.entries(s.cos.eq || {})) if (fresh.cos.owned.includes(v)) fresh.cos.eq[k] = v; }
    if (s.pass?.id) fresh.pass = s.pass;
  }
  if (row) dbRun('UPDATE tycoon SET data=? WHERE user_id=?', [JSON.stringify(fresh), userId]);
  else dbRun('INSERT OR IGNORE INTO tycoon (user_id, data) VALUES (?,?)', [userId, JSON.stringify(fresh)]);
  return fresh;
}
// PR du classement = PR cumulé des 5 meilleurs joueurs de l'orga (empiler les joueurs ne suffit pas)
const TOP_PLAYERS = 5;
// PR d'une orga = somme, jeu par jeu, du PR de ses 5 meilleurs joueurs (une orga forte partout passe devant)
const teamPR = (s, now = Date.now()) => { const ps = E.allPlayers(s); return E.GAMES.reduce((t, g) => t + E.gamePR(ps, g.id, now), 0); };
// Colonnes du classement : trophies = PR cumulé des joueurs, earned_total = earnings de l'équipe ($), prestiges = meilleur niveau
// Aujourd'hui, hier et avant-hier (dates de Paris) pour la série journalière
const adCount = s => (s.adLog && s.adLog.day === T.parisDate() ? s.adLog.n : 0);
const streakDays = now => [0, 1, 2].map(k => T.parisDate(new Date(now - k * 86400e3)));
function save(userId, s) {
  dbRun("UPDATE tycoon SET data=?, trophies=?, earned_total=?, prestiges=?, updated_at=datetime('now') WHERE user_id=?",
    [JSON.stringify(s), teamPR(s), s.earnings, Math.round(E.rating(s)), userId]);
  // Fans par pays (pays actif + pays en pause)
  const fans = { [s.land || 'fr']: s.fans || 0 };
  for (const [k, l] of Object.entries(s.lands || {})) fans[k] = l.fans || 0;
  for (const [k, n] of Object.entries(fans)) {
    try { dbRun("INSERT INTO tycoon_fans (user_id, country, fans, updated_at) VALUES (?,?,?,datetime('now')) ON CONFLICT(user_id, country) DO UPDATE SET fans=excluded.fans, updated_at=excluded.updated_at", [userId, k, Math.round(n)]); } catch {}
  }
}
// Classement des fans d'un pays
function fansBoard(userId, country = 'fr', limit = 25) {
  if (!E.COUNTRIES.some(c => c.id === country)) country = 'fr';
  const rows = dbAll(`SELECT f.user_id, f.fans, u.username, u.discord_username, u.discord_avatar, u.discord_id FROM tycoon_fans f JOIN users u ON u.id=f.user_id
    WHERE f.country=? AND f.fans>0 ORDER BY f.fans DESC LIMIT ?`, [country, limit]);
  const me = dbGet('SELECT fans FROM tycoon_fans WHERE user_id=? AND country=?', [userId, country]);
  const rank = me && me.fans > 0 ? dbGet('SELECT COUNT(*)+1 AS r FROM tycoon_fans WHERE country=? AND fans>?', [country, me.fans]).r : null;
  return { ok: true, country, rank, top: rows.map((r, n) => ({ pos: n + 1, me: r.user_id === userId, name: r.discord_username || r.username, fans: r.fans,
    avatar: r.discord_id && r.discord_avatar ? `https://cdn.discordapp.com/avatars/${r.discord_id}/${r.discord_avatar}.png?size=64` : null })) };
}

// Pass saison : change de saison si besoin ; la Hype gagnée depuis le dernier passage donne de l'XP
function syncPass(userId, s, hype) {
  const c = settings(), today = T.parisDate();
  const live = today >= c.pass.from && today <= c.pass.to;
  if (s.pass.id !== c.pass.id) { s.pass = { id: c.pass.id, xp: 0, premium: false, free: [], prem: [] }; }
  const total = dbGet(`SELECT COALESCE(SUM(delta),0) AS n FROM points_log WHERE user_id=? AND delta>0 AND reason IN (${HYPE_REASONS.map(() => '?').join(',')})`, [userId, ...HYPE_REASONS]).n;
  if (s.hypeSeen === undefined) s.hypeSeen = total;
  // Activité K13 → XP du pass : 1 XP pour 10 ⚡, 2 000 XP max par jour
  if (total > s.hypeSeen && live) {
    if (s.pass.hday !== today) { s.pass.hday = today; s.pass.hxp = 0; }
    const add = Math.min(Math.round((total - s.hypeSeen) / 10), Math.max(0, 2000 - (s.pass.hxp || 0)));
    s.pass.xp += add; s.pass.hxp = (s.pass.hxp || 0) + add;
  }
  s.hypeSeen = total;
  return live;
}

// ── Récompenses réelles (niveau du QG) ─────────────────────────────────────────
function promoCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return `K13Q-${Array.from(crypto.randomBytes(6), b => chars[b % chars.length]).join('')}`;
}
async function grantRewards(userId, s, b = {}) {
  const c = settings(), out = [];
  // Skin réservé aux acheteurs du maillot (visible à l'ouverture des précommandes)
  if (b.jersey && b.jerseyLive && E.grantCosmetic(s, 'outfit:maillot')) out.push({ id: 'jersey-skin', type: 'cos', value: 'outfit:maillot', text: 'Skin exclusif 👕 Maillot officiel' });
  try {
    const { unlock, BADGES } = require('./loyalty');
    const got = [];
    if (E.openPoles(s) >= 5 && unlock(userId, 'tycoon_rooms')) got.push('tycoon_rooms');
    if ((s.stats.wins || 0) >= 1 && unlock(userId, 'tycoon_season')) got.push('tycoon_season');
    if ((s.stats.peakPR || 0) >= 50000 && unlock(userId, 'tycoon_aa')) got.push('tycoon_aa');
    for (const id of got) { const bd = BADGES.find(x => x.id === id); if (bd) out.push({ id: `badge-${id}`, type: 'badge', text: `Badge ${bd.icon} ${bd.name}` }); }
  } catch {}
  for (const r of c.rewards) {
    if (s.rewards.includes(r.id) || (s.stats.peakPR || 0) < r.pr) continue;
    s.rewards.push(r.id);
    if (r.type === 'coins') {
      const g = Math.max(1000, Math.round(Number(r.value) * 3600 * E.incomePerSec(s, {}, 0)));
      E.earn(s, g);
      out.push({ ...r, text: `+${E.fmt(g)} 🪙` });
    }
  }
  return out;
}

// ── Gemmes : achats Stripe ─────────────────────────────────────────────────────
function siteUrl() { return require('./notify').siteUrl() || ''; }
// ── Offre éclair à 1,99 € : toujours une en cours, le contenu change toutes les 6 h (heure de Paris), 1 achat par offre ──
const FLASH_PRICE = 199, FLASH_HOURS = 6;
const FLASH = [
  { kind: 'grind', name: 'Pack Grind', gems: 150, tickets: true, boost: 2 },
  { kind: 'cash', name: 'Pack Cash', gems: 120, tickets: true, warp: 12 },
  { kind: 'style', name: 'Pack Style', gems: 120, cos: true, boost: 1 },
  { kind: 'turbo', name: 'Pack Turbo', gems: 100, boost: 6, warp: 4 },
];
function flashOffer(userId, s, now = Date.now()) {
  const c = settings();
  if (!c.gemsForSale) return null;
  // Bloc de 6 h en heure de Paris (00h, 06h, 12h, 18h)
  const paris = new Date(new Date(now).toLocaleString('en-US', { timeZone: 'Europe/Paris' }));
  const block = Math.floor((Date.UTC(paris.getFullYear(), paris.getMonth(), paris.getDate(), paris.getHours()) / 3600e3) / FLASH_HOURS);
  const def = FLASH[block % FLASH.length];
  const endsAt = now + ((FLASH_HOURS - (paris.getHours() % FLASH_HOURS)) * 60 - paris.getMinutes()) * 60e3 - paris.getSeconds() * 1000;
  const id = `flash-${block}`;
  if (dbGet('SELECT 1 AS x FROM tycoon_purchases WHERE user_id=? AND flash=?', [userId, id])) return { id, bought: true, endsAt };
  let cos = null;
  if (def.cos) { const pool = E.COSMETICS.filter(x => x.src === 'shop' && !s.cos.owned.includes(x.id)); cos = pool.length ? pool[(block * 7 + userId) % pool.length].id : null; }
  return { id, kind: def.kind, name: def.name, price: FLASH_PRICE, gems: def.gems, tickets: !!def.tickets, boost: def.boost || 0, warp: def.warp || 0, cos, cosName: cos ? E.COS_BY_ID[cos].name : null, endsAt };
}
// ── Offres « mega » : une vraie bonne affaire, 10 minutes seulement, à un moment clé ──
// (plus de tickets, déménagement, première visite du jour). 3 par jour au plus, 3 h d'écart minimum.
const BONUS = { gap: 120e3, perDay: 150 };
// Offres limitées : 1 447 affichées pour 12 achats en 3 jours → beaucoup moins souvent, pour qu'elles restent spéciales
const MEGA_MIN = 10, MEGA_GAP_H = 0.75, MEGA_PER_DAY = 6;
const MEGA = {
  // Offres en euros = des lots de packs (le jeu est un jeu de cartes) : bien moins chers qu'en gemmes, 10 min seulement
  jackpot: { name: 'Lot de 3 Packs 85+', price: 199, packs: [['p85', 3]], why: 'Trois packs 85+ pour le prix d\'un café.' },
  tickets: { name: 'Recharge + 3 Packs Or', price: 199, packs: [['or', 3]], tickets: true, why: 'Plus de tickets ? Toute ton équipe rejoue tout de suite, avec 3 packs en plus.' },
  rush: { name: 'Lot de 2 Packs Légende', price: 299, packs: [['legende', 2]], why: '10 joueurs, dont 2 Légende garantis.' },
  daily: { name: 'Offre du jour', price: 299, packs: [['legende', 2], ['p85', 2]], why: 'Seulement pour toi, seulement aujourd\'hui.' },
  move: { name: 'Pack Icône + 2 Légende', price: 499, packs: [['icone', 1], ['legende', 2]], why: 'Une Icône garantie pour bien démarrer.' },
};
// Valeur réelle d'une offre : tout converti en gemmes au prix de la boutique, puis en euros au prix du pack le moins avantageux
function megaValue(s, m) {
  const c = settings(), g = c.gemShop || {};
  const perHourBoost = (g.x2_4h?.gems || 0) / 4, perHourWarp = (g.warp_2h?.gems || 0) / 2;
  const ips = Math.max(1, E.incomePerSec(s, {}, Date.now()));
  const coinHours = m.coins ? m.coins / ips / 3600 : 0;
  const gemsEq = (m.gems || 0) + (m.packs || []).reduce((t, [id, k]) => t + E.packOf(id).price.gems * k, 0) + (m.tickets ? E.refillCost(s, g.tickets_team?.gems || 0, Date.now()).gems : 0) + m.boost * perHourBoost + (m.warp + coinHours) * perHourWarp + (m.cos ? E.COS_BY_ID[m.cos]?.gems || 0 : 0);
  const rate = Math.max(...c.packs.map(p => p.price / p.gems), 0.0001);
  return Math.round(gemsEq * rate);
}
function megaOffer(userId, s, now = Date.now()) {
  const m = s.mega;
  if (!m || m.endsAt <= now || !canSell() || !settings().gemsForSale) return null;
  if (dbGet('SELECT 1 AS x FROM tycoon_purchases WHERE user_id=? AND flash=?', [userId, m.id])) return null;
  return m;
}
// Pendant le jeu : un jackpot quand les pièces passent un cap (M → B → T…), sinon de temps en temps une offre au hasard
function playMega(userId, s, now = Date.now()) {
  if ((s.tuto || 0) < E.TUTO_DONE) return null;
  const mag = Math.floor(Math.log10(Math.max(1, s.coins || 0)) / 3);
  const land = s.land || 'fr', seen = (s.megaMags = s.megaMags || {});
  if (mag >= 3 && mag > (seen[land] || 0)) {
    // cap atteint une fois par pays : on retient même si l'offre n'a pas pu sortir (pas de doublon plus tard)
    seen[land] = mag;
    const m = maybeMega(userId, s, 'jackpot', now);
    if (m) return m;
  }
  return null;
}
function maybeMega(userId, s, reason, now = Date.now(), { force = false } = {}) {
  const def = MEGA[reason];
  if (!def || !canSell() || !settings().gemsForSale) return null;
  if ((s.tuto || 0) < E.TUTO_DONE) return null; // jamais pendant le tuto
  const day = T.parisDate(), log = (s.megaLog || []).filter(x => x.day === day);
  if (!force && (log.length >= MEGA_PER_DAY || (s.mega && now - s.mega.at < MEGA_GAP_H * 3600e3))) return null;
  let cos = null;
  if (def.cos) { const pool = E.COSMETICS.filter(x => x.src === 'shop' && !s.cos.owned.includes(x.id) && x.gems >= 400); cos = pool.length ? pool[Math.floor(Math.random() * pool.length)].id : null; }
  // Jackpot : ×1000 ce que tu as en poche (au moins 24 h de revenus) : tu as des B, on t'offre des T
  const ips = E.incomePerSec(s, {}, now);
  const coins = def.jackpot ? Math.round(Math.max(ips * 86400, (s.coins || 0) * 1000, 1e6)) : 0;
  s.mega = { id: `mega-${userId}-${now}`, reason, name: def.name, why: def.why, price: def.price, gems: def.gems || 0, packs: def.packs || [], tickets: !!def.tickets, boost: def.boost || 0, warp: def.warp || 0, coins, land: s.land || 'fr', cos, cosName: cos ? E.COS_BY_ID[cos].name : null, value: 0, at: now, endsAt: now + MEGA_MIN * 60e3 };
  s.mega.value = megaValue(s, s.mega);
  s.megaLog = [...log, { day, reason }];
  return s.mega;
}
// Ce que contient un achat (gemmes, offre, lot de packs) : sert au paiement Stripe (site) et aux achats Apple / Google (app)
function purchaseMeta(userId, packId) {
  const c = settings();
  if (!c.gemsForSale) throw new E.GameError('Les gemmes ne sont pas en vente pour le moment.');
  let pack = c.packs.find(p => p.id === packId);
  if (packId === 'starter') {
    if (dbGet("SELECT 1 AS x FROM tycoon_purchases WHERE user_id=? AND status='paid' AND session_id IN (SELECT session_id FROM tycoon_purchases WHERE user_id=?) AND gems=? AND amount_cents=?", [userId, userId, c.starter.gems, c.starter.price])) throw new E.GameError('Tu as déjà pris le pack de départ.');
    pack = { id: 'starter', gems: c.starter.gems, price: c.starter.price };
  }
  let flash = null;
  if (packId === 'flash') {
    flash = flashOffer(userId, load(userId, Date.now()));
    if (!flash || flash.bought) throw new E.GameError('Tu as déjà pris cette offre : la prochaine arrive bientôt.');
    pack = { id: 'flash', gems: flash.gems, price: flash.price };
  }
  if (packId === 'mega') {
    flash = megaOffer(userId, load(userId, Date.now()));
    if (!flash) throw new E.GameError('Cette offre est terminée.');
    pack = { id: 'mega', gems: flash.gems || 0, price: flash.price, packs: flash.packs || [] };
  }
  if (!pack) throw new E.GameError('Pack introuvable.');
  const meta = { k13_kind: 'gems', user_id: String(userId), gems: String(pack.gems), pack: pack.id,
    ...(flash ? { flash: flash.id, title: flash.name, f_tickets: flash.tickets ? '1' : '', f_boost: String(flash.boost || 0), f_warp: String(flash.warp || 0), f_cos: flash.cos || '', f_coins: flash.coins ? String(flash.coins) : '', f_land: flash.land || '', f_packs: (flash.packs || []).map(([id, k]) => `${id}:${k}`).join(',') } : {}) };
  return { pack, flash, meta };
}
// Produits des stores (mêmes identifiants sur l'App Store et Google Play) : un produit par pack de gemmes,
// et un produit « offre » par prix (les offres changent, leur contenu est fixé par le serveur au moment de l'achat)
const storeProduct = (pack) => (['flash', 'mega'].includes(pack.id) ? `gg_offer_${pack.price}` : `gg_gems_${pack.id}`);

async function buyGems(userId, packId, { stripe } = {}) {
  const { pack, flash, meta } = purchaseMeta(userId, packId);
  const api = stripe || require('./shop/stripe-api').createStripeApi();
  const site = siteUrl();
  const packTxt = (flash?.packs || []).map(([id, k]) => `${k} × ${E.packOf(id).name}`).join(' + ');
  const what = flash && packTxt ? `${flash.name} : ${packTxt}${flash.tickets ? ' + tickets pleins' : ''}` : flash ? `${flash.name} K13 Tycoon : ${flash.gems} gemmes${flash.coins ? ` + ${E.fmt(flash.coins)} pièces` : ''}${flash.tickets ? ' + tickets pleins' : ''}${flash.boost ? ` + boost ×2 ${flash.boost} h` : ''}${flash.warp ? ` + ${flash.warp} h de pièces` : ''}${flash.cosName ? ` + skin ${flash.cosName}` : ''}` : null;
  const session = await api.post('/checkout/sessions', {
    mode: 'payment', locale: 'fr',
    line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: pack.price, product_data: { name: what || (pack.id === 'starter' ? `Pack de départ K13 Tycoon : ${pack.gems} gemmes + tenue Rookie` : `${pack.gems.toLocaleString('fr-FR')} gemmes K13 Tycoon`), description: 'Monnaie du jeu K13 Tycoon, sur loyalty.k13-esport.com' } } }],
    client_reference_id: `gems-${userId}`, metadata: meta, payment_intent_data: { metadata: meta },
    custom_text: { submit: { message: 'Les gemmes sont livrées tout de suite dans ton jeu : en payant, tu demandes cette livraison immédiate et renonces au droit de rétractation. Elles ne sont ni remboursables ni échangeables contre de l\'argent. Mineur ? Demande l\'accord d\'un parent.' } },
    success_url: `${site}/?gems=ok#tycoon`, cancel_url: `${site}/#tycoon`,
  });
  return { url: session.url };
}
// Équipe un skin tout juste reçu (le joueur le voit tout de suite sur sa carte)
function equip(s, id) { const c = E.COS_BY_ID[id]; if (c && s.cos.owned.includes(id)) s.cos.eq[c.kind] = id; }
// Livraison d'un achat : si elle échoue en route, l'achat n'est pas marqué comme livré et le renvoi le reprendra
function creditPurchase(session) {
  try { return creditNow(session); } catch (e) {
    try { dbRun('DELETE FROM tycoon_purchases WHERE session_id=?', [session.id]); } catch { /* */ }
    throw e;
  }
}
function creditNow(session) {
  const m = session.metadata || {};
  if (m.k13_kind !== 'gems' || session.payment_status !== 'paid') return { status: 'ignored' };
  const userId = Number(m.user_id), gems = Math.round(Number(m.gems));
  if (!userId || !(gems > 0 || m.f_packs)) return { status: 'invalid' };
  if (dbGet('SELECT 1 AS x FROM tycoon_purchases WHERE session_id=?', [session.id])) return { status: 'duplicate' };
  dbRun('INSERT INTO tycoon_purchases (session_id, payment_intent, user_id, gems, amount_cents, flash) VALUES (?,?,?,?,?,?)',
    [session.id, session.payment_intent || null, userId, gems, session.amount_total || 0, m.flash || null]);
  const now = Date.now(), s = load(userId, now);
  E.settle(s, now, { offlineHours: settings().offlineHours });
  s.gems += gems;
  if (m.pack === 'starter') E.grantCosmetic(s, settings().starter.cos);
  // Récap affiché au joueur à son retour dans le jeu (« voilà ce que tu as reçu »)
  const lines = gems > 0 ? [`${gems.toLocaleString('fr-FR')} gemmes`] : [];
  // Lots de packs : tirés tout de suite et rangés dans la réserve ; le joueur les ouvre avec l'animation à son retour
  const opened = [];
  for (const part of String(m.f_packs || '').split(',').filter(Boolean)) {
    const [id, k] = part.split(':'); if (!E.packOf(id)) continue;
    for (let i = 0; i < Math.min(10, Number(k) || 0); i++) {
      const g = require('./tycoon-market').grantPack(userId, s, id, now);
      if (g.full) lines.push(`Réserve pleine : ${E.packOf(id).name} remplacé par ${g.gems} gemmes`);
      else opened.push({ pack: id, cards: g.cards });
    }
    lines.push(`${k} × ${E.packOf(id).name}`);
  }
  if (m.pack === 'starter') { const st = settings().starter; lines.push(`Tenue ${E.COS_BY_ID[st.cos]?.name || 'Rookie'} (équipée)`); equip(s, st.cos); }
  if (m.flash || m.mega) {
    if (m.f_tickets) { E.fillTickets(s, now); lines.push('Tickets pleins pour toutes tes équipes'); }
    if (Number(m.f_boost) > 0) { s.boostUntil = Math.max(s.boostUntil || 0, now) + Number(m.f_boost) * 3600e3; lines.push(`Boost ×2 pendant ${m.f_boost} h (actif maintenant)`); }
    if (Number(m.f_coins) > 0) {
      // Les pièces du jackpot vont dans le pays où l'offre est apparue
      const n = Number(m.f_coins), land = m.f_land || 'fr';
      if ((s.land || 'fr') === land) E.earn(s, n);
      else if (s.lands && s.lands[land]) { const l = s.lands[land]; l.coins = (l.coins || 0) + n; l.earnedTotal = (l.earnedTotal || 0) + n; l.runEarned = (l.runEarned || 0) + n; }
      else E.earn(s, n);
      lines.push(`+${E.fmt(n)} pièces`);
    }
    if (Number(m.f_warp) > 0) { const g = E.warp(s, Number(m.f_warp) * 3600, now, {}); lines.push(`+${E.fmt(g)} pièces (${m.f_warp} h de revenus)`); }
    if (m.f_cos && E.COS_BY_ID[m.f_cos]) { E.grantCosmetic(s, m.f_cos); equip(s, m.f_cos); lines.push(`Skin « ${E.COS_BY_ID[m.f_cos].name} » (équipé)`); }
  }
  s.delivered = [...(s.delivered || []), { t: now, title: m.title || (m.flash ? 'Offre éclair' : m.pack === 'starter' ? 'Pack de départ' : 'Gemmes'), lines, ...(opened.length ? { packs: opened } : {}) }].slice(-5);
  save(userId, s);
  console.log(`[Tycoon] ${gems} gemmes achetées par le membre ${userId} (${((session.amount_total || 0) / 100).toFixed(2)} €)`);
  return { status: 'credited', gems };
}
function refundPurchase(charge) {
  const p = charge.payment_intent && dbGet("SELECT * FROM tycoon_purchases WHERE payment_intent=? AND status='paid'", [charge.payment_intent]);
  if (!p) return { status: 'ignored' };
  dbRun("UPDATE tycoon_purchases SET status='refunded' WHERE session_id=?", [p.session_id]);
  const s = load(p.user_id, Date.now());
  s.gems = Math.max(0, s.gems - p.gems);
  save(p.user_id, s);
  return { status: 'refunded' };
}

const QUICK = new Set(['seen', 'tuto', 'level', 'run', 'runall', 'hire', 'ability', 'setup', 'repair', 'train', 'equip', 'gear', 'recruit', 'rename', 'cuppref', 'newteam', 'teamname', 'teamgame', 'place', 'bench', 'fill', 'slot', 'coach', 'uncoach', 'startgame']);
const quickAct = x => ({ type: x.type, free: x.free === true, out: x.out === undefined || x.out === null ? undefined : Number(x.out), i: x.i === undefined ? undefined : Number(x.i), j: x.j === undefined ? undefined : Number(x.j), p: x.p === undefined ? undefined : Number(x.p), k: x.k, id: x.id, name: x.name, step: x.step, cup: x.cup, team: x.team === undefined || x.team === null ? undefined : Number(x.team), max: x.max === true, card: x.card === undefined ? undefined : Number(x.card), game: x.game === undefined ? undefined : String(x.game).slice(0, 20), slot: x.slot === undefined || x.slot === null ? undefined : Number(x.slot) });
const rate = new Map();
function tooFast(userId) {
  const now = Date.now(), r = rate.get(userId) || { at: now, n: 0 };
  if (now - r.at > 1000) { r.at = now; r.n = 0; }
  r.n++; rate.set(userId, r);
  return r.n > 25;
}
function exchangedToday(userId) {
  const from = T.toSql(T.periodStart(T.DAY));
  const c = settings();
  const pts = -dbGet("SELECT COALESCE(SUM(delta),0) AS n FROM points_log WHERE user_id=? AND reason='tycoon' AND label='K13 Tycoon : échange contre des gemmes' AND created_at>=?", [userId, from]).n;
  return Math.round(pts / c.exchange.points * c.exchange.gems);
}

// ── Boutique K13 (vrais avantages) payée en pièces ──────────────────────────────────
// Prix = le plus haut entre un minimum et X heures de revenus au record du joueur, ×4 à chaque rachat du même article :
// les prix suivent la progression (les pièces gonflent vite) et un -20 % reste rare.
function peakIps(s, b, h) { return Math.max(s.peakIps || 0, E.incomePerSec(s, modsFor(b, settings(), h.bonus), 0)); }
// Prix fixe (le même pour tout le monde, il ne suit pas la progression), multiplié à chaque rachat du même article
function k13Price(c, item, bought) {
  return Math.round(Math.max(1e6, item.cost_points * item.cost_points * 100) * Math.pow(c.k13Escalate, bought));
}
function k13Shop(userId, s, b, h) {
  const c = settings();
  const counts = Object.fromEntries(dbAll('SELECT item_id, COUNT(*) AS n FROM shop_orders WHERE user_id=? GROUP BY item_id', [userId]).map(r => [r.item_id, r.n]));
  return require('./shop').getItems().map(i => ({ id: i.id, name: i.name, description: i.description, type: i.type, emoji: i.emoji, stock: i.stock, bought: counts[i.id] || 0, price: k13Price(c, i, counts[i.id] || 0) }));
}
// Chaque point gagné sur K13 (défis, série, invitations…) = de la Hype ET des pièces dans le Tycoon
function creditHype(userId, pts) {
  if (!(pts > 0)) return 0;
  const c = settings(), now = Date.now();
  const s = load(userId, now);
  E.settle(s, now, { offlineHours: c.offlineHours });
  const coins = Math.max(pts * 20, E.incomePerSec(s, {}, now) * pts * c.hypeCoinSec);
  E.earn(s, coins);
  s.hypeGift = (s.hypeGift || 0) + coins; s.hypeGiftPts = (s.hypeGiftPts || 0) + pts;
  save(userId, s);
  return coins;
}

// Catalogue de skins vu par le joueur (possédé, équipé, comment l'avoir)
function cosmeticsView(s, b) {
  const shopToday = E.dailyShop(T.parisDate());
  return E.COSMETICS.map(c => {
    const owned = s.cos.owned.includes(c.id);
    const secret = c.src === 'jersey' && !b.jerseyLive;
    return {
      id: c.id, kind: c.kind, rarity: c.rarity, src: c.src, gems: c.gems || null, colors: secret ? ['#334155', '#64748b'] : c.colors,
      name: secret ? 'Skin secret' : c.name, owned, equipped: s.cos.eq[c.kind] === c.id, featured: shopToday.includes(c.id), secret,
    };
  });
}
const starterTaken = (userId, s, c) => s.cos.owned.includes(c.starter.cos);

// Version du site (le jeu affiche « mise à jour dispo » quand elle change)
const APP_VERSION = (() => { try { return require('fs').readFileSync(require('path').join(__dirname, '../../VERSION'), 'utf8').split('|')[0].trim() || String(Date.now()); } catch { return String(Date.now()); } })();
// ── Jouer : une équipe ou toutes, un tournoi ou tous les tickets ────────────────
// a.team absent = toutes les équipes, tous les jeux. a.one = un seul tournoi. Résultat unique pour tous les écrans.
function play(s, now, a, opts) {
  const before = s.rival ? { pts: s.rival.pts, won: s.rival.won } : null;
  let games;
  if (a.team === undefined || a.team === null) games = E.playAllGames(s, now, opts);
  else {
    const t = Number(a.team); if (!s.teams[t]) throw new E.GameError('Équipe inconnue.');
    const g = E.teamGame(s, t), o = { ...opts, team: t }, n = E.teamTk(s, t, now);
    const miss = E.missingIn(s, t); if (miss) throw new E.GameError(`Équipe incomplète : il manque ${miss} joueur${miss > 1 ? 's' : ''} pour jouer.`);
    if (!n) throw new E.GameError('Plus de ticket : le prochain arrive bientôt.');
    games = [{ team: t, game: g.id, played: a.one ? 1 : n, ...(g.format === 'cups' ? { rounds: a.one ? [E.playRound(s, now, o)] : E.playSession(s, now, o) } : { matches: a.one ? E.playTicket(s, now, o) : E.playMatches(s, now, o) }) }];
  }
  const r = s.rival;
  return { games, rival: r && before ? { id: r.id, gained: r.pts - before.pts, pts: r.pts, goal: r.goal, won: r.won, now: !!(r.won && !before.won) } : null };
}
// Cups jouées par joueur : 15 XP du pass chacune
const playXp = games => 15 * games.reduce((n, g) => n + (g.rounds ? g.rounds.flat().length : g.matches.reduce((k, m) => k + m.players.length, 0)), 0);
// ── Event du soir : classement, récompenses ─────────────────────────────────────
const evCache = new Map();
function eventView(userId, now) {
  const ev = E.eventInfo(now), key = ev.day;
  let top = evCache.get(key);
  if (!top || now - top.at > 8000) {
    top = { at: now, list: dbAll(`SELECT e.user_id, e.points, e.cups, COALESCE(u.discord_username, u.username) AS name FROM tycoon_event_scores e LEFT JOIN users u ON u.id=e.user_id WHERE e.day=? ORDER BY e.points DESC, e.best ASC, e.at ASC LIMIT 10`, [key]) };
    evCache.set(key, top); if (evCache.size > 5) evCache.delete(evCache.keys().next().value);
  }
  const me = dbGet('SELECT points, cups, best FROM tycoon_event_scores WHERE day=? AND user_id=?', [key, userId]);
  const rank = me ? 1 + dbGet('SELECT COUNT(*) AS n FROM tycoon_event_scores WHERE day=? AND (points>? OR (points=? AND COALESCE(best,999999)<?))', [key, me.points, me.points, me.best || 999999]).n : null;
  const total = dbGet('SELECT COUNT(*) AS n FROM tycoon_event_scores WHERE day=?', [key]).n;
  const pending = dbAll('SELECT day FROM tycoon_event_scores WHERE user_id=? AND claimed=0 AND cups>0 AND day<>? ORDER BY day', [userId, ev.live ? key : '']).filter(r => r.day < key || (r.day === key && !ev.live && now >= ev.end));
  return { ...ev, plays: E.EVENT_PLAYS, me: me ? { ...me, rank } : null, total, top: top.list.map(r => ({ name: r.name || 'Orga', points: r.points, me: r.user_id === userId })), pending: pending.map(r => r.day), rewards: E.EVENT_REWARDS.map(r => ({ rank: r.rank === Infinity ? null : r.rank, label: r.label })) };
}
async function claimEvent(userId, s, now) {
  const ev = E.eventInfo(now);
  const rows = dbAll('SELECT day, points, best FROM tycoon_event_scores WHERE user_id=? AND claimed=0 AND cups>0 ORDER BY day', [userId]).filter(r => r.day < ev.day || (r.day === ev.day && !ev.live && now >= ev.end));
  if (!rows.length) throw new E.GameError('Aucune récompense d\'event à récupérer.');
  const M = require('./tycoon-market');
  const got = [];
  for (const r of rows) {
    const rank = 1 + dbGet('SELECT COUNT(*) AS n FROM tycoon_event_scores WHERE day=? AND (points>? OR (points=? AND COALESCE(best,999999)<?))', [r.day, r.points, r.points, r.best || 999999]).n;
    const rw = E.eventRewardFor(rank);
    const ovrs = E.rollPack(E.packOf(rw.pack));
    if ((s.bench || []).length + ovrs.length > E.BENCH_MAX) throw new E.GameError(`Réserve pleine : libère ${ovrs.length} place(s) pour récupérer ta récompense d'event.`);
    const cards = M.draw(userId, s, ovrs, now);
    dbRun('UPDATE tycoon_event_scores SET claimed=1 WHERE day=? AND user_id=?', [r.day, userId]);
    got.push({ day: r.day, rank, label: rw.label, pack: rw.pack, cards: cards.map(c => ({ id: c.id, name: c.name, ovr: c.ovr, game: c.game, coach: c.coach ? 1 : 0, ...(c.nat ? { nat: c.nat, role: c.role } : {}), pro: c.pro ? 1 : 0 })) });
  }
  return { claimed: got };
}

// Requête venue de l'app (iOS / Android) : les achats passent par Apple / Google, pas par Stripe, et les pubs par AdMob
const appCtx = new (require('async_hooks').AsyncLocalStorage)();
const inApp = () => !!appCtx.getStore();
const canSell = () => !!process.env.STRIPE_SECRET_KEY || inApp();
const adsOn = c => c.ads.enabled || inApp();
const withApp = (app, fn) => (app ? appCtx.run(app, fn) : fn());

function view(userId, s, b, h, passLive, extra = {}) {
  const c = settings(), now = Date.now();
  const pr = E.prOf(s, now);
  return {
    ok: true, version: APP_VERSION, state: s, now, bonuses: b, early: now < require('./ouverture').at(), // accès anticipé : parties remises à zéro à l'ouverture
    mods: modsFor(b, c, h.bonus),
    hype: { ...h, sources: hypeSources(userId) },
    pr, cup: E.cupFor(pr), nextCup: E.CUPS.find(x => x.minPR > pr) || null, rating: E.rating(s), tickets: { n: E.teamTickets(s, now) }, rival: E.rivalInfo(s, now),
    event: (() => { try { return eventView(userId, now); } catch (e) { console.warn('[Tycoon] event :', e.message); return null; } })(),
    prTable: c.prTable, k13: k13Shop(userId, s, b, h),
    assetsV: assets().v,
    chestReady: s.chestDay !== T.parisDate(), chestGems: c.chestGems, chestMinutes: c.chestMinutes, streak: E.streakInfo(s, ...streakDays(now)),
    ads: adsOn(c) ? { client: c.ads.client, test: c.ads.test, left: Math.max(0, c.ads.perDay - adCount(s)), shopMinutes: c.ads.shopMinutes, boostMinutes: c.ads.boostMinutes, tripleX: c.ads.tripleX,
      triple: s.adOffer && s.adOffer.until > Date.now() ? s.adOffer : null } : null,
    socials: SOCIALS.filter(k => c.socials[k]).map(k => ({ id: k, url: c.socials[k], done: (s.socials || []).includes(k) })), socialGems: c.socialGems,
    gemShop: c.gemShop, exchange: { ...c.exchange, today: exchangedToday(userId) },
    packs: c.gemsForSale && canSell() ? c.packs : [],
    starter: c.gemsForSale && canSell() && !starterTaken(userId, s, c) ? c.starter : null,
    lands: E.COUNTRIES.map(x => { const act = (s.land || 'fr') === x.id, l = act ? s : (s.lands || {})[x.id]; return { ...x, active: act, unlocked: E.landUnlocked(s, x.id), started: !!l, need: E.landNeed(s, x.id), days: E.landDays(s, x.id), fans: l ? Math.round(l.fans || 0) : 0, earned: l ? l.earnedTotal || 0 : 0, moves: l ? l.moves || 0 : 0 }; }),
    bestEarned: E.bestEarned(s),
    mega: megaOffer(userId, s, now),
    flash: canSell() ? flashOffer(userId, s) : null,
    pass: { ...c.pass, live: passLive, tier: E.passTier(s), xp: s.pass.xp, tierStart: E.passNeed(E.passTier(s)), tierNext: E.passNeed(Math.min(E.PASS_TIERS, E.passTier(s) + 1)), tiers: E.PASS_TIERS, premium: s.pass.premium, claimedFree: s.pass.free, claimedPrem: s.pass.prem, rewards: E.PASS_REWARDS },
    cosmetics: cosmeticsView(s, b),
    rewards: c.rewards.map(r => ({ ...r, done: s.rewards.includes(r.id), cosName: r.type === 'cos' ? E.COS_BY_ID[r.value]?.name : null })),
    codes: dbAll('SELECT code, discount, used, expires_at FROM promo_codes WHERE user_id=? ORDER BY created_at DESC LIMIT 20', [userId]),
    sponsor: c.sponsor.name ? c.sponsor : null,
    balance: 0,
    ...extra,
  };
}

async function state(userId) {
  const c = settings(), now = Date.now(), b = await bonusesOf(userId), h = hypeOf(userId, c), mods = modsFor(b, c, h.bonus);
  const s = load(userId, now);
  const before = s.last;
  const gained = E.settle(s, now, mods);
  E.syncRival(s, now);
  const passLive = syncPass(userId, s, h);
  const unlocked = await grantRewards(userId, s, b);
  s.peakIps = peakIps(s, b, h);
  const gift = s.hypeGift ? { coins: s.hypeGift, hype: s.hypeGiftPts || 0 } : null;
  delete s.hypeGift; delete s.hypeGiftPts;
  // Cadeau du reset d'ouverture : attend la fin du tuto pour s'afficher
  const wait = (s.delivered || []).filter(d => d.tuto && (s.tuto || 0) < E.TUTO_DONE), show = (s.delivered || []).filter(d => !wait.includes(d));
  const delivered = show.length ? show : null; if (wait.length) s.delivered = wait; else delete s.delivered;
  if ((s.tuto || 0) >= E.TUTO_DONE && s.lastDay !== T.parisDate()) { s.lastDay = T.parisDate(); if (Math.random() < 0.5) maybeMega(userId, s, 'daily', now); }
  playMega(userId, s, now);
  const away = now - before;
  // Retour après une absence : on propose de tripler la récolte en regardant une pub (10 min pour le faire)
  if (adsOn(c) && away > 5 * 60e3 && gained > 0) s.adOffer = { kind: 'triple', coins: Math.round(gained * (c.ads.tripleX - 1)), base: gained, until: now + 10 * 60e3 };
  save(userId, s);
  return view(userId, s, b, h, passLive, {
    unlocked, hypeGift: gift, delivered,
    ...(away > 5 * 60e3 && gained > 0 ? { offline: { gained, minutes: Math.round(Math.min(away, mods.offlineHours * 3600e3) / 60e3), capped: away > mods.offlineHours * 3600e3 } } : {}),
  });
}

async function action(userId, a = {}) {
  const c = settings();
  if (!c.enabled) throw new E.GameError('Le Tycoon est en pause pour le moment.');
  if (tooFast(userId)) throw new E.GameError('Doucement 😅');
  if (a.type === 'buygems') return { ok: true, ...(await buyGems(userId, a.pack)) };
  const now = Date.now(), b = await bonusesOf(userId);
  let h = hypeOf(userId, c);
  const mods = modsFor(b, c, h.bonus);
  const s = load(userId, now);
  E.settle(s, now, mods);
  E.syncRival(s, now);
  const passLive = syncPass(userId, s, h);
  let result = {};
  switch (a.type) {
    case 'batch': {
      // Achats rapides envoyés en paquet : appliqués dans l'ordre ; au premier refus on s'arrête et le site se recale
      const list = Array.isArray(a.actions) ? a.actions.slice(0, 80) : [];
      let applied = 0, error = null;
      for (const x of list) {
        if (!QUICK.has(x?.type)) { error = 'Action inconnue.'; break; }
        try { E.act(s, quickAct(x), now); applied++; } catch (e) { if (!(e instanceof E.GameError)) throw e; error = e.message; break; }
      }
      result = { applied, error };
      break;
    }
    case 'seen': case 'fill': case 'level': case 'run': case 'runall': case 'hire': case 'ability': case 'setup': case 'repair': case 'train': case 'equip': case 'gear': case 'recruit': case 'rename': case 'cuppref': case 'newteam': case 'teamname':
      result = E.act(s, quickAct(a), now);
      break;
    case 'move':
      result = E.act(s, { type: 'move' }, now);
      break;
    case 'land': {
      // Changer de pays : le pays quitté est mis en pause (il reprend avec le gain hors ligne à ton retour)
      const u = dbGet('SELECT username, discord_username FROM users WHERE id=?', [userId]);
      result = E.switchLand(s, String(a.id || ''), now, u?.discord_username || u?.username);
      E.settle(s, now, mods);
      break;
    }
    case 'play': case 'cup': case 'cupall': case 'match': case 'matchall': {
      // « play » : l'action du jeu. Les autres noms viennent d'une page ouverte avant la mise à jour : même règles, ancien format.
      const T0 = a.type === 'play' ? a : a.type === 'cupall' ? { team: E.teamIdxOf(s, 'dropzone') } : a.type === 'cup' ? { team: (s.players[Number(a.p) || 0] || s.players[0]).team || 0, one: true } : { team: Number(a.team) || 0, one: a.type === 'match' };
      const r = play(s, now, T0, { hypeBonus: h.bonus, table: c.prTable });
      if (passLive) s.pass.xp += playXp(r.games);
      const g0 = r.games[0], flat = g0.rounds ? g0.rounds.flat() : g0.matches;
      result = a.type === 'play' ? r : a.type === 'cupall' ? { rounds: g0.rounds, results: flat } : a.type === 'matchall' ? { matches: g0.matches } : { ...(a.type === 'cup' ? flat.find(x => x.p === (Number(a.p) || 0)) || flat[0] : flat[0]) };
      break;
    }
    case 'social': {
      // Suivre un réseau du jeu : +X gemmes, une seule fois par réseau (comme dans Geometry Dash, sans vérification)
      const id = String(a.id || '');
      if (!SOCIALS.includes(id) || !c.socials[id]) throw new E.GameError('Réseau inconnu.');
      if (!Array.isArray(s.socials)) s.socials = [];
      if (s.socials.includes(id)) throw new E.GameError('Déjà récupéré.');
      s.socials.push(id); s.gems = (s.gems || 0) + c.socialGems;
      result = { gems: c.socialGems, id };
      break;
    }
    case 'event': case 'evcup': {
      // Event du soir : une manche avec tous les joueurs placés (a.all : toutes les manches qui restent)
      const rounds = [];
      do rounds.push(E.playEventRound(s, now, { hypeBonus: h.bonus, table: c.prTable })); while (a.all && rounds[rounds.length - 1].evLeft > 0);
      const list = rounds.flatMap(r => r.round), last = rounds[rounds.length - 1], pts = rounds.reduce((t, r) => t + r.evPoints, 0);
      dbRun(`INSERT INTO tycoon_event_scores (day, user_id, points, cups, best, at) VALUES (?,?,?,?,?,?)
             ON CONFLICT(day, user_id) DO UPDATE SET points=points+excluded.points, cups=cups+excluded.cups, best=MIN(COALESCE(best, 999999), excluded.best), at=excluded.at`,
        [last.evDay, userId, pts, list.length, Math.min(...list.map(r => r.place)), now]);
      evCache.clear();
      if (passLive) s.pass.xp += 15 * list.length;
      result = { ...(a.type === 'evcup' ? list[0] : {}), rounds: rounds.map(r => r.round), evPoints: pts, evDay: last.evDay, evLeft: last.evLeft };
      break;
    }
    case 'rivalclaim': {
      // Récompense d'une rivale battue : un pack et des gemmes (plus la série est longue, mieux c'est)
      const due = s.rivalDue || [];
      if (!due.length) throw new E.GameError('Rien à récupérer pour l\'instant.');
      const d = due[0], rw = E.rivalReward(d.n);
      s.gems += rw.gems; s.rivalDue = due.slice(1);
      result = { id: d.id, n: d.n, gems: rw.gems, pack: require('./tycoon-market').grantPack(userId, s, rw.pack, now) };
      break;
    }
    case 'evclaim': {
      result = await claimEvent(userId, s, now);
      break;
    }
    case 'offer': {
      // En sortant d'une fenêtre : une offre limitée toutes les 15-20 min environ
      const m = maybeMega(userId, s, ['jackpot', 'jackpot', 'rush', 'tickets'][Math.floor(Math.random() * 4)], now);
      result = { offer: !!m };
      break;
    }
    case 'bonus': {
      // Bonus volant : il traverse l'écran quelques secondes, il faut le toucher avant qu'il parte
      const day = T.parisDate();
      if (s.bonusDay !== day) { s.bonusDay = day; s.bonusN = 0; }
      if (now - (s.bonusAt || 0) < BONUS.gap - 10e3) throw new E.GameError('Pas de bonus pour le moment.');
      if ((s.bonusN || 0) >= BONUS.perDay) throw new E.GameError('Plus de bonus aujourd\'hui, reviens demain !');
      s.bonusAt = now; s.bonusN = (s.bonusN || 0) + 1;
      const r = Math.random();
      if (r < 0.07) { const g = 1 + Math.floor(Math.random() * 3); s.gems += g; result = { kind: 'gems', gems: g }; }
      else if (r < 0.22) { s.boostUntil = Math.max(s.boostUntil || 0, now) + 5 * 60e3; result = { kind: 'boost', minutes: 5 }; }
      else if (r < 0.37) { const f = Math.round(20 + (s.fans || 0) * 0.03); s.fans = (s.fans || 0) + f; result = { kind: 'fans', fans: f }; }
      else { const min = 10 + Math.floor(Math.random() * 31); result = { kind: 'coins', minutes: min, coins: E.warp(s, min * 60, now, mods) }; }
      break;
    }
    case 'mission':
      result = E.claimMission(s, Number(a.id), now, mods);
      if (passLive) s.pass.xp += 100;
      break;
    case 'ad': {
      // Pub récompensée regardée jusqu'au bout (le client ne l'envoie qu'après la fin de la pub) : limites côté serveur
      const A = c.ads;
      if (!adsOn(c)) throw new E.GameError('Pas de pub pour le moment.');
      // Même pub renvoyée (réponse perdue au retour dans l'app) : on redonne le même résultat, sans payer deux fois
      const adId = String(a.id || '').slice(0, 40);
      if (adId && s.adDone && s.adDone.id === adId) { result = s.adDone.result; break; }
      if (adCount(s) >= A.perDay) throw new E.GameError('Plus de pub aujourd\'hui : reviens demain !');
      // Une pub vue en entier est toujours payée : 5 s d'écart suffisent à bloquer les appels en rafale
      if (s.adLast && now - s.adLast < Math.min(A.gapSec, 5) * 1000) throw new E.GameError('Attends quelques secondes avant la pub suivante.');
      const kind = String(a.kind || 'shop');
      if (kind === 'triple') {
        if (!s.adOffer || s.adOffer.until + 3 * 60e3 < now) throw new E.GameError('Cette offre est terminée.');
        const n = s.adOffer.coins; E.earn(s, n); delete s.adOffer;
        result = { kind, gained: n };
      } else if (kind === 'x2') {
        s.boostUntil = Math.max(s.boostUntil || 0, now) + A.boostMinutes * 60e3;
        result = { kind, boostUntil: s.boostUntil, minutes: A.boostMinutes };
      } else if (kind === 'shop') {
        result = { kind, gained: E.warp(s, A.shopMinutes * 60, now, mods) };
      } else throw new E.GameError('Pub inconnue.');
      s.adLog = { day: T.parisDate(), n: adCount(s) + 1 }; s.adLast = now;
      if (adId) s.adDone = { id: adId, result };
      try { dbRun('INSERT INTO tycoon_events (user_id, name, data, session, at) VALUES (?,?,?,?,?)', [userId, 'ad_reward', JSON.stringify({ kind }), '', now]); } catch {}
      break;
    }
    case 'chest': {
      // Coffre du jour = série journalière : récompense du jour (gemmes ou pack) + revenus offerts + XP du pass
      const [today, yest, before] = streakDays(now);
      if (s.chestDay === today) throw new E.GameError('Coffre déjà ouvert aujourd\'hui, reviens demain !');
      const st = E.streakClaim(s, today, yest, before, !!a.keep);
      s.chestDay = today;
      if (passLive) s.pass.xp += 100;
      let pack = null;
      if (st.reward.pack) pack = require('./tycoon-market').grantPack(userId, s, st.reward.pack, now);
      result = { gained: E.warp(s, c.chestMinutes * 60, now, mods), day: st.day, gems: st.reward.gems || 0, saved: st.saved, pack };
      break;
    }
    case 'k13buy': {
      // Vrais avantages K13 (codes promo boutique, rôles Discord…) payés en pièces
      const item = k13Shop(userId, s, b, h).find(i => i.id === Number(a.item));
      if (!item) throw new E.GameError('Article introuvable.');
      const pay = {
        enough: () => s.coins >= item.price,
        missing: () => `Il te faut ${E.fmt(item.price)} pièces.`,
        debit: () => { if (s.coins < item.price) return false; s.coins -= item.price; return true; },
        refund: () => { s.coins += item.price; },
      };
      const r = await require('./shop').purchase(userId, item.id, pay);
      if (!r.ok) { save(userId, s); throw new E.GameError(r.message); }
      result = { ...r, price: item.price };
      break;
    }
    case 'skin':
      result = E.buyCosmetic(s, a.id);
      break;
    case 'pass':
      if (!passLive) throw new E.GameError('Pas de saison en cours.');
      result = E.claimPass(s, Number(a.tier), a.track === 'prem' ? 'prem' : 'free', now, mods);
      break;
    case 'passbuy':
      if (!passLive) throw new E.GameError('Pas de saison en cours.');
      if (s.pass.premium) throw new E.GameError('Tu as déjà le pass premium.');
      if (s.gems < c.pass.gems) throw new E.GameError(`Il te faut ${c.pass.gems} 💎.`);
      s.gems -= c.pass.gems; s.pass.premium = true;
      result = { premium: true };
      break;
    case 'gemshop': {
      const item = c.gemShop[a.item];
      if (!item) throw new E.GameError('Article introuvable.');
      if (item.kind === 'tickets') {
        // Une équipe (a.team) ou toutes celles qui ne sont pas pleines : prix par joueur de l'équipe
        const t = a.team !== undefined && a.team !== null ? Number(a.team) : a.player !== undefined && a.player !== null ? (s.players[Number(a.player)] || {}).team || 0 : undefined;
        const r = E.refillCost(s, item.gems, now, t);
        if (!r.teams.length) throw new E.GameError('Tous les tickets sont déjà pleins.');
        if (s.gems < r.gems) throw new E.GameError(`Il te faut ${r.gems} 💎.`);
        s.gems -= r.gems;
        for (const k of r.teams) { s.teams[k].tickets = E.TICKET_MAX; s.teams[k].ticketAt = now; }
        result = { tickets: r.tickets, team: t === undefined ? null : s.teams[t].name };
        break;
      }
      if (s.gems < item.gems) throw new E.GameError(`Il te faut ${item.gems} 💎.`);
      if (item.kind === 'x2' && s.boostUntil > now) throw new E.GameError('Un boost ×2 est déjà actif.');
      s.gems -= item.gems;
      if (item.kind === 'x2') { s.boostUntil = now + item.hours * 3600e3; result = { boostUntil: s.boostUntil }; }
      else result = { gained: E.warp(s, item.hours * 3600, now, mods) };
      break;
    }
    case 'exchange': {
      const ex = c.exchange;
      if (!ex.points || !ex.gems) throw new E.GameError('Échange désactivé.');
      if (exchangedToday(userId) + ex.gems > ex.dailyGems) throw new E.GameError(`Maximum ${ex.dailyGems} 💎 par jour en échange de points.`);
      const r = dbRun('UPDATE users SET points=points-? WHERE id=? AND points>=?', [ex.points, userId, ex.points]);
      if (!r.changes) throw new E.GameError(`Il te faut ${ex.points.toLocaleString('fr-FR')} points.`);
      logPoints(userId, -ex.points, 'tycoon', 'K13 Tycoon : échange contre des gemmes');
      s.gems += ex.gems;
      result = { gems: ex.gems };
      break;
    }
    default: throw new E.GameError('Action inconnue.');
  }
  // Moments clés → offre mega de 10 min
  if (['play', 'cup', 'cupall', 'match', 'matchall'].includes(a.type) && E.teamTickets(s, now) === 0) maybeMega(userId, s, 'tickets', now);
  if (a.type === 'move') maybeMega(userId, s, 'move', now);
  else if (a.type !== 'bonus' && a.type !== 'offer') playMega(userId, s, now);
  const unlocked = await grantRewards(userId, s, b);
  s.peakIps = peakIps(s, b, h);
  save(userId, s);
  return view(userId, s, b, h, passLive, { result, unlocked });
}

// ── Menu de triche (admin, pour tester) ─────────────────────────────────────────────
function findUser(q) {
  const v = String(q || '').trim();
  if (!v) return null;
  return dbGet('SELECT id, username, discord_username FROM users WHERE id=? OR lower(username)=lower(?) OR lower(discord_username)=lower(?) OR discord_id=?', [Number(v) || -1, v, v, v]);
}
function cheat(q, kind, value) {
  const u = findUser(q);
  if (!u) throw new E.GameError('Membre introuvable (ID, pseudo ou ID Discord).');
  const now = Date.now(), c = settings();
  const s = kind === 'reset' ? E.create(now, u.discord_username || u.username) : load(u.id, now);
  E.settle(s, now, { offlineHours: c.offlineHours });
  const n = Number(value);
  const need = () => { if (!Number.isFinite(n)) throw new E.GameError('Valeur attendue.'); return n; };
  let msg = '';
  switch (kind) {
    case 'coins': E.earn(s, need()); msg = `+${E.fmt(n)} pièces`; break;
    case 'hours': { const g = Math.max(1000, E.incomePerSec(s, {}, now) * need() * 3600); E.earn(s, g); msg = `+${E.fmt(g)} pièces (${n} h de revenus)`; break; }
    case 'gems': s.gems = Math.max(0, s.gems + need()); msg = `Gemmes : ${s.gems}`; break;
    case 'tickets': E.fillTickets(s, now); msg = 'Tickets pleins pour toutes ses équipes'; break;
    case 'rival': { E.syncRival(s, now); if (!s.rival) throw new E.GameError('Pas encore de rivale : il faut finir le tuto et jouer une cup.'); E.duelAdd(s, now, Number.isFinite(n) && n > 0 ? n : s.rival.goal); msg = `Rivale : ${s.rival.pts} / ${s.rival.goal} points${s.rival.won ? ' (battue)' : ''}`; break; }
    case 'pr': { const p = s.players[0]; p.cups.push({ t: now, cup: 'final', place: 1, pr: need(), prize: 0 }); if (p.cups.length > E.PR_CUPS) p.cups = p.cups.slice(-E.PR_CUPS); p.stats.peakPR = Math.max(p.stats.peakPR, E.prOf(p, now)); s.stats.peakPR = Math.max(s.stats.peakPR, p.stats.peakPR); msg = `PR de ${p.name} : ${E.prFmt(E.prOf(p, now))}`; break; }
    case 'maxteam': for (const x of s.teams) { for (const it of E.SETUP) x.setup[it.id] = E.SETUP_MAX; delete x.broken; } for (const p of s.players) { p.train = E.TRAIN.max; p.stats.cups = Math.max(p.stats.cups, 1200); } msg = 'Setup, entraînement et expérience au max'; break;
    case 'poles': s.rooms.forEach((r, i) => { r.lvl = Math.max(r.lvl, Number.isFinite(n) && n > 0 ? Math.min(E.MAX_LEVEL, n) : 1); r.mgr = true; }); msg = 'Tous les pôles ouverts avec leur staff'; break;
    case 'boost': s.boostUntil = now + (Number.isFinite(n) && n > 0 ? n : 1) * 3600e3; msg = 'Boost ×2 actif'; break;
    case 'chest': s.chestDay = ''; msg = 'Coffre du jour disponible'; break;
    case 'premium': s.pass.premium = true; msg = 'Pass premium activé'; break;
    case 'flyer': s.bonusAt = 0; s.forceFlyer = now; msg = 'Bonus volant envoyé : il traverse son écran dans la minute (s\'il joue)'; break;
    case 'offer': {
      // Offre limitée envoyée tout de suite (sans attendre l'écart de 15 min) ; valeur = jackpot, rush, tickets, daily ou move
      const reason = MEGA[String(value || '').trim()] ? String(value).trim() : 'jackpot';
      const m = maybeMega(u.id, s, reason, now, { force: true });
      if (!m) throw new E.GameError(!canSell() || !settings().gemsForSale ? 'Offre impossible : les gemmes ne sont pas en vente (Stripe).' : 'Offre impossible : le membre n\'a pas fini le tuto.');
      msg = `Offre « ${m.name} » envoyée : elle s'affiche dans la minute, pendant 10 min`;
      break;
    }
    case 'reset': msg = 'Partie remise à zéro'; break;
    default: throw new E.GameError('Triche inconnue.');
  }
  save(u.id, s);
  return { user: { id: u.id, name: u.discord_username || u.username }, message: msg, summary: { coins: E.fmt(s.coins), gems: s.gems, pr: E.prOf(s, now), players: s.players.length, rating: E.rating(s) } };
}

// ── Admin : voir et modifier toute la partie d'un membre (l'état d'avant est gardé pour annuler) ──
const finite = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
function adminDefs() {
  return {
    rooms: E.ROOMS.map(r => ({ id: r.id, name: r.name, emoji: r.emoji })), setup: E.SETUP.map(x => ({ id: x.id, name: x.name, emoji: x.emoji })),
    setupMax: E.SETUP_MAX, trainMax: E.TRAIN.max, ticketMax: E.TICKET_MAX, maxLevel: E.MAX_LEVEL, worlds: E.WORLDS, playerMax: E.PLAYER_MAX, teamMax: E.TEAM_MAX,
    cosmetics: E.COSMETICS.map(c => ({ id: c.id, kind: c.kind, name: c.name })), passTiers: E.PASS_TIERS, passNeeds: Array.from({ length: E.PASS_TIERS + 1 }, (_, t) => E.passNeed(t)),
  };
}
function adminGet(id) {
  const u = dbGet('SELECT id, username, discord_username FROM users WHERE id=?', [Number(id)]);
  if (!u) throw new E.GameError('Membre introuvable.');
  const now = Date.now(), s = load(u.id, now);
  E.settle(s, now, { offlineHours: settings().offlineHours });
  save(u.id, s);
  return {
    user: { id: u.id, name: u.discord_username || u.username }, state: s, defs: adminDefs(), now,
    summary: { pr: E.prOf(s, now), rating: E.rating(s), ips: E.incomePerSec(s, {}, now), open: E.openPoles(s), world: E.worldName(s) },
    history: dbAll('SELECT id, note, by, created_at FROM tycoon_admin_log WHERE user_id=? ORDER BY id DESC LIMIT 10', [u.id]),
  };
}
// Nettoie un état envoyé par l'admin : bons types, bornes du jeu, puis migrate (rien ne manque)
function sanitize(s, now) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.players) || !s.players.length || !Array.isArray(s.rooms)) throw new E.GameError('Partie invalide : il faut au moins un joueur et la liste des pôles.');
  if (s.players.length > E.PLAYER_MAX * E.TEAM_MAX) throw new E.GameError(`${E.PLAYER_MAX * E.TEAM_MAX} joueurs maximum.`);
  for (const k of ['coins', 'gems', 'rep', 'moves', 'earnings', 'earnedTotal', 'runEarned', 'boostUntil']) s[k] = Math.max(0, finite(s[k]));
  s.gems = Math.round(s.gems); s.rep = Math.round(s.rep); s.moves = Math.round(s.moves);
  s.teams = Array.isArray(s.teams) && s.teams.length ? s.teams.slice(0, E.TEAM_MAX).map((t, i) => ({ ...t, name: String(t?.name || `Équipe ${i + 1}`).slice(0, 16) })) : [{ name: 'K13 Esport' }];
  for (const x of s.teams) { const o = x.setup && typeof x.setup === 'object' ? x.setup : {}; x.setup = {}; for (const it of E.SETUP) x.setup[it.id] = Math.min(E.SETUP_MAX, Math.max(0, Math.round(finite(o[it.id])))); }
  for (const x of s.teams) if (x.tickets !== undefined) { x.tickets = Math.min(E.TICKET_MAX, Math.max(0, Math.round(finite(x.tickets, E.TICKET_MAX)))); x.ticketAt = finite(x.ticketAt, now) || now; }
  s.players.forEach((p, i) => {
    p.id = i; p.name = String(p.name || `Joueur ${i + 1}`).slice(0, 16);
    p.team = Math.min(s.teams.length - 1, Math.max(0, Math.round(finite(p.team))));
    p.train = Math.min(E.TRAIN.max, Math.max(0, Math.round(finite(p.train))));
    p.cups = Array.isArray(p.cups) ? p.cups.slice(-E.PR_CUPS) : [];
    p.earnings = Math.max(0, finite(p.earnings));
  });
  s.rooms.forEach(r => { if (r) r.lvl = Math.min(E.MAX_LEVEL, Math.max(0, Math.round(finite(r.lvl)))); });
  if (!s.rooms[0] || !s.rooms[0].lvl) s.rooms[0] = { ...(s.rooms[0] || {}), lvl: 1 };
  s.pass = { id: '', free: [], prem: [], ...(s.pass || {}) }; s.pass.xp = Math.max(0, finite(s.pass.xp)); s.pass.premium = !!s.pass.premium;
  s.cos = s.cos && typeof s.cos === 'object' ? s.cos : {};
  s.cos.owned = [...new Set((Array.isArray(s.cos.owned) ? s.cos.owned : []).filter(id => E.COS_BY_ID[id]))];
  s.v = E.VERSION || s.v || 6;
  const out = E.migrate(s, now);
  for (const [k, v] of Object.entries(out.cos.eq || {})) if (!out.cos.owned.includes(v)) out.cos.owned.push(v);
  return out;
}
function adminSave(id, state, { note = 'Modification admin', by = 'admin' } = {}) {
  const u = dbGet('SELECT id FROM users WHERE id=?', [Number(id)]);
  if (!u) throw new E.GameError('Membre introuvable.');
  const now = Date.now();
  const s = sanitize(JSON.parse(JSON.stringify(state)), now);
  const old = dbGet('SELECT data FROM tycoon WHERE user_id=?', [u.id]);
  if (old) dbRun('INSERT INTO tycoon_admin_log (user_id, data, note, by) VALUES (?,?,?,?)', [u.id, old.data, String(note).slice(0, 120), by]);
  else load(u.id, now);
  s.last = now;
  save(u.id, s);
  modsCache.delete(u.id);
  return adminGet(u.id);
}
function adminUndo(id, logId) {
  const row = logId ? dbGet('SELECT * FROM tycoon_admin_log WHERE id=? AND user_id=?', [Number(logId), Number(id)]) : dbGet('SELECT * FROM tycoon_admin_log WHERE user_id=? ORDER BY id DESC LIMIT 1', [Number(id)]);
  if (!row) throw new E.GameError('Rien à annuler.');
  const cur = dbGet('SELECT data FROM tycoon WHERE user_id=?', [row.user_id]);
  dbRun('UPDATE tycoon SET data=? WHERE user_id=?', [row.data, row.user_id]);
  dbRun('DELETE FROM tycoon_admin_log WHERE id>=? AND user_id=?', [row.id, row.user_id]);
  if (cur) dbRun('INSERT INTO tycoon_admin_log (user_id, data, note, by) VALUES (?,?,?,?)', [row.user_id, cur.data, `Avant l'annulation de « ${row.note} »`, 'admin']);
  const s = load(row.user_id, Date.now()); save(row.user_id, s); modsCache.delete(row.user_id);
  return adminGet(row.user_id);
}

// Classement façon tracker : PR, earnings, niveau du joueur
// Le classement passe au PR cumulé : on recalcule une fois toutes les parties au premier affichage
let trophiesFixed = false;
function fixTrophies() {
  if (trophiesFixed) return; trophiesFixed = true;
  const now = Date.now();
  for (const r of dbAll('SELECT user_id, data FROM tycoon')) {
    try { const s = JSON.parse(r.data); if (Array.isArray(s.players)) dbRun('UPDATE tycoon SET trophies=? WHERE user_id=?', [teamPR(s, now), r.user_id]); } catch {}
  }
}
// Classement d'un jeu : PR des 5 meilleurs joueurs de ce jeu (recalculé toutes les 30 s)
let gameBoards = { at: 0, by: {} };
function gameLeaderboard(userId, game, limit = 25) {
  const now = Date.now();
  if (now - gameBoards.at > 30e3) {
    const by = {}, players = {}, all = {};
    for (const r of dbAll(`SELECT t.user_id, t.data, u.username, u.discord_username, u.discord_avatar, u.discord_id FROM tycoon t JOIN users u ON u.id=t.user_id`)) {
      let d; try { d = JSON.parse(r.data); } catch { continue; }
      if (!Array.isArray(d.players)) continue;
      const ps = E.allPlayers(d);
      for (const g of E.GAMES) {
        const pr = E.gamePR(ps, g.id, now);
        const mine = ps.filter(p => (p.game || 'dropzone') === g.id).sort((a, b) => E.prOf(b, now) - E.prOf(a, now));
        for (const p of mine) (players[g.id] = players[g.id] || []).push({ user: r.user_id, org: r.discord_username || r.username, name: p.name, pr: E.prOf(p, now), ovr: E.playerOvr(p), nat: E.ensureTraits(p).nat, role: p.role, card: p.card || null, cups: p.stats.cups || 0, wins: p.stats.wins || 0 });
        { const o = all[r.user_id] = all[r.user_id] || { user: r.user_id, name: r.discord_username || r.username, pr: 0, games: [], earnings: d.earnings || 0, wins: 0, n: ps.length,
          avatar: r.discord_id && r.discord_avatar ? `https://cdn.discordapp.com/avatars/${r.discord_id}/${r.discord_avatar}.png?size=64` : null };
          if (pr) { o.pr += pr; o.games.push(g.id); } o.wins += mine.reduce((a, p) => a + (p.stats.wins || 0), 0); }
        if (!pr) continue;
        (by[g.id] = by[g.id] || []).push({ user: r.user_id, name: r.discord_username || r.username, pr, star: mine[0] ? mine[0].name : null, n: mine.length, wins: mine.reduce((a, p) => a + (p.stats.wins || 0), 0),
          outfit: d.cos?.eq?.outfit || 'outfit:k13', avatar: r.discord_id && r.discord_avatar ? `https://cdn.discordapp.com/avatars/${r.discord_id}/${r.discord_avatar}.png?size=64` : null });
      }
    }
    by.all = Object.values(all).sort((a, b) => b.pr - a.pr || b.earnings - a.earnings);
    for (const g of Object.keys(by)) by[g].sort((a, b) => b.pr - a.pr);
    for (const g of Object.keys(players)) players[g].sort((a, b) => b.pr - a.pr || b.ovr - a.ovr);
    gameBoards = { at: now, by, players };
  }
  const list = gameBoards.by[game] || [], k = list.findIndex(x => x.user === userId);
  return { ok: true, game, rank: k >= 0 ? k + 1 : null, total: list.length, me: k >= 0 ? { pr: list[k].pr } : null, top: list.slice(0, limit).map((x, n) => ({ pos: n + 1, me: x.user === userId, name: x.name, pr: x.pr, star: x.star, team: x.n, wins: x.wins, outfit: x.outfit, avatar: x.avatar })) };
}
// Classement mondial des JOUEURS d'un jeu (toutes orgas) : top 100 + la place de chacun de mes joueurs
function playerBoard(userId, game, limit = 100) {
  gameLeaderboard(userId, game, 1);
  const list = (gameBoards.players || {})[game] || [];
  const mine = [];
  list.forEach((x, k) => { if (x.user === userId) mine.push({ pos: k + 1, ...x, me: true }); });
  const strip = (x, k) => ({ pos: k + 1, me: x.user === userId, org: x.org, name: x.name, pr: x.pr, ovr: x.ovr, nat: x.nat, role: x.role, cups: x.cups, wins: x.wins });
  return { ok: true, game, total: list.length, top: list.slice(0, limit).map(strip), mine: mine.map(x => strip(x, x.pos - 1)) };
}
function leaderboard(userId, limit = 25, game) {
  if (game && E.GAMES.some(g => g.id === game)) return gameLeaderboard(userId, game, limit);
  // Général : les orgas classées par PR total (tous jeux), calculé en direct (le PR des inactifs baisse)
  gameLeaderboard(userId, 'dropzone', 1);
  const list = gameBoards.by.all || [], k = list.findIndex(x => x.user === userId);
  return { ok: true, rank: k >= 0 ? k + 1 : null, total: list.length, me: k >= 0 ? { pr: list[k].pr, games: list[k].games.length } : null,
    top: list.slice(0, limit).map((x, n) => ({ pos: n + 1, me: x.user === userId, name: x.name, pr: x.pr, games: x.games, earnings: x.earnings, wins: x.wins, team: x.n, avatar: x.avatar })) };
}

function stats() {
  const day = T.toSql(new Date(Date.now() - 86400e3)), week = T.toSql(new Date(Date.now() - 7 * 86400e3)), month = T.toSql(new Date(Date.now() - 30 * 86400e3));
  return {
    players: dbGet('SELECT COUNT(*) AS n FROM tycoon').n,
    active24h: dbGet('SELECT COUNT(*) AS n FROM tycoon WHERE updated_at>=?', [day]).n,
    active7d: dbGet('SELECT COUNT(*) AS n FROM tycoon WHERE updated_at>=?', [week]).n,
    sales30d: dbGet("SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS cents FROM tycoon_purchases WHERE status='paid' AND created_at>=?", [month]),
    codes: dbGet("SELECT COUNT(*) AS n, COALESCE(SUM(used),0) AS used FROM promo_codes WHERE tier='tycoon'"),
    topPR: dbGet('SELECT MAX(trophies) AS n FROM tycoon').n || 0,
  };
}

module.exports = { withApp, purchaseMeta, storeProduct, playerBoard, gameLeaderboard, fansBoard, flashOffer, megaOffer, maybeMega, playMega, MEGA, BONUS, load, save, modsFor, hypeOf, state, action, leaderboard, settings, saveSettings, assets, setAsset, stats, cheat, adminGet, adminSave, adminUndo, sanitize, creditHype, k13Price, creditPurchase, refundPurchase, buyGems, grantRewards, bonusesOf, hypeWeek, HYPE_REASONS, DEFAULTS, _clearCache: () => { gameBoards.at = 0; modsCache.clear(); rate.clear(); cache = null; assetsCache = null; } };
