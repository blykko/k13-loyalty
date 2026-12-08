'use strict';
/**
 * Choix et remplissage des textes du Studio, sans IA (donc sans frais).
 *  - ne garde que les textes de la bonne situation, compatibles avec la cup et le format ;
 *  - écarte ceux dont une variable manque (ex. {gain} sans gain saisi) ;
 *  - privilégie les textes les plus précis : propres à la cup, puis au format, puis au ton ;
 *  - résultats : ton deviné d'après la meilleure place (exceptionnel, positif, neutre, négatif), modifiable ;
 *    les tops ne sont jamais dans le texte (ils sont sur l'affiche) ;
 *  - ajoute le pied de post K13 (heure, Twitch et cast pour le gameday, hashtag 🩵).
 * Modificateurs : court, hype, sobre.
 */
const { CUPS, FORMATS, TONES } = require('./cups');

const TWITCH = 'https://Twitch.tv/k13esport';
const X_LIMIT = 280;
const MODIFIERS = { court: 'Plus court', hype: 'Plus hype', sobre: 'Plus sobre' };
const EMOJI = /\p{Extended_Pictographic}(️|‍\p{Extended_Pictographic}|‍[♀♂]️?)*/gu;

// Cups à petit effectif (finales, divisions, LAN) : une même place y vaut bien plus qu'en cash cup
const SMALL_FIELD = ['div', 'grand', 'globals', 'lan', 'ewc'];
/** Ton des résultats d'après la meilleure place : #3 en finale FNCS ou #20 en cash cup = exceptionnel */
function autoTone(post) {
  const places = [post.top, ...(post.players || []).map(p => p && p.place)]
    .map(v => parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10)).filter(n => n > 0);
  if (!places.length) return 'neutre';
  const best = Math.min(...places);
  const [exc, pos, neu] = SMALL_FIELD.includes(post.cup) ? [3, 15, 40] : [25, 150, 600];
  return best <= exc ? 'exceptionnel' : best <= pos ? 'positif' : best <= neu ? 'neutre' : 'negatif';
}
const toneOf = post => (TONES[post.tone] ? post.tone : autoTone(post));

// Pseudo affiché : @handle si connu, sinon le nom
const mention = p => (p.handle ? `@${String(p.handle).replace(/^@/, '')}` : p.name || '');
function listOf(names) {
  if (names.length <= 1) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}
const place = n => (n === undefined || n === null || n === '' ? '' : `#${String(n).replace(/^#/, '')}`);

// Valeurs des variables {…} à partir des données du post
function variables(post) {
  const players = (post.players || []).filter(p => p && (p.name || p.handle));
  const cupLabel = CUPS[post.cup]?.label || '';
  const ranked = players.filter(p => p.place).sort((a, b) => Number(String(a.place).replace('#', '')) - Number(String(b.place).replace('#', '')));
  return {
    cup: post.cupName || [FORMATS[post.format], cupLabel].filter(Boolean).join(' '),
    joueur: players[0] ? mention(players[0]) : '',
    joueurs: listOf(players.map(mention)),
    top: place(post.top) || place(ranked[0]?.place),
    heure: post.time || '',
    gain: post.gain || '',
    qual: post.qual || '',
    game: post.game ? String(post.game) : '',
    next: post.next || '',
    classement: ranked.map(p => `${place(p.place)} : ${mention(p)}`).join('\n'),
    // Planning de la semaine : « 🗓️ Lundi • Cash Cup Trio Open • 19h-22h »
    periode: post.week?.period || '',
    programme: (post.week?.days || []).flatMap(d => (d.off ? [] : d.events.map(e =>
      `▫️ ${d.label.charAt(0)}${d.label.slice(1).toLowerCase()} • ${e.name || [e.line1, e.line2].filter(Boolean).join(' ')}${e.time ? ` • ${e.time}` : ''}`))).join('\n'),
  };
}

const placeholders = text => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]);
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

// Pied de post : infos pratiques avant la cup, hashtag partout
function footer(post) {
  const lines = [];
  if (post.kind === 'gameday' || post.kind === 'final') {
    if (post.time) lines.push(`⏰ • ${post.time}`);
    // Cast : lien Twitch puis le caster ; sans cast, pas de lien, juste « Pas de cast »
    if (post.cast) lines.push(`📺 • ${TWITCH}`, `🎙️ • @${String(post.cast).replace(/^@/, '')}`);
    else lines.push('🎙️ • Pas de cast');
  }
  const tag = post.hashtag === undefined ? '#K13WIN' : post.hashtag;
  return [lines.join('\n'), tag ? `${tag} 🩵` : ''].filter(Boolean).join('\n\n');
}

