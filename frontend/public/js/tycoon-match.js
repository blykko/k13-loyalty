/* Matchs animés : quelques secondes de « direct » avant les résultats, une mise en scène par genre de jeu.
 * Le résultat est déjà connu (il vient du serveur) : la scène le raconte, elle ne décide de rien.
 *
 *   const m = K13Match.open(box, { game, title, mates: [{ id, name, look }], opp })       // carton de présentation, tout de suite
 *   await m.run(data)                                                                     // joue la scène (ou rien si coupée)
 *   K13Match.on() / K13Match.set(true|false)                                              // réglage du joueur
 *
 * Règles pour l'iPhone : aucun canvas, aucun filtre, aucun mélange, aucune 3D. Les décors sont des SVG fixes ; ce qui bouge,
 * ce sont de petits blocs, uniquement avec transform et opacity. Jamais de grand bloc agrandi (scale > 2) : le calque serait énorme.
 */
(function () {
  'use strict';
  const A = window.TycoonArt, OL = '#1b1033', KEY = 'k13t-match';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = (n, a) => { try { window.K13Audio && window.K13Audio.sfx(n, a); } catch { /* */ } };
  // Sans choix du joueur : montrés, sauf si le téléphone est réglé sur « Réduire les animations »
  const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
  const on = () => { let v = null; try { v = localStorage.getItem(KEY); } catch { /* */ } return v === null ? !calm() : v !== '0'; };
  const set = v => { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* */ } };
  const rand = (a, b) => a + Math.random() * (b - a), pick = l => l[Math.floor(Math.random() * l.length)];
  const WL = /^(fr|es|pt)$/.test(window.K13_LANG || 'fr') ? ['V', 'D'] : ['W', 'L'];
  const N = n => (typeof fmtNum === 'function' ? fmtNum(Math.round(n)) : String(Math.round(n)));
  const svg = (w, h, b) => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${b}</svg>`;
  const st = (w = 2.5) => `stroke="${OL}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  // Équipes d'en face (noms inventés)
  const FOES = ['Comètes', 'Requins', 'Cobras', 'Corsaires', 'Météores', 'Tornades', 'Fantômes', 'Vikings', 'Samouraïs', 'Gladiateurs', 'Pharaons', 'Loups Gris'];

  // ── Décors (360 × 250) ──────────────────────────────────────────────────────────────────────────
  const tree = (x, y, r = 7, c = '#3f9a4c') => `<ellipse cx="${x + 1.5}" cy="${y + r * 0.8}" rx="${r}" ry="${r * 0.45}" fill="#000" opacity=".16"/><circle cx="${x}" cy="${y}" r="${r}" fill="${c}" ${st(1.6)}/><circle cx="${x - r * 0.3}" cy="${y - r * 0.35}" r="${r * 0.32}" fill="#fff" opacity=".3"/>`;
  const house = (x, y, c = '#e4574f', w = 17) => `<ellipse cx="${x + 2}" cy="${y + 8}" rx="${w * 0.66}" ry="4" fill="#000" opacity=".18"/><rect x="${x - w / 2}" y="${y - 5}" width="${w}" height="12" rx="1.5" fill="#fff1d6" ${st(1.6)}/><path d="M${x - w / 2 - 2} ${y - 4} L${x} ${y - 13} L${x + w / 2 + 2} ${y - 4}Z" fill="${c}" ${st(1.6)}/><rect x="${x - 2}" y="${y + 1}" width="4.5" height="6" fill="#7a4a2a"/>`;
  const BG = {
    dropzone: `<rect width="360" height="250" fill="#2776b8"/><path d="M12 42 q10 -6 20 0 t20 0 M300 226 q10 -6 20 0 t20 0 M14 214 q8 -5 16 0 t16 0 M318 26 q8 -5 16 0" stroke="#8fd0f5" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".7"/>
      <path d="M58 58 Q88 14 150 27 Q222 6 274 36 Q338 56 328 120 Q342 184 284 208 Q232 244 164 225 Q98 242 58 194 Q18 152 38 108 Q32 78 58 58Z" fill="#1d5c93" opacity=".55" transform="translate(0 5)"/>
      <path d="M58 58 Q88 14 150 27 Q222 6 274 36 Q338 56 328 120 Q342 184 284 208 Q232 244 164 225 Q98 242 58 194 Q18 152 38 108 Q32 78 58 58Z" fill="#f4d998" ${st(3)}/>
      <path d="M68 64 Q94 26 152 38 Q220 18 268 46 Q324 64 315 121 Q328 176 276 198 Q228 230 164 213 Q104 228 68 186 Q34 150 51 110 Q46 84 68 64Z" fill="#7cc96a"/>
      <path d="M214 30 Q250 26 270 47 Q318 62 314 106 Q286 98 262 104 Q236 82 214 78 Q202 52 214 30Z" fill="#eaf5fb"/><path d="M60 168 Q92 156 118 172 Q132 194 118 218 Q88 214 68 186Z" fill="#eec279"/>
      <path d="M150 104 Q176 92 198 108 Q208 128 186 138 Q158 140 146 124Z" fill="#53b7ea" stroke="#2f86b8" stroke-width="2"/>
      <path d="M96 84 Q140 98 150 72 Q160 48 206 60 M96 84 Q84 126 112 158 Q150 186 214 172 Q262 164 274 128 M214 172 Q222 196 246 200" fill="none" stroke="#d9bf82" stroke-width="6" stroke-linecap="round"/>
      <path d="M238 74 L256 44 L276 74Z" fill="#8d9bb0" ${st(2)}/><path d="M249 56 L256 44 L264 57 L259 60 L255 56 L252 60Z" fill="#fff"/><path d="M268 86 L282 62 L298 86Z" fill="#7b899f" ${st(2)}/><path d="M276 72 L282 62 L289 73 L284 75 L281 72Z" fill="#fff"/>
      ${house(98, 74)}${house(118, 86, '#f0a13a')}${house(80, 92, '#5b8def')}${house(222, 158, '#8e5bd6')}${house(244, 170, '#e4574f')}${house(206, 184, '#f0a13a')}${house(128, 164, '#5b8def', 15)}
      ${[[142, 52], [156, 60], [170, 44], [60, 126], [72, 138], [58, 146], [180, 158], [168, 170], [288, 142], [298, 152], [282, 160], [128, 118], [116, 128], [236, 126], [250, 118], [152, 198], [188, 206]].map(([x, y]) => tree(x, y)).join('')}
      ${[[226, 44], [240, 38], [296, 92]].map(([x, y]) => tree(x, y, 6, '#7fb7a4')).join('')}${[[84, 184], [104, 196]].map(([x, y]) => `<path d="M${x} ${y} v-11 M${x} ${y - 5} h-4 v-4 M${x} ${y - 3} h4 v-4" stroke="#3b8f4a" stroke-width="3.4" fill="none" stroke-linecap="round"/>`).join('')}`,
    nitro: `<rect width="360" height="250" fill="#141030"/>${Array.from({ length: 78 }, (_, k) => `<circle cx="${8 + (k % 26) * 13.8 + ((Math.floor(k / 26) % 2) * 6)}" cy="${6 + Math.floor(k / 26) * 9}" r="3.6" fill="${['#8c6bff', '#ff7d5c', '#5cd0f0', '#ffd23f', '#e7def8'][(k * 7) % 5]}" opacity=".8"/>`).join('')}
      ${Array.from({ length: 52 }, (_, k) => `<circle cx="${8 + (k % 26) * 13.8 + ((Math.floor(k / 26) % 2) * 6)}" cy="${235 + Math.floor(k / 26) * 9}" r="3.6" fill="${['#ffd23f', '#5cd0f0', '#ff7d5c', '#8c6bff', '#e7def8'][(k * 3 + 1) % 5]}" opacity=".8"/>`).join('')}
      <rect x="2" y="88" width="30" height="72" rx="7" fill="#ff8a3c" ${st(3)}/><rect x="328" y="88" width="30" height="72" rx="7" fill="#3da9ff" ${st(3)}/>
      <path d="M8 96 V152 M15 94 V154 M22 94 V154 M6 104 H30 M6 114 H30 M6 124 H30 M6 134 H30 M6 144 H30" stroke="#fff" stroke-width="1.4" opacity=".65"/><path d="M352 96 V152 M345 94 V154 M338 94 V154 M330 104 H354 M330 114 H354 M330 124 H354 M330 134 H354 M330 144 H354" stroke="#fff" stroke-width="1.4" opacity=".65"/>
      <rect x="26" y="32" width="308" height="196" rx="34" fill="#2f9e58" ${st(4)}/>${[0, 1, 2, 3].map(k => `<path d="M${68 + k * 66} 34 h33 v192 h-33Z" fill="#38ad63"/>`).join('')}
      <rect x="33" y="39" width="294" height="182" rx="28" fill="none" stroke="#eafff1" stroke-width="2.6" opacity=".9"/><path d="M180 39 V221" stroke="#eafff1" stroke-width="2.6" opacity=".9"/><circle cx="180" cy="130" r="32" fill="none" stroke="#eafff1" stroke-width="2.6" opacity=".9"/><circle cx="180" cy="130" r="3.4" fill="#eafff1"/>
      <path d="M33 92 H74 V168 H33 M327 92 H286 V168 H327" fill="none" stroke="#eafff1" stroke-width="2.6" opacity=".9"/>${[[62, 58], [298, 58], [62, 202], [298, 202], [180, 58], [180, 202]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6" fill="#ffd23f" ${st(2)}/><circle cx="${x}" cy="${y}" r="2.4" fill="#fff"/>`).join('')}`,
    clutch: `<rect width="360" height="250" fill="#dcb987"/><path d="M0 40 H360 M0 90 H360 M0 140 H360 M0 190 H360 M50 0 V250 M110 0 V250 M170 0 V250 M230 0 V250 M290 0 V250" stroke="#c9a26d" stroke-width="1.6" opacity=".7"/>
      <g fill="#a9794a" ${st(3)}><rect x="-8" y="-8" width="376" height="24"/><rect x="-8" y="234" width="376" height="24"/><rect x="84" y="56" width="58" height="42" rx="4"/><rect x="84" y="152" width="58" height="42" rx="4"/><rect x="218" y="56" width="58" height="42" rx="4"/><rect x="218" y="152" width="58" height="42" rx="4"/><rect x="166" y="98" width="28" height="54" rx="4"/></g>
      <g fill="#c79259"><rect x="87" y="59" width="52" height="16" rx="3"/><rect x="87" y="155" width="52" height="16" rx="3"/><rect x="221" y="59" width="52" height="16" rx="3"/><rect x="221" y="155" width="52" height="16" rx="3"/><rect x="169" y="101" width="22" height="20" rx="3"/></g>
      ${[[158, 38], [200, 214], [44, 208], [318, 44], [306, 132], [52, 118]].map(([x, y]) => `<rect x="${x - 8}" y="${y - 8}" width="16" height="16" rx="2" fill="#d08a3c" ${st(2.2)}/><path d="M${x - 7} ${y - 7} L${x + 7} ${y + 7} M${x + 7} ${y - 7} L${x - 7} ${y + 7}" stroke="${OL}" stroke-width="1.6" opacity=".55"/>`).join('')}
      <circle cx="180" cy="42" r="19" fill="none" stroke="#fff" stroke-width="2.4" stroke-dasharray="5 5" opacity=".85"/><text x="180" y="51" text-anchor="middle" font-family="Lilita One,sans-serif" font-size="25" fill="#fff" opacity=".9">A</text><circle cx="180" cy="206" r="19" fill="none" stroke="#fff" stroke-width="2.4" stroke-dasharray="5 5" opacity=".85"/><text x="180" y="215" text-anchor="middle" font-family="Lilita One,sans-serif" font-size="25" fill="#fff" opacity=".9">B</text>`,
    frontline: `<rect width="360" height="250" fill="#4b5670"/><path d="M0 125 H360 M180 0 V250" stroke="#59657f" stroke-width="54"/><path d="M0 125 H132 M228 125 H360 M180 0 V76 M180 174 V250" stroke="#e8edf7" stroke-width="2.6" stroke-dasharray="12 10" opacity=".7"/>
      <g ${st(3)}><rect x="-6" y="-6" width="118" height="84" rx="6" fill="#2f3850"/><rect x="248" y="-6" width="118" height="84" rx="6" fill="#363153"/><rect x="-6" y="172" width="118" height="84" rx="6" fill="#363153"/><rect x="248" y="172" width="118" height="84" rx="6" fill="#2f3850"/></g>
      ${[[8, 10], [40, 10], [72, 10], [8, 42], [40, 42], [72, 42], [262, 10], [294, 10], [326, 10], [262, 42], [294, 42], [326, 42], [8, 188], [40, 188], [72, 188], [8, 220], [40, 220], [262, 188], [294, 188], [326, 188], [294, 220], [326, 220]].map(([x, y], k) => `<rect x="${x}" y="${y}" width="22" height="18" rx="3" fill="${k % 3 === 1 ? '#ffd76a' : '#56617e'}" opacity="${k % 3 === 1 ? 0.85 : 1}"/>`).join('')}
      ${[[140, 92, 0], [220, 158, 0], [138, 160, 90], [222, 90, 90]].map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r})"><rect x="-15" y="-5" width="30" height="10" rx="3" fill="#f59e0b" ${st(2.2)}/><path d="M-9 5 l6 -10 M1 5 l6 -10" stroke="${OL}" stroke-width="3"/></g>`).join('')}
      ${[[36, 126, '#e4574f'], [326, 122, '#5b8def']].map(([x, y, c]) => `<rect x="${x - 17}" y="${y - 9}" width="34" height="18" rx="6" fill="${c}" ${st(2.4)}/><rect x="${x - 7}" y="${y - 7}" width="13" height="14" rx="3" fill="#bfe6ff" opacity=".85"/>`).join('')}
      <circle cx="180" cy="125" r="40" fill="#ffd23f" opacity=".12"/><circle cx="180" cy="125" r="40" fill="none" stroke="#ffd23f" stroke-width="3" stroke-dasharray="9 7"/>`,
    lanes: `<rect width="360" height="250" fill="#2c6e45"/>${Array.from({ length: 40 }, (_, k) => tree(14 + (k * 67) % 336, 12 + (k * 41) % 230, 6 + (k % 3), ['#2f8a4b', '#277a42', '#3a9a55'][k % 3])).join('')}
      <path d="M58 26 Q150 96 182 126 T316 224" stroke="#4db4e6" stroke-width="26" fill="none" opacity=".95" stroke-linecap="round"/><path d="M58 26 Q150 96 182 126 T316 224" stroke="#8ad8f7" stroke-width="5" fill="none" stroke-dasharray="14 16" opacity=".7" stroke-linecap="round"/>
      <path d="M48 206 V64 Q48 40 74 40 H312 M48 206 L312 40 M48 206 H286 Q312 206 312 182 V40" stroke="#8a6b3c" stroke-width="25" fill="none" stroke-linejoin="round"/><path d="M48 206 V64 Q48 40 74 40 H312 M48 206 L312 40 M48 206 H286 Q312 206 312 182 V40" stroke="#e3c183" stroke-width="20" fill="none" stroke-linejoin="round"/>
      <circle cx="46" cy="208" r="31" fill="#7fa6d8" ${st(3)}/><circle cx="46" cy="208" r="23" fill="#a9c8ee"/><circle cx="314" cy="38" r="31" fill="#d88a7f" ${st(3)}/><circle cx="314" cy="38" r="23" fill="#eeb4a9"/>
      ${[[48, 132, '#3da9ff'], [132, 153, '#3da9ff'], [152, 206, '#3da9ff'], [192, 40, '#ff5a4d'], [232, 90, '#ff5a4d'], [312, 118, '#ff5a4d']].map(([x, y, c]) => `<ellipse cx="${x}" cy="${y + 6}" rx="10" ry="4" fill="#000" opacity=".25"/><path d="M${x - 7} ${y + 6} L${x - 5} ${y - 11} H${x + 5} L${x + 7} ${y + 6}Z" fill="#d7d2e6" ${st(2)}/><circle cx="${x}" cy="${y - 14}" r="5.4" fill="${c}" ${st(2)}/>`).join('')}`,
    board: `<rect width="360" height="250" fill="#241552"/>${Array.from({ length: 34 }, (_, k) => `<circle cx="${(k * 53) % 360}" cy="${(k * 37) % 250}" r="${k % 4 ? 1.2 : 2}" fill="#fff" opacity="${0.25 + (k % 3) * 0.2}"/>`).join('')}
      <ellipse cx="180" cy="146" rx="112" ry="70" fill="#130a30" opacity=".6"/><path d="M180 58 L284 92 V152 L180 190 L76 152 V92Z" fill="#6a45c9" ${st(3.4)}/><path d="M76 152 L180 190 L284 152 V166 L180 206 L76 166Z" fill="#3b2580" ${st(3.4)}/><path d="M180 66 L275 96 V148 L180 182 L85 148 V96Z" fill="#7d57e0"/>
      ${Array.from({ length: 21 }, (_, k) => { const r = Math.floor(k / 7), c = k % 7, x = 108 + c * 24 + (r % 2 ? 12 : 0), y = 98 + r * 25; return x < 262 ? `<path d="M${x} ${y - 12} l11 6 v12 l-11 6 l-11 -6 v-12Z" fill="${(r + c) % 2 ? '#8f6bf0' : '#6e49cf'}" stroke="#5535ad" stroke-width="1.4"/>` : ''; }).join('')}`,
  };

  // ── Petits acteurs ──────────────────────────────────────────────────────────────────────────────
  const car = c => svg(40, 24, `<rect x="5" y="1" width="8" height="5" rx="2" fill="${OL}"/><rect x="26" y="1" width="8" height="5" rx="2" fill="${OL}"/><rect x="5" y="18" width="8" height="5" rx="2" fill="${OL}"/><rect x="26" y="18" width="8" height="5" rx="2" fill="${OL}"/><rect x="2" y="3.5" width="36" height="17" rx="7" fill="${c}" ${st(2.2)}/><path d="M23 6 q6 6 0 12 l-5 -1.5 v-9Z" fill="#cdeeff" ${st(1.4)}/><rect x="7" y="7" width="9" height="10" rx="2.5" fill="#fff" opacity=".28"/><circle cx="35" cy="7.6" r="1.7" fill="#fff6bf"/><circle cx="35" cy="16.4" r="1.7" fill="#fff6bf"/>`);
  const ball = svg(24, 24, `<circle cx="12" cy="12" r="10.4" fill="#fff" ${st(2.2)}/><path d="M12 7.4 l4.4 3.2 -1.7 5.2 h-5.4 l-1.7 -5.2Z" fill="#6b6385"/><path d="M12 7.4 V2.4 M16.4 10.6 L21 9 M14.7 15.8 L17.6 20 M9.3 15.8 L6.4 20 M7.6 10.6 L3 9" stroke="#6b6385" stroke-width="1.8"/>`);
  const soldier = (c, d) => svg(24, 24, `<rect x="13" y="10.4" width="11" height="3.6" rx="1.4" fill="${OL}"/><circle cx="12" cy="12" r="8" fill="${c}" ${st(2.2)}/><circle cx="12" cy="12" r="4" fill="${d}"/><circle cx="10" cy="9.6" r="1.7" fill="#fff" opacity=".6"/>`);
  const minions = c => svg(40, 14, [6, 20, 34].map(x => `<circle cx="${x}" cy="7" r="5" fill="${c}" ${st(1.8)}/><circle cx="${x - 1.5}" cy="5.5" r="1.4" fill="#fff" opacity=".7"/>`).join(''));
  const crystal = c => svg(30, 38, `<path d="M15 2 L27 14 L15 36 L3 14Z" fill="${c}" ${st(2.6)}/><path d="M15 2 L20 14 L15 36 L10 14Z" fill="#fff" opacity=".45"/>`);
  const burst = c => svg(48, 48, `<path d="M24 2 L29 15 L42 8 L35 20 L47 24 L35 29 L42 41 L29 34 L24 47 L19 34 L6 41 L13 29 L1 24 L13 20 L6 8 L19 15Z" fill="${c}" ${st(2)}/><circle cx="24" cy="24" r="8" fill="#fff"/>`);
  const plane = svg(60, 40, `<path d="M4 20 Q6 14 18 14 L44 14 Q58 15 58 20 Q58 25 44 26 L18 26 Q6 26 4 20Z" fill="#e8ecf6" ${st(2.4)}/><path d="M24 14 L14 1 H23 L38 14Z M24 26 L14 39 H23 L38 26Z" fill="#8c6bff" ${st(2.2)}/><path d="M8 15 L3 7 H10 L15 14Z" fill="#8c6bff" ${st(2)}/><path d="M48 17.6 h5 v5 h-5z" fill="#7fd3f5"/>`);
  const chute = c => svg(40, 40, `<path d="M3 20 A17 17 0 0 1 37 20 Q31 15 26 20 Q20 15 14 20 Q9 15 3 20Z" fill="${c}" ${st(2.2)}/><path d="M4 20 L19 37 M14 20 L20 37 L26 20 M36 20 L21 37" stroke="${OL}" stroke-width="1.4" fill="none"/>`);
  // Petites créatures de l'auto-battler
  const UNIT = [
    c => svg(28, 28, `<path d="M4 22 Q3 7 14 7 Q25 7 24 22 Q19 26 14 24 Q9 26 4 22Z" fill="${c}" ${st(2.2)}/><circle cx="10.5" cy="15" r="2" fill="${OL}"/><circle cx="17.5" cy="15" r="2" fill="${OL}"/><path d="M11 19.4 q3 2 6 0" stroke="${OL}" stroke-width="1.8" fill="none"/>`),
    c => svg(28, 28, `<path d="M7 26 V14 Q7 6 14 6 Q21 6 21 14 V26Z" fill="${c}" ${st(2.2)}/><path d="M8 12 H20 V17 H8Z" fill="${OL}"/><circle cx="12" cy="14.6" r="1.4" fill="#ffd23f"/><circle cx="16.4" cy="14.6" r="1.4" fill="#ffd23f"/><path d="M14 6 V1.6" stroke="#ff5a4d" stroke-width="3" stroke-linecap="round"/>`),
    c => svg(28, 28, `<path d="M3 13 L14 1 L25 13Z" fill="${c}" ${st(2.2)}/><path d="M7 26 Q6 13 14 13 Q22 13 21 26Z" fill="#f1c7a5" ${st(2.2)}/><circle cx="11.4" cy="18" r="1.6" fill="${OL}"/><circle cx="16.6" cy="18" r="1.6" fill="${OL}"/>`),
  ];

  // ── La scène : place et déplace des blocs, coordonnées 360 × 250 ─────────────────────────────────
  function Stage(el, game) {
    el.innerHTML = `<div class="mt-bg">${svg(360, 250, BG[game] || BG.clutch)}</div>`;
    const k = (el.clientWidth || 360) / 360, timers = new Set(); let dead = false;
    const T = n => `translate3d(${(n.x * k).toFixed(1)}px,${(n.y * k).toFixed(1)}px,0) rotate(${n.r}deg) scale(${n.s})`;
    const api = {
      k,
      add(html, x, y, w, h, cls = '', s = 1) {
        const n = document.createElement('div'); n.className = `mt-a ${cls}`; Object.assign(n, { x, y, s, r: 0 });
        n.style.cssText = `width:${w * k}px;height:${h * k}px;margin:${-h * k / 2}px 0 0 ${-w * k / 2}px;transform:${T(n)}`;
        n.innerHTML = html; el.appendChild(n); return n;
      },
      // Déplace (et tourne, agrandit) un bloc : la position finale est gardée
      to(n, p, ms, ease = 'cubic-bezier(.45,.05,.4,1)', delay = 0) {
        if (dead) return; const a = T(n); Object.assign(n, p); const b = T(n);
        n.style.transform = b; n.animate([{ transform: a }, { transform: b }], { duration: ms, easing: ease, delay, fill: 'backwards' });
      },
      fade(n, o, ms = 200) { if (dead) return; const a = getComputedStyle(n).opacity; n.style.opacity = o; n.animate([{ opacity: a }, { opacity: o }], { duration: ms, easing: 'linear' }); },
      pop(n, from = 0.2, ms = 260) { if (dead) return; const b = T(n), s = n.s; n.s = s * from; const a = T(n); n.s = s * 1.12; const m = T(n); n.s = s; n.animate([{ transform: a, opacity: 0 }, { transform: m, opacity: 1, offset: 0.7 }, { transform: b, opacity: 1 }], { duration: ms, easing: 'ease-out' }); },
      // Éclat : apparaît, grossit, disparaît
      flash(html, x, y, w, ms = 340, cls = '') { if (dead) return; const n = api.add(html, x, y, w, w, cls, 1); const b = T(n); n.s = 0.3; const a = T(n); n.s = 1.35; const c = T(n); n.animate([{ transform: a, opacity: 1 }, { transform: b, opacity: 1, offset: 0.4 }, { transform: c, opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'forwards' }); api.at(ms + 40, () => n.remove()); },
      // Tir : un trait entre deux points
      shot(a, b, c = '#fff3b0') { if (dead) return; const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy); const n = api.add('', (a.x + b.x) / 2, (a.y + b.y) / 2, len, 2.4, 'mt-shot'); n.r = Math.atan2(dy, dx) * 57.3; n.style.transform = T(n); n.style.background = c; n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, fill: 'forwards' }); api.at(200, () => n.remove()); },
      say(txt, cls = '') { const n = document.createElement('div'); n.className = `mt-say ${cls}`; n.innerHTML = `<b${txt.length > 9 ? ' class="sm"' : ''}>${txt}</b>`; el.appendChild(n); n.firstChild.animate([{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.14)', opacity: 1, offset: 0.3 }, { transform: 'scale(1)', opacity: 1, offset: 0.45 }, { transform: 'scale(1)', opacity: 1, offset: 0.82 }, { transform: 'scale(1.1)', opacity: 0 }], { duration: 620, fill: 'forwards' }); api.at(640, () => n.remove()); return n; },
      shake(a = 5) { if (dead) return; el.animate([{ transform: 'none' }, { transform: `translate(${a}px,${-a / 2}px)` }, { transform: `translate(${-a}px,${a / 2}px)` }, { transform: `translate(${a / 2}px,0)` }, { transform: 'none' }], { duration: 240 }); },
      at(ms, fn) { const t = setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms); timers.add(t); },
      // Valeur qui avance de 0 à 1 (chiffre qui défile, rayon de la zone), à 20 ou 30 images par seconde
      each(ms, fn, gap = 48) { const t0 = performance.now(); let last = 0; const f = t => { if (dead) return; const q = Math.max(0, Math.min(1, (t - t0) / ms)); if (t - last > gap || q === 1) { last = t; fn(q); } if (q < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); },
      stop() { dead = true; timers.forEach(clearTimeout); timers.clear(); el.getAnimations?.({ subtree: true }).forEach(a => a.cancel()); },
      get dead() { return dead; },
    };
    return api;
  }
  const badge = (m, ring) => `<span class="mt-face" style="--r:${ring}">${A.portrait({ ...m.look, bg: '#ffe9a8' }, 64)}</span>`;
  const foeLook = k => A.worker(k * 13 + 5, { headset: 1, neon: '#ff5a4d' });

  // ── Mises en scène ──────────────────────────────────────────────────────────────────────────────
  // Chacune renvoie sa durée ; ui = { top(html), feed(txt), step(k, html, cls), mate(i, txt), lose(i) }
  const SCENE = {
    // Battle royale : largage, zone qui se referme, compteur de joueurs en vie ; chacun sort à sa vraie place
    dropzone(g, d, ui) {
      const C = { x: rand(150, 214), y: rand(104, 142) }, RUN = 3300, T0 = 640, best = Math.max(1, d.place), M = d.mates.slice(0, 5);
      const foes = [0, 1, 2, 3, 4].map(k => g.add(svg(300, 200, Array.from({ length: 9 }, () => { const a = rand(0, 6.28), r = rand(18, 98 - k * 15); return `<circle cx="${(150 + Math.cos(a) * r * 1.4).toFixed(1)}" cy="${(100 + Math.sin(a) * r * 0.95).toFixed(1)}" r="3.4" fill="#ff5a4d" ${st(1.4)}/>`; }).join('')), 180, 125, 300, 200));
      // La zone : un seul dessin à la taille du terrain, dont seul le rayon change. (Un calque agrandi ×5 coûterait des centaines de Mo sur iPhone.)
      const R = [150, 92, 54, 30], zone = g.add(svg(360, 250, `<path fill="#5a24b0" fill-opacity=".56" fill-rule="evenodd"/><circle cx="${C.x}" cy="${C.y}" fill="none" stroke="#b983ff" stroke-opacity=".5" stroke-width="10"/><circle cx="${C.x}" cy="${C.y}" fill="none" stroke="#f3e2ff" stroke-width="2.8"/><circle cx="${C.x}" cy="${C.y}" r="${R[0]}" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="6 4.4" opacity=".9"/>`), 180, 125, 360, 250);
      const [storm, glow, edge, next] = zone.firstChild.children;
      const size = r => { storm.setAttribute('d', `M0 0H360V250H0Z M${C.x - r} ${C.y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`); glow.setAttribute('r', r + 4); edge.setAttribute('r', r); };
      // Rayon à l'instant q (0 → 1) : quatre fermetures, avec un petit temps d'arrêt entre chaque
      const radius = q => { const k = Math.min(3, Math.floor(q * 4)), a = k ? R[k - 1] : 240, f = Math.min(1, (q * 4 - k) / 0.86); return Math.round((a + (R[k] - a) * f) * 10) / 10; };
      size(240);
      const pl = g.add(plane, -30, 60, 62, 42, '', 1); g.to(pl, { x: 400, y: 86 }, 900, 'linear');
      const me = M.map((m, k) => {
        const a = (k / M.length) * 6.28 + rand(0, 0.6), n = g.add(badge(m, '#ffd23f'), 90 + k * 70, 66, 30, 30, 'mt-me', 1); n.style.opacity = 0; n.a = a;
        const c = g.add(chute(['#8c6bff', '#ff7d5c', '#36c152', '#3da9ff', '#ffd23f'][k]), 90 + k * 70, 46, 34, 34); c.style.opacity = 0;
        const p = { x: C.x + Math.cos(a) * 118, y: C.y + Math.sin(a) * 76 };
        g.at(150 + k * 90, () => { n.style.opacity = 1; c.style.opacity = 1; g.to(n, p, 560); g.to(c, { x: p.x, y: p.y - 22 }, 560); });
        g.at(720 + k * 90, () => g.fade(c, 0, 160));
        return n;
      });
      ui.top(`<span>EN VIE</span><b>${N(d.of)}</b>`); g.at(120, () => ui.feed('Largage sur l\'île'));
      // Compteur : descend jusqu'à la meilleure place ; chaque joueur sort quand il affiche la sienne
      const lgN = Math.log(d.of), lgB = Math.log(best), alive = q => Math.exp(lgN + (lgB - lgN) * q), when = p => (lgN === lgB ? 1 : Math.min(1, (lgN - Math.log(Math.max(1, p))) / (lgN - lgB)));
      g.at(T0, () => { g.each(RUN, q => ui.num(N(Math.max(best, alive(q))))); g.each(RUN, q => size(radius(q)), 30); });
      const step = RUN / 4;
      R.forEach((r, k) => g.at(T0 + k * step, () => {
        g.at(step * 0.88, () => next.setAttribute('r', R[k + 1] || 0));
        g.fade(foes[k], 0, step * 0.8);
        me.forEach(n => { if (!n.out) { n.a += rand(-0.5, 0.9); const q = r * rand(0.35, 0.62); g.to(n, { x: C.x + Math.cos(n.a) * q * 1.15, y: C.y + Math.sin(n.a) * q * 0.8 }, step * 0.95); } });
        if (k) ui.feed(['', 'La zone se referme', 'Nouvelle zone', 'Dernière zone !'][k]); S('whoosh');
      }));
      M.forEach((m, k) => {
        const t = T0 + RUN * when(m.place);
        for (let j = 0; j < 3; j++) { const tk = T0 + rand(0.12, 0.9) * (t - T0); if (tk > T0 + 120) g.at(tk, () => { if (me[k].out) return; const p = { x: me[k].x + rand(-44, 44), y: me[k].y + rand(-32, 32) }; g.shot(me[k], p); g.flash(burst('#ffb020'), p.x, p.y, 22); S('shot'); ui.mate(k, '+1 élim'); if (j === 0) ui.feed([`${m.name} fait une élimination`, `${m.name} prend la hauteur`, `${m.name} trouve un coffre doré`]); }); }
        if (m.place > 1) g.at(t, () => { me[k].out = true; me[k].classList.add('out'); g.flash(burst('#ff5a4d'), me[k].x, me[k].y, 30); ui.lose(k, `#${N(m.place)}`); ui.feed(`${m.name} termine ${N(m.place)}e`); S('impact', 0.25); });
        else g.at(t, () => { g.to(me[k], { s: 1.7 }, 300); ui.lose(k, '#1', 'win'); });
      });
      return T0 + RUN + 120;
    },
    // Foot en voiture : une action par tour du tournoi, le vrai score de chaque série
    nitro(g, d, ui) {
      const R = d.rounds, D = Math.max(640, Math.min(1150, 3900 / R.length)), mine = d.color, foe = '#3da9ff', home = [[92, 130], [122, 84], [122, 176]], away = [[268, 130], [238, 84], [238, 176]];
      const me = home.map(([x, y], k) => { const n = g.add(car(mine === foe ? '#ff8a3c' : mine), x, y, 38, 23); n.k = k; return n; }), op = away.map(([x, y]) => { const n = g.add(car(foe), x, y, 38, 23); n.r = 180; g.to(n, { r: 180 }, 1); return n; });
      const b = g.add(ball, 180, 130, 19, 19, 'mt-ball');
      const face = (n, x, y) => Math.atan2(y - n.y, x - n.x) * 57.3;
      R.forEach((r, i) => g.at(i * D, () => {
        ui.vs(r, i); const A0 = r.won ? me : op, B0 = r.won ? op : me, dir = r.won ? 1 : -1, up = Math.random() < 0.5 ? -1 : 1;
        if (i) { me.forEach((n, k) => g.to(n, { x: home[k][0], y: home[k][1], r: 0 }, D * 0.16)); op.forEach((n, k) => g.to(n, { x: away[k][0], y: away[k][1], r: 180 }, D * 0.16)); g.to(b, { x: 180, y: 130, r: 0 }, D * 0.14); }
        const go = (n, x, y, ms, dl = 0) => { const a = face(n, x, y); g.to(n, { x, y, r: a }, ms, 'cubic-bezier(.3,.1,.3,1)', dl); };
        const P1 = { x: 180 + dir * 44, y: 130 + up * 52 }, P2 = { x: 180 + dir * 92, y: 130 - up * 20 }, G = { x: 180 + dir * 160, y: 130 + rand(-18, 18) };
        g.at(D * 0.18, () => { go(A0[0], 180 - dir * 12, 130, D * 0.16); B0.forEach((n, k) => go(n, 180 + dir * (60 + k * 26), 130 + (k - 1) * 40, D * 0.4)); });
        g.at(D * 0.3, () => { g.to(b, { ...P1, r: 200 * dir }, D * 0.17, 'ease-out'); go(A0[1], P1.x - dir * 16, P1.y, D * 0.18); S('shot'); });
        g.at(D * 0.47, () => { g.to(b, { ...P2, r: 420 * dir }, D * 0.14, 'ease-out'); go(A0[2], P2.x - dir * 18, P2.y, D * 0.16); go(B0[0], G.x - dir * 26, G.y + up * 14, D * 0.2); if (r.won) ui.mate(1 % d.mates.length, 'Passe'); });
        g.at(D * 0.6, () => { g.to(b, { ...G, r: 900 * dir }, D * 0.15, 'cubic-bezier(.2,.6,.4,1)'); go(A0[2], P2.x + dir * 24, P2.y, D * 0.2); });
        g.at(D * 0.72, () => {
          g.flash(burst(r.won ? '#ffd23f' : '#3da9ff'), G.x - dir * 6, G.y, 54, 420); g.shake(r.won ? 5 : 3); ui.score(r, i);
          if (r.won) { g.say('BUT !', 'gold'); S('goal'); const k = Math.floor(rand(0, d.mates.length)); ui.mate(k, 'But !'); ui.feed([`${d.mates[k].name} marque !`, `${d.mates[k].name} met la balle au fond`, `Passe parfaite de ${d.mates[k].name}`]); }
          else { S('impact', 0.35); ui.feed(`${r.opp} marque et passe`); }
        });
      }));
      return R.length * D;
    },
    clutch(g, d, ui) { return fps(g, d, ui, { zone: false, sites: [{ x: 180, y: 42 }, { x: 180, y: 206 }], win: ['Bombe désamorcée !', 'Site pris !'], a: ['#ffd23f'], foe: '#ff5a4d' }); },
    frontline(g, d, ui) { return fps(g, d, ui, { zone: true, sites: [{ x: 180, y: 125 }], win: ['Zone capturée !', 'Zone tenue !'], foe: '#ff5a4d' }); },
    // MOBA : 7 matchs de ligue, la vague pousse vers la base du perdant
    lanes(g, d, ui) {
      const L = d.rounds, D = 540, B = { x: 46, y: 202 }, Rr = { x: 314, y: 32 };
      const mineC = g.add(crystal('#3da9ff'), B.x, B.y, 25, 32), foeC = g.add(crystal('#ff5a4d'), Rr.x, Rr.y, 25, 32);
      const lane = [[{ x: 48, y: 120 }, { x: 118, y: 40 }], [{ x: 130, y: 155 }, { x: 222, y: 97 }], [{ x: 150, y: 206 }, { x: 306, y: 170 }]];
      const w = lane.map(([a]) => g.add(minions('#7cc8ff'), a.x, a.y, 30, 11)), v = lane.map(([, b]) => g.add(minions('#ff9a8f'), b.x, b.y, 30, 11));
      const mates = d.mates.slice(0, 5), slot = [[62, 104], [134, 146], [154, 196], [172, 214], [110, 118]], slotB = [[104, 48], [222, 108], [300, 178], [286, 196], [252, 132]];
      const me = mates.map((m, k) => g.add(badge(m, '#3da9ff'), slot[k][0], slot[k][1], 25, 25)), op = slotB.map(([x, y], k) => g.add(badge({ look: foeLook(k) }, '#ff5a4d'), x, y, 21, 21));
      ui.top(`<span>LIGUE</span><b>0 ${WL[0]} · 0 ${WL[1]}</b>`); let V = 0, X = 0;
      L.forEach((m, i) => g.at(i * D, () => {
        const q = m.won ? 0.78 : 0.2, mx = (a, b, t) => a + (b - a) * t;
        w.forEach((n, k) => { const [a, b] = lane[k], t = Math.min(0.95, q + rand(-0.1, 0.1)); g.to(n, { x: mx(a.x, b.x, t), y: mx(a.y, b.y, t) }, D * 0.62); g.to(v[k], { x: mx(a.x, b.x, t) + 15, y: mx(a.y, b.y, t) - 9 }, D * 0.62); });
        me.forEach((n, k) => g.to(n, m.won ? { x: mx(slot[k][0], Rr.x, 0.72) + rand(-8, 8), y: mx(slot[k][1], Rr.y, 0.72) + rand(-6, 6) } : { x: mx(slot[k][0], B.x, 0.45) + rand(-6, 6), y: mx(slot[k][1], B.y, 0.45) + rand(-6, 6) }, D * 0.6));
        op.forEach((n, k) => g.to(n, m.won ? { x: mx(slotB[k][0], Rr.x, 0.45) + rand(-6, 6), y: mx(slotB[k][1], Rr.y, 0.45) + rand(-6, 6) } : { x: mx(slotB[k][0], B.x, 0.72) + rand(-8, 8), y: mx(slotB[k][1], B.y, 0.72) + rand(-6, 6) }, D * 0.6));
        g.at(D * 0.36, () => { const a = pick(me), b = pick(op); g.shot(a, b, '#9fe6ff'); g.shot(pick(op), pick(me), '#ffb3a8'); S('shot'); });
        g.at(D * 0.66, () => {
          const c = m.won ? foeC : mineC; g.flash(burst(m.won ? '#ffd23f' : '#ff5a4d'), c.x, c.y, 58, 360); g.to(c, { s: 0.72 }, 90); g.at(130, () => g.to(c, { s: 1 }, 160));
          m.won ? V++ : X++; ui.top(`<span>LIGUE</span><b>${V} ${WL[0]} · ${X} ${WL[1]}</b>`); ui.step(i, WL[m.won ? 0 : 1], m.won ? 'w' : 'l'); S(m.won ? 'tick' : 'impact', m.won ? i * 3 : 0.25);
          if (m.won) { const k = Math.floor(rand(0, mates.length)); ui.mate(k, pick(['Tour !', 'Doublé', 'Vol !'])); ui.feed([`${mates[k].name} détruit une tour`, `${mates[k].name} vole l'objectif !`, 'Combat d\'équipe gagné', 'La base d\'en face tombe']); } else ui.feed(['Combat d\'équipe perdu', 'Notre base tombe', 'Ils prennent l\'avantage']);
        });
      }));
      return L.length * D + 60;
    },
    // Auto-battler : lobby de 8, les barres de vie fondent, on sort à sa vraie place
    board(g, d, ui) {
      const pos = [[40, 56], [40, 126], [40, 196], [124, 214], [236, 214], [320, 196], [320, 126], [320, 56]], mine = d.mates.slice(0, 2), D = 470;
      const free = [1, 2, 3, 4, 5, 6, 7, 8].filter(p => !mine.some(m => m.place === p)).sort(() => Math.random() - 0.5), seats = pos.map((_, k) => k).sort(() => Math.random() - 0.5);
      const all = seats.map((q, k) => { const m = mine[k] || null, place = m ? m.place : free[k - mine.length], [x, y] = pos[q];
        const n = g.add(`${badge(m || { look: foeLook(k * 3 + 1) }, m ? '#ffd23f' : '#8f83b8')}<span class="mt-hp"><i></i></span>`, x, y, 34, 34, m ? 'mt-me' : ''); return { n, m, place, hp: 1, i: n.querySelector('.mt-hp i') }; });
      const uA = [0, 1, 2].map(k => g.add(UNIT[k](['#5ce08a', '#ffd23f', '#5cc8ff'][k]), 128 + (k % 2) * 12, 100 + k * 26, 25, 25)), uB = [0, 1, 2].map(k => g.add(UNIT[(k + 1) % 3](['#ff7d8f', '#c58bff', '#ff9d5c'][k]), 232 - (k % 2) * 12, 100 + k * 26, 25, 25));
      const last = Math.min(...mine.map(m => m.place)), outs = Math.min(7, 9 - last - (last === 1 ? 1 : 0));
      ui.top('<span>EN VIE</span><b>8</b>');
      for (let i = 0; i < Math.max(2, outs); i++) g.at(120 + i * D, () => {
        const hit = [0, 1, 2]; hit.forEach(k => { const y = 100 + k * 26; g.to(uA[k], { x: 172, y: y + rand(-6, 6) }, D * 0.32, 'ease-in'); g.to(uB[k], { x: 190, y: y + rand(-6, 6) }, D * 0.32, 'ease-in'); });
        g.at(D * 0.33, () => { hit.forEach(k => g.flash(burst(['#ffd23f', '#fff', '#ff9d5c'][k]), 181, 100 + k * 26, 24, 260)); S('shot'); hit.forEach(k => { g.to(uA[k], { x: 128 + (k % 2) * 12, y: 100 + k * 26 }, D * 0.36, 'ease-out'); g.to(uB[k], { x: 232 - (k % 2) * 12, y: 100 + k * 26 }, D * 0.36, 'ease-out'); }); });
        g.at(D * 0.5, () => {
          const out = 8 - i;
          all.forEach(p => { if (p.dead) return; p.hp = p.place === out ? 0 : Math.max(0.12 + (8 - p.place) * 0.05, p.hp - rand(0.06, 0.18)); p.i.style.transform = `scaleX(${p.hp.toFixed(2)})`; p.i.classList.toggle('low', p.hp < 0.35);
            if (p.place === out) { p.dead = true; p.n.classList.add('out'); g.flash(burst('#ff5a4d'), p.n.x, p.n.y, 34); const j = p.m ? mine.indexOf(p.m) : -1; if (j >= 0) { ui.lose(j, `#${p.place}`); ui.feed(`${p.m.name} termine ${p.place}e`); S('impact', 0.3); } } });
          ui.num(String(7 - i)); const j = all.find(p => p.m && !p.dead); if (j) { ui.mate(mine.indexOf(j.m), pick(['Combat gagné', 'Niveau +1', 'Trio !'])); if (i % 2 === 0) ui.feed([`${j.m.name} améliore son équipe`, `${j.m.name} gagne son combat`, `${j.m.name} trouve la bonne pièce`, `${j.m.name} garde son or`]); }
        });
      });
      const t = 120 + Math.max(2, outs) * D; if (last === 1) g.at(t - 60, () => { const w = all.find(p => p.place === 1); g.to(w.n, { s: 1.5 }, 260); ui.lose(mine.indexOf(w.m), '#1', 'win'); });
      return t + 60;
    },
  };
  // FPS (à la bombe, ou à la zone) : une manche décisive par tour du tournoi
  function fps(g, d, ui, o) {
    const R = d.rounds, D = Math.max(640, Math.min(1150, 3900 / R.length)), n0 = Math.max(d.size, d.mates.length), foe = o.foe;
    const ax = k => ({ x: 30 + (k % 2) * 22, y: 125 + (k - (n0 - 1) / 2) * 34 }), bx = k => ({ x: 330 - (k % 2) * 22, y: 125 + (k - (n0 - 1) / 2) * 34 });
    const cap = o.zone ? g.add('<i></i>', 180, 125, 78, 78, 'mt-cap', 0.01) : null;
    const me = Array.from({ length: n0 }, (_, k) => { const p = ax(k), m = d.mates[k]; return g.add(m ? badge(m, '#3da9ff') : soldier('#7fb7e8', '#dff1ff'), p.x, p.y, m ? 26 : 34, m ? 26 : 34); });
    const op = Array.from({ length: n0 }, (_, k) => { const p = bx(k), n = g.add(soldier(foe, '#ffd2cc'), p.x, p.y, 34, 34); n.r = 180; g.to(n, { r: 180 }, 1); return n; });
    R.forEach((r, i) => g.at(i * D, () => {
      ui.vs(r, i); const site = o.sites[i % o.sites.length], W = r.won ? me : op, L = r.won ? op : me, up = site.y < 125 ? -1 : 1;
      if (cap) { cap.classList.toggle('red', !r.won); g.to(cap, { s: 0.01 }, 1); }
      const all = [...me, ...op]; if (i) { all.forEach(n => { n.classList.remove('out'); n.style.opacity = 1; }); me.forEach((n, k) => g.to(n, { ...ax(k), r: 0 }, D * 0.12)); op.forEach((n, k) => g.to(n, { ...bx(k), r: 180 }, D * 0.12)); }
      g.at(D * 0.14, () => { me.forEach((n, k) => g.to(n, { x: 118 + (k % 3) * 14 - (k % 2) * 18, y: 125 + (site.y - 125) * 0.6 + (k - (n0 - 1) / 2) * 17 }, D * 0.3)); op.forEach((n, k) => g.to(n, { x: 242 - (k % 3) * 14 + (k % 2) * 18, y: 125 + (site.y - 125) * 0.6 + (k - (n0 - 1) / 2) * 17 }, D * 0.3)); });
      // Échange de tirs : l'équipe qui perd tombe, l'autre garde 1 à 3 joueurs
      const keep = Math.min(n0 - 1, 1 + Math.floor(rand(0, 3))), fall = [...L.map(n => [n, W]), ...W.slice(keep).map(n => [n, L])].sort(() => Math.random() - 0.5);
      fall.sort((a, b) => (a[0] === L[0] ? 1 : 0) - (b[0] === L[0] ? 1 : 0));
      fall.forEach(([n, by], j) => g.at(D * (0.4 + 0.3 * (j / fall.length)), () => { const s = by.find(x => !x.classList.contains('out')) || by[0]; g.shot(s, n); n.classList.add('out'); if (j % 2 === 0) { S('shot'); g.flash(burst('#ffb020'), n.x, n.y, 20, 240); } }));
      g.at(D * 0.72, () => {
        W.slice(0, keep).forEach((n, k) => { if (!n.classList.contains('out')) g.to(n, { x: site.x + (k - (keep - 1) / 2) * 26, y: site.y + (o.zone ? 0 : 0) }, D * 0.2); });
        if (cap) g.to(cap, { s: 1 }, D * 0.2); ui.score(r, i); void up;
        if (r.won) { const k = Math.floor(rand(0, d.mates.length)), nm = d.mates[k].name; g.say(pick(o.win), 'gold'); S('goal'); ui.mate(k, pick(['Doublé', 'Clutch !', 'Triplé'])); ui.feed(o.zone ? [`${nm} capture la zone`, `Triple élimination de ${nm}`, `${nm} couvre toute la rue`] : [`${nm} désamorce la bombe`, `Double élimination de ${nm}`, `${nm} tient le site tout seul`]); }
        else { S('impact', 0.35); g.shake(3); ui.feed(o.zone ? 'La zone est perdue' : 'Le site est perdu'); }
      });
    }));
    return R.length * D;
  }

  // ── Cadre du direct ─────────────────────────────────────────────────────────────────────────────
  const RND = n => (n === 1 ? 'Finale' : n === 2 ? 'Demi-finale' : n === 3 ? 'Quart de finale' : `1/${Math.pow(2, n - 1)} de finale`);
  let cur = null;
  const hush = on => { const t = document.getElementById('toast'); if (t) t.toggleAttribute('data-mt', on); }; // aucun message par-dessus un match
  function open(box, o) {
    if (cur) cur.stop();
    const live = on(), g = o.game, mates = o.mates || [];
    document.getElementById('toast')?.classList.remove('show');
    const row = l => l.slice(0, 5).map((m, k) => `<div class="mt-mate" data-m="${k}"><span class="mt-pop"></span>${A.portrait({ ...m.look, bg: '#33266c' }, 48)}<b>${esc(m.name)}</b><em></em></div>`).join('');
    box.classList.add('fn');
    box.innerHTML = `<div class="mt" style="--c:${g.color}">
      <header class="mt-head"><span class="mt-live"><i></i>EN DIRECT</span><b>${g.emoji} ${esc(g.name)}</b><small>${esc(o.title || '')}</small></header>
      <div class="mt-stage" id="mt-stage"><div class="mt-card"><span>${g.emoji}</span><b>${esc(o.card || g.name)}</b><small>${esc(o.title || '')}</small><div class="mt-dots"><i></i><i></i><i></i></div></div></div>
      <div class="mt-top" id="mt-top"></div>
      <div class="mt-path" id="mt-path"></div>
      <div class="mt-mates" id="mt-mates">${row(mates)}</div>
      <div class="mt-feed" id="mt-feed"></div>
      <div class="mt-btns">${live ? '<button class="mt-never" data-mtnever="1" type="button">Ne plus montrer</button><button class="tp-big gold mt-skip" data-mtskip="1" type="button"><span>Passer</span><b>››</b></button>' : ''}</div></div>`;
    box.classList.remove('hidden'); S('cup');
    let stage = null, done = null, ended = false; const t0 = performance.now(), $ = id => box.querySelector(`#${id}`);
    const me = {
      stop() { if (ended) return; ended = true; if (stage) stage.stop(); if (cur === me) { cur = null; hush(false); } if (done) done(); },
      async run(d) {
        if (!live || ended) return me.stop();
        await new Promise(r => setTimeout(r, Math.max(0, 420 - (performance.now() - t0)))); if (ended) return;
        const host = $('mt-stage'); if (!host || !SCENE[g.id]) return me.stop();
        window.K13Trace?.(`match ${g.id}`); window.K13Audio?.duck(true);
        const path = $('mt-path'), feed = $('mt-feed'), top = $('mt-top'), el = k => box.querySelector(`.mt-mate[data-m="${k}"]`);
        const same = (d.mates || []).every(m => mates.some(x => x.id === m.id)), list = same ? mates.map(m => ({ ...m, ...(d.mates || []).find(x => x.id === m.id) })).slice(0, 5) : d.mates.slice(0, 5);
        if (!same) $('mt-mates').innerHTML = row(list);
        const D = { ...d, color: '#ff8a3c', size: g.size, mates: list };
        if (d.rounds && g.format === 'bracket') { const used = [...FOES].sort(() => Math.random() - 0.5); D.rounds = d.rounds.map((r, i) => ({ ...r, opp: i === d.rounds.length - 1 && o.opp ? o.opp : used[i % used.length] })); path.innerHTML = D.rounds.map((r, i) => `<span data-s="${i}"><small>${r.r === 1 ? 'Finale' : r.r === 2 ? 'Demie' : r.r === 3 ? 'Quart' : `1/${Math.pow(2, r.r - 1)}`}</small><b>·</b></span>`).join(''); }
        if (g.format === 'league') path.innerHTML = D.rounds.map((r, i) => `<span data-s="${i}"><small>M${i + 1}</small><b>·</b></span>`).join('');
        const said = new Set(), ui = {
          top: h => { top.innerHTML = h; top.classList.add('on'); }, num: v => { const b = top.querySelector('b'); if (b && b.textContent !== v) b.textContent = v; },
          // Une ligne du direct ; une liste = une phrase au choix, jamais déjà lue pendant ce match
          feed: x => { const l = [].concat(x).filter(v => !said.has(v)); if (!l.length) return; const t = pick(l); said.add(t); const n = document.createElement('p'); n.textContent = t; feed.prepend(n); while (feed.children.length > 4) feed.lastChild.remove(); n.animate([{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 160 }); },
          step: (k, h, cls) => { const n = path.querySelector(`[data-s="${k}"]`); if (n) { n.className = cls; n.lastChild.textContent = h; n.animate([{ transform: 'scale(.7)' }, { transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 220 }); } },
          vs: (r, i) => { ui.top(`<span>${RND(r.r)}</span><b><em>Toi</em> 0 – 0 <em>${esc(r.opp)}</em></b>`); path.querySelectorAll('span').forEach((n, k) => n.classList.toggle('cur', k === i)); if (i === 0 || r.r === 1) ui.feed(r.r === 1 ? `Finale contre ${r.opp}` : `Premier tour contre ${r.opp}`); },
          score: (r, i) => { const [a, b] = r.score.split('-'); ui.top(`<span>${RND(r.r)}</span><b class="${r.won ? 'w' : 'l'}"><em>Toi</em> ${a} – ${b} <em>${esc(r.opp)}</em></b>`); ui.step(i, r.score, r.won ? 'w' : 'l'); },
          mate: (k, t) => { const n = el(k); if (!n) return; const p = n.firstChild; p.textContent = t; p.animate([{ opacity: 0, transform: 'translate(-50%,8px) scale(.6)' }, { opacity: 1, transform: 'translate(-50%,0) scale(1)', offset: 0.25 }, { opacity: 1, transform: 'translate(-50%,-2px)', offset: 0.75 }, { opacity: 0, transform: 'translate(-50%,-10px)' }], { duration: 760 }); },
          lose: (k, t, cls = 'out') => { const n = el(k); if (n) { n.classList.add(cls); n.lastChild.textContent = t; } },
        };
        const fin = new Promise(r => { done = r; });
        try {
          stage = Stage(host, g.id); const ms = SCENE[g.id](stage, D, ui);
          // Tampon final : la place, en grand, puis les résultats
          stage.at(ms, () => { const n = document.createElement('div'); n.className = `mt-end ${d.cls || ''}`; n.innerHTML = `<b${d.stamp.length > 6 ? ' class="sm"' : ''}>${esc(d.stamp)}</b>`; host.appendChild(n); n.firstChild.animate([{ transform: 'scale(2.4) rotate(-10deg)', opacity: 0 }, { transform: 'scale(.94) rotate(-4deg)', opacity: 1, offset: 0.6 }, { transform: 'scale(1) rotate(-4deg)', opacity: 1 }], { duration: 300, easing: 'ease-out' }); S('impact', d.good ? 0.8 : 0.4); });
          stage.at(ms + 820, () => me.stop());
        } catch (e) { console.warn('[Match]', e && e.message); me.stop(); }
        await fin; window.K13Trace?.('jeu'); window.K13Audio?.duck(false);
      },
    };
    cur = me; me.at = t0; hush(true);
    return me;
  }
  document.addEventListener('click', e => {
    const t = e.target.closest?.('[data-mtskip],[data-mtnever],.mt-stage'); if (!t || !cur || performance.now() - cur.at < 500) return; // (un double appui sur « Jouer » ne passe pas le match)
    if (t.dataset.mtnever) { set(false); if (typeof toast === 'function') toast('Matchs animés coupés. Tu peux les remettre dans « Mon compte ».', 'info'); }
    cur.stop();
  });
  window.K13Match = { open, on, set, stop: () => cur && cur.stop(), running: () => !!cur, SCENES: Object.keys(SCENE) };
}());
