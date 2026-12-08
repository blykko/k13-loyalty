'use strict';
/**
 * Pilote automatique de la com. Il prépare tout, mais RIEN n'est publié sans validation humaine :
 *  - 3 h avant chaque cup du planning : affiche + texte du gameday proposés dans le salon du Studio avec un ping
 *    de l'équipe com. « Valider » programme la publication 1 h avant la cup (ou tout de suite si l'heure est passée) ;
 *  - à la fin de la cup : bouton « Entrer les tops » → affiche des résultats proposée ; « Valider » la publie.
 * Sans validation, le post reste en attente (rien ne part).
 * Le texte s'adapte à la cup (Eval, Cash Cup, FNCS, Reload…) et au format (solo, duo, trio, squad).
 */
const W = require('../planning/week');
const { zonedToUtc } = require('../planning/ical-parser');
const { TZ, parisDate } = require('../time');

const MIN = 60_000;
const { guessCup, guessFormat } = require('./cups');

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

function createAutopilot({ studio, planning, library, notifier, now = () => new Date(), leadMinutes = 180, publishMinutes = 60 }) {
  const BY = 'Pilote automatique';

  // Caster : le premier « je caste » du planning, avec son pseudo X s'il est dans la liste (sinon son nom)
  function castOf(e) {
    const name = (e.yes || [])[0];
    if (!name) return '';
    return library.handleFor(name, 'caster') || library.handleFor(name) || name.replace(/\s+/g, '');
  }

  async function proposeGameday(s, e, t) {
    const start = startOf(e);
    const plannedAt = new Date(start.getTime() - publishMinutes * MIN).toISOString();
    // Ligne réservée d'abord : jamais deux gamedays pour la même cup, même après une erreur
    const row = library.addAuto({ eventId: e.id, kind: 'gameday', status: 'creating' });
    try {
      const post = await s.create({
        kind: 'gameday', cup: guessCup(e.name), format: guessFormat(e.name), cupName: e.name,
        time: W.timeLabel(e.start, e.end_time), cast: castOf(e), date: start.toISOString(), plannedAt, eventId: e.id,
      }, { by: BY });
      library.setAuto(row.id, { post_id: post.id, publish_at: plannedAt, status: 'proposed' });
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

    // Toutes les 5 minutes : propositions de gameday, demandes de résultats, publications validées arrivées à l'heure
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
        if (!post.data.publishAt) continue; // jamais publié sans validation
        if (post.status !== 'pending') { library.setAuto(row.id, { status: post.status === 'published' ? 'published' : 'cancelled' }); continue; }
        try {
          const done = await s.publish(post.id, { by: BY });
          library.setAuto(row.id, { status: done.status === 'published' ? 'published' : 'scheduled', publish_at: done.status === 'published' ? row.publish_at : new Date(t.getTime() + 10 * MIN).toISOString() });
          if (done.status === 'published') { out.published++; await notifier.published(done).catch(err => console.warn('[Studio] Discord :', err.message)); }
        } catch (err) { console.warn(`[Studio] publication programmée #${post.id} :`, err.message); }
      }
      return out;
    },

    // Validation humaine d'un post du pilote : programmé à l'heure prévue, ou publié tout de suite si elle est passée
    async approve(postId, { by } = {}) {
      const s = studio();
      if (!s) throw new Error('Studio désactivé.');
      const post = s.get(postId);
      const row = library.autoByPost(post.id);
      const at = Date.parse(post.data.plannedAt || '') || 0;
      if (at <= now().getTime()) {
        const done = await s.publish(post.id, { by });
        if (row) library.setAuto(row.id, { status: done.status === 'published' ? 'published' : 'scheduled', publish_at: now().toISOString() });
        if (done.status === 'published') await notifier.published(done).catch(err => console.warn('[Studio] Discord :', err.message));
        return done;
      }
      const iso = new Date(at).toISOString();
      const done = await s.schedule(post.id, iso, { by });
      if (row) library.setAuto(row.id, { status: 'scheduled', publish_at: iso });
      return done;
    },

    // Tops saisis → affiche des résultats proposée (publiée seulement après « Valider »)
    async submitResults(eventId, text, { by } = {}) {
      const s = studio(), p = planning();
      if (!s) throw new Error('Studio désactivé.');
      const e = p?.event(eventId);
      if (!e) throw new Error('Compétition introuvable.');
      const players = parseTops(text);
      if (!players.length) throw new Error('Aucun top saisi (ex. « Firen : 74 »).');
      const plannedAt = now().toISOString();
      const post = await s.create({
        kind: 'result', cup: guessCup(e.name), format: guessFormat(e.name), cupName: e.name, players,
        top: Math.min(...players.map(x => x.place)), date: startOf(e).toISOString(), plannedAt, eventId: e.id,
      }, { by });
      const row = library.auto(e.id, 'result') || library.addAuto({ eventId: e.id, kind: 'result' });
      library.setAuto(row.id, { post_id: post.id, publish_at: plannedAt, status: 'proposed' });
      return post;
    },
    skipResults(eventId) {
      const row = library.auto(Number(eventId), 'result');
      if (row) library.setAuto(row.id, { status: 'skipped' });
    },
  };
}

module.exports = { createAutopilot, guessCup, guessFormat, parseTops, startOf, endOf };
