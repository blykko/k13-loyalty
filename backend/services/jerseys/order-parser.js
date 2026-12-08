'use strict';
/**
 * Transforme une session Stripe Checkout (+ ses articles) en commande de maillots.
 * Fonctions pures : aucune écriture, aucun appel réseau.
 *
 * Les sessions créées par services/shop/checkout.js portent des métadonnées par article
 * (k13_type, taille, flocage_nom, flocage_num). Pour les sessions plus anciennes, on lit
 * la description « Taille M · Flocage NOM 10 ».
 */
const { DISCORD_FIELD_KEY } = require('../shop/checkout');

// Les sessions récentes rangent l'adresse dans collected_information, les anciennes dans shipping_details
const shippingOf = s => s.collected_information?.shipping_details || s.shipping_details || s.shipping || null;

// « Prénom Nom Composé » → { first: 'Prénom', last: 'Nom Composé' }
function splitName(full) {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  return { full: parts.join(' '), first: parts[0] || '', last: parts.slice(1).join(' ') };
}

function addressOf(session) {
  const ship = shippingOf(session);
  const a = ship?.address;
  if (a) {
    return {
      line: [a.line1, a.line2].filter(Boolean).join(', '),
      postalCode: a.postal_code || '', city: a.city || '', country: a.country || '',
    };
  }
  // Point relais : pas d'adresse de livraison chez Stripe, le relais est dans les métadonnées
  const relay = session.metadata?.relais;
  return {
    line: relay ? `Point relais ${relay}` : '',
    postalCode: '', city: '',
    country: session.customer_details?.address?.country || (relay ? relay.slice(0, 2) : ''),
  };
}

function discordHintOf(session) {
  const field = (session.custom_fields || []).find(f => f.key === DISCORD_FIELD_KEY);
  return (field?.text?.value || '').trim() || null;
}

// Détail d'un article : métadonnées si présentes, sinon lecture de la description
function itemDetails(lineItem) {
  const product = typeof lineItem.price?.product === 'object' ? lineItem.price.product : {};
  const meta = product.metadata || {};
  const name = product.name || lineItem.description || '';
  const desc = product.description || '';
  const isJersey = meta.k13_type ? meta.k13_type === 'maillot' : /maillot|jersey/i.test(name);
  const flocage = desc.match(/Flocage (.+?) (\d{0,2})(?: ·|$)/);
  return {
    isJersey,
    productId: meta.k13_id || '',
    name,
    size: meta.taille || desc.match(/Taille ([^·]+?)(?: ·|$)/)?.[1] || '',
    flocageName: meta.flocage_nom || flocage?.[1] || '',
    flocageNumber: meta.flocage_num || flocage?.[2] || '',
    quantity: lineItem.quantity || 1,
    amountCents: lineItem.amount_total ?? 0,
  };
}

/**
 * @returns {object} commande : identifiants Stripe, acheteur, adresse, maillots (items)
 *                   et isJersey=false si aucun maillot dans le panier
 */
function parseOrder(session, lineItems = []) {
  const customer = session.customer_details || {};
  const items = lineItems.map(itemDetails).filter(i => i.isJersey);
  return {
    sessionId: session.id,
    paymentIntent: typeof session.payment_intent === 'object' ? session.payment_intent?.id : session.payment_intent || null,
    ref: session.client_reference_id || session.metadata?.commande || session.id.slice(-10),
    createdAt: new Date((session.created || Date.now() / 1000) * 1000).toISOString(),
    paid: session.payment_status === 'paid' || session.payment_status === 'no_payment_required',
    email: (customer.email || session.customer_email || '').toLowerCase(),
    phone: customer.phone || '',
    name: splitName(shippingOf(session)?.name || customer.name),
    address: addressOf(session),
    discordHint: discordHintOf(session),
    amountCents: session.amount_total || 0,
    currency: (session.currency || 'eur').toUpperCase(),
    items,
    jerseyCount: items.reduce((s, i) => s + i.quantity, 0),
    isJersey: items.length > 0,
  };
}

module.exports = { parseOrder, splitName };
