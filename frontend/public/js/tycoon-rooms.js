/* Esport Tycoon — les salles vues de face, une par étage (téléphone).
 * Chaque salle : un décor (mur éclairé, sol, objets du métier) et une équipe, dessinés à part pour que l'équipe
 * puisse bouger sans redessiner le décor. Repère : 480 × 156, sol à y = 118. Les objets arrivent avec les niveaux
 * (furni 1 → 12) et les équipements (gear) se voient.
 */
(function () {
  'use strict';
  const A = window.TycoonArt, { rr, mix, txt, OL, SKINS } = A;
  const W = 480, H = 156, FL = 118;
  const NIGHT = '#170f33';
  const box = (x, y, w, h, r, f, sw = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" stroke="${OL}" stroke-width="${sw}"/>`;
  const glow = (x, y, rx, ry, id) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#${id})"/>`;
  const screen = (x, y, w, h, c, inner = '') => `<rect x="${x - 6}" y="${y - 6}" width="${w + 12}" height="${h + 12}" rx="11" fill="${c}" opacity=".28"/>${box(x, y, w, h, 6, '#0f0a24')}<rect x="${x + 5}" y="${y + 5}" width="${w - 10}" height="${h - 10}" rx="3" fill="${mix(c, NIGHT, 0.35)}"/>${inner}<path d="M${x + 7} ${y + h - 8} L${x + w * 0.45} ${y + 7} L${x + w * 0.62} ${y + 7} L${x + w * 0.24} ${y + h - 7}Z" fill="#fff" opacity=".10"/>`;
  const neonTxt = (x, y, s, size, c) => `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" font-family="Lilita One, sans-serif" fill="none" stroke="${c}" stroke-width="7" opacity=".28">${A.esc(s)}</text><text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" font-family="Lilita One, sans-serif" fill="#fff" stroke="${c}" stroke-width="2.4" paint-order="stroke">${A.esc(s)}</text>`;
  const shelfBar = (x, y, w) => `${box(x, y, w, 7, 3, '#8a5a34', 2.5)}`;
  const boxes = (x, y, c) => `${box(x, y - 18, 22, 18, 2, c, 2.5)}<path d="M${x + 11} ${y - 18} V${y - 9}" stroke="#fff" stroke-width="3" opacity=".6"/>`;
  const tee = (x, y, c, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-9 0 L-19 7 L-14 17 L-10 14 L-10 34 L10 34 L10 14 L14 17 L19 7 L9 0 Q0 6 -9 0Z" fill="${c}" stroke="${OL}" stroke-width="2.6" stroke-linejoin="round"/><path d="M-4 18 L0 12 L4 18 L0 24Z" fill="#fff" opacity=".85"/></g>`;
  const skyline = (x, y, w, h, c) => { let o = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${mix(c, '#0b1a4a', 0.55)}"/><circle cx="${x + w - 16}" cy="${y + 13}" r="7" fill="#ffe9a8"/>`; let k = 0; for (let q = x + 2; q < x + w - 6; q += 13) { const hh = 12 + ((k * 37) % Math.max(8, h - 22)); o += `<rect x="${q}" y="${y + h - hh}" width="11" height="${hh}" fill="#1a1240"/><rect x="${q + 3}" y="${y + h - hh + 4}" width="2" height="2.5" fill="#ffd76a"/><rect x="${q + 6.5}" y="${y + h - hh + 9}" width="2" height="2.5" fill="#ffd76a"/>`; k++; } return o; };
  const windowN = (x, y, w, h, c) => `${skyline(x, y, w, h, c)}<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="none" stroke="${OL}" stroke-width="4"/><path d="M${x + w / 2} ${y} V${y + h}" stroke="${OL}" stroke-width="3.5"/><path d="M${x + 6} ${y + h - 8} L${x + 20} ${y + 6}" stroke="#fff" stroke-width="4" opacity=".25" stroke-linecap="round"/>`;
  const bars = (x, y, w, h, c, n = 5) => Array.from({ length: n }, (_, k) => { const bh = h * (0.35 + 0.65 * ((k * 7 + 3) % 10) / 10) * (0.6 + 0.4 * k / n); return `<rect x="${x + k * (w / n)}" y="${y + h - bh}" width="${w / n - 3}" height="${bh}" rx="1.5" fill="${k === n - 1 ? '#ffd23f' : c}"/>`; }).join('');
  const lamp = (x, c, id) => `<path d="M${x - 11} 0 H${x + 11} L${x + 15} 8 H${x - 15}Z" fill="#2b2250" stroke="${OL}" stroke-width="2.5"/><rect x="${x - 11}" y="7" width="22" height="4" rx="2" fill="${c}"/><path d="M${x - 14} 11 H${x + 14} L${x + 58} ${FL + 6} H${x - 58}Z" fill="url(#${id})"/>`;
  const desk = (x, y, c, w = 88) => `<ellipse cx="${x}" cy="${y + 40}" rx="${w / 2 + 6}" ry="6" fill="#000" opacity=".28"/>${box(x - w / 2 + 5, y + 5, w - 10, 33, 5, mix(c, NIGHT, 0.62))}<rect x="${x - w / 2 + 13}" y="${y + 17}" width="${w - 26}" height="4" rx="2" fill="${c}"/><rect x="${x - w / 2 + 13}" y="${y + 17}" width="${w - 26}" height="9" rx="4" fill="${c}" opacity=".25"/>${box(x - w / 2, y - 3, w, 11, 5, mix(c, '#ffffff', 0.72))}`;

  // Tout ce qui est posé au sol est réduit autour de son point d'appui : le mur reste lisible au-dessus des têtes
  const at = (x, k, body) => `<g transform="translate(${(x * (1 - k)).toFixed(1)} ${(150 * (1 - k)).toFixed(1)}) scale(${k})">${body}</g>`;
  // Un perso à son poste, face à nous
  function sit(seed, x, y, c, item, o = {}) {
    const p = A.worker(seed, o), sk = SKINS[p.skin % SKINS.length];
    return at(x, 0.84, `<g class="rw" style="--n:${(seed * 7) % 10}">${box(x - 25, y - 50, 50, 50, 13, '#2b2250')}<rect x="${x - 25 + 5}" y="${y - 44}" width="4" height="34" rx="2" fill="${c}"/><rect x="${x + 16}" y="${y - 44}" width="4" height="34" rx="2" fill="${c}"/>${A.seated(x, y, p)}</g>${desk(x, y, c)}${item(x, y)}${A.hands(x, y, sk, 30)}`);
  }
  const stand = (seed, x, y, o = {}) => at(x, 0.84, `<g class="rw" style="--n:${(seed * 7) % 10}">${A.standing(x, y, A.worker(seed, o))}</g>`);
  const mon = c => (x, y) => A.monitorBack(x, y - 2, 46, 27, c);
  const lap = (x, y) => A.laptop(x, y - 2, '#e2e8f0');

  // Mur, sol et lumière communs : la couleur de la salle, plus riche avec les paliers
  // Thèmes achetés ou gagnés (boutique, pass) : ils changent les murs et le sol de TOUT le QG. La couleur de la salle reste en touche.
  const planks = (c, o) => Array.from({ length: 6 }, (_, r) => `<path d="M0 ${18 + r * 18} H${W}" stroke="${c}" stroke-width="2.5" opacity="${o}"/>${[0, 1, 2, 3].map(k => `<path d="M${(r % 2 ? 60 : 0) + k * 128} ${r * 18} v18" stroke="${c}" stroke-width="2.5" opacity="${o}"/>`).join('')}`).join('');
  const THEME = {
    'theme:bois': { w: '#9a6331', f: '#7a4a22', pat: () => planks('#3d2210', 0.42), trim: '#e0ab6c' },
    'theme:neon': { w: '#1f3f9a', f: '#101c4d', pat: () => Array.from({ length: 13 }, (_, k) => `<path d="M${k * 40} 0 V${FL}" stroke="#22d3ee" stroke-width="1.4" opacity=".3"/>`).join('') + [22, 48, 74, 100].map(y => `<path d="M0 ${y} H${W}" stroke="#22d3ee" stroke-width="1.4" opacity=".3"/>`).join(''), trim: '#22d3ee' },
    'theme:cyber': { w: '#8a1f9c', f: '#4a1270', pat: () => Array.from({ length: 16 }, (_, k) => `<path d="M${k * 40 - 90} ${FL} l70 -${FL}" stroke="#ff5fc4" stroke-width="7" opacity=".14"/>`).join(''), trim: '#ff5fc4' },
    'theme:or': { w: '#c9973a', f: '#8f1f33', pat: () => Array.from({ length: 11 }, (_, k) => `<rect x="${k * 46}" width="22" height="${FL}" fill="#fff3c4" opacity=".13"/><path d="M${k * 46 + 34} 40 l6 9 l-6 9 l-6 -9Z M${k * 46 + 34} 80 l6 9 l-6 9 l-6 -9Z" fill="#fff3c4" opacity=".3"/>`).join(''), trim: '#ffd86b' },
    'theme:k13': { w: '#12938a', f: '#0c5b56', pat: () => Array.from({ length: 13 }, (_, k) => `<path d="M${k * 40 - 10} 26 l20 14 l20 -14 M${k * 40 - 10} 66 l20 14 l20 -14" stroke="#a7fff1" stroke-width="3" fill="none" opacity=".16"/>`).join(''), trim: '#5ef2e2' },
  };
  function shell(i, c, f, neon, theme) {
    const T = THEME[theme], id = `rm${i}`, gold = f >= 9, dark = mix(T ? T.w : c, NIGHT, 0.62), top = mix(T ? T.w : c, NIGHT, T ? 0.66 : 0.80), fl = T ? mix(mix(T.f, c, 0.15), NIGHT, 0.28) : mix(c, NIGHT, 0.50);
    const lamps = f >= 4 ? [100, 240, 380] : f >= 2 ? [150, 330] : [240];
    return `<defs><linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${T ? mix(mix(T.w, c, 0.18), NIGHT, 0.2) : mix(c, NIGHT, 0.34)}"/></linearGradient>
      <linearGradient id="${id}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(fl, '#000000', 0.25)}"/><stop offset="1" stop-color="${mix(fl, '#ffffff', 0.10)}"/></linearGradient>
      <linearGradient id="${id}l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6d8" stop-opacity=".42"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0"/></linearGradient>
      <radialGradient id="${id}g"><stop offset="0" stop-color="${mix(c, '#ffffff', 0.35)}" stop-opacity=".55"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>
      <rect width="${W}" height="${FL}" fill="url(#${id}w)"/>
      ${T ? T.pat() : f >= 3 ? Array.from({ length: 9 }, (_, k) => `<rect x="${k * 54}" y="0" width="27" height="${FL}" fill="#fff" opacity=".035"/>`).join('') : Array.from({ length: 5 }, (_, r) => `<path d="M0 ${20 + r * 22} H${W}" stroke="#000" stroke-width="1.5" opacity=".10"/>`).join('')}
      ${glow(240, 66, 230, 74, `${id}g`)}
      <rect y="${FL - 9}" width="${W}" height="9" fill="${dark}"/><rect y="${FL - 9}" width="${W}" height="2.5" fill="${gold ? '#ffd23f' : T ? T.trim : mix(c, '#ffffff', 0.25)}" opacity="${gold || T ? 1 : 0.55}"/>
      <rect y="${FL}" width="${W}" height="${H - FL}" fill="url(#${id}f)"/>
      ${[-3, -2, -1, 0, 1, 2, 3].map(k => `<path d="M${240 + k * 62} ${FL} L${240 + k * 104} ${H}" stroke="#000" stroke-width="2" opacity=".16"/>`).join('')}<path d="M0 ${FL + 15} H${W}" stroke="#000" stroke-width="2" opacity=".14"/>
      ${f >= 5 ? `<ellipse cx="200" cy="${H - 12}" rx="190" ry="15" fill="${mix(c, '#ffffff', 0.2)}" opacity=".38"/><ellipse cx="200" cy="${H - 12}" rx="172" ry="11" fill="none" stroke="#fff" stroke-width="2" opacity=".35"/>` : ''}
      ${lamps.map(x => lamp(x, gold ? '#ffe48a' : '#fff3c4', `${id}l`)).join('')}
      ${f >= 6 ? `<rect x="0" y="12" width="${W}" height="8" fill="${neon || c}" opacity=".22"/><rect x="0" y="14.5" width="${W}" height="3" fill="${neon || mix(c, '#ffffff', 0.4)}"/>` : ''}`;
  }

  const SEAT = [84, 188, 292], DY = 108; // le décor du mur se place entre eux (x 104-168, 208-272, 312-352)
  // Chaque métier : décor du mur (back), devant (mid), équipe (ppl)
  const KIND = {
    stream(o) {
      const { c, g, f, n, i } = o; let back = '', mid = '', ppl = '';
      for (let k = 0; k < 6; k++) for (let r = 0; r < 3; r++) if (f >= 2 && (k < 3 || !o.def.art)) back += `<path d="M${k < 3 ? 6 + k * 19 : 268 + k * 19} ${32 + r * 19} l10 -9 l10 9 l-10 9Z" fill="${(k + r) % 2 ? mix(c, NIGHT, 0.7) : mix(c, NIGHT, 0.45)}" stroke="${OL}" stroke-width="1.5"/>`;
      back += screen(102, 24, 68, 40, '#ef4444', `<circle cx="114" cy="44" r="4.5" fill="#fff"/>${txt(142, 51, 'LIVE', 19, '#fff')}`);
      if (f >= 3) back += `<g transform="translate(-79 -8)">${screen(286, 32, 64, 40, c, [0, 1, 2, 3].map(k => `<circle cx="297" cy="${43 + k * 7}" r="2.5" fill="${['#ffd23f', '#ff7b9c', '#7ef29a', '#8ff0ff'][k]}"/><rect x="303" y="${41 + k * 7}" width="${34 - (k * 9) % 20}" height="3.6" rx="1.8" fill="#fff" opacity=".75"/>`).join(''))}</g>`;
      if (g[2]) mid += at(26, 0.95, A.ringLight(26, 150));
      for (let k = 0; k < n; k++) ppl += sit(i * 5 + k, SEAT[k], DY, c, (x, y) => `${mon('#a970ff')(x, y)}${g[1] ? A.micArm(x + 36, y) : ''}`, { headset: 1, neon: c });
      if (g[0]) mid += at(136, 0.8, A.tripodCam(136, 150));
      return { back, mid, ppl };
    },
    clips(o) {
      const { c, g, f, n, i } = o; let back = '', mid = '', ppl = '';
      const phone = (x, y, col, k) => `<g transform="rotate(${k} ${x + 15} ${y + 26})">${box(x, y, 30, 52, 7, '#0f0a24')}<rect x="${x + 4}" y="${y + 5}" width="22" height="42" rx="4" fill="${col}"/><path d="M${x + 11} ${y + 19} l10 7 l-10 7Z" fill="#fff"/><circle cx="${x + 22}" cy="${y + 40}" r="2.6" fill="#fff"/></g>`;
      back += phone(6, 26, '#ff4d6d', -7); if (f >= 2) back += phone(38, 24, '#22d3ee', 5); if (f >= 3) back += phone(318, 26, '#ffd23f', 6);
      back += `<g transform="translate(-10 -4) scale(.7)">${screen(164, 28, 128, 48, c, `<rect x="172" y="36" width="112" height="15" rx="3" fill="#0f0a24"/>${[0, 1, 2, 3, 4].map(k => `<rect x="${174 + k * 22}" y="38" width="20" height="11" rx="2" fill="${['#ff7b9c', '#ffd23f', '#7ef29a', '#8ff0ff', '#c4b5fd'][k]}"/>`).join('')}<rect x="172" y="56" width="70" height="5" rx="2.5" fill="#ffd23f"/><rect x="172" y="64" width="96" height="5" rx="2.5" fill="#7ef29a"/><path d="M232 32 V73" stroke="#fff" stroke-width="2.5"/>`)}</g>`;
      if (f >= 4) back += neonTxt(242, 52, 'VIRAL', 21, '#8ff0ff'); // surtout pas « +1M » : on le prenait pour un gain
      for (let k = 0; k < n; k++) ppl += sit(i * 5 + k, SEAT[k], DY, c, (x, y) => `${mon(c)(x, y)}${g[2] ? `<path d="M${x + 22} ${y - 5} l24 -3 l3 6 l-24 3Z" fill="#1f2937" stroke="${OL}" stroke-width="2"/>` : ''}`, { headset: g[0] ? 1 : 0, neon: c });
      if (g[1]) mid += at(136, 0.85, A.pcTower(136, 148, c));
      return { back, mid, ppl };
    },
    coaching(o) {
      const { c, g, f, n, i } = o; let back = '', mid = '', ppl = '';
      // tableau tactique
      back += `${box(22, 26, 112, 62, 5, '#5b3a22')}<rect x="28" y="32" width="100" height="50" rx="2" fill="#f8fafc"/><path d="M78 32 V82 M28 57 H128" stroke="#cbd5e1" stroke-width="2"/><circle cx="78" cy="57" r="10" fill="none" stroke="#cbd5e1" stroke-width="2"/>${[[44, 46], [48, 70], [62, 58]].map(q => `<circle cx="${q[0]}" cy="${q[1]}" r="5" fill="#3b82f6"/>`).join('')}${[[100, 44], [110, 66]].map(q => `<path d="M${q[0] - 4} ${q[1] - 4} l8 8 m0 -8 l-8 8" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/>`).join('')}<path d="M66 54 Q82 40 96 50 m-7 -5 l7 5 l-7 5" fill="none" stroke="#16a34a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
      back += `<g transform="translate(${g[1] ? 62 : 68} 4) scale(.86)">${screen(164, 26, g[1] ? 140 : 104, 52, c, `<path d="M172 66 Q196 34 218 56 T${g[1] ? 294 : 258} 40" fill="none" stroke="#ffd23f" stroke-width="3" stroke-dasharray="6 4"/><circle cx="196" cy="48" r="5" fill="#ff4d6d"/><circle cx="236" cy="54" r="5" fill="#8ff0ff"/>${txt(g[1] ? 234 : 216, 73, 'REPLAY', 11, '#fff')}`)}</g>`;
      if (f >= 3 && !o.def.art) back += `${shelfBar(338, 52, 40)}${A.trophy(349, 53, '#fbbf24', 0.9)}${A.trophy(367, 53, '#e5e7eb', 0.8)}`;
      if (g[2]) mid += at(212, 0.72, A.sofa(212, 150, c));
      ppl += stand(i * 7 + 1, 158, 150, { shirt: c, shirt2: '#ffffff', wave: true });
      for (let k = 0; k < Math.max(1, n - 1); k++) ppl += sit(i * 7 + 2 + k, [262, 318][k] - (n > 2 ? 14 : 0), DY, c, lap);
      return { back, mid, ppl };
    },
    youtube(o) {
      const { c, g, f, n, i } = o; let back = '', mid = '', ppl = '';
      // décor de plateau : rideaux, étagères et panneau du show
      back += `${[0, 1, 2].map(k => `<path d="M${14 + k * 15} 18 q7 48 0 96 h15 q-7 -48 0 -96Z" fill="${k % 2 ? mix(c, NIGHT, 0.2) : mix(c, NIGHT, 0.38)}" stroke="${OL}" stroke-width="2"/>`).join('')}`;
      back += `${box(78, 26, 150, 72, 8, g[2] ? '#fff3d6' : mix(c, '#ffffff', 0.75))}<rect x="84" y="32" width="138" height="60" rx="5" fill="${mix(c, NIGHT, 0.1)}"/>${[...Array(6)].map((_, k) => `<path d="M153 62 L${84 + k * 28} 32 h14Z" fill="#fff" opacity=".12"/>`).join('')}${txt(153, 72, 'LE SHOW', 25, '#fff', `stroke="${OL}" stroke-width="4" paint-order="stroke"`)}`;
      if (f >= 3) back += `${shelfBar(250, 48, 88)}${boxes(256, 50, '#22d3ee')}${A.trophy(292, 51, '#e5e7eb', 0.9)}${boxes(306, 50, '#ffd23f')}`;
      if (f >= 5) back += `<g transform="translate(294 78)">${box(-20, -14, 40, 28, 6, '#dbe2ee')}<path d="M-6 -7 L9 0 L-6 7Z" fill="#8b95a8"/></g>`;
      ppl += stand(i * 3 + 2, 92, 150, { shirt: c, shirt2: '#ffffff', wave: true });
      if (n >= 2) ppl += stand(i * 3 + 5, 212, 150, { headset: 1, neon: c });
      if (n >= 3) ppl += stand(i * 3 + 9, 326, 150);
      mid += at(252, 0.85, A.tripodCam(252, 150));
      if (g[0]) mid += at(290, 0.78, A.tripodCam(290, 150));
      if (g[1]) mid += at(44, 0.95, A.softbox(44, 150));
      return { back, mid, ppl };
    },
    merch(o) {
      const { c, g, f, n, i } = o; let back = '', mid = '', ppl = '';
      const cols = ['#7c5cff', '#22d3ee', '#ff4d6d', '#fff', '#ffd23f'];
      back += `<path d="M20 30 H146" stroke="${OL}" stroke-width="5"/><path d="M20 30 H146" stroke="#cbd5e1" stroke-width="2"/>${cols.slice(0, f >= 3 ? 5 : 3).map((q, k) => tee(36 + k * 24, 32, q, 0.9)).join('')}`;
      back += `${shelfBar(168, 48, 96)}${shelfBar(168, 76, 96)}${[0, 1, 2, 3].map(k => boxes(170 + k * 24, 48, cols[k])).join('')}${[0, 1, 2, 3].slice(0, f >= 4 ? 4 : 2).map(k => boxes(170 + k * 24, 76, cols[(k + 2) % 5])).join('')}`;
      back += neonTxt(318, 52, 'SHOP', 29, c);
      if (f >= 5) back += `${tee(302, 62, '#7c5cff', 0.75)}${tee(334, 62, '#ff4d6d', 0.75)}`;
      if (g[0]) mid += `<path d="M40 148 V100 H104 V148" fill="none" stroke="${OL}" stroke-width="6"/><path d="M40 148 V100 H104 V148" fill="none" stroke="#cbd5e1" stroke-width="2.5"/>${[0, 1, 2].map(k => tee(54 + k * 18, 102, cols[(k + 1) % 5], 0.85)).join('')}`;
      if (g[1]) mid += at(306, 0.9, `<ellipse cx="318" cy="150" rx="34" ry="5" fill="#000" opacity=".3"/>${box(288, 112, 60, 36, 7, '#e8ecf4')}${box(296, 104, 44, 10, 4, '#94a3b8')}<rect x="298" y="122" width="40" height="7" rx="3" fill="#1f2937"/><path d="M302 128 h32 l4 14 h-40Z" fill="${c}" stroke="${OL}" stroke-width="2"/>`);
      const p = A.worker(i * 11 + 4, { shirt: c, shirt2: '#fff' });
      ppl += at(212, 0.86, `<g class="rw" style="--n:3">${A.seated(212, 108, p)}</g>${box(150, 106, 124, 42, 6, mix(c, NIGHT, 0.45))}<rect x="160" y="122" width="104" height="5" rx="2.5" fill="${c}"/>${box(144, 100, 136, 11, 5, '#fff1cc')}${box(232, 78, 32, 22, 4, '#2b2250')}<rect x="237" y="83" width="22" height="12" rx="2" fill="#7ef29a"/>${g[2] ? `${boxes(160, 100, '#ffd23f')}` : ''}`);
      if (n >= 2) ppl += stand(i + 13, 134, 150);
      if (n >= 3) ppl += stand(i + 21, 340, 150);
      return { back, mid, ppl };
    },
    spons(o) {
      const { c, g, f, n, i } = o; let back = '', mid = '', ppl = '';
      back += windowN(8, 24, 54, 56, c) + windowN(104, 24, 64, 46, c);
      back += `<g transform="translate(86 6) scale(.71)">${screen(166, 26, 104, 52, c, `${bars(178, 34, 78, 36, '#8ff0ff')}<path d="M178 62 L198 54 L218 56 L238 44 L256 36" fill="none" stroke="#fff" stroke-width="2.5"/>`)}</g>`;
      if (f >= 3 && !o.def.art) back += `<g transform="translate(336 48) scale(.8)">${box(-30, -22, 60, 44, 5, '#fff7e2')}<text y="11" font-size="28" text-anchor="middle">🤝</text></g>`;
      if (g[1]) mid += at(238, 0.9, `${box(225, 112, 26, 36, 4, '#3b2f66')}${A.coffee(238, 113)}`);
      for (let k = 0; k < n; k++) ppl += sit(i * 5 + k, SEAT[k], DY, c, (x, y) => `${lap(x, y)}<rect x="${x + 27}" y="${y - 9}" width="11" height="7" rx="1.5" fill="#fff" stroke="${OL}" stroke-width="1.8"/>`, { shirt: k ? undefined : '#334155' });
      if (f >= 2) mid += A.plant(22, 150, 0.85);
      return { back, mid, ppl };
    },
    lan(o) {
      const { c, g, f, n, i } = o; let back = '', mid = '', ppl = '';
      // grande scène : écran géant, faisceaux, public
      back += [40, 130, 220, 310].slice(0, f >= 3 ? 4 : 2).map((x, k) => `<path d="M${x} 12 l${k % 2 ? 46 : -30} 106 h40Z" fill="${['#ff4d6d', '#22d3ee', '#ffd23f', '#a78bfa'][k]}" opacity=".20"/>`).join('');
      back += screen(g[1] ? 96 : 124, 20, g[1] ? 184 : 128, 38, c, `<g transform="translate(188 38)">${txt(-38, 9, '2', 26, '#ff7b9c')}${txt(0, 7, 'VS', 15, '#fff')}${txt(38, 9, '1', 26, '#8ff0ff')}</g>`);
      if (g[2]) back += Array.from({ length: 14 }, (_, k) => `<circle cx="${20 + k * 26}" cy="${112 - (k % 2) * 4}" r="8" fill="${mix(c, NIGHT, 0.82)}"/>`).join('') + Array.from({ length: 6 }, (_, k) => `<path d="M${34 + k * 58} 104 l-4 -14" stroke="${mix(c, '#ffffff', 0.4)}" stroke-width="3.5" stroke-linecap="round"/>`).join('');
      const m = Math.min(4, 2 + g[0]), xs = { 2: [110, 266], 3: [80, 188, 296], 4: [56, 142, 228, 314] }[m];
      xs.forEach((x, k) => { const left = k < m / 2; ppl += sit(i * 9 + k, x, DY + 6, left ? '#ff4d6d' : '#22d3ee', (a, b) => A.monitorBack(a, b - 2, 42, 25, left ? '#ff4d6d' : '#22d3ee'), { headset: 2, shirt: left ? '#ef4444' : '#0ea5e9', shirt2: '#fff', neon: '#fff' }); });
      return { back, mid, ppl };
    },
    agence(o) {
      const { c, g, f, n, i } = o; let back = '', mid = '', ppl = '';
      // vitrine à trophées
      back += `<g transform="translate(-10 3) scale(.62 .9)">${box(22, 24, 116, 66, 6, '#3a2759')}<rect x="28" y="30" width="104" height="54" rx="3" fill="#120b28"/>${shelfBar(28, 54, 104)}${[0, 1, 2, 3].map(k => A.trophy(43 + k * 25, 55, ['#fbbf24', '#e5e7eb', '#fbbf24', '#d97706'][k], 0.85)).join('')}${[0, 1, 2, 3].slice(0, g[2] + 1).map(k => A.trophy(43 + k * 25, 84, '#fbbf24', 0.8)).join('')}<path d="M34 78 L58 34" stroke="#fff" stroke-width="5" opacity=".14"/></g>`;
      back += `<g transform="translate(-8 6) scale(.68)">${screen(166, 26, 112, 52, c, `<g fill="#fff" opacity=".85"><path d="M178 44 q8 -8 18 -4 q6 8 0 14 q-10 6 -14 -2Z"/><path d="M208 38 q16 -6 26 2 q4 10 -8 12 q-4 14 -10 10 q-10 -10 -8 -24Z"/><path d="M244 46 q12 -4 18 4 q-2 12 -12 10 q-8 -4 -6 -14Z"/></g><circle cx="190" cy="48" r="3.5" fill="#ff4d6d"/><circle cx="222" cy="46" r="3.5" fill="#ffd23f"/><circle cx="254" cy="54" r="3.5" fill="#7ef29a"/>`)}</g>`;
      if (f >= 3) back += windowN(208, 24, 64, 44, c); if (f >= 5) back += windowN(312, 24, 50, 52, c);
      if (g[1]) mid += A.plant(238, 150, 0.85);
      for (let k = 0; k < n; k++) ppl += sit(i * 5 + k, SEAT[k], DY, c, g[0] ? mon(c) : lap);
      return { back, mid, ppl };
    },
  };
  // look : { theme, mascot } équipés ; la mascotte vit au studio (premier étage)
  function scene(i, room, def, neon, look = {}) {
    const f = window.TycoonEngine ? window.TycoonEngine.furniture(room.lvl) : 1, kind = def.art || def.id, g = room.gear || [0, 0, 0], c = def.color;
    const n = f >= 5 ? 3 : f >= 2 ? 2 : 1;
    const o = { i, c, g, f, n, def };
    const k = (KIND[kind] || KIND.agence)(o);
    const mgr = room.mgr ? stand(i * 17 + 3, 368, 150, { shirt: '#ffffff', shirt2: c, hold: `<rect x="360" y="94" width="17" height="21" rx="2.5" fill="#fef3c7" stroke="${OL}" stroke-width="2.5"/><path d="M364 101 h9 M364 106 h7" stroke="#b7791f" stroke-width="2"/>` }) : '';
    const pet = i === 0 && look.mascot && look.mascot !== 'mascot:none' ? `<g transform="translate(240 151)">${A.mascot(look.mascot, 0, 0, 0.92).replace('class="tg-pet"', '')}</g>` : '';
    const svg = (cls, b) => `<svg class="${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${b}</svg>`;
    return svg('tw-bg', shell(i, c, f, neon, look.theme) + k.back) + svg('tw-pp', k.mid + k.ppl + mgr + pet) + (f >= 9 ? '<i class="tw-gold"></i>' : '');
  }
  window.K13Rooms = { scene, W, H, THEME };
}());
