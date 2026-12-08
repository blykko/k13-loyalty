'use strict';
/**
 * Catalogue de la boutique Odoo : lu dans la page /boutique (bloc window.K13_DATA … /*\/K13DATA*\/),
 * gardé en cache 1 minute. Calcul du prix effectif (promo produit, campagne en cours) et du poids.
 */
const fetch = require('node-fetch');

const CACHE_MS = 60_000;

const siteUrl = () => (process.env.K13_SITE_URL || 'https://k13-esport-test.odoo.com').replace(/\/$/, '');
// Date du jour à Paris au format AAAA-MM-JJ (comparable aux dates de campagne)
const parisToday = (now = new Date()) => now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

function createCatalog({ http = fetch, site = siteUrl } = {}) {
  let cache = { at: 0, data: null };
  return async function load() {
    if (cache.data && Date.now() - cache.at < CACHE_MS) return cache.data;
    const html = await http(`${site()}/boutique`).then(r => r.text());
    const m = html.match(/window\.K13_DATA=(\{[\s\S]*?\});\/\*\/K13DATA\*\//);
    if (!m) throw new Error('Catalogue introuvable');
    cache = { at: Date.now(), data: JSON.parse(m[1]) };
    return cache.data;
  };
}

// Prix effectif en euros : prix promo du produit, puis campagne (en %) si elle est active
function effectivePrice(product, campaign, today = parisToday()) {
  const base = Number(product.price);
  if (!(base > 0)) return NaN;
  let price = base;
  const promo = Number(product.promo);
  if (promo > 0 && promo < base) price = promo;
  const live = campaign && campaign.on && (!campaign.from || today >= campaign.from) && (!campaign.to || today <= campaign.to);
  const targeted = campaign && (campaign.scope !== 'sel' || (campaign.ids || []).includes(product.id));
  if (live && Number(campaign.pct) > 0 && targeted) price = Math.min(price, Math.round(base * (100 - Number(campaign.pct))) / 100);
  return price;
}

// Poids en grammes (renseigné dans Odoo, sinon estimé selon la catégorie)
function weightOf(product) {
  if (Number(product.w) > 0) return Number(product.w);
  const c = `${product.cat || ''} ${product.id}`;
  if (/pack/.test(c)) return 300;
  if (/manchette/.test(c)) return 60;
  if (/pull|hoodie|sweat/.test(c)) return 650;
  if (/maillot/.test(c)) return 220;
  return 250;
}

// Un maillot : produit floquable, ou « maillot » dans sa catégorie, son identifiant ou son nom
const isJersey = product => !!product.custom || /maillot|jersey/i.test(`${product.cat || ''} ${product.id} ${product.name || ''}`);

module.exports = { createCatalog, effectivePrice, weightOf, isJersey, siteUrl, parisToday };
