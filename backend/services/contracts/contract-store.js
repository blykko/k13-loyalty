'use strict';
/**
 * Contrats : on ne garde QUE le nom, la date de début, la date de fin et le lien du message Discord.
 * Ni rémunération, ni clauses, ni texte du contrat : le document reste uniquement dans le salon privé.
 *
 *  contracts   person, start_date, end_date (YYYY-MM-DD ou NULL si à saisir), message_id, message_url,
 *              status ('active' | 'archived'), reminders (étapes déjà envoyées, ex. « 60,30 »), asked (date demandée au staff)
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS contracts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    person TEXT NOT NULL,
    start_date TEXT,
    end_date TEXT,
    message_id TEXT UNIQUE,
    message_url TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    reminders TEXT NOT NULL DEFAULT '',
    asked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`;

const FIELDS = new Set(['person', 'start_date', 'end_date', 'message_url', 'status', 'reminders', 'asked']);

function createContractStore({ dbGet, dbAll, dbRun }) {
  const get = id => dbGet('SELECT * FROM contracts WHERE id=?', [id]) || null;
  return {
    get,
    byMessage: messageId => dbGet('SELECT * FROM contracts WHERE message_id=?', [messageId]) || null,
    list: ({ archived = false } = {}) => dbAll(`SELECT * FROM contracts WHERE status${archived ? "='archived'" : "='active'"}
      ORDER BY end_date IS NULL DESC, end_date, person`),
    add({ person, start_date = null, end_date = null, message_id = null, message_url = null }) {
      const { lastInsertRowid } = dbRun('INSERT INTO contracts (person,start_date,end_date,message_id,message_url) VALUES (?,?,?,?,?)',
        [person, start_date, end_date, message_id, message_url]);
      return get(lastInsertRowid);
    },
    update(id, fields) {
      const keys = Object.keys(fields).filter(k => FIELDS.has(k));
      if (keys.length) dbRun(`UPDATE contracts SET ${keys.map(k => `${k}=?`).join(',')} WHERE id=?`, [...keys.map(k => fields[k]), id]);
      return get(id);
    },
  };
}

module.exports = { SCHEMA, createContractStore };
