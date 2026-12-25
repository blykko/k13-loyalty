'use strict';
const express = require('express');
const bcrypt  = require('bcryptjs');
const path    = require('path');
const fs      = require('fs');
const crypto  = require('crypto');
const fetch   = require('node-fetch');
const { dbGet, dbAll, dbRun, dbBackup } = require('../models/db');
const discord = require('../services/discord');
const twitch  = require('../services/twitch');
const se      = require('../services/streamelements');
const stripe  = require('../services/stripe');
const T       = require('../services/time');
const { requireAdmin } = require('../middleware/auth');
const { removePoints, updateRank, completeChallenge, getPeriodKey, getEntry, approvePending, rejectPending } = require('../services/challenges');
const notify  = require('../services/notify');
const router = express.Router();
router.use(requireAdmin);

const PUBLIC = path.join(__dirname, '../../frontend/public');
const removeFile = p => { if (p) fs.unlink(path.join(PUBLIC, 'uploads', path.basename(p)), () => {}); };
const int = v => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };

// Colonnes utilisateur exposées à l'admin (jamais les tokens OAuth)
const USER_COLS = 'u.id,u.username,u.points,u.lifetime_points,u.rank,u.discord_id,u.discord_username,u.discord_avatar,u.twitch_id,u.twitch_login,u.twitter_username,u.instagram_username,u.epic_username,u.epic_creator_code,u.notify_dm,u.created_at,u.last_seen';

// ── Stats ──────────────────────────────────────────────────────────────────────
router.get('/stats', (req, res) => res.json({ ok: true,
  totalUsers:    dbGet('SELECT COUNT(*) AS c FROM users').c,
  totalCodes:    dbGet('SELECT COUNT(*) AS c FROM promo_codes').c,
  usedCodes:     dbGet('SELECT COUNT(*) AS c FROM promo_codes WHERE used=1').c,
  pendingVerifs: dbGet('SELECT COUNT(*) AS c FROM user_challenges WHERE verified=0').c,
  pendingOrders: dbGet("SELECT COUNT(*) AS c FROM shop_orders WHERE status='pending'").c,
  unlinkedJerseys: require('../services/jerseys').get()?.countUnlinked() || 0,
}));

router.get('/stats/detailed', (req, res) => {
  const totalUsers = dbGet('SELECT COUNT(*) AS c FROM users').c;
  const buyers     = dbGet('SELECT COUNT(DISTINCT user_id) AS c FROM shop_orders').c;
  res.json({ ok: true,
    totalPoints:    dbGet('SELECT COALESCE(SUM(lifetime_points),0) AS s FROM users').s,
    activeUsers7d:  dbGet("SELECT COUNT(*) AS c FROM users WHERE last_seen>datetime('now','-7 days')").c,
    totalCompleted: dbGet('SELECT COUNT(*) AS c FROM user_challenges WHERE verified=1').c,
    convRate:       totalUsers ? Math.round(buyers / totalUsers * 100) : 0,
    rankDist: dbAll("SELECT rank, COUNT(*) AS c FROM users GROUP BY rank ORDER BY CASE rank WHEN 'gold' THEN 1 WHEN 'silver' THEN 2 ELSE 3 END"),
    topChallenges: dbAll(`
      SELECT c.name, c.platform, COUNT(uc.id) AS completions
      FROM user_challenges uc JOIN challenges c ON uc.challenge_id=c.id
      WHERE uc.verified=1 GROUP BY c.id ORDER BY completions DESC LIMIT 10`),
    discordActivity: dbAll(`
      SELECT u.discord_username, u.username,
        SUM(CASE WHEN da.date>=? THEN da.messages ELSE 0 END) AS msgs7d,
        SUM(CASE WHEN da.date>=? THEN da.vocal_seconds ELSE 0 END) AS vocal7d,
        MAX(da.date) AS last_activity
      FROM discord_activity da JOIN users u ON da.user_id=u.id
      GROUP BY u.id HAVING msgs7d>0 OR vocal7d>0
      ORDER BY msgs7d DESC LIMIT 20`, Array(2).fill(T.parisDate(new Date(Date.now() - 6 * 86400000)))),
    newUsers: dbAll("SELECT username,discord_username,twitch_login,lifetime_points AS points,created_at FROM users WHERE created_at>datetime('now','-30 days') ORDER BY created_at DESC LIMIT 30"),
    seConfigured: se.isConfigured(),
    stripeConfigured: stripe.isStripeConfigured(),
    botConfigured: notify.ready(),
    adminChannelConfigured: !!process.env.DISCORD_ADMIN_CHANNEL_ID,
    games: require('../services/games').houseStats(),
    dailyToday: dbGet("SELECT COUNT(*) AS c FROM points_log WHERE reason='daily' AND label LIKE 'Bonus quotidien%' AND created_at>=?", [T.toSql(T.periodStart(T.DAY))]).c,
  });
});

// ── Membres ────────────────────────────────────────────────────────────────────
router.get('/users', (req, res) => res.json({ ok: true, users: dbAll(`
  SELECT ${USER_COLS},
    (SELECT COUNT(*) FROM user_challenges uc WHERE uc.user_id=u.id AND uc.verified=1) AS challenges_done,
    (SELECT COALESCE(SUM(messages),0) FROM discord_activity da WHERE da.user_id=u.id) AS discord_messages,
    (SELECT COALESCE(SUM(vocal_seconds),0) FROM discord_activity da WHERE da.user_id=u.id) AS discord_vocal,
    (SELECT COALESCE(SUM(seconds),0) FROM twitch_watch_sessions tw WHERE tw.user_id=u.id) AS twitch_watch_seconds,
    (SELECT COUNT(*) FROM discord_invites di WHERE di.inviter_id=u.id) AS invites
  FROM users u ORDER BY u.lifetime_points DESC, u.points DESC`) }));

router.get('/live-ranking', (req, res) => res.json({ ok: true, ranking: dbAll(`
  SELECT u.id, u.discord_username, u.username, u.twitch_login,
         SUM(tw.seconds) AS total_seconds,
         SUM(CASE WHEN tw.started_at>=datetime('now','-7 days') THEN tw.seconds ELSE 0 END) AS week_seconds,
         MAX(CASE WHEN tw.started_at>'2000-01-02' THEN tw.started_at END) AS last_session
  FROM users u JOIN twitch_watch_sessions tw ON tw.user_id=u.id
  GROUP BY u.id HAVING total_seconds > 0
  ORDER BY total_seconds DESC LIMIT 50`) }));

