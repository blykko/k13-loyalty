'use strict';
const express  = require('express');
const multer   = require('multer');
const path     = require('path');
const fs       = require('fs');
const crypto   = require('crypto');
const { dbGet, dbAll, dbRun } = require('../models/db');
const twitch   = require('../services/twitch');
const se       = require('../services/streamelements');
const ch       = require('../services/challenges');
const shop     = require('../services/shop');
const { requireUser } = require('../middleware/auth');

const router = express.Router();

const loyalty = require('../services/loyalty');

// ── Classement public (page /leaderboard) : ?period=points|month|all ──────────
const lbCache = {};
router.get('/leaderboard', (req, res) => {
  const period = loyalty.PERIODS.includes(req.query.period) ? req.query.period : 'points';
  // Le solde bouge à chaque partie : cache plus court
  if (!lbCache[period] || Date.now() - lbCache[period].at > (period === 'points' ? 10_000 : 60_000)) lbCache[period] = { at: Date.now(), data: loyalty.leaderboard(period, 50) };
  res.json({ ok: true, period, leaderboard: lbCache[period].data, me: req.session?.userId || null });
});

router.use(requireUser);

// ── Maillot : carte du tableau de bord (rien tant que les commandes ne sont pas ouvertes) ──
router.get('/jersey', async (req, res) => {
  try {
    const m = require('../services/community').get?.();
    if (!m?.jersey) return res.json({ ok: true, live: false });
    const u = dbGet('SELECT discord_id FROM users WHERE id=?', [req.session.userId]);
    const info = await m.jersey.publicInfo(u?.discord_id || null);
    if (info.live && u?.discord_id) {
      const s = m.config.settings(), mem = await m.guild.member(u.discord_id).catch(() => null);
      info.grinder = !!mem && [s.roles.grinderFortnite, s.roles.grinderBrawl].some(r => r && mem.roles?.has?.(r));
    }
    res.json({ ok: true, ...info });
  } catch (e) { res.json({ ok: true, live: false }); }
});

