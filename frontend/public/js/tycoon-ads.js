/* Pubs récompensées du Tycoon.
 * Web : Google H5 Games Ads (adBreak type « reward ») avec l'identifiant AdSense réglé dans l'admin.
 * App (App Store / Play Store) : si l'app native expose window.K13Native.rewardedAd(name), c'est elle qui passe la pub (AdMob).
 * K13Ads.reward(name) → Promise<'viewed' | 'dismissed' | 'unavailable'> : la récompense n'est demandée au serveur que sur 'viewed'.
 */
(function () {
  let cfg = null, loaded = false;
  window.adsbygoogle = window.adsbygoogle || [];
  // Fonctions de l'API Google (placées avant le script, comme le demande la doc)
  window.adBreak = window.adConfig = window.adBreak || function (o) { window.adsbygoogle.push(o); };

  function init(c) {
    cfg = c || null;
    if (!cfg || loaded || window.K13Native?.rewardedAd || !cfg.client) return;
    loaded = true;
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(cfg.client)}`;
    s.crossOrigin = 'anonymous';
    s.setAttribute('data-ad-frequency-hint', '30s');
    if (cfg.test) s.setAttribute('data-adbreak-test', 'on');
    document.head.appendChild(s);
    window.adConfig({ preloadAdBreaks: 'on', sound: 'on' });
  }
  const ready = () => !!cfg && (!!window.K13Native?.rewardedAd || loaded);

  function reward(name) {
    if (!cfg) return Promise.resolve('unavailable');
    if (window.K13Native?.rewardedAd) return Promise.resolve(window.K13Native.rewardedAd(name)).then(r => (r === true || r === 'viewed' ? 'viewed' : r || 'dismissed')).catch(() => 'unavailable');
    return new Promise(resolve => {
      let shown = false, done = false;
      const end = r => { if (!done) { done = true; window.K13Audio?.duck(false); resolve(r); } };
      // Pas de réponse de Google (bloqueur de pub, pas de pub dispo) : on n'attend pas indéfiniment
      const t = setTimeout(() => { if (!shown) end('unavailable'); }, 8000);
      try {
        window.adBreak({
          type: 'reward', name: String(name || 'reward').slice(0, 40),
          beforeAd: () => { shown = true; window.K13Audio?.duck(true); },
          beforeReward: showAdFn => { shown = true; clearTimeout(t); showAdFn(); },
          adViewed: () => end('viewed'),
          adDismissed: () => end('dismissed'),
          adBreakDone: () => { clearTimeout(t); end(shown ? 'dismissed' : 'unavailable'); },
        });
      } catch { clearTimeout(t); end('unavailable'); }
    });
  }
  window.K13Ads = { init, reward, ready };
})();
