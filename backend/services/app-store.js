'use strict';
/**
 * App mobile (App Store / Google Play) : comptes du jeu et achats intégrés.
 *
 * Comptes : on joue tout de suite en invité (un secret aléatoire gardé par l'app sur le téléphone), puis on
 * sauvegarde sa partie avec Apple ou Google (obligatoire pour le mercato entre joueurs : pas de multi-comptes).
 * Les jetons Apple / Google sont vérifiés ici avec leurs clés publiques (JWKS), sans bibliothèque externe.
 *
 * Achats : RevenueCat passe l'achat Apple / Google puis prévient le serveur (webhook). Avant l'achat, l'app
 * demande une « intention » : le serveur fige le contenu (gemmes, offre du moment, lot de packs) avec les mêmes
 * règles que Stripe sur le site, puis le webhook le livre avec creditPurchase.
 */
const crypto = require('crypto');
const { dbGet, dbAll, dbRun } = require('../models/db');

let ready = false;
function init() {
  if (ready) return; ready = true;
  dbRun(`CREATE TABLE IF NOT EXISTS app_accounts (
    user_id INTEGER PRIMARY KEY, guest_hash TEXT UNIQUE, apple_sub TEXT UNIQUE, google_sub TEXT UNIQUE,
    email TEXT, platform TEXT, created_at INTEGER NOT NULL, linked_at INTEGER)`);
  dbRun(`CREATE TABLE IF NOT EXISTS app_iap_intents (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, product TEXT NOT NULL, meta TEXT NOT NULL,
    created_at INTEGER NOT NULL, used_by TEXT)`);
  dbRun('CREATE INDEX IF NOT EXISTS app_iap_user ON app_iap_intents (user_id, product, created_at)');
}

const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
class AppError extends Error {}

// ── Comptes ───────────────────────────────────────────────────────────────────────────────────────────
function newUser(base) {
  for (let i = 0; i < 20; i++) {
    const name = `${base}${Math.floor(1000 + Math.random() * 9000)}`;
    if (!dbGet('SELECT 1 AS x FROM users WHERE username=?', [name])) {
      dbRun('INSERT INTO users (username) VALUES (?)', [name]);
      return dbGet('SELECT id FROM users WHERE username=?', [name]).id;
    }
  }
  throw new AppError('Création du compte impossible, réessaie.');
}
// Invité : le secret (32 octets aléatoires) ne quitte jamais le téléphone en clair côté base, on n'en garde que l'empreinte
function guest(secret, platform, name = 'Joueur') {
  init();
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(String(secret || ''))) throw new AppError('Identifiant d\'appareil invalide.');
  const h = sha(secret), row = dbGet('SELECT user_id FROM app_accounts WHERE guest_hash=?', [h]);
  if (row) return { userId: row.user_id, created: false };
  const userId = newUser(name);
  dbRun('INSERT INTO app_accounts (user_id, guest_hash, platform, created_at) VALUES (?,?,?,?)', [userId, h, String(platform || '').slice(0, 10), Date.now()]);
  return { userId, created: true };
}

