/* Esport Tycoon — graphismes : « complet » ou « fluide ».
 *   auto (par défaut)  complet, sauf sur un téléphone modeste ou un vieux moteur web ; et si le jeu voit qu'il rame, il passe
 *                      tout seul en fluide (il mesure les images par seconde pendant que tu joues)
 *   low / high         choix du joueur dans « Mon compte »
 * Le mode fluide garde tout le jeu : il enlève seulement les effets qui coûtent cher (respiration des persos, reflets,
 * particules, gros flous). Le code lit K13Gfx.lite ; le style lit la classe « lite » posée sur <html>.
 */
(function () {
  'use strict';
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* navigation privée */ } return null; };
  const KEY = 'et-gfx', SLOW = 'et-gfx-slow';
  // Moteur d'avant 2022 (WebView jamais mise à jour) ou petit téléphone
  const weak = () => (navigator.deviceMemory && navigator.deviceMemory <= 3) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4 && /Android/i.test(navigator.userAgent))
    || !(window.CSS && CSS.supports && CSS.supports('translate', '1px')) || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const G = {
    mode: ls(KEY) || 'auto', lite: false,
    apply() {
      G.lite = G.mode === 'low' || (G.mode !== 'high' && (ls(SLOW) === '1' || ls('et-lite') === '1' || !!weak()));
      document.documentElement.classList.toggle('lite', G.lite);
    },
    set(m) { G.mode = ['low', 'high'].includes(m) ? m : 'auto'; ls(KEY, G.mode); G.apply(); },
    // Mesure en jouant : 1,5 s de temps en temps. Trois mesures lentes d'affilée, et le jeu s'allège tout seul.
    watch() {
      if (G.on) return; G.on = true;
      let bad = 0, runs = 0;
      const probe = () => {
        if (G.lite || G.mode === 'high' || ++runs > 40) return;
        if (document.visibilityState !== 'visible') return setTimeout(probe, 8000);
        let n = 0, t0 = 0;
        const f = t => {
          if (!t0) t0 = t; n++;
          if (t - t0 < 1500) return requestAnimationFrame(f);
          const fps = (n - 1) * 1000 / (t - t0);
          bad = fps < 40 ? bad + 1 : 0;
          if (bad >= 3) { ls(SLOW, '1'); G.apply(); try { window.K13Trace && window.K13Trace(''); } catch { /* */ } return; }
          setTimeout(probe, bad ? 2500 : 15000);
        };
        requestAnimationFrame(f);
      };
      setTimeout(probe, 9000);
    },
  };
  G.apply();
  window.K13Gfx = G;
}());
