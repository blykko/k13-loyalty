'use strict';
// Pubs récompensées (js/native.js) : la récompense ne dépend pas de l'ordre des signaux d'AdMob, et n'est donnée qu'à la fermeture
const test = require('node:test'), assert = require('node:assert'), vm = require('vm'), fs = require('fs'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '../frontend/public/js/native.js'), 'utf8');

function phone({ show, prepare, platform = 'ios', consent = 'OBTAINED' }) {
  const L = {}, log = [], emit = (n, v) => (L[n] || []).slice().forEach(f => f(v));
  const P = { AdMob: {
    requestConsentInfo: async () => ({ status: consent, canRequestAds: consent !== 'REQUIRED', isConsentFormAvailable: true }),
    showConsentForm: async () => { log.push('form'); return { status: 'OBTAINED', canRequestAds: true }; },
    initialize: async () => {}, trackingAuthorizationStatus: async () => ({ status: 'authorized' }),
    prepareRewardVideoAd: async () => { log.push('prepare'); if (prepare) await prepare(log); },
    addListener: async (n, f) => { (L[n] = L[n] || []).push(f); return { remove() { L[n] = L[n].filter(x => x !== f); } }; },
    showRewardVideoAd: () => { log.push('show'); return show(emit, log); },
  } };
  const w = { Capacitor: { isNativePlatform: () => true, Plugins: P, getPlatform: () => platform }, addEventListener() {}, dispatchEvent() {} };
  const fast = (f, ms, ...a) => setTimeout(f, ms > 15e3 ? 3000 : ms / 10, ...a);
  vm.runInNewContext(SRC, { window: w, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, console: { warn() {}, log() {} }, setTimeout: fast, clearTimeout, Event: class {}, URLSearchParams, crypto: {},
    fetch: async () => ({ json: async () => ({ ok: true, config: { admob: { ios: 'u', android: 'u', test: false } } }) }) });
  return { N: w.K13Native, log };
}
const later = (ms, f) => setTimeout(f, ms);

test('iPhone : fin de lecture signalée avant la récompense, fermeture ensuite → récompense', async () => {
  let closed = false;
  const { N } = phone({ show: emit => new Promise(ok => later(5, () => { emit('onRewardedVideoAdShowed'); ok({ amount: 1 }); later(5, () => emit('onRewardedVideoAdReward', {})); later(40, () => { closed = true; emit('onRewardedVideoAdDismissed'); }); })) });
  let shown = 0; assert.equal(await N.rewardedAd('x2', { shown: () => shown++ }), 'viewed'); assert.ok(closed, 'résultat donné après la fermeture'); assert.equal(shown, 1);
});
test('signal de récompense arrivé juste après la fermeture → récompense', async () => {
  const { N } = phone({ platform: 'android', show: emit => new Promise(() => later(5, () => { emit('onRewardedVideoAdDismissed'); later(20, () => emit('onRewardedVideoAdReward', {})); })) });
  assert.equal(await N.rewardedAd('x2'), 'viewed');
});
test('pub fermée avant la fin → pas de récompense (et pas « pas de pub »)', async () => {
  const { N } = phone({ show: emit => new Promise((_, no) => later(5, () => { const e = new Error('Rewarded ad dismissed before earning a reward.'); e.code = 'REWARDED_AD_CANCELLED'; no(e); emit('onRewardedVideoAdDismissed'); })) });
  assert.equal(await N.rewardedAd('x2'), 'dismissed');
});
test('pas de pub : un nouvel essai, puis « indisponible » avec la raison', async () => {
  const { N, log } = phone({ prepare: () => { throw new Error('No fill'); }, show: () => assert.fail('rien à montrer') });
  assert.equal(await N.rewardedAd('x2'), 'unavailable'); assert.equal(N.adError, 'No fill'); assert.equal(log.filter(x => x === 'prepare').length, 2);
});
test('pub préparée d\'avance : rien à recharger au toucher ; attente annulée : pub gardée', async () => {
  const { N, log } = phone({ show: emit => new Promise(ok => later(2, () => { ok({}); emit('onRewardedVideoAdDismissed'); })) });
  await N.warmAd(); assert.deepEqual(log, ['prepare']);
  assert.equal(await N.rewardedAd('x2', { cancelled: () => true }), 'cancelled'); assert.deepEqual(log, ['prepare']);
  assert.equal(await N.rewardedAd('x2'), 'viewed'); assert.deepEqual(log.slice(0, 2), ['prepare', 'show']);
});
test('préparation silencieuse : jamais de fenêtre de choix avant que le joueur demande une pub', async () => {
  const { N, log } = phone({ consent: 'REQUIRED', show: () => {} });
  await N.warmAd(); assert.deepEqual(log, []);
});
