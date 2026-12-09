'use strict';
/**
 * Planning hebdo des compétitions et des casts. Ne connaît ni Discord ni Express : dépendances injectées.
 *
 * deps : store (planning-store), files (images, dossier planning/), render (visuel 1600×900),
 *        notifier ({ send(week), refresh(week), remind(rappel) } : salon des casters, optionnel),
 *        studio (() => service du Studio ou null), now (horloge, pour les tests),
 *        officialImage (nom → lien de l'image officielle Fortnite ou null) + downloadImage (lien → octets)
 */
const W = require('./week');
const { parseTrackerText, describe } = require('./tracker-parser');
const { parseIcs, isIcs } = require('./ical-parser');
const { selectCups, isCastCup, cleanName } = require('./cup-filter');

// Lien du calendrier iCal de Fortnite Tracker (seul site autorisé pour un téléchargement côté serveur)
const ICS_URL = /^https:\/\/(www\.)?fortnitetracker\.com\/\S*\.ics(\?\S*)?$/i;
const BLOCKED = 'Fortnite Tracker bloque les téléchargements automatiques. Sur la page Events, clique sur « Download iCal », puis importe le fichier .ics (admin : bouton Fichier ; Discord : /planning import fichier:).';

class PlanningError extends Error {}

// Mots d'un nom, sans accents ni ponctuation
const words = v => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
/** Élément de la liste dont le libellé est entièrement contenu dans le nom (le plus précis gagne) */
function matchByName(name, list, key = 'label') {
  const have = new Set(words(name));
  let best = null, score = 0;
  for (const item of list) {
    const need = words(item[key]);
    if (need.length && need.every(w => have.has(w)) && need.length > score) { best = item; score = need.length; }
  }
  return best;
}

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const up = (v, max) => str(v, max).toUpperCase();

