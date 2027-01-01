/* Pubs récompensées du Tycoon.
 * Web : Google H5 Games Ads (adBreak type « reward ») avec l'identifiant AdSense réglé dans l'admin.
 * App (App Store / Play Store) : si l'app native expose window.K13Native.rewardedAd(name), c'est elle qui passe la pub (AdMob).
 * K13Ads.reward(name) → Promise<'viewed' | 'dismissed' | 'cancelled' | 'unavailable'> : la récompense n'est demandée au serveur que sur 'viewed'.
 */
(function () {
  let cfg = null, loaded = false, warmed = false;
  window.adsbygoogle = window.adsbygoogle || [];
  // Fonctions de l'API Google (placées avant le script, comme le demande la doc)
  window.adBreak = window.adConfig = window.adBreak || function (o) { window.adsbygoogle.push(o); };

  function init(c) {
    if (c && window.K13Native?.warmAd && !warmed) { warmed = true; setTimeout(window.K13Native.warmAd, 6000); } // première pub prête d'avance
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
  // Attente : la pub arrive, on le montre tout de suite (et on peut renoncer). L'écran reste derrière la pub, puis
  // laisse la place à la récompense.
  let box = null;
  const wait = {
    open(onCancel) {
      wait.close();
      box = document.createElement('div'); box.className = 'ad-wait'; box.setAttribute('role', 'status');
      box.innerHTML = '<div class="ad-card"><div class="ad-spin"><i></i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z"/></svg></div><b>Ta pub arrive…</b><small>Regarde-la jusqu\'au bout pour gagner ta récompense</small><button type="button">Annuler</button></div>';
      box.querySelector('button').onclick = () => { onCancel(); wait.close(); };
      document.body.appendChild(box);
    },
    shown() { if (box) { box.classList.add('on'); box.querySelector('b').textContent = 'On vérifie ta récompense…'; box.querySelector('small').textContent = ''; } },
    close() { if (box) { box.remove(); box = null; } },
  };
  const ready = () => !!cfg && (!!window.K13Native?.rewardedAd || loaded);

  function reward(name) {
    if (!cfg) return Promise.resolve('unavailable');
    return new Promise(resolve => {
      let off = false, out = false;
      const end = r => { if (!out) { out = true; if (r !== 'viewed') wait.close(); resolve(r); } }; // vue : l'appelant ferme après la récompense
      wait.open(() => { off = true; end('cancelled'); });
      play(name, { shown: wait.shown, cancelled: () => off }).then(r => end(r === true ? 'viewed' : r || 'dismissed'), () => end('unavailable'));
    });
  }
  function play(name, on) {
    if (window.K13Native?.rewardedAd) return Promise.resolve(window.K13Native.rewardedAd(name, on));
    return new Promise(resolve => {
      let shown = false, done = false;
      const end = r => { if (!done) { done = true; window.K13Audio?.duck(false); resolve(r); } };
      // Pas de réponse de Google (bloqueur de pub, pas de pub dispo) : on n'attend pas indéfiniment
      const t = setTimeout(() => { if (!shown) end('unavailable'); }, 8000);
      try {
        window.adBreak({
          type: 'reward', name: String(name || 'reward').slice(0, 40),
          beforeAd: () => { shown = true; window.K13Audio?.duck(true); },
          beforeReward: showAdFn => { clearTimeout(t); if (on.cancelled()) return end('cancelled'); shown = true; on.shown(); showAdFn(); },
          adViewed: () => end('viewed'),
          adDismissed: () => end('dismissed'),
          adBreakDone: () => { clearTimeout(t); end(shown ? 'dismissed' : 'unavailable'); },
        });
      } catch { clearTimeout(t); end('unavailable'); }
    });
  }
  window.K13Ads = { init, reward, ready, done: wait.close };
})();
