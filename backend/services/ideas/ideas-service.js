'use strict';
/**
 * Digest hebdomadaire d'idées de contenu : actualité Fortnite, version et nouveautés, compétitions de la
 * semaine, tendances gaming et 5 idées de posts (TikTok, X, Instagram). Rien n'est publié automatiquement :
 * le digest part dans le salon comm, l'équipe choisit et crée ses posts.
 *
 * deps : sources ({ news(), fresh(), trends() } : chacune peut échouer sans bloquer les autres),
 *        context ({ competitions(), results(), players() } : données K13), store, notifier ({ send(digest) }), now
 */
const T = require('../time');
const { weekStart } = require('../planning/week');
const { pickIdeas } = require('./idea-bank');

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS ideas_digests (
    week TEXT PRIMARY KEY,
    ideas TEXT NOT NULL DEFAULT '[]',
    posted_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`;

function createIdeasStore({ dbGet, dbAll, dbRun }) {
  return {
    posted: week => !!dbGet('SELECT 1 AS x FROM ideas_digests WHERE week=?', [week]),
    save: (week, ids) => dbRun('INSERT OR REPLACE INTO ideas_digests (week,ideas) VALUES (?,?)', [week, JSON.stringify(ids)]),
    recentIds: (n = 3) => dbAll('SELECT ideas FROM ideas_digests ORDER BY week DESC LIMIT ?', [n]).flatMap(r => JSON.parse(r.ideas || '[]')),
  };
}

function createIdeasService({ sources, context, store, notifier = null, now = () => new Date() }) {
  // Une source en panne donne une valeur vide et une ligne d'erreur, sans bloquer le digest
  const safe = (errors, name, fn, fallback) => Promise.resolve().then(fn).catch(e => { errors.push(`${name} : ${e.message}`); return fallback; });

  async function build({ seed } = {}) {
    const errors = [];
    const [n, f, t, competitions, results, players] = await Promise.all([
      safe(errors, 'Actu Fortnite', sources.news, []),
      safe(errors, 'Nouveautés Fortnite', sources.fresh, { version: null, count: 0, items: [] }),
      safe(errors, 'Tendances', sources.trends, []),
      safe(errors, 'Planning', context.competitions, []),
      safe(errors, 'Résultats', context.results, []),
      safe(errors, 'Joueurs', context.players, []),
    ]);
    const week = weekStart(T.parisDate(now()));
    const ideas = pickIdeas({
      news: n.map(x => x.title),
      version: f.version,
      skin: f.items.filter(i => i.type === 'outfit').map(i => i.name),
      competition: competitions,
      result: results,
      joueur: players,
      trend: t.map(x => x.title),
    }, { seed: seed ?? week, recent: store.recentIds() });
    return { week, news: n, fresh: f, trends: t, competitions, ideas, errors };
  }

  return {
    build,
    async post({ force = false } = {}) {
      const digest = await build();
      if (!force && store.posted(digest.week)) return null;
      if (notifier) await notifier.send(digest);
      store.save(digest.week, digest.ideas.map(i => i.id));
      return digest;
    },
    // Le lundi à partir de l'heure choisie, une fois par semaine
    async tick({ hour = 10 } = {}) {
      const d = now();
      if (T.parisDate(d) !== weekStart(T.parisDate(d)) || T.parisHour(d) < hour) return null;
      if (store.posted(weekStart(T.parisDate(d)))) return null;
      return this.post();
    },
  };
}

module.exports = { SCHEMA, createIdeasStore, createIdeasService };