function createPlanningService({ store, files, render, notifier = null, studio = () => null, fetchCalendar = null, calendarUrl = '', officialImage = null, downloadImage = null, now = () => new Date() }) {
  const today = () => require('../time').parisDate(now());
  const getEvent = id => store.event(id) || (() => { throw new PlanningError('Compétition introuvable.'); })();

  // Image d'une carte : celle choisie, sinon l'image de la banque dont le nom correspond à la cup
  // (« Eval Cup » → image nommée « eval »), sinon une image de la banque (toujours la même pour un nom donné)
  function imageFor(ev, bank) {
    if (ev.image) return ev.image;
    if (!bank.length) return null;
    const named = matchByName(ev.name, bank);
    if (named) return named.file;
    const hash = [...ev.line1].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
    return bank[hash % bank.length].file;
  }

  // Semaine complète : jours, compétitions, réponses des casters
  function week(start = W.weekStart(today())) {
    if (!W.isDate(start)) throw new PlanningError('Semaine invalide.');
    start = W.weekStart(start);
    const days = W.weekDays(start);
    const events = store.eventsBetween(days[0], days[6]);
    const casts = store.casts(events.map(e => e.id));
    const off = new Set(store.offDays(days[0], days[6]));
    const bank = store.images();
    return {
      start,
      period: W.periodLabel(start),
      saved: store.week(start),
      days: days.map((date, i) => {
        const list = events.filter(e => e.date === date).map(e => ({
          ...e,
          time: W.timeLabel(e.start, e.end_time),
          image: imageFor(e, bank),
          ownImage: e.image,
          yes: casts.filter(c => c.event_id === e.id && c.status === 'yes').map(c => c.user_name),
          no: casts.filter(c => c.event_id === e.id && c.status === 'no').map(c => c.user_name),
          answers: Object.fromEntries(casts.filter(c => c.event_id === e.id).map(c => [c.user_id, c.status])),
        }));
        return { date, label: W.DAYS[i], dayLabel: W.dayLabel(date), off: off.has(date), events: list };
      }),
    };
  }
  const weekEvents = start => week(start).days.flatMap(d => d.events);

  // Le message des casters suit les changements ; une panne Discord ne bloque rien
  async function refresh(start) {
    if (!notifier) return;
    const w = week(start);
    if (!w.saved?.message_id) return;
    try { await notifier.refresh(w); } catch (e) { console.warn('[Planning] Discord :', e.message); }
  }

  // Données nettoyées d'une compétition saisie à la main (formulaire, commande)
  function clean(input, current = {}) {
    const date = input.date !== undefined ? W.parseDay(input.date, current.date || today()) : current.date;
    if (!date) throw new PlanningError('Jour invalide (ex. : lundi, 08/12 ou 2026-12-08).');
    let start = current.start ?? null, end = current.end_time ?? null;
    if (input.time !== undefined) {
      const range = input.time ? W.parseRange(input.time) : { start: null, end: null };
      if (!range) throw new PlanningError('Horaire invalide (ex. : 19h, 19h-22h, 18h30-21h).');
      ({ start, end } = range);
    }
    const name = input.name !== undefined ? str(input.name, 80) : current.name;
    if (!name) throw new PlanningError('Nom de la compétition manquant.');
    const auto = describe(name);
    return {
      date, start, end_time: end, name,
      line1: input.line1 !== undefined ? up(input.line1, 40) || auto.line1 : (current.line1 || auto.line1),
      line2: input.line2 !== undefined ? up(input.line2, 40) : (current.line2 ?? auto.line2),
    };
  }

  return {
    week,

    // Compétitions d'une période avec les casters « je caste » (pilote automatique du Studio)
    eventsBetween(from, to) {
      const events = store.eventsBetween(from, to);
      const casts = store.casts(events.map(e => e.id));
      const off = new Set(store.offDays(from, to));
      return events.filter(e => !off.has(e.date)).map(e => ({ ...e, yes: casts.filter(c => c.event_id === e.id && c.status === 'yes').map(c => c.user_name) }));
    },
    event: id => store.event(Number(id)) || null,

    // Compétitions proches (autocomplétion Discord) : de 7 jours avant à 8 semaines après
    search(query = '') {
      const d = today();
      const q = words(query);
      return store.eventsBetween(W.addDays(d, -7), W.addDays(d, 56))
        .filter(e => q.every(w => words(`${e.name} ${W.dayLabel(e.date)}`).some(x => x.startsWith(w))))
        .slice(0, 25);
    },

    // Copier-coller de Fortnite Tracker → compétitions ajoutées (les doublons sont ignorés)
    // Import : fichier iCal (.ics), lien iCal Fortnite Tracker, ou copier-coller de la page Events
    async importText(text, { by } = {}) {
      let source = String(text || '').trim();
      if (ICS_URL.test(source)) {
        if (!fetchCalendar) throw new PlanningError(BLOCKED);
        try { source = await fetchCalendar(source); } catch { throw new PlanningError(BLOCKED); }
        if (!isIcs(source)) throw new PlanningError(BLOCKED);
      }
      // iCal : de la semaine en cours à 8 semaines plus tard (pas tout l'historique de la saison)
      const monday = W.weekStart(today());
      const raw = isIcs(source) ? parseIcs(source, { from: monday, to: W.addDays(monday, 7 * 8 - 1) }) : parseTrackerText(source, { now: now() });
      // Seulement les cups castées (cash à la clé), rounds du même jour rassemblés
      const found = selectCups(raw);
      if (!found.length) throw new PlanningError(raw.length ? 'Aucune cup à caster (cash) dans cet import : les Ranked et Skin Cups sont ignorées.' : isIcs(source) ? 'Aucune compétition EU à venir dans ce calendrier.' : 'Aucune compétition reconnue : importe le fichier .ics (« Download iCal » sur Fortnite Tracker) ou copie toute la page Events (Ctrl+A, Ctrl+C).');
      let added = 0;
      for (const e of found) {
        if (store.findEvent(e)) continue;
        store.addEvent({ ...e, end_time: e.end, ...describe(e.name), source: 'import', created_by: by });
        added++;
      }
      await this.tidy();
      const weeks = [...new Set(found.map(e => W.weekStart(e.date)))];
      for (const w of weeks) await refresh(w);
      return { found: found.length, ignored: raw.length - found.length, added, skipped: found.length - added, weeks };
    },

    /**
     * Nettoyage des cups déjà importées (semaine en cours et suivantes) avec les règles actuelles :
     * Ranked / Skin retirées, rounds du même jour rassemblés (réponses des casters conservées), noms simplifiés.
     */
    async tidy() {
      const mins = t => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);
      const out = { removed: 0, merged: 0, renamed: 0 };
      const weeks = new Set();
      const kept = new Map();
      for (const e of store.importedFrom(W.weekStart(today()))) {
        if (!isCastCup(e.name)) { store.removeEvent(e.id); out.removed++; weeks.add(W.weekStart(e.date)); continue; }
        const name = cleanName(e.name) || e.name;
        const key = `${e.date}|${name.toLowerCase()}`;
        const k = kept.get(key);
        if (!k) {
          kept.set(key, { ...e, name });
          if (name !== e.name) { store.updateEvent(e.id, { name, ...describe(name) }); out.renamed++; weeks.add(W.weekStart(e.date)); }
          continue;
        }
        // Même cup, même jour : un seul créneau du premier début à la dernière fin
        const end = e.end_time || e.start;
        if (e.start && (!k.start || mins(e.start) < mins(k.start))) k.start = e.start;
        if (end && (!k.end_time || mins(end) > mins(k.end_time))) k.end_time = end;
        store.updateEvent(k.id, { start: k.start, end_time: k.end_time });
        store.moveCasts(e.id, k.id);
        store.removeEvent(e.id);
        out.merged++; weeks.add(W.weekStart(e.date));
      }
      // Image officielle de la cup (site de Fortnite) pour les cartes qui n'en ont pas
      out.images = 0;
      if (officialImage && downloadImage) {
        const saved = new Map(); // même image Epic → un seul fichier
        for (const k of kept.values()) {
          if (k.image) continue;
          const url = await officialImage(k.name);
          if (!url) continue;
          try {
            if (!saved.has(url)) saved.set(url, await files.saveBackground('fn', await downloadImage(url)));
            store.updateEvent(k.id, { image: saved.get(url) });
            out.images++; weeks.add(W.weekStart(k.date));
          } catch (err) { console.warn('[Planning] Image Fortnite :', err.message); }
        }
      }
      for (const w of weeks) await refresh(w);
      return { ...out, weeks: [...weeks] };
    },

    // Compétition ou event perso (image, texte, horaire)
    async addEvent(input, { by, image = null } = {}) {
      const data = clean(input);
      const ev = store.addEvent({ ...data, source: input.source === 'import' ? 'import' : 'perso', created_by: by });
      if (image) store.updateEvent(ev.id, { image: await files.saveBackground(`ev${ev.id}`, image) });
      else if (input.imageId) store.updateEvent(ev.id, { image: store.image(Number(input.imageId))?.file || null });
      await refresh(W.weekStart(data.date));
      return store.event(ev.id);
    },
    async updateEvent(id, input, { image = null } = {}) {
      const current = getEvent(id);
      const data = clean(input, current);
      const patch = { ...data };
      if (image) patch.image = await files.saveBackground(`ev${id}`, image);
      else if (input.imageId !== undefined) patch.image = input.imageId ? store.image(Number(input.imageId))?.file || null : null;
      const ev = store.updateEvent(id, patch);
      if (current.image && current.image !== ev.image && !store.imageUsed(current.image)) await files.remove(current.image).catch(() => {});
      for (const w of new Set([W.weekStart(current.date), W.weekStart(ev.date)])) await refresh(w);
      return ev;
    },
    async removeEvent(id) {
      const ev = getEvent(id);
      store.removeEvent(id);
      if (ev.image && !store.imageUsed(ev.image)) await files.remove(ev.image).catch(() => {});
      await refresh(W.weekStart(ev.date));
      return ev;
    },
    async setDayOff(day, off = true) {
      const date = W.parseDay(day, today());
      if (!date) throw new PlanningError('Jour invalide.');
      store.setOff(date, !!off);
      await refresh(W.weekStart(date));
      return date;
    },

    // Réponses d'un caster pour la semaine : ids « je caste » ou « pas dispo » (les autres réponses restent)
    async answer(start, user, status, eventIds) {
      if (!['yes', 'no'].includes(status)) throw new PlanningError('Réponse invalide.');
      const events = weekEvents(start);
      const ids = new Set(eventIds.map(Number));
      for (const e of events) {
        const mine = e.answers[user.id] || null;
        if (ids.has(e.id)) store.setCast(e.id, user, status, require('../time').toSql(now()));
        else if (mine === status) store.setCast(e.id, user, null);
      }
      await refresh(start);
      return week(start);
    },

    // Message des casters (lundi matin ou à la demande)
    async post(start = W.weekStart(today())) {
      if (!notifier) throw new PlanningError('Discord non configuré.');
      const w = week(start);
      // Message déjà posté dans le salon des casters : mis à jour ; sinon (autre salon, supprimé) : nouveau message
      if (w.saved?.message_id && await notifier.refresh(w)) return week(start);
      const sent = await notifier.send(w);
      if (!sent) throw new PlanningError('Bot Discord non connecté.');
      store.saveWeek(w.start, { channel_id: sent.channelId, message_id: sent.messageId, posted_at: now().toISOString() });
      return week(start);
    },
    // Lundi à partir de l'heure choisie (Paris) : publication automatique, une fois par semaine
    async tick({ hour = 9 } = {}) {
      const p = require('../time');
      const d = today();
      const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: p.TZ, hour: 'numeric', hourCycle: 'h23' }).formatToParts(now()).find(x => x.type === 'hour').value);
      if (W.weekday(d) !== 0 || h < hour) return null;
      const start = W.weekStart(d);
      if (store.week(start)?.message_id) return null;
      // Lien iCal configuré : import automatique avant la publication (ignoré si Fortnite Tracker refuse)
      if (calendarUrl) await this.importText(calendarUrl, { by: 'Import automatique' }).catch(e => console.warn('[Planning] import iCal automatique :', e.message.slice(0, 60)));
      return this.post(start);
    },

    /**
     * Rappel aux casters : ping de ceux qui ont mis « Je caste », quelques heures avant le début de la cup.
     * Une seule fois par caster et par cup ; rien si la cup a commencé, si le jour est DAY OFF ou si le
     * caster s'est inscrit après l'heure du rappel (il est déjà au courant). Renvoie le nombre de rappels.
     */
    async remind({ hours = 5 } = {}) {
      if (!notifier?.remind || !(hours > 0)) return 0;
      const { parisAt, fromSql } = require('../time');
      const t = now().getTime();
      const d = today();
      const pending = store.pendingReminders(W.addDays(d, -1), W.addDays(d, 1));
      const off = new Set(store.offDays(W.addDays(d, -1), W.addDays(d, 1)));
      let sent = 0;
      for (const r of pending) {
        const startAt = parisAt(r.date, r.start).getTime();
        const remindAt = startAt - hours * 3600_000;
        if (t < remindAt || t >= startAt || off.has(r.date)) continue;
        if (fromSql(r.updated_at)?.getTime() > remindAt) { store.markReminded(r.event_id, r.user_id); continue; }
        const ok = await notifier.remind({ userId: r.user_id, name: r.name, time: W.timeLabel(r.start), minutes: Math.round((startAt - t) / 60_000) })
          .catch(e => { console.warn('[Planning] rappel caster :', e.message); return false; });
        if (ok) { store.markReminded(r.event_id, r.user_id); sent++; }
      }
      return sent;
    },

    // Visuel PNG de la semaine
    preview: async start => { const w = week(start); return render(w, { readImage: files.read }); },

    // Envoi du visuel + texte au Studio pour validation (puis Discord, X, Instagram)
    async toStudio(start, { by } = {}) {
      const s = studio();
      if (!s) throw new PlanningError('Studio désactivé (STUDIO_CHANNEL_ID manquant).');
      const w = week(start);
      if (!w.days.some(d => !d.off && d.events.length)) throw new PlanningError('Aucune compétition cette semaine.');
      const snapshot = {
        start: w.start, period: w.period,
        days: w.days.map(d => ({ label: d.label, off: d.off, events: d.off ? [] : d.events.map(e => ({ line1: e.line1, line2: e.line2, time: e.time, image: e.image, name: e.name })) })),
      };
      const post = await s.create({ kind: 'planning', week: snapshot }, { by });
      store.saveWeek(w.start, { studio_post_id: post.id });
      return post;
    },

    // ── Banque d'images des cartes ──
    images: () => store.images(),
    async addImage(buffer, label) {
      const file = await files.saveBackground('bank', buffer);
      return store.addImage(file, str(label, 60));
    },
    async removeImage(id) {
      const img = store.removeImage(Number(id));
      if (!img) throw new PlanningError('Image introuvable.');
      if (!store.imageUsed(img.file)) await files.remove(img.file).catch(() => {});
      return img;
    },
  };
}

module.exports = { createPlanningService, PlanningError, matchByName, words };
