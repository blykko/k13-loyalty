/* Esport Tycoon (app) — écran de chargement, première impression du jeu.
 * Dans l'univers de l'icône : le QG sort de terre, ses salles s'allument une à une (« +1,2 M » qui sautent),
 * le compteur de pièces s'envole, le pro de l'icône surgit, les cartes de pros arrivent (l'Icône 96 se
 * retourne et brille), la coupe apparaît. Trois slogans vendent le jeu ; la barre dorée suit le vrai
 * chargement. Premier lancement : l'intro complète (~4 s) ; ensuite, une version courte. Puis le jeu s'ouvre seul.
 * K13Load.step(part, texte) : avance la barre (0 → 1) ; K13Load.ready(fn) : prêt, fn() à la fin de l'intro. */
(function () {
  'use strict';
  const root = document.getElementById('app-load');
  if (!root) return;
  const $ = s => root.querySelector(s);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let first = true;
  try { first = !localStorage.getItem('et-intro'); localStorage.setItem('et-intro', '1'); } catch { /* */ }
  const K = reduce ? 0.05 : first ? 1 : 0.45; // vitesse de l'intro
  root.style.setProperty('--k', K);
  const INTRO_MS = 3700 * K + 300;
  const cv = $('.al-cv'), cx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, raf = 0, t0 = performance.now(), parts = [], rain = [];
  let shown = 0, target = 0.04, readyFn = null, isReady = false, leaving = false;
  const at = (ms, fn) => setTimeout(fn, ms * K);

  // Titre lettre par lettre
  $('.al-title').innerHTML = [...'ESPORT'].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('') + '<br>' + [...'TYCOON'].map((c, i) => `<b style="--i:${i + 6}">${c}</b>`).join('');

  // Slogans : ce qu'on fait dans le jeu, en 3 temps
  const PITCH = ['Construis ton QG esport', 'Recrute de vrais pros', 'Gagne des cash cups !'];
  const pitch = $('.al-pitch span');
  const say = k => { pitch.className = ''; void pitch.offsetWidth; pitch.textContent = PITCH[k]; pitch.className = `on p${k}`; };
  at(350, () => say(0)); at(1950, () => say(1)); at(3000, () => say(2));

  // Astuces sous la barre
  const TIPS = [
    'Recrute un manager : ton QG tourne même quand tu dors.',
    'Les cartes Or et plus arrivent de dos : touche-les pour les retourner.',
    'Ouvre ton coffre chaque jour : la série monte jusqu’au Pack Légende.',
    'Améliore tes salles par paliers : la production fait ×2.',
    'Les events du soir donnent des packs aux meilleures orgas.',
  ];
  let tipI = Math.floor(Math.random() * TIPS.length);
  const tip = $('.al-tip');
  const nextTip = () => { tip.classList.remove('on'); setTimeout(() => { tip.textContent = TIPS[tipI++ % TIPS.length]; tip.classList.add('on'); }, 250); };
  nextTip();
  const tipT = setInterval(nextTip, 2800);

  // Compteur de pièces qui s'envole (format du jeu : K, M, B, T, aa…)
  const SUF = ['', 'K', 'M', 'B', 'T', 'aa', 'ab'];
  const fmt = n => { if (n < 1000) return String(Math.floor(n)); const e = Math.min(SUF.length - 1, Math.floor(Math.log10(n) / 3)); const v = n / Math.pow(1000, e); return `${v >= 100 ? Math.floor(v) : v.toFixed(v >= 10 ? 1 : 2).replace('.', ',')} ${SUF[e]}`; };
  const cash = $('.al-cash');
  const CASH_FROM = 900 * K, CASH_DUR = 2800 * K, CASH_TO = 2.51e14;

  // Petits gains qui sautent des salles
  const floats = $('.al-floats');
  const ROOMS = [[26, 26], [74, 26], [26, 51], [74, 51], [26, 76], [74, 76]];
  function gain(r) {
    const [x, y] = ROOMS[r], el = document.createElement('span');
    const amt = [1.2, 5.9, 18.4, 2.7, 640, 88][Math.floor(Math.random() * 6)];
    el.className = 'al-fl'; el.textContent = `+${String(amt).replace('.', ',')} ${amt >= 100 ? 'K' : 'M'}`;
    el.style.left = `${x + (Math.random() - 0.5) * 10}%`; el.style.top = `${y - 6}%`;
    floats.appendChild(el); setTimeout(() => el.remove(), 1400);
  }
  for (let r = 0; r < 6; r++) at(760 + r * 150, () => { gain(r); burstAt(roomPoint(r), 10); });
  const gainT = setInterval(() => gain(Math.floor(Math.random() * 6)), 650);

  // ── Canvas : rayons, pluie de pièces, éclats ──
  function fit() { const r = root.getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.min(1.5, devicePixelRatio || 1); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  fit(); addEventListener('resize', fit);
  const coinImg = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.translate(32, 32);
    g.fillStyle = '#b8770a'; g.beginPath(); g.arc(0, 3, 27, 0, 7); g.fill();
    const gr = g.createLinearGradient(-20, -26, 22, 26); gr.addColorStop(0, '#fff3a6'); gr.addColorStop(.45, '#ffcc2e'); gr.addColorStop(1, '#e09a0c');
    g.fillStyle = gr; g.strokeStyle = '#2a2040'; g.lineWidth = 3.5; g.beginPath(); g.arc(0, 0, 27, 0, 7); g.fill(); g.stroke();
    g.strokeStyle = '#d99a12'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 18, 0, 7); g.stroke();
    g.fillStyle = '#d99a12'; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 5 : 11; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill();
    g.fillStyle = 'rgba(255,251,224,.9)'; g.beginPath(); g.ellipse(-10, -12, 8, 4, -0.6, 0, 7); g.fill();
    return c;
  })();
  const star = (x, y, s, a) => { cx.globalAlpha = a; cx.fillStyle = '#fff'; cx.beginPath(); cx.moveTo(x, y - s); cx.quadraticCurveTo(x + s * .12, y - s * .12, x + s, y); cx.quadraticCurveTo(x + s * .12, y + s * .12, x, y + s); cx.quadraticCurveTo(x - s * .12, y + s * .12, x - s, y); cx.quadraticCurveTo(x - s * .12, y - s * .12, x, y - s); cx.fill(); cx.globalAlpha = 1; };
  const spawn = top => ({ x: Math.random() * W, y: top ? -40 - Math.random() * H * .5 : Math.random() * H, v: 0.8 + Math.random() * 1.8, s: 9 + Math.random() * 13, r: Math.random() * 6, vr: (Math.random() - .5) * .06, f: Math.random() * 6 });
  for (let k = 0; k < (reduce ? 0 : 18); k++) rain.push(spawn(false));
  const stars = Array.from({ length: reduce ? 0 : 14 }, () => ({ x: Math.random(), y: Math.random() * .75, s: 4 + Math.random() * 7, p: Math.random() * 6 }));
  function roomPoint(r) {
    const t = $('.al-tower').getBoundingClientRect(), b = root.getBoundingClientRect(), [x, y] = ROOMS[r];
    return { x: t.left - b.left + t.width * x / 100, y: t.top - b.top + t.height * y / 100 };
  }
  function burstAt(p, n, big) {
    if (reduce) return;
    for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + (Math.random() - .5) * (big ? 3.4 : 2.2), v = (big ? 7 : 4) + Math.random() * (big ? 9 : 5); parts.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: (big ? 12 : 7) + Math.random() * (big ? 12 : 6), life: 1, rot: Math.random() * 6 }); }
  }
  // La coupe arrive : grosse gerbe de pièces
  at(3050, () => { const c = $('.al-cup').getBoundingClientRect(), b = root.getBoundingClientRect(); burstAt({ x: c.left - b.left + c.width / 2, y: c.top - b.top + c.height / 2 }, 34, true); });
  // L'Icône 96 se retourne : éclat
  at(2700, () => { const c = $('.al-card.c2').getBoundingClientRect(), b = root.getBoundingClientRect(); burstAt({ x: c.left - b.left + c.width / 2, y: c.top - b.top + c.height / 2 }, 22, true); });

  function loop(now) {
    raf = 0;
    const t = (now - t0) / 1000;
    cx.clearRect(0, 0, W, H);
    // rayons derrière le QG
    const ox = W / 2, oy = H * .4, R = Math.hypot(W, H), n = 18;
    cx.save(); cx.globalCompositeOperation = 'lighter';
    const gr = cx.createRadialGradient(ox, oy, 0, ox, oy, R * .7);
    gr.addColorStop(0, 'rgba(255,214,90,.26)'); gr.addColorStop(.5, 'rgba(170,140,255,.09)'); gr.addColorStop(1, 'rgba(170,140,255,0)');
    cx.fillStyle = gr; cx.beginPath();
    const a0 = reduce ? 0 : t * .15;
    for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; cx.moveTo(ox, oy); cx.lineTo(ox + Math.cos(a - .07) * R, oy + Math.sin(a - .07) * R); cx.lineTo(ox + Math.cos(a + .07) * R, oy + Math.sin(a + .07) * R); cx.closePath(); }
    cx.fill(); cx.restore();
    for (const s of stars) star(s.x * W, s.y * H, s.s * (.6 + .4 * Math.sin(t * 2 + s.p)), .35 + .35 * Math.sin(t * 2 + s.p));
    // pluie de pièces qui tournent
    for (const c of rain) {
      c.y += c.v; c.r += c.vr; c.f += .06; if (c.y > H + 30) Object.assign(c, spawn(true));
      cx.save(); cx.globalAlpha = .75; cx.translate(c.x, c.y); cx.rotate(c.r); cx.scale(Math.max(.15, Math.abs(Math.cos(c.f))), 1); cx.drawImage(coinImg, -c.s, -c.s, c.s * 2, c.s * 2); cx.restore();
    }
    // éclats de pièces
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy; p.vy += .32; p.life -= .018; p.rot += .12;
      if (p.life <= 0) continue;
      cx.save(); cx.globalAlpha = Math.min(1, p.life * 2); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.scale(Math.max(.2, Math.abs(Math.cos(p.rot))), 1); cx.drawImage(coinImg, -p.s, -p.s, p.s * 2, p.s * 2); cx.restore();
    }
    parts = parts.filter(p => p.life > 0 && p.y < H + 40);
    // compteur
    const ct = Math.min(1, Math.max(0, (now - t0 - CASH_FROM) / CASH_DUR));
    cash.textContent = fmt(ct <= 0 ? 0 : Math.pow(CASH_TO, Math.pow(ct, .8)));
    if (!leaving || parts.length) raf = requestAnimationFrame(loop);
  }
  // La barre et la fin du chargement ne dépendent PAS des images d'animation (un téléphone en économie
  // d'énergie, ou une WebView qui ralentit, ne doit jamais bloquer l'entrée dans le jeu)
  let lastT = performance.now();
  const bar = setInterval(() => {
    const now = performance.now(), dt = Math.min(0.5, (now - lastT) / 1000); lastT = now;
    shown = Math.min(target, shown + Math.max(dt * 0.9, (target - shown) * Math.min(1, dt * 6)));
    if (target >= 1 && shown > .995) shown = 1;
    $('.al-fill').style.width = `${(shown * 100).toFixed(1)}%`;
    $('.al-pct').textContent = `${Math.round(shown * 100)} %`;
    if (shown === 1 && readyFn && !isReady && now - t0 > INTRO_MS) showPlay();
  }, 80);
  raf = requestAnimationFrame(loop);

  // Prêt et intro jouée : le jeu s'ouvre tout seul (pas de « touche pour jouer »)
  function showPlay() {
    isReady = true; clearInterval(tipT);
    $('.al-status').textContent = 'C’est parti !';
    go();
  }
  function go() {
    if (!isReady || leaving) return;
    leaving = true; clearInterval(gainT); clearInterval(bar);
    try { window.K13Native?.haptic?.('medium'); } catch { /* */ }
    burstAt({ x: W / 2, y: H * .8 }, 50, true);
    root.classList.add('out');
    const fn = readyFn; readyFn = null;
    setTimeout(() => { if (fn) fn(); }, 160);
    setTimeout(() => { cancelAnimationFrame(raf); removeEventListener('resize', fit); cv.width = cv.height = 0; root.remove(); }, 700);
  }

  window.K13Load = {
    step(part, label) { target = Math.max(target, Math.min(1, part)); if (label) $('.al-status').textContent = label; },
    ready(fn) { target = 1; readyFn = fn || (() => {}); $('.al-status').textContent = 'Presque prêt…'; },
  };
  // Lent : on le dit, mais on n'ouvre jamais le jeu tant qu'il n'est pas prêt
  setTimeout(() => { if (!isReady && !readyFn) $('.al-status').textContent = 'Connexion lente, encore un instant…'; }, 15000);
})();
