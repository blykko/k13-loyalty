'use strict';
/**
 * Paiement de la boutique Odoo : la page /boutique envoie le panier, on recalcule les prix
 * depuis le catalogue (jamais ceux du navigateur) et on crée une session Stripe Checkout.
 *
 * Chaque article porte des métadonnées (k13_type, taille, flocage) lues par le webhook
 * des maillots (services/jerseys). Pour un panier avec maillot, Stripe demande aussi
 * le pseudo Discord (optionnel) qui sert à créditer les points K13 Loyalty.
 */
const { effectivePrice, weightOf, isJersey, siteUrl } = require('./catalog');
const { DEFAULT_GRID, homeDelivery, relayDelivery, shippingLabel } = require('./shipping');

const MAX_LINES = 30;
const MAX_QTY = 10;
const DISCORD_FIELD_KEY = 'discord';

class CheckoutError extends Error {}
const fail = msg => { throw new CheckoutError(msg); };

const sanitizeRef = ref => String(ref || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 200);
const flocageName = v => String(v).slice(0, 12).toUpperCase();
const flocageNumber = v => String(v).replace(/\D/g, '').slice(0, 2);

// Une ligne Stripe (price_data) à partir d'un article du panier
function buildLine(item, products, campaign, site) {
  const p = products.find(x => x.id === item.id);
  const price = p ? Math.round(effectivePrice(p, campaign) * 100) : NaN;
  if (!p || !Number.isFinite(price) || price <= 0) fail(`Produit indisponible : ${item.id}`);
  const quantity = Math.max(1, Math.min(MAX_QTY, parseInt(item.qty, 10) || 1));

  const details = [];
  const metadata = { k13_id: p.id, k13_type: isJersey(p) ? 'maillot' : 'article' };
  if (item.size) {
    metadata.taille = String(item.size).slice(0, 8);
    details.push(`Taille ${metadata.taille}`);
  }
  if (p.custom) {
    if (!item.fn || !item.fnum) fail(`Flocage manquant pour ${p.name}`);
    metadata.flocage_nom = flocageName(item.fn);
    metadata.flocage_num = flocageNumber(item.fnum);
    details.push(`Flocage ${metadata.flocage_nom} ${metadata.flocage_num}`);
  }

  const product_data = { name: p.name, metadata };
  if (details.length) product_data.description = details.join(' · ');
  const img = (p.imgs || [])[0];
  if (img) product_data.images = [img.startsWith('http') ? img : site + img];

  return {
    line: { quantity, price_data: { currency: 'eur', unit_amount: price, product_data } },
    grams: weightOf(p) * quantity,
    subtotal: price * quantity / 100,
    jersey: metadata.k13_type === 'maillot',
  };
}

/**
 * Paramètres de la session Stripe Checkout.
 * @param {object} body  corps de la requête : { ref, email, items, country, ship, relay }
 * @param {object} data  catalogue Odoo (window.K13_DATA)
 */
function buildCheckoutParams(body, data, site = siteUrl()) {
  const { ref, email, items } = body || {};
  const country = String(body?.country || 'FR').toUpperCase().slice(0, 2);
  if (!Array.isArray(items) || !items.length || items.length > MAX_LINES) fail('Panier invalide');

  const settings = data.settings || {};
  const products = (data.products || []).filter(p => !p.hidden);
  const lines = items.map(it => buildLine(it, products, settings.campaign, site));
  const grams = lines.reduce((s, l) => s + l.grams, 0);
  const subtotal = lines.reduce((s, l) => s + l.subtotal, 0);

  const grid = settings.ship || DEFAULT_GRID;
  let shipping = homeDelivery(grid, country, grams, subtotal);
  if (!shipping) fail('Livraison impossible vers ce pays');
  const relay = body.ship === 'mr' && body.relay && body.relay.ID ? body.relay : null;
  if (relay) shipping = relayDelivery(settings, grid, country, relay, subtotal);

  const orderRef = sanitizeRef(ref);
  const params = {
    mode: 'payment',
    locale: 'fr',
    allow_promotion_codes: true, // codes K13 Loyalty et K13 Tycoon
    line_items: lines.map(l => l.line),
    customer_email: email || undefined,
    client_reference_id: orderRef || undefined,
    metadata: {
      commande: orderRef,
      relais: relay ? `${country}-${relay.ID} ${relay.Nom || ''}`.slice(0, 200) : '',
      panier: JSON.stringify(items).slice(0, 480),
    },
    phone_number_collection: { enabled: true },
    shipping_options: [{ shipping_rate_data: { type: 'fixed_amount', fixed_amount: { amount: shipping.cost, currency: 'eur' }, display_name: shippingLabel(shipping) } }],
    success_url: `${site}/commande-confirmee?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/commande`,
  };
  if (!relay) params.shipping_address_collection = { allowed_countries: [country] };
  if (lines.some(l => l.jersey)) {
    params.custom_fields = [{
      key: DISCORD_FIELD_KEY, type: 'text', optional: true,
      label: { type: 'custom', custom: 'Pseudo Discord (20 000 pts K13 offerts)' },
    }];
  }
  return params;
}

function createCheckout({ stripe, loadCatalog }) {
  return {
    // URL de la page de paiement Stripe
    async createSession(body) {
      const params = buildCheckoutParams(body, await loadCatalog());
      return (await stripe.post('/checkout/sessions', params)).url;
    },
    // Statut de paiement de commandes Odoo (références client), sur les 500 dernières sessions
    async paymentStatus(refs) {
      const out = {};
      if (!refs.length) return out;
      let after;
      for (let page = 0; page < 5; page++) {
        const list = await stripe.get('/checkout/sessions', { limit: 100, starting_after: after });
        for (const s of list.data) {
          const r = s.client_reference_id;
          if (!r || !refs.includes(r) || out[r]?.paid) continue;
          out[r] = { paid: s.payment_status === 'paid', total: (s.amount_total || 0) / 100 };
        }
        if (!list.has_more || refs.every(r => out[r]?.paid)) break;
        after = list.data[list.data.length - 1].id;
      }
      return out;
    },
  };
}

module.exports = { buildCheckoutParams, createCheckout, CheckoutError, DISCORD_FIELD_KEY };
