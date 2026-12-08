'use strict';
/**
 * Semaines du planning (lundi → dimanche, heure de Paris) et libellés affichés.
 * Les jours sont des chaînes « YYYY-MM-DD », les heures « HH:MM ».
 */
const { parisDate } = require('../time');

const DAYS = ['LUNDI', 'MARDI', 'MERCREDI', 'JEUDI', 'VENDREDI', 'SAMEDI', 'DIMANCHE'];
const MONTHS = ['JANV', 'FÉVR', 'MARS', 'AVR', 'MAI', 'JUIN', 'JUIL', 'AOÛT', 'SEPT', 'OCT', 'NOV', 'DÉC'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const isDate = s => typeof s === 'string' && DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const isTime = s => typeof s === 'string' && TIME_RE.test(s);

const toUtc = d => new Date(`${d}T00:00:00Z`);
const fromUtc = t => t.toISOString().slice(0, 10);
function addDays(date, n) { const t = toUtc(date); t.setUTCDate(t.getUTCDate() + n); return fromUtc(t); }
// 0 = lundi … 6 = dimanche
const weekday = date => (toUtc(date).getUTCDay() + 6) % 7;
const weekStart = (date = parisDate()) => addDays(date, -weekday(date));
const weekDays = start => DAYS.map((_, i) => addDays(start, i));

// « 8 DÉC – 14 DÉC »
function periodLabel(start) {
  const f = d => { const t = toUtc(d); return `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`; };
  return `${f(start)} – ${f(addDays(start, 6))}`;
}
// « 19:00 » → « 19h », « 21:30 » → « 21h30 » ; plage « 19h-22h »
const hourLabel = t => (isTime(t) ? `${Number(t.slice(0, 2))}h${t.slice(3) === '00' ? '' : t.slice(3)}` : '');
const timeLabel = (start, end) => [hourLabel(start), hourLabel(end)].filter(Boolean).join('-');
// « lundi 8 déc. » pour Discord
const dayLabel = date => `${DAYS[weekday(date)].charAt(0)}${DAYS[weekday(date)].slice(1).toLowerCase()} ${toUtc(date).getUTCDate()} ${MONTHS[toUtc(date).getUTCMonth()].toLowerCase()}.`;

// « lundi », « 08/12 », « 8/12/2026 », « 2026-12-08 » → date de la semaine de référence (ou absolue)
function parseDay(text, ref = weekStart()) {
  const s = String(text || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (isDate(s)) return s;
  const i = DAYS.findIndex(d => d.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').startsWith(s.slice(0, 3)) && s.length >= 3);
  if (i >= 0 && /^[a-z]+$/.test(s)) return addDays(weekStart(ref), i);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
  if (!m) return null;
  const refYear = Number(ref.slice(0, 4));
  let year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : refYear;
  const month = Number(m[2]);
  // Sans année : on prend l'occurrence la plus proche de la semaine de référence (passage de décembre à janvier)
  if (!m[3] && month - Number(ref.slice(5, 7)) < -6) year += 1;
  if (!m[3] && month - Number(ref.slice(5, 7)) > 6) year -= 1;
  const d = `${year}-${String(month).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`;
  return isDate(d) ? d : null;
}

// « 19h », « 19h30 », « 19:00 », « 7 PM », « 7:30pm » → « HH:MM »
function parseTime(text) {
  const m = String(text || '').trim().toLowerCase().match(/^(\d{1,2})(?:\s*[h:]\s*(\d{2})?)?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  if (m[3] === 'pm' && h < 12) h += 12;
  if (m[3] === 'am' && h === 12) h = 0;
  const t = `${String(h).padStart(2, '0')}:${m[2] || '00'}`;
  return isTime(t) ? t : null;
}
// « 19h-22h », « 7:00 PM - 10:00 PM », « 18h » → { start, end }
function parseRange(text) {
  const parts = String(text || '').split(/\s*(?:-|–|—|à|to)\s*/i).filter(Boolean);
  if (!parts.length || parts.length > 2) return null;
  const meridiem = parts[1]?.match(/(am|pm)\s*$/i)?.[1];
  const start = parseTime(parts[0]) || (meridiem && parseTime(`${parts[0]} ${meridiem}`));
  const end = parts[1] ? parseTime(parts[1]) : null;
  return start && (parts.length === 1 || end) ? { start, end } : null;
}

// Copie d'une semaine gardée dans un post du Studio (bornée : elle repasse par le formulaire de l'admin)
function sanitizeWeek(w) {
  if (!w || !Array.isArray(w.days) || w.days.length !== 7) return null;
  const s = (v, n) => String(v ?? '').slice(0, n);
  const file = v => (typeof v === 'string' && /^planning\/[\w-]+\.(png|jpg|webp)$/.test(v) ? v : null);
  return {
    start: isDate(w.start) ? w.start : null,
    period: s(w.period, 40),
    days: w.days.map((d, i) => ({
      label: DAYS[i],
      off: !!d?.off,
      events: (Array.isArray(d?.events) ? d.events : []).slice(0, 3)
        .map(e => ({ name: s(e?.name, 80), line1: s(e?.line1, 40), line2: s(e?.line2, 40), time: s(e?.time, 20), image: file(e?.image) })),
    })),
  };
}

module.exports = { DAYS, MONTHS, isDate, isTime, addDays, weekday, weekStart, weekDays, periodLabel, hourLabel, timeLabel, dayLabel, parseDay, parseTime, parseRange, sanitizeWeek };
