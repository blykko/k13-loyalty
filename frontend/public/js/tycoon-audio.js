'use strict';
/**
 * Sons et musique du Tycoon, entièrement générés dans le navigateur (Web Audio) : aucun fichier audio,
 * donc rien sous licence et rien à télécharger. Les navigateurs (et iOS) n'autorisent le son qu'après
 * un premier geste du joueur : tout démarre au premier toucher.
 *
 *   K13Audio.sfx('coin')          bruitages : tap, coin, level, buy, error, cup, win, top1, lose,
 *                                 shake, tear, flip, reveal (avec une rareté), tick, notify
 *   K13Audio.duck(true|false)     baisse la musique (ouverture de pack, résultats)
 *   K13Audio.set('sfx'|'music', on)
 */
(function () {
  const LS = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const SAVE = (k, v) => { try { localStorage.setItem(k, v); } catch { /* */ } };
  const opts = { sfx: LS('k13-sfx') !== '0', music: LS('k13-music') !== '0' };
  let ctx = null, master, sfxBus, musicBus, musicOn = false, duckLvl = 1, noiseBuf = null;
  const MUSIC_VOL = 0.5, SFX_VOL = 0.55;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 1;
    // Compresseur doux : aucun son ne sature, même empilés
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    master.connect(comp).connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = opts.sfx ? SFX_VOL : 0; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    if (opts.music) startMusic();
    return true;
  }
  // Premier geste : on débloque le son
  const unlock = () => { init(); };
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, unlock, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
  });

  // ── Briques de synthèse ─────────────────────────────────────────────────
  function tone(freq, t, dur, { type = 'sine', vol = 0.3, attack = 0.005, release = null, slide = 0, bus = sfxBus, detune = 0, filter = 0 } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.detune.value = detune;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (release ?? dur));
    let node = o;
    if (filter) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; o.connect(f); node = f; }
    node.connect(g).connect(bus);
    o.start(t); o.stop(t + (release ?? dur) + 0.05);
  }
  function noise(t, dur, { vol = 0.2, from = 800, to = 4000, type = 'bandpass', q = 1, bus = sfxBus } = {}) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(bus); s.start(t); s.stop(t + dur + 0.05);
  }
  const N = n => 440 * Math.pow(2, (n - 69) / 12); // note MIDI → Hz

  // ── Bruitages ───────────────────────────────────────────────────────────
  let lastCoin = 0, lastTap = 0, lastShot = 0;
  const SFX = {
    tap(t) { if (t - lastTap < 0.04) return; lastTap = t; tone(1400, t, 0.05, { type: 'triangle', vol: 0.07, slide: 0.6 }); },
    coin(t) { if (t - lastCoin < 0.07) return; lastCoin = t; tone(N(88), t, 0.08, { type: 'square', vol: 0.05, filter: 5000 }); tone(N(93), t + 0.06, 0.16, { type: 'square', vol: 0.05, filter: 5000 }); },
    level(t) { [72, 76, 79, 84].forEach((n, k) => tone(N(n), t + k * 0.05, 0.18, { type: 'triangle', vol: 0.12 })); },
    buy(t) { tone(N(76), t, 0.1, { type: 'triangle', vol: 0.14 }); tone(N(83), t + 0.08, 0.25, { type: 'triangle', vol: 0.14 }); noise(t, 0.15, { vol: 0.05, from: 3000, to: 9000 }); },
    error(t) { tone(150, t, 0.12, { type: 'sawtooth', vol: 0.06, filter: 900 }); tone(120, t + 0.1, 0.16, { type: 'sawtooth', vol: 0.06, filter: 900 }); },
    notify(t) { tone(N(81), t, 0.12, { vol: 0.12 }); tone(N(88), t + 0.1, 0.3, { vol: 0.1 }); },
    cup(t) { noise(t, 0.45, { vol: 0.09, from: 400, to: 3000 }); tone(N(60), t + 0.1, 0.3, { type: 'triangle', vol: 0.08, slide: 2 }); },
    lose(t) { [67, 63, 60].forEach((n, k) => tone(N(n), t + k * 0.13, 0.3, { type: 'triangle', vol: 0.08 })); },
    win(t) { [72, 76, 79].forEach((n, k) => tone(N(n), t + k * 0.08, 0.35, { type: 'triangle', vol: 0.12 })); tone(N(84), t + 0.26, 0.6, { type: 'triangle', vol: 0.13 }); },
    top1(t) {
      [60, 64, 67, 72, 76, 79, 84].forEach((n, k) => tone(N(n), t + k * 0.06, 0.4, { type: 'sawtooth', vol: 0.05, filter: 3500 }));
      [72, 76, 79, 84].forEach(n => tone(N(n), t + 0.45, 1.4, { type: 'triangle', vol: 0.09 }));
      noise(t + 0.45, 1.2, { vol: 0.06, from: 6000, to: 2000, type: 'highpass' });
    },
    // Pack : grondement qui monte, déchirure, cartes qui se retournent, révélation selon la rareté
    shake(t) { noise(t, 0.9, { vol: 0.12, from: 120, to: 900, type: 'lowpass' }); tone(55, t, 0.9, { type: 'sawtooth', vol: 0.06, slide: 2.2, filter: 400 }); },
    tear(t) { noise(t, 0.35, { vol: 0.25, from: 1500, to: 8000, q: 0.7 }); tone(N(48), t, 0.6, { type: 'sine', vol: 0.25, slide: 0.5 }); },
    flip(t) { noise(t, 0.12, { vol: 0.1, from: 2500, to: 6000, q: 2 }); },
    tick(t, k = 0) { tone(N(72 + Math.min(24, k)), t, 0.06, { type: 'square', vol: 0.035, filter: 4000 }); },
    // Ouverture pro : montée, impacts, souffle, étincelles
    riser(t, dur = 1.4) { noise(t, dur, { vol: 0.09, from: 300, to: 9000, type: 'bandpass', q: 1.4 }); tone(N(48), t, dur, { type: 'sawtooth', vol: 0.04, slide: 4, filter: 2500 }); },
    impact(t, k = 1) { tone(90, t, 0.9, { type: 'sine', vol: 0.45 * k, slide: 0.3 }); noise(t, 0.35, { vol: 0.16 * k, from: 2500, to: 200, type: 'lowpass' }); noise(t, 0.08, { vol: 0.1 * k, from: 7000, to: 9000, type: 'highpass' }); },
    // Matchs animés : tir ou frappe, et but / manche gagnée (corne + foule)
    shot(t) { if (t - lastShot < 0.05) return; lastShot = t; noise(t, 0.07, { vol: 0.1, from: 3800, to: 700, q: 0.8 }); tone(210, t, 0.07, { type: 'triangle', vol: 0.1, slide: 0.35 }); },
    goal(t) { [58, 62, 65].forEach(n => tone(N(n), t, 0.42, { type: 'sawtooth', vol: 0.05, filter: 1500 })); noise(t, 0.75, { vol: 0.1, from: 700, to: 1700, q: 0.5 }); tone(N(82), t + 0.05, 0.25, { type: 'triangle', vol: 0.07 }); },
    whoosh(t) { noise(t, 0.4, { vol: 0.12, from: 600, to: 5000, q: 0.9 }); },
    sparkle(t) { for (let k = 0; k < 6; k++) tone(N(96 + ((k * 7) % 12)), t + k * 0.045, 0.12, { type: 'sine', vol: 0.03 }); },
    slam(t, rar = 'or') { SFX.impact(t, 1.2); const r = { or: 76, legende: 81, icone: 84, argent: 74, bronze: 72 }[rar] || 76; [r - 12, r - 5, r].forEach(n => tone(N(n), t, 1.2, { type: 'sawtooth', vol: 0.045, filter: 3500 })); },
    reveal(t, rar = 'or') {
      const chords = { bronze: [60, 64, 67], argent: [62, 66, 69, 74], or: [64, 68, 71, 76], legende: [65, 69, 72, 77, 81], icone: [67, 71, 74, 79, 83, 86] };
      const ch = chords[rar] || chords.or, big = rar === 'legende' || rar === 'icone';
      ch.forEach((n, k) => tone(N(n), t + k * (big ? 0.07 : 0.04), big ? 1.8 : 0.6, { type: big ? 'sawtooth' : 'triangle', vol: big ? 0.05 : 0.09, filter: big ? 4200 : 0, detune: k % 2 ? 6 : -6 }));
      if (big) { tone(N(36), t, 1.6, { type: 'sine', vol: 0.3 }); noise(t, 1.6, { vol: 0.08, from: 9000, to: 3000, type: 'highpass' }); }
    },
  };
  function sfx(name, arg) {
    if (!opts.sfx || !init() || !SFX[name]) return;
    try { SFX[name](ctx.currentTime + 0.01, arg); } catch { /* */ }
  }

  // ── Musique d'ambiance : électro/trap « hype » générée (façon menus de jeux de sport / battle royale) ─────
  // 145 BPM en demi-tempo : kick + basse 808 qui glisse, clap sur le 3e temps, charleston rapide avec roulements,
  // accords plaqués La m → Fa → Do → Sol et arpège en plucks. Boucle de 16 mesures : intro, drop, variante, montée.
  const BPM = 145, BEAT = 60 / BPM, S16 = BEAT / 4;
  const PROG = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
  let nextBar = 0, bar = 0, timer = null;
  const M = musicOpts => Object.assign({ bus: musicBus }, musicOpts);
  const kick = (t, v = 0.55) => { tone(160, t, 0.32, M({ type: 'sine', vol: v, slide: 0.28, attack: 0.002 })); noise(t, 0.015, M({ vol: 0.08, from: 3000, to: 2000 })); };
  const bass808 = (t, note, dur, glide) => { tone(N(note), t, dur, M({ type: 'sine', vol: 0.3, attack: 0.004, slide: glide || 0 })); tone(N(note + 12), t, dur * 0.6, M({ type: 'triangle', vol: 0.05, attack: 0.004 })); };
  const clap = t => { for (const d of [0, 0.012, 0.024]) noise(t + d, 0.16, M({ vol: 0.12, from: 1700, to: 1000, q: 0.9 })); noise(t, 0.08, M({ vol: 0.06, from: 5000, to: 3000, type: 'highpass' })); };
  const hat = (t, v = 0.045) => noise(t, 0.028, M({ vol: v, from: 9000, to: 11000, type: 'highpass' }));
  const openHat = t => noise(t, 0.18, M({ vol: 0.03, from: 7000, to: 9000, type: 'highpass' }));
  const pluck = (t, n, v = 0.05, cut = 2800) => { tone(N(n), t, 0.2, M({ type: 'sawtooth', vol: v, attack: 0.003, filter: cut, detune: -9 })); tone(N(n), t, 0.2, M({ type: 'sawtooth', vol: v * 0.8, attack: 0.003, filter: cut, detune: 9 })); };
  const stab = (t, ch, v = 0.045, len = BEAT * 0.45) => ch.forEach(n => { tone(N(n + 12), t, len, M({ type: 'square', vol: v, attack: 0.004, filter: 2200 })); });
  const pad = (t, ch, len) => ch.forEach((n, k) => tone(N(n), t, len, M({ type: 'sawtooth', vol: 0.035, attack: 0.25, release: len, filter: 1400, detune: k % 2 ? 10 : -10 })));
  // Motifs sur 16 doubles-croches
  const KICK = [0, 6, 10], KICK2 = [0, 3, 6, 10, 13];
  const ARP = [0, 1, 2, 1, 2, 0, 1, 2, 0, 2, 1, 2, 0, 1, 2, 1];
  function scheduleBar(t) {
    const sec = bar % 16, ch = PROG[bar % 4], root = ch[0] - 24;
    const intro = sec < 4, build = sec === 15, drop2 = sec >= 12 && sec < 15;
    if (intro) {
      pad(t, ch, BEAT * 4);
      for (let k = 0; k < 16; k += 2) hat(t + k * S16, k % 4 ? 0.02 : 0.035);
      for (let k = 0; k < 16; k++) if (ARP[k] !== undefined && (k % 2 === 0 || sec >= 2)) pluck(t + k * S16, ch[ARP[k]] + 12, 0.035, 1200 + sec * 500);
      if (sec === 3) for (let k = 12; k < 16; k++) clap(t + k * S16);
    } else if (build) {
      // Montée : roulement de clap qui accélère + souffle qui monte, sans kick
      for (let k = 0; k < 16; k++) noise(t + k * S16, 0.06, M({ vol: 0.03 + k * 0.006, from: 1500, to: 1100, q: 0.8 }));
      for (let k = 0; k < 8; k++) noise(t + BEAT * 2 + k * S16 / 2, 0.04, M({ vol: 0.06 + k * 0.01, from: 1800, to: 1200, q: 0.8 }));
      noise(t, BEAT * 4, M({ vol: 0.05, from: 400, to: 9000, type: 'bandpass', q: 1.2 }));
      pad(t, ch, BEAT * 4);
      tone(N(root + 12), t, BEAT * 4, M({ type: 'sawtooth', vol: 0.03, attack: 1.2, slide: 2, filter: 3000 }));
    } else {
      // Drop
      for (const k of (drop2 ? KICK2 : KICK)) kick(t + k * S16);
      clap(t + 8 * S16);
      // 808 : suit la fondamentale, glisse vers la mesure suivante
      bass808(t, root, BEAT * 1.5); bass808(t + 6 * S16, root, BEAT * 0.9); bass808(t + 10 * S16, root + (sec % 2 ? 7 : 0), BEAT * 1.4, sec % 4 === 3 ? 1.5 : 0);
      // Charleston : croches, triolets ou roulement en fin de mesure
      for (let k = 0; k < 16; k += 2) hat(t + k * S16, k % 4 ? 0.03 : 0.05);
      if (drop2) for (let k = 0; k < 6; k++) hat(t + BEAT * 3 + k * BEAT / 6, 0.03 + k * 0.004);
      else for (let k = 0; k < 4; k++) hat(t + 14 * S16 + k * S16 / 2, 0.035);
      openHat(t + 4 * S16); openHat(t + 12 * S16);
      // Accords plaqués + arpège lead
      stab(t, ch); stab(t + 3 * S16, ch, 0.03); stab(t + 6 * S16, ch, 0.035);
      for (let k = 0; k < 16; k++) if (k % 2 === 0 || drop2) pluck(t + k * S16, ch[ARP[k]] + 24, drop2 ? 0.032 : 0.028, 3600);
    }
    bar++;
  }
  function pump() {
    if (!ctx || !musicOn) return;
    while (nextBar < ctx.currentTime + 1.2) { scheduleBar(Math.max(nextBar, ctx.currentTime + 0.05)); nextBar = Math.max(nextBar, ctx.currentTime + 0.05) + BEAT * 4; }
  }
  function startMusic() {
    if (!ctx || musicOn) return;
    musicOn = true; nextBar = ctx.currentTime + 0.3;
    musicBus.gain.cancelScheduledValues(ctx.currentTime);
    musicBus.gain.setTargetAtTime(MUSIC_VOL * duckLvl, ctx.currentTime, 1.2);
    clearInterval(timer); timer = setInterval(pump, 300); pump();
  }
  function stopMusic() {
    if (!ctx) return;
    musicOn = false; clearInterval(timer);
    musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
  }
  function duck(on) {
    duckLvl = on ? 0.25 : 1;
    if (ctx && musicOn) musicBus.gain.setTargetAtTime(MUSIC_VOL * duckLvl, ctx.currentTime, 0.25);
  }
  function set(kind, on) {
    opts[kind] = !!on; SAVE(`k13-${kind}`, on ? '1' : '0');
    if (!ctx) return;
    if (kind === 'sfx') sfxBus.gain.setTargetAtTime(on ? SFX_VOL : 0, ctx.currentTime, 0.05);
    if (kind === 'music') { if (on) startMusic(); else stopMusic(); }
  }
  // Aperçu hors ligne (tests) : programme la musique jusqu'à `sec` secondes d'un coup
  const _prerender = sec => { if (!ctx) return; while (nextBar < sec) { scheduleBar(nextBar); nextBar += BEAT * 4; } };
  const _sfxAt = (name, t, arg) => { if (ctx && SFX[name]) SFX[name](t, arg); };
  window.K13Audio = { sfx, duck, set, get: k => opts[k], init, _prerender, _sfxAt };
})();
