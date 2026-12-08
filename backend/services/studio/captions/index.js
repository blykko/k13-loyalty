'use strict';
/**
 * Banque de textes du Studio, écrite dans le ton des posts X de K13 (voir docs/studio-style-guide.md).
 * Chaque entrée : { id, kind, tags (null = toutes les cups), text }.
 */
const { KINDS } = require('../cups');

const SOURCES = [
  { gameday: require('./gameday') },
  require('./live'),
  require('./results'),
  require('./extra'),
  require('./planning'),
  require('./results-poster'),
  require('./gameday-cups'),
];

// « fncs,div | Texte ¶ suite » → { tags: ['fncs','div'], text: 'Texte\nsuite' }
function parseLine(line) {
  const i = line.indexOf('|');
  if (i < 0) return null;
  const tags = line.slice(0, i).trim();
  const text = line.slice(i + 1).trim().replace(/\s*¶\s*/g, '\n');
  if (!text) return null;
  return { tags: tags === '*' ? null : tags.split(',').map(t => t.trim()).filter(Boolean), text };
}

function loadBank(sources = SOURCES) {
  const bank = [];
  for (const source of sources) {
    for (const [kind, block] of Object.entries(source)) {
      if (!KINDS[kind]) throw new Error(`Situation inconnue dans la banque de textes : ${kind}`);
      for (const line of block.split('\n')) {
        const entry = parseLine(line);
        if (entry) bank.push({ id: bank.length + 1, kind, ...entry });
      }
    }
  }
  return bank;
}

module.exports = { loadBank, parseLine };
