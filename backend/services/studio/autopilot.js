'use strict';
/**
 * Pilote automatique de la com (aucune validation à faire) :
 *  - 3 h avant chaque cup du planning : affiche + texte du gameday proposés dans le salon du Studio avec un ping
 *    de l'équipe com ; la publication est programmée 1 h avant la cup. On peut modifier le texte, en tirer un autre
 *    ou annuler d'ici là ;
 *  - à la fin de la cup : message « Entrer les tops » (liste des joueurs pré-remplie) → affiche des résultats,
 *    publiée automatiquement après un court délai (même principe : modifier ou annuler si besoin).
 * Le texte s'adapte à la cup (Eval, Cash Cup, FNCS, Reload…) et au format (solo, duo, trio, squad).
 */
const W = require('../planning/week');
const { zonedToUtc } = require('../planning/ical-parser');
const { TZ, parisDate } = require('../time');

const MIN = 60_000;
const CUP_RULES = [
  [/\bglobals?\b/i, 'globals'], [/\bgrande? finale?s?\b/i, 'grand'], [/\b(heats?|lcq|last chance)\b/i, 'heats'],
  [/\bdiv(ision(al)?)?\b/i, 'div'], [/\bfncs\b/i, 'fncs'], [/\b(eval(uation)?|perf(ormance)?)\b/i, 'eval'],
  [/\bvictory\b/i, 'victory'], [/\breload\b/i, 'reload'], [/\bzero ?build\b|\bzb\b/i, 'zb'],
  [/\b(world cup|ewc)\b/i, 'ewc'], [/\blan\b/i, 'lan'], [/\bcash\b/i, 'cash'],
];
const FORMAT_RULES = [[/\bsolos?\b/i, 'solo'], [/\bduos?\b/i, 'duo'], [/\btrios?\b/i, 'trio'], [/\bsquads?\b/i, 'squad']];

/** « Reload Cash Cup » → reload ; « Performance Evaluation » → eval */
const guessCup = name => (CUP_RULES.find(([re]) => re.test(name || '')) || [null, 'autre'])[1];
const guessFormat = name => (FORMAT_RULES.find(([re]) => re.test(name || '')) || [null, ''])[1];

// Début et fin d'une compétition du planning (heure de Paris → instant)
function startOf(e) {
  const [y, m, d] = e.date.split('-').map(Number);
  const [h, mi] = e.start.split(':').map(Number);
  return zonedToUtc(y, m, d, h, mi, TZ);
}
function endOf(e) {
  const start = startOf(e);
  if (!e.end_time) return new Date(start.getTime() + 3 * 60 * MIN);
  const [h, mi] = e.end_time.split(':').map(Number);
  const [y, m, d] = e.date.split('-').map(Number);
  const end = zonedToUtc(y, m, d, h, mi, TZ);
  return end <= start ? new Date(end.getTime() + 24 * 60 * MIN) : end; // fin après minuit
}

