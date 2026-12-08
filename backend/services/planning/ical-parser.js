'use strict';
/**
 * Lecture d'un calendrier iCal (.ics), par ex. le bouton « Download iCal » de Fortnite Tracker.
 * Renvoie le même format que le copier-coller : [{ name, date, start, end }] en heure de Paris.
 *
 * Gère : lignes repliées, caractères échappés, heures UTC (…Z), fuseau TZID, heures « flottantes »
 * (prises comme heure de Paris) et journées entières (VALUE=DATE). Les régions hors Europe sont écartées.
 */
const TZ = 'Europe/Paris';
const pad = n => String(n).padStart(2, '0');
const FOREIGN = /\b(NA[ -]?(East|West|Central)|NAE|NAW|NAC|Brazil|BR|Asia|OCE|Oceania|Middle East|ME)\b/i;

const unescape = s => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').replace(/\s+/g, ' ').trim();

// Heure locale d'un fuseau → instant UTC (deux passes suffisent, y compris aux changements d'heure)
function zonedToUtc(y, mo, d, h, mi, tz) {
  let t = Date.UTC(y, mo - 1, d, h, mi);
  for (let k = 0; k < 2; k++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(new Date(t)).map(x => [x.type, Number(x.value)]));
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute);
    t += Date.UTC(y, mo - 1, d, h, mi) - shown;
  }
  return new Date(t);
}
function toParis(date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(date).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${pad(Number(p.hour) % 24)}:${p.minute}` };
}

// « DTSTART;TZID=America/New_York:20261208T190000 » → { date, time } à Paris (time null pour une journée entière)
function parseDateValue(params, value) {
  const m = String(value).match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, , z] = m;
  if (!h) return { date: `${y}-${mo}-${d}`, time: null };
  const tzid = (params.match(/TZID=("?)([^;:"]+)\1/i) || [])[2];
  if (z) return toParis(new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi)));
  if (tzid && tzid !== TZ) {
    try { return toParis(zonedToUtc(+y, +mo, +d, +h, +mi, tzid)); } catch { /* fuseau inconnu : heure prise telle quelle */ }
  }
  return { date: `${y}-${mo}-${d}`, time: `${h}:${mi}` };
}

const isIcs = text => /BEGIN:VCALENDAR/i.test(String(text || ''));

/**
 * @param text  contenu du fichier .ics
 * @param from  première date gardée (AAAA-MM-JJ), ex. lundi de la semaine en cours
 * @param to    dernière date gardée
 */
function parseIcs(text, { from = '0000-00-00', to = '9999-12-31' } = {}) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events = [];
  let cur = null;
  for (const line of lines) {
    if (/^BEGIN:VEVENT$/i.test(line)) { cur = {}; continue; }
    if (/^END:VEVENT$/i.test(line)) { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const m = line.match(/^([A-Z-]+)((?:;[^:]*)?):(.*)$/i);
    if (!m) continue;
    const [, key, params, value] = m;
    const k = key.toUpperCase();
    if (k === 'SUMMARY') cur.name = unescape(value);
    else if (k === 'DESCRIPTION') cur.desc = unescape(value);
    else if (k === 'LOCATION') cur.loc = unescape(value);
    else if (k === 'DTSTART') cur.start = parseDateValue(params, value);
    else if (k === 'DTEND') cur.end = parseDateValue(params, value);
    else if (k === 'STATUS') cur.status = value.toUpperCase();
  }
  const seen = new Set();
  return events
    .filter(e => e.name && e.start && e.status !== 'CANCELLED' && !FOREIGN.test(`${e.name} ${e.loc || ''}`))
    .map(e => ({
      name: e.name.slice(0, 80),
      date: e.start.date,
      start: e.start.time,
      end: e.end?.time && e.end.date === e.start.date && e.end.time !== e.start.time ? e.end.time : null,
    }))
    .filter(e => e.date >= from && e.date <= to)
    .filter(e => { const key = `${e.date}|${e.start}|${e.name.toLowerCase()}`; if (seen.has(key)) return false; seen.add(key); return true; })
    .sort((a, b) => `${a.date}${a.start || ''}`.localeCompare(`${b.date}${b.start || ''}`));
}

module.exports = { parseIcs, isIcs, parseDateValue, zonedToUtc };
