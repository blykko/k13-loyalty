'use strict';
/**
 * /lancer : aperçu privé (rien n'est envoyé) ou envoi réel immédiat, admin uniquement,
 * modules désactivés signalés, une erreur d'un module n'arrête pas les autres.
 */
const test = require('node:test');
const assert = require('node:assert');
const { createLauncher, COMMAND, MODULES } = require('../backend/services/launch-command');
const { monthSummary } = require('../backend/services/compta/summary');

const ENTRIES = [
  { date: '2026-12-02', kind: 'recette', category: 'sponsor', net_cents: 50000, fee_cents: 0 },
  { date: '2026-12-03', kind: 'depense', category: 'materiel', net_cents: 12000, fee_cents: 0 },
];

function fakeModules(calls) {
  const mod = (service, extra = {}) => ({ get: () => ({ service, ...extra }), config: () => ({ channelId: '42' }) });
  return {
    planning: mod({
      async post() { calls.push('planning.post'); return { period: '7 DÉC – 13 DÉC' }; },
      week: () => ({ start: '2026-12-07', period: '7 DÉC – 13 DÉC', days: [{ date: '2026-12-07', label: 'LUNDI', dayLabel: 'Lundi 7 déc.', off: true, events: [] }] }),
      async preview() { return Buffer.from('png'); },
    }),
    sponsors: { get: () => null, config: () => ({}) },
    contrats: mod({ async tick() { calls.push('contrats.tick'); return { sent: [], asked: [] }; }, list: () => [{}, {}] }),
    compta: mod({
      async syncStripe() { calls.push('compta.sync'); return 3; },
      month: () => monthSummary(ENTRIES, '2026-12'), all: () => ENTRIES,
    }, { discord: { notifier: { async recap() { calls.push('compta.recap'); } } } }),
    idees: mod({ async build() { throw new Error('fortnite-api HTTP 503'); }, async post() { calls.push('idees.post'); return { errors: [] }; } }),
  };
}

function interaction({ module, mode = null, admin = true }) {
  const out = { replies: [], follow: [] };
  return Object.assign(out, {
    commandName: 'lancer', isChatInputCommand: () => true,
    memberPermissions: { has: () => admin }, member: { roles: { cache: new Set() } },
    options: { getString: k => ({ module, mode })[k] },
    reply: async r => out.replies.push(r), deferReply: async r => out.replies.push(r),
    followUp: async r => out.follow.push(r), editReply: async r => out.replies.push(r),
  });
}

test('commande : modules proposés, admin par défaut', () => {
  const json = COMMAND.toJSON();
  assert.equal(json.name, 'lancer');
  assert.equal(json.default_member_permissions, '8');
  assert.deepEqual(json.options[0].choices.map(c => c.value), ['tout', ...Object.keys(MODULES)]);
});

test('aperçu privé : tout en éphémère, rien n\'est envoyé', async () => {
  const calls = [];
  const l = createLauncher({ modules: fakeModules(calls), now: () => new Date('2026-12-08T10:00:00Z') });
  const i = interaction({ module: 'tout' });
  assert.equal(await l.handle(i), true);
  assert.deepEqual(calls, [], 'aucun envoi réel');
  assert.ok(i.follow.every(f => f.flags === 64), 'toutes les réponses sont privées');
  assert.equal(i.follow.length, 3, 'planning, contrats, compta');
  assert.ok(i.follow[0].files.length, 'visuel du planning joint');
  assert.match(i.follow[1].content, /fictif.*2 contrat/);
  assert.equal(i.follow[1].embeds.length, 3, 'rappels J-30, J-7, J-0');
  assert.ok(!JSON.stringify(i.follow[1].embeds).includes('discord.com/channels'), 'aucun vrai contrat');
  assert.equal(i.follow[2].files.length, 2, 'graphiques compta');
  const summary = i.replies.at(-1);
  assert.match(summary, /Aperçu privé/);
  assert.match(summary, /Rapports sponsors\*\* : désactivé \(`SPONSOR_REPORT_CHANNEL_ID`/);
  assert.match(summary, /Idées de contenu\*\* : fortnite-api HTTP 503/, 'une panne est signalée sans bloquer');
});

test('envoi réel : déclenche chaque module dans son salon', async () => {
  const calls = [];
  const l = createLauncher({ modules: fakeModules(calls) });
  const i = interaction({ module: 'tout', mode: 'envoyer' });
  await l.handle(i);
  assert.deepEqual(calls, ['planning.post', 'contrats.tick', 'compta.sync', 'compta.recap', 'idees.post']);
  const summary = i.replies.at(-1);
  assert.match(summary, /Envoi réel/);
  assert.match(summary, /Planning du 7 DÉC – 13 DÉC publié dans <#42>/);
  assert.match(summary, /Aucun rappel dû/);
  assert.match(summary, /3 mouvement\(s\) Stripe/);
  assert.equal(i.follow.length, 0);
});

test('un seul module, et refus hors admin', async () => {
  const calls = [];
  const l = createLauncher({ modules: fakeModules(calls), adminRoleIds: ['adm'] });
  const one = interaction({ module: 'planning', mode: 'envoyer' });
  await l.handle(one);
  assert.deepEqual(calls, ['planning.post']);
  const no = interaction({ module: 'tout', admin: false });
  await l.handle(no);
  assert.match(no.replies[0].content, /Réservé aux admins/);
  assert.deepEqual(calls, ['planning.post']);
  assert.equal(await l.handle({ isChatInputCommand: () => true, commandName: 'points' }), false);
});
