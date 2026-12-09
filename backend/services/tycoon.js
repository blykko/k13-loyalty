'use strict';
/**
 * K13 Tycoon côté serveur : la partie de chaque membre est recalculée ici (le navigateur ne fait qu'afficher).
 *  - Pièces 🪙 : la monnaie du jeu. Paliers de pièces gagnées au total → vraies récompenses (codes promo, gemmes).
 *  - Gemmes 💎 : monnaie premium. Gagnées en jouant (missions, coffre), échangées contre des points Loyalty,
 *    ou achetées (Stripe). Elles servent dans le jeu uniquement : jamais d'argent ni de points en sortie.
 *  - Bonus permanents : maillot acheté ×2 et 12 h hors ligne, grinder ×1,25.
 */
const crypto = require('crypto');
const E = require('../../frontend/public/js/tycoon-engine');
const { dbGet, dbAll, dbRun } = require('../models/db');
const { addPoints, logPoints } = require('./challenges');
const T = require('./time');

const DEFAULTS = {
  enabled: true,
  chestMinutes: 30, chestGems: 5,
  // Boutique de gemmes (dans le jeu)
  gemShop: {
    x2_4h:   { label: 'Boost ×2 pendant 4 h', gems: 40, kind: 'x2', hours: 4 },
    x2_24h:  { label: 'Boost ×2 pendant 24 h', gems: 150, kind: 'x2', hours: 24 },
    warp_2h: { label: 'Saut de 2 h de revenus', gems: 30, kind: 'warp', hours: 2 },
    warp_8h: { label: 'Saut de 8 h de revenus', gems: 100, kind: 'warp', hours: 8 },
  },
  // Points K13 Loyalty → gemmes (sens unique)
  exchange: { points: 500, gems: 10, dailyGems: 50 },
  // Gemmes en vente (Stripe). Prix en centimes.
  gemsForSale: true,
  packs: [
    { id: 'p1', gems: 100, price: 199 },
    { id: 'p2', gems: 550, price: 999, tag: '+10 %' },
    { id: 'p3', gems: 1200, price: 1999, tag: '+20 %' },
    { id: 'p4', gems: 3300, price: 4999, tag: '+32 %' },
  ],
  // Récompenses réelles : pièces gagnées au total (toutes saisons) → une fois par compte
  rewards: [
    { id: 'r1', at: '1B', type: 'gems', value: 50 },
    { id: 'r2', at: '1T', type: 'points', value: 1000 },
    { id: 'r3', at: '1aa', type: 'promo', value: 5 },
    { id: 'r4', at: '1ac', type: 'gems', value: 200 },
    { id: 'r5', at: '1ae', type: 'promo', value: 10 },
    { id: 'r6', at: '1ag', type: 'gems', value: 500 },
    { id: 'r7', at: '1ai', type: 'promo', value: 20 },
  ],
  promoDays: 60,
  offlineHours: 6, jerseyOfflineHours: 12,
  sponsor: { name: '', url: '', logo: '' }, // salle « Bureau sponsors » présentée par un partenaire (vide = aucun)
};
const KEY = 'tycoon_settings';
function settings() {
  let saved = {};
  try { saved = JSON.parse(dbGet('SELECT value FROM app_settings WHERE key=?', [KEY])?.value || '{}'); } catch {}
  return {
    ...DEFAULTS, ...saved,
    gemShop: { ...DEFAULTS.gemShop, ...(saved.gemShop || {}) }, exchange: { ...DEFAULTS.exchange, ...(saved.exchange || {}) },
    sponsor: { ...DEFAULTS.sponsor, ...(saved.sponsor || {}) },
    packs: Array.isArray(saved.packs) ? saved.packs : DEFAULTS.packs, rewards: Array.isArray(saved.rewards) ? saved.rewards : DEFAULTS.rewards,
  };
}
function saveSettings(input) {
  const cur = settings();
  const num = (v, d) => (v === undefined ? d : Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : (() => { throw new Error('Nombre positif attendu'); })());
  const out = { ...cur };
  for (const k of ['chestMinutes', 'chestGems', 'promoDays', 'offlineHours', 'jerseyOfflineHours']) out[k] = num(input[k], cur[k]);
  if (input.enabled !== undefined) out.enabled = !!input.enabled;
  if (input.gemsForSale !== undefined) out.gemsForSale = !!input.gemsForSale;
  if (input.exchange) out.exchange = { points: num(input.exchange.points, cur.exchange.points), gems: num(input.exchange.gems, cur.exchange.gems), dailyGems: num(input.exchange.dailyGems, cur.exchange.dailyGems) };
  if (input.gemShop) for (const [k, v] of Object.entries(input.gemShop)) if (out.gemShop[k]) out.gemShop[k] = { ...out.gemShop[k], gems: num(v.gems, out.gemShop[k].gems), hours: num(v.hours, out.gemShop[k].hours) };
  if (input.packs) out.packs = input.packs.slice(0, 6).map((p, n) => ({ id: `p${n + 1}`, gems: Math.round(num(p.gems)), price: Math.round(num(p.price)), tag: String(p.tag || '').slice(0, 12) })).filter(p => p.gems > 0 && p.price >= 50);
  if (input.rewards) {
    out.rewards = input.rewards.slice(0, 30).map((r, n) => {
      if (!(E.parseBig(r.at) > 0)) throw new Error(`Palier invalide : ${r.at} (ex. 1aa, 500T)`);
      if (!['promo', 'gems', 'points'].includes(r.type)) throw new Error('Type de récompense : promo, gems ou points');
      if (r.type === 'promo' && ![5, 10, 20].includes(Number(r.value))) throw new Error('Code promo : 5, 10 ou 20 %');
      return { id: r.id || `r${Date.now().toString(36)}${n}`, at: String(r.at).trim(), type: r.type, value: Number(r.value) };
    });
  }
  if (input.sponsor) {
    out.sponsor = { name: String(input.sponsor.name || '').slice(0, 40), url: String(input.sponsor.url || '').slice(0, 300), logo: String(input.sponsor.logo || '').slice(0, 300) };
    if (out.sponsor.url && !/^https:\/\//.test(out.sponsor.url)) throw new Error('Lien du sponsor : https:// attendu');
    if (out.sponsor.logo && !/^https:\/\//.test(out.sponsor.logo)) throw new Error('Logo du sponsor : https:// attendu');
  }
  dbRun('INSERT INTO app_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [KEY, JSON.stringify(out)]);
  return settings();
}

// ── Bonus du membre (maillot, grinder) : 5 min en cache pour ne pas interroger Discord à chaque clic ──
const modsCache = new Map();
async function bonusesOf(userId) {
  const hit = modsCache.get(userId);
  if (hit && Date.now() - hit.at < 5 * 60e3) return hit.v;
  const u = dbGet('SELECT discord_id FROM users WHERE id=?', [userId]);
  let jersey = false, grinder = false;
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
  const v = { jersey, grinder };
  modsCache.set(userId, { at: Date.now(), v });
  return v;
}
const modsFor = (b, c = settings()) => ({ jersey: b.jersey, grinder: b.grinder, offlineHours: b.jersey ? c.jerseyOfflineHours : c.offlineHours });

// ── Sauvegarde ─────────────────────────────────────────────────────────────────
function load(userId, now) {
  const row = dbGet('SELECT data FROM tycoon WHERE user_id=?', [userId]);
  let s = null;
  if (row) { try { s = JSON.parse(row.data); } catch {} }
  if (s && s.v === 2) return s;
  const fresh = E.create(now);
  if (s) fresh.gems = Number(s.gems) || 0; // ancienne version de test : on repart de zéro
  if (row) dbRun('UPDATE tycoon SET data=? WHERE user_id=?', [JSON.stringify(fresh), userId]);
  else dbRun('INSERT OR IGNORE INTO tycoon (user_id, data) VALUES (?,?)', [userId, JSON.stringify(fresh)]);
  return fresh;
}
function save(userId, s) {
  dbRun("UPDATE tycoon SET data=?, trophies=?, earned_total=?, prestiges=?, updated_at=datetime('now') WHERE user_id=?",
    [JSON.stringify(s), s.trophies, s.earnedTotal, s.prestiges, userId]);
}

// ── Récompenses réelles (paliers de pièces gagnées au total) ───────────────────
function promoCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return `K13T-${Array.from(crypto.randomBytes(6), b => chars[b % chars.length]).join('')}`;
}
async function grantRewards(userId, s) {
  const c = settings(), out = [];
  // Badges K13 Loyalty liés au jeu
  try {
    const { unlock, BADGES } = require('./loyalty');
    const got = [];
    if (s.rooms.length >= 5 && unlock(userId, 'tycoon_rooms')) got.push('tycoon_rooms');
    if (s.prestiges >= 1 && unlock(userId, 'tycoon_season')) got.push('tycoon_season');
    if (s.earnedTotal >= 1e15 && unlock(userId, 'tycoon_aa')) got.push('tycoon_aa');
    for (const id of got) { const b = BADGES.find(x => x.id === id); if (b) out.push({ id: `badge-${id}`, type: 'badge', text: `Badge ${b.icon} ${b.name}` }); }
  } catch {}
  for (const r of c.rewards) {
    if (s.rewards.includes(r.id) || s.earnedTotal < E.parseBig(r.at)) continue;
    s.rewards.push(r.id);
    const label = `K13 Tycoon : palier ${r.at}`;
    if (r.type === 'gems') { s.gems += r.value; out.push({ ...r, text: `+${r.value} 💎` }); }
    if (r.type === 'points') { addPoints(userId, r.value, 'tycoon', label); out.push({ ...r, text: `+${r.value.toLocaleString('fr-FR')} pts K13 Loyalty` }); }
    if (r.type === 'promo') {
      let code = promoCode();
      const stripe = require('./stripe');
      if (stripe.isStripeConfigured()) {
        try { code = (await stripe.createPromoCode(r.value, code, c.promoDays)).code; } catch (e) { console.warn('[Tycoon] code Stripe :', e.message); }
      }
      dbRun(`INSERT INTO promo_codes (code,user_id,discount,tier,expires_at) VALUES (?,?,?,?,datetime('now','+${Math.round(c.promoDays)} days'))`, [code, userId, r.value, 'tycoon']);
      out.push({ ...r, code, text: `Code -${r.value} % : ${code}` });
      console.log(`[Tycoon] Récompense ${r.at} → code -${r.value} % pour le membre ${userId}`);
    }
  }
  return out;
}

// ── Gemmes : achats Stripe ─────────────────────────────────────────────────────
function siteUrl() { return require('./notify').siteUrl() || ''; }
async function buyGems(userId, packId, { stripe } = {}) {
  const c = settings();
  if (!c.gemsForSale) throw new E.GameError('Les gemmes ne sont pas en vente pour le moment.');
  const pack = c.packs.find(p => p.id === packId);
  if (!pack) throw new E.GameError('Pack introuvable.');
  const api = stripe || require('./shop/stripe-api').createStripeApi();
  const site = siteUrl();
  const meta = { k13_kind: 'gems', user_id: String(userId), gems: String(pack.gems), pack: pack.id };
  const session = await api.post('/checkout/sessions', {
    mode: 'payment', locale: 'fr',
    line_items: [{ quantity: 1, price_data: { currency: 'eur', unit_amount: pack.price, product_data: { name: `${pack.gems.toLocaleString('fr-FR')} gemmes K13 Tycoon`, description: 'Monnaie du jeu K13 Tycoon, sur loyalty.k13-esport.com' } } }],
    client_reference_id: `gems-${userId}`, metadata: meta, payment_intent_data: { metadata: meta },
    custom_text: { submit: { message: 'Les gemmes sont livrées tout de suite dans ton jeu : en payant, tu demandes cette livraison immédiate et renonces au droit de rétractation. Elles ne sont ni remboursables ni échangeables contre de l\'argent. Mineur ? Demande l\'accord d\'un parent.' } },
    success_url: `${site}/?gems=ok#tycoon`, cancel_url: `${site}/#tycoon`,
  });
  return { url: session.url };
}
// Webhook Stripe : crédite une seule fois par session payée
function creditPurchase(session) {
  const m = session.metadata || {};
  if (m.k13_kind !== 'gems' || session.payment_status !== 'paid') return { status: 'ignored' };
  const userId = Number(m.user_id), gems = Math.round(Number(m.gems));
  if (!userId || !(gems > 0)) return { status: 'invalid' };
  if (dbGet('SELECT 1 AS x FROM tycoon_purchases WHERE session_id=?', [session.id])) return { status: 'duplicate' };
  dbRun('INSERT INTO tycoon_purchases (session_id, payment_intent, user_id, gems, amount_cents) VALUES (?,?,?,?,?)',
    [session.id, session.payment_intent || null, userId, gems, session.amount_total || 0]);
  const s = load(userId, Date.now());
  s.gems += gems;
  save(userId, s);
  console.log(`[Tycoon] ${gems} gemmes achetées par le membre ${userId} (${((session.amount_total || 0) / 100).toFixed(2)} €)`);
  return { status: 'credited', gems };
}
// Remboursement : on retire les gemmes (sans descendre sous zéro)
function refundPurchase(charge) {
  const p = charge.payment_intent && dbGet("SELECT * FROM tycoon_purchases WHERE payment_intent=? AND status='paid'", [charge.payment_intent]);
  if (!p) return { status: 'ignored' };
  dbRun("UPDATE tycoon_purchases SET status='refunded' WHERE session_id=?", [p.session_id]);
  const s = load(p.user_id, Date.now());
  s.gems = Math.max(0, s.gems - p.gems);
  save(p.user_id, s);
  return { status: 'refunded' };
}

// Limite anti-spam : 25 actions par seconde et par membre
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

// Vue envoyée au navigateur
function view(userId, s, b, extra = {}) {
  const c = settings();
  return {
    ok: true, state: s, now: Date.now(), bonuses: b, mods: modsFor(b, c),
    chestReady: s.chestDay !== T.parisDate(), chestGems: c.chestGems, chestMinutes: c.chestMinutes,
    gemShop: c.gemShop, exchange: { ...c.exchange, today: exchangedToday(userId) },
    packs: c.gemsForSale && process.env.STRIPE_SECRET_KEY ? c.packs : [],
    rewards: c.rewards.map(r => ({ ...r, amount: E.parseBig(r.at), done: s.rewards.includes(r.id) })),
    codes: dbAll("SELECT code, discount, used, expires_at FROM promo_codes WHERE user_id=? AND tier='tycoon' ORDER BY created_at DESC", [userId]),
    sponsor: c.sponsor.name ? c.sponsor : null,
    balance: dbGet('SELECT points FROM users WHERE id=?', [userId])?.points ?? 0,
    ...extra,
  };
}

async function state(userId) {
  const now = Date.now(), b = await bonusesOf(userId), mods = modsFor(b);
  const s = load(userId, now);
  const before = s.last;
  const gained = E.settle(s, now, mods);
  const unlocked = await grantRewards(userId, s);
  save(userId, s);
  const away = now - before;
  return view(userId, s, b, {
    unlocked,
    ...(away > 5 * 60e3 && gained > 0 ? { offline: { gained, minutes: Math.round(Math.min(away, mods.offlineHours * 3600e3) / 60e3), capped: away > mods.offlineHours * 3600e3 } } : {}),
  });
}

async function action(userId, a = {}) {
  const c = settings();
  if (!c.enabled) throw new E.GameError('Le Tycoon est en pause pour le moment.');
  if (tooFast(userId)) throw new E.GameError('Doucement 😅');
  if (a.type === 'buygems') return { ok: true, ...(await buyGems(userId, a.pack)) };
  const now = Date.now(), b = await bonusesOf(userId), mods = modsFor(b, c);
  const s = load(userId, now);
  E.settle(s, now, mods);
  let result = {};
  switch (a.type) {
    case 'level': case 'open': case 'run': case 'runall': case 'hire': case 'ability': case 'prestige':
      result = E.act(s, { type: a.type, target: a.target === undefined ? undefined : String(a.target), k: a.k }, now);
      break;
    case 'mission':
      result = E.claimMission(s, Number(a.id), now, mods);
      break;
    case 'chest': {
      if (s.chestDay === T.parisDate()) throw new E.GameError('Coffre déjà ouvert aujourd\'hui, reviens demain !');
      s.chestDay = T.parisDate();
      s.gems += c.chestGems;
      result = { gained: E.warp(s, c.chestMinutes * 60, now, mods), gems: c.chestGems };
      break;
    }
    case 'gemshop': {
      const item = c.gemShop[a.item];
      if (!item) throw new E.GameError('Article introuvable.');
      if (s.gems < item.gems) throw new E.GameError(`Il te faut ${item.gems} 💎.`);
      if (item.kind === 'x2' && s.boostUntil > now) throw new E.GameError('Un boost ×2 est déjà actif.');
      s.gems -= item.gems;
      if (item.kind === 'x2') { E.settle(s, now, mods); s.boostUntil = now + item.hours * 3600e3; result = { boostUntil: s.boostUntil }; }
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
  const unlocked = await grantRewards(userId, s);
  save(userId, s);
  return view(userId, s, b, { result, unlocked });
}

function leaderboard(userId, limit = 20) {
  const rows = dbAll(`SELECT t.user_id, t.trophies, t.earned_total, t.prestiges, u.username, u.discord_username, u.discord_avatar, u.discord_id
    FROM tycoon t JOIN users u ON u.id=t.user_id ORDER BY t.earned_total DESC LIMIT ?`, [limit]);
  const me = dbGet('SELECT earned_total FROM tycoon WHERE user_id=?', [userId]);
  const rank = me ? dbGet('SELECT COUNT(*)+1 AS r FROM tycoon WHERE earned_total>?', [me.earned_total]).r : null;
  return {
    ok: true, rank,
    top: rows.map((r, n) => ({
      pos: n + 1, me: r.user_id === userId, name: r.discord_username || r.username, trophies: r.trophies, earned: r.earned_total, seasons: r.prestiges,
      avatar: r.discord_id && r.discord_avatar ? `https://cdn.discordapp.com/avatars/${r.discord_id}/${r.discord_avatar}.png?size=64` : null,
    })),
  };
}

function stats() {
  const day = T.toSql(new Date(Date.now() - 86400e3)), week = T.toSql(new Date(Date.now() - 7 * 86400e3)), month = T.toSql(new Date(Date.now() - 30 * 86400e3));
  return {
    players: dbGet('SELECT COUNT(*) AS n FROM tycoon').n,
    active24h: dbGet('SELECT COUNT(*) AS n FROM tycoon WHERE updated_at>=?', [day]).n,
    active7d: dbGet('SELECT COUNT(*) AS n FROM tycoon WHERE updated_at>=?', [week]).n,
    sales30d: dbGet("SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS cents FROM tycoon_purchases WHERE status='paid' AND created_at>=?", [month]),
    codes: dbGet("SELECT COUNT(*) AS n, COALESCE(SUM(used),0) AS used FROM promo_codes WHERE tier='tycoon'"),
  };
}

module.exports = { state, action, leaderboard, settings, saveSettings, stats, creditPurchase, refundPurchase, buyGems, grantRewards, bonusesOf, DEFAULTS, _clearCache: () => { modsCache.clear(); rate.clear(); } };
