'use strict';
/**
 * Tri des compétitions importées (iCal ou copier-coller Fortnite Tracker) :
 *  - on ne garde que les cups qu'on caste, c'est-à-dire celles avec du cash à la clé
 *    (Cash Cup, FNCS, Eval/Performance Evaluation, Victory Cup, Globals, LAN…) ;
 *  - on retire les Ranked Cups, Skin Cups, cups mobile/console/test ;
 *  - les rounds d'une même cup le même jour sont rassemblés : Round 1 18h-20h + Round 2 21h-23h → 18h-23h ;
 *  - les noms sont simplifiés : plus de crochets, de « Round 2 », « Event 1 », « EU »…
 */

const EXCLUDED = /\b(ranked|skins?|outfits?|emotes?|cosmetics?|mobile|console|test(ing)?|creative|lego|festival|icon series|community|practice|scrims?)\b/i;
const CASH = /\b(cash|fncs|eval(uation)?|perf(ormance)?|victory|division(al)?|globals?|lan|championship|grand finals?|world cup|elite|heats?|lcq|last chance|qualifiers?|prize|\$)/i;

/** true si la cup mérite d'être castée (cash à la clé, pas de ranked ni de skin) */
const isCastCup = name => !EXCLUDED.test(String(name || '')) && CASH.test(String(name || ''));

/** « [EU] Reload Cash Cup - Round 2 (PC) » → « Reload Cash Cup » */
function cleanName(name) {
  return String(name || '')
    .replace(/[[\]{}()]/g, ' ')
    .replace(/\b(round|event|session|day|game|match|wave|block)\s*#?\d+\b/gi, ' ')
    .replace(/\b(eu|europe|pc|fortnite)\b/gi, ' ')
    .replace(/[|•·:]+/g, ' ')
    .replace(/\s+[-–—]+\s+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,–—-]+|[\s,–—-]+$/g, '')
    .trim()
    .slice(0, 80);
}

const minutes = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };

/**
 * Filtre, nettoie et rassemble les rounds : [{ date, start, end, name }] → même format.
 * Deux créneaux de la même cup le même jour fusionnent (début du premier, fin du dernier).
 */
function selectCups(events) {
  const groups = new Map();
  for (const e of events) {
    if (!isCastCup(e.name)) continue;
    const name = cleanName(e.name) || e.name;
    const key = `${e.date}|${name.toLowerCase()}`;
    const g = groups.get(key);
    if (!g) { groups.set(key, { ...e, name }); continue; }
    if (e.start && (!g.start || minutes(e.start) < minutes(g.start))) g.start = e.start;
    const end = e.end || e.start;
    if (end && (!g.end || minutes(end) > minutes(g.end))) g.end = end;
  }
  return [...groups.values()].sort((a, b) => `${a.date}${a.start || ''}`.localeCompare(`${b.date}${b.start || ''}`));
}

module.exports = { isCastCup, cleanName, selectCups };
