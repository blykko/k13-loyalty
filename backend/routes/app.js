'use strict';
// Routes de l'app mobile (App Store / Google Play) : connexion invité / Apple / Google, achats intégrés, suppression du compte
const express = require('express');
const crypto = require('crypto');
const A = require('../services/app-store');
const { requireUser } = require('../middleware/auth');
const router = express.Router();

const fail = (res, e) => {
  if (e instanceof A.AppError || e?.name === 'GameError') return res.status(400).json({ ok: false, message: e.message });
  console.error('[App]', e);
  return res.status(500).json({ ok: false, message: 'Erreur serveur, réessaie.' });
};
// Nouvelle session (anti fixation) pour le compte donné
function signIn(req, res, userId, extra = {}) {
  const u = require('../models/db').dbGet('SELECT username FROM users WHERE id=?', [userId]);
  req.session.regenerate(err => {
    if (err) return fail(res, err);
    req.session.userId = userId; req.session.username = u?.username; req.session.app = true;
    req.session.save(err2 => (err2 ? fail(res, err2) : res.json({ ok: true, me: A.profile(userId), ...extra })));
  });
}

// Jouer tout de suite : compte invité lié au secret gardé sur le téléphone
router.post('/guest', (req, res) => {
  try {
    if (req.session?.userId && !req.body.force) return res.json({ ok: true, me: A.profile(req.session.userId) });
    const { userId, created } = A.guest(req.body.secret, req.body.platform, /^\s*(?!fr)[a-z]{2}/i.test(req.get('accept-language') || '') ? 'Player' : 'Joueur');
    signIn(req, res, userId, { created });
  } catch (e) { fail(res, e); }
});
// Sauvegarder / se connecter avec Apple ou Google (jeton vérifié côté serveur)
router.post('/auth/:provider', async (req, res) => {
  try {
    const r = await A.login(req.params.provider, req.body.idToken, req.session?.userId || null);
    signIn(req, res, r.userId, { linked: r.linked, switched: !!r.switched });
  } catch (e) { fail(res, e); }
});
// ── Discord / Google depuis l'app ───────────────────────────────────────────────────────────────────
// 1. l'app demande un lien d'ouverture (jeton 5 min, lié au compte en cours pour y rattacher Discord/Google)
// 2. le navigateur sécurisé ouvre ce lien : session de connexion, puis la connexion habituelle du site
// 3. à la fin, /auth renvoie vers /api/app/web/back qui rouvre l'app avec un code ; 4. l'app l'échange ici
const HAND = new Map();
router.post('/web/start', (req, res) => {
  const provider = String(req.body.provider || '');
  if (!['discord', 'google'].includes(provider)) return res.status(400).json({ ok: false, message: 'Connexion inconnue.' });
  const t = Date.now();
  for (const [k, v] of HAND) if (v.exp < t) HAND.delete(k);
  const tok = crypto.randomBytes(24).toString('base64url');
  HAND.set(tok, { userId: req.session?.userId || null, provider, exp: t + 5 * 60e3 });
  res.json({ ok: true, url: `https://${req.get('host')}/api/app/web/go?t=${tok}` });
});
router.get('/web/go', (req, res) => {
  const tok = String(req.query.t || ''), h = HAND.get(tok); HAND.delete(tok);
  if (!h || h.exp < Date.now()) return res.redirect('/api/app/web/back?error=expired');
  req.session.regenerate(err => {
    if (err) return res.redirect('/api/app/web/back?error=session');
    if (h.userId) req.session.userId = h.userId;
    req.session.appLogin = 1;
    req.session.save(() => res.redirect(`/auth/${h.provider}`));
  });
});
// Page de retour : rouvre l'app (et un bouton au cas où le téléphone demande de toucher)
router.get('/web/back', (req, res) => {
  const q = req.query.code ? `code=${encodeURIComponent(String(req.query.code))}` : `error=${encodeURIComponent(String(req.query.error || 'login'))}`;
  const url = `esporttycoon://auth?${q}`, ok = !!req.query.code;
  res.set('Cache-Control', 'no-store').send(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Esport Tycoon</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#2a2040;color:#fff;font:800 17px system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box}a{display:inline-block;margin-top:18px;background:linear-gradient(#ffe36e,#ffbf1f);color:#2a2040;text-decoration:none;padding:14px 26px;border-radius:14px;font-size:19px}</style></head>
<body><div><div style="font-size:54px">${ok ? '✅' : '⚠️'}</div><p>${ok ? 'Connecté ! Retour au jeu…' : 'La connexion n\'a pas abouti.'}</p><a href="${url}">Retourner dans le jeu</a></div>
<script>location.href=${JSON.stringify(url)}</script></body></html>`);
});
router.post('/web/finish', (req, res) => {
  const userId = A.takeCode(req.body.code);
  if (!userId) return res.status(400).json({ ok: false, message: 'Connexion expirée, réessaie.' });
  const prev = req.session?.userId || null;
  signIn(req, res, userId, { switched: !!(prev && prev !== userId), linked: prev === userId });
});
// Clés publiques pour l'app (RevenueCat, AdMob, Google) : réglées par variables d'environnement
router.get('/config', (req, res) => {
  const e = process.env;
  res.json({ ok: true, config: {
    revenuecat: { ios: e.REVENUECAT_IOS_KEY || '', android: e.REVENUECAT_ANDROID_KEY || '' },
    admob: { ios: e.ADMOB_IOS_REWARDED || 'ca-app-pub-9959280082054448/5193979593', android: e.ADMOB_ANDROID_REWARDED || 'ca-app-pub-9959280082054448/8401587708', test: e.ADMOB_TEST !== '0' },
    google: { web: e.GOOGLE_WEB_CLIENT_ID || '', ios: e.GOOGLE_IOS_CLIENT_ID || '' },
    // Connexions du site utilisables dans l'app (navigateur sécurisé)
    web: { discord: !!(e.DISCORD_CLIENT_ID && e.DISCORD_REDIRECT_URI), google: (() => { try { return !!require('../services/google').configured(); } catch { return false; } })() },
  } });
});
router.get('/me', (req, res) => {
  if (!req.session?.userId) return res.json({ ok: true, me: null });
  res.json({ ok: true, me: A.profile(req.session.userId) });
});
router.post('/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
// Suppression du compte depuis l'app (exigée par Apple) : confirmation tapée par le joueur
router.post('/account/delete', requireUser, (req, res) => {
  if (String(req.body.confirm || '').trim().toUpperCase() !== 'SUPPRIMER') return res.status(400).json({ ok: false, message: 'Tape SUPPRIMER pour confirmer.' });
  try { A.deleteAccount(req.session.userId); req.session.destroy(() => res.json({ ok: true })); } catch (e) { fail(res, e); }
});
// Achat intégré : le serveur fige le contenu, l'app lance l'achat du produit renvoyé
router.post('/iap/intent', requireUser, (req, res) => {
  try { res.json({ ok: true, ...require('../services/tycoon').withApp('app', () => A.intent(req.session.userId, String(req.body.pack || ''))) }); } catch (e) { fail(res, e); }
});
// Webhook RevenueCat (en-tête Authorization réglé dans RevenueCat = REVENUECAT_WEBHOOK_SECRET)
router.post('/revenuecat', (req, res) => {
  const want = process.env.REVENUECAT_WEBHOOK_SECRET || '';
  const got = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!want || got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) return res.status(401).json({ ok: false });
  try {
    const r = A.webhook(req.body);
    if (r.status !== 'ignored') console.log('[App] RevenueCat', req.body?.event?.type, req.body?.event?.product_id, r.status);
    res.json({ ok: true, ...r });
  } catch (e) { console.error('[App] webhook', e); res.status(500).json({ ok: false }); }
});
module.exports = router;