// ── Upload screenshots ─────────────────────────────────────────────────────────
const uploadsDir = path.join(__dirname, '../../frontend/public/uploads');
fs.mkdirSync(uploadsDir, { recursive: true });
const ALLOWED_EXT = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    // Nom aléatoire (non devinable), sans rien reprendre de l'URL
    filename: (req, file, cb) => cb(null,
      `${req.session.userId}_${crypto.randomBytes(12).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null,
    ALLOWED_EXT.includes(path.extname(file.originalname).toLowerCase()) && /^image\//.test(file.mimetype)),
});

const removeUpload = p => { if (p) fs.unlink(path.join(uploadsDir, path.basename(p)), () => {}); };

// ── Stats ──────────────────────────────────────────────────────────────────────
router.get('/stats', async (req, res) => {
  try {
    const userId = req.session.userId;
    // Sync StreamElements (limité à 1 appel / 2 min / user) puis validation auto des défis atteints
    if (se.isConfigured()) await se.syncWatchtimeForUser(userId).catch(() => {});
    ch.autoCheck(userId);
    const stats = ch.getUserStats(userId);
    if (!stats) return res.status(401).json({ ok: false, message: 'Compte introuvable.' });
    const user = dbGet('SELECT * FROM users WHERE id=?', [userId]);
    res.json({ ok: true, ...stats, daily: loyalty.dailyStatus(user), gift: loyalty.giftStatus(user), onboarding: loyalty.onboarding(userId),
      month: loyalty.positionOf(userId, 'month'), gamesDisabled: !!user.games_disabled });
  } catch (e) {
    console.error('[stats]', e);
    res.status(500).json({ ok: false, message: 'Erreur serveur.' });
  }
});

// ── Statut du live Twitch ──────────────────────────────────────────────────────
router.get('/live', async (req, res) => {
  const live = await twitch.isChannelLive().catch(() => false);
  res.json({ ok: true, live, channel: process.env.TWITCH_CHANNEL_LOGIN || 'k13esport', seConfigured: se.isConfigured() });
});

// ── Valider un challenge ───────────────────────────────────────────────────────
router.post('/challenge/:slug/verify', async (req, res) => {
  try { res.json(await ch.verifyChallenge(req.session.userId, req.params.slug)); }
  catch (e) {
    console.error('[verify]', e);
    res.status(500).json({ ok: false, message: 'Erreur serveur, réessaie.' });
  }
});

// ── Valider après timer redirect ───────────────────────────────────────────────
router.post('/challenge/redirect/validate', (req, res) => {
  const { token } = req.body || {};
  if (!token) return res.status(400).json({ ok: false, message: 'Token manquant.' });
  res.json(ch.validateRedirectTimer(req.session.userId, String(token)));
});

// ── Upload screenshot ──────────────────────────────────────────────────────────
router.post('/challenge/:challengeId/screenshot', upload.single('screenshot'), (req, res) => {
  if (!req.file) return res.status(400).json({ ok: false, message: 'Aucune image valide reçue (jpg/png/gif/webp, 8 Mo max).' });
  const challengeId = parseInt(req.params.challengeId, 10);
  const filePath = '/uploads/' + req.file.filename;
  const result = Number.isInteger(challengeId)
    ? ch.submitScreenshot(req.session.userId, challengeId, filePath)
    : { ok: false, keepFile: false, message: 'Challenge invalide.' };
  if (!result.keepFile) removeUpload(filePath);
  if (result.replaced) removeUpload(result.replaced);
  const { keepFile, replaced, ...body } = result;
  res.status(result.ok ? 200 : 400).json(body);
});

// ── @ X et @ Instagram (saisis par le membre, sans vérification) ───────────────
// Accepte "pseudo", "@pseudo" ou un lien de profil ; vide = supprimé
function parseHandle(v, re) {
  let s = String(v || '').trim();
  const m = s.match(/(?:x|twitter|instagram)\.com\/([^/?#\s]+)/i);
  if (m) s = m[1];
  s = s.replace(/^@+/, '');
  if (!s) return { value: null };
  return re.test(s) ? { value: s } : { error: true };
}
router.post('/socials', (req, res) => {
  const tw = parseHandle(req.body?.twitter, /^[A-Za-z0-9_]{1,15}$/);
  const ig = parseHandle(req.body?.instagram, /^[A-Za-z0-9._]{1,30}$/);
  if (tw.error) return res.status(400).json({ ok: false, message: '@ X invalide (lettres, chiffres et _ , 15 caractères max).' });
  if (ig.error) return res.status(400).json({ ok: false, message: '@ Instagram invalide (lettres, chiffres, . et _ , 30 caractères max).' });
  dbRun('UPDATE users SET twitter_username=?, instagram_username=? WHERE id=?', [tw.value, ig.value, req.session.userId]);
  res.json({ ok: true, message: 'Réseaux enregistrés ✓', twitter: tw.value, instagram: ig.value });
});

// ── Epic Games ─────────────────────────────────────────────────────────────────
router.post('/epic', (req, res) => {
  const epic_username = String(req.body?.epic_username || '').trim().slice(0, 64);
  const epic_creator_code = String(req.body?.epic_creator_code || '').trim().slice(0, 64);
  if (!epic_username) return res.status(400).json({ ok: false, message: 'Pseudo Epic requis.' });
  dbRun('UPDATE users SET epic_username=?,epic_creator_code=? WHERE id=?', [epic_username, epic_creator_code || null, req.session.userId]);
  res.json({ ok: true, message: 'Infos Epic Games enregistrées.' });
});

// ── Fidélisation ───────────────────────────────────────────────────────────────
router.post('/daily', (req, res) => res.json(loyalty.claimDaily(req.session.userId)));
router.post('/gift', (req, res) => res.json(loyalty.openGift(req.session.userId, req.body?.choice)));
router.get('/profile', (req, res) => {
  const id = req.session.userId;
  res.json({ ok: true, badges: loyalty.badgesOf(id), history: loyalty.history(id, 40), referral: loyalty.referralInfo(id),
    points: loyalty.positionOf(id, 'points'), month: loyalty.positionOf(id, 'month'), all: loyalty.positionOf(id, 'all') });
});
router.get('/export', (req, res) => {
  res.setHeader('Content-Disposition', 'attachment; filename="k13-loyalty-mes-donnees.json"');
  res.json(loyalty.exportData(req.session.userId));
});
router.post('/delete', (req, res) => {
  if (req.body?.confirm !== 'SUPPRIMER') return res.status(400).json({ ok: false, message: 'Tape SUPPRIMER pour confirmer.' });
  loyalty.deleteAccount(req.session.userId);
  req.session.destroy(() => { res.clearCookie('connect.sid'); res.json({ ok: true, message: 'Compte supprimé.' }); });
});

// ── Jeux ───────────────────────────────────────────────────────────────────────
// ── K13 Tycoon ─────────────────────────────────────────────────────────────────
const tycoon = require('../services/tycoon');
// Tout le jeu sait s'il est ouvert dans l'app (achats Apple / Google, pubs AdMob), quel que soit le chemin appelé
router.use('/tycoon', (req, res, next) => tycoon.withApp(req.get('X-App'), next));
// Site fermé jusqu'à l'ouverture : un onglet resté ouvert ne peut plus jouer (l'app envoie X-App et n'est pas concernée)
router.all('/tycoon', (req, res, next) => {
  if (req.get('X-App') || !require('../services/ouverture').closed(req)) return next();
  res.json({ ok: false, message: 'Esport Tycoon ouvre le 16 janvier : recharge la page pour voir le compte à rebours.' });
});
const tycoonErr = (res, e) => (e instanceof require('../../frontend/public/js/tycoon-engine').GameError
  ? res.json({ ok: false, message: e.message }) : (console.warn('[Tycoon]', e.message), res.status(500).json({ ok: false, message: 'Erreur du jeu, réessaie.' })));
router.get('/tycoon', async (req, res) => { try { res.json(await tycoon.state(req.session.userId)); } catch (e) { tycoonErr(res, e); } });
router.post('/tycoon', async (req, res) => { try {
  // Admin sur le compte d'un membre : pas de paiement réel à sa place
  if (req.session.adminAs && req.body?.type === 'buygems') return res.json({ ok: false, message: 'Paiement désactivé : tu es sur le compte d\'un membre.' }); res.json(await tycoon.action(req.session.userId, req.body || {})); } catch (e) { tycoonErr(res, e); } });
router.get('/tycoon/assets', (req, res) => { const a = require('../services/tycoon').assets(); res.json({ ok: true, v: a.v, assets: a.map }); });
// Suivi d'usage du jeu (anonymisé côté stats : seulement l'id du membre, jamais de contenu)
const EVENT_NAMES = new Set(['session', 'beat', 'tuto', 'panel', 'offer_show', 'offer_click', 'buy_click', 'cup', 'play', 'match_skip', 'rival', 'notif', 'move', 'bonus', 'patch', 'error', 'tap', 'album', 'pack_open', 'pack_fail', 'pack_end', 'pack_again', 'audio', 'event_cup', 'event_claim', 'tier', 'match', 'teamgame', 'newteam', 'cup_session', 'fx', 'goal', 'startgame', 'social', 'match_all', 'ad_show', 'ad_done', 'ad_skip', 'ad_offer', 'deal_show', 'deal_buy', 'streak', 'gems_short', 'event_pack_end', 'welcome_pack']);
router.post('/tycoon/events', (req, res) => {
  const list = Array.isArray(req.body?.events) ? req.body.events.slice(0, 40) : [];
  const now = Date.now(), uid = req.session.userId;
  for (const e of list) {
    if (!e || !EVENT_NAMES.has(e.name)) continue;
    const at = Math.min(now, Math.max(now - 3600e3, Number(e.at) || now));
    const data = e.data && typeof e.data === 'object' ? JSON.stringify(e.data).slice(0, 300) : null;
    try { dbRun('INSERT INTO tycoon_events (user_id, name, data, session, at) VALUES (?,?,?,?,?)', [uid, e.name, data, String(e.session || '').slice(0, 20), at]); } catch {}
  }
  res.json({ ok: true });
});
// Mercato : cartes de joueurs, achat / vente entre membres en earnings
router.get('/tycoon/market', (req, res) => res.json({ ok: true, cards: require('../services/tycoon-market').list(req.session.userId) }));
router.get('/tycoon/pros', (req, res) => res.json({ ok: true, ...require('../services/tycoon-market').pros(req.session.userId, String(req.query.game || '').slice(0, 20)) }));
router.post('/tycoon/market', async (req, res) => {
  try {
    const r = await require('../services/tycoon-market').act(req.session.userId, req.body || {});
    res.json({ ...(await tycoon.state(req.session.userId)), market: { ...r, cards: require('../services/tycoon-market').list(req.session.userId) } });
  } catch (e) { tycoonErr(res, e); }
});
router.get('/tycoon/fans', (req, res) => res.json(tycoon.fansBoard(req.session.userId, String(req.query.country || 'fr'))));
router.get('/tycoon/players-board', (req, res) => res.json(tycoon.playerBoard(req.session.userId, String(req.query.game || 'dropzone').slice(0, 20))));
router.get('/tycoon/leaderboard', (req, res) => res.json(tycoon.leaderboard(req.session.userId, 25, String(req.query.game || '').slice(0, 20) || undefined)));

// Le casino (pile ou face, roulette, blackjack) est retiré : remplacé par le K13 Tycoon
router.all(/^\/games(\/.*)?$/, (req, res) => res.status(410).json({ ok: false, message: 'Les jeux de casino ont été retirés : découvre le K13 Tycoon !' }));

// ── Préférences ────────────────────────────────────────────────────────────────
router.post('/settings', (req, res) => {
  if (req.body?.notify_dm !== undefined) dbRun('UPDATE users SET notify_dm=? WHERE id=?', [req.body.notify_dm ? 1 : 0, req.session.userId]);
  if (req.body?.games_disabled !== undefined) dbRun('UPDATE users SET games_disabled=? WHERE id=?', [req.body.games_disabled ? 1 : 0, req.session.userId]);
  res.json({ ok: true, message: 'Préférences enregistrées.' });
});

// ── Watch time Twitch (tracker manuel, seulement sans StreamElements) ──────────
router.post('/watchtime/start', async (req, res) => {
  if (se.isConfigured()) return res.status(400).json({ ok: false, message: 'Le visionnage est suivi automatiquement.' });
  const user = dbGet('SELECT twitch_id FROM users WHERE id=?', [req.session.userId]);
  if (!user?.twitch_id) return res.status(400).json({ ok: false, message: 'Lie ton compte Twitch d\'abord.' });
  const live = await twitch.isChannelLive().catch(() => false);
  if (!live) return res.status(400).json({ ok: false, live: false, message: 'K13 n\'est pas en live en ce moment.' });
  res.json({ ok: true, sessionId: twitch.startWatchSession(req.session.userId) });
});
router.post('/watchtime/ping', async (req, res) => {
  const sessionId = parseInt(req.body?.sessionId, 10);
  const live = await twitch.isChannelLive().catch(() => false);
  if (sessionId) twitch.updateWatchSession(sessionId, req.session.userId, live);
  if (live) ch.autoCheck(req.session.userId, { types: ['watchtime'] });
  res.json({ ok: true, live, totalSeconds: twitch.getTotalWatchSeconds(req.session.userId) });
});
router.post('/watchtime/end', async (req, res) => {
  const sessionId = parseInt(req.body?.sessionId, 10);
  const live = await twitch.isChannelLive().catch(() => false);
  if (sessionId) twitch.endWatchSession(sessionId, req.session.userId, live);
  ch.autoCheck(req.session.userId, { types: ['watchtime'] });
  res.json({ ok: true, totalSeconds: twitch.getTotalWatchSeconds(req.session.userId) });
});

// ── Boutique ───────────────────────────────────────────────────────────────────
router.get('/shop', (req, res) => res.json({ ok: true, items: shop.getItems() }));
router.post('/shop/buy/:itemId', async (req, res) => {
  try { res.json(await shop.purchase(req.session.userId, parseInt(req.params.itemId, 10))); }
  catch (e) {
    console.error('[shop]', e);
    res.status(500).json({ ok: false, message: 'Erreur serveur.' });
  }
});

module.exports = router;
