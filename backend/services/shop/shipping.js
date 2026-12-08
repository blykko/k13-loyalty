'use strict';
/**
 * Frais de livraison : Colissimo par zone et par tranche de poids, ou point relais Mondial Relay.
 * La grille vient des réglages Odoo (settings.ship) ; DEFAULT_GRID sert si elle est absente.
 * Les montants renvoyés sont en centimes.
 */
const EU = 'AT BE BG CY CZ DE DK EE ES FI GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK CH'.split(' ');

const DEFAULT_GRID = {
  pack: 80, free: 0, freeZones: ['fr'],
  zones: [
    { id: 'fr', name: 'France, Monaco, Andorre', countries: ['FR', 'MC', 'AD'], rates: [[250, 5.49], [500, 7.59], [750, 9.29], [1000, 9.59], [2000, 11.19], [5000, 17.39], [10000, 25.29]] },
    { id: 'a', name: 'Union européenne et Suisse', countries: EU, rates: [[500, 14.99], [1000, 19.39], [2000, 22.19], [5000, 28.59], [10000, 46.99]] },
    { id: 'uk', name: 'Royaume-Uni', countries: ['GB'], rates: [[500, 17.99], [1000, 22.39], [2000, 25.19], [5000, 31.59], [10000, 49.99]] },
    { id: 'b', name: 'Europe hors UE', countries: ['NO', 'IS', 'RS', 'BA', 'ME', 'MK', 'AL', 'MD'], rates: [[500, 23.79], [1000, 28.39], [2000, 31.09], [5000, 39.89]] },
  ],
};

const zoneOf = (grid, country) => (grid.zones || []).find(z => (z.countries || []).includes(country));
// Livraison offerte au-delà du seuil, seulement pour les zones concernées
const isFree = (grid, zone, subtotal) => Number(grid.free) > 0 && subtotal >= Number(grid.free) && !!zone && (grid.freeZones || []).includes(zone.id);

// Colissimo à domicile : { cost, zone } ou null si le pays ou le poids n'est pas couvert
function homeDelivery(grid, country, grams, subtotal) {
  const zone = zoneOf(grid, country);
  if (!zone) return null;
  const weight = (Number(grid.pack) || 0) + grams;
  const rate = (zone.rates || []).find(r => weight <= r[0]);
  if (!rate) return null;
  return { cost: isFree(grid, zone, subtotal) ? 0 : Math.round(rate[1] * 100), zone: zone.name };
}

const clean = v => String(v || '').replace(/[^\w\s,.'-]/g, '').slice(0, 40);

// Point relais Mondial Relay (réglages settings.mr) : { cost, zone, label }
function relayDelivery(settings, grid, country, relay, subtotal) {
  const mr = settings.mr;
  const zone = mr && mr.on && (mr.zones || []).find(z => (z.c || []).includes(country));
  if (!zone) throw new Error('Point relais indisponible pour ce pays');
  const cost = isFree(grid, zoneOf(grid, country), subtotal) ? 0 : Math.round(Number(zone.p) * 100);
  return { cost, zone: 'Mondial Relay', label: `Point relais Mondial Relay — ${clean(relay.Nom)} (${country}-${clean(relay.ID)})` };
}

// Libellé affiché sur la page de paiement Stripe
function shippingLabel(sh) {
  if (sh.label) return sh.cost ? sh.label : `${sh.label} (offerte)`;
  return sh.cost ? `Colissimo — ${sh.zone}` : 'Livraison offerte';
}

module.exports = { DEFAULT_GRID, homeDelivery, relayDelivery, shippingLabel };
