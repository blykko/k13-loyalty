'use strict';
/**
 * Bibliothèque du Studio :
 *  - affiches par cup (gameday et résultats), envoyées par la com et remplaçables à tout moment.
 *    Une affiche est trouvée par son libellé dans le nom de la cup (« eval » → « Eval Cup », « fncs » → « FNCS Div 1 »).
 *    Mode « complete » : l'affiche est déjà prête (gameday : utilisée telle quelle ; résultats : seuls les joueurs,
 *    la date et la cup sont ajoutés). Mode « clean » : fond vierge, tous les textes sont écrits par le Studio ;
 *  - liste des joueurs et des casters (nom + pseudo X), modifiable dans l'admin ;
 *  - programmation automatique : un gameday et une demande de résultats par compétition du planning.
 */
const { matchByName } = require('../planning/planning-service');

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS studio_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    file TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'complete',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS studio_people (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    handle TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'player',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS studio_auto (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    kind TEXT NOT NULL,
    post_id INTEGER,
    publish_at TEXT,
    status TEXT NOT NULL DEFAULT 'scheduled',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(event_id, kind)
  );
`;

const TEMPLATE_KINDS = { gameday: 'Gameday', result: 'Résultats' };
const MODES = { complete: 'Affiche prête (textes déjà dessus)', clean: 'Fond vierge (le Studio écrit les textes)' };
const ROLES = { player: 'Joueur', caster: 'Caster' };

class LibraryError extends Error {}
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const handleOf = v => str(v, 30).replace(/^@/, '').replace(/[^\w]/g, '');
const same = (a, b) => str(a, 80).toLowerCase() === str(b, 80).toLowerCase();

function createLibrary({ dbGet, dbAll, dbRun, files }) {
  const template = id => dbGet('SELECT * FROM studio_templates WHERE id=?', [id]) || null;
  const person = id => dbGet('SELECT * FROM studio_people WHERE id=?', [id]) || null;
  const people = role => (role
    ? dbAll('SELECT * FROM studio_people WHERE role=? ORDER BY lower(name)', [role])
    : dbAll('SELECT * FROM studio_people ORDER BY role, lower(name)'));
  const autoRow = (eventId, kind) => dbGet('SELECT * FROM studio_auto WHERE event_id=? AND kind=?', [eventId, kind]) || null;

  return {
    TEMPLATE_KINDS, MODES, ROLES,

    // ── Affiches ──
    templates: kind => (kind
      ? dbAll('SELECT * FROM studio_templates WHERE kind=? ORDER BY id DESC', [kind])
      : dbAll('SELECT * FROM studio_templates ORDER BY kind, id DESC')),
    template,
    async addTemplate({ kind, label, mode }, buffer) {
      if (!TEMPLATE_KINDS[kind]) throw new LibraryError('Type d\'affiche inconnu (gameday ou résultats).');
      if (!buffer) throw new LibraryError('Image manquante.');
      const m = MODES[mode] ? mode : 'complete';
      const name = str(label, 60);
      // Même libellé et même type : l'affiche est remplacée (« actualisable »)
      const old = dbAll('SELECT * FROM studio_templates WHERE kind=?', [kind]).filter(t => same(t.label, name));
      const file = await files.saveBackground(`tpl-${kind}`, buffer);
      const { lastInsertRowid } = dbRun('INSERT INTO studio_templates (kind,label,file,mode) VALUES (?,?,?,?)', [kind, name, file, m]);
      for (const t of old) { dbRun('DELETE FROM studio_templates WHERE id=?', [t.id]); await files.remove(t.file).catch(() => {}); }
      return template(lastInsertRowid);
    },
    async removeTemplate(id) {
      const t = template(Number(id));
      if (!t) throw new LibraryError('Affiche introuvable.');
      dbRun('DELETE FROM studio_templates WHERE id=?', [t.id]);
      await files.remove(t.file).catch(() => {});
      return t;
    },
    /**
     * Affiche d'une cup : celle dont le libellé est dans le nom (la plus précise),
     * sinon un fond vierge sans libellé (affiche par défaut), sinon null (fond dessiné par le Studio).
     */
    findTemplate(kind, cupName) {
      const list = dbAll('SELECT * FROM studio_templates WHERE kind=? ORDER BY id DESC', [kind]);
      return matchByName(cupName, list.filter(t => t.label)) || list.find(t => !t.label) || null;
    },
    readTemplate: t => files.read(t.file),
    templateUrl: t => `/uploads/${t.file}`,

    // ── Joueurs et casters ──
    people,
    addPerson({ name, handle, role }) {
      const n = str(name, 40);
      if (!n) throw new LibraryError('Nom manquant.');
      const { lastInsertRowid } = dbRun('INSERT INTO studio_people (name,handle,role) VALUES (?,?,?)', [n, handleOf(handle), ROLES[role] ? role : 'player']);
      return person(lastInsertRowid);
    },
    updatePerson(id, { name, handle, role }) {
      const p = person(Number(id));
      if (!p) throw new LibraryError('Personne introuvable.');
      dbRun('UPDATE studio_people SET name=?, handle=?, role=? WHERE id=?',
        [str(name ?? p.name, 40) || p.name, handle === undefined ? p.handle : handleOf(handle), ROLES[role] ? role : p.role, p.id]);
      return person(p.id);
    },
    removePerson(id) {
      const p = person(Number(id));
      if (!p) throw new LibraryError('Personne introuvable.');
      dbRun('DELETE FROM studio_people WHERE id=?', [p.id]);
      return p;
    },
    /** Pseudo X d'une personne d'après son nom (ou son pseudo), sinon null */
    handleFor(name, role) {
      const p = people(role).find(x => same(x.name, name) || (x.handle && same(x.handle, String(name).replace(/^@/, ''))));
      return p ? (p.handle || null) : null;
    },

    // ── Programmation automatique ──
    auto: autoRow,
    addAuto({ eventId, kind, postId = null, publishAt = null, status = 'scheduled' }) {
      dbRun('INSERT OR IGNORE INTO studio_auto (event_id,kind,post_id,publish_at,status) VALUES (?,?,?,?,?)', [eventId, kind, postId, publishAt, status]);
      return autoRow(eventId, kind);
    },
    setAuto(id, fields) {
      const keys = Object.keys(fields).filter(k => ['post_id', 'publish_at', 'status'].includes(k));
      if (keys.length) dbRun(`UPDATE studio_auto SET ${keys.map(k => `${k}=?`).join(',')} WHERE id=?`, [...keys.map(k => fields[k]), id]);
    },
    autoByPost: postId => dbGet('SELECT * FROM studio_auto WHERE post_id=?', [postId]) || null,
    due: at => dbAll('SELECT * FROM studio_auto WHERE status=\'scheduled\' AND post_id IS NOT NULL AND publish_at<=? ORDER BY publish_at', [at]),
  };
}

module.exports = { SCHEMA, createLibrary, LibraryError, TEMPLATE_KINDS, MODES, ROLES };
