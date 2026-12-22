'use strict';
const express = require('express');
const bcrypt  = require('bcryptjs');
const crypto  = require('crypto');
const { dbGet, dbRun } = require('../models/db');
const discord = require('../services/discord');
const twitch  = require('../services/twitch');
const { requireUser } = require('../middleware/auth');
const router = express.Router();

// Connexion lancée depuis l'app mobile (/api/app/web/go) : au lieu de revenir sur le site, on rouvre l'app
// avec un code à usage unique (le drapeau est lu avant que la session soit régénérée par le callback)
router.use((req, res, next) => {
  if (!req.session?.appLogin) return next();
  const redirect = res.redirect.bind(res);
  res.redirect = url => {
    if (typeof url !== 'string' || !/^\/(\?|$)/.test(url)) return redirect(url);
    const err = /[?&]error=([^&]+)/.exec(url), uid = req.session?.userId;
    if (req.session) req.session.appLogin = 0;
    if (err || !uid) return redirect(`/api/app/web/back?error=${err ? err[1] : 'login'}`);
    return redirect(`/api/app/web/back?code=${require('../services/app-store').handoffCode(uid)}`);
  };
  next();
});

// ── State OAuth signé ─────────────────────────────────────────────────────────
// Sur téléphone, la connexion part souvent du navigateur intégré (Instagram, Discord…) et revient
// dans Safari ou Chrome : le cookie de session n'est plus le même et le state gardé en session est perdu.
// Le state est donc aussi signé avec SESSION_SECRET et daté : il reste vérifiable sans la session.
const STATE_TTL = 15 * 60e3;
const stateSecret = () => process.env.SESSION_SECRET || 'k13-dev-secret';
function newState(tag = '') {
  const body = `${Date.now().toString(36)}.${crypto.randomBytes(12).toString('hex')}${tag}`;
  return `${body}.${crypto.createHmac('sha256', stateSecret()).update(body).digest('hex').slice(0, 32)}`;
}
function stateOk(req, state) {
  if (!state) return false;
  if (state === req.session?.oauthState) return true;
  const [ts, nonce, sig] = String(state).split('.');
  if (!ts || !nonce || !sig) return false;
  const want = crypto.createHmac('sha256', stateSecret()).update(`${ts}.${nonce}`).digest('hex').slice(0, 32);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return false;
  const age = Date.now() - parseInt(ts, 36);
  return age >= 0 && age < STATE_TTL;
}

// ── Discord OAuth (auth principale) ───────────────────────────────────────────
router.get('/discord', (req, res) => {
  if (!process.env.DISCORD_CLIENT_ID || !process.env.DISCORD_REDIRECT_URI) {
    console.error('[Discord] DISCORD_CLIENT_ID / DISCORD_REDIRECT_URI manquants : variables d\'environnement non chargées');
    return res.redirect('/?error=discord_not_configured');
  }
  // retry=1 : nouvel essai automatique après un échec (marqué dans le state, sans écran d'autorisation)
  const retry = req.query.retry === '1';
  // Déjà connecté avec ce compte Discord (session encore valide) : inutile de repasser par Discord,
  // c'était un aller-retour de plus qui pouvait échouer. (Un compte sans Discord, lui, vient le lier.)
  if (!retry && req.session?.userId) {
    const u = dbGet('SELECT discord_id FROM users WHERE id=?', [req.session.userId]);
    if (u?.discord_id) return res.redirect('/');
  }
  const state = newState(retry ? '-r1' : '');
  req.session.oauthState = state;
  req.session.save(err => {
    if (err) console.error('[Discord init] session.save error:', err);
    res.redirect(discord.getAuthUrl(state, { silent: retry }));
  });
});

