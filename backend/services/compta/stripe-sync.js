'use strict';
/**
 * Synchronisation Stripe → registre : mouvements du solde Stripe (balance_transactions).
 *  - paiement      → recette nette des frais (brut, frais Stripe et net gardés) ; « maillots » si le
 *                    payment_intent correspond à une commande de maillots, « boutique » sinon
 *  - remboursement → recette négative dans la même catégorie
 *  - frais Stripe isolés (litiges, abonnements Stripe…) → dépense « frais bancaires »
 *  - virement vers la banque → « virement » (onglet séparé, hors totaux : pas de double comptage)
 * Chaque mouvement n'est enregistré qu'une fois (stripe_id).
 */
const { parisDate } = require('../time');

const PAYMENT = new Set(['charge', 'payment']);
const REFUND = new Set(['refund', 'payment_refund', 'payment_failure_refund']);
const PAYOUT = new Set(['payout', 'payout_cancel', 'payout_failure']);

function toEntry(tx, isJersey = () => false) {
  const date = parisDate(new Date(tx.created * 1000));
  const src = tx.source && typeof tx.source === 'object' ? tx.source : {};
  const pi = src.payment_intent || null;
  const category = pi && isJersey(pi) ? 'maillots' : 'boutique';
  const base = { date, stripe_id: tx.id, source: 'stripe' };
  if (PAYMENT.has(tx.type)) {
    return { ...base, kind: 'recette', category, label: tx.description || src.description || 'Paiement Stripe', gross_cents: tx.amount, fee_cents: tx.fee, net_cents: tx.net };
  }
  if (REFUND.has(tx.type)) {
    return { ...base, kind: 'recette', category, label: `Remboursement${tx.description ? ` · ${tx.description}` : ''}`, gross_cents: tx.amount, fee_cents: tx.fee, net_cents: tx.net };
  }
  if (PAYOUT.has(tx.type)) {
    // Un virement sort du solde Stripe (montant négatif) : on l'enregistre en positif « vers la banque »
    return { ...base, kind: 'virement', category: 'virement', label: tx.type === 'payout' ? 'Virement Stripe → banque' : `Virement annulé (${tx.type})`, gross_cents: -tx.amount, fee_cents: tx.fee, net_cents: -tx.net };
  }
  if (tx.net < 0) {
    return { ...base, kind: 'depense', category: 'frais_bancaires', label: tx.description || `Stripe (${tx.type})`, gross_cents: -tx.net, fee_cents: 0, net_cents: -tx.net };
  }
  if (tx.net > 0) {
    return { ...base, kind: 'recette', category: 'autre', label: tx.description || `Stripe (${tx.type})`, gross_cents: tx.amount, fee_cents: tx.fee, net_cents: tx.net };
  }
  return null;
}

async function syncStripe({ stripe, store, since, isJersey }) {
  let added = 0, startingAfter = null;
  for (let page = 0; page < 50; page++) {
    const res = await stripe.get('/balance_transactions', {
      limit: 100, created: { gte: since }, expand: ['data.source'], ...(startingAfter ? { starting_after: startingAfter } : {}),
    });
    for (const tx of res.data || []) {
      if (store.hasStripe(tx.id)) continue;
      const entry = toEntry(tx, isJersey);
      if (entry) { store.add(entry); added++; }
    }
    if (!res.has_more || !res.data?.length) break;
    startingAfter = res.data[res.data.length - 1].id;
  }
  return added;
}

module.exports = { syncStripe, toEntry };
