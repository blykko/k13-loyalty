'use strict';
/**
 * Google Sheet « Compta K13 » : miroir du registre local, réécrit en entier après chaque changement
 * (quelques centaines de lignes par an : simple et toujours juste).
 *
 *  Recettes / Dépenses / Virements   une ligne par opération (lien vers le justificatif pour les dépenses)
 *  Synthèse mensuelle                recettes, dépenses, solde du mois et solde cumulé, dépenses par catégorie
 *  Bilan annuel                      recettes et dépenses par catégorie et résultat, une colonne par année (AG / FDVA)
 *  Graphiques                        3 graphiques Sheets créés une fois sur la synthèse
 * Les valeurs sont calculées ici (pas de formules) : indépendant de la langue du classeur.
 */
const { DEPENSES, label } = require('./categories');
const { monthlyRows, yearSummary } = require('./summary');

const TABS = { recettes: 'Recettes', depenses: 'Dépenses', virements: 'Virements', mensuel: 'Synthèse mensuelle', annuel: 'Bilan annuel', graphs: 'Graphiques' };
const eur = c => Math.round(c) / 100;
const txt = v => (v === undefined || v === null || v === '' ? '' : `'${String(v)}`); // texte saisi : jamais une formule
const frDate = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function tables(all, { receiptUrl = () => '' } = {}) {
  const of = kind => all.filter(e => e.kind === kind);
  const recettes = [['Date', 'Catégorie', 'Libellé', 'Brut (€)', 'Frais (€)', 'Net (€)', 'Source', 'Réf. Stripe'],
    ...of('recette').map(e => [txt(frDate(e.date)), label('recette', e.category), txt(e.label), eur(e.gross_cents), eur(e.fee_cents), eur(e.net_cents), e.source, txt(e.stripe_id || '')])];
  const depenses = [['Date', 'Catégorie', 'Libellé', 'Montant (€)', 'Justificatif', 'Saisi par', 'N°'],
    ...of('depense').map(e => [txt(frDate(e.date)), label('depense', e.category), txt(e.label), eur(e.net_cents), e.receipt ? txt(receiptUrl(e.receipt)) : '', txt(e.created_by || e.source), e.id])];
  const virements = [['Date', 'Libellé', 'Montant (€)', 'Réf. Stripe'],
    ...of('virement').map(e => [txt(frDate(e.date)), txt(e.label), eur(e.net_cents), txt(e.stripe_id || '')])];
  const cats = Object.keys(DEPENSES);
  const mensuel = [['Mois', 'Recettes (€)', 'Dépenses (€)', 'Solde du mois (€)', 'Solde cumulé (€)', 'Frais Stripe (€)', ...cats.map(k => DEPENSES[k])],
    ...monthlyRows(all).map(r => [txt(r.month), eur(r.recettes), eur(r.depenses), eur(r.solde), eur(r.cumul), eur(r.frais), ...cats.map(k => eur(r.depensesBy[k] || 0))])];
  const years = [...new Set(all.map(e => e.date.slice(0, 4)))].sort();
  const ys = years.map(y => yearSummary(all, y));
  const annuel = [['', ...years.map(txt)],
    ['RECETTES (nettes)', ...years.map(() => '')],
    ...(ys[0]?.recettesLines || []).map(([name], i) => [name, ...ys.map(y => eur(y.recettesLines[i][1]))]),
    ['Total recettes', ...ys.map(y => eur(y.recettes))],
    ['', ...years.map(() => '')],
    ['DÉPENSES', ...years.map(() => '')],
    ...(ys[0]?.depensesLines || []).map(([name], i) => [name, ...ys.map(y => eur(y.depensesLines[i][1]))]),
    ['Total dépenses', ...ys.map(y => eur(y.depenses))],
    ['', ...years.map(() => '')],
    ['RÉSULTAT', ...ys.map(y => eur(y.solde))],
    ['Frais Stripe déjà déduits', ...ys.map(y => eur(y.frais))],
    ['Virements Stripe → banque', ...ys.map(y => eur(y.virements))]];
  return { recettes, depenses, virements, mensuel, annuel };
}

const col = n => { let s = ''; for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const src = (sheetId, c0, c1) => ({ sourceRange: { sources: [{ sheetId, startRowIndex: 0, endRowIndex: 400, startColumnIndex: c0, endColumnIndex: c1 }] } });
const anchor = (sheetId, row) => ({ overlayPosition: { anchorCell: { sheetId, rowIndex: row, columnIndex: 0 }, widthPixels: 760, heightPixels: 340 } });

function chartRequests(mensuelId, graphsId) {
  return [
    { addChart: { chart: { spec: { title: 'Recettes et dépenses par mois (€)', basicChart: { chartType: 'COLUMN', legendPosition: 'BOTTOM_LEGEND', headerCount: 1,
      domains: [{ domain: src(mensuelId, 0, 1) }], series: [{ series: src(mensuelId, 1, 2), targetAxis: 'LEFT_AXIS' }, { series: src(mensuelId, 2, 3), targetAxis: 'LEFT_AXIS' }] } }, position: anchor(graphsId, 0) } } },
    { addChart: { chart: { spec: { title: 'Solde cumulé (€)', basicChart: { chartType: 'LINE', legendPosition: 'NO_LEGEND', headerCount: 1,
      domains: [{ domain: src(mensuelId, 0, 1) }], series: [{ series: src(mensuelId, 4, 5), targetAxis: 'LEFT_AXIS' }] } }, position: anchor(graphsId, 18) } } },
    { addChart: { chart: { spec: { title: 'Dépenses par catégorie et par mois (€)', basicChart: { chartType: 'COLUMN', stackedType: 'STACKED', legendPosition: 'RIGHT_LEGEND', headerCount: 1,
      domains: [{ domain: src(mensuelId, 0, 1) }], series: Object.keys(DEPENSES).map((_, i) => ({ series: src(mensuelId, 6 + i, 7 + i), targetAxis: 'LEFT_AXIS' })) } }, position: anchor(graphsId, 36) } } },
  ];
}

function createComptaSheet({ sheets, receiptUrl }) {
  let layout = null;
  async function setup() {
    let tabs = await sheets.sheets();
    const missing = Object.values(TABS).filter(t => !tabs.some(s => s.title === t));
    if (missing.length) {
      await sheets.batchUpdate(missing.map(title => ({ addSheet: { properties: { title } } })));
      tabs = await sheets.sheets();
      const id = t => tabs.find(s => s.title === t).sheetId;
      const bold = Object.values(TABS).filter(t => t !== TABS.graphs && missing.includes(t)).flatMap(t => [
        { updateSheetProperties: { properties: { sheetId: id(t), gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
        { repeatCell: { range: { sheetId: id(t), startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
      ]);
      await sheets.batchUpdate([...bold, ...(missing.includes(TABS.graphs) ? chartRequests(id(TABS.mensuel), id(TABS.graphs)) : [])]);
    }
  }
  const ensure = () => (layout ||= setup().catch(e => { layout = null; throw e; }));
  return {
    // Réécrit tous les onglets de données à partir du registre
    async write(all) {
      await ensure();
      const t = tables(all, { receiptUrl });
      for (const [key, rows] of Object.entries(t)) {
        const tab = TABS[key];
        const width = Math.max(...rows.map(r => r.length));
        await sheets.clear(`'${tab}'!A1:${col(Math.max(width, 26) - 1)}2000`);
        await sheets.setValues(`'${tab}'!A1:${col(width - 1)}${rows.length}`, rows);
      }
    },
  };
}

module.exports = { createComptaSheet, tables, TABS };
