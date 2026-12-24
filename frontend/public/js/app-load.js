/* Esport Tycoon (app) — écran de chargement, première impression du jeu.
 * Dans l'univers de l'icône : le QG sort de terre, ses salles s'allument une à une (« +1,2 M » qui sautent), le compteur de
 * pièces s'envole, le pro de l'icône surgit, les cartes arrivent. Trois slogans vendent le jeu ; la barre dorée suit le vrai
 * chargement. Premier lancement : l'intro complète ; ensuite, une version courte. Puis le jeu s'ouvre seul, déjà dessiné.
 * Tout est animé par le navigateur (style, transform / opacity) : pendant ce temps le téléphone démarre le jeu, il ne doit
 * rien calculer d'autre. Avant, un dessin plein écran refait 60 fois par seconde ralentissait le démarrage.
 * K13Load.step(part, texte) : avance la barre (0 → 1) ; K13Load.ready(fn) : prêt, fn() JUSTE AVANT que l'écran s'efface. */
(function () {
  'use strict';
  const root = document.getElementById('app-load');
  if (!root) return;
  const $ = s => root.querySelector(s), EN = (() => { try { return (localStorage.getItem('k13-lang') || (/^fr/i.test(navigator.language) ? 'fr' : 'en')) === 'en'; } catch { return false; } })();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, lite = !!(window.K13Gfx && window.K13Gfx.lite);
  let first = true;
  try { first = !localStorage.getItem('et-intro'); localStorage.setItem('et-intro', '1'); } catch { /* */ }
  const K = reduce ? 0.05 : first ? 0.85 : 0.35; // vitesse de l'intro
  root.style.setProperty('--k', K);
  const INTRO_MS = 3100 * K + 300, t0 = performance.now();
  let shown = 0, target = 0.04, readyFn = null, isReady = false;
  const timers = [], at = (ms, fn) => timers.push(setTimeout(fn, ms * K));

  // Titre lettre par lettre
  $('.al-title').innerHTML = [...'ESPORT'].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('') + '<br>' + [...'TYCOON'].map((c, i) => `<b style="--i:${i + 6}">${c}</b>`).join('');
  // Pluie de pièces
  if (!reduce && !lite) $('.al-rain').innerHTML = Array.from({ length: 9 }, (_, k) => `<i style="left:${(k * 37 + 6) % 96}%;--s:${18 + (k * 7) % 16}px;--t:${(5.5 + (k * 1.7) % 4).toFixed(1)}s;--w:-${((k * 2.3) % 7).toFixed(1)}s"></i>`).join('');

  // Slogans : ce qu'on fait dans le jeu, en 3 temps
  const PITCH = EN ? ['Build your esports HQ', 'Recruit real pros', 'Win cash cups!'] : ['Construis ton QG esport', 'Recrute de vrais pros', 'Gagne des cash cups !'];
  const say = k => { const p = $('.al-pitch'); p.innerHTML = `<div class="p${k}"><span class="on"></span></div>`; p.querySelector('span').textContent = PITCH[k]; };
  at(300, () => say(0)); at(1450, () => say(1)); at(2450, () => say(2));

  // Astuces sous la barre
  const TIPS = EN ? [
    'Hire a manager: your HQ keeps running while you sleep.', 'Gold cards and better arrive face down: tap to flip them.', 'Open your chest every day: the streak goes up to a Legend Pack.',
    'Upgrade your rooms to the next milestone: production doubles.', 'Evening events give packs to the best orgs.',
  ] : [
    'Recrute un manager : ton QG tourne même quand tu dors.', 'Les cartes Or et plus arrivent de dos : touche-les pour les retourner.', 'Ouvre ton coffre chaque jour : la série monte jusqu\'au Pack Légende.',
    'Améliore tes salles par paliers : la production fait ×2.', 'Les events du soir donnent des packs aux meilleures orgas.',
  ];
  let tipI = Math.floor(Math.random() * TIPS.length);
  const tip = $('.al-tip'), nextTip = () => { tip.classList.remove('on'); setTimeout(() => { tip.textContent = TIPS[tipI++ % TIPS.length]; tip.classList.add('on'); }, 250); };
  nextTip(); timers.push(setInterval(nextTip, 3200));

  // Compteur de pièces qui s'envole (format du jeu : K, M, B, T, aa…)
  const SUF = ['', 'K', 'M', 'B', 'T', 'aa', 'ab'];
  const fmt = n => { if (n < 1000) return String(Math.floor(n)); const e = Math.min(SUF.length - 1, Math.floor(Math.log10(n) / 3)), v = n / Math.pow(1000, e); return `${v >= 100 ? Math.floor(v) : v.toFixed(v >= 10 ? 1 : 2).replace('.', EN ? '.' : ',')} ${SUF[e]}`; };
  const cash = $('.al-cash'), CASH_FROM = 800 * K, CASH_DUR = 2300 * K, CASH_TO = 2.51e14;

  // Petits gains qui sautent des salles
  const floats = $('.al-floats'), ROOMS = [[26, 26], [74, 26], [26, 51], [74, 51], [26, 76], [74, 76]];
  function gain(r) {
    if (reduce || lite || floats.children.length > 3) return;
    const [x, y] = ROOMS[r], e = document.createElement('span'), amt = [1.2, 5.9, 18.4, 2.7, 640, 88][Math.floor(Math.random() * 6)];
    e.className = 'al-fl'; e.textContent = `+${String(amt).replace('.', EN ? '.' : ',')} ${amt >= 100 ? 'K' : 'M'}`;
    e.style.left = `${x + (Math.random() - 0.5) * 10}%`; e.style.top = `${y - 6}%`;
    floats.appendChild(e); setTimeout(() => e.remove(), 1400);
  }
  for (let r = 0; r < 6; r++) at(760 + r * 150, () => gain(r));
  timers.push(setInterval(() => gain(Math.floor(Math.random() * 6)), 700));

  // La barre et la fin du chargement ne dépendent pas des animations (un téléphone en économie d'énergie, ou une page qui
  // ralentit, ne doit jamais bloquer l'entrée dans le jeu)
  let lastT = performance.now();
  const fill = $('.al-fill'), pct = $('.al-pct');
  const bar = setInterval(() => {
    const now = performance.now(), dt = Math.min(0.5, (now - lastT) / 1000); lastT = now;
    shown = Math.min(target, shown + Math.max(dt * 0.9, (target - shown) * Math.min(1, dt * 6)));
    if (target >= 1 && shown > .995) shown = 1;
    fill.style.transform = `translateX(${(shown * 100 - 100).toFixed(1)}%)`; pct.textContent = `${Math.round(shown * 100)} %`;
    const ct = Math.min(1, Math.max(0, (now - t0 - CASH_FROM) / CASH_DUR)); cash.textContent = fmt(ct <= 0 ? 0 : Math.pow(CASH_TO, Math.pow(ct, .8)));
    if (shown === 1 && readyFn && !isReady && now - t0 > INTRO_MS) go();
  }, 90);

  // Prêt et intro jouée : ce qu'il y a derrière est mis en place d'abord (accueil ou jeu déjà dessiné), puis l'écran s'efface
  function go() {
    isReady = true; clearInterval(bar); timers.forEach(clearTimeout); timers.forEach(clearInterval);
    $('.al-status').textContent = EN ? 'Let\'s go!' : 'C\'est parti !';
    try { window.K13Native?.haptic?.('medium'); } catch { /* */ }
    const fn = readyFn; readyFn = null; if (fn) fn();
    requestAnimationFrame(() => requestAnimationFrame(() => { root.classList.add('out'); setTimeout(() => root.remove(), 420); }));
    setTimeout(() => root.remove(), 1200); // même si l'écran est éteint à ce moment-là
  }

  window.K13Load = {
    step(part, label) { target = Math.max(target, Math.min(1, part)); if (label) $('.al-status').textContent = label; },
    ready(fn) { target = 1; readyFn = fn || (() => {}); $('.al-status').textContent = EN ? 'Almost ready…' : 'Presque prêt…'; },
  };
  // Lent : on le dit, mais on n'ouvre jamais le jeu tant qu'il n'est pas prêt
  setTimeout(() => { if (!isReady && !readyFn) $('.al-status').textContent = EN ? 'Slow connection, one more moment…' : 'Connexion lente, encore un instant…'; }, 15000);
})();
