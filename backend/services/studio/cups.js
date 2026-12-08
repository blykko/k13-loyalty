'use strict';
/**
 * Catalogue des types de compétitions et des situations de post du Studio.
 * Les clés servent d'étiquettes dans la banque de textes (captions/*.js) :
 * un texte étiqueté « fncs,heats » n'est proposé que pour ces compétitions,
 * un texte étiqueté « * » convient à toutes.
 */

// Types de compétitions (Fortnite et Brawl Stars)
const CUPS = {
  fncs:    { label: 'FNCS', game: 'fortnite' },
  div:     { label: 'Division Cup', game: 'fortnite' },
  heats:   { label: 'Heats', game: 'fortnite' },
  grand:   { label: 'Grande Finale FNCS', game: 'fortnite' },
  globals: { label: 'FNCS Globals', game: 'fortnite' },
  eval:    { label: 'Eval Cup', game: 'fortnite' },
  victory: { label: 'Victory Cup', game: 'fortnite' },
  cash:    { label: 'Cash Cup', game: 'fortnite' },
  reload:  { label: 'Reload', game: 'fortnite' },
  zb:      { label: 'Zero Build', game: 'fortnite' },
  ewc:     { label: 'Esports World Cup', game: 'fortnite' },
  lan:     { label: 'LAN', game: 'fortnite' },
  bs:      { label: 'Brawl Stars', game: 'brawlstars' },
  autre:   { label: 'Autre compétition', game: 'fortnite' },
};

// Formats (étiquettes supplémentaires : un texte « duo » va à toutes les cups jouées en duo)
const FORMATS = { solo: 'Solo', duo: 'Duo', trio: 'Trio', squad: 'Squad' };

// Situations : ce que le post raconte
const KINDS = {
  gameday:   'Annonce avant la cup (gameday)',
  live_top1: 'Top 1 en pleine cup',
  live:      'Point en cours de cup',
  result:    'Résultat final',
  qualif:    'Qualification',
  cash:      'Cash / gains',
  miss:      'Pas qualifié / défaite',
  final:     'Annonce d\'une finale',
  planning:  'Planning de la semaine',
};
// Situations créées par un autre module (le planning arrive du module Planning, pas du formulaire)
const AUTO_KINDS = ['planning'];

// Hashtag par défaut et hashtags partenaires possibles
const HASHTAGS = ['#K13WIN', '#K13xATK'];

// Type de cup et format devinés d'après le nom (planning, formulaire sans choix)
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

// Ton du texte des résultats (« auto » : deviné d'après la meilleure place)
const TONES = { exceptionnel: '🌟 Exceptionnel', positif: '😊 Positif', neutre: '😐 Neutre', negatif: '😔 Négatif' };

module.exports = { TONES, guessCup, guessFormat, CUPS, FORMATS, KINDS, AUTO_KINDS, HASHTAGS };
