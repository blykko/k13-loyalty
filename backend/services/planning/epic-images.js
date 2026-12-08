'use strict';
/**
 * Images officielles des cups, prises sur le site de Fortnite (contenu public d'Epic, gratuit, sans clé) :
 * la page « tournamentinformation » donne pour chaque tournoi son titre (« Trios Cash Cup ») et ses visuels.
 * On choisit le tournoi dont le titre ressemble le plus au nom de la cup, en préférant la saison la plus récente
 * et les versions PC (pas mobile, ranked ou zéro build si la cup ne l'est pas).
 */
const URL = 'https://fortnitecontent-website-prod07.ol.epicgames.com/content/api/pages/fortnite-game/tournamentinformation';
const TTL = 12 * 60 * 60 * 1000;

const words = v => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
// Mots qui ne disent rien de la cup
const STOP = new Set(['cup', 'cups', 'the', 'fortnite', 'series', 'eu', 'europe', 'naw', 'nac', 'na', 'pc', 'round', 'event', 'session', 'day', 'test']);
const FORMATS = new Set(['solo', 'solos', 'duo', 'duos', 'trio', 'trios', 'squad', 'squads']);
const VARIANTS = ['mobile', 'ranked', 'zb', 'zero', 'console'];
// Synonymes courants entre le planning et Epic
const ALIAS = { eval: 'evaluation', perf: 'performance', div: 'division', divisional: 'division', divisions: 'division' };
const norm = w => ALIAS[w] || w.replace(/s$/, '');

/** Tournois du JSON Epic → [{ id, title, image, season }] */
function parseTournaments(json) {
  const out = [];
  for (const [key, page] of Object.entries(json || {})) {
    const t = page && page.tournament_info;
    if (!t || !t.long_format_title) continue;
    let image = t.playlist_tile_image || t.tournament_view_background_image || t.loading_screen_image || t.square_poster_image || '';
    if (image.startsWith('//')) image = `https:${image}`;
    if (!/^https:\/\/[\w.-]+\.(unrealengine|epicgames)\.com\//.test(image)) continue;
    const id = t.tournament_display_id || key;
    const season = parseInt((String(id).match(/^s(\d+)/i) || [])[1], 10) || 0;
    out.push({ id, title: String(t.long_format_title).trim(), image, season });
  }
  return out;
}

/** Meilleur tournoi pour un nom de cup, ou null */
function bestMatch(name, tournaments) {
  const cupWords = words(name);
  const cup = new Set(cupWords.filter(w => !STOP.has(w)).map(norm));
  const variant = new Set(VARIANTS.filter(v => cupWords.includes(v)));
  let best = null;
  for (const t of tournaments) {
    const tw = words(t.title).concat(words(t.id));
    if (VARIANTS.some(v => tw.includes(v) && !variant.has(v))) continue; // pas d'image mobile pour une cup PC
    const key = [...new Set(words(t.title).filter(w => !STOP.has(w) && !FORMATS.has(w)).map(norm))];
    if (!key.length) continue;
    const common = key.filter(w => cup.has(w)).length;
    if (!common) continue;
    const formats = words(t.title).filter(w => FORMATS.has(w)).map(norm);
    const score = common / key.length + (formats.some(f => cup.has(f)) ? 0.2 : 0) + common * 0.01;
    if (score < 0.5) continue;
    if (!best || score > best.score || (score === best.score && t.season > best.t.season)) best = { t, score };
  }
  return best ? best.t : null;
}

function createEpicImages({ fetchJson, now = () => Date.now() }) {
  let cache = null, at = 0;
  async function list() {
    if (cache && now() - at < TTL) return cache;
    cache = parseTournaments(await fetchJson(URL));
    at = now();
    return cache;
  }
  return {
    /** Lien de l'image officielle pour ce nom de cup, ou null (jamais d'erreur : le site peut être indisponible) */
    async find(name) {
      try { return bestMatch(name, await list())?.image || null; } catch (e) { console.warn('[Planning] Images Fortnite :', e.message); return null; }
    },
  };
}

module.exports = { createEpicImages, parseTournaments, bestMatch, URL };
