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
    const { userId, created } = A.guest(req.body.secret, req.body.platform);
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
// Clés publiques pour l'app (RevenueCat, AdMob, Google) : réglées par variables d'environnement
router.get('/config', (req, res) => {
  const e = process.env;
  res.json({ ok: true, config: {
    revenuecat: { ios: e.REVENUECAT_IOS_KEY || '', android: e.REVENUECAT_ANDROID_KEY || '' },
    admob: { ios: e.ADMOB_IOS_REWARDED || 'ca-app-pub-9959280082054448/5193979593', android: e.ADMOB_ANDROID_REWARDED || 'ca-app-pub-9959280082054448/8401587708', test: e.ADMOB_TEST !== '0' },
    google: { web: e.GOOGLE_WEB_CLIENT_ID || '', ios: e.GOOGLE_IOS_CLIENT_ID || '' },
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
  try { res.json({ ok: true, ...A.intent(req.session.userId, String(req.body.pack || '')) }); } catch (e) { fail(res, e); }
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
