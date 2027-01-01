/* Pont vers l'app native (Capacitor, iOS / Android). Absent dans un navigateur : window.K13Native reste indéfini.
 * - purchase(product)  : achat intégré Apple / Google via RevenueCat → 'ok' | 'cancelled' | 'error'
 * - warmStore()        : prépare la boutique (connexion + prix) pour que la fenêtre de paiement s'ouvre sans attendre
 * - rewardedAd(name, on) : pub récompensée AdMob → 'viewed' | 'dismissed' | 'cancelled' | 'unavailable'
 * - warmAd()           : prépare la prochaine pub en silence pour qu'elle s'ouvre sans attendre
 * - login('apple')     : connexion Apple → jeton d'identité (vérifié par le serveur)
 * - webLogin(provider) : connexion Discord / Google par le navigateur sécurisé du téléphone → code de retour
 * - secret()           : secret de l'invité, gardé sur le téléphone (Preferences)
 * - notify             : rappels programmés sur le téléphone (absent si l'app installée est trop ancienne)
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
    if (!r.ok) return {}; // réseau coupé : on redemandera la prochaine fois
    cfg = r.config;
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
  let rcUser = null, warming = null;
  const IAP = ['gg_gems_p1', 'gg_gems_p2', 'gg_gems_p3', 'gg_gems_p4', 'gg_gems_starter', 'gg_offer_199', 'gg_offer_299', 'gg_offer_499'];
  const stock = new Map(); // produits déjà chargés chez Apple / Google
  const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('délai dépassé')), ms))]);
  async function purchases(userId) {
    if (!userId) throw new Error('pas connecté');
    if (!rcReady) rcReady = (async () => {
      const c = await config(), key = c.revenuecat && c.revenuecat[platform];
      if (!key || !P.Purchases) throw new Error('achats non configurés');
      await P.Purchases.configure({ apiKey: key, appUserID: String(userId) });
      rcUser = String(userId);
    })().catch(e => { rcReady = null; throw e; }); // un échec ne bloque pas les essais suivants
    await rcReady;
    checkSale();
    if (rcUser !== String(userId)) { await P.Purchases.logIn({ appUserID: String(userId) }); rcUser = String(userId); }
  }
  // Belgique : la vente de packs au hasard contre de l'argent y est interdite → même jeu, sans aucun achat en euros.
  // Le pays est celui du compte App Store / Google Play (les 8 achats y sont aussi fermés chez Apple).
  const NO_SALE = ['BEL', 'BE'];
  let saleAsked = false;
  async function checkSale() {
    if (saleAsked || !P.Purchases || !P.Purchases.getStorefront) return;
    saleAsked = true;
    try {
      const c = await P.Purchases.getStorefront(), no = NO_SALE.includes(String(c && c.countryCode || '').toUpperCase());
      try { no ? localStorage.setItem('k13-nosale', '1') : localStorage.removeItem('k13-nosale'); } catch { /* */ }
      if (no !== window.K13Native.noSale) { window.K13Native.noSale = no; window.dispatchEvent(new Event('k13-sale')); }
    } catch { saleAsked = false; } // pays inconnu : on redemandera
  }
  async function loadProducts(ids) {
    await purchases(window.K13App?.me?.id);
    const { products } = await P.Purchases.getProducts({ productIdentifiers: ids, type: 'NON_SUBSCRIPTION' });
    for (const p of products || []) stock.set(p.identifier, p);
  }
  function warmStore() {
    if (stock.size || !window.K13App?.me?.id) return;
    if (!warming) warming = loadProducts(IAP).catch(e => console.warn('[Achat] préparation', e && e.message)).finally(() => { warming = null; });
    return warming;
  }
  async function purchase(product) {
    try {
      if (warming) await within(warming, 20000);
      if (!stock.has(product)) await within(loadProducts([product]), 20000);
      else await purchases(window.K13App?.me?.id);
      if (!stock.has(product)) return 'error';
      await P.Purchases.purchaseStoreProduct({ product: stock.get(product) });
      return 'ok';
    } catch (e) {
      if (e && /non configurés/.test(e.message || '')) return 'unset';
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
      // Europe : choix du joueur sur ses données (message Google créé dans AdMob › Confidentialité et messages), avant toute pub
      if (P.AdMob.requestConsentInfo) {
        let i = await P.AdMob.requestConsentInfo().catch(e => { console.warn('[Consentement]', e && e.message); return null; });
        if (i && i.status === 'REQUIRED' && i.isConsentFormAvailable) i = await P.AdMob.showConsentForm().catch(() => i);
        window.K13Native.adChoices = !!i && i.privacyOptionsRequirementStatus === 'REQUIRED';
        // Sans réponse utilisable, pas de vraie pub (les pubs de test restent possibles)
        if (!(c.admob && c.admob.test) && !(i && i.canRequestAds)) throw new Error('consentement manquant');
      }
      await P.AdMob.initialize({ initializeForTesting: !!(c.admob && c.admob.test) });
      // iOS : demande d'autorisation de suivi (ATT) avant la première pub, une seule fois
      if (platform === 'ios' && P.AdMob.trackingAuthorizationStatus) {
        const st = await P.AdMob.trackingAuthorizationStatus().catch(() => null);
        if (st && st.status === 'notDetermined') await P.AdMob.requestTrackingAuthorization().catch(() => {});
      }
    })().catch(e => { adReady = null; throw e; }); // redemandé à la prochaine pub
    return adReady;
  }
  // « Mes choix de pub » (Mon compte) : le joueur peut changer d'avis à tout moment
  async function adPrivacy() { try { await admob(); await P.AdMob.showPrivacyOptionsForm(); return true; } catch (e) { console.warn('[Consentement]', e && e.message); return false; } }
  // Une pub est gardée prête d'avance : au toucher, elle s'ouvre tout de suite. Google l'oublie au bout d'1 h.
  let adLoad = null, adAt = 0;
  const AD_LIFE = 50 * 60e3;
  function loadAd() {
    if (adAt && Date.now() - adAt < AD_LIFE) return Promise.resolve();
    if (!adLoad) adLoad = (async () => {
      const c = await config(), id = c.admob && c.admob[platform];
      if (!id) throw new Error('pub non configurée');
      adAt = 0;
      await P.AdMob.prepareRewardVideoAd({ adId: id, isTesting: !!c.admob.test });
      adAt = Date.now();
    })().finally(() => { adLoad = null; });
    return adLoad;
  }
  // Préparation silencieuse : jamais de fenêtre (choix de pub, suivi iPhone) tant que le joueur n'a pas demandé une pub
  async function warmAd() {
    try {
      if (!P.AdMob) return;
      if (!adReady) {
        const c = await config();
        if (!(c.admob && c.admob[platform])) return;
        if (P.AdMob.requestConsentInfo) { const i = await P.AdMob.requestConsentInfo(); if (!i || i.status === 'REQUIRED' || (!c.admob.test && !i.canRequestAds)) return; }
        if (platform === 'ios' && P.AdMob.trackingAuthorizationStatus) { const st = await P.AdMob.trackingAuthorizationStatus(); if (st && st.status === 'notDetermined') return; }
      }
      await admob(); await loadAd();
    } catch (e) { console.warn('[Pub] préparation', e && e.message); }
  }
  // on.shown : la pub est à l'écran · on.cancelled() : le joueur a fermé l'attente
  // Le résultat n'est donné qu'une fois la pub FERMÉE. Selon le téléphone, le signal « récompense » arrive avant ou après
  // la fin de showRewardVideoAd : on écoute les deux, l'un ou l'autre suffit.
  async function rewardedAd(name, on = {}) {
    window.K13Native.adError = '';
    const hs = [], stop = () => (on.cancelled && on.cancelled());
    let ducked = false, rewarded = false;
    try {
      await admob();
      if (stop()) return 'cancelled';
      await within(loadAd(), 20000).catch(async e => { // un raté (réseau, pas de pub sur le moment) : un seul nouvel essai
        if (/délai/.test(e.message || '') || stop()) throw e;
        await new Promise(r => setTimeout(r, 1200)); return within(loadAd(), 12000);
      });
      if (stop()) return 'cancelled'; // la pub reste prête pour la prochaine fois
      let close, fail; const closed = new Promise((ok, no) => { close = ok; fail = no; });
      hs.push(await P.AdMob.addListener('onRewardedVideoAdShowed', () => on.shown && on.shown()),
        await P.AdMob.addListener('onRewardedVideoAdReward', () => { rewarded = true; }),
        await P.AdMob.addListener('onRewardedVideoAdDismissed', () => close()),
        await P.AdMob.addListener('onRewardedVideoAdFailedToShow', e => fail(new Error((e && e.message) || 'affichage impossible'))));
      adAt = 0; window.K13Audio?.duck(true); ducked = true;
      P.AdMob.showRewardVideoAd().then(() => { rewarded = true; setTimeout(close, 180e3); }, // secours : fermeture jamais signalée
        e => (/REWARDED_AD_CANCELLED/.test(String(e && e.code)) || /before earning/i.test(String(e && e.message)) ? close() : fail(e)));
      await closed;
      if (!rewarded) await new Promise(r => setTimeout(r, 700)); // signal de récompense arrivé juste après la fermeture
      return rewarded ? 'viewed' : 'dismissed';
    } catch (e) { // raison exacte gardée pour les stats (consentement, pas de pub, compte AdMob…)
      if (rewarded) return 'viewed';
      window.K13Native.adError = String((e && (e.message || e.code)) || 'inconnue').slice(0, 60);
      console.warn('[Pub]', e && e.message); return 'unavailable';
    } finally {
      hs.forEach(h => h && h.remove && h.remove()); if (ducked) window.K13Audio?.duck(false);
      setTimeout(warmAd, 1500); // la suivante se prépare déjà
    }
  }

  // ── Connexion Apple (Capgo Social Login) ────────────────────────────────────────────────────────────
  async function social() {
    if (!loginReady) loginReady = P.SocialLogin.initialize({ apple: {} }).catch(e => { loginReady = null; throw e; });
    return loginReady;
  }
  async function login(provider) {
    await social();
    const r = await P.SocialLogin.login({ provider, options: { scopes: ['email', 'name'] } });
    const res = r && r.result;
    const tok = res && (res.idToken || (res.authentication && res.authentication.idToken));
    if (!tok) throw new Error('Connexion annulée.');
    return tok;
  }

  // ── Connexion Discord / Google : même connexion que le site, ouverte dans Safari intégré (Chrome sur Android) ──
  // Le serveur rouvre l'app avec esporttycoon://auth?code=… ; l'app échange ce code contre sa session.
  let waitBack = null;
  if (P.App) P.App.addListener('appUrlOpen', ev => {
    const u = String(ev && ev.url || '');
    if (!/^esporttycoon:\/\/auth/.test(u) || !waitBack) return;
    const q = new URLSearchParams(u.split('?')[1] || ''), w = waitBack; waitBack = null;
    if (P.Browser) P.Browser.close().catch(() => {});
    q.get('code') ? w.ok(q.get('code')) : w.ko(new Error(q.get('error') === 'access_denied' ? 'Connexion annulée.' : 'La connexion n\'a pas abouti, réessaie.'));
  });
  async function webLogin(provider) {
    if (!P.Browser || !P.App) throw new Error('Mets l\'app à jour pour te connecter avec ' + (provider === 'google' ? 'Google' : 'Discord') + '.');
    const r = await fetch('/api/app/web/start', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider }) }).then(x => x.json());
    if (!r.ok) throw new Error(r.message || 'Connexion impossible.');
    const code = new Promise((ok, ko) => { waitBack = { ok, ko }; });
    // Fermé par la personne sans finir : on abandonne
    const fin = P.Browser.addListener('browserFinished', () => setTimeout(() => { if (waitBack) { const w = waitBack; waitBack = null; w.ko(new Error('Connexion annulée.')); } }, 800));
    await P.Browser.open({ url: r.url, presentationStyle: 'popover' });
    try { return await code; } finally { Promise.resolve(fin).then(h => h && h.remove && h.remove()).catch(() => {}); }
  }

  // ── Bouton ou geste « Retour » d'Android : ferme ce qui est ouvert ; au QG, l'app passe en arrière-plan ──
  if (platform === 'android' && P.App) P.App.addListener('backButton', () => { let done = false; try { done = !!(window.Tycoon && window.Tycoon.back && window.Tycoon.back()); } catch { /* */ } if (!done && P.App.minimizeApp) P.App.minimizeApp(); });

  // ── Retour haptique (packs, récompenses) : Taptic Engine sur iPhone, vibreur sur Android ──
  function haptic(kind) {
    try {
      if (!P.Haptics) return;
      if (kind === 'success' || kind === 'warning') return P.Haptics.notification({ type: kind.toUpperCase() });
      if (kind === 'tick') return P.Haptics.selectionChanged();
      P.Haptics.impact({ style: kind === 'heavy' ? 'HEAVY' : kind === 'medium' ? 'MEDIUM' : 'LIGHT' });
    } catch { /* */ }
  }

  // ── Rappels (notifications locales) : programmés par le téléphone, sans serveur ──
  const LN = P.LocalNotifications;
  const notify = LN ? {
    async status() { const r = await LN.checkPermissions(); return /^prompt/.test(r.display) ? 'prompt' : r.display; }, // 'granted' | 'denied' | 'prompt'
    async ask() { return (await LN.requestPermissions()).display; },
    // Remplace tous les rappels programmés par cette liste : [{ id, at (ms), title, body, open }]
    async set(list) {
      await LN.cancelAll();
      if (!list.length || (await this.status()) !== 'granted') return false; // schedule() demanderait l'autorisation de lui-même
      if (platform === 'android') await LN.createChannel({ id: 'rappels', name: window.K13_LANG === 'fr' ? 'Rappels du jeu' : 'Game reminders', importance: 3 }).catch(() => {});
      // isExactNotification: false → sinon Android ouvre l'écran de réglage « Alarmes et rappels »
      await LN.schedule({ notifications: list.map(n => ({ id: n.id, title: n.title, body: n.body, channelId: 'rappels', isExactNotification: false, schedule: { at: new Date(n.at), allowWhileIdle: true }, extra: { open: n.open } })) });
      return true;
    },
    onTap(fn) { LN.addListener('localNotificationActionPerformed', ev => { if (ev && ev.actionId !== 'dismiss') fn(ev.notification && ev.notification.extra && ev.notification.extra.open); }); },
  } : null;

  window.K13Native = { noSale: (() => { try { return localStorage.getItem('k13-nosale') === '1'; } catch { return false; } })(), platform, purchase, warmStore, warmAd, rewardedAd, adPrivacy, login, webLogin, haptic, secret, config, notify };
})();
