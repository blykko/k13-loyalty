'use strict';
/**
 * Catégories comptables (clé courte → libellé). Les dépenses suivent la feuille de route ;
 * les recettes distinguent ce qui vient de Stripe (boutique, maillots) et ce qui est saisi à la main.
 */
const DEPENSES = {
  materiel: 'Matériel',
  deplacements: 'Déplacements',
  joueurs: 'Salaires et défraiements joueurs',
  maillots: 'Maillots',
  evenements: 'Événements',
  abonnements: 'Abonnements et outils',
  frais_bancaires: 'Frais bancaires',
  autre: 'Autre',
};
const RECETTES = {
  boutique: 'Boutique (Stripe)',
  maillots: 'Maillots (Stripe)',
  sponsor: 'Sponsors',
  subvention: 'Subventions',
  dons: 'Dons',
  cotisations: 'Cotisations',
  autre: 'Autre',
};
// Recettes saisies avec /recette (Stripe arrive tout seul)
const MANUAL_RECETTES = ['sponsor', 'subvention', 'dons', 'cotisations', 'autre'];
const label = (kind, key) => (kind === 'depense' ? DEPENSES : RECETTES)[key] || key;

module.exports = { DEPENSES, RECETTES, MANUAL_RECETTES, label };