router.get('/users/:id', (req, res) => {
  const user = dbGet(`SELECT ${USER_COLS} FROM users u WHERE u.id=?`, [int(req.params.id)]);
  if (!user) return res.status(404).json({ ok: false, message: 'Membre introuvable.' });
  const challenges = dbAll('SELECT * FROM challenges WHERE active=1 ORDER BY category,platform,points').map(c => {
    const pk = getPeriodKey(c);
    const status = getEntry(user.id, c.id, pk) || null;
    const times = dbGet('SELECT COUNT(*) AS n FROM user_challenges WHERE user_id=? AND challenge_id=? AND verified=1', [user.id, c.id]).n;
    return { id: c.id, name: c.name, platform: c.platform, points: c.points, category: c.category, repeat_seconds: c.repeat_seconds, status, times };
  });
  res.json({ ok: true, user, challenges,
    codes:    dbAll('SELECT * FROM promo_codes WHERE user_id=? ORDER BY created_at DESC', [user.id]),
    orders:   dbAll('SELECT o.*,i.name AS item_name FROM shop_orders o JOIN shop_items i ON o.item_id=i.id WHERE o.user_id=? ORDER BY o.created_at DESC', [user.id]),
    activity: dbAll('SELECT date,messages,vocal_seconds FROM discord_activity WHERE user_id=? ORDER BY date DESC LIMIT 30', [user.id]),
  });
});

// Ajuster les points (le delta s'applique aussi aux points cumulés → rang)
router.post('/users/:id/points', (req, res) => {
  const delta = int(req.body?.delta);
  if (!delta) return res.status(400).json({ ok: false, message: 'Delta requis (nombre non nul).' });
  const id = int(req.params.id);
  const user = dbGet('SELECT points FROM users WHERE id=?', [id]);
  if (!user) return res.status(404).json({ ok: false, message: 'Membre introuvable.' });
  dbRun('UPDATE users SET points=MAX(0,points+?), lifetime_points=MAX(0,lifetime_points+?) WHERE id=?', [delta, delta, id]);
  require('../services/challenges').logPoints(id, delta, 'admin', req.body?.reason || 'Ajustement admin');
  updateRank(id);
  const newPts = dbGet('SELECT points FROM users WHERE id=?', [id]).points;
  res.json({ ok: true, message: `${delta > 0 ? '+' + delta : delta} pts. Nouveau total : ${newPts}`, newPoints: newPts });
});

// ── Challenge d'un membre (période courante) ───────────────────────────────────
router.post('/users/:userId/challenge/:challengeId/validate', (req, res) => {
  const userId = int(req.params.userId);
  const ch = dbGet('SELECT * FROM challenges WHERE id=?', [int(req.params.challengeId)]);
  if (!ch || !dbGet('SELECT id FROM users WHERE id=?', [userId])) return res.status(404).json({ ok: false, message: 'Introuvable.' });
  const entry = getEntry(userId, ch.id, getPeriodKey(ch));
  if (!completeChallenge(userId, ch, getPeriodKey(ch), req.body?.note || null))
    return res.json({ ok: false, message: 'Déjà validé pour cette période.' });
  removeFile(entry?.screenshot_path);
  dbRun('UPDATE user_challenges SET screenshot_path=NULL WHERE user_id=? AND challenge_id=? AND screenshot_path IS NOT NULL', [userId, ch.id]);
  if (entry?.discord_msg_id) notify.resolvePendingMessage(entry.discord_msg_id, true, 'admin (site)').catch(() => {});
  notify.notifyResult(userId, ch, true, req.body?.note || null);
  res.json({ ok: true, message: `"${ch.name}" validé (+${ch.points} pts).` });
});

// Retire la validation de la période courante (et les points associés)
router.delete('/users/:userId/challenge/:challengeId', (req, res) => {
  const userId = int(req.params.userId);
  const ch = dbGet('SELECT * FROM challenges WHERE id=?', [int(req.params.challengeId)]);
  if (!ch) return res.status(404).json({ ok: false, message: 'Challenge introuvable.' });
  const entry = getEntry(userId, ch.id, getPeriodKey(ch));
  if (!entry) return res.json({ ok: false, message: 'Rien à retirer pour cette période.' });
  if (entry.verified === 1) removePoints(userId, ch.points);
  removeFile(entry.screenshot_path);
  dbRun('DELETE FROM user_challenges WHERE id=?', [entry.id]);
  res.json({ ok: true, message: `Validation retirée${entry.verified === 1 ? ` (-${ch.points} pts)` : ''}.` });
});

// ── Validations en attente ─────────────────────────────────────────────────────
router.get('/pending', (req, res) => res.json({ ok: true, pending: dbAll(`
  SELECT uc.id, uc.screenshot_path, uc.completed_at, uc.admin_note, uc.period_key,
         u.id AS user_id, u.username, u.discord_username,
         c.name AS challenge_name, c.platform, c.points, c.slug, c.id AS challenge_id
  FROM user_challenges uc
  JOIN users u ON uc.user_id=u.id
  JOIN challenges c ON uc.challenge_id=c.id
  WHERE uc.verified=0
  ORDER BY (uc.screenshot_path IS NULL), uc.completed_at ASC`) }));

router.post('/pending/:id/approve', (req, res) => {
  const r = approvePending(int(req.params.id), { note: req.body?.note || null, by: 'admin (site)' });
  res.status(r.ok ? 200 : 400).json({ ok: r.ok, message: r.message });
});

router.post('/pending/:id/reject', (req, res) => {
  const r = rejectPending(int(req.params.id), { note: req.body?.note || null, by: 'admin (site)' });
  res.status(r.ok ? 200 : 404).json(r);
});

// ── Codes promo ────────────────────────────────────────────────────────────────
const CODE_SELECT = "SELECT p.*, u.username, u.discord_username, (p.expires_at < datetime('now')) AS expired FROM promo_codes p JOIN users u ON p.user_id=u.id";
router.get('/codes', (req, res) => res.json({ ok: true, codes: dbAll(`${CODE_SELECT} ORDER BY p.created_at DESC`) }));
router.get('/codes/verify/:code', (req, res) => {
  const code = dbGet(`${CODE_SELECT} WHERE p.code=?`, [req.params.code.trim().toUpperCase()]);
  if (!code) return res.json({ ok: false, valid: false, message: 'Code introuvable.' });
  if (code.used) return res.json({ ok: false, valid: false, message: 'Déjà utilisé.', code });
  if (code.expired) return res.json({ ok: false, valid: false, message: 'Expiré.', code });
  res.json({ ok: true, valid: true, code });
});
router.post('/codes/:code/use', (req, res) => {
  const r = dbRun("UPDATE promo_codes SET used=1,used_at=datetime('now') WHERE code=? AND used=0 AND expires_at>=datetime('now')", [req.params.code.trim().toUpperCase()]);
  res.json(r.changes ? { ok: true, message: 'Code marqué utilisé.' } : { ok: false, message: 'Déjà utilisé, expiré ou introuvable.' });
});

// ── Challenges ─────────────────────────────────────────────────────────────────
const CH_TYPES = ['redirect', 'screen', 'watchtime', 'messages', 'vocal', 'join', 'invite', 'follow'];
const CATEGORY_REPEAT = { daily: T.DAY, weekly: T.WEEK, monthly: T.MONTH };

