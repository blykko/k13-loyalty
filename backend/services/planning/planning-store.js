'use strict';
/**
 * Tables du planning hebdo :
 *  planning_events  compétitions (importées de Fortnite Tracker) et events perso, une ligne = une carte du visuel
 *  planning_days    jours marqués « DAY OFF » à la main
 *  planning_casts   réponses des casters (yes = je caste, no = pas dispo) ; reminded_at = rappel envoyé
 *  planning_images  banque d'images des cartes (assets K13, joueurs)
 *  planning_weeks   message Discord et post Studio de chaque semaine
 */
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS planning_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    start TEXT,
    end_time TEXT,
    name TEXT NOT NULL,
    line1 TEXT NOT NULL DEFAULT '',
    line2 TEXT NOT NULL DEFAULT '',
    image TEXT,
    source TEXT NOT NULL DEFAULT 'perso',
    created_by TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_planning_events_date ON planning_events(date);
  CREATE TABLE IF NOT EXISTS planning_days (date TEXT PRIMARY KEY, off INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE IF NOT EXISTS planning_casts (
    event_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    status TEXT NOT NULL,
    reminded_at TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (event_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS planning_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS planning_weeks (
    week_start TEXT PRIMARY KEY,
    channel_id TEXT,
    message_id TEXT,
    studio_post_id INTEGER,
    posted_at TEXT
  );
`;

const EVENT_FIELDS = ['date', 'start', 'end_time', 'name', 'line1', 'line2', 'image'];

function createPlanningStore({ dbGet, dbAll, dbRun }) {
  const event = id => dbGet('SELECT * FROM planning_events WHERE id=?', [id]) || null;
  return {
    // ── Compétitions ──
    event,
    eventsBetween: (from, to) => dbAll('SELECT * FROM planning_events WHERE date BETWEEN ? AND ? ORDER BY date, start IS NULL, start, id', [from, to]),
    findEvent: ({ date, start, name }) => dbGet('SELECT * FROM planning_events WHERE date=? AND IFNULL(start,\'\')=IFNULL(?,\'\') AND lower(name)=lower(?)', [date, start || null, name]) || null,
    addEvent(e) {
      const { lastInsertRowid } = dbRun(
        'INSERT INTO planning_events (date,start,end_time,name,line1,line2,image,source,created_by) VALUES (?,?,?,?,?,?,?,?,?)',
        [e.date, e.start || null, e.end_time || null, e.name, e.line1 || '', e.line2 || '', e.image || null, e.source || 'perso', e.created_by || null]);
      return event(lastInsertRowid);
    },
    updateEvent(id, fields) {
      const keys = Object.keys(fields).filter(k => EVENT_FIELDS.includes(k));
      if (keys.length) dbRun(`UPDATE planning_events SET ${keys.map(k => `${k}=?`).join(',')} WHERE id=?`, [...keys.map(k => fields[k] ?? null), id]);
      return event(id);
    },
    removeEvent(id) {
      dbRun('DELETE FROM planning_casts WHERE event_id=?', [id]);
      return dbRun('DELETE FROM planning_events WHERE id=?', [id]).changes > 0;
    },

    importedFrom: from => dbAll("SELECT * FROM planning_events WHERE source='import' AND date>=? ORDER BY date, id", [from]),
    // Réponses des casters reportées sur une autre carte (rounds rassemblés)
    moveCasts(fromId, toId) {
      dbRun('INSERT OR IGNORE INTO planning_casts (event_id,user_id,user_name,status,updated_at) SELECT ?,user_id,user_name,status,updated_at FROM planning_casts WHERE event_id=?', [toId, fromId]);
      dbRun('DELETE FROM planning_casts WHERE event_id=?', [fromId]);
    },

    // ── DAY OFF ──
    offDays: (from, to) => dbAll('SELECT date FROM planning_days WHERE off=1 AND date BETWEEN ? AND ?', [from, to]).map(r => r.date),
    setOff(date, off) {
      if (off) dbRun('INSERT OR REPLACE INTO planning_days (date, off) VALUES (?, 1)', [date]);
      else dbRun('DELETE FROM planning_days WHERE date=?', [date]);
    },

    // ── Casters ──
    casts: eventIds => (eventIds.length ? dbAll(`SELECT * FROM planning_casts WHERE event_id IN (${eventIds.map(() => '?').join(',')}) ORDER BY updated_at`, eventIds) : []),
    setCast(eventId, user, status, at = null) {
      if (!status) return dbRun('DELETE FROM planning_casts WHERE event_id=? AND user_id=?', [eventId, user.id]);
      return dbRun(`INSERT INTO planning_casts (event_id,user_id,user_name,status,updated_at) VALUES (?,?,?,?,IFNULL(?,datetime('now')))
        ON CONFLICT(event_id,user_id) DO UPDATE SET status=excluded.status, user_name=excluded.user_name,
          updated_at=CASE WHEN planning_casts.status=excluded.status THEN planning_casts.updated_at ELSE excluded.updated_at END,
          reminded_at=CASE WHEN planning_casts.status=excluded.status THEN planning_casts.reminded_at ELSE NULL END`,
      [eventId, user.id, user.name, status, at]);
    },

    // « Je caste » pas encore rappelés, sur des compétitions avec une heure de début
    pendingReminders: (from, to) => dbAll(`SELECT c.event_id, c.user_id, c.user_name, c.updated_at, e.date, e.start, e.name
      FROM planning_casts c JOIN planning_events e ON e.id=c.event_id
      WHERE c.status='yes' AND c.reminded_at IS NULL AND e.start IS NOT NULL AND e.date BETWEEN ? AND ?
      ORDER BY e.date, e.start`, [from, to]),
    markReminded: (eventId, userId) => dbRun("UPDATE planning_casts SET reminded_at=datetime('now') WHERE event_id=? AND user_id=?", [eventId, userId]),

    // ── Banque d'images ──
    images: () => dbAll('SELECT * FROM planning_images ORDER BY id'),
    image: id => dbGet('SELECT * FROM planning_images WHERE id=?', [id]) || null,
    addImage(file, label) { const { lastInsertRowid } = dbRun('INSERT INTO planning_images (file,label) VALUES (?,?)', [file, label || '']); return this.image(lastInsertRowid); },
    removeImage(id) {
      const img = this.image(id);
      if (img) { dbRun('DELETE FROM planning_images WHERE id=?', [id]); dbRun('UPDATE planning_events SET image=NULL WHERE image=?', [img.file]); }
      return img;
    },
    imageUsed: file => !!dbGet('SELECT 1 AS x FROM planning_events WHERE image=? UNION SELECT 1 FROM planning_images WHERE file=?', [file, file]),

    // ── Semaines ──
    week: start => dbGet('SELECT * FROM planning_weeks WHERE week_start=?', [start]) || null,
    saveWeek(start, fields) {
      dbRun('INSERT OR IGNORE INTO planning_weeks (week_start) VALUES (?)', [start]);
      const keys = Object.keys(fields).filter(k => ['channel_id', 'message_id', 'studio_post_id', 'posted_at'].includes(k));
      if (keys.length) dbRun(`UPDATE planning_weeks SET ${keys.map(k => `${k}=?`).join(',')} WHERE week_start=?`, [...keys.map(k => fields[k]), start]);
      return this.week(start);
    },
  };
}

module.exports = { SCHEMA, createPlanningStore };
