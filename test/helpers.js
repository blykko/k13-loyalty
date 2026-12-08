'use strict';
/**
 * Outils communs aux tests : base sql.js en mémoire et faux objets Stripe.
 */
const initSqlJs = require('sql.js');
const { SCHEMA } = require('../backend/services/jerseys/order-store');

async function memoryDb() {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT, discord_id TEXT,
    discord_username TEXT, email TEXT, points INTEGER NOT NULL DEFAULT 0);`);
  db.exec(SCHEMA);
  const rows = (sql, p) => {
    const r = db.exec(sql, p);
    return r.length ? r[0].values.map(v => Object.fromEntries(r[0].columns.map((c, i) => [c, v[i]]))) : [];
  };
  return {
    dbGet: (sql, p = []) => rows(sql, p)[0],
    dbAll: (sql, p = []) => rows(sql, p),
    dbRun(sql, p = []) {
      db.run(sql, p);
      const [[id, ch]] = db.exec('SELECT last_insert_rowid(), changes()')[0].values;
      return { lastInsertRowid: id, changes: ch };
    },
  };
}

// Session Stripe Checkout payée (format API 2025 : collected_information)
function stripeSession(over = {}) {
  return {
    id: 'cs_test_123', object: 'checkout.session', created: 1767225600, // 01/01/2026 00:00 UTC
    payment_status: 'paid', payment_intent: 'pi_123', client_reference_id: 'K13-0042',
    amount_total: 8999, currency: 'eur', metadata: { commande: 'K13-0042', relais: '' },
    customer_details: { email: 'Jean.Dupont@Example.com', phone: '+33612345678', name: 'Jean Dupont', address: { country: 'FR' } },
    collected_information: { shipping_details: { name: 'Jean De La Fontaine', address: { line1: '1 rue des Lilas', line2: 'Bât. B', postal_code: '34000', city: 'Montpellier', country: 'FR' } } },
    custom_fields: [{ key: 'discord', type: 'text', text: { value: '@Blykko' } }],
    ...over,
  };
}

function lineItem({ name = 'Maillot K13 2027', quantity = 1, amount = 7999, metadata, description } = {}) {
  return {
    quantity, amount_total: amount, description: name,
    price: { product: { name, description, metadata: metadata ?? { k13_id: 'maillot-2027', k13_type: 'maillot', taille: 'M', flocage_nom: 'BLYKKO', flocage_num: '7' } } },
  };
}

module.exports = { memoryDb, stripeSession, lineItem };
