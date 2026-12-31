'use strict';
// Traductions du jeu : fichiers lisibles, mêmes parties variables qu'en anglais, langue du téléphone reconnue
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const JS = path.join(__dirname, '../frontend/public/js');
const run = (langs, stored) => {
  const w = { document: { documentElement: {}, createElement: () => ({}), head: { appendChild() {} }, body: null, addEventListener() {} }, navigator: { languages: langs, language: langs[0] }, localStorage: { getItem: () => stored || null, setItem() {} }, MutationObserver: class { observe() {} }, alert() {}, confirm() {}, prompt() {}, location: {}, console, Intl };
  w.window = w; vm.createContext(w);
  const load = f => vm.runInContext(fs.readFileSync(path.join(JS, f), 'utf8'), w);
  load('lang.js'); if (!/^(fr|en)$/.test(w.K13_LANG)) load(`lang/${w.K13_LANG}.js`); load('i18n.js'); return w;
};
test('langue du téléphone, choix gardé, anglais par défaut', () => {
  for (const [l, r] of [['fr-CA', 'fr'], ['es-MX', 'es'], ['pt-BR', 'pt'], ['ja-JP', 'ja'], ['ko', 'ko'], ['zh-TW', 'zht'], ['zh-Hant-HK', 'zht'], ['zh-CN', 'zh'], ['de-AT', 'de'], ['sv-SE', 'en']]) assert.equal(run([l]).K13_LANG, r, l);
  assert.equal(run(['ja-JP'], 'es').K13_LANG, 'es', 'le choix du joueur passe avant');
  assert.equal(run(['sv-SE', 'de-DE']).K13_LANG, 'de', '2e langue du téléphone');
});
test('traductions complètes et variables conservées', () => {
  const ph = x => (x.match(/\{\d\}/g) || []).sort().join();
  const ref = Object.keys(run(['es']).K13_DICT.d).length;
  for (const l of ['es', 'pt', 'de', 'ja', 'ko', 'zh-CN', 'zh-TW']) {
    const w = run([l]), X = w.K13_DICT;
    assert.ok(Object.keys(X.d).length >= ref - 60, l);
    for (const [en, t] of Object.entries(X.t)) assert.equal(ph(t), ph(en), `${l} : ${en}`);
    assert.notEqual(w.tr('Jouer'), 'Play', l); assert.notEqual(w.tr('Jouer'), 'Jouer', l);
    assert.ok(w.tr('Joue tes 8 tickets').includes('8'), l); assert.ok(!/joueur|player/i.test(w.tr('🎮 Joueurs')), l + ' ' + w.tr('🎮 Joueurs'));
  }
  assert.equal(run(['es-ES']).tr('Tout jouer · 6 équipes'), 'Jugar todo · 6 equipos'); assert.equal(run(['ko']).tr('6 équipes · 48 tournois'), '6팀 · 대회 48회');
  assert.equal(run(['en-US']).tr('🎮 Joueurs'), '🎮 Players'); assert.equal(run(['fr']).tr('Jouer'), 'Jouer');
});