/** « Firen : 74 », « Zuki #80 », « Freqs 1 108 » → [{ name, place }] (lignes sans place ignorées) */
function parseTops(text) {
  return String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(line => {
    const m = line.match(/^(.+?)\s*[:=#–-]?\s*#?(\d[\d\s.,]{0,8})$/);
    if (!m) return null;
    const place = parseInt(m[2].replace(/\D/g, ''), 10);
    return place > 0 ? { name: m[1].replace(/[:=#–-]+$/, '').trim(), place } : null;
  }).filter(p => p && p.name).slice(0, 12);
}

function createAutopilot({ studio, planning, library, notifier, now = () => new Date(), leadMinutes = 180, publishMinutes = 60, resultMinutes = 15 }) {
  const BY = 'Pilote automatique';

  // Caster : le premier « je caste » du planning, avec son pseudo X s'il est dans la liste (sinon son nom)
  function castOf(e) {
    const name = (e.yes || [])[0];
    if (!name) return '';
    return library.handleFor(name, 'caster') || library.handleFor(name) || name.replace(/\s+/g, '');
  }

  async function proposeGameday(s, e, t) {
    const start = startOf(e);
    const publishAt = new Date(Math.max(start.getTime() - publishMinutes * MIN, t.getTime() + 10 * MIN)).toISOString();
    // Ligne réservée d'abord : jamais deux gamedays pour la même cup, même après une erreur
    const row = library.addAuto({ eventId: e.id, kind: 'gameday', status: 'creating' });
    try {
      const post = await s.create({
        kind: 'gameday', cup: guessCup(e.name), format: guessFormat(e.name), cupName: e.name,
        time: W.timeLabel(e.start, e.end_time), cast: castOf(e), date: start.toISOString(), publishAt, eventId: e.id,
      }, { by: BY });
      library.setAuto(row.id, { post_id: post.id, publish_at: publishAt, status: 'scheduled' });
      return post;
    } catch (err) {
      library.setAuto(row.id, { status: 'failed' });
      console.warn(`[Studio] gameday automatique (compétition ${e.id}) :`, err.message);
      return null;
    }
  }

  return {
    guessCup,
    guessFormat,
    castOf,

    // Toutes les 5 minutes : propositions de gameday, demandes de résultats, publications programmées
    async tick() {
      const s = studio(), p = planning();
      const out = { gamedays: 0, asked: 0, published: 0 };
      if (!s) return out;
      const t = now();
      if (p) {
        const d = parisDate(t);
        for (const e of p.eventsBetween(W.addDays(d, -1), W.addDays(d, 1)).filter(x => x.start)) {
          const start = startOf(e).getTime();
          if (!library.auto(e.id, 'gameday') && t.getTime() >= start - leadMinutes * MIN && t.getTime() < start - 15 * MIN) {
            if (await proposeGameday(s, e, t)) out.gamedays++;
          }
          const end = endOf(e).getTime();
          if (!library.auto(e.id, 'result') && t.getTime() >= end && t.getTime() - end < 12 * 60 * MIN) {
            library.addAuto({ eventId: e.id, kind: 'result', status: 'asked' });
            try { await notifier.askResults(e); out.asked++; } catch (err) { console.warn('[Studio] demande de résultats :', err.message); }
          }
        }
      }
      for (const row of library.due(t.toISOString())) {
        let post;
        try { post = s.get(row.post_id); } catch { library.setAuto(row.id, { status: 'cancelled' }); continue; }
        if (post.status !== 'pending') { library.setAuto(row.id, { status: post.status === 'published' ? 'published' : 'cancelled' }); continue; }
        try {
          const done = await s.publish(post.id, { by: BY });
          library.setAuto(row.id, { status: done.status === 'published' ? 'published' : 'scheduled', publish_at: done.status === 'published' ? row.publish_at : new Date(t.getTime() + 10 * MIN).toISOString() });
          if (done.status === 'published') { out.published++; await notifier.published(done).catch(err => console.warn('[Studio] Discord :', err.message)); }
        } catch (err) { console.warn(`[Studio] publication programmée #${post.id} :`, err.message); }
      }
      return out;
    },

    // Texte pré-rempli du formulaire des tops : un joueur par ligne
    resultsForm: () => library.people('player').map(x => `${x.name} : `).join('\n'),

    // Tops saisis → affiche des résultats, publication programmée
    async submitResults(eventId, text, { by } = {}) {
      const s = studio(), p = planning();
      if (!s) throw new Error('Studio désactivé.');
      const e = p?.event(eventId);
      if (!e) throw new Error('Compétition introuvable.');
      const players = parseTops(text).map(x => ({ ...x, handle: library.handleFor(x.name, 'player') || '' }));
      if (!players.length) throw new Error('Aucun top saisi (ex. « Firen : 74 »).');
      const publishAt = new Date(now().getTime() + resultMinutes * MIN).toISOString();
      const post = await s.create({
        kind: 'result', cup: guessCup(e.name), format: guessFormat(e.name), cupName: e.name, players,
        top: Math.min(...players.map(x => x.place)), date: startOf(e).toISOString(), publishAt, eventId: e.id,
      }, { by });
      const row = library.auto(e.id, 'result') || library.addAuto({ eventId: e.id, kind: 'result' });
      library.setAuto(row.id, { post_id: post.id, publish_at: publishAt, status: 'scheduled' });
      return post;
    },
    skipResults(eventId) {
      const row = library.auto(Number(eventId), 'result');
      if (row) library.setAuto(row.id, { status: 'skipped' });
    },
  };
}

module.exports = { createAutopilot, guessCup, guessFormat, parseTops, startOf, endOf };
