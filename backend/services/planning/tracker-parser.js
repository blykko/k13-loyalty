'use strict';
/**
 * Lecture du texte copié depuis la page « Events » de Fortnite Tracker (Ctrl+A, Ctrl+C).
 * Le site bloque les robots, donc le staff colle la page dans /planning import ou dans l'admin.
 *
 * Lecture volontairement tolérante (anglais ou français, une ou plusieurs lignes par compétition) :
 *  - une ligne qui contient un mot de compétition (Cup, FNCS, Reload, Ranked…) ouvre une compétition ;
 *  - les dates (« Dec 13 », « Sat, Dec 13, 2026 », « 13 déc. », « 13/12 ») et horaires
 *    (« 7:00 PM - 10:00 PM », « 19:00 – 22:00 », « 19h-22h ») trouvés ensuite la complètent ;
 *  - une date seule sur sa ligne sert aussi d'en-tête aux compétitions suivantes ;
 *  - les compétitions d'une autre région (NA, BR, ASIA…) sont ignorées.
 * Les heures sont celles affichées par le site, c'est-à-dire l'heure de Paris pour un navigateur en France.
 */
const { isDate, parseRange } = require('./week');

const MONTH_KEYS = [
  ['jan', 'janv'], ['feb', 'fev', 'févr', 'fevr'], ['mar', 'mars'], ['apr', 'avr'], ['may', 'mai'], ['jun', 'juin'],
  ['jul', 'juil'], ['aug', 'aou', 'août', 'aout'], ['sep', 'sept'], ['oct'], ['nov'], ['dec', 'déc'],
];
const strip = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const monthOf = word => { const w = strip(word.toLowerCase()).slice(0, 3); return MONTH_KEYS.findIndex(keys => keys.some(k => strip(k).slice(0, 3) === w)) + 1; };

const MONTH_WORD = '(jan(?:uary|v(?:ier)?)?|feb(?:ruary)?|f[ée]v(?:r(?:ier)?)?|mar(?:ch|s)?|apr(?:il)?|avr(?:il)?|may|mai|june?|juin|july?|juil(?:let)?|aug(?:ust)?|ao[uû]t?|sep(?:t(?:ember|embre)?)?|oct(?:ober|obre)?|nov(?:ember|embre)?|dec(?:ember)?|d[ée]c(?:embre)?)\\.?';
const DATE_PATTERNS = [
  { re: /\b(\d{4})-(\d{2})-(\d{2})\b/, get: m => [m[1], m[2], m[3]] },
  { re: new RegExp(`\\b${MONTH_WORD}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:]|h\\d|\\s*(?:am|pm|h\\b))(?:,?\\s+(\\d{4}))?`, 'i'), get: m => [m[3], monthOf(m[1]), m[2]] },
  { re: new RegExp(`\\b(\\d{1,2})(?:er)?\\s+${MONTH_WORD}(?:\\s+(\\d{4}))?`, 'i'), get: m => [m[3], monthOf(m[2]), m[1]] },
  { re: /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/, get: m => [m[3], m[2], m[1]] },
];
const TIME = '\\d{1,2}(?::\\d{2}|h\\d{0,2})?\\s*(?:am|pm)?';
const RANGE_RE = new RegExp(`(${TIME})\\s*(?:-|–|—|to|à)\\s*(${TIME})`, 'i');
const SINGLE_RE = /\b(\d{1,2}:\d{2}\s*(?:am|pm)?|\d{1,2}\s*(?:am|pm)|\d{1,2}h\d{0,2})(?![\w/])/i;

const EVENT_WORDS = /\b(cups?|fncs|tournament|tournoi|reload|zero ?build|ranked|heats?|lcq|qualifiers?|eval|victory|division|series|championship|world cup|lan|perf)\b/i;
const PHASE_ONLY = /^(open|finals?|finale|round \d+|session \d+|day \d+|heats?|lcq|semi[- ]?finals?)$/i;
const REGION_ONLY = /^(eu|europe|nac|nae|naw|na|br|brazil|asia|oce|me|middle east)$/i;
const NOISE = /\b(ago|il y a|starts in|commence dans|ended|terminé|sign in|log in|prize pool|cashprize|\$\d)/i;

// Année la plus proche de la date de référence (un planning de décembre peut contenir janvier)
function withYear(y, m, d, now) {
  const pad = n => String(n).padStart(2, '0');
  if (y) { const s = `${y}-${pad(m)}-${pad(d)}`; return isDate(s) ? s : null; }
  const ref = now.getTime();
  const candidates = [-1, 0, 1].map(k => `${now.getUTCFullYear() + k}-${pad(m)}-${pad(d)}`).filter(isDate);
  return candidates.sort((a, b) => Math.abs(Date.parse(a) - ref) - Math.abs(Date.parse(b) - ref))[0] || null;
}