router.get('/discord/callback', async (req, res) => {
  const { code, state, error } = req.query;
  const retried = /-r1\./.test(String(state || ''));
  // prompt=none refusé (il faut cliquer « Autoriser ») : on repart sur l'écran normal
  if (error && retried && error !== 'access_denied') return res.redirect('/auth/discord');
  if (error || !code) return res.redirect('/?error=discord_auth_failed');

  if (!stateOk(req, state)) {
    // En dev local le cookie peut être instable : on tolère, jamais en production
    console.warn('[Discord callback] state refusé', { cookie: !!req.session?.oauthState, ua: String(req.headers['user-agent'] || '').slice(0, 80) });
    if (process.env.NODE_ENV === 'production') return res.redirect('/?error=discord_state_mismatch');
    console.warn('[Discord callback] State mismatch ignoré (mode dev)');
  }
  delete req.session.oauthState;

  try {
    const tokens = await discord.exchangeCode(code);
    const dUser  = await discord.getDiscordUser(tokens.access_token);
    const displayName = dUser.global_name || dUser.username;

    let user = dbGet('SELECT * FROM users WHERE discord_id=?', [dUser.id]);
    // Déjà connecté (avec Google) sans Discord : on lie ce Discord au compte
    if (!user && req.session.userId) {
      const cur = dbGet('SELECT * FROM users WHERE id=?', [req.session.userId]);
      if (cur && !cur.discord_id) {
        dbRun('UPDATE users SET discord_id=?, discord_username=?, discord_avatar=?, discord_token=?, discord_refresh=? WHERE id=?', [dUser.id, displayName, dUser.avatar, tokens.access_token, tokens.refresh_token, cur.id]);
        user = dbGet('SELECT * FROM users WHERE id=?', [cur.id]);
      }
    }
    if (!user) {
      // username est UNIQUE : on suffixe en cas de collision
      let username = dUser.username, n = 1;
      while (dbGet('SELECT id FROM users WHERE username=?', [username])) username = `${dUser.username}_${++n}`;
      const r = dbRun(
        'INSERT INTO users (username,discord_id,discord_username,discord_avatar,discord_token,discord_refresh) VALUES (?,?,?,?,?,?)',
        [username, dUser.id, displayName, dUser.avatar, tokens.access_token, tokens.refresh_token]);
      user = dbGet('SELECT * FROM users WHERE id=?', [r.lastInsertRowid]);
      if (!user) throw new Error('Utilisateur créé mais introuvable en base');
      // Bonus de bienvenue + rattachement au parrain éventuel
      require('../services/loyalty').onSignup(user.id, req.session.ref);
    } else {
      dbRun("UPDATE users SET discord_token=?,discord_refresh=?,discord_avatar=?,discord_username=?,last_seen=datetime('now') WHERE id=?",
        [tokens.access_token, tokens.refresh_token, dUser.avatar, displayName, user.id]);
    }
    // E-mail Discord, seulement s'il est vérifié (jamais exposé : sert à rattacher les commandes de maillots)
    if (dUser.email && dUser.verified) dbRun('UPDATE users SET email=? WHERE id=?', [dUser.email.toLowerCase(), user.id]);
    // Quête d'arrivée Discord terminée avant l'inscription : points versés maintenant
    require('../services/community').onLoyaltyLinked(dUser.id);
    require('../services/jerseys').get()?.onUserLogin(user.id)
      .catch(e => console.warn('[Maillots] rattachement à la connexion :', e.message));

    // Challenge "Rejoindre le Discord" : validé seulement si réellement membre du serveur
    const userId = user.id;
    discord.checkGuildMember(dUser.id)
      .then(inGuild => discord.checkDiscordChallenges(userId, inGuild))
      .catch(() => {});

    // Régénère l'ID de session à la connexion (anti fixation de session)
    req.session.regenerate(err => {
      if (err) { console.error('[Discord callback] regenerate:', err); return res.redirect('/?error=session_save_failed'); }
      req.session.userId   = user.id;
      req.session.username = user.username;
      req.session.save(err2 => {
        if (err2) { console.error('[Discord callback] session.save:', err2); return res.redirect('/?error=session_save_failed'); }
        res.redirect('/');
      });
    });
  } catch (e) {
    console.error('[Discord OAuth]', e.message, '| ua:', String(req.headers['user-agent'] || '').slice(0, 90));
    // Lien de retour ouvert deux fois (fréquent sur iPhone quand l'appli Discord rend la main) :
    // le code a déjà servi, mais la première ouverture a connecté la personne → on l'envoie au jeu
    if (req.session?.userId) return res.redirect('/');
    // Premier échec : on relance la connexion tout seul (la personne ne voit qu'un aller-retour rapide)
    if (!retried) return res.redirect('/auth/discord?retry=1');
    const why = e.status === 429 ? 'limite' : e.status === 0 ? 'reseau' : /invalid_grant/.test(e.body || e.message) ? 'code' : e.status ? `d${e.status}` : 'site';
    res.redirect(`/?error=discord_login_failed&why=${why}`);
  }
});

