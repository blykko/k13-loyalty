'use strict';
/**
 * Google Sheet privé des commandes de maillots.
 *  - onglet « Commandes » : une ligne par maillot commandé (données de livraison complètes)
 *  - onglet « Stats »     : formules (ventes par jour, par taille, par pays, CA cumulé) et 4 graphiques,
 *                           créés une seule fois puis recalculés automatiquement par Sheets
 * Les formules sont écrites avec les noms de fonctions anglais (acceptés dans toutes les langues), mais le
 * séparateur d'arguments dépend de la langue du classeur : « , » en anglais, « ; » en français.
 * Dans ce fichier, les formules utilisent ¦ comme séparateur, remplacé au moment de l'écriture.
 */
const ORDERS = 'Commandes';
const STATS = 'Stats';
const REFUNDED = 'Remboursée';
const STATUS_LABEL = { paid: 'Payée', refunded: REFUNDED, partially_refunded: 'Remboursée partiellement' };

const COLUMNS = ['Date', 'N° commande', 'Nom', 'Prénom', 'E-mail', 'Téléphone', 'Adresse', 'Code postal', 'Ville', 'Pays',
  'Taille', 'Nom flocage', 'Numéro flocage', 'Quantité', 'Montant (€)', 'Statut', 'Discord', 'ID Stripe'];
const COL = Object.fromEntries(COLUMNS.map((c, i) => [c, String.fromCharCode(65 + i)]));
const LAST_COL = COL['ID Stripe'];

// Texte saisi par le client : forcé en texte (pas de formule injectée, « +33… » et « 07 » gardés tels quels)
const text = v => (v === undefined || v === null || v === '' ? '' : `'${String(v)}`);

// Séparateur d'arguments : « ; » pour les langues à virgule décimale (fr_FR, de_DE…), « , » sinon
const separatorFor = locale => ((1.5).toLocaleString(String(locale || 'en_US').replace('_', '-')).includes(',') ? ';' : ',');
const localize = (formula, sep) => formula.replaceAll('¦', sep);

// Date locale de Paris écrite en formule DATE()+TIME() : indépendante du format de date du classeur
function parisDateFormula(iso, sep = ',') {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(new Date(iso)).map(x => [x.type, Number(x.value)]));
  return localize(`=DATE(${p.year}¦${p.month}¦${p.day})+TIME(${p.hour % 24}¦${p.minute}¦${p.second})`, sep);
}

// Lignes à ajouter pour une commande (une par article maillot)
function orderRows(order, discordLabel = '', sep = ',') {
  return order.items.map(item => [
    parisDateFormula(order.createdAt, sep), text(order.ref), text(order.name.last), text(order.name.first), text(order.email), text(order.phone),
    text(order.address.line), text(order.address.postalCode), text(order.address.city), text(order.address.country),
    text(item.size), text(item.flocageName), text(item.flocageNumber), item.quantity, item.amountCents / 100,
    STATUS_LABEL.paid, text(discordLabel), order.sessionId,
  ]);
}

// ── Onglet Stats ───────────────────────────────────────────────────────────────
const src = `${ORDERS}!A2:${LAST_COL}`;
const notRefunded = `${COL.Statut} != '${REFUNDED}'`;
// Les virgules à l'intérieur de la requête (entre guillemets) restent des virgules dans toutes les langues.
// IFERROR : tant qu'il n'y a aucune commande, QUERY ne sait pas que N et O sont numériques (sum en erreur)
const q = (select, label) => `=IFERROR(QUERY(${src}¦ "select ${select} where A is not null and ${notRefunded} ${label}"¦ 0)¦ "")`;
const C = COL;
const STATS_CELLS = [
  ['A1', [['Ventes par jour']]],
  ['A2', [[q(`toDate(A), sum(${C['Quantité']}), sum(${C['Montant (€)']})`,
    `group by toDate(A) order by toDate(A) label toDate(A) 'Jour', sum(${C['Quantité']}) 'Maillots', sum(${C['Montant (€)']}) 'CA (€)'`)]]],
  ['D2', [['CA cumulé (€)'], ['=SCAN(0¦ C3:C¦ LAMBDA(acc¦ x¦ IF(x=""¦ ¦ acc + x)))']]],
  ['F1', [['Par taille']]],
  ['F2', [[q(`${C.Taille}, sum(${C['Quantité']})`, `group by ${C.Taille} label ${C.Taille} 'Taille', sum(${C['Quantité']}) 'Maillots'`)]]],
  ['I1', [['Par pays']]],
  ['I2', [[q(`${C.Pays}, sum(${C['Quantité']})`, `group by ${C.Pays} label ${C.Pays} 'Pays', sum(${C['Quantité']}) 'Maillots'`)]]],
  ['L1', [['Totaux']]],
  ['L2', [
    ['Maillots vendus', `=SUMIF(${ORDERS}!${C.Statut}2:${C.Statut}¦ "<>${REFUNDED}"¦ ${ORDERS}!${C['Quantité']}2:${C['Quantité']})`],
    ["Chiffre d'affaires (€)", `=SUMIF(${ORDERS}!${C.Statut}2:${C.Statut}¦ "<>${REFUNDED}"¦ ${ORDERS}!${C['Montant (€)']}2:${C['Montant (€)']})`],
    // ROWS(UNIQUE()) plutôt que COUNTUNIQUE, qui compte 1 pour le #N/A d'un FILTER vide
    ['Commandes', `=IFERROR(ROWS(UNIQUE(FILTER(${ORDERS}!B2:B¦ ${ORDERS}!B2:B<>""¦ ${ORDERS}!${C.Statut}2:${C.Statut}<>"${REFUNDED}")))¦ 0)`],
  ]],
];
// Cellules de Stats avec le séparateur de la langue du classeur
const statsCells = sep => STATS_CELLS.map(([cell, rows]) => [cell, rows.map(r => r.map(v => localize(v, sep)))]);

