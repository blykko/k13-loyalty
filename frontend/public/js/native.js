/* Pont vers l'app native (Capacitor, iOS / Android). Absent dans un navigateur : window.K13Native reste indéfini.
 * - purchase(product)  : achat intégré Apple / Google via RevenueCat → 'ok' | 'cancelled' | 'error'
 * - rewardedAd(name)   : pub récompensée AdMob → 'viewed' | 'dismissed' | 'unavailable'
 * - login(provider)    : connexion Apple / Google → jeton d'identité (vérifié par le serveur)
 * - secret()           : secret de l'invité, gardé sur le téléphone (Preferences)
 * Les clés publiques (RevenueCat, AdMob, Google) viennent du serveur : GET /api/app/config.
 */
(function () {
  const Cap = window.Capacitor;
  if (!Cap || !Cap.isNativePlatform || !Cap.isNativePlatform()) return;
  const P = Cap.Plugins, platform = Cap.getPlatform(); // 'ios' | 'android'
  let cfg = null, rcReady = null, adReady = null, loginReady = null;

  async function config() {
    if (cfg) return cfg;
    const r = await fetch('/api/app/config', { credentials: 'same-origin' }).then(x => x.json()).catch(() => ({}));
    cfg = r.ok ? r.config : {};
    return cfg;
  }
  // Secret de l'invité : 48 caractères aléatoires, créés une fois et gardés dans l'app
  async function secret() {
    const k = 'gg-guest-secret';
    let v = (await P.Preferences.get({ key: k })).value;
    if (!v) {
      const b = new Uint8Array(32); crypto.getRandomValues(b);
      v = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
      await P.Preferences.set({ key: k, value: v });
    }
    return v;
  }

  // ── Achats (RevenueCat) ─────────────────────────────────────────────────────────────────────────────
  // L'identifiant RevenueCat = l'id du compte du jeu : le webhook sait à qui livrer
  let rcUser = null;
  async function purchases(userId) {
    if (!userId) throw new Error('pas connecté');
    if (!rcReady) rcReady = (async () => {
      const c = await config(), key = c.revenuecat && c.revenuecat[platform];
      if (!key || !P.Purchases) throw new Error('achats non configurés');
      await P.Purchases.configure({ apiKey: key, appUserID: String(userId) });
      rcUser = String(userId);
    })();
    await rcReady;
    if (rcUser !== String(userId)) { await P.Purchases.logIn({ appUserID: String(userId) }); rcUser = String(userId); }
  }
  async function purchase(product) {
    try {
      await purchases(window.K13App?.me?.id);
      const { products } = await P.Purchases.getProducts({ productIdentifiers: [product], type: 'NON_SUBSCRIPTION' });
      if (!products || !products.length) return 'error';
      await P.Purchases.purchaseStoreProduct({ product: products[0] });
      return 'ok';
    } catch (e) {
      if (e && /non configurés/.test(e.message || '')) return 'error';
      if (e && (e.userCancelled || e.code === '1' || /cancel/i.test(e.message || ''))) return 'cancelled';
      console.warn('[Achat]', e && e.message);
      return 'error';
    }
  }

  // ── Pubs récompensées (AdMob) ───────────────────────────────────────────────────────────────────────
  async function admob() {
    if (!adReady) adReady = (async () => {
      if (!P.AdMob) throw new Error('AdMob absent');
      const c = await config();
      await P.AdMob.initialize({ initializeForTesting: !!(c.admob && c.admob.test) });
      // iOS : demande d'autorisation de suivi (ATT) avant la première pub, une seule fois
      if (platform === 'ios' && P.AdMob.trackingAuthorizationStatus) {
        const st = await P.AdMob.trackingAuthorizationStatus().catch(() => null);
        if (st && st.status === 'notDetermined') await P.AdMob.requestTrackingAuthorization().catch(() => {});
      }
    })();
    return adReady;
  }
  async function rewardedAd() {
    try {
      await admob();
      const c = await config(), id = c.admob && c.admob[platform];
      if (!id) return 'unavailable';
      await P.AdMob.prepareRewardVideoAd({ adId: id, isTesting: !!c.admob.test });
      window.K13Audio?.duck(true);
      let rewarded = false;
      const h = await P.AdMob.addListener('onRewardedVideoAdReward', () => { rewarded = true; });
      try { await P.AdMob.showRewardVideoAd(); } finally { h.remove(); window.K13Audio?.duck(false); }
      return rewarded ? 'viewed' : 'dismissed';
    } catch (e) { console.warn('[Pub]', e && e.message); return 'unavailable'; }
  }

  // ── Connexion Apple / Google (Capgo Social Login) ───────────────────────────────────────────────────
  async function social() {
    if (!loginReady) loginReady = (async () => {
      const c = await config(), g = c.google || {};
      await P.SocialLogin.initialize({ apple: {}, google: { webClientId: g.web, iOSClientId: g.ios, mode: 'online' } });
    })();
    return loginReady;
  }
  async function login(provider) {
    await social();
    const r = await P.SocialLogin.login({ provider, options: provider === 'apple' ? { scopes: ['email', 'name'] } : { scopes: ['email', 'profile'] } });
    const res = r && r.result;
    const tok = res && (res.idToken || (res.authentication && res.authentication.idToken));
    if (!tok) throw new Error('Connexion annulée.');
    return tok;
  }

  window.K13Native = { platform, purchase, rewardedAd, login, secret, config };
})();