// Nettoie/valide les champs d'un challenge. La catégorie quotidien/hebdo/mensuel
// impose la répétition correspondante (sinon les deux pouvaient se contredire).
function challengeFields(f, base = {}) {
  const v = { ...base };
  for (const k of ['platform', 'name', 'description', 'type', 'category']) if (f[k] !== undefined) v[k] = String(f[k]).trim();
  for (const k of ['points', 'required_value', 'repeat_seconds', 'redirect_delay', 'active']) if (f[k] !== undefined) v[k] = Math.max(0, int(f[k]) || 0);
  if (f.redirect_url !== undefined) v.redirect_url = f.redirect_url ? String(f.redirect_url).trim() : null;
  if (CATEGORY_REPEAT[v.category]) v.repeat_seconds = CATEGORY_REPEAT[v.category];
  if (v.type && !CH_TYPES.includes(v.type)) return { error: 'Type inconnu.' };
  if (v.type === 'redirect' && !v.redirect_url) return { error: 'URL requise pour un challenge à timer.' };
  if (v.redirect_url && !/^https?:\/\//i.test(v.redirect_url)) return { error: 'URL invalide (http/https).' };
  return { v };
}

router.get('/challenges', (req, res) => res.json({ ok: true, challenges: dbAll(`
  SELECT c.*, (SELECT COUNT(*) FROM user_challenges uc WHERE uc.challenge_id=c.id AND uc.verified=1) AS completions
  FROM challenges c ORDER BY c.active DESC, c.category, c.platform, c.points`) }));

router.post('/challenges', (req, res) => {
  const f = req.body || {};
  const slug = String(f.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
  const { v, error } = challengeFields(f, { type: 'screen', category: 'permanent', description: '', required_value: 0, repeat_seconds: 0, redirect_delay: 20, redirect_url: null });
  if (error) return res.status(400).json({ ok: false, message: error });
  if (!v.platform || !slug || !v.name || !v.points) return res.status(400).json({ ok: false, message: 'Plateforme, slug, nom et points requis.' });
  if (dbGet('SELECT id FROM challenges WHERE slug=?', [slug])) return res.status(409).json({ ok: false, message: 'Slug déjà existant.' });
  dbRun('INSERT INTO challenges (platform,slug,name,description,points,type,required_value,repeat_seconds,redirect_url,redirect_delay,category,extra) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    [v.platform, slug, v.name, v.description, v.points, v.type, v.required_value, v.repeat_seconds, v.redirect_url, v.redirect_delay || 20, v.category, JSON.stringify(f.extra || {})]);
  let message = 'Challenge créé.';
  if (f.notify) {
    const n = notify.announceChallenge(v);
    message += notify.ready() ? ` MP envoyé à ${n} membre(s).` : ' (bot Discord hors ligne : aucun MP envoyé)';
  }
  res.json({ ok: true, message });
});

router.patch('/challenges/:id', (req, res) => {
  const c = dbGet('SELECT * FROM challenges WHERE id=?', [int(req.params.id)]);
  if (!c) return res.status(404).json({ ok: false, message: 'Challenge introuvable.' });
  const { v, error } = challengeFields(req.body || {}, c);
  if (error) return res.status(400).json({ ok: false, message: error });
  dbRun('UPDATE challenges SET active=?,points=?,name=?,description=?,type=?,required_value=?,repeat_seconds=?,redirect_url=?,redirect_delay=?,category=?,platform=? WHERE id=?',
    [v.active ? 1 : 0, v.points, v.name, v.description, v.type, v.required_value, v.repeat_seconds, v.redirect_url, v.redirect_delay, v.category, v.platform, c.id]);
  res.json({ ok: true, message: 'Challenge mis à jour.' });
});

router.delete('/challenges/:id', (req, res) => {
  const id = int(req.params.id);
  if (req.query.hard === '1') {
    dbAll('SELECT screenshot_path FROM user_challenges WHERE challenge_id=? AND screenshot_path IS NOT NULL', [id]).forEach(r => removeFile(r.screenshot_path));
    dbRun('DELETE FROM user_challenges WHERE challenge_id=?', [id]);
    dbRun('DELETE FROM pending_redirects WHERE challenge_id=?', [id]);
    dbRun('DELETE FROM challenges WHERE id=?', [id]);
  } else {
    dbRun('UPDATE challenges SET active=0 WHERE id=?', [id]);
  }
  res.json({ ok: true, message: 'Challenge supprimé.' });
});

// ── Boutique ───────────────────────────────────────────────────────────────────
const SHOP_TYPES = ['promo_code', 'discord_role', 'product', 'streak_shield'];
router.get('/shop', (req, res) => res.json({ ok: true, items: dbAll(`
  SELECT i.*, (SELECT COUNT(*) FROM shop_orders o WHERE o.item_id=i.id) AS sold
  FROM shop_items i ORDER BY i.active DESC, i.cost_points`) }));
router.post('/shop', (req, res) => {
  const { name, description, type, extra } = req.body || {};
  const cost = int(req.body?.cost_points), stock = int(req.body?.stock);
  if (!name || !SHOP_TYPES.includes(type) || !(cost > 0)) return res.status(400).json({ ok: false, message: 'Nom, type et coût (>0) requis.' });
  dbRun('INSERT INTO shop_items (name,description,type,cost_points,stock,extra) VALUES (?,?,?,?,?,?)',
    [String(name).trim(), String(description || '').trim(), type, cost, stock == null || stock < 0 ? -1 : stock, JSON.stringify(extra || {})]);
  res.json({ ok: true, message: 'Article ajouté.' });
});
router.patch('/shop/:id', (req, res) => {
  const i = dbGet('SELECT * FROM shop_items WHERE id=?', [int(req.params.id)]);
  if (!i) return res.status(404).json({ ok: false, message: 'Article introuvable.' });
  const f = req.body || {};
  const extra = f.extra !== undefined ? JSON.stringify(f.extra || {}) : i.extra;
  dbRun('UPDATE shop_items SET active=?,cost_points=?,stock=?,name=?,description=?,extra=? WHERE id=?', [
    f.active !== undefined ? (int(f.active) ? 1 : 0) : i.active,
    f.cost_points !== undefined ? Math.max(1, int(f.cost_points) || 1) : i.cost_points,
    f.stock !== undefined ? (int(f.stock) < 0 ? -1 : int(f.stock) || 0) : i.stock,
    f.name ?? i.name, f.description ?? i.description, extra, i.id]);
  res.json({ ok: true, message: 'Article mis à jour.' });
});
router.delete('/shop/:id', (req, res) => {
  const id = int(req.params.id);
  if (req.query.hard === '1') {
    if (dbGet('SELECT id FROM shop_orders WHERE item_id=?', [id]))
      return res.status(409).json({ ok: false, message: 'Des commandes existent pour cet article : désactive-le plutôt.' });
    dbRun('DELETE FROM shop_items WHERE id=?', [id]);
  } else {
    dbRun('UPDATE shop_items SET active=0 WHERE id=?', [id]);
  }
  res.json({ ok: true, message: 'Article supprimé.' });
});
router.get('/orders', (req, res) => res.json({ ok: true, orders: dbAll(`
  SELECT o.*, u.username, u.discord_username, i.name AS item_name, i.type AS item_type
  FROM shop_orders o JOIN users u ON o.user_id=u.id JOIN shop_items i ON o.item_id=i.id
  ORDER BY (o.status='pending') DESC, o.created_at DESC LIMIT 200`) }));
router.post('/orders/:id/complete', (req, res) => {
  const r = dbRun("UPDATE shop_orders SET status='completed' WHERE id=? AND status='pending'", [int(req.params.id)]);
  res.json(r.changes ? { ok: true, message: 'Commande marquée traitée.' } : { ok: false, message: 'Commande introuvable ou déjà traitée.' });
});

// ── Commandes de maillots (Stripe) ─────────────────────────────────────────────
// Aucune donnée de livraison ici : elles sont seulement dans le Google Sheet privé
const jerseys = require('../services/jerseys');
const jerseyService = res => jerseys.get() || (res.json({ ok: false, message: 'Module maillots désactivé (STRIPE_WEBHOOK_SECRET manquant).' }), null);

router.get('/jerseys', (req, res) => {
  const s = jerseys.get();
  res.json({ ok: true, enabled: !!s, points: jerseys.config().points, orders: s ? s.list() : [] });
});
// Rattache une commande à un membre : pseudo du site, pseudo Discord ou ID Discord
router.post('/jerseys/:id/link', async (req, res) => {
  const s = jerseyService(res); if (!s) return;
  const q = String(req.body.user || '').trim().replace(/^@/, '');
  const user = q && dbGet('SELECT id FROM users WHERE discord_id=? OR LOWER(username)=LOWER(?) OR LOWER(discord_username)=LOWER(?)', [q, q, q]);
  if (!user) return res.json({ ok: false, message: 'Membre introuvable (pseudo du site, pseudo Discord ou ID Discord).' });
  try {
    const o = await s.linkUser(int(req.params.id), user.id);
    res.json({ ok: true, message: `Commande rattachée${o.points_awarded ? ' : points crédités' : ''}${o.role_given ? ', rôle donné' : ''}.` });
  } catch (e) { res.json({ ok: false, message: e.message }); }
});
// Relance les étapes en échec (rôle, Google Sheet, message staff)
router.post('/jerseys/:id/retry', async (req, res) => {
  const s = jerseyService(res); if (!s) return;
  try {
    const { errors } = await s.retry(int(req.params.id));
    res.json(errors.length ? { ok: false, message: errors.join(' ; ') } : { ok: true, message: 'Commande à jour.' });
  } catch (e) { res.json({ ok: false, message: e.message }); }
});

// ── Studio de publication ─────────────────────────────────────────────────────
const studio = require('../services/studio');
const { CUPS, FORMATS, KINDS, HASHTAGS } = require('../services/studio/cups');
const { MODIFIERS } = require('../services/studio/caption-engine');
const { StudioError } = require('../services/studio/studio-service');
const multer = require('multer');
const studioUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } });
const studioService = res => studio.get()?.service || (res.json({ ok: false, message: 'Studio désactivé (STUDIO_CHANNEL_ID manquant dans le .env).' }), null);
// Erreurs prévues (saisie, statut) affichées telles quelles ; les autres sont journalisées
const studioError = (res, e) => {
  if (!(e instanceof StudioError) && !e.user) console.error('[Studio]', e.message);
  res.json({ ok: false, message: e instanceof StudioError || e.user ? e.message : `Erreur : ${e.message}` });
};
// Formulaire multipart : champ « data » en JSON + fichier « background » optionnel
const studioBody = req => ({ data: req.body.data ? JSON.parse(req.body.data) : undefined, caption: req.body.caption, background: req.file?.buffer });
const withLinks = p => ({ ...p, imageUrl: p.image ? `/uploads/${p.image}` : null, xUrl: p.status === 'refused' ? null : `/studio/x/${p.id}/${studio.sign(p.id)}` });

