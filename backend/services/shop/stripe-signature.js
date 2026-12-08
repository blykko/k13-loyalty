'use strict';
/**
 * Vérification de la signature des webhooks Stripe (en-tête Stripe-Signature : t=…,v1=…).
 * https://docs.stripe.com/webhooks#verify-manually
 * Le corps doit être le Buffer brut reçu, avant tout JSON.parse.
 */
const crypto = require('crypto');

const TOLERANCE_S = 300;

function sign(payload, secret, timestamp) {
  return crypto.createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
}

function safeEqual(a, b) {
  const x = Buffer.from(a, 'hex'), y = Buffer.from(b, 'hex');
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

/**
 * @returns {object} l'événement Stripe décodé
 * @throws si la signature est absente, fausse ou trop ancienne
 */
function verifyStripeEvent(rawBody, header, secret, now = Math.floor(Date.now() / 1000)) {
  if (!Buffer.isBuffer(rawBody)) throw new Error('Corps brut manquant');
  const parts = String(header || '').split(',').map(p => p.split('='));
  const timestamp = Number(parts.find(([k]) => k === 't')?.[1]);
  const signatures = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!timestamp || !signatures.length) throw new Error('En-tête Stripe-Signature invalide');
  if (Math.abs(now - timestamp) > TOLERANCE_S) throw new Error('Signature Stripe expirée');
  const expected = sign(rawBody.toString('utf8'), secret, timestamp);
  if (!signatures.some(s => safeEqual(s, expected))) throw new Error('Signature Stripe invalide');
  return JSON.parse(rawBody.toString('utf8'));
}

module.exports = { verifyStripeEvent, sign };