// ── Google (connexion, ou liaison si déjà connecté) ───────────────────────────────
router.get('/google', (req, res) => {
  const google = require('../services/google');
  if (!google.configured()) return res.redirect('/?error=google_not_configured');
  const state = newState();
  req.session.oauthState = state;
  if (req.query.ref) req.session.ref = String(req.query.ref).slice(0, 20);
  req.session.save(() => res.redirect(google.authUrl(state)));
});
router.get('/google/callback', async (req, res) => {
  const { code, state, error } = req.query;
  if (error || !code) return res.redirect('/?error=google_auth_failed');
  if (!stateOk(req, state)) { console.warn('[Google callback] state refusé'); return res.redirect('/?error=google_state_mismatch'); }
  delete req.session.oauthState;
  try {
    const g = await require('../services/google').profile(code);
    let user = dbGet('SELECT * FROM users WHERE google_id=?', [g.id]);
    // Déjà connecté (avec Discord) : on lie Google à ce compte
    if (!user && req.session.userId) {
      user = dbGet('SELECT * FROM users WHERE id=?', [req.session.userId]);
      if (user) dbRun('UPDATE users SET google_id=?, google_name=?, google_avatar=? WHERE id=?', [g.id, g.name, g.picture, user.id]);
    }
    // Même e-mail vérifié qu'un compte existant (Discord) : même personne, on relie
    if (!user && g.email) {
      user = dbGet('SELECT * FROM users WHERE email=?', [g.email]);
      if (user) dbRun('UPDATE users SET google_id=?, google_name=?, google_avatar=? WHERE id=?', [g.id, g.name, g.picture, user.id]);
    }
    if (!user) {
      const base = (g.name || 'Joueur').replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, 20) || 'Joueur';
      let username = base, n = 1;
      while (dbGet('SELECT id FROM users WHERE username=?', [username])) username = `${base}_${++n}`;
      const r = dbRun('INSERT INTO users (username, google_id, google_name, google_avatar, email) VALUES (?,?,?,?,?)', [username, g.id, g.name, g.picture, g.email]);
      user = dbGet('SELECT * FROM users WHERE id=?', [r.lastInsertRowid]);
      if (!user) throw new Error('Utilisateur créé mais introuvable en base');
      require('../services/loyalty').onSignup(user.id, req.session.ref);
    } else {
      dbRun("UPDATE users SET google_name=?, google_avatar=?, last_seen=datetime('now') WHERE id=?", [g.name, g.picture, user.id]);
    }
    const linking = req.session.userId === user.id;
    req.session.regenerate(err => {
      if (err) return res.redirect('/?error=session_save_failed');
      req.session.userId = user.id; req.session.username = user.username;
      req.session.save(() => res.redirect(linking ? '/?linked=google' : '/'));
    });
  } catch (e) {
    console.error('[Google OAuth]', e.message);
    res.redirect('/?error=google_login_failed');
  }
});

