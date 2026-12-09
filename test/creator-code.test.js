'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const cc = require('../backend/services/community/creator-code');

const img = f => fs.readFileSync(path.join(__dirname, 'fixtures', f));

test('code créateur : lu sur de vraies captures de la boutique Fortnite', { timeout: 120000 }, async () => {
  assert.equal((await cc.detect(img('boutique-k13e.png'), 'K13E')).found, true, 'fenêtre « Soutenir un créateur » en grand');
  assert.equal((await cc.detect(img('boutique-k13e-petit.png'), 'K13E')).found, true, 'capture de toute la boutique, code écrit en petit');
  assert.equal((await cc.detect(img('boutique-autre-code.png'), 'K13E')).found, false, 'autre code : pas validé');
  assert.ok(cc.codePattern('K13E').test('K13E') && !cc.codePattern('K13E').test('K13ESPORT'));
  await cc.stop();
});
