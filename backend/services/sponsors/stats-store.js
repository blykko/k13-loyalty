'use strict';
/**
 * Historique des statistiques (une valeur par jour et par indicateur), sponsors, codes promo et rapports.
 *  stats_daily      snapshot quotidien : (date, indicateur) → valeur
 *  twitch_samples   nombre de viewers relevé toutes les 10 min pendant les lives (heures regardées, pic)
 *  sponsors         liste éditable dans l'admin (nom, logo, code promo)
 *  sponsor_promo    utilisations du code promo transmises par le sponsor (saisie manuelle, par mois)
 *  sponsor_reports  rapports générés (fichiers privés sur le VPS)
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS stats_daily (
    date TEXT NOT NULL,
    metric TEXT NOT NULL,
    value REAL NOT NULL,
    source TEXT NOT NULL DEFAULT 'auto',
    PRIMARY KEY (date, metric)
  );
  CREATE TABLE IF NOT EXISTS twitch_samples (ts INTEGER PRIMARY KEY, viewers INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sponsors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    logo TEXT,
    promo_code TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sponsor_promo (
    sponsor_id INTEGER NOT NULL,
    month TEXT NOT NULL,
    uses INTEGER NOT NULL DEFAULT 0,
    revenue_cents INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (sponsor_id, month)
  );
  CREATE TABLE IF NOT EXISTS sponsor_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sponsor_id INTEGER NOT NULL,
    month TEXT NOT NULL,
    pdf TEXT NOT NULL,
    html TEXT NOT NULL,
    posted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`;

function createStatsStore({ dbGet, dbAll, dbRun }) {
  const sponsor = id => dbGet('SELECT * FROM sponsors WHERE id=?', [id]) || null;
  return {
    // ── Statistiques ──
    // Une valeur saisie à la main n'est jamais écrasée par la collecte automatique
    setStat(date, metric, value, source = 'auto') {
      if (!Number.isFinite(value)) return;
      if (source === 'auto') dbRun(`INSERT INTO stats_daily (date,metric,value,source) VALUES (?,?,?,'auto')
        ON CONFLICT(date,metric) DO UPDATE SET value=excluded.value WHERE stats_daily.source='auto'`, [date, metric, value]);
      else dbRun('INSERT OR REPLACE INTO stats_daily (date,metric,value,source) VALUES (?,?,?,?)', [date, metric, value, source]);
    },
    // Seules les saisies manuelles se suppriment (les relevés automatiques restent)
    removeStat: (date, metric) => dbRun("DELETE FROM stats_daily WHERE date=? AND metric=? AND source='manual'", [date, metric]).changes > 0,
    statsBetween: (from, to) => dbAll('SELECT date, metric, value, source FROM stats_daily WHERE date BETWEEN ? AND ? ORDER BY date', [from, to]),
    hasDay: date => !!dbGet('SELECT 1 AS x FROM stats_daily WHERE date=? AND source=\'auto\' LIMIT 1', [date]),
    manualStats: () => dbAll('SELECT * FROM stats_daily WHERE source=\'manual\' ORDER BY date DESC LIMIT 200'),

    // ── Twitch (relevés pendant les lives) ──
    addSample: (ts, viewers) => dbRun('INSERT OR REPLACE INTO twitch_samples (ts, viewers) VALUES (?,?)', [ts, viewers]),
    samplesBetween: (fromTs, toTs) => dbAll('SELECT ts, viewers FROM twitch_samples WHERE ts>=? AND ts<? ORDER BY ts', [fromTs, toTs]),

    // ── Sponsors ──
    sponsor,
    sponsors: ({ active } = {}) => dbAll(`SELECT * FROM sponsors${active ? ' WHERE active=1' : ''} ORDER BY name`),
    addSponsor({ name, promo_code = '', notes = '', logo = null }) {
      const { lastInsertRowid } = dbRun('INSERT INTO sponsors (name,promo_code,notes,logo) VALUES (?,?,?,?)', [name, promo_code, notes, logo]);
      return sponsor(lastInsertRowid);
    },
    updateSponsor(id, fields) {
      const keys = Object.keys(fields).filter(k => ['name', 'promo_code', 'notes', 'logo', 'active'].includes(k));
      if (keys.length) dbRun(`UPDATE sponsors SET ${keys.map(k => `${k}=?`).join(',')} WHERE id=?`, [...keys.map(k => fields[k]), id]);
      return sponsor(id);
    },
    removeSponsor(id) {
      dbRun('DELETE FROM sponsor_promo WHERE sponsor_id=?', [id]);
      return dbRun('DELETE FROM sponsors WHERE id=?', [id]).changes > 0;
    },
    promo: (sponsorId, month) => dbGet('SELECT * FROM sponsor_promo WHERE sponsor_id=? AND month=?', [sponsorId, month]) || null,
    promoHistory: sponsorId => dbAll('SELECT * FROM sponsor_promo WHERE sponsor_id=? ORDER BY month', [sponsorId]),
    setPromo(sponsorId, month, { uses = 0, revenue_cents = 0, note = '' }) {
      dbRun('INSERT OR REPLACE INTO sponsor_promo (sponsor_id,month,uses,revenue_cents,note) VALUES (?,?,?,?,?)', [sponsorId, month, uses, revenue_cents, note]);
    },

    // ── Rapports ──
    addReport({ sponsorId, month, pdf, html }) {
      const { lastInsertRowid } = dbRun('INSERT INTO sponsor_reports (sponsor_id,month,pdf,html) VALUES (?,?,?,?)', [sponsorId, month, pdf, html]);
      return dbGet('SELECT * FROM sponsor_reports WHERE id=?', [lastInsertRowid]);
    },
    report: id => dbGet('SELECT * FROM sponsor_reports WHERE id=?', [id]) || null,
    reports: () => dbAll('SELECT r.*, s.name AS sponsor_name FROM sponsor_reports r LEFT JOIN sponsors s ON s.id=r.sponsor_id ORDER BY r.id DESC LIMIT 100'),
    reportFor: (sponsorId, month) => dbGet('SELECT * FROM sponsor_reports WHERE sponsor_id=? AND month=? ORDER BY id DESC', [sponsorId, month]) || null,
    markPosted: id => dbRun('UPDATE sponsor_reports SET posted=1 WHERE id=?', [id]),
  };
}

module.exports = { SCHEMA, createStatsStore };
