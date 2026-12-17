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
  const MUSIC_VOL = 0.45, SFX_VOL = 0.55;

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
  let lastCoin = 0, lastTap = 0;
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

  // ── Musique d'ambiance : boucle lo-fi douce générée (accords, basse, petit rythme feutré) ─────────
  // 84 BPM, Fa maj7 → Mi m7 → Ré m7 → Do maj7 ; une petite mélodie varie au hasard pour ne pas lasser.
  const BPM = 84, BEAT = 60 / BPM;
  const PROG = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]];
  const SCALE = [72, 74, 76, 77, 79, 81, 84];
  let nextBar = 0, bar = 0, timer = null;
  function scheduleBar(t) {
    const ch = PROG[bar % PROG.length];
    // Nappe : accord tenu, filtré, légèrement désaccordé
    ch.forEach((n, k) => tone(N(n), t, BEAT * 4, { type: 'sawtooth', vol: 0.06, attack: 0.6, release: BEAT * 4.2, filter: 1100, detune: k % 2 ? 7 : -7, bus: musicBus }));
    // Basse
    tone(N(ch[0] - 12), t, BEAT * 1.8, { type: 'triangle', vol: 0.18, attack: 0.02, bus: musicBus });
    tone(N(ch[0] - 12), t + BEAT * 2.5, BEAT * 1.2, { type: 'triangle', vol: 0.14, attack: 0.02, bus: musicBus });
    // Rythme feutré : grosse caisse douce + charleston
    for (let b = 0; b < 4; b++) {
      if (b === 0 || b === 2) tone(90, t + b * BEAT, 0.25, { type: 'sine', vol: 0.22, slide: 0.45, bus: musicBus });
      noise(t + b * BEAT + BEAT / 2, 0.05, { vol: 0.025, from: 7000, to: 9000, type: 'highpass', bus: musicBus });
      if (b === 1 || b === 3) noise(t + b * BEAT, 0.12, { vol: 0.03, from: 1800, to: 1200, q: 0.8, bus: musicBus });
    }
    // Mélodie clairsemée (une bar sur deux)
    if (bar % 2 === 1) {
      for (let k = 0; k < 4; k++) if (Math.random() < 0.55) tone(N(SCALE[Math.floor(Math.random() * SCALE.length)]), t + k * BEAT + (Math.random() < 0.3 ? BEAT / 2 : 0), BEAT * 0.9, { type: 'triangle', vol: 0.045, attack: 0.01, bus: musicBus });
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
