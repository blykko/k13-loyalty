'use strict';
/**
 * Table studio_posts : une publication du Studio (données, texte choisi, variantes, statut).
 * Statuts : pending (à valider), published, refused.
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS studio_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    data TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    variants TEXT NOT NULL DEFAULT '[]',
    seen TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    image TEXT,
    background TEXT,
    discord_message_id TEXT,
    results TEXT NOT NULL DEFAULT '{}',
    created_by TEXT,
    decided_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`;

const JSON_FIELDS = ['data', 'variants', 'seen', 'results'];
const UPDATABLE = new Set(['kind', 'data', 'caption', 'variants', 'seen', 'status', 'image', 'background', 'discord_message_id', 'results', 'decided_by']);

const parse = row => row && Object.fromEntries(Object.entries(row).map(([k, v]) => [k, JSON_FIELDS.includes(k) ? JSON.parse(v || 'null') : v]));
const serialize = (k, v) => (JSON_FIELDS.includes(k) ? JSON.stringify(v) : v);

function createPostStore({ dbGet, dbAll, dbRun }) {
  const byId = id => parse(dbGet('SELECT * FROM studio_posts WHERE id=?', [id]));
  return {
    byId,
    create({ kind, data, caption, variants, seen, createdBy }) {
      const { lastInsertRowid } = dbRun(
        'INSERT INTO studio_posts (kind,data,caption,variants,seen,created_by) VALUES (?,?,?,?,?,?)',
        [kind, JSON.stringify(data), caption, JSON.stringify(variants), JSON.stringify(seen), createdBy || null]);
      return byId(lastInsertRowid);
    },
    update(id, fields) {
      const keys = Object.keys(fields).filter(k => UPDATABLE.has(k));
      if (keys.length) {
        dbRun(`UPDATE studio_posts SET ${keys.map(k => `${k}=?`).join(',')}, updated_at=datetime('now') WHERE id=?`,
          [...keys.map(k => serialize(k, fields[k])), id]);
      }
      return byId(id);
    },
    list({ status, limit = 100 } = {}) {
      const rows = status
        ? dbAll('SELECT * FROM studio_posts WHERE status=? ORDER BY id DESC LIMIT ?', [status, limit])
        : dbAll('SELECT * FROM studio_posts ORDER BY id DESC LIMIT ?', [limit]);
      return rows.map(parse);
    },
  };
}

module.exports = { SCHEMA, createPostStore };