function findDate(line, now) {
  for (const { re, get } of DATE_PATTERNS) {
    const m = line.match(re);
    if (!m) continue;
    const [y, mo, d] = get(m).map(v => (v === undefined ? null : Number(v)));
    if (!mo || mo > 12 || !d || d > 31) continue;
    const date = withYear(y, mo, d, now);
    if (date) return { date, rest: line.replace(m[0], ' ') };
  }
  return { date: null, rest: line };
}
function findTime(line) {
  const r = line.match(RANGE_RE);
  if (r) { const range = parseRange(`${r[1]} - ${r[2]}`); if (range) return { ...range, rest: line.replace(r[0], ' ') }; }
  const s = line.match(SINGLE_RE);
  if (s) { const range = parseRange(s[1]); if (range) return { ...range, rest: line.replace(s[0], ' ') }; }
  return null;
}
const clean = s => s.replace(/[|•·]+/g, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s,–—-]+|[\s,–—-]+$/g, '').trim();

/**
 * @returns [{ date, start, end, name }] triés par date et heure, sans doublon
 */
function parseTrackerText(text, { now = new Date() } = {}) {
  const events = [];
  let headerDate = null;
  let current = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = clean(raw);
    if (!line || line.length > 160) continue;
    if (REGION_ONLY.test(line)) { if (current && !/^(eu|europe)$/i.test(line)) current.foreign = true; continue; }
    if (current && PHASE_ONLY.test(line)) { current.name = `${current.name} ${line}`; continue; }

    const { date, rest: afterDate } = findDate(line, now);
    const time = findTime(afterDate);
    const name = clean(time ? time.rest : afterDate);

    if (name && EVENT_WORDS.test(name) && !NOISE.test(name) && name.length <= 80) {
      current = { name, date: date || headerDate, start: time?.start || null, end: time?.end || null, foreign: false };
      events.push(current);
      continue;
    }
    if (date) {
      // Date complétant la compétition en cours, ou en-tête de jour
      if (current && !current.date) current.date = date; else { headerDate = date; current = current?.date === date ? current : null; }
    }
    if (time && current && !current.start) { current.start = time.start; current.end = time.end; }
  }
  const seen = new Set();
  return events
    .filter(e => e.date && !e.foreign)
    .map(({ name, date, start, end }) => ({ name, date, start, end }))
    .filter(e => { const k = `${e.date}|${e.start}|${e.name.toLowerCase()}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => `${a.date}${a.start || ''}`.localeCompare(`${b.date}${b.start || ''}`));
}

// ── Libellés de carte : « Trios Cash Cup Open » → « CASH CUP » / « TRIO OPEN » ─────
const FORMAT_WORDS = [[/\bsolos?\b/i, 'SOLO'], [/\bduos?\b/i, 'DUO'], [/\btrios?\b/i, 'TRIO'], [/\bsquads?\b/i, 'SQUAD']];
const MODE_WORDS = [[/\bzero ?build\b|\bzb\b/i, 'ZB'], [/\breload\b/i, 'RELOAD'], [/\branked\b/i, 'RANKED']];
const PHASE_WORDS = [[/\bsemi[- ]?finals?\b/i, 'DEMI-FINALE'], [/\bfinals?\b|\bfinale\b/i, 'FINALE'], [/\bheats?\b/i, 'HEATS'], [/\blcq\b/i, 'LCQ'],
  [/\bround \d+\b|\bopen\b|\bqualifiers?\b|\bsession \d+\b|\bday \d+\b/i, 'OPEN']];

function describe(name) {
  let rest = String(name || '');
  const take = list => { const out = []; for (const [re, label] of list) if (re.test(rest)) { out.push(label); rest = rest.replace(new RegExp(re.source, 'gi'), ' '); } return out; };
  const format = take(FORMAT_WORDS);
  const mode = take(MODE_WORDS);
  const phase = take(PHASE_WORDS);
  const base = clean(rest.replace(/[,;:]/g, ' ').replace(/\bevent \d+\b/gi, ' ').replace(/\b(fortnite|eu|europe)\b/gi, ' ').replace(/\bperformance( evaluation)?\b/gi, 'Perf')).toUpperCase();
  return { line1: (base || String(name).toUpperCase()).slice(0, 40), line2: [...format, ...mode, ...new Set(phase)].join(' ').slice(0, 40) };
}

module.exports = { parseTrackerText, describe };
