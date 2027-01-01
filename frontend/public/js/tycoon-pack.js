/* Esport Tycoon — ouverture de packs, façon « booster » de jeu de cartes.
 * 1. Le pack flotte et brille (reflets holographiques qui suivent le doigt) ; on le découpe en glissant le
 *    doigt le long de la ligne en pointillés : une ligne de lumière suit le doigt, des étincelles jaillissent.
 * 2. Le haut s'envole, les cartes (de dos) glissent hors du pack, le pack tombe, puis les cartes viennent au centre.
 * 3. Les cartes défilent une par une (glisser ou toucher). Les cartes Or et plus arrivent de dos, entourées
 *    d'une aura de leur couleur : on touche pour les retourner. La meilleure carte (Or et plus) a son entrée :
 *    jeu, pays, poste, puis la note, puis la carte dans une explosion de lumière.
 * 4. Récap du pack ; s'il reste des packs (offres « 2 + 1 », events…), le suivant s'enchaîne dans la même scène.
 * Aucun canvas, aucune 3D imbriquée, rien de redessiné en continu (sinon le moteur graphique d'iOS plante).
 *
 * K13Pack.open({ pack, cards } | { packs: [{ pack, cards, title? }] }, title?, S, again?, done?, onTeam?, onClose?, onEnd? })
 *   done { label, go? } : un seul bouton à la fin (pack de départ)   pack.sub / emo / col : texte, emblème et couleurs du pack */
