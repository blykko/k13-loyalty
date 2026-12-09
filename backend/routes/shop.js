'use strict';
/**
 * Routes publiques de la boutique (site Odoo) :
 *   POST /api/shop/checkout  panier → URL de paiement Stripe Checkout
 *   GET  /api/shop/status    statut de paiement de commandes Odoo
 *   POST /api/shop/webhook   événements Stripe (signature vérifiée) → module maillots
 *
 * Le corps brut du webhook est conservé par express.raw (monté avant express.json dans server.js).
 */
const express = require('express');
const { createStripeApi } = require('../services/shop/stripe-api');
const { createCatalog, siteUrl } = require('../services/shop/catalog');
const { createCheckout } = require('../services/shop/checkout');
const { verifyStripeEvent } = require('../services/shop/stripe-signature');
const jerseys = require('../services/jerseys');

const router = express.Router();
const checkout = createCheckout({ stripe: createStripeApi(), loadCatalog: createCatalog() });
const ORIGINS = () => [siteUrl(), 'https://k13-esport.com', 'https://www.k13-esport.com'];

// CORS : seul le site K13 peut appeler le paiement et le statut
function cors(methods) {
  return (req, res, next) => {
    const origin = req.get('Origin');
    if (ORIGINS().includes(origin)) res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Methods', methods);
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  };
}

router.use('/checkout', cors('POST, OPTIONS'));
router.post('/checkout', async (req, res) => {
  try {
    res.json({ url: await checkout.createSession(req.body) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.get('/status', cors('GET'), async (req, res) => {
  try {
    const refs = String(req.query.refs || '').split(',').map(x => x.trim()).filter(x => /^[A-Za-z0-9_-]{4,60}$/.test(x)).slice(0, 50);
    res.json(await checkout.paymentStatus(refs));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post('/webhook', async (req, res) => {
  const service = jerseys.get();
  if (!jerseys.config().webhookSecret) return res.status(503).json({ error: 'Webhook désactivé' });
  let event;
  try {
    event = verifyStripeEvent(req.body, req.get('Stripe-Signature'), jerseys.config().webhookSecret);
  } catch (e) {
    console.warn('[Webhook Stripe] refusé :', e.message);
    return res.status(400).json({ error: 'Signature invalide' });
  }
  // Gemmes du K13 Tycoon (paiement marqué k13_kind=gems)
  const obj = event.data?.object || {};
  if (/^checkout\.session\.(completed|async_payment_succeeded)$/.test(event.type) && obj.metadata?.k13_kind === 'gems') {
    try { return res.json({ received: true, status: require('../services/tycoon').creditPurchase(obj).status }); }
    catch (e) { console.error('[Webhook Stripe] gemmes :', e.message); return res.status(500).json({ error: 'Réessai attendu' }); }
  }
  if (event.type === 'charge.refunded') { try { require('../services/tycoon').refundPurchase(obj); } catch (e) { console.warn('[Webhook Stripe] remboursement gemmes :', e.message); } }
  if (!service) return res.json({ received: true, status: 'ignored' });
  try {
    const result = await service.handleEvent(event);
    res.json({ received: true, status: result.status });
  } catch (e) {
    // 500 → Stripe renverra l'événement plus tard ; les étapes déjà faites ne sont pas refaites
    console.error('[Webhook Stripe]', event.type, e.message);
    res.status(500).json({ error: 'Traitement incomplet, réessai attendu' });
  }
});

module.exports = router;
