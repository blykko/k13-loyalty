// Rappels sur le téléphone (tickets pleins, event du soir) : ce qui est programmé, et quand
process.env.TZ = 'Europe/Paris';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const E = require('../frontend/public/js/tycoon-engine.js');

const src = fs.readFileSync(path.join(__dirname, '../frontend/public/js/tycoon-notif.js'), 'utf8');
function load(lang = 'fr') {
  const w = { TycoonEngine: E, K13_LANG: lang };
  new Function('window', 'document', 'localStorage', src)(w, { addEventListener() {}, getElementById: () => null }, { getItem: () => null, setItem() {} });
  return w.K13Notif;
}
const paris = (d, h, m = 0) => new Date(2027, 0, d, h, m).getTime(); // janvier 2027, heure de Paris (TZ ci-dessus)
function org(now, spent = E.TICKET_MAX) {
  const s = E.create(now); s.tuto = E.TUTO_DONE;
  assert.ok(s.players.length, 'une nouvelle orga a un joueur');
  for (const t of s.teams) { t.tickets = E.TICKET_MAX - spent; t.ticketAt = now; }
  return s;
}
const ALL = { tk: true, ev: true };
const hm = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

test('Rappels : rien sans accord, ni pendant le tuto', () => {
  const N = load(), now = paris(5, 14), s = org(now);
  assert.deepStrictEqual(N.plan(s, now, {}), []);
  s.tuto = 0; assert.deepStrictEqual(N.plan(s, now, ALL), []);
});

test('Rappels : tickets pleins à l\'heure exacte, et 10 min avant les 3 prochains events', () => {
  const N = load(), now = paris(5, 14), s = org(now), l = N.plan(s, now, ALL);
  assert.deepStrictEqual(l.map(x => [x.id, new Date(x.at).getDate(), hm(x.at), x.open]), [[201, 5, '18:20', 'event'], [202, 6, '18:20', 'event'], [203, 7, '18:20', 'event'], [101, 5, '16:00', 'cup']]);
  assert.match(l[0].title, /Event à 18 h 30/); assert.match(l[3].body, /^8 tournois à jouer/);
  assert.deepStrictEqual(N.plan(s, now, { tk: true }).map(x => x.id), [101]); assert.deepStrictEqual(N.plan(s, now, { ev: true }).map(x => x.id), [201, 202, 203]);
  assert.strictEqual(N.plan(org(now, 0), now, { tk: true }).length, 0, 'déjà plein : rien à annoncer');
});

test('Rappels : jamais la nuit, jamais deux coup sur coup', () => {
  const N = load();
  let now = paris(5, 22, 30), l = N.plan(org(now), now, { tk: true });
  assert.deepStrictEqual(l.map(x => [new Date(x.at).getDate(), hm(x.at)]), [[6, '09:00']], 'tickets pleins à 0 h 30 → 9 h');
  now = paris(5, 16, 5); l = N.plan(org(now), now, ALL); // pleins à 18 h 05, event à 18 h 20
  assert.deepStrictEqual(l.map(x => x.id), [201, 202, 203]); assert.match(l[0].body, /tickets sont pleins aussi/);
  now = paris(5, 18, 40); l = N.plan(org(now), now, { ev: true }); // event en cours : le prochain est demain
  assert.deepStrictEqual(l.map(x => new Date(x.at).getDate()), [6, 7, 8]);
});

test('Rappels : la rivale qui mène est citée', () => {
  const N = load(), now = paris(6, 14), s = org(now); s.stats.cups = 5; // un mercredi
  E.syncRival(s, now); assert.ok(s.rival, 'une rivale cette semaine');
  const r = E.rivalInfo(s, now + 2 * 36e5), l = N.plan(s, now, { tk: true });
  if (r.their > r.pts) assert.ok(l[0].body.includes(`${r.name} est devant toi`)); else assert.match(l[0].body, /avec tes équipes/);
});
