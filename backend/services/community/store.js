'use strict';
/**
 * Données du module Communauté (ancien accueil_bot fusionné) :
 *  - member_activity : messages et vocal par jour pour TOUS les membres du serveur (inscrits ou non sur le site)
 *  - member_events   : arrivées et départs (ancienneté au départ, invitant, parcours choisi, grinder ou non)
 *  - grind_tickets   : tickets / candidatures grind (création, première réponse du staff, fermeture)
 *  - grind_applications, pronos, prono_votes, welcome_quests, member_nudges
 * Réglages et textes modifiables : table app_settings (clés community_settings / community_texts).
 */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS member_activity (
  discord_id TEXT NOT NULL, date TEXT NOT NULL,
  messages INTEGER NOT NULL DEFAULT 0, vocal_seconds INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (discord_id, date)
);
CREATE INDEX IF NOT EXISTS ix_member_activity_date ON member_activity(date);
CREATE TABLE IF NOT EXISTS member_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  discord_id TEXT NOT NULL, type TEXT NOT NULL,          -- 'join' | 'leave'
  at TEXT NOT NULL,                                       -- ISO UTC
  joined_at TEXT, account_created TEXT, inviter_id TEXT, invite_code TEXT,
  tenure_seconds INTEGER, was_grinder INTEGER NOT NULL DEFAULT 0, path TEXT
);
CREATE INDEX IF NOT EXISTS ix_member_events ON member_events(type, at);
CREATE INDEX IF NOT EXISTS ix_member_events_user ON member_events(discord_id, at);
CREATE TABLE IF NOT EXISTS grind_tickets (
  channel_id TEXT PRIMARY KEY, category TEXT, opener_id TEXT,
  created_at TEXT NOT NULL, first_staff_at TEXT, closed_at TEXT, reminded_at TEXT
);
CREATE TABLE IF NOT EXISTS grind_applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  discord_id TEXT NOT NULL, game TEXT NOT NULL, lang TEXT NOT NULL DEFAULT 'fr',
  epic TEXT, tracker TEXT, level TEXT, dispo TEXT, motivation TEXT,
  tag_ok INTEGER, channel_id TEXT, review_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',                 -- pending | accepted | refused | cancelled
  decided_by TEXT, reason TEXT, created_at TEXT NOT NULL, decided_at TEXT, waived INTEGER NOT NULL DEFAULT 0, ticket_message_id TEXT,
  code_ok INTEGER, code_by TEXT, code_note TEXT
);
CREATE INDEX IF NOT EXISTS ix_grind_app_user ON grind_applications(discord_id, created_at);
CREATE TABLE IF NOT EXISTS grind_tiers (
  discord_id TEXT NOT NULL, game TEXT NOT NULL, tier INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT, proposed_tier INTEGER, proposed_at TEXT, proposal_message_id TEXT, alerted_at TEXT,
  PRIMARY KEY (discord_id, game)
);
CREATE TABLE IF NOT EXISTS grind_weeks (
  discord_id TEXT NOT NULL, game TEXT NOT NULL, week TEXT NOT NULL,  -- week = lundi (AAAA-MM-JJ, heure de Paris)
  score INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0, at TEXT,
  PRIMARY KEY (discord_id, game, week)
);
CREATE TABLE IF NOT EXISTS welcome_quests (
  discord_id TEXT PRIMARY KEY, joined_at TEXT NOT NULL, path TEXT,
  said_hello INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT, rewarded_at TEXT, message_id TEXT, channel_id TEXT,
  lang TEXT, games TEXT, tag_ok INTEGER NOT NULL DEFAULT 0, applied INTEGER NOT NULL DEFAULT 0,
  rules_ok INTEGER NOT NULL DEFAULT 0, interests TEXT
);
CREATE TABLE IF NOT EXISTS pronos (
  id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER, cup TEXT NOT NULL,
  starts_at TEXT NOT NULL, channel_id TEXT, message_id TEXT,
  status TEXT NOT NULL DEFAULT 'open',                    -- open | closed | resolved | cancelled
  answer TEXT, best_place INTEGER, created_at TEXT NOT NULL, resolved_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_pronos_event ON pronos(event_id);
CREATE TABLE IF NOT EXISTS prono_votes (
  prono_id INTEGER NOT NULL, discord_id TEXT NOT NULL, choice TEXT NOT NULL, at TEXT NOT NULL,
  rewarded INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (prono_id, discord_id)
);
CREATE TABLE IF NOT EXISTS member_nudges (
  discord_id TEXT NOT NULL, kind TEXT NOT NULL, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_member_nudges ON member_nudges(discord_id, kind, at);
`;

function createCommunityStore({ dbGet, dbAll, dbRun }) {
  const getKV = key => { try { return JSON.parse(dbGet('SELECT value FROM app_settings WHERE key=?', [key])?.value || 'null'); } catch { return null; } };
  const setKV = (key, value) => dbRun('INSERT INTO app_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [key, JSON.stringify(value)]);

  return {
    getKV, setKV,

    // ── Activité ────────────────────────────────────────────────────────────
    addActivity(discordId, date, { messages = 0, vocal = 0 }) {
      if (!discordId || (!messages && !vocal)) return;
      dbRun(`INSERT INTO member_activity (discord_id,date,messages,vocal_seconds) VALUES (?,?,?,?)
             ON CONFLICT(discord_id,date) DO UPDATE SET messages=messages+excluded.messages, vocal_seconds=vocal_seconds+excluded.vocal_seconds`,
      [discordId, date, messages, vocal]);
    },
    // Totaux par membre entre deux dates incluses (AAAA-MM-JJ), pour une liste d'IDs (ou tous si null)
    activityBetween(from, to, ids = null) {
      const rows = dbAll(`SELECT discord_id, SUM(messages) AS messages, SUM(vocal_seconds) AS vocal, MAX(date) AS last
        FROM member_activity WHERE date>=? AND date<=? GROUP BY discord_id`, [from, to]);
      const map = new Map(rows.map(r => [r.discord_id, r]));
      if (!ids) return map;
      return new Map(ids.map(id => [id, map.get(id) || { discord_id: id, messages: 0, vocal: 0, last: null }]));
    },
    lastActive(discordId) {
      return dbGet('SELECT MAX(date) AS d FROM member_activity WHERE discord_id=? AND (messages>0 OR vocal_seconds>0)', [discordId])?.d || null;
    },
    activeMembersBetween(from, to) {
      return dbGet('SELECT COUNT(DISTINCT discord_id) AS c FROM member_activity WHERE date>=? AND date<=?', [from, to])?.c || 0;
    },
    dailyTotals(from, to) {
      return dbAll(`SELECT date, SUM(messages) AS messages, SUM(vocal_seconds) AS vocal, COUNT(DISTINCT discord_id) AS members
        FROM member_activity WHERE date>=? AND date<=? GROUP BY date ORDER BY date`, [from, to]);
    },

    // ── Arrivées / départs ──────────────────────────────────────────────────
    addEvent(e) {
      dbRun(`INSERT INTO member_events (discord_id,type,at,joined_at,account_created,inviter_id,invite_code,tenure_seconds,was_grinder,path)
             VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [e.discord_id, e.type, e.at, e.joined_at || null, e.account_created || null, e.inviter_id || null, e.invite_code || null,
        e.tenure_seconds ?? null, e.was_grinder ? 1 : 0, e.path || null]);
    },
    lastJoin(discordId) {
      return dbGet("SELECT * FROM member_events WHERE discord_id=? AND type='join' ORDER BY at DESC, id DESC LIMIT 1", [discordId]);
    },
    eventsBetween(fromIso, toIso, type = null) {
      return dbAll(`SELECT * FROM member_events WHERE at>=? AND at<? ${type ? 'AND type=?' : ''} ORDER BY at`,
        type ? [fromIso, toIso, type] : [fromIso, toIso]);
    },
    setJoinPath(discordId, pathName) {
      const j = dbGet("SELECT id FROM member_events WHERE discord_id=? AND type='join' ORDER BY at DESC, id DESC LIMIT 1", [discordId]);
      if (j) dbRun('UPDATE member_events SET path=? WHERE id=?', [pathName, j.id]);
    },

    // ── Tickets grind ───────────────────────────────────────────────────────
    addTicket({ channel_id, category, opener_id = null, created_at }) {
      dbRun('INSERT OR IGNORE INTO grind_tickets (channel_id,category,opener_id,created_at) VALUES (?,?,?,?)', [channel_id, category, opener_id, created_at]);
    },
    ticket(channelId) { return dbGet('SELECT * FROM grind_tickets WHERE channel_id=?', [channelId]); },
    setTicket(channelId, fields) {
      const keys = Object.keys(fields).filter(k => ['first_staff_at', 'closed_at', 'reminded_at', 'opener_id'].includes(k));
      if (keys.length) dbRun(`UPDATE grind_tickets SET ${keys.map(k => `${k}=?`).join(',')} WHERE channel_id=?`, [...keys.map(k => fields[k]), channelId]);
    },
    openTickets() { return dbAll('SELECT * FROM grind_tickets WHERE closed_at IS NULL ORDER BY created_at'); },
    ticketsBetween(fromIso, toIso) { return dbAll('SELECT * FROM grind_tickets WHERE created_at>=? AND created_at<?', [fromIso, toIso]); },

    // ── Candidatures grinder ────────────────────────────────────────────────
    addApplication(a) {
      return dbRun(`INSERT INTO grind_applications (discord_id,game,lang,epic,tracker,level,dispo,motivation,tag_ok,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`, [a.discord_id, a.game, a.lang || 'fr', a.epic || null, a.tracker || null, a.level || null,
        a.dispo || null, a.motivation || null, a.tag_ok == null ? null : (a.tag_ok ? 1 : 0), a.created_at]).lastInsertRowid;
    },
    application(id) { return dbGet('SELECT * FROM grind_applications WHERE id=?', [id]); },
    applicationByChannel(channelId) { return dbGet('SELECT * FROM grind_applications WHERE channel_id=? ORDER BY id DESC LIMIT 1', [channelId]); },
    pendingApplicationOf(discordId) { return dbGet("SELECT * FROM grind_applications WHERE discord_id=? AND status='pending' ORDER BY id DESC LIMIT 1", [discordId]); },
    // Dernier refus pour ce jeu (délai levé ou non) : seul le plus récent compte
    lastRefusalOf(discordId, game = null) {
      return game ? dbGet("SELECT * FROM grind_applications WHERE discord_id=? AND game=? AND status='refused' ORDER BY decided_at DESC, id DESC LIMIT 1", [discordId, game])
        : dbGet("SELECT * FROM grind_applications WHERE discord_id=? AND status='refused' ORDER BY decided_at DESC, id DESC LIMIT 1", [discordId]);
    },
    setApplication(id, fields) {
      const ok = ['channel_id', 'review_message_id', 'status', 'decided_by', 'reason', 'decided_at', 'tag_ok', 'waived', 'ticket_message_id', 'code_ok', 'code_by', 'code_note'];
      const keys = Object.keys(fields).filter(k => ok.includes(k));
      if (keys.length) dbRun(`UPDATE grind_applications SET ${keys.map(k => `${k}=?`).join(',')} WHERE id=?`, [...keys.map(k => fields[k]), id]);
    },
    applications({ status = null, limit = 100 } = {}) {
      return status ? dbAll('SELECT * FROM grind_applications WHERE status=? ORDER BY id DESC LIMIT ?', [status, limit])
        : dbAll('SELECT * FROM grind_applications ORDER BY id DESC LIMIT ?', [limit]);
    },

    // ── Paliers grinders ────────────────────────────────────────────────────
    tierOf(discordId, game) { return dbGet('SELECT * FROM grind_tiers WHERE discord_id=? AND game=?', [discordId, game]); },
    upsertTier(discordId, game, fields) {
      dbRun('INSERT OR IGNORE INTO grind_tiers (discord_id,game,tier) VALUES (?,?,0)', [discordId, game]);
      const ok = ['tier', 'updated_at', 'proposed_tier', 'proposed_at', 'proposal_message_id', 'alerted_at'];
      const keys = Object.keys(fields).filter(k => ok.includes(k));
      if (keys.length) dbRun(`UPDATE grind_tiers SET ${keys.map(k => `${k}=?`).join(',')} WHERE discord_id=? AND game=?`, [...keys.map(k => fields[k]), discordId, game]);
    },

    // ── Semaines validées des grinders (série, points) ──────────────────────
    weekDone(discordId, game, week) { return dbGet('SELECT * FROM grind_weeks WHERE discord_id=? AND game=? AND week=?', [discordId, game, week]); },
    addWeek(discordId, game, week, score, points, at) {
      dbRun('INSERT OR IGNORE INTO grind_weeks (discord_id,game,week,score,points,at) VALUES (?,?,?,?,?,?)', [discordId, game, week, score, points, at]);
    },
    weeksOf(discordId, game) { return dbAll('SELECT * FROM grind_weeks WHERE discord_id=? AND game=? ORDER BY week DESC', [discordId, game]); },

    // ── Quête d'arrivée ─────────────────────────────────────────────────────
    quest(discordId) { return dbGet('SELECT * FROM welcome_quests WHERE discord_id=?', [discordId]); },
    startQuest(discordId, joinedAt) {
      dbRun(`INSERT INTO welcome_quests (discord_id,joined_at) VALUES (?,?)
             ON CONFLICT(discord_id) DO UPDATE SET joined_at=excluded.joined_at, path=NULL, said_hello=0, active=0, completed_at=NULL, message_id=NULL, channel_id=NULL,
               lang=NULL, games=NULL, tag_ok=0, applied=0, rules_ok=0, interests=NULL
             WHERE welcome_quests.rewarded_at IS NULL`, [discordId, joinedAt]);
    },
    setQuest(discordId, fields) {
      const ok = ['path', 'said_hello', 'active', 'completed_at', 'rewarded_at', 'message_id', 'channel_id', 'lang', 'games', 'tag_ok', 'applied', 'rules_ok', 'interests'];
      const keys = Object.keys(fields).filter(k => ok.includes(k));
      if (keys.length) dbRun(`UPDATE welcome_quests SET ${keys.map(k => `${k}=?`).join(',')} WHERE discord_id=?`, [...keys.map(k => fields[k]), discordId]);
    },
    questsWithoutThreadBefore(iso) { return dbAll('SELECT * FROM welcome_quests WHERE message_id IS NULL AND joined_at<?', [iso]); },
    questsWithMessageBefore(iso) { return dbAll('SELECT * FROM welcome_quests WHERE message_id IS NOT NULL AND joined_at<?', [iso]); },
    questsBetween(fromIso, toIso) { return dbAll('SELECT * FROM welcome_quests WHERE joined_at>=? AND joined_at<?', [fromIso, toIso]); },

    // ── Pronos ──────────────────────────────────────────────────────────────
    addProno(p) {
      return dbRun('INSERT OR IGNORE INTO pronos (event_id,cup,starts_at,channel_id,created_at) VALUES (?,?,?,?,?)',
        [p.event_id ?? null, p.cup, p.starts_at, p.channel_id || null, p.created_at]).lastInsertRowid;
    },
    prono(id) { return dbGet('SELECT * FROM pronos WHERE id=?', [id]); },
    pronoForEvent(eventId) { return dbGet('SELECT * FROM pronos WHERE event_id=?', [eventId]); },
    pronos(status = null) { return status ? dbAll('SELECT * FROM pronos WHERE status=? ORDER BY starts_at', [status]) : dbAll('SELECT * FROM pronos ORDER BY starts_at DESC LIMIT 50'); },
    setProno(id, fields) {
      const ok = ['message_id', 'status', 'answer', 'best_place', 'resolved_at', 'channel_id'];
      const keys = Object.keys(fields).filter(k => ok.includes(k));
      if (keys.length) dbRun(`UPDATE pronos SET ${keys.map(k => `${k}=?`).join(',')} WHERE id=?`, [...keys.map(k => fields[k]), id]);
    },
    vote(pronoId, discordId, choice, at) {
      dbRun(`INSERT INTO prono_votes (prono_id,discord_id,choice,at) VALUES (?,?,?,?)
             ON CONFLICT(prono_id,discord_id) DO UPDATE SET choice=excluded.choice, at=excluded.at`, [pronoId, discordId, choice, at]);
    },
    votes(pronoId) { return dbAll('SELECT * FROM prono_votes WHERE prono_id=?', [pronoId]); },
    markVoteRewarded(pronoId, discordId) { dbRun('UPDATE prono_votes SET rewarded=1 WHERE prono_id=? AND discord_id=?', [pronoId, discordId]); },

    // ── Relances ────────────────────────────────────────────────────────────
    addNudge(discordId, kind, at) { dbRun('INSERT INTO member_nudges (discord_id,kind,at) VALUES (?,?,?)', [discordId, kind, at]); },
    lastNudge(discordId, kind) { return dbGet('SELECT MAX(at) AS at FROM member_nudges WHERE discord_id=? AND kind=?', [discordId, kind])?.at || null; },
    nudgesSince(kind, iso) { return dbGet('SELECT COUNT(*) AS c FROM member_nudges WHERE kind=? AND at>=?', [kind, iso])?.c || 0; },
  };
}

module.exports = { SCHEMA, createCommunityStore };
