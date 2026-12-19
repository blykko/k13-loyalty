/* K13 Tycoon — ouverture de pack.
 * 1. Le pack tombe, brille et suit le doigt ; on le déchire en glissant le long du haut (étincelles, lumière).
 * 2. Le haut s'envole, un faisceau jaillit, les cartes sortent du pack en pile.
 * 3. On fait défiler la pile carte par carte (toucher ou glisser) ; la meilleure carte (Or et plus) a son
 *    entrée : drapeau, rôle et jeu, note, puis la carte dans une explosion de lumière.
 * 4. Récap : toutes les cartes, ouvrir un autre pack, voir ses équipes.
 * Particules dessinées sur un canvas (mode additif), seulement pendant l'animation. */
(function () {
  'use strict';
  const E = window.TycoonEngine, K = window.K13Cards;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COL = { bronze: [230, 160, 110], argent: [220, 228, 240], or: [255, 206, 74], legende: [45, 212, 191], icone: [120, 160, 255], coach: [167, 139, 250] };
  const LBL = { bronze: 'BRONZE', argent: 'ARGENT', or: 'OR', legende: 'LÉGENDE', icone: 'ICÔNE', coach: 'COACH' };
  const PACK_COL = { bronze: ['#f3c49b', '#b4693a', '#5c2f14'], argent: ['#f8fafc', '#94a3b8', '#334155'], or: ['#fff1a8', '#e8b02a', '#7a5306'], p85: ['#ffd4a8', '#f97316', '#7c2d12'], legende: ['#99f6e4', '#0d9488', '#042f2e'], icone: ['#c7d2fe', '#4f46e5', '#1e1b4b'] };
  let el = null, cv = null, cx = null, parts = [], raf = 0, timers = [], opt = null;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const sfx = (n, a) => opt && opt.S && opt.S(n, a);
  const vib = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch { /* */ } };
  const rarOf = c => K.tierOf(c.ovr, c.coach || c.role === 'coach');

  // ── Particules ───────────────────────────────────────────────────────────
  function fit() { if (!cv) return; const r = window.devicePixelRatio > 1.5 ? 1.5 : 1; cv.width = el.clientWidth * r; cv.height = el.clientHeight * r; cx.setTransform(r, 0, 0, r, 0, 0); }
  function emit(x, y, n, o = {}) {
    const [r, g, b] = o.col || [255, 220, 140];
    for (let k = 0; k < n; k++) {
      const a = o.dir !== undefined ? o.dir + (Math.random() - 0.5) * (o.spread || 1) : Math.random() * Math.PI * 2;
      const v = (o.speed || 6) * (0.35 + Math.random());
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, decay: (o.decay || 0.02) * (0.6 + Math.random() * 0.8), size: (o.size || 2.4) * (0.5 + Math.random()), r, g, b, kind: o.kind || 'spark', grav: o.grav ?? 0.12, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3 });
    }
    if (parts.length > 900) parts.splice(0, parts.length - 900);
    if (!raf) raf = requestAnimationFrame(step);
  }
  function step() {
    raf = 0;
    if (!cv || !el || el.classList.contains('hidden')) { parts = []; return; }
    const W = el.clientWidth, H = el.clientHeight;
    cx.clearRect(0, 0, W, H);
    cx.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy; p.vy += p.grav; p.vx *= 0.985; p.vy *= 0.985; p.life -= p.decay; p.rot += p.vr;
      if (p.life <= 0) continue;
      const a = Math.max(0, p.life);
      if (p.kind === 'spark') {
        cx.strokeStyle = `rgba(${p.r},${p.g},${p.b},${a})`; cx.lineWidth = p.size * a; cx.lineCap = 'round';
        cx.beginPath(); cx.moveTo(p.x, p.y); cx.lineTo(p.x - p.vx * 2.6, p.y - p.vy * 2.6); cx.stroke();
      } else if (p.kind === 'glow') {
        const rr = p.size * 4 * (0.6 + a);
        const gr = cx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
        gr.addColorStop(0, `rgba(${p.r},${p.g},${p.b},${a * 0.9})`); gr.addColorStop(1, `rgba(${p.r},${p.g},${p.b},0)`);
        cx.fillStyle = gr; cx.beginPath(); cx.arc(p.x, p.y, rr, 0, 6.283); cx.fill();
      } else {
        cx.globalCompositeOperation = 'source-over';
        cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.fillStyle = `rgba(${p.r},${p.g},${p.b},${Math.min(1, a * 1.5)})`; cx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size); cx.restore();
        cx.globalCompositeOperation = 'lighter';
      }
    }
    parts = parts.filter(p => p.life > 0 && p.y < H + 40);
    if (parts.length) raf = requestAnimationFrame(step); else cx.clearRect(0, 0, W, H);
  }
  // Poussière lumineuse qui flotte pendant toute la scène
  let dustT = 0;
  function dust(col) { clearInterval(dustT); dustT = setInterval(() => { if (!el || el.classList.contains('hidden')) return clearInterval(dustT); const W = el.clientWidth, H = el.clientHeight; emit(Math.random() * W, H + 10, 1, { kind: 'glow', col, dir: -Math.PI / 2, spread: 0.6, speed: 0.9, grav: -0.005, decay: 0.004, size: 1.6 }); }, 90); }

  // ── Scène ────────────────────────────────────────────────────────────────
  function packHTML(pk) {
    const c = PACK_COL[pk.id] || PACK_COL.or;
    const big = pk.min ? `${pk.min}+` : pk.name.replace('Pack ', '').toUpperCase();
    return `<div class="kp-pack" style="--p1:${c[0]};--p2:${c[1]};--p3:${c[2]}">
      <div class="kp-pfoil"></div><i class="kp-pholo"></i><i class="kp-pshine"></i>
      <div class="kp-pcap"><span></span></div>
      <div class="kp-plogo">PRO</div><div class="kp-pbig${pk.min ? '' : ' word'}">${esc(big)}</div><div class="kp-pname">${esc(pk.name.toUpperCase())}</div>
      <div class="kp-pn">${pk.n} ${pk.n > 1 ? 'JOUEURS' : 'JOUEUR'}</div>
      <div class="kp-tear"><i></i></div>
    </div>`;
  }
  function open(o) {
    opt = o;
    timers.forEach(clearTimeout); timers = []; parts = [];
    if (!el) {
      el = document.createElement('div'); el.id = 'kp'; el.className = 'kp hidden';
      document.getElementById('tg').appendChild(el);
      window.addEventListener('resize', () => { if (el && !el.classList.contains('hidden')) fit(); });
    }
    const cards = [...o.cards].sort((a, b) => a.ovr - b.ovr);
    const best = cards[cards.length - 1], br = rarOf(best), col = COL[br];
    const walkout = best.ovr >= 80;
    el.className = `kp r-${br}`;
    el.innerHTML = `<div class="kp-bg"></div><div class="kp-rays"></div><canvas class="kp-cv"></canvas><div class="kp-flash"></div>
      <div class="kp-stage" id="kp-stage">
        <div class="kp-packwrap" id="kp-packwrap">${packHTML(o.pack)}<p class="kp-hint" id="kp-hint"><span class="kp-hand">👆</span> <span>Glisse le long du haut du pack pour le déchirer</span></p></div>
        <div class="kp-pile hidden" id="kp-pile"></div>
        <div class="kp-walk hidden" id="kp-walk"></div>
        <div class="kp-sum hidden" id="kp-sum"></div>
      </div>
      ${o.title ? `<div class="kp-title">${o.title}</div>` : ''}<button class="kp-skip" id="kp-skip">Tout révéler ›</button>`;
    cv = el.querySelector('.kp-cv'); cx = cv.getContext('2d');
    el.classList.remove('hidden');
    fit(); dust([180, 170, 255]);
    sfx('whoosh');
    later(() => { sfx('impact', 0.5); vib(20); const r = el.querySelector('.kp-pack').getBoundingClientRect(), b = el.getBoundingClientRect(); emit(r.left - b.left + r.width / 2, r.bottom - b.top, 40, { col: [200, 190, 255], kind: 'glow', speed: 3, grav: 0.02, decay: 0.03 }); }, 420);
    const state = { cards, best, br, col, walkout, idx: 0, phase: 'tear' };
    tearSetup(state);
    el.querySelector('#kp-skip').onclick = () => summary(state);
  }
  function close() { timers.forEach(clearTimeout); timers = []; clearInterval(dustT); parts = []; if (el) el.classList.add('hidden'); if (opt && opt.onClose) opt.onClose(); }

  // ── 1. Déchirer ──────────────────────────────────────────────────────────
  function tearSetup(st) {
    const wrap = el.querySelector('#kp-packwrap'), pack = el.querySelector('.kp-pack');
    let on = false, lo = 1, hi = 0, last = 0;
    const at = e => { const r = pack.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: (e.clientY - r.top) / r.height, r }; };
    // Le pack suit le doigt / la souris (inclinaison 3D)
    wrap.onpointermove = e => {
      const a = at(e);
      if (!on) { pack.style.setProperty('--rx', `${(0.5 - Math.max(0, Math.min(1, a.y))) * 14}deg`); pack.style.setProperty('--ry', `${(a.x - 0.5) * 18}deg`); pack.style.setProperty('--mx', a.x); }
      if (!on || st.phase !== 'tear') return;
      lo = Math.min(lo, a.x); hi = Math.max(hi, a.x);
      const p = Math.min(1, (hi - lo) / 0.8);
      pack.style.setProperty('--p', p); pack.style.setProperty('--x', a.x);
      const b = el.getBoundingClientRect();
      emit(a.r.left - b.left + a.x * a.r.width, a.r.top - b.top + a.r.height * 0.16, 3, { col: st.col, speed: 5, dir: -Math.PI / 2, spread: 2.4, decay: 0.035 });
      if (p - last > 0.1) { last = p; vib(6); sfx('tick', Math.round(p * 18)); }
      if (p >= 1) { on = false; torn(st); }
    };
    wrap.onpointerdown = e => { if (st.phase !== 'tear') return; on = true; wrap.setPointerCapture?.(e.pointerId); const a = at(e); lo = hi = a.x; pack.classList.add('tearing'); el.querySelector('#kp-hint').classList.add('dim'); };
    wrap.onpointerup = wrap.onpointercancel = () => { if (st.phase !== 'tear') return; on = false; pack.classList.remove('tearing'); if (hi - lo < 0.05) { pack.classList.remove('nudge'); void pack.offsetWidth; pack.classList.add('nudge'); } };
    wrap.onpointerleave = () => { if (!on) { pack.style.setProperty('--rx', '0deg'); pack.style.setProperty('--ry', '0deg'); } };
  }
  // ── 2. Le pack s'ouvre ───────────────────────────────────────────────────
  function torn(st) {
    st.phase = 'open';
    const pack = el.querySelector('.kp-pack'), b = el.getBoundingClientRect(), r = pack.getBoundingClientRect();
    pack.classList.remove('tearing'); pack.classList.add('torn');
    el.querySelector('#kp-hint').classList.add('hidden');
    sfx('tear'); vib([30, 30, 80]);
    const x = r.left - b.left + r.width / 2, y = r.top - b.top + r.height * 0.16;
    emit(x, y, 90, { col: st.col, speed: 9, dir: -Math.PI / 2, spread: 2.2, decay: 0.022 });
    emit(x, y, 30, { col: st.col, kind: 'glow', speed: 4, decay: 0.02, size: 3 });
    el.classList.add(`beam`);
    later(() => { sfx('riser', 1.1); el.classList.add('charge'); }, 250);
    later(() => { flash(); sfx('impact'); vib(60); el.classList.add('opened'); emit(x, y + r.height * 0.3, 140, { col: st.col, speed: 12, decay: 0.016, size: 3 }); pile(st); }, 1350);
  }
  function flash(strong) { const f = el.querySelector('.kp-flash'); f.classList.remove('on', 'strong'); void f.offsetWidth; f.classList.add('on'); if (strong) f.classList.add('strong'); }

  // ── 3. La pile : une carte à la fois ─────────────────────────────────────
  const cardW = () => Math.round(Math.min(300, el.clientWidth * 0.62, (el.clientHeight - 170) / 1.4));
  function pile(st) {
    st.phase = 'pile';
    const pw = el.querySelector('#kp-packwrap'); pw.classList.add('gone'); later(() => pw.classList.add('hidden'), 520);
    const p = el.querySelector('#kp-pile'), w = cardW();
    // Les cartes non vues sont de dos ; la meilleure reste en dernier
    p.innerHTML = st.cards.map((c, k) => `<div class="kp-pc" data-k="${k}" style="--k:${st.cards.length - 1 - k};--w:${w}px"><div class="kp-back"><b>PRO</b><small>${k + 1}/${st.cards.length}</small></div></div>`).reverse().join('') + `<p class="kp-ptip"><span>Touche ou glisse pour voir la carte suivante</span></p>`;
    p.classList.remove('hidden');
    later(() => showTop(st), 450);
    let sx = 0, sy = 0, down = false;
    p.onpointerdown = e => { down = true; sx = e.clientX; sy = e.clientY; };
    p.onpointerup = e => { if (!down) return; down = false; const dx = e.clientX - sx; nextCard(st, Math.abs(dx) > 30 ? Math.sign(dx) : -1); };
  }
  // Révèle la carte du dessus (la prochaine à voir)
  function showTop(st) {
    const c = st.cards[st.idx]; if (!c) return;
    const isBest = st.idx === st.cards.length - 1;
    if (isBest && st.walkout) return walkout(st);
    const slot = el.querySelector(`.kp-pc[data-k="${st.idx}"]`); if (!slot) return;
    const r = rarOf(c), w = cardW();
    slot.innerHTML = K.card(c, { w, fx: true, cls: 'kp-face' }) + `<div class="kp-back"><b>PRO</b></div>`;
    slot.classList.add('flip', `g-${r}`);
    sfx('flip'); later(() => { sfx('reveal', r); if (r !== 'bronze') { const b = el.getBoundingClientRect(), rr = slot.getBoundingClientRect(); emit(rr.left - b.left + rr.width / 2, rr.top - b.top + rr.height / 2, r === 'argent' ? 25 : 60, { col: COL[r], speed: 7, decay: 0.03 }); } }, 180);
    if (isBest) later(() => summary(st), 1500);
  }
  function nextCard(st, dir) {
    if (st.phase !== 'pile') return;
    const cur = el.querySelector(`.kp-pc[data-k="${st.idx}"]`);
    if (!cur || !cur.classList.contains('flip')) return;
    if (st.idx >= st.cards.length - 1) return summary(st);
    cur.style.setProperty('--dir', dir); cur.classList.add('out'); sfx('whoosh'); vib(10);
    st.idx++;
    later(() => showTop(st), 220);
  }
  // ── Entrée de la meilleure carte ─────────────────────────────────────────
  function walkout(st) {
    st.phase = 'walk';
    const c = st.best, r = st.br, tr = E.cardTraits(c), nat = (E.NATIONS.find(n => n.id === (c.nat || tr.nat)) || E.NATIONS[0]), role = E.roleOf(c.coach ? 'coach' : (c.role || tr.role)), g = E.gameOf(c.game || tr.game);
    el.querySelector('#kp-pile').classList.add('hidden');
    const wk = el.querySelector('#kp-walk');
    wk.className = `kp-walk w-${r}`;
    wk.innerHTML = `<div class="kp-spot"></div><div class="kp-beat" id="kp-b1">${K.flag(nat.id, 150, 'kp-bigflag')}<b>${esc(nat.name.toUpperCase())}</b></div>
      <div class="kp-beat" id="kp-b2"><span class="kp-gemo">${g.emoji}</span><b>${esc(role.name.toUpperCase())}</b><small>${esc(g.name)}</small></div>
      <div class="kp-beat" id="kp-b3"><b class="kp-ovr">${c.ovr}</b><small>${LBL[r]}</small></div>
      <div class="kp-beat kp-final" id="kp-b4"><div class="kp-halo"></div>${K.card(c, { w: cardW(), fx: true, cls: 'kp-face' })}</div>
      <p class="kp-ptip hidden" id="kp-wtip"><span>Touche pour continuer</span></p>`;
    el.classList.add('dark'); sfx('riser', 1.2);
    const beat = (id, t, fx) => later(() => { wk.querySelectorAll('.kp-beat').forEach(b => b.classList.remove('on')); wk.querySelector(id).classList.add('on'); fx && fx(); }, t);
    const b = () => el.getBoundingClientRect(), mid = () => [b().width / 2, b().height / 2];
    beat('#kp-b1', 500, () => { sfx('impact', 0.8); vib(40); });
    beat('#kp-b2', 1700, () => { sfx('impact', 0.9); vib(40); });
    beat('#kp-b3', 2900, () => { sfx('slam', r); vib([40, 30, 80]); flash(); const [x, y] = mid(); emit(x, y, 80, { col: st.col, speed: 10, decay: 0.025 }); el.classList.add('shake'); later(() => el.classList.remove('shake'), 500); });
    beat('#kp-b4', 4200, () => {
      sfx('reveal', r); sfx('sparkle'); vib([60, 40, 120]); flash(true); el.classList.remove('dark'); el.classList.add('glory');
      const [x, y] = mid();
      emit(x, y, 220, { col: st.col, speed: 14, decay: 0.014, size: 3.2 });
      emit(x, y, 50, { col: [255, 255, 255], kind: 'glow', speed: 6, decay: 0.02, size: 4 });
      const conf = [[255, 210, 63], [124, 92, 255], [45, 212, 191], [255, 90, 120], [255, 255, 255]];
      for (let k = 0; k < 5; k++) later(() => emit(x + (Math.random() - 0.5) * 200, y - 160, 40, { kind: 'confetti', col: conf[k], speed: 8, dir: -Math.PI / 2, spread: 2.6, grav: 0.18, decay: 0.008, size: 4 }), k * 120);
      if (st.best.ovr >= 90) for (let k = 0; k < 4; k++) later(() => { const fx = x + (Math.random() - 0.5) * b().width * 0.7, fy = y - 120 - Math.random() * 120; emit(fx, fy, 70, { col: st.col, speed: 7, decay: 0.02 }); sfx('impact', 0.35); }, 700 + k * 380);
      later(() => { wk.querySelector('#kp-wtip').classList.remove('hidden'); st.phase = 'walkdone'; }, 900);
    });
    wk.onclick = () => { if (st.phase === 'walkdone') summary(st); else if (st.phase === 'walk') { /* on laisse la séquence jouer */ } };
  }
  // ── 4. Récap ─────────────────────────────────────────────────────────────
  function summary(st) {
    if (st.phase === 'sum') return;
    st.phase = 'sum';
    timers.forEach(clearTimeout); timers = [];
    el.classList.remove('dark', 'charge', 'shake'); el.classList.add('opened', 'glory');
    ['#kp-packwrap', '#kp-pile', '#kp-walk'].forEach(s => el.querySelector(s).classList.add('hidden'));
    el.querySelector('#kp-skip').classList.add('hidden');
    const n = st.cards.length, w = Math.round(Math.min(n === 1 ? 240 : 150, (el.clientWidth - 40) / Math.min(n, 3) - 12, (el.clientHeight - 260) / (n > 3 ? 2 : 1) / 1.4));
    const sum = el.querySelector('#kp-sum');
    const ag = opt.again;
    sum.innerHTML = `<div class="kp-sgrid${n === 1 ? ' solo' : ''}">${[...st.cards].reverse().map((c, k) => `<div class="kp-sc" style="--d:${k}">${K.card(c, { w, fx: true })}<small>${esc(E.gameOf(c.game || 'dropzone').emoji)} ${esc(E.gameOf(c.game || 'dropzone').name)}</small></div>`).join('')}</div>
      <div class="kp-sbtns">${ag ? `<button class="kp-btn gold${ag.can ? ' pulse' : ''}" id="kp-again" ${ag.can ? '' : 'disabled'}><span>${esc(ag.label)}</span><b>${ag.price}</b></button>` : ''}
        <div class="kp-srow"><button class="kp-btn" id="kp-team">Placer dans mes équipes</button><button class="kp-btn" id="kp-close">Fermer</button></div></div>`;
    sum.classList.remove('hidden');
    sum.querySelector('#kp-close').onclick = close;
    sum.querySelector('#kp-team').onclick = () => { close(); opt.onTeam && opt.onTeam(st.best); };
    if (ag) sum.querySelector('#kp-again').onclick = () => { if (ag.can) { close(); ag.go(); } };
    opt.onEnd && opt.onEnd(st.best);
  }
  window.K13Pack = { open, close, isOpen: () => el && !el.classList.contains('hidden') };
})();