(function () {
  'use strict';
  const E = window.TycoonEngine, K = window.K13Cards;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const RC = { bronze: [236, 160, 108], argent: [214, 226, 245], or: [255, 204, 64], legende: [45, 230, 200], icone: [140, 165, 255], coach: [180, 150, 255] };
  const LBL = { bronze: 'BRONZE', argent: 'ARGENT', or: 'OR', legende: 'LÉGENDE', icone: 'ICÔNE', coach: 'COACH' };
  const RANK = { bronze: 0, argent: 1, coach: 1, or: 2, legende: 3, icone: 4 };
  const PACK_COL = { bronze: ['#f6cfa8', '#c0753f', '#5c2f14'], argent: ['#ffffff', '#a3b1c6', '#334155'], or: ['#fff4b0', '#eab52b', '#7a5306'], p85: ['#ffd9b0', '#f97316', '#7c2d12'], legende: ['#a7fbe9', '#14b8a6', '#063b37'], icone: ['#d2dbff', '#5b5cf0', '#1e1b4b'] };
  const rarOf = c => K.tierOf(c.ovr, c.coach || c.role === 'coach');

  let el = null, stage = null, W = 0, H = 0;
  let timers = [], O = null, Q = null, st = null;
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

  // ── Rayons + particules, SANS canvas ───────────────────────────────────────────────────────────────
  // Sur iPhone, un canvas redessiné 60 fois par seconde par-dessus des cartes 3D faisait planter le moteur
  // graphique d'iOS ; après quelques plantages, iOS ferme la page et l'app se recharge. Ici rien n'est
  // redessiné : une image de rayons et de petits éléments que le téléphone déplace (transform / opacity).
  let lite = false; // graphismes fluides (K13Gfx) : relu à chaque ouverture
  const RAY = Object.fromEntries(Object.entries(RC).map(([k, c]) => [c.join(), k]));
  const rays = { cy: 0.45 };
  function setRays(k, col) {
    const r = $('.kp-rays'), src = `/img/app/pack/rays-${(col && RAY[col.join()]) || (col ? 'base' : r.dataset.k || 'base')}.webp`;
    if (r.getAttribute('src') !== src) r.src = src;
    r.style.opacity = Math.min(0.75, k * 2.2).toFixed(2);
    later(() => { $('.kp-rayw').style.transform = `translateY(${((rays.cy - 0.5) * H).toFixed(0)}px)`; }, 0);
  }
  const POOL = 36, pool = [];
  function fit() { if (!el) return; W = el.clientWidth; H = el.clientHeight; }
  // n et les vitesses gardent l'échelle d'avant (par image, 60 i/s) : on en montre une partie, le chemin est calculé d'un coup
  function emit(x, y, n, o = {}) {
    if (lite || !el || !el.animate) return;
    const box = $('.kp-parts'), col = o.col || [255, 220, 140], kind = o.kind || 'spark';
    n = Math.max(1, Math.round(n * 0.22));
    for (let k = 0; k < n; k++) {
      let p = pool.find(q => !q.busy);
      if (!p) { if (pool.length >= POOL) return; p = { e: document.createElement('i'), busy: false }; pool.push(p); box.appendChild(p.e); }
      const a = o.dir !== undefined ? o.dir + (Math.random() - 0.5) * (o.spread ?? 1) : Math.random() * Math.PI * 2;
      const v = (o.speed ?? 6) * (0.4 + Math.random() * 0.8), N = Math.min(110, 1 / ((o.decay ?? 0.02) * (0.7 + Math.random() * 0.6)));
      const drag = o.drag ?? 0.985, g = o.grav ?? 0.1, size = (o.size ?? 2.4) * (0.7 + Math.random() * 0.8);
      const at = f => { const t = N * f, d = v * (1 - Math.pow(drag, t)) / (1 - drag); return [x + Math.cos(a) * d, y + Math.sin(a) * d + g * t * t * 0.4]; };
      const c = o.multi ? o.multi[k % o.multi.length] : col, rot = kind === 'spark' ? a : Math.random() * 6, spin = kind === 'confetti' ? 9 : 0;
      p.busy = true; p.e.className = `kp-p ${kind}`; p.e.style.color = `rgb(${c.join()})`;
      const sc = kind === 'glow' ? size / 3 : size / 2.6;
      const fr = [0, 0.35, 0.7, 1].map((f, i) => { const [px, py] = at(f); return { transform: `translate(${px.toFixed(1)}px,${py.toFixed(1)}px) rotate(${(rot + spin * f).toFixed(2)}rad) scale(${(sc * (kind === 'star' ? [0.3, 1.3, 0.8, 0.1][i] : [1, 1, 0.8, 0.3][i])).toFixed(2)})`, opacity: [1, 0.95, 0.6, 0][i] }; });
      const an = p.e.animate(fr, { duration: N * 16.7, easing: 'linear' });
      an.onfinish = an.oncancel = () => { p.busy = false; p.e.className = 'kp-p'; };
    }
  }
  function clearParts() { for (const p of pool) { p.e.getAnimations && p.e.getAnimations().forEach(x => x.cancel()); p.busy = false; } }

  // Inclinaison sous le doigt : une seule transformation, rien à redessiner. Au repos, un léger balancement (CSS).
  function follow(tgt, e) {
    if (!tgt || lite) return;
    const box = tgt.classList.contains('kc') ? tgt.querySelector('.kc-in') : tgt; if (!box) return;
    const r = tgt.getBoundingClientRect(); if (!r.width) return;
    const mx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), my = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    tgt.classList.add('held');
    box.style.transform = `perspective(900px) rotateX(${((0.5 - my) * 14).toFixed(1)}deg) rotateY(${((mx - 0.5) * 20).toFixed(1)}deg)`;
    clearTimeout(follow.t); follow.t = setTimeout(() => { tgt.classList.remove('held'); box.style.transform = ''; }, 1400);
  }
  // Mouchard : si iOS coupe la page en pleine ouverture, on sait au redémarrage à quelle étape (app-shell.js)
  const mark = s => { try { window.K13Trace && window.K13Trace(s ? `pack ${st && st.pk ? st.pk.id : ''} · ${s}` : ''); } catch { /* */ } };

  // ── Mise en place ──────────────────────────────────────────────────────────────────────────────────
  function mount() {
    if (el) return;
    el = document.createElement('div'); el.id = 'kp'; el.className = 'kp hidden';
    el.innerHTML = `<div class="kp-bg"></div><div class="kp-rayw"><img class="kp-rays" src="/img/app/pack/rays-base.webp" alt=""></div><div class="kp-stage" id="kp-stage"></div><div class="kp-parts"></div><div class="kp-flash" id="kp-flash"></div>
      <div class="kp-head"><div class="kp-title" id="kp-title"></div><button class="kp-skip" id="kp-skip" type="button"></button></div>
      <p class="kp-tip" id="kp-tip"></p>`;
    (document.getElementById('tg') || document.body).appendChild(el);
    stage = $('#kp-stage');
    if (window.ResizeObserver) new ResizeObserver(() => { if (!el.classList.contains('hidden')) fit(); }).observe(el);
    else window.addEventListener('resize', () => { if (!el.classList.contains('hidden')) fit(); });
    $('#kp-skip').onclick = e => { e.stopPropagation(); skipAll(); };
  }
  function open(o) {
    mount(); clearT(); clearParts();
    const list = (o.packs && o.packs.length ? o.packs : [{ pack: o.pack, cards: o.cards, title: o.title }]).filter(p => p && p.cards && p.cards.length);
    if (!list.length) return;
    O = o; Q = { list, i: 0, all: [], done: new Set() }; lite = !!(window.K13Gfx && window.K13Gfx.lite);
    // Dos et fonds des cartes : décodés pendant qu'on regarde le pack, jamais au moment où ils apparaissent
    for (const f of new Set(['back', ...list.flatMap(p => p.cards.map(rarOf))])) { const i = new Image(); i.src = `/img/app/cards/${f}.webp${f === 'back' ? '?v=2' : ''}`; if (i.decode) i.decode().catch(() => {}); }
    el.className = lite ? 'kp lite' : 'kp'; fit();
    // Pendant l'ouverture, le jeu dessous est caché et en pause (tycoon.js)
    const tg = document.getElementById('tg'); if (tg) tg.classList.add('kp-on');
    window.K13Audio && window.K13Audio.duck(true);
    startPack();
  }
  function close() {
    clearT(); clearParts(); st = null; mark('');
    if (el) { el.classList.add('hidden'); stage.innerHTML = ''; }
    const tg = document.getElementById('tg'); if (tg) tg.classList.remove('kp-on');
    window.K13Audio && window.K13Audio.duck(false);
    const o = O; O = null; Q = null;
    if (o && o.onClose) o.onClose();
  }
  const tip = (t, on = true) => { const p = $('#kp-tip'); p.innerHTML = t ? `<span>${t}</span>` : ''; p.classList.toggle('on', !!(t && on)); };
  function flash(kind) { const f = $('#kp-flash'); f.className = 'kp-flash'; void f.offsetWidth; f.className = `kp-flash on ${kind || ''}`; f.onanimationend = () => { f.className = 'kp-flash'; }; }
  function shake(big) { stage.classList.remove('shake', 'shake2'); void stage.offsetWidth; stage.classList.add(big ? 'shake2' : 'shake'); stage.onanimationend = e => { if (e.target === stage) stage.classList.remove('shake', 'shake2'); }; }

  // ── 1. Le pack ─────────────────────────────────────────────────────────────────────────────────────
  // Largeur du pack et des cartes, en pixels : mêmes proportions sur tous les écrans (et sur les vieux moteurs)
  const packW = () => Math.round(Math.max(130, Math.min(240, W * 0.58, (H - 260) * 0.66)));
  const cardW = () => Math.round(Math.min(290, W * 0.66, (H - 230) / 1.4));
  function packFace(pk, n) {
    const big = pk.min ? `${pk.min}+` : esc(String(pk.name || 'Pack').replace(/^Pack\s*/i, '').toUpperCase());
    return `<div class="kp-face">
      <i class="kp-foil"></i><i class="kp-pat"></i><i class="kp-crimp t"></i><i class="kp-crimp b"></i>
      <div class="kp-brand"><span>${pk.emo || '🏆'}</span><img src="/img/app/logo.svg" alt="Esport Tycoon" draggable="false"></div>
      <div class="kp-big${pk.min ? '' : ' word'}">${big}</div>
      <div class="kp-name">${esc(String(pk.sub || pk.name || 'Pack').toUpperCase())}</div>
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
    const col = pk.col || PACK_COL[pk.id] || PACK_COL.or;
    el.style.setProperty('--p1', col[0]); el.style.setProperty('--p2', col[1]); el.style.setProperty('--p3', col[2]);
    el.classList.remove('opened', 'dark', 'glory', 'sum');
    const n = Q.list.length;
    const title = p.title || O.title || esc(pk.name || 'Pack');
    $('#kp-title').innerHTML = `${title}${n > 1 ? `<small>Pack ${Q.i + 1} / ${n}</small>` : ''}`;
    $('#kp-skip').textContent = n - Q.i > 1 ? 'Tout révéler ›' : 'Passer ›';
    $('#kp-skip').classList.remove('hidden');
    const w = packW(); el.style.setProperty('--pw', `${w}px`);
    // Trois couches, de l'arrière vers l'avant : le fond du pack (et sa lumière), les cartes, l'avant du pack
    stage.innerHTML = `<div class="kp-inb" id="kp-inb"><i class="kp-leak"></i><i class="kp-inside"></i></div>
      <div class="kp-pw" id="kp-pw"><div class="kp-fl"><div class="kp-pk" id="kp-pk">
        <div class="kp-pbody">${packFace(pk, cards.length)}<i class="kp-lip"></i></div><div class="kp-ptop" id="kp-ptop">${packFace(pk, cards.length)}</div>
        <div class="kp-cut"><i class="kp-dash"></i><i class="kp-line" id="kp-line"></i><i class="kp-fing" id="kp-fing">👆</i></div>
      </div></div><i class="kp-shadow"></i></div>`;
    setRays(0.06, [205, 190, 255], 0.0012); rays.cy = 0.47;
    tip('Glisse ton doigt le long des pointillés pour ouvrir le pack');
    sfx('whoosh');
    later(() => { if (!st) return; sfx('impact', 0.5); hap('light'); const r = rel($('#kp-pk')); emit(r.cx, r.y + r.h, 36, { kind: 'glow', col: [200, 190, 255], speed: 3, grav: 0.02, decay: 0.03, dir: -Math.PI / 2, spread: 3 }); }, 430);
    bindCut(); mark('sachet');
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
  // Les cartes attendent dans le pack, plus petites que lui et cachées par l'avant ; elles en sortent par le haut, le pack
  // tombe, et seulement ensuite elles viennent au centre en grandissant. Rien ne passe jamais au travers.
  function cutDone() {
    st.phase = 'opening'; mark('découpe');
    const pw = $('#kp-pw'), pk = $('#kp-pk'), line = $('#kp-line'), inb = $('#kp-inb');
    pk.classList.remove('cutting', 'held'); pk.style.transform = ''; pk.classList.add('cut'); pw.classList.add('hold');
    line.style.transition = 'left .12s, width .12s'; line.style.left = '0%'; line.style.width = '100%';
    sfx('tear'); hap('medium');
    const r = rel(pk), y = r.y + r.h * 0.17, col = RC[st.br];
    // Le pack flotte : ses deux autres couches se calent pile là où il s'est arrêté
    const oy = `${(r.cy - H * 0.46).toFixed(1)}px`; inb.style.setProperty('--oy', oy);
    const deck = makeDeck(oy); inb.after(deck);
    for (let k = 0; k <= 12; k++) emit(r.x + (k / 12) * r.w, y, 6, { col: [255, 240, 190], speed: 6, dir: -Math.PI / 2, spread: 2.2, decay: 0.03, size: 2.2 });
    later(() => {
      if (!st) return;
      pk.classList.add('open'); inb.classList.add('on'); sfx('whoosh'); flash('soft');
      emit(r.cx, y, 50, { kind: 'glow', col, speed: 4, dir: -Math.PI / 2, spread: 1.4, decay: 0.02, size: 3, grav: -0.02 });
      emit(r.cx, y, 40, { col, speed: 9, dir: -Math.PI / 2, spread: 1.2, decay: 0.022 });
      setRays(0.16, col, 0.002); rays.cy = (y + 20) / H;
      sfx('riser', 0.8);
    }, 150);
    later(() => { if (!st) return; st.phase = 'deck'; deck.classList.add('out'); sfx('whoosh'); hap('light'); }, 430);
    later(() => { if (!st) return; pw.classList.add('gone'); inb.classList.add('gone'); sfx('whoosh', 0.6); }, 1090);
    later(() => { if (!st) return; deck.classList.remove('in', 'out'); deck.classList.add('up'); layDeck(); sfx('impact', 0.6); el.classList.add('opened'); rays.cy = 0.46; setRays(0.1, col); }, 1390);
    later(() => { if (!st) return; pw.remove(); inb.remove(); bindDeck(); revealTop(); }, 1830);
  }
  function makeDeck(oy) {
    const w = cardW(), pw = packW(), n = st.cards.length, k = pw * 0.86 / w;
    const deck = document.createElement('div'); deck.className = 'kp-deck in'; deck.id = 'kp-deck';
    for (const [a, v] of [['--w', `${w}px`], ['--k', k.toFixed(3)], ['--oy', oy], ['--y0', `${(pw * 0.1275).toFixed(1)}px`], ['--y1', `${(-pw * 0.619).toFixed(1)}px`]]) deck.style.setProperty(a, v);
    deck.innerHTML = st.cards.map((c, i) => `<div class="kp-c" data-k="${i}" style="z-index:${n - i}">
        <div class="kp-flip"><div class="kp-back"><i class="kp-aura"></i><img src="/img/app/cards/back.webp?v=2" alt="" draggable="false"></div><div class="kp-front">${K.card(c, { w })}</div></div></div>`).join('')
      + `<div class="kp-count" id="kp-count"></div>`;
    deck.querySelectorAll('.kp-c').forEach((c, i) => { c.style.setProperty('--d', Math.min(i, 3)); c.classList.toggle('under', i > 0); c.classList.toggle('far', i > 2); });
    return deck;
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
    mark(`carte ${st.idx + 1}/${st.cards.length}`); st.phase = 'card'; st.flipped = false; st.live = null;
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
    st.live = t.querySelector('.kc'); holo(st.live, r);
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
  // Reflet arc-en-ciel : une bande découpée à la forme de la carte qui glisse dessus (seulement la carte montrée)
  function holo(card, r) {
    if (lite || !card || !(RANK[r] >= 2)) return;
    const h = document.createElement('i'); h.className = `kp-sheen ${r}`; h.innerHTML = '<b></b>'; card.querySelector('.kc-in').appendChild(h);
  }
  function bindDeck() {
    let drag = null;
    stage.onpointerdown = e => {
      if (!st || !(st.phase === 'card' || st.phase === 'seen')) return;
      const t = topEl(); if (!t) return;
      drag = { x: e.clientX, y: e.clientY, t0: Date.now(), dx: 0, dy: 0, t };
      stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
      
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
      <div class="kp-b kp-bcard" data-b="4"><i class="kp-pillar"></i><i class="kp-halo"></i>${K.card(c, { w: cardW(), cls: 'kp-wcard' })}</div>`;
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
      clearT(); st.beat = k; mark(`entrée ${['jeu', 'pays', 'poste', 'note', 'carte'][k]}`);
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
      const card = wo.querySelector('.kp-wcard'); st.live = card; holo(card, r);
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
    showGrid(st.cards, '', `<button class="kp-btn gold big pulse" id="kp-next" type="button"><span>Ouvrir le pack suivant</span><b>${Q.i + 2} / ${n}</b></button>`);
    $('#kp-next').onclick = e => { e.stopPropagation(); Q.i++; sfx('tap'); startPack(); };
  }
  function finalSummary() {
    st.phase = 'sum'; stage.onclick = null; bindNone();
    const all = Q.list.length > 1 ? [...Q.all].sort((a, b) => b.ovr - a.ovr) : [...st.cards].reverse();
    const ag = O.again;
    if (Q.list.length > 1) $('#kp-title').innerHTML = `${O.title || esc(st.pk.name || 'Packs')}<small>Tous tes packs sont ouverts</small>`;
    showGrid(all, Q.list.length > 1 ? `${Q.list.length} packs · ${all.length} joueurs` : O.done ? 'Équipe au complet !' : '',
      `${ag ? `<button class="kp-btn gold big${ag.can ? ' pulse' : ''}" id="kp-again" type="button" ${ag.can ? '' : 'disabled'}><span>${esc(ag.label)}</span><b>${ag.price}</b></button>` : ''}
       ${O.done ? `<button class="kp-btn gold big pulse center" id="kp-close" type="button"><span>${esc(O.done.label)}</span></button>`
        : '<div class="kp-row"><button class="kp-btn" id="kp-team" type="button">Placer dans mes équipes</button><button class="kp-btn" id="kp-close" type="button">Fermer</button></div>'}`);
    $('#kp-close').onclick = e => { e.stopPropagation(); const go = O.done && O.done.go; close(); go && go(); };
    const best = all.reduce((a, b) => (b.ovr > a.ovr ? b : a), all[0]);
    if ($('#kp-team')) $('#kp-team').onclick = e => { e.stopPropagation(); const o = O; close(); o && o.onTeam && o.onTeam(best); };
    if (ag) $('#kp-again').onclick = e => { e.stopPropagation(); if (!ag.can) return; const go = ag.go; close(); go(); };
    O.onEnd && O.onEnd(best);
  }
  function bindNone() { stage.onpointerdown = stage.onpointerup = stage.onpointercancel = null; stage.onpointermove = null; }
  function showGrid(cards, label, btns) {
    clearT(); tip('', false); st.live = null; mark('récap');
    $('#kp-skip').classList.toggle('hidden', !(Q.list.length - Q.i > 1));
    el.classList.remove('dark'); el.classList.add('opened', 'sum');
    const best = cards.reduce((a, b) => (b.ovr > a.ovr ? b : a), cards[0]);
    setRays(0.14, RC[rarOf(best)], 0.0015); rays.cy = 0.35;
    const n = cards.length, cols = n <= 3 ? n : n <= 4 ? 2 : n <= 9 ? 3 : 4;
    const rows = Math.ceil(n / cols), availH = H - 250;
    const w = Math.round(Math.max(84, Math.min(n === 1 ? 230 : 160, (W - 36) / cols - 10, n <= 6 ? availH / rows / 1.4 - 22 : 999)));
    stage.innerHTML = `<div class="kp-sum">${label ? `<p class="kp-slabel">${esc(label)}</p>` : ''}
      <div class="kp-grid" style="--cols:${cols}">${cards.map((c, k) => { const g = E.gameOf(c.game || 'dropzone'); return `<div class="kp-sc r-${rarOf(c)}${c === best ? ' best' : ''}" style="--d:${k};width:${w}px">${K.card(c, { w })}<small>${g.emoji} ${esc(g.name)}</small></div>`; }).join('')}</div>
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

  // « Retour » d'Android : d'abord tout révéler (aucune carte ne se perd), puis fermer
  const back = () => { if (st && st.phase === 'sum') close(); else skipAll(); };
  window.K13Pack = { open, close, back, isOpen: () => !!(el && !el.classList.contains('hidden')) };
})();
