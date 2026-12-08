'use strict';
/**
 * Calculs comptables (fonctions pures, montants en centimes) : synthèse d'un mois, synthèse mensuelle
 * d'une année, bilan annuel par catégorie (pour l'AG et les dossiers FDVA).
 * Recettes = montants nets des frais Stripe ; les virements Stripe → banque ne comptent pas (simple transfert).
 */
const { DEPENSES, RECETTES } = require('./categories');

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const monthLabel = m => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const euros = c => `${(c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

function totals(entries) {
  const out = { recettes: 0, depenses: 0, frais: 0, virements: 0, recettesBy: {}, depensesBy: {} };
  for (const e of entries) {
    if (e.kind === 'recette') {
      out.recettes += e.net_cents; out.frais += e.fee_cents;
      out.recettesBy[e.category] = (out.recettesBy[e.category] || 0) + e.net_cents;
    } else if (e.kind === 'depense') {
      out.depenses += e.net_cents;
      out.depensesBy[e.category] = (out.depensesBy[e.category] || 0) + e.net_cents;
    } else if (e.kind === 'virement') out.virements += e.net_cents;
  }
  out.solde = out.recettes - out.depenses;
  return out;
}

// Synthèse d'un mois + solde cumulé depuis le début du registre
function monthSummary(all, month) {
  const t = totals(all.filter(e => e.date.startsWith(month)));
  const cumul = totals(all.filter(e => e.date.slice(0, 7) <= month)).solde;
  return { month, monthLabel: monthLabel(month), ...t, cumul };
}

// Lignes de l'onglet « Synthèse mensuelle » : un mois par ligne (tous les mois du registre)
function monthlyRows(all) {
  const months = [...new Set(all.map(e => e.date.slice(0, 7)))].sort();
  let cumul = 0;
  return months.map(m => {
    const t = totals(all.filter(e => e.date.startsWith(m)));
    cumul += t.solde;
    return { month: m, ...t, cumul };
  });
}

// Bilan d'une année civile (ou d'un exercice : from / to)
function yearSummary(all, year) {
  const t = totals(all.filter(e => e.date.startsWith(String(year))));
  return {
    year: String(year), ...t,
    recettesLines: Object.keys(RECETTES).map(k => [RECETTES[k], t.recettesBy[k] || 0]),
    depensesLines: Object.keys(DEPENSES).map(k => [DEPENSES[k], t.depensesBy[k] || 0]),
  };
}

module.exports = { totals, monthSummary, monthlyRows, yearSummary, monthLabel, euros };