// Jetons JWT RS256 d'Apple / Google : clés publiques mises en cache 6 h
const jwks = {};
async function keysOf(url, fetchFn) {
  const c = jwks[url];
  if (c && Date.now() - c.at < 6 * 3600e3) return c.keys;
  const r = await (fetchFn || fetch)(url);
  if (!r.ok) throw new AppError('Vérification de connexion indisponible, réessaie.');
  const { keys } = await r.json();
  jwks[url] = { at: Date.now(), keys };
  return keys;
}
const b64 = s => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
async function verifyJwt(token, { jwksUrl, issuers, audiences, fetchFn, now = Date.now() }) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new AppError('Jeton de connexion invalide.');
  const head = JSON.parse(b64(parts[0]).toString()), body = JSON.parse(b64(parts[1]).toString());
  if (head.alg !== 'RS256') throw new AppError('Jeton de connexion invalide.');
  const jwk = (await keysOf(jwksUrl, fetchFn)).find(k => k.kid === head.kid);
  if (!jwk) throw new AppError('Jeton de connexion invalide.');
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), b64(parts[2]));
  if (!ok) throw new AppError('Jeton de connexion invalide.');
  if (!issuers.includes(body.iss)) throw new AppError('Jeton de connexion invalide (émetteur).');
  const aud = Array.isArray(body.aud) ? body.aud : [body.aud];
  if (!aud.some(a => audiences.includes(a))) throw new AppError('Jeton de connexion invalide (application).');
  if (!body.exp || body.exp * 1000 < now - 60e3) throw new AppError('Connexion expirée, réessaie.');
  if (!body.sub) throw new AppError('Jeton de connexion invalide.');
  return body;
}
const list = v => String(v || '').split(',').map(x => x.trim()).filter(Boolean);
async function verify(provider, idToken, opts = {}) {
  if (provider === 'apple') {
    const auds = list(process.env.APPLE_AUDIENCES || process.env.APP_BUNDLE_ID || 'com.esporttycoon.game');
    if (!auds.length) throw new AppError('Connexion Apple pas encore configurée.');
    return verifyJwt(idToken, { jwksUrl: 'https://appleid.apple.com/auth/keys', issuers: ['https://appleid.apple.com'], audiences: auds, ...opts });
  }
  if (provider === 'google') {
    const auds = list(process.env.GOOGLE_CLIENT_IDS);
    if (!auds.length) throw new AppError('Connexion Google pas encore configurée.');
    return verifyJwt(idToken, { jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs', issuers: ['https://accounts.google.com', 'accounts.google.com'], audiences: auds, ...opts });
  }
  throw new AppError('Connexion inconnue.');
}
// Connexion Apple / Google : compte déjà connu → on s'y connecte ; sinon l'invité en cours est sauvegardé
// avec ce compte (sa partie est gardée) ; sinon nouveau compte.
async function login(provider, idToken, currentUserId, opts = {}) {
  init();
  const claims = await verify(provider, idToken, opts);
  const col = provider === 'apple' ? 'apple_sub' : 'google_sub';
  const known = dbGet(`SELECT user_id FROM app_accounts WHERE ${col}=?`, [claims.sub]);
  const email = claims.email && claims.email_verified !== false && claims.email_verified !== 'false' ? String(claims.email).toLowerCase() : null;
  if (known) return { userId: known.user_id, linked: false, switched: known.user_id !== currentUserId };
  const cur = currentUserId && dbGet('SELECT * FROM app_accounts WHERE user_id=?', [currentUserId]);
  if (cur) {
    dbRun(`UPDATE app_accounts SET ${col}=?, email=COALESCE(email, ?), linked_at=? WHERE user_id=?`, [claims.sub, email, Date.now(), currentUserId]);
    return { userId: currentUserId, linked: true };
  }
  if (currentUserId) { // compte du site (Discord) connecté dans l'app : on lui ajoute Apple / Google
    dbRun(`INSERT INTO app_accounts (user_id, ${col}, email, created_at, linked_at) VALUES (?,?,?,?,?)`, [currentUserId, claims.sub, email, Date.now(), Date.now()]);
    return { userId: currentUserId, linked: true };
  }
  const userId = newUser('Joueur');
  dbRun(`INSERT INTO app_accounts (user_id, ${col}, email, created_at, linked_at) VALUES (?,?,?,?,?)`, [userId, claims.sub, email, Date.now(), Date.now()]);
  return { userId, linked: true, created: true };
}
// Invité = compte de l'app sans Apple, sans Google et sans Discord / Twitch : pas de mercato entre joueurs
function isGuest(userId) {
  init();
  const a = dbGet('SELECT * FROM app_accounts WHERE user_id=?', [userId]);
  if (!a || a.apple_sub || a.google_sub) return false;
  const u = dbGet('SELECT discord_id, twitch_id, google_id FROM users WHERE id=?', [userId]);
  return !(u && (u.discord_id || u.twitch_id || u.google_id));
}
function profile(userId) {
  init();
  const a = dbGet('SELECT * FROM app_accounts WHERE user_id=?', [userId]) || {};
  const u = dbGet('SELECT id, username, discord_id, google_id FROM users WHERE id=?', [userId]);
  return { id: userId, name: u?.username, guest: isGuest(userId), apple: !!a.apple_sub, google: !!(a.google_sub || u?.google_id), discord: !!u?.discord_id };
}
// Suppression du compte (obligatoire sur l'App Store) : partie effacée, cartes rendues au jeu, compte anonymisé
function deleteAccount(userId) {
  init();
  dbRun('UPDATE tycoon_cards SET owner_id=NULL, list_price=NULL, active=0 WHERE owner_id=?', [userId]);
  for (const t of ['tycoon', 'tycoon_fans', 'tycoon_events', 'tycoon_event_scores', 'app_iap_intents']) { try { dbRun(`DELETE FROM ${t} WHERE user_id=?`, [userId]); } catch { /* table absente */ } }
  dbRun('DELETE FROM app_accounts WHERE user_id=?', [userId]);
  dbRun(`UPDATE users SET username=?, discord_id=NULL, discord_username=NULL, discord_avatar=NULL, discord_token=NULL, discord_refresh=NULL,
    twitch_id=NULL, twitch_login=NULL, twitch_token=NULL, twitch_refresh=NULL, epic_username=NULL WHERE id=?`, [`supprime-${userId}-${Date.now().toString(36)}`, userId]);
  // Colonnes ajoutées au fil du temps : effacées une par une (absentes sur une vieille base)
  for (const c of ['email', 'google_id', 'google_name', 'google_avatar', 'instagram_username', 'twitter_id', 'twitter_username', 'twitter_token', 'twitter_refresh', 'twitter_token_exp']) {
    try { dbRun(`UPDATE users SET ${c}=NULL WHERE id=?`, [userId]); } catch { /* colonne absente */ }
  }
  try { require('./tycoon')._clearCache(); } catch { /* */ }
}

// ── Achats intégrés (RevenueCat) ────────────────────────────────────────────────────────────────────────
function intent(userId, packId) {
  init();
  const T = require('./tycoon');
  if (!T.settings().gemsForSale) throw new AppError('La boutique est fermée pour le moment.');
  const { pack, meta } = T.purchaseMeta(userId, packId);
  const product = T.storeProduct(pack);
  dbRun('INSERT INTO app_iap_intents (user_id, product, meta, created_at) VALUES (?,?,?,?)', [userId, product, JSON.stringify(meta), Date.now()]);
  return { product };
}
// Webhook RevenueCat : achat confirmé par Apple / Google → livraison (une seule fois par transaction)
const PAID = new Set(['INITIAL_PURCHASE', 'NON_RENEWING_PURCHASE']);
function webhook(body) {
  init();
  const ev = body && body.event;
  if (!ev || !PAID.has(ev.type)) return { status: 'ignored' };
  if (ev.environment === 'SANDBOX' && process.env.IAP_ALLOW_SANDBOX === '0' && process.env.NODE_ENV === 'production') return { status: 'sandbox_ignored' };
  const userId = Number(ev.app_user_id), product = String(ev.product_id || ''), tx = String(ev.transaction_id || ev.id || '');
  if (!userId || !product || !tx) return { status: 'invalid' };
  const T = require('./tycoon');
  // Renvoi d'un achat dont la livraison avait échoué : on reprend la même intention. Sinon la plus récente pour ce
  // produit (2 h max) ; sinon pack de gemmes simple d'après le produit
  const it = dbGet('SELECT * FROM app_iap_intents WHERE used_by=? AND user_id=? AND product=?', [tx, userId, product]) || dbGet('SELECT * FROM app_iap_intents WHERE user_id=? AND product=? AND used_by IS NULL AND created_at>? ORDER BY id DESC', [userId, product, Date.now() - 2 * 3600e3]);
  let meta;
  if (it) { meta = JSON.parse(it.meta); dbRun('UPDATE app_iap_intents SET used_by=? WHERE id=?', [tx, it.id]); }
  else {
    const m = /^gg_gems_(\w+)$/.exec(product), pack = m && T.settings().packs.find(p => p.id === m[1]);
    if (!pack) return { status: 'unknown_product' };
    meta = { k13_kind: 'gems', user_id: String(userId), gems: String(pack.gems), pack: pack.id };
  }
  // Achats de test (TestFlight, équipe de validation d'Apple) : livrés, mais comptés 0 € dans les ventes
  const cents = ev.environment === 'SANDBOX' ? 0 : Math.round(Number(ev.price_in_purchased_currency ?? ev.price ?? 0) * 100);
  return T.creditPurchase({ id: `iap-${ev.store || 'store'}-${tx}`, payment_intent: null, payment_status: 'paid', amount_total: cents, metadata: meta });
}

// Connexion Discord / Google depuis l'app : elle passe par le navigateur sécurisé du téléphone (Safari intégré),
// puis revient dans l'app avec un code à usage unique (2 min) que l'app échange contre sa session
const CODES = new Map();
function handoffCode(userId) {
  const t = Date.now();
  for (const [k, v] of CODES) if (v.exp < t) CODES.delete(k);
  const code = crypto.randomBytes(24).toString('base64url');
  CODES.set(code, { userId, exp: t + 2 * 60e3 });
  return code;
}
function takeCode(code) {
  const v = CODES.get(String(code || '')); CODES.delete(String(code || ''));
  return v && v.exp > Date.now() ? v.userId : null;
}
module.exports = { handoffCode, takeCode, init, guest, login, verify, verifyJwt, isGuest, profile, deleteAccount, intent, webhook, AppError, _jwks: jwks };
