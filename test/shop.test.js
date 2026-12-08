'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildCheckoutParams } = require('../backend/services/shop/checkout');
const { effectivePrice, isJersey } = require('../backend/services/shop/catalog');
const { verifyStripeEvent, sign } = require('../backend/services/shop/stripe-signature');
const { toForm } = require('../backend/services/shop/stripe-api');

const SITE = 'https://k13.test';
const catalog = {
  settings: {},
  products: [
    { id: 'maillot-2027', name: 'Maillot K13 2027', price: 69.99, custom: true, cat: 'maillot', imgs: ['/img/m.png'] },
    { id: 'casquette', name: 'Casquette K13', price: 25, cat: 'accessoire' },
    { id: 'cache', name: 'Caché', price: 10, hidden: true },
  ],
};

test('checkout : maillot floqué → métadonnées, téléphone et pseudo Discord demandés', () => {
  const p = buildCheckoutParams({ ref: 'K13 42', email: 'a@b.fr', country: 'fr',
    items: [{ id: 'maillot-2027', qty: 2, size: 'M', fn: 'blykko', fnum: 'n°7' }] }, catalog, SITE);
  const line = p.line_items[0];
  assert.equal(line.quantity, 2);
  assert.equal(line.price_data.unit_amount, 6999);
  assert.deepEqual(line.price_data.product_data.metadata, { k13_id: 'maillot-2027', k13_type: 'maillot', taille: 'M', flocage_nom: 'BLYKKO', flocage_num: '7' });
  assert.equal(line.price_data.product_data.description, 'Taille M · Flocage BLYKKO 7');
  assert.deepEqual(line.price_data.product_data.images, ['https://k13.test/img/m.png']);
  assert.equal(p.client_reference_id, 'K13_42');
  assert.deepEqual(p.phone_number_collection, { enabled: true });
  assert.equal(p.custom_fields[0].key, 'discord');
  assert.ok(p.custom_fields[0].label.custom.length <= 50, 'libellé Stripe limité à 50 caractères');
  assert.deepEqual(p.shipping_address_collection, { allowed_countries: ['FR'] });
  // 2 × 220 g + 80 g d'emballage = 520 g → tranche 750 g France
  assert.equal(p.shipping_options[0].shipping_rate_data.fixed_amount.amount, 929);
});

test('checkout : sans maillot, pas de champ Discord', () => {
  const p = buildCheckoutParams({ items: [{ id: 'casquette' }] }, catalog, SITE);
  assert.equal(p.custom_fields, undefined);
  assert.equal(p.line_items[0].price_data.product_data.metadata.k13_type, 'article');
});

test('checkout : erreurs (flocage manquant, produit caché, panier vide, pays non livré)', () => {
  assert.throws(() => buildCheckoutParams({ items: [{ id: 'maillot-2027', size: 'M' }] }, catalog, SITE), /Flocage manquant/);
  assert.throws(() => buildCheckoutParams({ items: [{ id: 'cache' }] }, catalog, SITE), /Produit indisponible/);
  assert.throws(() => buildCheckoutParams({ items: [] }, catalog, SITE), /Panier invalide/);
  assert.throws(() => buildCheckoutParams({ country: 'US', items: [{ id: 'casquette' }] }, catalog, SITE), /Livraison impossible/);
});

test('checkout : point relais Mondial Relay', () => {
  const data = { ...catalog, settings: { mr: { on: true, zones: [{ c: ['FR'], p: 4.2 }] } } };
  const p = buildCheckoutParams({ ship: 'mr', relay: { ID: '012345', Nom: 'Tabac <Le Centre>' }, items: [{ id: 'casquette' }] }, data, SITE);
  assert.equal(p.shipping_address_collection, undefined);
  assert.equal(p.metadata.relais, 'FR-012345 Tabac <Le Centre>');
  assert.equal(p.shipping_options[0].shipping_rate_data.fixed_amount.amount, 420);
  assert.match(p.shipping_options[0].shipping_rate_data.display_name, /Tabac Le Centre \(FR-012345\)/);
});

test('prix effectif : promo produit et campagne', () => {
  assert.equal(effectivePrice({ id: 'a', price: 50, promo: 40 }, null), 40);
  const campaign = { on: true, pct: 30, from: '2027-01-01', to: '2027-01-31' };
  assert.equal(effectivePrice({ id: 'a', price: 50 }, campaign, '2027-01-15'), 35);
  assert.equal(effectivePrice({ id: 'a', price: 50 }, campaign, '2027-02-01'), 50);
  assert.ok(Number.isNaN(effectivePrice({ id: 'a', price: 0 }, null)));
});

test('détection des maillots', () => {
  assert.ok(isJersey({ id: 'x', custom: true }));
  assert.ok(isJersey({ id: 'maillot-pro' }));
  assert.ok(!isJersey({ id: 'casquette', cat: 'accessoire', name: 'Casquette' }));
});

test('encodage Stripe des objets imbriqués', () => {
  assert.equal(decodeURIComponent(toForm({ a: [{ b: 1 }], c: null, expand: ['x.y'] }).toString()), 'a[0][b]=1&expand[0]=x.y');
});

test('signature webhook Stripe', () => {
  const secret = 'whsec_test';
  const body = Buffer.from(JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' }));
  const t = 1_800_000_000;
  const header = `t=${t},v1=${sign(body.toString(), secret, t)}`;
  assert.equal(verifyStripeEvent(body, header, secret, t + 10).id, 'evt_1');
  assert.throws(() => verifyStripeEvent(body, header, 'whsec_autre', t), /invalide/);
  assert.throws(() => verifyStripeEvent(body, header, secret, t + 3600), /expirée/);
  assert.throws(() => verifyStripeEvent(Buffer.from('{"id":"evt_2"}'), header, secret, t), /invalide/);
  assert.throws(() => verifyStripeEvent(body, '', secret, t), /En-tête/);
  assert.throws(() => verifyStripeEvent({ id: 'déjà parsé' }, header, secret, t), /Corps brut/);
});