// ── Bibliothèque du Studio : affiches par cup, joueurs et casters ─────────────
const { LibraryError } = require('../services/studio/library');
const studioLibrary = res => studio.get()?.library || (res.json({ ok: false, message: 'Studio désactivé (STUDIO_CHANNEL_ID manquant dans le .env).' }), null);
const libraryRoute = fn => async (req, res) => {
  const l = studioLibrary(res); if (!l) return;
  try { res.json({ ok: true, ...(await fn(l, req)) }); }
  catch (e) { if (!(e instanceof LibraryError)) console.error('[Studio]', e.message); res.json({ ok: false, message: e instanceof LibraryError ? e.message : `Erreur : ${e.message}` }); }
};
const libraryState = l => ({
  templates: l.templates().map(t => ({ ...t, url: l.templateUrl(t) })), people: l.people(),
  kinds: l.TEMPLATE_KINDS, modes: l.MODES, roles: l.ROLES,
});
router.get('/studio/library', libraryRoute(l => libraryState(l)));
router.post('/studio/templates', studioUpload.single('image'), libraryRoute(async (l, req) => {
  await l.addTemplate({ kind: req.body.kind, label: req.body.label, mode: req.body.mode }, req.file?.buffer);
  return libraryState(l);
}));
router.delete('/studio/templates/:id', libraryRoute(async (l, req) => { await l.removeTemplate(int(req.params.id)); return libraryState(l); }));
router.post('/studio/people', libraryRoute((l, req) => { l.addPerson(req.body || {}); return libraryState(l); }));
router.post('/studio/people/:id', libraryRoute((l, req) => { l.updatePerson(int(req.params.id), req.body || {}); return libraryState(l); }));
router.delete('/studio/people/:id', libraryRoute((l, req) => { l.removePerson(int(req.params.id)); return libraryState(l); }));

router.get('/studio', (req, res) => {
  const s = studio.get()?.service;
  res.json({ ok: true, enabled: !!s, instagram: !!s?.instagramEnabled(), cups: CUPS, formats: FORMATS, kinds: KINDS, hashtags: HASHTAGS, modifiers: MODIFIERS,
    posts: s ? s.list(req.query.status || undefined).map(withLinks) : [] });
});
router.post('/studio', studioUpload.single('background'), async (req, res) => {
  const s = studioService(res); if (!s) return;
  try { const { data, background } = studioBody(req); res.json({ ok: true, post: withLinks(await s.create(data, { by: 'Admin (site)', background })) }); }
  catch (e) { studioError(res, e); }
});
// Aperçu en direct de l'affiche pendant la saisie (PNG, rien n'est enregistré)
router.post('/studio/preview', async (req, res) => {
  const s = studioService(res); if (!s) return;
  try {
    const png = await s.preview(req.body.data || {}, { postId: int(req.body.postId) });
    res.set('Content-Type', 'image/png').set('Cache-Control', 'no-store').send(png);
  } catch (e) { res.status(400).json({ ok: false, message: e.message }); }
});
router.post('/studio/:id', studioUpload.single('background'), async (req, res) => {
  const s = studioService(res); if (!s) return;
  try { res.json({ ok: true, post: withLinks(await s.update(int(req.params.id), studioBody(req), { by: 'Admin (site)' })) }); }
  catch (e) { studioError(res, e); }
});
router.post('/studio/:id/:action(regen|choose|refuse|publish)', async (req, res) => {
  const s = studioService(res); if (!s) return;
  const id = int(req.params.id);
  try {
    const post = {
      regen: () => s.regenerate(id, { modifier: MODIFIERS[req.body.modifier] ? req.body.modifier : null }),
      choose: () => s.choose(id, int(req.body.index)),
      refuse: () => s.refuse(id, { by: 'Admin (site)' }),
      publish: () => s.publish(id, { by: 'Admin (site)' }), // validation seulement : rien n'est posté
    }[req.params.action]();
    res.json({ ok: true, post: withLinks(await post) });
  } catch (e) { studioError(res, e); }
});

