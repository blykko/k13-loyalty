'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const path = require('path');
const { createConfig } = require('../backend/services/community/config');
const { createJersey } = require('../backend/services/community/jersey');
const { createGrinders } = require('../backend/services/community/grinders');
const { SETTINGS } = require('../backend/services/community/defaults');

const kvStore = () => { const kv = {}; return { getKV: k => kv[k], setKV: (k, v) => { kv[k] = v; } }; };
const ULTRA = SETTINGS.roles.ultra, FN = SETTINGS.roles.grinderFortnite;
function fakeGuild(members) {
  return {
    async member(id) { const m = members[id]; return m ? { id, name: m.name, roles: { has: r => m.roles.includes(r) } } : null; },
    async addRole(id, r) { members[id].roles.push(r); },
  };
}
const flat = p => JSON.stringify({ c: p.content, e: (p.embeds || []).map(e => e.toJSON?.() || e), k: (p.components || []).map(c => c.toJSON?.() || c) });

function setup(date, { orders = [], members = {}, linked = [] } = {}) {
  const config = createConfig(kvStore());
  const guild = fakeGuild(members);
  const jersey = createJersey({
    config, guild, now: () => new Date(date), siteUrl: () => 'https://loyalty.k13-esport.com',
    soldSince: () => orders.length, ownsOrder: id => orders.includes(id),
  });
  const grinders = createGrinders({ store: { upsertTier() {} }, config, guild, jersey, loyalty: { reward: () => false, isLinked: id => linked.includes(id) }, now: () => new Date(date) });
  return { config, jersey, grinders };
}

test('maillot : rien ne fuite avant l\'ouverture des précommandes', async () => {
  const { jersey, grinders } = setup('2026-12-10T12:00:00Z', { members: { g: { name: 'G', roles: [] } } });
  assert.equal(jersey.live(), false);
  assert.equal(jersey.embed(), null);
  assert.deepEqual(await jersey.publicInfo('g'), { live: false }, 'le site ne reçoit rien');
  const r = await grinders.accept({ memberId: 'g', gameId: 'fortnite' });
  const dm = flat(r.dmPayload);
  assert.doesNotMatch(dm, /maillot|produit|k13-esport\.com\/produit|2027/i, 'aucune mention du maillot ni du lien');
  assert.match(dm, /loyalty\.k13-esport\.com\/\?src=grinder-accepte/, 'redirigé vers K13 Loyalty');
  const btns = JSON.parse(dm).k[0].components.map(c => c.label);
  assert.deepEqual(btns, ['Jouer sur K13 Loyalty', 'Boutique K13'], '2 boutons : K13 Loyalty et la boutique');
  assert.match(dm, /k13-esport\.com\/boutique\?utm_source=discord/);
  assert.match(dm, /Lie ton Discord sur K13 Loyalty/);
  assert.doesNotMatch(flat(r.welcomePayload), /maillot/i);
});

test('maillot : mis en avant aux grinders une fois les commandes ouvertes, jamais aux acheteurs', async () => {
  const members = { g: { name: 'G', roles: [] }, ultra: { name: 'U', roles: [ULTRA] }, buyer: { name: 'B', roles: [] } };
  const { jersey, grinders, config } = setup('2027-01-16T10:00:00Z', { members, orders: ['buyer', 'x', 'y'], linked: ['g'] });
  assert.equal(jersey.live(), true);
  assert.equal(jersey.sold(), 83, '80 ventes déjà faites + 3 commandes du site');
  assert.match(jersey.url('classement'), /produit\?p=maillot-2027&utm_source=discord&utm_medium=bot&utm_campaign=classement/);

  const r = await grinders.accept({ memberId: 'g', gameId: 'fortnite' });
  const dm = flat(r.dmPayload);
  assert.match(dm, /Maillot officiel 2027 · 50 €/);
  assert.match(dm, /\+20.000 ⚡/);
  assert.match(dm, /Ultra K13/);
  assert.match(dm, /83\*\* maillots commandés cette saison, objectif \*\*250/);
  assert.match(dm, /utm_campaign=grinder-accepte","label":"Commander mon maillot"/);
  assert.doesNotMatch(dm, /Lie ton Discord/, 'compte déjà lié : pas de rappel');
  assert.match(flat(r.welcomePayload), /Commander mon maillot/);

  for (const id of ['ultra', 'buyer']) {
    assert.equal(await jersey.owns(id), true);
    const p = await grinders.push(id, 'semaine', { embed: true });
    assert.doesNotMatch(flat(p), /maillot/i, `${id} : déjà acheteur, on ne le relance pas`);
  }
  const info = await jersey.publicInfo('g');
  assert.equal(info.live, true);
  assert.equal(info.owned, false);
  assert.equal(info.goal, 250);

  // Désactivable et fermable depuis l'admin
  config.saveSettings({ jersey: { closesOn: '2027-01-15' } });
  assert.equal(jersey.live(), false);
  config.saveSettings({ jersey: { closesOn: '', enabled: false } });
  assert.equal(jersey.live(), false);
  config.saveSettings({ jersey: { enabled: true, showCount: false } });
  assert.equal(jersey.progressLine(), '');
});

test('site et admin : scripts sans erreur de syntaxe', () => {
  for (const f of ['app.js', 'admin.js', 'admin-community.js', 'admin-server.js', 'admin-tycoon.js', 'tycoon.js', 'tycoon-engine.js', 'tycoon-art.js']) {
    execFileSync(process.execPath, ['--check', path.join(__dirname, '../frontend/public/js', f)]);
  }
});
