/* Gains et bonnes nouvelles, sans bandeau : « +560 K 🪙 » apparaît sur fond transparent, monte jusqu'au solde et y disparaît.
 * K13Pop.win([{ k: 'coin' | 'gem' | 'usd' | 'fans' | 'boost', n: '560 K' }]) : un ou plusieurs gains
 * K13Pop.msg(texte)  : message « réussi » du jeu. S'il contient des gains, eux seuls s'envolent ; sinon le texte flotte un instant.
 */
(function () {
  const TO = { coin: 'tg-coins', gem: 'tg-gems', usd: 'tg-usd', fans: 'tg-fans', boost: 'tg-boost' };
  const KEY = { '🪙': 'coin', 'pièces': 'coin', '💎': 'gem', 'gemmes': 'gem', 'fans': 'fans' };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = null, busy = 0;
  addEventListener('pointerdown', e => { last = { x: e.clientX, y: e.clientY, t: Date.now() }; }, true);
  const layer = () => { let l = document.getElementById('k13-pops'); if (!l) { l = document.createElement('div'); l.id = 'k13-pops'; l.setAttribute('aria-live', 'polite'); document.body.appendChild(l); } return l; };
  const icon = k => (k === 'fans' ? '❤️' : window.K13Icon ? window.K13Icon(k) : '');

  function one(g, i) {
    const el = document.createElement('div'); el.className = `kpop k-${g.k}`;
    el.innerHTML = `<b></b>${icon(g.k)}`; el.firstChild.textContent = g.k === 'boost' ? g.n : `+${g.n}`;
    layer().appendChild(el);
    const W = innerWidth, H = innerHeight, w = el.offsetWidth, h = el.offsetHeight;
    const near = last && Date.now() - last.t < 4000; // part de l'endroit touché, sinon du milieu de l'écran
    const x0 = Math.max(w / 2 + 12, Math.min(W - w / 2 - 12, near ? last.x : W / 2)), y0 = Math.max(H * 0.3, Math.min(H * 0.72, near ? last.y - 34 : H * 0.48)) + i * (h + 6);
    const t = document.getElementById(TO[g.k]), r = t && t.getBoundingClientRect(), ok = r && r.width && r.bottom > 0 && r.top < H;
    const x1 = ok ? r.left + r.width / 2 : x0, y1 = ok ? r.top + r.height / 2 : Math.max(40, y0 - 220);
    const at = (x, y, s) => `translate(${(x - w / 2).toFixed(1)}px,${(y - h / 2).toFixed(1)}px) scale(${s})`;
    const bump = () => { el.remove(); if (ok && t.animate && !calm) t.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' }); };
    if (!el.animate) { el.style.transform = at(x0, y0, 1); setTimeout(bump, 1200); return; }
    const a = el.animate(calm ? [{ transform: at(x0, y0, 1), opacity: 1 }, { transform: at(x0, y0, 1), opacity: 1, offset: 0.8 }, { transform: at(x0, y0, 1), opacity: 0 }] : [
      { transform: at(x0, y0 + 16, 0.5), opacity: 0, easing: 'cubic-bezier(.2,1.5,.4,1)' },
      { transform: at(x0, y0, 1), opacity: 1, offset: 0.16, easing: 'linear' },
      { transform: at(x0, y0 - 14, 1), opacity: 1, offset: 0.52, easing: 'cubic-bezier(.5,0,.7,.4)' },
      { transform: at(x1, y1, 0.55), opacity: 1, offset: 0.94 },
      { transform: at(x1, y1, 0.5), opacity: 0 },
    ], { duration: 1500, delay: i * 130, fill: 'both' });
    a.onfinish = bump; setTimeout(() => el.remove(), 2600 + i * 130); // même si l'animation est coupée
  }
  const win = list => list.filter(g => g && g.n && TO[g.k]).forEach(one);

  function text(msg) {
    const el = document.createElement('div'); el.className = 'kpop txt'; el.textContent = msg;
    const l = layer(); l.appendChild(el); el.style.top = `${Math.round(innerHeight * 0.34) + (busy++ % 3) * 46}px`;
    const ms = Math.min(3400, 1300 + String(msg).length * 26), end = () => { if (el.isConnected) { el.remove(); busy = Math.max(0, busy - 1); } };
    if (el.animate) el.animate([{ opacity: 0, transform: 'translateY(14px) scale(.92)' }, { opacity: 1, transform: 'none', offset: 0.1 }, { opacity: 1, transform: 'translateY(-8px)', offset: 0.8 }, { opacity: 0, transform: 'translateY(-34px)' }], { duration: ms, fill: 'both', easing: 'ease-out' });
    setTimeout(end, ms);
  }
  const RE = /\+\s?([\d][\d.,\u00a0\u202f ]*(?:[A-Za-z]{1,2}(?![\wà-ÿ]))?)\s*(🪙|💎|pièces|gemmes|fans)/gu;
  function msg(m) {
    m = String(m || ''); const g = [...m.matchAll(RE)].map(x => ({ k: KEY[x[2]], n: x[1].trim() }));
    if (g.length) win(g);
    if (!g.length || /palier/.test(m)) text(m);
  }
  window.K13Pop = { win, msg };
})();