// ── Planning hebdo des compétitions et des casts ──────────────────────────────
const planning = require('../services/planning');
const { PlanningError } = require('../services/planning/planning-service');
const planningService = res => planning.get()?.service || (res.json({ ok: false, message: 'Planning désactivé (PLANNING_CHANNEL_ID manquant dans le .env).' }), null);
const planningError = (res, e) => {
  if (!(e instanceof PlanningError) && !e.user && !(e instanceof StudioError)) console.error('[Planning]', e.message);
  res.json({ ok: false, message: e instanceof PlanningError || e instanceof StudioError || e.user ? e.message : `Erreur : ${e.message}` });
};
const planningRoute = fn => async (req, res) => {
  const s = planningService(res); if (!s) return;
  try { res.json({ ok: true, ...(await fn(s, req)) }); } catch (e) { planningError(res, e); }
};
const imageUrl = file => (file ? `/uploads/${file}` : null);
const weekView = w => ({ ...w, days: w.days.map(d => ({ ...d, events: d.events.map(e => ({ ...e, imageUrl: imageUrl(e.image) })) })) });
// Champs d'une compétition : multipart (champ « data » en JSON + fichier « image » optionnel)
const eventBody = req => ({ input: req.body.data ? JSON.parse(req.body.data) : {}, image: req.file?.buffer || null });

router.get('/planning/week', (req, res) => {
  const s = planning.get()?.service;
  if (!s) return res.json({ ok: true, enabled: false });
  try { res.json({ ok: true, enabled: true, week: weekView(s.week(req.query.start || undefined)), images: s.images().map(i => ({ ...i, url: imageUrl(i.file) })) }); }
  catch (e) { planningError(res, e); }
});
router.get('/planning/preview', async (req, res) => {
  const s = planningService(res); if (!s) return;
  try { res.set('Content-Type', 'image/png').set('Cache-Control', 'no-store').send(await s.preview(req.query.start || undefined)); }
  catch (e) { res.status(400).json({ ok: false, message: e.message }); }
});
// Fichier .ics en multipart (plus lourd que la limite JSON de 100 ko), ou texte collé
router.post('/planning/import', studioUpload.single('file'), planningRoute(async (s, req) => ({
  report: await s.importText(req.file ? req.file.buffer.toString('utf8') : String(req.body.text || '').slice(0, 200_000), { by: 'Admin (site)' }),
})));
router.post('/planning/events', studioUpload.single('image'), planningRoute(async (s, req) => {
  const { input, image } = eventBody(req);
  return { event: await s.addEvent(input, { by: 'Admin (site)', image }) };
}));
router.post('/planning/events/:id', studioUpload.single('image'), planningRoute(async (s, req) => {
  const { input, image } = eventBody(req);
  return { event: await s.updateEvent(int(req.params.id), input, { image }) };
}));
router.delete('/planning/events/:id', planningRoute(async (s, req) => ({ event: await s.removeEvent(int(req.params.id)) })));
router.post('/planning/days/:date', planningRoute(async (s, req) => ({ date: await s.setDayOff(req.params.date, req.body.off !== false) })));
router.post('/planning/publish', planningRoute(async (s, req) => ({ week: weekView(await s.post(req.body.start || undefined)) })));
router.post('/planning/studio', planningRoute(async (s, req) => ({ post: withLinks(await s.toStudio(req.body.start || undefined, { by: 'Admin (site)' })) })));
router.post('/planning/images', studioUpload.single('image'), planningRoute(async (s, req) => {
  if (!req.file) throw new PlanningError('Image manquante.');
  return { image: await s.addImage(req.file.buffer, req.body.label) };
}));
router.delete('/planning/images/:id', planningRoute(async (s, req) => ({ image: await s.removeImage(int(req.params.id)) })));

// ── Rapports sponsors (services/sponsors) ─────────────────────────────────────
const sponsorsMod = require('../services/sponsors');
const { SponsorError } = require('../services/sponsors/sponsor-service');
const { METRICS } = require('../services/sponsors/metrics');
const sponsorRoute = fn => async (req, res) => {
  const s = sponsorsMod.get()?.service;
  if (!s) return res.json({ ok: false, message: 'Rapports sponsors désactivés (SPONSOR_REPORT_CHANNEL_ID manquant dans le .env).' });
  try { res.json({ ok: true, ...(await fn(s, req)) }); } catch (e) {
    if (!(e instanceof SponsorError) && !e.user) console.error('[Sponsors]', e.message);
    res.json({ ok: false, message: e instanceof SponsorError || e.user ? e.message : `Erreur : ${e.message}` });
  }
};
const sponsorView = sp => ({ ...sp, logoUrl: sp.logo ? `/api/admin/sponsors/${sp.id}/logo` : null });
router.get('/sponsors', (req, res) => {
  const s = sponsorsMod.get()?.service;
  if (!s) return res.json({ ok: true, enabled: false });
  res.json({
    ok: true, enabled: true,
    sponsors: s.sponsors().map(sp => ({ ...sponsorView(sp), promo: s.promoHistory(sp.id).slice(-12) })),
    latest: s.latest(), manual: s.manualStats().slice(0, 60), reports: s.reports(),
    metrics: Object.fromEntries(Object.entries(METRICS).map(([k, m]) => [k, { label: m.label, manual: !!m.manual }])),
  });
});
router.post('/sponsors', studioUpload.single('logo'), sponsorRoute(async (s, req) => ({ sponsor: sponsorView(await s.saveSponsor(null, req.body, { logo: req.file?.buffer })) })));
router.post('/sponsors/report', sponsorRoute(async (s, req) => {
  const r = await s.generate(int(req.body.sponsorId) || null, String(req.body.month || ''), { post: !!req.body.post });
  return { report: { id: r.id, month: r.month, pdf: r.pdf, html: r.html } };
}));
router.post('/sponsors/collect', sponsorRoute(async (s, req) => ({ collected: await s.collect(req.body.date || undefined) })));
router.post('/sponsors/:id', studioUpload.single('logo'), sponsorRoute(async (s, req) => ({
  sponsor: sponsorView(await s.saveSponsor(int(req.params.id), { ...req.body, ...(req.body.active !== undefined ? { active: req.body.active === '1' || req.body.active === 'true' || req.body.active === true } : {}) }, { logo: req.file?.buffer })),
})));
router.delete('/sponsors/:id', sponsorRoute(async (s, req) => ({ sponsor: await s.removeSponsor(int(req.params.id)) })));
router.post('/sponsors/:id/promo', sponsorRoute(async (s, req) => ({ promo: s.setPromo(int(req.params.id), String(req.body.month || ''), req.body) })));
router.post('/stats/manual', sponsorRoute(async (s, req) => ({ stat: s.setManualStat(req.body.date, req.body.metric, req.body.value) })));
router.delete('/stats/manual', sponsorRoute(async (s, req) => ({ removed: s.removeManualStat(req.body.date, req.body.metric) })));
// Fichiers privés (logos, rapports) : servis uniquement à l'admin connecté
const sendPrivate = async (s, res, name) => {
  try { res.type(s.contentType(name)); res.send(await s.readFile(name)); }
  catch { res.status(404).end(); }
};
router.get('/sponsors/:id/logo', (req, res) => {
  const s = sponsorsMod.get()?.service;
  const sp = s?.sponsors().find(x => x.id === int(req.params.id));
  if (!sp?.logo) return res.status(404).end();
  sendPrivate(s, res, sp.logo);
});
router.get('/sponsors/reports/:id/:type(pdf|html)', (req, res) => {
  const s = sponsorsMod.get()?.service;
  let r; try { r = s?.report(int(req.params.id)); } catch { r = null; }
  if (!r) return res.status(404).end();
  const name = r[req.params.type];
  if (req.query.download) res.attachment(name);
  sendPrivate(s, res, name);
});