// ── Twitch OAuth (liaison) ─────────────────────────────────────────────────────
// "invalid client" = soit le Client Secret est mauvais, soit la Redirect URI
// ne correspond pas EXACTEMENT à ce qui est enregistré sur dev.twitch.tv
// Vérifie sur https://dev.twitch.tv/console/apps → ton app → Redirect URIs
router.get('/twitch', requireUser, (req, res) => {
  const state = crypto.randomBytes(16).toString('hex');
  req.session.oauthState = state;
  req.session.save(() => res.redirect(twitch.getAuthUrl(state)));
});

router.get('/twitch/callback', requireUser, async (req, res) => {
  const { code, state, error } = req.query;
  if (error) {
    console.error('[Twitch] Error from Twitch:', error, req.query.error_description);
    return res.redirect('/?error=twitch_denied');
  }
  if (!state || state !== req.session.oauthState) return res.redirect('/?error=twitch_state_mismatch');
  delete req.session.oauthState;
  try {
    const tokens = await twitch.exchangeCode(code);
    const tUser  = await twitch.getTwitchUser(tokens.access_token);
    const other  = dbGet('SELECT id FROM users WHERE twitch_id=? AND id!=?', [tUser.id, req.session.userId]);
    if (other) return res.redirect('/?error=twitch_already_linked');
    dbRun('UPDATE users SET twitch_id=?,twitch_login=?,twitch_token=?,twitch_refresh=? WHERE id=?',
      [tUser.id, tUser.login, tokens.access_token, tokens.refresh_token, req.session.userId]);
    req.session.save(() => res.redirect('/?linked=twitch'));
  } catch (e) {
    console.error('[Twitch OAuth] Full error:', e.message);
    // "invalid client" = mauvais Client Secret ou Redirect URI incorrecte
    const hint = e.message.includes('invalid client')
      ? 'twitch_invalid_client'
      : 'twitch_link_failed';
    res.redirect('/?error=' + hint);
  }
});

// ── Admin ──────────────────────────────────────────────────────────────────────
// Anti brute-force : 5 essais ratés → blocage 15 min par IP
const loginFails = new Map();
router.post('/admin/login', async (req, res) => {
  const ip = req.ip;
  const f = loginFails.get(ip);
  if (f && f.count >= 5 && Date.now() - f.at < 15 * 60 * 1000)
    return res.status(429).json({ ok: false, message: 'Trop de tentatives. Réessaie dans 15 minutes.' });
  const admin = dbGet('SELECT password_hash FROM admin WHERE id=1');
  if (!admin) return res.status(500).json({ ok: false, message: 'Admin non configuré.' });
  const valid = await bcrypt.compare(String(req.body.password || ''), admin.password_hash);
  if (!valid) {
    loginFails.set(ip, { count: (f && Date.now() - f.at < 15 * 60 * 1000 ? f.count : 0) + 1, at: Date.now() });
    return res.status(401).json({ ok: false, message: 'Mot de passe incorrect.' });
  }
  loginFails.delete(ip);
  req.session.isAdmin = true;
  req.session.save(() => res.json({ ok: true }));
});

router.post('/logout', (req, res) => req.session.destroy(() => {
  res.clearCookie('connect.sid');
  res.json({ ok: true });
}));

router.get('/me', (req, res) => {
  if (req.session?.userId) {
    const u = dbGet('SELECT id,username,points,rank,discord_id,discord_username,discord_avatar,google_avatar,twitch_login,twitch_id,epic_username FROM users WHERE id=?', [req.session.userId]);
    return res.json({ ok: true, user: u, env: process.env.APP_ENV || 'prod', isAdmin: !!req.session.isAdmin, adminAs: req.session.isAdmin && req.session.adminAs ? { id: req.session.adminAs.userId, name: req.session.adminAs.name } : null });
  }
  // Connecté seulement à l'admin : l'écran de connexion du jeu doit quand même proposer Google
  if (req.session?.isAdmin) return res.json({ ok: true, isAdmin: true, env: process.env.APP_ENV || 'prod', google: require('../services/google').configured() });
  res.json({ ok: false, env: process.env.APP_ENV || 'prod', google: require('../services/google').configured() });
});

module.exports = router;
