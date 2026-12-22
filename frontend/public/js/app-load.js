/* Esport Tycoon (app) — écran de chargement.
 * Affiché dès la première image de la page : rayons qui tournent, pluie de pièces, le pro qui saute avec sa
 * coupe, le titre qui tombe lettre par lettre, une barre de chargement dorée qui suit le vrai chargement
 * (config, compte, partie, images) et des astuces. Quand tout est prêt : « TOUCHE POUR JOUER » ; la touche
 * lance le son, fait exploser les pièces et ouvre le jeu.
 * K13Load.step(part, texte) : avance la barre (0 → 1) ; K13Load.ready(fn) : prêt, fn() au toucher. */
(function () {
  'use strict';
  const root = document.getElementById('app-load');
  if (!root) return;
  const $ = s => root.querySelector(s);
  const cv = $('.al-cv'), cx = cv.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, dpr = 1, raf = 0, coins = [], burst = [], t0 = performance.now();
  let shown = 0, target = 0.04, readyFn = null, isReady = false, gone = false;
  const MIN_MS = 1900; // le temps de voir l'animation, même si tout est déjà chargé

  // Titre : une lettre = un span qui tombe avec un petit rebond
  const title = $('.al-title');
  title.innerHTML = [...'ESPORT'].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('') + '<br>' +
    [...'TYCOON'].map((c, i) => `<b style="--i:${i + 6}">${c}</b>`).join('');

  const TIPS = [
    'Recrute un manager : ton QG tourne même quand tu dors.',
    'Les cartes Or et plus arrivent de dos : touche-les pour les retourner.',
    'Ouvre ton coffre chaque jour : la série monte jusqu’au Pack Légende.',
    'Un joueur à son poste préféré joue bien mieux.',
    'Améliore tes salles par paliers : la production fait ×2.',
    'Les events du soir donnent des packs aux meilleures orgas.',
    'Les pays s’ouvrent avec ton record de pièces et tes jours de jeu.',
  ];
  let tipI = Math.floor(Math.random() * TIPS.length);
  const tip = $('.al-tip');
  const nextTip = () => { tip.classList.remove('on'); setTimeout(() => { tip.textContent = TIPS[tipI++ % TIPS.length]; tip.classList.add('on'); }, 260); };
  nextTip();
  const tipT = setInterval(nextTip, 2600);

  function fit() {
    const r = root.getBoundingClientRect(); W = r.width; H = r.height;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  fit(); addEventListener('resize', fit);

  // Pièce dessinée une fois, réutilisée (or, liseré, étoile, reflet)
  const coinImg = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.translate(32, 32);
    g.fillStyle = '#b8770a'; g.beginPath(); g.arc(0, 3, 27, 0, 7); g.fill();
    const gr = g.createLinearGradient(-20, -26, 22, 26); gr.addColorStop(0, '#fff3a6'); gr.addColorStop(.45, '#ffcc2e'); gr.addColorStop(1, '#e09a0c');
    g.fillStyle = gr; g.strokeStyle = '#2b1a12'; g.lineWidth = 3.5; g.beginPath(); g.arc(0, 0, 27, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = '#d99a12'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 18, 0, 7); g.stroke();
    g.fillStyle = '#d99a12'; g.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 5 : 11; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.fill(); g.fillStyle = 'rgba(255,251,224,.9)'; g.beginPath(); g.ellipse(-10, -12, 8, 4, -0.6, 0, 7); g.fill();
    return c;
  })();
  const spawn = top => ({ x: Math.random() * W, y: top ? -40 - Math.random() * H * 0.6 : Math.random() * H, v: 1.2 + Math.random() * 2.4, s: 14 + Math.random() * 18, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.08, f: Math.random() * 6 });
  for (let k = 0; k < (reduce ? 0 : 26); k++) coins.push(spawn(false));

  function loop(now) {
    raf = 0; if (gone) return;
    const t = (now - t0) / 1000;
    cx.clearRect(0, 0, W, H);
    // Rayons tournants derrière le perso
    const ox = W / 2, oy = H * 0.36, R = Math.hypot(W, H), n = 16;
    cx.save(); cx.globalCompositeOperation = 'lighter';
    const gr = cx.createRadialGradient(ox, oy, 0, ox, oy, R * 0.7);
    gr.addColorStop(0, 'rgba(255,214,90,.30)'); gr.addColorStop(.5, 'rgba(160,120,255,.10)'); gr.addColorStop(1, 'rgba(160,120,255,0)');
    cx.fillStyle = gr; cx.beginPath();
    const a0 = reduce ? 0 : t * 0.18;
    for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; cx.moveTo(ox, oy); cx.lineTo(ox + Math.cos(a - .08) * R, oy + Math.sin(a - .08) * R); cx.lineTo(ox + Math.cos(a + .08) * R, oy + Math.sin(a + .08) * R); cx.closePath(); }
    cx.fill(); cx.restore();
    // Pluie de pièces (elles tournent sur elles-mêmes)
    for (const c of coins) {
      c.y += c.v; c.r += c.vr; c.f += 0.07;
      if (c.y > H + 40) Object.assign(c, spawn(true));
      const sx = Math.abs(Math.cos(c.f));
      cx.save(); cx.translate(c.x, c.y); cx.rotate(c.r); cx.scale(Math.max(0.15, sx), 1);
      cx.drawImage(coinImg, -c.s, -c.s, c.s * 2, c.s * 2); cx.restore();
    }
    // Explosion au toucher
    for (const p of burst) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.life -= 0.016;
      if (p.life <= 0) continue;
      cx.save(); cx.globalAlpha = Math.min(1, p.life * 2); cx.translate(p.x, p.y); cx.rotate(p.rot += 0.1);
      cx.drawImage(coinImg, -p.s, -p.s, p.s * 2, p.s * 2); cx.restore();
    }
    burst = burst.filter(p => p.life > 0);
    // La barre glisse vers la vraie progression
    shown += (target - shown) * 0.08;
    if (target >= 1 && shown > 0.995) shown = 1;
    $('.al-fill').style.width = `${(shown * 100).toFixed(1)}%`;
    $('.al-pct').textContent = `${Math.round(shown * 100)} %`;
    if (shown === 1 && readyFn && !isReady && now - t0 > MIN_MS) showPlay();
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);

  function showPlay() {
    isReady = true; clearInterval(tipT);
    root.classList.add('ready');
    $('.al-status').textContent = 'Prêt !';
    try { window.K13Native && window.K13Native.haptic && window.K13Native.haptic('success'); } catch { /* */ }
  }
  function go() {
    if (!isReady || gone) return;
    gone = true; root.onpointerdown = null;
    try { window.K13Audio && window.K13Audio.init && window.K13Audio.init(); window.K13Audio && window.K13Audio.sfx('cup'); } catch { /* */ }
    try { window.K13Native && window.K13Native.haptic && window.K13Native.haptic('heavy'); } catch { /* */ }
    for (let k = 0; k < (reduce ? 0 : 60); k++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, v = 6 + Math.random() * 12; burst.push({ x: W / 2, y: H * 0.78, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: 12 + Math.random() * 14, life: 1, rot: Math.random() * 6 }); }
    gone = false; // on laisse l'explosion jouer un instant
    root.classList.add('out');
    const fn = readyFn; readyFn = null;
    setTimeout(() => { if (fn) fn(); }, 180);
    setTimeout(() => { gone = true; cancelAnimationFrame(raf); root.remove(); }, 750);
  }
  root.addEventListener('pointerdown', () => go());

  window.K13Load = {
    step(part, label) { target = Math.max(target, Math.min(1, part)); if (label) $('.al-status').textContent = label; },
    ready(fn) { target = 1; readyFn = fn || (() => {}); $('.al-status').textContent = 'Presque prêt…'; },
    // Secours : si quelque chose bloque, on n'enferme jamais le joueur derrière le chargement
    fail(msg) { target = 1; readyFn = () => {}; $('.al-status').textContent = msg || 'Touche pour réessayer'; },
  };
  setTimeout(() => { if (!isReady && !readyFn) window.K13Load.fail('Connexion lente… touche pour continuer'); }, 20000);
})();
