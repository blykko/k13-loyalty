'use strict';
/**
 * Registre comptable local (source de vérité ; le Google Sheet en est le miroir).
 *
 *  compta_entries  une ligne par opération : date (jour de Paris), kind ('recette' | 'depense' | 'virement'),
 *                  catégorie, libellé, montants en centimes (brut, frais, net ; une dépense est positive),
 *                  source ('stripe' | 'manuel'), stripe_id (anti-doublon), justificatif (fichier privé)
 *  compta_meta     petites valeurs d'état (dernière synchro Stripe, récap mensuel envoyé)
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS compta_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    kind TEXT NOT NULL,
    category TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    gross_cents INTEGER NOT NULL,
    fee_cents INTEGER NOT NULL DEFAULT 0,
    net_cents INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'manuel',
    stripe_id TEXT UNIQUE,
    receipt TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS compta_meta (key TEXT PRIMARY KEY, value TEXT);
`;

function createLedgerStore({ dbGet, dbAll, dbRun }) {
  const get = id => dbGet('SELECT * FROM compta_entries WHERE id=?', [id]) || null;
  return {
    get,
    add(e) {
      const { lastInsertRowid } = dbRun(`INSERT INTO compta_entries (date,kind,category,label,gross_cents,fee_cents,net_cents,source,stripe_id,receipt,created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [e.date, e.kind, e.category, e.label || '', e.gross_cents, e.fee_cents || 0, e.net_cents, e.source || 'manuel', e.stripe_id || null, e.receipt || null, e.created_by || null]);
      return get(lastInsertRowid);
    },
    hasStripe: id => !!dbGet('SELECT 1 AS x FROM compta_entries WHERE stripe_id=?', [id]),
    remove: id => dbRun('DELETE FROM compta_entries WHERE id=?', [id]).changes > 0,
    between: (from, to) => dbAll('SELECT * FROM compta_entries WHERE date BETWEEN ? AND ? ORDER BY date, id', [from, to]),
    all: () => dbAll('SELECT * FROM compta_entries ORDER BY date, id'),
    recent: (n = 20) => dbAll('SELECT * FROM compta_entries ORDER BY id DESC LIMIT ?', [n]),
    meta: key => dbGet('SELECT value FROM compta_meta WHERE key=?', [key])?.value ?? null,
    setMeta: (key, value) => dbRun('INSERT OR REPLACE INTO compta_meta (key,value) VALUES (?,?)', [key, String(value)]),
  };
}

module.exports = { SCHEMA, createLedgerStore };
