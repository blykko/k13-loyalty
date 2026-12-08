'use strict';
/**
 * Images officielles des cups (site de Fortnite) : lecture du JSON Epic et choix du tournoi le plus proche.
 * Aucune requête réseau : JSON simulé.
 */
const test = require('node:test');
const assert = require('node:assert');
const { parseTournaments, bestMatch, createEpicImages } = require('../backend/services/planning/epic-images');

const img = n => `https://cdn2.unrealengine.com/${n}.jpg`;
const JSON_EPIC = {
  _title: 'tournamentinformation',
  s44TriosCash: { tournament_info: { tournament_display_id: 's44_trios_cash', long_format_title: 'Trios Cash Cup', playlist_tile_image: img('trios44') } },
  s40TriosCash: { tournament_info: { tournament_display_id: 's40_trios_cash', long_format_title: 'Trios Cash Cup', playlist_tile_image: img('trios40') } },
  s44TriosCashMobile: { tournament_info: { tournament_display_id: 's44_trios_cash_mobile', long_format_title: 'Trios Cash Mobile Cup', playlist_tile_image: img('mobile') } },
  s43Perfeval: { tournament_info: { tournament_display_id: 's43_perfeval', long_format_title: 'Fortnite Performance Evaluation', loading_screen_image: '//cdn2.unrealengine.com/eval.jpg' } },
  s42Victory: { tournament_info: { tournament_display_id: 's42_solo_victory', long_format_title: 'Solo Victory Cup', playlist_tile_image: img('victory') } },
  piege: { tournament_info: { long_format_title: 'Cash Cup', playlist_tile_image: 'https://evil.example/x.jpg' } },
};

test('images Fortnite : tournoi le plus proche, saison la plus récente, pas de version mobile', () => {
  const list = parseTournaments(JSON_EPIC);
  assert.equal(list.length, 5, 'image hors CDN Epic ignorée');
  assert.equal(bestMatch('Trios Cash Cup', list).image, img('trios44'));
  assert.equal(bestMatch('Performance Evaluation', list).image, 'https://cdn2.unrealengine.com/eval.jpg');
  assert.equal(bestMatch('Eval Cup', list).id, 's43_perfeval');
  assert.equal(bestMatch('Solo Victory Cup', list).id, 's42_solo_victory');
  assert.equal(bestMatch('Trios Cash Mobile Cup', list).id, 's44_trios_cash_mobile');
  assert.equal(bestMatch('LAN Paris', list), null);
});

test('images Fortnite : JSON gardé en cache, site indisponible → null sans erreur', async () => {
  let calls = 0;
  const ok = createEpicImages({ fetchJson: async () => { calls++; return JSON_EPIC; } });
  assert.equal(await ok.find('Trios Cash Cup'), img('trios44'));
  assert.equal(await ok.find('Solo Victory Cup'), img('victory'));
  assert.equal(calls, 1);
  const down = createEpicImages({ fetchJson: async () => { throw new Error('HTTP 503'); } });
  assert.equal(await down.find('Trios Cash Cup'), null);
});
