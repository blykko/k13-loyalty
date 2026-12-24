/* Esport Tycoon — ouverture de packs, façon « booster » de jeu de cartes.
 * 1. Le pack flotte et brille (reflets holographiques qui suivent le doigt) ; on le découpe en glissant le
 *    doigt le long de la ligne en pointillés : une ligne de lumière suit le doigt, des étincelles jaillissent.
 * 2. Le haut s'envole, la lumière sort du pack, les cartes montent puis le pack disparaît.
 * 3. Les cartes défilent une par une (glisser ou toucher). Les cartes Or et plus arrivent de dos, entourées
 *    d'une aura de leur couleur : on touche pour les retourner. La meilleure carte (Or et plus) a son entrée :
 *    jeu, pays, poste, puis la note, puis la carte dans une explosion de lumière.
 * 4. Récap du pack ; s'il reste des packs (offres « 2 + 1 », events…), le suivant s'enchaîne dans la même scène.
 * Un seul calque canvas (rayons + particules) ; pas de grands calques transformés (iOS les découpait en rectangles).
 *
 * K13Pack.open({ pack, cards } | { packs: [{ pack, cards, title? }] }, title?, S, again?, onTeam?, onClose?, onEnd? }) */
(function () {
  'use strict';
  const E = window.TycoonEngine, K = window.K13Cards;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const RC = { bronze: [236, 160, 108], argent: [214, 226, 245], or: [255, 204, 64], legende: [45, 230, 200], icone: [140, 165, 255], coach: [180, 150, 255] };
  const LBL = { bronze: 'BRONZE', argent: 'ARGENT', or: 'OR', legende: 'LÉGENDE', icone: 'ICÔNE', coach: 'COACH' };
  const RANK = { bronze: 0, argent: 1, coach: 1, or: 2, legende: 3, icone: 4 };
  const PACK_COL = { bronze: ['#f6cfa8', '#c0753f', '#5c2f14'], argent: ['#ffffff', '#a3b1c6', '#334155'], or: ['#fff4b0', '#eab52b', '#7a5306'], p85: ['#ffd9b0', '#f97316', '#7c2d12'], legende: ['#a7fbe9', '#14b8a6', '#063b37'], icone: ['#d2dbff', '#5b5cf0', '#1e1b4b'] };
  const rarOf = c => K.tierOf(c.ovr, c.coach || c.role === 'coach');

  let el = null, stage = null, cv = null, cx = null, W = 0, H = 0, dpr = 1;
  let parts = [], raf = 0, timers = [], O = null, Q = null, st = null;
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const clearT = () => { timers.forEach(clearTimeout); timers = []; };
  const sfx = (n, a) => { try { O && O.S && O.S(n, a); } catch { /* */ } };
  const hap = k => {
    try {
      if (window.K13Native && window.K13Native.haptic) return window.K13Native.haptic(k);
      if (navigator.vibrate) navigator.vibrate({ tick: 5, light: 12, medium: 26, heavy: 45, success: [25, 40, 70] }[k] || 10);
    } catch { /* */ }
  };
  const $ = s => el.querySelector(s);
  const rel = node => { const r = node.getBoundingClientRect(), b = el.getBoundingClientRect(); return { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height, cx: r.left - b.left + r.width / 2, cy: r.top - b.top + r.height / 2 }; };

  // ── Canvas : rayons tournants + particules ─────────────────────────────────────────────────────────
  // Rayons : couleur et intensité visées, on y glisse doucement à chaque image
  const rays = { a: 0, k: 0, tk: 0.05, col: [255, 255, 255], tcol: [255, 255, 255], speed: 0.0012, cy: 0.45 };
  const sprites = {};
  function sprite(col) {
    const key = col.join(','); if (sprites[key]) return sprites[key];
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.22, `rgba(${key},.85)`); gr.addColorStop(1, `rgba(${key},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (sprites[key] = c);
  }
  function fit() {
    if (!el) return;
    const r = el.getBoundingClientRect(); W = r.width; H = r.height;
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr));
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function emit(x, y, n, o = {}) {
    const col = o.col || [255, 220, 140];
    for (let k = 0; k < n; k++) {
      const a = o.dir !== undefined ? o.dir + (Math.random() - 0.5) * (o.spread ?? 1) : Math.random() * Math.PI * 2;
      const v = (o.speed ?? 6) * (0.3 + Math.random() * 0.9);
      parts.push({ x: x + (o.jx ? (Math.random() - 0.5) * o.jx : 0), y: y + (o.jy ? (Math.random() - 0.5) * o.jy : 0), vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 1, decay: (o.decay ?? 0.02) * (0.6 + Math.random() * 0.8), size: (o.size ?? 2.4) * (0.5 + Math.random()), col: o.multi ? o.multi[k % o.multi.length] : col,
        kind: o.kind || 'spark', grav: o.grav ?? 0.1, drag: o.drag ?? 0.985, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3, tw: Math.random() * 6.28 });
    }
    if (parts.length > 450) parts.splice(0, parts.length - 450);
  }
  function loop() {
    raf = 0;
    if (!el || el.classList.contains('hidden')) { parts = []; return; }
    if (cx.isContextLost && cx.isContextLost()) { raf = requestAnimationFrame(loop); return; }
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
    cx.clearRect(0, 0, cv.width, cv.height);
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Rayons
    rays.k += (rays.tk - rays.k) * 0.05; rays.a += rays.speed;
    for (let i = 0; i < 3; i++) rays.col[i] += (rays.tcol[i] - rays.col[i]) * 0.06;
    if (rays.k > 0.005) {
      const ox = W / 2, oy = H * rays.cy, R = Math.hypot(W, H), n = 18, c = rays.col.map(Math.round).join(',');
      cx.save(); cx.globalCompositeOperation = 'lighter';
      const gr = cx.createRadialGradient(ox, oy, 0, ox, oy, R * 0.75);
      gr.addColorStop(0, `rgba(${c},${rays.k})`); gr.addColorStop(0.5, `rgba(${c},${rays.k * 0.35})`); gr.addColorStop(1, `rgba(${c},0)`);
      cx.fillStyle = gr; cx.beginPath();
      for (let i = 0; i < n; i++) { const a = rays.a + (i / n) * Math.PI * 2, w = 0.07; cx.moveTo(ox, oy); cx.lineTo(ox + Math.cos(a - w) * R, oy + Math.sin(a - w) * R); cx.lineTo(ox + Math.cos(a + w) * R, oy + Math.sin(a + w) * R); cx.closePath(); }
      cx.fill(); cx.restore();
    }
    // Poussière lumineuse qui monte doucement
    if (Math.random() < 0.35) emit(Math.random() * W, H + 8, 1, { kind: 'glow', col: rays.col.map(Math.round), dir: -Math.PI / 2, spread: 0.5, speed: 0.8, grav: -0.004, decay: 0.005, size: 1.5 });
    // Particules
    cx.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy; p.vy += p.grav; p.vx *= p.drag; p.vy *= p.drag; p.life -= p.decay; p.rot += p.vr; p.tw += 0.25;
      if (p.life <= 0) continue;
      const a = Math.min(1, p.life * 1.4), c = p.col;
      if (p.kind === 'spark') {
        cx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${a})`; cx.lineWidth = p.size * Math.max(0.3, p.life); cx.lineCap = 'round';
        cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(p.x - p.vx * 2.8, p.y - p.vy * 2.8); cx.stroke();
      } else if (p.kind === 'glow') {
        const s = p.size * 6 * (0.5 + p.life); cx.globalAlpha = a * 0.6; cx.drawImage(sprite(c), p.x - s / 2, p.y - s / 2, s, s); cx.globalAlpha = 1;
      } else if (p.kind === 'star') {
        const s = p.size * 4 * (0.6 + 0.4 * Math.sin(p.tw)) * p.life;
        cx.strokeStyle = `rgba(255,255,255,${a})`; cx.lineWidth = Math.max(0.6, s * 0.16);
        cx.beginPath(); cx.moveTo(p.x - s, p.y); cx.lineTo(p.x + s, p.y); cx.moveTo(p.x, p.y - s); cx.lineTo(p.x, p.y + s); cx.stroke();
        cx.globalAlpha = a * 0.3; const g = s * 1.5; cx.drawImage(sprite(c), p.x - g / 2, p.y - g / 2, g, g); cx.globalAlpha = 1;
      } else {
        cx.globalCompositeOperation = 'source-over';
        cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.scale(1, Math.cos(p.tw * 0.6));
        cx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${Math.min(1, p.life * 2)})`; cx.fillRect(-p.size, -p.size * 0.55, p.size * 2, p.size * 1.1);
        cx.restore(); cx.globalCompositeOperation = 'lighter';
      }
    }
    cx.globalCompositeOperation = 'source-over';
    parts = parts.filter(p => p.life > 0 && p.y < H + 60 && p.y > -200);
    shimmer();
    raf = requestAnimationFrame(loop);
  }
  const setRays = (k, col, speed) => { rays.tk = k; if (col) rays.tcol = col.slice(); if (speed) rays.speed = speed; };

  // Reflets vivants : la carte du dessus (ou le pack) ondule doucement tant qu'on ne la touche pas
  let touchAt = 0;
  function shimmer() {
    if (!st || Date.now() - touchAt < 1600) return;
    const t = Date.now() / 1000;
    const tgt = st.phase === 'pack' ? $('#kp-pk') : st.live;
    if (!tgt) return;
    const mx = 0.5 + Math.sin(t * 0.9) * 0.32, my = 0.5 + Math.cos(t * 0.7) * 0.25;
    tgt.style.setProperty('--mx', mx.toFixed(3)); tgt.style.setProperty('--my', my.toFixed(3));
    tgt.style.setProperty('--rx', `${((0.5 - my) * 10).toFixed(2)}deg`); tgt.style.setProperty('--ry', `${((mx - 0.5) * 16).toFixed(2)}deg`);
  }
  function follow(tgt, e) {
    if (!tgt) return;
    const r = tgt.getBoundingClientRect();
    const mx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), my = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    tgt.style.setProperty('--mx', mx.toFixed(3)); tgt.style.setProperty('--my', my.toFixed(3));
    tgt.style.setProperty('--rx', `${((0.5 - my) * 16).toFixed(2)}deg`); tgt.style.setProperty('--ry', `${((mx - 0.5) * 22).toFixed(2)}deg`);
    touchAt = Date.now();
  }

  // ── Mise en place ──────────────────────────────────────────────────────────────────────────────────
  function mount() {
    if (el) return;
    el = document.createElement('div'); el.id = 'kp'; el.className = 'kp hidden';
    el.innerHTML = `<div class="kp-bg"></div><canvas class="kp-cv"></canvas><div class="kp-stage" id="kp-stage"></div><div class="kp-flash" id="kp-flash"></div>
      <div class="kp-head"><div class="kp-title" id="kp-title"></div><button class="kp-skip" id="kp-skip" type="button"></button></div>
      <p class="kp-tip" id="kp-tip"></p>`;
    (document.getElementById('tg') || document.body).appendChild(el);
    stage = $('#kp-stage'); cv = $('.kp-cv'); cx = cv.getContext('2d');
    if (window.ResizeObserver) new ResizeObserver(() => { if (!el.classList.contains('hidden')) fit(); }).observe(el);
    else window.addEventListener('resize', () => { if (!el.classList.contains('hidden')) fit(); });
    $('#kp-skip').onclick = e => { e.stopPropagation(); skipAll(); };
  }
  function open(o) {
    mount(); clearT(); parts = [];
    const list = (o.packs && o.packs.length ? o.packs : [{ pack: o.pack, cards: o.cards, title: o.title }]).filter(p => p && p.cards && p.cards.length);
    if (!list.length) return;
    O = o; Q = { list, i: 0, all: [], done: new Set() };
    el.className = 'kp'; fit();
    // Mémoire : pendant l'ouverture, la carte du QG (un très grand calque) est retirée de l'affichage.
    // Sur iPhone, garder les deux à la fois pouvait faire fermer la page par le système (l'app se rechargeait).
    const tg = document.getElementById('tg'); if (tg) tg.classList.add('kp-on');
    window.K13Audio && window.K13Audio.duck(true);
    if (!raf) raf = requestAnimationFrame(loop);
    startPack();
  }
  function close() {
    clearT(); parts = []; st = null;
    if (el) { el.classList.add('hidden'); stage.innerHTML = ''; cx && cx.clearRect(0, 0, W, H); }
    const tg = document.getElementById('tg'); if (tg) tg.classList.remove('kp-on');
    window.K13Audio && window.K13Audio.duck(false);
    const o = O; O = null; Q = null;
    if (o && o.onClose) o.onClose();
  }
  const tip = (t, on = true) => { const p = $('#kp-tip'); p.innerHTML = t ? `<span>${t}</span>` : ''; p.classList.toggle('on', !!(t && on)); };
  function flash(kind) { const f = $('#kp-flash'); f.className = 'kp-flash'; void f.offsetWidth; f.className = `kp-flash on ${kind || ''}`; f.onanimationend = () => { f.className = 'kp-flash'; }; }
  function shake(big) { stage.classList.remove('shake', 'shake2'); void stage.offsetWidth; stage.classList.add(big ? 'shake2' : 'shake'); stage.onanimationend = e => { if (e.target === stage) stage.classList.remove('shake', 'shake2'); }; }

  // ── 1. Le pack ─────────────────────────────────────────────────────────────────────────────────────
  function packFace(pk, n) {
    const big = pk.min ? `${pk.min}+` : esc(String(pk.name || 'Pack').replace(/^Pack\s*/i, '').toUpperCase());
    return `<div class="kp-face">
      <i class="kp-foil"></i><i class="kp-pat"></i><i class="kp-crimp t"></i><i class="kp-crimp b"></i>
      <div class="kp-brand"><span>🏆</span>ESPORT TYCOON</div>
      <div class="kp-big${pk.min ? '' : ' word'}">${big}</div>
      <div class="kp-name">${esc(String(pk.name || 'Pack').toUpperCase())}</div>
      <div class="kp-n">${n} ${n > 1 ? 'JOUEURS' : 'JOUEUR'}</div>
      <i class="kp-holo"></i><i class="kp-glare"></i>
    </div>`;
  }
  function startPack() {
    const p = Q.list[Q.i];
    const pk = p.pack || { id: 'or', name: 'Pack', n: p.cards.length };
    const cards = [...p.cards].sort((a, b) => a.ovr - b.ovr);
    const best = cards[cards.length - 1];
    st = { pk, cards, best, br: rarOf(best), idx: 0, phase: 'pack', walk: best.ovr >= 80, live: null };
    const col = PACK_COL[pk.id] || PACK_COL.or;
    el.style.setProperty('--p1', col[0]); el.style.setProperty('--p2', col[1]); el.style.setProperty('--p3', col[2]);
    el.classList.remove('opened', 'dark', 'glory', 'sum');
    const n = Q.list.length;
    const title = p.title || O.title || esc(pk.name || 'Pack');
    $('#kp-title').innerHTML = `${title}${n > 1 ? `<small>Pack ${Q.i + 1} / ${n}</small>` : ''}`;
    $('#kp-skip').textContent = n - Q.i > 1 ? 'Tout révéler ›' : 'Passer ›';
    $('#kp-skip').classList.remove('hidden');
    stage.innerHTML = `<div class="kp-pw" id="kp-pw"><div class="kp-pk" id="kp-pk" style="--p1:${col[0]};--p2:${col[1]};--p3:${col[2]}">
        <div class="kp-pbody">${packFace(pk, cards.length)}</div><div class="kp-ptop" id="kp-ptop">${packFace(pk, cards.length)}</div>
        <div class="kp-cut"><i class="kp-dash"></i><i class="kp-line" id="kp-line"></i><i class="kp-fing" id="kp-fing">👆</i></div>
        <i class="kp-leak"></i>
      </div><i class="kp-shadow"></i></div>`;
    setRays(0.06, [205, 190, 255], 0.0012); rays.cy = 0.47;
    tip('Glisse ton doigt le long des pointillés pour ouvrir le pack');
    sfx('whoosh');
    later(() => { if (!st) return; sfx('impact', 0.5); hap('light'); const r = rel($('#kp-pk')); emit(r.cx, r.y + r.h, 36, { kind: 'glow', col: [200, 190, 255], speed: 3, grav: 0.02, decay: 0.03, dir: -Math.PI / 2, spread: 3 }); }, 430);
    bindCut();
  }
  function bindCut() {
    const pk = $('#kp-pk'), line = $('#kp-line');
    let on = false, lo = 1, hi = 0, last = 0, lastEmit = 0;
    const at = e => { const r = pk.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, r }; };
    stage.onpointerdown = e => {
      if (!st || st.phase !== 'pack') return;
      const a = at(e);
      if (a.y < -0.35 || a.y > 0.6 || a.x < -0.25 || a.x > 1.25) { pk.classList.remove('nudge'); void pk.offsetWidth; pk.classList.add('nudge'); return; }
      on = true; stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
      const x = Math.max(0, Math.min(1, a.x)); lo = hi = x; last = 0;
      pk.classList.add('cutting'); line.style.transition = 'none'; line.style.left = `${x * 100}%`; line.style.width = '0%';
      tip('', false); hap('tick');
    };
    stage.onpointermove = e => {
      if (!st || st.phase !== 'pack') return;
      follow(pk, e);
      if (!on) return;
      const a = at(e), x = Math.max(0, Math.min(1, a.x));
      lo = Math.min(lo, x); hi = Math.max(hi, x);
      line.style.left = `${lo * 100}%`; line.style.width = `${(hi - lo) * 100}%`;
      const p = Math.min(1, (hi - lo) / 0.8);
      const now = Date.now();
      if (now - lastEmit > 16) {
        lastEmit = now;
        const r = rel(pk), px = r.x + x * r.w, py = r.y + r.h * 0.17;
        emit(px, py, 4, { col: [255, 236, 170], speed: 5, dir: -Math.PI / 2, spread: 2.6, decay: 0.04, size: 2 });
        emit(px, py, 1, { kind: 'glow', col: [255, 220, 150], speed: 0.6, decay: 0.05, size: 2.4, grav: 0 });
      }
      if (p - last >= 0.08) { last = p; hap('tick'); sfx('tick', Math.round(p * 18)); }
      if (p >= 1) { on = false; cutDone(); }
    };
    const up = () => {
      if (!on || !st || st.phase !== 'pack') return;
      on = false; pk.classList.remove('cutting');
      line.style.transition = 'width .35s ease, left .35s ease, opacity .35s'; line.style.width = '0%'; line.style.left = `${((lo + hi) / 2) * 100}%`;
      if (hi - lo < 0.05) { pk.classList.remove('nudge'); void pk.offsetWidth; pk.classList.add('nudge'); }
      tip('Glisse ton doigt le long des pointillés pour ouvrir le pack');
    };
    stage.onpointerup = stage.onpointercancel = up;
  }

  // ── 2. Ouverture ───────────────────────────────────────────────────────────────────────────────────
  function cutDone() {
    st.phase = 'opening';
    const pk = $('#kp-pk'), line = $('#kp-line');
    pk.classList.remove('cutting'); pk.classList.add('cut');
    line.style.transition = 'left .12s, width .12s'; line.style.left = '0%'; line.style.width = '100%';
    sfx('tear'); hap('medium');
    const r = rel(pk), y = r.y + r.h * 0.17, col = RC[st.br];
    for (let k = 0; k <= 12; k++) emit(r.x + (k / 12) * r.w, y, 6, { col: [255, 240, 190], speed: 6, dir: -Math.PI / 2, spread: 2.2, decay: 0.03, size: 2.2 });
    later(() => {
      pk.classList.add('open'); sfx('whoosh'); flash('soft');
      emit(r.cx, y, 50, { kind: 'glow', col, speed: 4, dir: -Math.PI / 2, spread: 1.4, decay: 0.02, size: 3, grav: -0.02 });
      emit(r.cx, y, 40, { col, speed: 9, dir: -Math.PI / 2, spread: 1.2, decay: 0.022 });
      setRays(0.16, col, 0.002); rays.cy = (y + 20) / H;
      sfx('riser', 0.8);
    }, 160);
    later(cardsOut, 650);
  }
  const cardW = () => Math.round(Math.min(290, W * 0.66, (H - 230) / 1.4));
  const backHTML = () => `<svg class="kp-backsvg" viewBox="0 0 100 140" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="kpbg" x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stop-color="#3b2a8f"/><stop offset=".55" stop-color="#1d1350"/><stop offset="1" stop-color="#0b0724"/></linearGradient>
      <linearGradient id="kped" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".4" stop-color="#e2a92a"/><stop offset=".7" stop-color="#fff3b0"/><stop offset="1" stop-color="#9a6a10"/></linearGradient>
      <clipPath id="kpcp"><path d="${K.SHAPE}"/></clipPath></defs>
      <g clip-path="url(#kpcp)"><rect width="100" height="140" fill="url(#kpbg)"/>
        <g opacity=".22" stroke="#a99cff" stroke-width=".6" fill="none">${Array.from({ length: 9 }, (_, k) => `<circle cx="50" cy="66" r="${8 + k * 9}"/>`).join('')}</g>
        <g opacity=".12" fill="#fff">${Array.from({ length: 12 }, (_, k) => `<path d="M50 66 L${50 + Math.cos(k / 12 * 6.283) * 120} ${66 + Math.sin(k / 12 * 6.283) * 120} L${50 + Math.cos((k + 0.35) / 12 * 6.283) * 120} ${66 + Math.sin((k + 0.35) / 12 * 6.283) * 120} Z"/>`).join('')}</g></g>
      <path d="${K.SHAPE}" fill="none" stroke="url(#kped)" stroke-width="3.2"/><path d="${K.INNER}" fill="none" stroke="url(#kped)" stroke-width=".8"/>
      <circle cx="50" cy="66" r="17" fill="#120b33" stroke="url(#kped)" stroke-width="1.6"/>
      <text x="50" y="74" text-anchor="middle" font-size="21">🏆</text>
      <text x="50" y="100" text-anchor="middle" font-size="7.2" fill="#ffe7a0" font-family="Lilita One, sans-serif" letter-spacing=".8">ESPORT TYCOON</text>
    </svg>`;
  function cardsOut() {
    if (!st) return;
    st.phase = 'deck';
    const w = cardW(), n = st.cards.length;
    const deck = document.createElement('div'); deck.className = 'kp-deck rise'; deck.id = 'kp-deck'; deck.style.setProperty('--w', `${w}px`);
    deck.innerHTML = st.cards.map((c, k) => `<div class="kp-c" data-k="${k}" style="z-index:${n - k}">
        <div class="kp-flip"><div class="kp-back">${backHTML()}<i class="kp-aura"></i></div><div class="kp-front">${K.card(c, { w, fx: true })}</div></div></div>`).join('')
      + `<div class="kp-count" id="kp-count"></div>`;
    const pw = $('#kp-pw'); stage.insertBefore(deck, pw);
    layDeck();
    sfx('whoosh'); hap('light');
    later(() => { if (!st) return; pw.classList.add('gone'); deck.classList.remove('rise'); deck.classList.add('up'); sfx('impact', 0.6); el.classList.add('opened'); }, 420);
    later(() => { if (!st) return; pw.remove(); bindDeck(); revealTop(); }, 950);
  }
  // Les cartes suivantes dépassent un peu sous celle du dessus
  function layDeck() {
    stage.querySelectorAll('.kp-c').forEach(c => {
      const k = +c.dataset.k, d = k - st.idx;
      if (d < 0) return;
      const v = Math.min(d, 3);
      c.style.setProperty('--d', v); c.classList.toggle('under', d > 0);
      c.classList.toggle('far', d > 2); // hors de vue : pas de calque à garder en mémoire
    });
    const ct = $('#kp-count'); if (ct) ct.textContent = `${Math.min(st.idx + 1, st.cards.length)} / ${st.cards.length}`;
  }

  // ── 3. Les cartes, une par une ─────────────────────────────────────────────────────────────────────
  const topEl = () => stage.querySelector(`.kp-c[data-k="${st.idx}"]`);
  function revealTop() {
    if (!st) return;
    const c = st.cards[st.idx], last = st.idx === st.cards.length - 1;
    if (!c) return;
    if (last && st.walk) return walkout();
    const t = topEl(), r = rarOf(c);
    st.phase = 'card'; st.flipped = false; st.live = null;
    if (RANK[r] >= 2) {
      // Carte rare : elle arrive de dos, enveloppée d'une aura de sa couleur ; on la retourne en touchant
      t.classList.add('charged', `a-${r}`);
      setRays(r === 'or' ? 0.14 : 0.2, RC[r], 0.003);
      sfx('riser', 0.7); hap('light');
      st.charge = setInterval(() => { if (!st || st.flipped) return clearInterval(st && st.charge); const q = rel(t); emit(q.cx + (Math.random() - 0.5) * q.w, q.y + q.h * (0.2 + Math.random() * 0.8), 2, { kind: 'star', col: RC[r], speed: 1.2, dir: -Math.PI / 2, spread: 1, grav: -0.02, decay: 0.025, size: 2 }); }, 70);
      tip('Touche pour retourner la carte');
    } else later(() => flip(false), 160);
  }
  function flip(big) {
    if (!st || st.flipped) return;
    st.flipped = true; clearInterval(st.charge);
    const c = st.cards[st.idx], r = rarOf(c), t = topEl(), col = RC[r];
    t.classList.remove('charged'); t.classList.add('flipped');
    st.live = t.querySelector('.kc'); st.live && st.live.classList.add('hot');
    sfx('flip'); hap(big ? 'heavy' : 'light');
    later(() => {
      if (!st) return;
      sfx('reveal', r);
      const q = rel(t);
      if (big || RANK[r] >= 2) {
        flash(RANK[r] >= 3 ? 'strong' : ''); shake(RANK[r] >= 3); hap('success');
        emit(q.cx, q.cy, RANK[r] >= 3 ? 110 : 70, { col, speed: 11, decay: 0.018, size: 3 });
        emit(q.cx, q.cy, 30, { kind: 'glow', col, speed: 5, decay: 0.02, size: 4, grav: 0 });
        emit(q.cx, q.cy, 26, { kind: 'star', col, speed: 6, decay: 0.015, size: 2.4, grav: 0.02 });
        setRays(RANK[r] >= 3 ? 0.3 : 0.22, col, 0.004);
        if (RANK[r] >= 3) sfx('sparkle');
      } else {
        if (r === 'argent') emit(q.cx, q.cy, 26, { col, speed: 6, decay: 0.035 });
        setRays(0.1, col, 0.0018);
      }
    }, 230);
    const last = st.idx === st.cards.length - 1;
    later(() => { if (!st) return; st.phase = 'seen'; tip(last ? 'Touche pour voir tout le pack' : 'Glisse la carte pour voir la suivante'); }, 450);
  }
  function bindDeck() {
    let drag = null;
    stage.onpointerdown = e => {
      if (!st || !(st.phase === 'card' || st.phase === 'seen')) return;
      const t = topEl(); if (!t) return;
      drag = { x: e.clientX, y: e.clientY, t0: Date.now(), dx: 0, dy: 0, t };
      stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
      touchAt = Date.now();
    };
    stage.onpointermove = e => {
      if (!st) return;
      if (st.live && !drag) follow(st.live, e);
      if (!drag || st.phase !== 'seen') return;
      drag.dx = e.clientX - drag.x; drag.dy = e.clientY - drag.y;
      if (st.live) follow(st.live, e);
      drag.t.style.transition = 'none';
      drag.t.style.transform = `translate(${drag.dx}px, ${drag.dy * 0.35}px) rotate(${drag.dx / 18}deg)`;
    };
    const up = () => {
      if (!drag || !st) return;
      const d = drag; drag = null;
      const fast = Math.abs(d.dx) / Math.max(1, Date.now() - d.t0) > 0.55;
      if (st.phase === 'card') { if (Math.abs(d.dx) < 12 && d.t.classList.contains('charged')) flip(true); return; }
      if (st.phase !== 'seen') return;
      if (Math.abs(d.dx) > W * 0.22 || (fast && Math.abs(d.dx) > 30)) return next(Math.sign(d.dx));
      if (Math.abs(d.dx) < 10 && Math.abs(d.dy) < 10) return next(-1);
      d.t.style.transition = 'transform .35s cubic-bezier(.2,1.4,.4,1)'; d.t.style.transform = '';
    };
    stage.onpointerup = stage.onpointercancel = up;
  }
  function next(dir) {
    if (!st || st.phase !== 'seen') return;
    const t = topEl(), last = st.idx === st.cards.length - 1;
    if (last) return packSummary();
    st.phase = 'moving';
    t.style.transition = 'transform .38s cubic-bezier(.4,0,.8,.6), opacity .38s';
    t.style.transform = `translate(${dir * W * 1.1}px, -40px) rotate(${dir * 28}deg)`; t.style.opacity = '0';
    sfx('whoosh'); hap('light'); tip('', false);
    st.idx++; layDeck();
    later(() => { t.remove(); revealTop(); }, 240);
  }

  // ── Entrée de la meilleure carte : jeu, pays, poste, note… puis la carte ───────────────────────────
  function walkout() {
    st.phase = 'walk';
    const c = st.best, r = st.br, col = RC[r], tr = E.cardTraits(c);
    const nat = (E.natOf ? E.natOf(c.nat || tr.nat) : null) || E.NATIONS.find(n => n.id === (c.nat || tr.nat)) || E.NATIONS[0];
    const role = E.roleOf(c.coach ? 'coach' : (c.role || tr.role)), g = E.gameOf(c.game || tr.game);
    const deck = $('#kp-deck'); if (deck) deck.classList.add('away');
    tip('', false);
    const wo = document.createElement('div'); wo.className = `kp-wo w-${r}`; wo.id = 'kp-wo';
    wo.style.setProperty('--rc', col.join(',')); wo.style.setProperty('--gc', g.color || '#7c5cff');
    wo.innerHTML = `<i class="kp-spot"></i>
      <div class="kp-b" data-b="0"><i class="kp-ring"></i><span class="kp-bk">JEU</span><span class="kp-bemo">${g.emoji}</span><b>${esc(g.name)}</b></div>
      <div class="kp-b" data-b="1"><i class="kp-ring"></i><span class="kp-bk">PAYS</span><div class="kp-flagw">${K.flag(nat.id, 150, 'kp-bflag')}</div><b>${esc(nat.name)}</b></div>
      <div class="kp-b" data-b="2"><i class="kp-ring"></i><span class="kp-bk">POSTE</span><span class="kp-bemo">${role.emoji || '🎯'}</span><b>${esc(role.name)}</b></div>
      <div class="kp-b kp-bovr" data-b="3"><i class="kp-ring"></i><span class="kp-bk">NOTE</span><b class="kp-ovr" id="kp-ovr">${Math.max(50, c.ovr - 20)}</b><small>${LBL[r]}</small></div>
      <div class="kp-b kp-bcard" data-b="4"><i class="kp-pillar"></i><i class="kp-halo"></i>${K.card(c, { w: cardW(), fx: true, cls: 'kp-wcard' })}</div>`;
    stage.appendChild(wo);
    el.classList.add('dark'); setRays(0.05, col, 0.001);
    sfx('riser', 1.2); hap('medium');
    st.beat = -1;
    const beats = [
      () => { sfx('impact', 0.8); hap('medium'); ring(); },
      () => { sfx('impact', 0.9); hap('medium'); ring(); },
      () => { sfx('impact', 1); hap('medium'); ring(); },
      () => countUp(),
      () => finale(),
    ];
    const go = k => {
      if (!st || st.phase !== 'walk' || k <= st.beat) return;
      clearT(); st.beat = k;
      wo.querySelectorAll('.kp-b').forEach(b => b.classList.toggle('on', +b.dataset.b === k));
      beats[k]();
      if (k < 4) later(() => go(k + 1), k === 3 ? 1500 : 1150);
    };
    const ring = () => { const b = wo.querySelector('.kp-b.on'); if (!b) return; const q = rel(b); emit(q.cx, q.cy, 36, { col, speed: 7, decay: 0.03, size: 2.2 }); };
    function countUp() {
      const n = $('#kp-ovr'), from = Math.max(50, c.ovr - 20), t0 = Date.now(), dur = 650;
      sfx('riser', 0.5);
      const tick = () => {
        if (!st || st.beat !== 3) return;
        const p = Math.min(1, (Date.now() - t0) / dur), v = Math.round(from + (c.ovr - from) * (1 - Math.pow(1 - p, 3)));
        if (n.textContent !== String(v)) { n.textContent = v; hap('tick'); }
        if (p < 1) requestAnimationFrame(tick);
        else { n.parentElement.classList.add('slam'); sfx('slam', r); hap('heavy'); flash(); shake(true); const q = rel(n); emit(q.cx, q.cy, 60, { col, speed: 11, decay: 0.024, size: 2.8 }); setRays(0.12, col, 0.002); }
      };
      tick();
    }
    function finale() {
      st.phase = 'walkcard';
      el.classList.remove('dark'); el.classList.add('glory');
      sfx('reveal', r); sfx('sparkle'); hap('success'); flash('strong'); shake(true);
      setRays(0.34, col, 0.005); rays.cy = 0.45;
      const card = wo.querySelector('.kp-wcard'); st.live = card; card && card.classList.add('hot');
      const x = W / 2, y = H * 0.45;
      emit(x, y, 120, { col, speed: 14, decay: 0.016, size: 3.2 });
      emit(x, y, 14, { kind: 'glow', col: [255, 255, 255], speed: 6, decay: 0.025, size: 3, grav: 0 });
      emit(x, y, 24, { kind: 'star', col, speed: 8, decay: 0.014, size: 2.6, grav: 0.03 });
      const conf = [[255, 210, 63], [124, 92, 255], [45, 212, 191], [255, 90, 120], [255, 255, 255]];
      for (let k = 0; k < 3; k++) later(() => emit(x + (Math.random() - 0.5) * W * 0.6, -10, 35, { kind: 'confetti', multi: conf, speed: 5, dir: Math.PI / 2, spread: 1.6, grav: 0.09, drag: 0.99, decay: 0.008, size: 4.5 }), k * 160);
      if (c.ovr >= 90) for (let k = 0; k < 4; k++) later(() => { const fx = W * (0.15 + Math.random() * 0.7), fy = H * (0.12 + Math.random() * 0.25); emit(fx, fy, 40, { col: k % 2 ? col : [255, 230, 160], speed: 7, decay: 0.019, size: 2.4, grav: 0.06 }); sfx('impact', 0.35); hap('light'); }, 600 + k * 420);
      later(() => { if (st) { st.phase = 'walkdone'; tip('Touche pour continuer'); } }, 900);
    }
    stage.onpointerdown = null; stage.onpointerup = stage.onpointercancel = null;
    stage.onpointermove = e => { if (st && st.live) follow(st.live, e); };
    stage.onclick = () => {
      if (!st) return;
      if (st.phase === 'walkdone') { stage.onclick = null; packSummary(); }
      else if (st.phase === 'walk' && st.beat >= 0 && st.beat < 4) go(st.beat + 1); // toucher = on avance plus vite
    };
    later(() => go(0), 450);
  }

  // ── 4. Récap : pack par pack, puis tout à la fin ───────────────────────────────────────────────────
  function packSummary() {
    if (!st || !Q) return;
    clearT(); clearInterval(st.charge);
    if (!Q.done.has(Q.i)) { Q.done.add(Q.i); Q.all.push(...st.cards); }
    if (Q.i < Q.list.length - 1) return between();
    finalSummary();
  }
  // Il reste des packs : récap rapide de celui-ci + « Pack suivant » (la scène reste ouverte, le son continue)
  function between() {
    st.phase = 'between'; stage.onclick = null; bindNone();
    const n = Q.list.length;
    showGrid(st.cards, `Pack ${Q.i + 1} / ${n}`, `<button class="kp-btn gold big pulse" id="kp-next" type="button"><span>Ouvrir le pack suivant</span><b>${Q.i + 2} / ${n}</b></button>`);
    $('#kp-next').onclick = e => { e.stopPropagation(); Q.i++; sfx('tap'); startPack(); };
  }
  function finalSummary() {
    st.phase = 'sum'; stage.onclick = null; bindNone();
    const all = Q.list.length > 1 ? [...Q.all].sort((a, b) => b.ovr - a.ovr) : [...st.cards].reverse();
    const ag = O.again;
    if (Q.list.length > 1) $('#kp-title').innerHTML = `${O.title || esc(st.pk.name || 'Packs')}<small>Tous tes packs sont ouverts</small>`;
    showGrid(all, Q.list.length > 1 ? `${Q.list.length} packs · ${all.length} joueurs` : '',
      `${ag ? `<button class="kp-btn gold big${ag.can ? ' pulse' : ''}" id="kp-again" type="button" ${ag.can ? '' : 'disabled'}><span>${esc(ag.label)}</span><b>${ag.price}</b></button>` : ''}
       <div class="kp-row"><button class="kp-btn" id="kp-team" type="button">Placer dans mes équipes</button><button class="kp-btn" id="kp-close" type="button">Fermer</button></div>`);
    $('#kp-close').onclick = e => { e.stopPropagation(); close(); };
    const best = all.reduce((a, b) => (b.ovr > a.ovr ? b : a), all[0]);
    $('#kp-team').onclick = e => { e.stopPropagation(); const o = O; close(); o && o.onTeam && o.onTeam(best); };
    if (ag) $('#kp-again').onclick = e => { e.stopPropagation(); if (!ag.can) return; const go = ag.go; close(); go(); };
    O.onEnd && O.onEnd(best);
  }
  function bindNone() { stage.onpointerdown = stage.onpointerup = stage.onpointercancel = null; stage.onpointermove = null; }
  function showGrid(cards, label, btns) {
    clearT(); tip('', false); st.live = null;
    $('#kp-skip').classList.toggle('hidden', !(Q.list.length - Q.i > 1));
    el.classList.remove('dark'); el.classList.add('opened', 'sum');
    const best = cards.reduce((a, b) => (b.ovr > a.ovr ? b : a), cards[0]);
    setRays(0.14, RC[rarOf(best)], 0.0015); rays.cy = 0.35;
    const n = cards.length, cols = n <= 3 ? n : n <= 4 ? 2 : n <= 9 ? 3 : 4;
    const rows = Math.ceil(n / cols), availH = H - 250;
    const w = Math.round(Math.max(84, Math.min(n === 1 ? 230 : 160, (W - 36) / cols - 10, n <= 6 ? availH / rows / 1.4 - 22 : 999)));
    stage.innerHTML = `<div class="kp-sum">${label ? `<p class="kp-slabel">${esc(label)}</p>` : ''}
      <div class="kp-grid" style="--cols:${cols}">${cards.map((c, k) => { const g = E.gameOf(c.game || 'dropzone'); return `<div class="kp-sc r-${rarOf(c)}${c === best ? ' best' : ''}" style="--d:${k};width:${w}px">${K.card(c, { w, fx: c === best })}<small>${g.emoji} ${esc(g.name)}</small></div>`; }).join('')}</div>
      <div class="kp-sbtns">${btns}</div></div>`;
    sfx('cup'); hap('light');
  }
  // « Tout révéler » : on saute toutes les animations restantes (ce pack et les suivants)
  function skipAll() {
    if (!Q || !st) return;
    clearT(); clearInterval(st.charge);
    for (let k = Q.i; k < Q.list.length; k++) if (!Q.done.has(k)) { Q.done.add(k); Q.all.push(...Q.list[k].cards); }
    Q.i = Q.list.length - 1;
    const p = Q.list[Q.i]; st.cards = [...p.cards].sort((a, b) => a.ovr - b.ovr);
    flash('soft'); finalSummary();
  }

  window.K13Pack = { open, close, isOpen: () => !!(el && !el.classList.contains('hidden')) };
})();