// Majuscules sans toucher aux @pseudos ni aux liens
const words = s => s.split(/(\s+)/);
const isTag = w => /^(@|#|https?:)/.test(w);
const shout = s => words(s).map(w => (isTag(w) ? w : w.toUpperCase())).join('');
// Ligne écrite en majuscules (les @pseudos et #hashtags ne comptent pas)
const isShouting = l => { const t = words(l).filter(w => !isTag(w)).join(''); return /[A-Z]/.test(t) && t === t.toUpperCase(); };
const sentence = l => { let first = true; return words(l).map(w => { if (isTag(w) || !/\S/.test(w)) return w; const out = first ? w.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase(); first = false; return out; }).join(''); };

function applyModifier(body, modifier) {
  if (modifier === 'court') return body.split('\n')[0];
  if (modifier === 'hype') {
    const lines = shout(body).split('\n');
    // Le « !! » va sur la phrase d'accroche (1re ligne), pas sur un classement
    const m = lines[0].match(/^(.*?)(\s*(?:\p{Extended_Pictographic}|️|‍)*)$/u);
    if (!/[!?]$/.test(m[1].trim())) lines[0] = `${m[1].replace(/[.…\s]+$/, '')} !!${m[2]}`;
    return lines.join('\n');
  }
  if (modifier === 'sobre') {
    return body.replace(EMOJI, '').split('\n')
      .map(l => (isShouting(l) ? sentence(l) : l).replace(/!{2,}/g, '!').replace(/([A-Za-zÀ-ÿ])\1{3,}/g, '$1').replace(/\s+$/, ''))
      .join('\n').trim();
  }
  return body;
}

// Longueur comptée comme X : un lien vaut 23 caractères
const xLength = text => text.replace(/https?:\/\/\S+/g, 'x'.repeat(23)).length;

function createCaptionEngine({ bank, random = Math.random }) {
  function candidates(post) {
    const vars = variables(post);
    const keys = [post.cup, post.format, CUPS[post.cup]?.game === 'brawlstars' ? 'bs' : null].filter(Boolean);
    const tone = post.kind === 'result' ? toneOf(post) : null;
    return bank
      .filter(e => e.kind === post.kind)
      .map(e => ({ e, tones: (e.tags || []).filter(t => TONES[t]), other: (e.tags || []).filter(t => !TONES[t]) }))
      // Ton : obligatoire pour les résultats (jamais « on repart plus fort » après un top 10)
      .filter(({ tones }) => (tone ? tones.includes(tone) : !tones.length))
      .filter(({ other }) => !other.length || other.some(t => keys.includes(t)))
      .filter(({ e }) => placeholders(e.text).every(k => vars[k]))
      // Résultats : les tops restent sur l'affiche, pas dans le texte ; planning : pas la liste des cups
      .filter(({ e }) => !placeholders(e.text).some(k => (post.kind === 'result' && (k === 'top' || k === 'classement')) || k === 'programme'))
      // Le plus précis d'abord : cup (×5), format (×3), sinon générique
      .map(({ e, other }) => ({ ...e, weight: other.some(t => t === post.cup) ? 5 : other.some(t => t === post.format) ? 3 : other.length ? 2 : 1 }));
  }

  // Tirage pondéré sans remise
  function pick(list, count) {
    const pool = [...list], out = [];
    while (pool.length && out.length < count) {
      const total = pool.reduce((s, e) => s + e.weight, 0);
      let r = random() * total, i = 0;
      while ((r -= pool[i].weight) > 0 && i < pool.length - 1) i++;
      out.push(pool.splice(i, 1)[0]);
    }
    return out;
  }

  function render(post, entry, modifier) {
    const body = applyModifier(fill(entry.text, variables(post)), modifier);
    const text = [body, footer(post)].filter(Boolean).join('\n\n');
    return { id: entry.id, text, length: xLength(text), tooLong: xLength(text) > X_LIMIT };
  }

  return {
    // Variantes : jamais deux fois le même texte tant qu'il en reste d'inédits (exclude = ids déjà vus)
    variants(post, { count = 3, modifier = null, exclude = [] } = {}) {
      const all = candidates(post);
      const fresh = all.filter(e => !exclude.includes(e.id));
      // D'abord les inédits, puis on complète avec des textes déjà vus s'il n'y en a plus assez
      const chosen = pick(fresh, count);
      if (chosen.length < count) chosen.push(...pick(all.filter(e => !chosen.includes(e)), count - chosen.length));
      return chosen.map(e => render(post, e, modifier));
    },
    count: post => candidates(post).length,
  };
}

module.exports = { createCaptionEngine, variables, footer, applyModifier, xLength, autoTone, toneOf, MODIFIERS, X_LIMIT };