// ── Comptabilité : justificatifs privés (lien depuis le Google Sheet) ─────────────
router.get('/compta/receipts/:name', async (req, res) => {
  const s = require('../services/compta').get()?.service;
  if (!s) return res.status(404).end();
  try { const buf = await s.readReceipt(req.params.name); res.type(s.contentType(req.params.name)).send(buf); }
  catch { res.status(404).end(); }
});

// ── Resets ─────────────────────────────────────────────────────────────────────
// Remet à zéro les compteurs d'activité (les compteurs SE repartent du cumul actuel)
function resetActivity(userId = null) {
  const w = userId ? ' WHERE user_id=?' : '', p = userId ? [userId] : [];
  dbRun('UPDATE discord_activity SET messages=0, vocal_seconds=0' + w, p);
  dbRun('DELETE FROM twitch_watch_sessions' + w, p);
  dbRun('DELETE FROM discord_invites' + (userId ? ' WHERE inviter_id=?' : ''), p);
}
function resetEntries(where, params) {
  dbAll(`SELECT screenshot_path FROM user_challenges WHERE screenshot_path IS NOT NULL${where ? ' AND ' + where : ''}`, params).forEach(r => removeFile(r.screenshot_path));
  dbRun(`DELETE FROM user_challenges${where ? ' WHERE ' + where : ''}`, params);
}

// Reset d'un membre : défis + compteurs ; points remis à 0 si resetPoints
router.post('/users/:id/reset', (req, res) => {
  const user = dbGet('SELECT id, username FROM users WHERE id=?', [int(req.params.id)]);
  if (!user) return res.status(404).json({ ok: false, message: 'Membre introuvable.' });
  resetEntries('user_id=?', [user.id]);
  resetActivity(user.id);
  if (req.body?.resetPoints) {
    dbRun('UPDATE users SET points=0, lifetime_points=0 WHERE id=?', [user.id]);
    updateRank(user.id);
  }
  res.json({ ok: true, message: `Défis de ${user.username} réinitialisés${req.body?.resetPoints ? ' (points remis à 0)' : ''}.` });
});

// Reset d'un challenge pour tous les membres (retire les points de la période courante)
router.post('/challenges/:id/reset', (req, res) => {
  const ch = dbGet('SELECT * FROM challenges WHERE id=?', [int(req.params.id)]);
  if (!ch) return res.status(404).json({ ok: false, message: 'Challenge introuvable.' });
  const pk = getPeriodKey(ch);
  const validated = dbAll("SELECT user_id FROM user_challenges WHERE challenge_id=? AND verified=1 AND IFNULL(period_key,'')=IFNULL(?,'')", [ch.id, pk]);
  for (const v of validated) removePoints(v.user_id, ch.points);
  resetEntries('challenge_id=?', [ch.id]);
  res.json({ ok: true, message: `"${ch.name}" réinitialisé pour tous (${validated.length} validation(s) retirée(s)).` });
});

// ── Resets globaux ─────────────────────────────────────────────────────────────
// Une sauvegarde complète est écrite dans data/backups avant chaque reset.
const backupBefore = tag => { try { return path.basename(dbBackup(14, tag)); } catch (e) { console.error('[Reset] sauvegarde impossible :', e.message); return null; } };
// Tables d'activité liées aux membres (colonne qui référence le membre)
const MEMBER_DATA = [['user_challenges', 'user_id'], ['pending_redirects', 'user_id'], ['twitch_watch_sessions', 'user_id'],
  ['discord_activity', 'user_id'], ['discord_invites', 'inviter_id'], ['points_log', 'user_id'], ['user_badges', 'user_id'],
  ['blackjack_games', 'user_id']];

// 1) Nouvelle saison : tout repart de zéro, mais les comptes (inscriptions, comptes liés,
//    parrainages déjà comptés) sont conservés. Les achats boutique et codes promo restent.
router.post('/reset-season', (req, res) => {
  if (req.body?.confirmText !== 'CONFIRMER') return res.status(400).json({ ok: false, message: 'Confirmation incorrecte.' });
  const backup = backupBefore('avant-saison');
  resetEntries('', []);
  for (const [table] of MEMBER_DATA) if (table !== 'user_challenges') dbRun(`DELETE FROM ${table}`);
  dbRun("UPDATE users SET points=0, lifetime_points=0, rank='bronze', streak=0, best_streak=0, last_daily=NULL, last_gift=NULL");
  const n = dbGet('SELECT COUNT(*) AS c FROM users').c;
  console.log('[Reset] nouvelle saison, sauvegarde :', backup);
  res.json({ ok: true, message: `Nouvelle saison : ${n} membre(s) remis à zéro (comptes conservés).${backup ? ` Sauvegarde : ${backup}` : ''}` });
});