const grid = (sheetId, c0, c1) => ({ sources: [{ sheetId, startRowIndex: 1, endRowIndex: 1000, startColumnIndex: c0, endColumnIndex: c1 }] });
const at = (sheetId, row, col) => ({ overlayPosition: { anchorCell: { sheetId, rowIndex: row, columnIndex: col }, widthPixels: 560, heightPixels: 320 } });
const basic = (title, type, sheetId, domainCol, seriesCol, pos) => ({ addChart: { chart: { spec: { title, basicChart: {
  chartType: type, legendPosition: 'NO_LEGEND', headerCount: 1,
  domains: [{ domain: { sourceRange: grid(sheetId, domainCol, domainCol + 1) } }],
  series: [{ series: { sourceRange: grid(sheetId, seriesCol, seriesCol + 1) }, targetAxis: 'LEFT_AXIS' }],
} }, position: pos } } });
const pie = (title, sheetId, domainCol, pos) => ({ addChart: { chart: { spec: { title, pieChart: {
  legendPosition: 'RIGHT_LEGEND',
  domain: { sourceRange: grid(sheetId, domainCol, domainCol + 1) },
  series: { sourceRange: grid(sheetId, domainCol + 1, domainCol + 2) },
} }, position: pos } } });

function chartRequests(sheetId) {
  return [
    basic('Maillots vendus par jour', 'COLUMN', sheetId, 0, 1, at(sheetId, 6, 14)),
    basic("Chiffre d'affaires cumulé (€)", 'LINE', sheetId, 0, 3, at(sheetId, 23, 14)),
    pie('Répartition par taille', sheetId, 5, at(sheetId, 40, 14)),
    pie('Répartition par pays', sheetId, 8, at(sheetId, 57, 14)),
  ];
}

// ── Service ────────────────────────────────────────────────────────────────────
function createJerseySheet({ sheets }) {
  let layoutReady = null;
  let sep = ',';

  async function setupLayout() {
    sep = separatorFor(await sheets.locale?.().catch(() => null));
    let tabs = await sheets.sheets();
    const missing = [ORDERS, STATS].filter(t => !tabs.some(s => s.title === t));
    if (missing.length) {
      await sheets.batchUpdate(missing.map(title => ({ addSheet: { properties: { title } } })));
      tabs = await sheets.sheets();
    }
    const ordersTab = tabs.find(s => s.title === ORDERS);
    if (missing.includes(ORDERS)) {
      await sheets.setValues(`${ORDERS}!A1:${LAST_COL}1`, [COLUMNS]);
      await sheets.batchUpdate([
        { updateSheetProperties: { properties: { sheetId: ordersTab.sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
        { repeatCell: { range: { sheetId: ordersTab.sheetId, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: 'userEnteredFormat.textFormat.bold' } },
        { repeatCell: { range: { sheetId: ordersTab.sheetId, startRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 }, cell: { userEnteredFormat: { numberFormat: { type: 'DATE_TIME', pattern: 'dd/mm/yyyy hh:mm' } } }, fields: 'userEnteredFormat.numberFormat' } },
      ]);
    }
    // Formules réécrites à chaque démarrage (corrige un onglet créé avec un mauvais séparateur) ;
    // mise en forme et graphiques seulement à la création de l'onglet
    const statsTab = tabs.find(s => s.title === STATS);
    for (const [cell, values] of statsCells(sep)) await sheets.setValues(`${STATS}!${cell}`, values);
    if (missing.includes(STATS)) {
      await sheets.batchUpdate([
        { repeatCell: { range: { sheetId: statsTab.sheetId, startRowIndex: 2, startColumnIndex: 0, endColumnIndex: 1 }, cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'dd/mm/yyyy' } } }, fields: 'userEnteredFormat.numberFormat' } },
        ...chartRequests(statsTab.sheetId),
      ]);
    }
  }

  // Mise en place une seule fois par démarrage (réessayée si elle a échoué)
  function ensureLayout() {
    layoutReady ||= setupLayout().catch(e => { layoutReady = null; throw e; });
    return layoutReady;
  }

  return {
    ensureLayout,
    async appendOrder(order, discordLabel) {
      await ensureLayout();
      if (order.items.length) await sheets.append(`${ORDERS}!A:${LAST_COL}`, orderRows(order, discordLabel, sep));
    },
    // Change le statut de toutes les lignes d'une session Stripe
    async setStatus(sessionId, status) {
      await ensureLayout();
      const ids = await sheets.getValues(`${ORDERS}!${LAST_COL}2:${LAST_COL}`);
      const label = STATUS_LABEL[status] || status;
      const rows = ids.map((r, i) => (r[0] === sessionId ? i + 2 : null)).filter(Boolean);
      for (const row of rows) await sheets.setValues(`${ORDERS}!${COL.Statut}${row}`, [[label]]);
      return rows.length;
    },
  };
}

module.exports = { createJerseySheet, orderRows, parisDateFormula, separatorFor, COLUMNS, STATUS_LABEL };