// 2) Reset total : supprime aussi tous les comptes membres (les membres devront se réinscrire).
//    Défis, boutique, réglages et mot de passe admin sont conservés.
router.post('/reset-everything', (req, res) => {
  if (req.body?.confirmText !== 'TOUT SUPPRIMER') return res.status(400).json({ ok: false, message: 'Confirmation incorrecte.' });
  const backup = backupBefore('avant-reset-total');
  const n = dbGet('SELECT COUNT(*) AS c FROM users').c;
  resetEntries('', []);
  for (const [table] of [...MEMBER_DATA, ['shop_orders'], ['promo_codes']]) if (table !== 'user_challenges') dbRun(`DELETE FROM ${table}`);
  for (const t of ['giveaway_entries', 'giveaway_winners']) { try { dbRun(`DELETE FROM ${t}`); } catch {} }
  dbRun('DELETE FROM users');
  // Déconnecte les membres (la session admin, elle, reste ouverte)
  for (const sess of dbAll('SELECT sid, data FROM sessions')) {
    try {
      const d = JSON.parse(sess.data);
      if (d.isAdmin) { delete d.userId; dbRun('UPDATE sessions SET data=? WHERE sid=?', [JSON.stringify(d), sess.sid]); }
      else dbRun('DELETE FROM sessions WHERE sid=?', [sess.sid]);
    } catch {}
  }
  if (req.session) delete req.session.userId;
  console.log('[Reset] reset total, sauvegarde :', backup);
  res.json({ ok: true, message: `Reset total : ${n} compte(s) supprimé(s).${backup ? ` Sauvegarde : ${backup}` : ''}` });
});

// ── Réglages des jeux ──────────────────────────────────────────────────────────
router.get('/settings/games', (req, res) => res.json({ ok: true, ...require('../services/games').config() }));
router.post('/settings/games', (req, res) => {
  const c = require('../services/games').setConfig(req.body || {});
  res.json({ ok: true, ...c, message: `Jeux : mise ${c.minBet}-${c.maxBet} pts, ${c.daily ? c.daily + ' parties/jour' : 'parties illimitées'}.` });
});

// ── Mot de passe admin ─────────────────────────────────────────────────────────
router.post('/change-password', async (req, res) => {
  const pwd = String(req.body?.newPassword || '');
  if (pwd.length < 10) return res.status(400).json({ ok: false, message: '10 caractères minimum.' });
  dbRun('UPDATE admin SET password_hash=? WHERE id=1', [await bcrypt.hash(pwd, 12)]);
  res.json({ ok: true, message: 'Mot de passe modifié.' });
});

// ── Diagnostics ────────────────────────────────────────────────────────────────
router.get('/diag/streamelements', async (req, res) => {
  const jwt = process.env.STREAMELEMENTS_JWT, channelId = process.env.STREAMELEMENTS_CHANNEL_ID;
  if (!se.isConfigured()) return res.json({ ok: false, message: 'SE non configuré (STREAMELEMENTS_JWT / STREAMELEMENTS_CHANNEL_ID).' });
  try {
    const meRes = await fetch('https://api.streamelements.com/kappa/v2/channels/me', { headers: { Authorization: `Bearer ${jwt}` } });
    if (!meRes.ok) return res.json({ ok: false, message: `JWT refusé par StreamElements (HTTP ${meRes.status}).` });
    const me = await meRes.json();
    const match = me._id === channelId;
    res.json({ ok: match, channel: me.username,
      message: match ? `✅ StreamElements OK (chaîne ${me.username})` : `❌ Channel ID incorrect. Valeur attendue : ${me._id}` });
  } catch (e) {
    res.json({ ok: false, message: 'Erreur réseau : ' + e.message });
  }
});

router.get('/diag/discord', async (req, res) => {
  const id = /^\d{15,21}$/.test(req.query.dm || '') ? req.query.dm : null;
  const d = await notify.diagnose(id);
  const sent = d.botReady ? await notify.postMissingPending().catch(() => 0) : 0;
  if (sent) d.checks.push({ ok: true, label: `${sent} demande(s) en attente envoyée(s) dans le salon` });
  res.json({ ok: d.checks.every(c => c.ok), checks: d.checks,
    message: d.checks.map(c => `${c.ok ? '✅' : '❌'} ${c.label}`).join('\n') });
});

router.get('/diag/twitch', async (req, res) => {
  const live = await twitch.isChannelLive().catch(() => false);
  res.json({ ok: true, live, channel: process.env.TWITCH_CHANNEL_LOGIN,
    message: `Twitch ${process.env.TWITCH_CHANNEL_LOGIN || '?'} : ${live ? '🔴 en live' : 'hors ligne'}` });
});

// Serveur : journal, état, sauvegardes, redémarrage
const monitor = require('../services/server-monitor');
router.get('/server/status', (req, res) => res.json({ ok: true, ...monitor.status() }));
router.get('/server/logs', (req, res) => res.json({ ok: true, ...monitor.logs({
  since: int(req.query.since) || 0, level: ['warn', 'error'].includes(req.query.level) ? req.query.level : '',
  module: String(req.query.module || '').slice(0, 40), q: String(req.query.q || '').slice(0, 100), limit: Math.min(1000, int(req.query.limit) || 500),
}) }));
router.post('/server/backup', (req, res) => {
  try { res.json({ ok: true, file: path.basename(dbBackup(14, 'manuel')) }); } catch (e) { res.json({ ok: false, message: e.message }); }
});
router.get('/server/backups/:name', (req, res) => {
  const f = monitor.backupPath(req.params.name);
  if (!f) return res.status(404).json({ ok: false, message: 'Sauvegarde introuvable.' });
  res.download(f);
});
// Code : commits de main (version en ligne repérée), fichiers du dépôt (lecture seule)
const github = require('../services/github-view');
const ghRoute = fn => async (req, res) => { try { res.json({ ok: true, ...(await fn(req)) }); } catch (e) { res.json({ ok: false, message: e.message }); } };
router.get('/server/git/commits', ghRoute(async () => github.commits(monitor.status().version?.hash || null)));
router.get('/server/git/tree', ghRoute(async () => ({ files: await github.tree() })));
router.get('/server/git/file', ghRoute(async req => github.file(String(req.query.path || ''))));
router.post('/server/restart', (req, res) => {
  res.json({ ok: true, message: 'Redémarrage en cours : le site revient dans une dizaine de secondes.' });
  monitor.restart(req.ip);
});

// Communauté (ex-accueil_bot) : rétention, grinders, candidatures, pronos, textes, réglages
router.use('/community', require('./admin-community'));

// ── Partie Tycoon d'un membre : tout voir, tout modifier, annuler ──────────────
const tyErr = (res, e) => res.status(e instanceof SyntaxError ? 400 : e instanceof require('../../frontend/public/js/tycoon-engine').GameError ? 400 : 500).json({ ok: false, message: e.message });
router.get('/users/:id/tycoon', (req, res) => { try { res.json({ ok: true, ...require('../services/tycoon').adminGet(int(req.params.id)) }); } catch (e) { tyErr(res, e); } });
router.put('/users/:id/tycoon', (req, res) => {
  try {
    const t = require('../services/tycoon');
    const r = t.adminSave(int(req.params.id), req.body?.state, { note: req.body?.note || 'Modification admin', by: 'admin (site)' });
    console.log(`[Tycoon] Partie de ${r.user.name} modifiée par l'admin : ${req.body?.note || 'modification'}`);
    res.json({ ok: true, message: 'Partie enregistrée.', ...r });
  } catch (e) { tyErr(res, e); }
});
router.post('/users/:id/tycoon/undo', (req, res) => { try { res.json({ ok: true, message: 'Modification annulée.', ...require('../services/tycoon').adminUndo(int(req.params.id), req.body?.log) }); } catch (e) { tyErr(res, e); } });
// Jouer sur le compte d'un membre (son QG s'ouvre comme s'il était connecté) ; « Revenir » rend ta session
router.post('/users/:id/impersonate', (req, res) => {
  const u = dbGet('SELECT id, username, discord_username FROM users WHERE id=?', [int(req.params.id)]);
  if (!u) return res.status(404).json({ ok: false, message: 'Membre introuvable.' });
  if (!req.session.adminAs) req.session.adminAs = { back: req.session.userId || null };
  req.session.adminAs.userId = u.id; req.session.adminAs.name = u.discord_username || u.username;
  req.session.userId = u.id;
  console.log(`[Admin] Accès au compte de ${req.session.adminAs.name} (#${u.id})`);
  res.json({ ok: true, url: '/' });
});
router.post('/impersonate/stop', (req, res) => {
  const a = req.session.adminAs;
  if (a) { if (a.back) req.session.userId = a.back; else delete req.session.userId; delete req.session.adminAs; }
  res.json({ ok: true, url: '/admin' });
});

// ── Mercato du Tycoon : cartes de joueurs ─────────────────────────────────────
// Stats du jeu (page Tycoon de l'admin)
router.get('/tycoon/journey/:id', (req, res) => {
  try { res.json({ ok: true, ...require('../services/tycoon-analytics').journey(Number(req.params.id), Math.min(24 * 14, Number(req.query.hours) || 48)) }); }
  catch (e) { res.status(500).json({ ok: false, message: e.message }); }
});
router.get('/tycoon/analytics', (req, res) => {
  try { res.json({ ok: true, ...require('../services/tycoon-analytics').analytics(Math.min(60, Math.max(7, int(req.query.days) || 14))) }); }
  catch (e) { console.error('[Tycoon] stats :', e); res.status(500).json({ ok: false, message: e.message }); }
});
// Export brut en lecture seule (équilibrage, stats) : rien n'est recalculé ni enregistré
router.get('/tycoon/export', (req, res) => {
  res.json({ ok: true, at: Date.now(),
    games: dbAll('SELECT t.user_id, t.data, t.trophies, t.updated_at, t.created_at, u.username, u.discord_username, u.created_at AS user_created FROM tycoon t LEFT JOIN users u ON u.id=t.user_id'),
    purchases: dbAll('SELECT * FROM tycoon_purchases ORDER BY created_at'),
    transfers: dbAll('SELECT * FROM tycoon_transfers ORDER BY created_at'),
    admin: dbAll('SELECT id, user_id, note, by, created_at FROM tycoon_admin_log ORDER BY id') });
});
router.get('/tycoon/cards', (req, res) => res.json({ ok: true, cards: require('../services/tycoon-market').adminList() }));
router.post('/tycoon/cards', (req, res) => { try { res.json({ ok: true, card: require('../services/tycoon-market').adminSaveCard(req.body || {}) }); } catch (e) { tyErr(res, e); } });
router.get('/tycoon/pros', (req, res) => { try { res.json({ ok: true, ...require('../services/tycoon-market').adminPros(req.query || {}) }); } catch (e) { tyErr(res, e); } });
router.post('/tycoon/pros', (req, res) => { try { res.json({ ok: true, pro: require('../services/tycoon-market').adminSavePro(req.body || {}) }); } catch (e) { tyErr(res, e); } });
router.post('/tycoon/cards/generate', (req, res) => { try { res.json({ ok: true, ...require('../services/tycoon-market').adminGenerate(req.body?.n, req.body || {}) }); } catch (e) { tyErr(res, e); } });
router.delete('/tycoon/cards/:id', async (req, res) => { try { res.json(await require('../services/tycoon-market').adminRemoveCard(int(req.params.id))); } catch (e) { tyErr(res, e); } });

// ── K13 Tycoon ─────────────────────────────────────────────────────────────────
router.get('/tycoon', (req, res) => {
  const t = require('../services/tycoon'), E = require('../../frontend/public/js/tycoon-engine');
  res.json({ ok: true, settings: t.settings(), stats: t.stats(), stripe: !!process.env.STRIPE_SECRET_KEY, assets: t.assets().map, slots: E.ASSET_SLOTS });
});
// Reset d'ouverture : aperçu (qui reçoit combien), puis reset confirmé à la main
router.get('/tycoon/launch-reset', (req, res) => { try { res.json({ ok: true, ...require('../services/tycoon-reset').preview() }); } catch (e) { res.status(500).json({ ok: false, message: e.message }); } });
router.post('/tycoon/launch-reset', (req, res) => {
  try { res.json({ ok: true, ...require('../services/tycoon-reset').run(req.body?.confirmText) }); } catch (e) { res.status(400).json({ ok: false, message: e.message }); }
});
// Menu de triche (tests) : donner des pièces, des gemmes, du PR, remplir les tickets…
router.post('/tycoon/cheat', (req, res) => {
  try { res.json({ ok: true, ...require('../services/tycoon').cheat(req.body?.user, req.body?.kind, req.body?.value) }); }
  catch (e) { res.status(400).json({ ok: false, message: e.message }); }
});
// Images du jeu : fichier (PNG, JPG, WebP, GIF, 3 Mo max) ou lien https ; vide = image de base
const assetUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 } });
const IMG_MAGIC = [['png', b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47], ['jpg', b => b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF],
  ['gif', b => b.slice(0, 4).toString('latin1') === 'GIF8'], ['webp', b => b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP']];
router.post('/tycoon/asset', assetUpload.single('file'), (req, res) => {
  const t = require('../services/tycoon');
  try {
    let value = req.body?.url || '';
    if (req.file) {
      const ext = IMG_MAGIC.find(([, ok]) => ok(req.file.buffer))?.[0];
      if (!ext) throw new Error('Image PNG, JPG, WebP ou GIF attendue.');
      const dir = path.join(PUBLIC, 'uploads', 'tycoon');
      fs.mkdirSync(dir, { recursive: true });
      const name = `${String(req.body.key || '').replace(/[^a-z0-9]/gi, '-').slice(0, 30)}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(dir, name), req.file.buffer);
      value = `/uploads/tycoon/${name}`;
    }
    const r = t.setAsset(String(req.body?.key || ''), value);
    if (r.old?.startsWith('/uploads/tycoon/')) fs.unlink(path.join(PUBLIC, 'uploads', 'tycoon', path.basename(r.old)), () => {});
    res.json({ ok: true, assets: r.assets.map });
  } catch (e) { res.status(400).json({ ok: false, message: e.message }); }
});
router.post('/tycoon', (req, res) => {
  try { res.json({ ok: true, settings: require('../services/tycoon').saveSettings(req.body || {}) }); }
  catch (e) { res.status(400).json({ ok: false, message: e.message }); }
});

module.exports = router;
