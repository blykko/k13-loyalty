/* K13 Tycoon : dessins 2D cartoon (SVG) du local vu de dessus.
 * Tout est dessiné en code (persos, meubles, salles) ; l'admin peut remplacer le fond d'une salle ou les icônes
 * par ses propres images. Repère d'une salle : W × H, mur du fond en haut (vue de 3/4). */
(function () {
  'use strict';
  const OL = '#2a2040';
  const W = 340, H = 250, WALL = 58;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const mix = (a, b, t) => { const x = hex(a), y = hex(b); return `#${x.map((v, k) => Math.round(v + (y[k] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
  const rr = (x, y, w, h, r, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${OL}" stroke-width="3" ${extra}/>`;
  const shadow = (x, y, rx, ry = 6) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#000" opacity=".14"/>`;
  // Pièce dessinée (pas d'emoji 🪙 dans le SVG : Safari / iPad les dessine en gris, comme des cailloux)
  const coin = (cx, cy, r = 8) => `<g class="tg-coinico"><circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffc93c" stroke="#2a2040" stroke-width="${Math.max(1.2, r / 5)}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.6}" fill="#ffe27a" stroke="#e0a100" stroke-width="${r / 6}"/></g>`;
  // Largeur approximative d'un texte Lilita (pour placer la pièce juste après)
  const textW = (s, size) => String(s).length * size * 0.52;
  // Emojis dans un texte SVG : jamais de contour dessus (Safari / iPad les transforme en taches grises)
  const EMO = /(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*|[\u{1F1E6}-\u{1F1FF}]{2})/gu;
  const emoSafe = t => esc(t).replace(EMO, m => `<tspan stroke="none" stroke-width="0">${m}</tspan>`);
  const txt = (x, y, s, size, fill = '#fff', extra = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="middle" font-family="Lilita One, Nunito, sans-serif" ${extra}>${emoSafe(s)}</text>`;

  const THEMES = {
    'theme:base': { wall: '#f6efe2', wallTop: '#fffaf1', side: '#d8c7ad', mixTo: '#ffffff', tint: 0.72, corridor: '#ece3d1', lawn: '#8ed36b', lawn2: '#7cc35a', dark: false },
    'theme:bois': { wall: '#d79a5c', wallTop: '#ebb77d', side: '#8a5a2b', mixTo: '#fff3df', tint: 0.62, corridor: '#c68d55', lawn: '#9bd37a', lawn2: '#86bf63', dark: false },
    'theme:neon': { wall: '#25214a', wallTop: '#353066', side: '#16132e', mixTo: '#0f0d24', tint: 0.62, corridor: '#1d1a3c', lawn: '#2c3e66', lawn2: '#24345a', dark: true },
    'theme:cyber': { wall: '#4a1f6e', wallTop: '#5f2b8c', side: '#2c1045', mixTo: '#1d0b33', tint: 0.6, corridor: '#36154f', lawn: '#3b2466', lawn2: '#311e57', dark: true },
    'theme:or': { wall: '#fff0c7', wallTop: '#fff8e3', side: '#d4a64a', mixTo: '#fffaf0', tint: 0.7, corridor: '#f6e3b1', lawn: '#97d877', lawn2: '#84c564', dark: false },
    'theme:k13': { wall: '#0f4a45', wallTop: '#17635c', side: '#082e2a', mixTo: '#06231f', tint: 0.6, corridor: '#0c3a36', lawn: '#4fae7c', lawn2: '#449b6d', dark: true },
  };
  // Décor intérieur par défaut de chaque pays (si le joueur n'a pas acheté de thème)
  Object.assign(THEMES, {
    'land:us': { wall: '#e6ecf5', wallTop: '#f4f7fb', side: '#9aa8bd', mixTo: '#ffffff', tint: 0.7, corridor: '#d5dce8', lawn: '#e9c58b', lawn2: '#dcb577', dark: false },
    'land:kr': { wall: '#2a2552', wallTop: '#3a3470', side: '#18143a', mixTo: '#120f2c', tint: 0.6, corridor: '#221e48', lawn: '#2c2f57', lawn2: '#25284c', dark: true },
    'land:jp': { wall: '#f1e2b8', wallTop: '#f8eed2', side: '#a16207', mixTo: '#fffaf0', tint: 0.7, corridor: '#dcc796', lawn: '#b5e0a8', lawn2: '#a3d095', dark: false },
    'land:br': { wall: '#fdf2c4', wallTop: '#fff8dc', side: '#15803d', mixTo: '#fffbea', tint: 0.7, corridor: '#d9f0a3', lawn: '#7fd18c', lawn2: '#6cc07a', dark: false },
  });
  const theme = (id, land) => THEMES[id && id !== 'theme:base' ? id : `land:${land}`] || THEMES[id] || THEMES['theme:base'];
  // Extérieur selon le monde (la ville où est le local)
  const WORLD_LOOK = [
    { lawn: '#f1d9a0', lawn2: '#e6c886', tree: '#3fa34d', sea: true },   // Sète : plage
    { lawn: '#8ed36b', lawn2: '#7cc35a', tree: '#3fa34d' },              // Montpellier
    { lawn: '#9bc96b', lawn2: '#88b85a', tree: '#e07a2e' },              // Lyon : automne
    { lawn: '#b8bcc6', lawn2: '#a8adb8', tree: '#4d9a52' },              // Paris : ville
    { lawn: '#6fae6a', lawn2: '#5f9d5b', tree: '#2f7d3a' },              // Londres
    { lawn: '#a9b1a3', lawn2: '#9aa294', tree: '#5a8f4e' },              // Berlin
    { lawn: '#f0c987', lawn2: '#e4b96e', tree: '#2e9c5a', palm: true },  // Los Angeles
    { lawn: '#3a3f6b', lawn2: '#31365e', tree: '#ec4899' },              // Séoul : néons
    { lawn: '#a7d99a', lawn2: '#95c987', tree: '#f9a8d4' },              // Tokyo : cerisiers
    { lawn: '#f3d7a1', lawn2: '#e8c88a', tree: '#2e9c5a', palm: true },  // Dubaï
    { lawn: '#7fd18c', lawn2: '#6cc07a', tree: '#1f8a4c', palm: true },  // Rio
    { lawn: '#9aa3b5', lawn2: '#8b94a6', tree: '#4d9a52' },              // New York
  ];
  // Chaque pays a son décor : sol, arbres, déco autour du local, monuments
  const LAND_LOOK = {
    fr: null, // la France garde les décors ville par ville ci-dessus
    us: [
      { lawn: '#e9c58b', lawn2: '#dcb577', tree: '#2e9c5a', palm: true, deco: 'road' },   // Austin
      { lawn: '#f3dba6', lawn2: '#e8cb8c', tree: '#22a06b', palm: true, sea: true, deco: 'road' }, // Miami
      { lawn: '#e0a96d', lawn2: '#d39a5c', tree: '#65a30d', cactus: true, deco: 'casino' }, // Las Vegas
      { lawn: '#a3acb9', lawn2: '#949dab', tree: '#4d9a52', deco: 'road' },   // Chicago
    ],
    kr: [
      { lawn: '#2c2f57', lawn2: '#25284c', tree: '#ec4899', deco: 'neon' },
      { lawn: '#383d6e', lawn2: '#2f3461', tree: '#a855f7', deco: 'neon' },
      { lawn: '#9fd3a5', lawn2: '#8dc394', tree: '#f472b6', deco: 'lantern' },
      { lawn: '#323661', lawn2: '#2a2e55', tree: '#22d3ee', deco: 'neon' },
    ],
    jp: [
      { lawn: '#b5e0a8', lawn2: '#a3d095', tree: '#f9a8d4', deco: 'lantern' },
      { lawn: '#eef2f7', lawn2: '#dde4ee', tree: '#cbd5e1', deco: 'lantern' },  // Sapporo : neige
      { lawn: '#a7d99a', lawn2: '#95c987', tree: '#fb7185', deco: 'torii' },
      { lawn: '#cfd6a0', lawn2: '#bfc68e', tree: '#f97316', deco: 'lantern' },  // érables
    ],
    br: [
      { lawn: '#f4dca0', lawn2: '#ebcd86', tree: '#16a34a', palm: true, sea: true, deco: 'umbrella' },
      { lawn: '#7fd18c', lawn2: '#6cc07a', tree: '#15803d', palm: true, deco: 'carnival' },
      { lawn: '#f1d396', lawn2: '#e6c47e', tree: '#22c55e', palm: true, sea: true, deco: 'umbrella' },
      { lawn: '#4f9e5b', lawn2: '#438d4f', tree: '#166534', deco: 'jungle' },   // Manaus : jungle
    ],
  };
  const worldLook = (n, land) => { const L = LAND_LOOK[land || 'fr']; return L ? L[(n || 0) % L.length] : WORLD_LOOK[(n || 0) % WORLD_LOOK.length]; };
  // Drapeaux dessinés (les drapeaux emoji ne s'affichent pas sur Windows). Coins ronds par le style (.tg-flagsvg).
  function flag(id, w = 28) {
    const h = Math.round(w * 2 / 3), b = c => `<svg viewBox="0 0 30 20" width="${w}" height="${h}" class="tg-flagsvg" aria-hidden="true">${c}<rect width="30" height="20" rx="3" fill="none" stroke="rgba(0,0,0,.25)"/></svg>`;
    if (id === 'us') return b(`<rect width="30" height="20" fill="#fff"/>${[0, 2, 4, 6, 8, 10, 12].map(k => `<rect y="${k * 20 / 13}" width="30" height="${20 / 13}" fill="#b22234"/>`).join('')}<rect width="13" height="10.8" fill="#3c3b6e"/>${[[3, 3], [7, 3], [11, 3], [5, 6], [9, 6], [3, 9], [7, 9], [11, 9]].map(([x, y]) => `<circle cx="${x - 0.5}" cy="${y - 0.6}" r=".7" fill="#fff"/>`).join('')}`);
    if (id === 'kr') return b(`<rect width="30" height="20" fill="#fff"/><path d="M10 10 a5 5 0 0 1 10 0Z" fill="#cd2e3a"/><path d="M10 10 a5 5 0 0 0 10 0Z" fill="#0047a0"/><circle cx="12.5" cy="10" r="2.5" fill="#cd2e3a"/><circle cx="17.5" cy="10" r="2.5" fill="#0047a0"/>${[[5, 5, 35], [25, 5, -35], [5, 15, -35], [25, 15, 35]].map(([x, y, r]) => `<g transform="rotate(${r} ${x} ${y})"><rect x="${x - 3}" y="${y - 2}" width="6" height="1" fill="#000"/><rect x="${x - 3}" y="${y - .5}" width="6" height="1" fill="#000"/><rect x="${x - 3}" y="${y + 1}" width="6" height="1" fill="#000"/></g>`).join('')}`);
    if (id === 'jp') return b(`<rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="6" fill="#bc002d"/>`);
    if (id === 'br') return b(`<rect width="30" height="20" fill="#009c3b"/><path d="M15 2 L28 10 L15 18 L2 10Z" fill="#ffdf00"/><circle cx="15" cy="10" r="4.6" fill="#002776"/><path d="M10.6 9 Q15 7.6 19.5 10.6" stroke="#fff" stroke-width=".9" fill="none"/>`);
    return b(`<rect width="10" height="20" fill="#0055a4"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#ef4135"/>`);
  }
  // Déco propre au pays, posée autour du local
  function landDeco(kind, x, y, k) {
    const g = b => `<g transform="translate(${x} ${y})">${b}</g>`;
    if (kind === 'neon') { const c = ['#ec4899', '#22d3ee', '#a855f7', '#facc15'][k % 4], l = ['PC방', 'GG', '24H', 'PRO'][k % 4]; return g(`${shadow(0, 2, 24, 5)}<rect x="-4" y="-50" width="8" height="50" fill="#334155" stroke="${OL}" stroke-width="3"/>${rr(-30, -84, 60, 36, 8, '#1e1b2e')}<text x="0" y="-58" font-size="17" text-anchor="middle" font-family="Lilita One, sans-serif" fill="${c}" style="filter:drop-shadow(0 0 5px ${c})" class="tg-glow">${l}</text>`); }
    if (kind === 'lantern') { const c = ['#ef4444', '#f97316', '#facc15'][k % 3]; return g(`<path d="M-26 -70 Q0 -60 26 -70" stroke="${OL}" stroke-width="2" fill="none"/>${[-16, 16].map(dx => `<g transform="translate(${dx} -60)"><path d="M0 0 V6" stroke="${OL}" stroke-width="2"/><ellipse cx="0" cy="18" rx="10" ry="13" fill="${c}" stroke="${OL}" stroke-width="2.5" class="tg-glow"/><rect x="-5" y="29" width="10" height="4" fill="${OL}"/></g>`).join('')}<path d="M-28 0 V-72 M28 0 V-72" stroke="#7c2d12" stroke-width="5"/>`); }
    if (kind === 'torii') return g(`${shadow(0, 2, 34, 6)}<rect x="-24" y="-62" width="7" height="62" fill="#dc2626" stroke="${OL}" stroke-width="2.5"/><rect x="17" y="-62" width="7" height="62" fill="#dc2626" stroke="${OL}" stroke-width="2.5"/><path d="M-36 -66 Q0 -76 36 -66 L33 -58 H-33Z" fill="#1f2937" stroke="${OL}" stroke-width="2.5"/><rect x="-28" y="-50" width="56" height="6" fill="#dc2626" stroke="${OL}" stroke-width="2.5"/>`);
    if (kind === 'road') { const c = ['#facc15', '#ef4444', '#3b82f6'][k % 3]; return g(`${shadow(0, 4, 30, 6)}${rr(-30, -22, 60, 22, 8, c)}${rr(-18, -36, 36, 16, 6, c)}<rect x="-14" y="-33" width="12" height="10" rx="2" fill="#bfe6ff"/><rect x="2" y="-33" width="12" height="10" rx="2" fill="#bfe6ff"/><circle cx="-18" cy="0" r="7" fill="#1f2937" stroke="${OL}" stroke-width="2.5"/><circle cx="18" cy="0" r="7" fill="#1f2937" stroke="${OL}" stroke-width="2.5"/>${k % 3 === 0 ? rr(-8, -44, 16, 8, 3, '#111827') + txt(0, -38, 'TAXI', 6, '#facc15') : ''}`); }
    if (kind === 'casino') return g(`${shadow(0, 2, 30, 6)}<rect x="-4" y="-40" width="8" height="40" fill="#334155"/>${rr(-36, -86, 72, 48, 10, '#7c3aed')}${txt(0, -66, 'JACKPOT', 13, '#fde047')}${txt(0, -48, '777', 15, '#fff')}`);
    if (kind === 'umbrella') { const c = ['#ef4444', '#3b82f6', '#facc15'][k % 3]; return g(`${shadow(4, 2, 26, 6)}<path d="M0 0 V-52" stroke="${OL}" stroke-width="3"/><path d="M-30 -48 Q0 -82 30 -48Z" fill="${c}" stroke="${OL}" stroke-width="3"/><path d="M-10 -48 Q0 -82 10 -48" fill="#fff" opacity=".6"/>${rr(6, -10, 30, 10, 4, '#fde68a')}`); }
    if (kind === 'carnival') { const cs = ['#facc15', '#22c55e', '#3b82f6', '#ef4444']; return g(`<path d="M-40 -60 Q0 -40 40 -60" stroke="${OL}" stroke-width="2" fill="none"/>${cs.map((c, j) => `<path d="M${-30 + j * 20} -54 l6 14 l-12 0Z" fill="${c}" stroke="${OL}" stroke-width="2"/>`).join('')}<path d="M-40 0 V-62 M40 0 V-62" stroke="#7c2d12" stroke-width="4"/>`); }
    if (kind === 'jungle') return g(`${shadow(0, 2, 30, 6)}<path d="M0 0 Q-30 -30 -40 -10 M0 0 Q30 -40 44 -14 M0 0 Q-6 -50 8 -64" stroke="#166534" stroke-width="12" fill="none" stroke-linecap="round"/><circle cx="20" cy="-46" r="7" fill="#ef4444" stroke="${OL}" stroke-width="2.5"/>`);
    return '';
  }
  const cactus = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${shadow(0, 3, 18, 5)}<rect x="-8" y="-56" width="16" height="58" rx="8" fill="#16a34a" stroke="${OL}" stroke-width="3"/><path d="M-8 -26 H-20 V-42" stroke="#16a34a" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M8 -32 H20 V-46" stroke="#16a34a" stroke-width="10" fill="none" stroke-linecap="round"/></g>`;
  // Un monument par ville (dessiné à côté du local)
  const LAND_MARKS = {
    us: ['liberty', 11, 6, 9, 'liberty', 11],
    kr: [7, 'palace', 11, 7, 'palace', 9],
    jp: [8, 'pagoda', 'fuji', 8, 'pagoda', 11],
    br: ['cristo', 10, 'cristo', 11, 10, 'cristo'],
  };
  function landmark(n, x, y, land) {
    const g = b => `<g transform="translate(${x} ${y})">${b}</g>`;
    const set = LAND_MARKS[land];
    let k = (n || 0) % 12;
    if (set) {
      const m = set[(n || 0) % set.length];
      if (m === 'liberty') return g(`${shadow(0, 2, 30, 7)}${rr(-24, -30, 48, 30, 4, '#94a3b8')}<path d="M-12 -30 L-8 -112 H8 L12 -30Z" fill="#5eead4" stroke="${OL}" stroke-width="3"/><circle cx="0" cy="-122" r="11" fill="#5eead4" stroke="${OL}" stroke-width="3"/><path d="M-10 -130 L-14 -142 M0 -134 V-148 M10 -130 L14 -142" stroke="${OL}" stroke-width="3"/><path d="M8 -104 L22 -150" stroke="#5eead4" stroke-width="7" stroke-linecap="round"/><path d="M22 -150 q-6 -12 0 -18 q6 6 0 18Z" fill="#fbbf24" stroke="${OL}" stroke-width="2.5" class="tg-glow"/>`);
      if (m === 'pagoda') return g(`${shadow(0, 2, 40, 8)}${[0, 1, 2, 3].map(j => `<rect x="${-22 + j * 3}" y="${-30 - j * 34}" width="${44 - j * 6}" height="26" fill="#fde68a" stroke="${OL}" stroke-width="3"/><path d="M${-40 + j * 5} ${-30 - j * 34} Q0 ${-44 - j * 34} ${40 - j * 5} ${-30 - j * 34} L${30 - j * 5} ${-36 - j * 34} H${-30 + j * 5}Z" fill="#b91c1c" stroke="${OL}" stroke-width="3"/>`).join('')}<path d="M0 -150 V-176" stroke="${OL}" stroke-width="3"/>`);
      if (m === 'fuji') return g(`<path d="M-90 0 L-24 -110 Q0 -122 24 -110 L90 0Z" fill="#64748b" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/><path d="M-24 -110 Q0 -122 24 -110 L40 -82 L26 -88 L12 -78 L0 -90 L-14 -78 L-28 -88 L-40 -82Z" fill="#fff" stroke="${OL}" stroke-width="2.5" stroke-linejoin="round"/>`);
      if (m === 'palace') return g(`${shadow(0, 2, 50, 8)}${rr(-44, -40, 88, 40, 3, '#fef3c7')}<rect x="-10" y="-26" width="20" height="26" fill="#b91c1c" stroke="${OL}" stroke-width="3"/><path d="M-56 -40 Q0 -64 56 -40 L46 -50 H-46Z" fill="#0f766e" stroke="${OL}" stroke-width="3"/><path d="M-40 -56 Q0 -84 40 -56 L30 -64 H-30Z" fill="#0f766e" stroke="${OL}" stroke-width="3"/>`);
      if (m === 'cristo') return g(`<path d="M-70 0 Q-50 -80 0 -96 Q50 -80 70 0Z" fill="#4caf50" stroke="${OL}" stroke-width="3"/><rect x="-5" y="-150" width="10" height="56" fill="#f1f5f9" stroke="${OL}" stroke-width="3"/><rect x="-34" y="-138" width="68" height="9" rx="4" fill="#f1f5f9" stroke="${OL}" stroke-width="3"/><circle cx="0" cy="-158" r="8" fill="#f1f5f9" stroke="${OL}" stroke-width="3"/>`);
      k = m;
    }
    if (k === 0) return g(`${shadow(0, 2, 30, 8)}<path d="M-14 0 L-9 -110 H9 L14 0Z" fill="#fff" ${'stroke="' + OL + '" stroke-width="3"'}/><path d="M-12 -30 H12 M-11 -60 H11 M-10 -88 H10" stroke="#ef4444" stroke-width="10"/><rect x="-13" y="-126" width="26" height="18" rx="3" fill="#fde047" stroke="${OL}" stroke-width="3"/><path d="M-16 -126 L0 -142 L16 -126Z" fill="#ef4444" stroke="${OL}" stroke-width="3"/>`);
    if (k === 3) return g(`${shadow(0, 2, 40, 8)}<path d="M-40 0 Q-10 -60 -6 -160 L6 -160 Q10 -60 40 0 L26 0 Q12 -40 0 -44 Q-12 -40 -26 0Z" fill="#8b6f47" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/><path d="M-22 -60 H22 M-12 -110 H12" stroke="${OL}" stroke-width="5"/><path d="M0 -160 V-176" stroke="${OL}" stroke-width="3"/>`);
    if (k === 4) return g(`${shadow(0, 2, 24, 6)}<rect x="-14" y="-130" width="28" height="130" fill="#d6b97c" stroke="${OL}" stroke-width="3"/><circle cx="0" cy="-104" r="11" fill="#fff" stroke="${OL}" stroke-width="3"/><path d="M0 -104 V-112 M0 -104 L6 -100" stroke="${OL}" stroke-width="2.5"/><path d="M-16 -130 L0 -160 L16 -130Z" fill="#4b5563" stroke="${OL}" stroke-width="3"/>`);
    if (k === 5 || k === 7) return g(`${shadow(0, 2, 22, 6)}<rect x="-5" y="-150" width="10" height="150" fill="#cbd5e1" stroke="${OL}" stroke-width="3"/><circle cx="0" cy="-120" r="16" fill="${k === 7 ? '#ec4899' : '#94a3b8'}" stroke="${OL}" stroke-width="3"/><path d="M0 -150 V-176" stroke="${OL}" stroke-width="3"/><circle cx="0" cy="-176" r="3" fill="#ef4444"/>`);
    if (k === 6) return g(`<g>${['K', '1', '3'].map((c, j) => `<g transform="translate(${-50 + j * 50} 0)">${rr(-20, -50, 40, 50, 4, '#fff')}${txt(0, -12, c, 34, OL)}</g>`).join('')}</g>`);
    if (k === 8) return g(`${shadow(0, 2, 40, 8)}<rect x="-30" y="-90" width="8" height="90" fill="#ef4444" stroke="${OL}" stroke-width="3"/><rect x="22" y="-90" width="8" height="90" fill="#ef4444" stroke="${OL}" stroke-width="3"/><path d="M-46 -96 Q0 -112 46 -96 L42 -86 H-42Z" fill="#1f2937" stroke="${OL}" stroke-width="3"/><rect x="-36" y="-74" width="72" height="8" fill="#ef4444" stroke="${OL}" stroke-width="3"/>`);
    if (k === 9) return g(`${shadow(0, 2, 26, 6)}<path d="M-18 0 L-8 -190 L0 -230 L8 -190 L18 0Z" fill="#cbd5e1" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/><path d="M-12 -60 H12 M-10 -120 H10 M-6 -170 H6" stroke="#64748b" stroke-width="3"/>`);
    if (k === 10) return g(`${shadow(0, 2, 60, 10)}<path d="M-70 0 Q-60 -90 -20 -110 Q10 -120 30 -60 Q50 -20 70 0Z" fill="#4caf50" stroke="${OL}" stroke-width="3"/><path d="M0 -112 V-140 M-14 -130 H14" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`);
    if (k === 11) return g(`${[[-60, 120], [-30, 180], [0, 150], [30, 210], [60, 130]].map(([dx, hh]) => `<rect x="${dx - 14}" y="${-hh}" width="28" height="${hh}" fill="#64748b" stroke="${OL}" stroke-width="3"/>${Array.from({ length: Math.floor(hh / 24) }, (_, j) => `<rect x="${dx - 8}" y="${-hh + 10 + j * 24}" width="16" height="8" fill="#fde68a"/>`).join('')}`).join('')}`);
    if (k === 1) return g(`${shadow(0, 2, 40, 8)}<ellipse cx="0" cy="-12" rx="40" ry="12" fill="#7dd3fc" stroke="${OL}" stroke-width="3"/><path d="M0 -12 V-60" stroke="${OL}" stroke-width="4"/><path d="M-10 -40 Q0 -70 10 -40" fill="none" stroke="#7dd3fc" stroke-width="5"/><circle cx="0" cy="-64" r="6" fill="#fde047" stroke="${OL}" stroke-width="3"/>`);
    return g(`${shadow(0, 2, 34, 8)}<rect x="-30" y="-70" width="60" height="70" fill="#f5e6c8" stroke="${OL}" stroke-width="3"/><path d="M-34 -70 Q0 -120 34 -70Z" fill="#e7c98f" stroke="${OL}" stroke-width="3"/><rect x="-8" y="-30" width="16" height="30" rx="8" fill="#8b5a2b" stroke="${OL}" stroke-width="3"/><path d="M0 -112 V-130 M-8 -122 H8" stroke="${OL}" stroke-width="3"/>`);
  }

  // ── Persos ──────────────────────────────────────────────────────────────────────
  const SKINS = ['#f1c7a5', '#e0ac85', '#c68863', '#8d5a3b', '#5c3a24'];
  const HAIRS = ['#1f1611', '#4a2f1d', '#a0522d', '#e6c27a', '#111827', '#7c3aed'];
  function hair(x, y, style, c) {
    if (style === 0) return `<path d="M${x - 20} ${y - 2} Q${x - 22} ${y - 26} ${x} ${y - 24} Q${x + 22} ${y - 26} ${x + 20} ${y - 2} Q${x + 12} ${y - 14} ${x} ${y - 12} Q${x - 12} ${y - 14} ${x - 20} ${y - 2}Z" fill="${c}" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/>`;
    if (style === 1) return `<path d="M${x - 20} ${y - 2} L${x - 18} ${y - 22} L${x - 9} ${y - 17} L${x - 4} ${y - 29} L${x + 3} ${y - 18} L${x + 11} ${y - 27} L${x + 13} ${y - 16} L${x + 21} ${y - 18} L${x + 20} ${y - 2} Q${x} ${y - 13} ${x - 20} ${y - 2}Z" fill="${c}" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/>`;
    if (style === 2) return `<path d="M${x - 21} ${y + 16} Q${x - 26} ${y - 26} ${x} ${y - 24} Q${x + 26} ${y - 26} ${x + 21} ${y + 16} L${x + 15} ${y + 14} Q${x + 16} ${y - 8} ${x + 4} ${y - 11} Q${x - 10} ${y - 4} ${x - 15} ${y - 6} Q${x - 17} ${y + 4} ${x - 15} ${y + 14}Z" fill="${c}" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/>`;
    // casquette
    return `<path d="M${x - 20} ${y - 3} Q${x - 20} ${y - 26} ${x} ${y - 25} Q${x + 20} ${y - 26} ${x + 20} ${y - 3}Z" fill="${c}" stroke="${OL}" stroke-width="3"/><path d="M${x - 4} ${y - 6} L${x + 30} ${y - 6} Q${x + 31} ${y - 1} ${x + 26} ${y} L${x - 4} ${y}Z" fill="${c}" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/>`;
  }
  function head(x, y, o) {
    const skin = SKINS[o.skin % SKINS.length], hc = o.hairColor === undefined ? HAIRS[0] : HAIRS[o.hairColor % HAIRS.length];
    const st = o.hair % 4;
    return `<g class="tg-hd">
      <circle cx="${x - 19}" cy="${y + 3}" r="5" fill="${skin}" stroke="${OL}" stroke-width="3"/><circle cx="${x + 19}" cy="${y + 3}" r="5" fill="${skin}" stroke="${OL}" stroke-width="3"/>
      <circle cx="${x}" cy="${y}" r="19" fill="${skin}" stroke="${OL}" stroke-width="3"/>
      <path d="M${x - 17.5} ${y + 6} A18 18 0 0 0 ${x + 17.5} ${y + 6} A20 20 0 0 1 ${x - 17.5} ${y + 6}Z" fill="#000" opacity=".10"/><path d="M${x - 17.5} ${y - 3} Q${x} ${y - 14} ${x + 17.5} ${y - 3} L${x + 17.5} ${y - 8} Q${x} ${y - 20} ${x - 17.5} ${y - 8}Z" fill="#000" opacity=".16"/>
      ${hair(x, y, st, st === 3 ? (o.cap || hc) : hc)}<path d="M${x - 13} ${y - 16} Q${x - 7} ${y - 21} ${x + 1} ${y - 21}" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" opacity=".28"/>
      <g class="tg-eye"><ellipse cx="${x - 7}" cy="${y + 2}" rx="3.1" ry="4.1" fill="${OL}"/><ellipse cx="${x + 7}" cy="${y + 2}" rx="3.1" ry="4.1" fill="${OL}"/>
      <circle cx="${x - 6}" cy="${y + 0.6}" r="1.3" fill="#fff"/><circle cx="${x + 8}" cy="${y + 0.6}" r="1.3" fill="#fff"/></g>
      <circle cx="${x - 12}" cy="${y + 9}" r="3.4" fill="#ff7b9c" opacity=".45"/><circle cx="${x + 12}" cy="${y + 9}" r="3.4" fill="#ff7b9c" opacity=".45"/>
      <path d="M${x - 5} ${y + 10} Q${x} ${y + 14} ${x + 5} ${y + 10}" fill="none" stroke="${OL}" stroke-width="2.4" stroke-linecap="round"/>
      ${o.headset ? `<path d="M${x - 21} ${y + 2} Q${x - 22} ${y - 25} ${x} ${y - 25} Q${x + 22} ${y - 25} ${x + 21} ${y + 2}" fill="none" stroke="${OL}" stroke-width="5"/><path d="M${x - 21} ${y + 2} Q${x - 22} ${y - 25} ${x} ${y - 25} Q${x + 22} ${y - 25} ${x + 21} ${y + 2}" fill="none" stroke="#3b3355" stroke-width="2.5"/>
        ${rr(x - 27, y - 6, 10, 17, 4, '#2d2a3e')}${rr(x + 17, y - 6, 10, 17, 4, '#2d2a3e')}<rect x="${x - 25}" y="${y - 2}" width="3" height="9" rx="1.5" fill="${o.neon || '#22d3ee'}"/><rect x="${x + 22}" y="${y - 2}" width="3" height="9" rx="1.5" fill="${o.neon || '#22d3ee'}"/>
        ${o.headset > 1 ? `<path d="M${x - 22} ${y + 8} Q${x - 16} ${y + 18} ${x - 6} ${y + 15}" fill="none" stroke="${OL}" stroke-width="2.5"/><circle cx="${x - 6}" cy="${y + 15}" r="2.6" fill="${OL}"/>` : ''}` : ''}
    </g>`;
  }
  // Perso assis derrière son bureau, face à nous (x, y = haut du bureau)
  function torso(x, y, shirt, shirt2) {
    return `<path d="M${x - 23} ${y + 8} L${x - 23} ${y - 18} Q${x - 23} ${y - 32} ${x - 9} ${y - 32} L${x + 9} ${y - 32} Q${x + 23} ${y - 32} ${x + 23} ${y - 18} L${x + 23} ${y + 8}Z" fill="${shirt}" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M${x - 7} ${y - 31} L${x} ${y - 22} L${x + 7} ${y - 31}" fill="none" stroke="${shirt2}" stroke-width="3.5" stroke-linecap="round"/><path d="M${x + 8} ${y - 30.5} L${x + 9} ${y - 30.5} Q${x + 21.5} ${y - 30.5} ${x + 21.5} ${y - 18} L${x + 21.5} ${y + 6.5} L${x + 11} ${y + 6.5}Z" fill="#000" opacity=".14"/><path d="M${x - 18.5} ${y - 1} L${x - 18.5} ${y - 18} Q${x - 18.5} ${y - 25} ${x - 14} ${y - 27}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".35"/>`;
  }
  function seated(x, y, o) {
    return `${torso(x, y, o.shirt, o.shirt2)}${head(x, y - 52, o)}`;
  }
  const hands = (x, y, skin, dx = 31) => `<g class="tg-hand"><circle cx="${x - dx}" cy="${y + 1}" r="6" fill="${skin}" stroke="${OL}" stroke-width="3"/></g><g class="tg-hand b"><circle cx="${x + dx}" cy="${y + 1}" r="6" fill="${skin}" stroke="${OL}" stroke-width="3"/></g>`;
  // Perso debout (en entier)
  function standing(x, y, o) {
    const skin = SKINS[o.skin % SKINS.length];
    return `<g>${shadow(x, y + 2, 20, 6)}
      <rect x="${x - 15}" y="${y - 30}" width="12" height="30" rx="5" fill="${o.pants || '#3b3355'}" stroke="${OL}" stroke-width="3"/>
      <rect x="${x + 3}" y="${y - 30}" width="12" height="30" rx="5" fill="${o.pants || '#3b3355'}" stroke="${OL}" stroke-width="3"/>
      <rect x="${x - 17}" y="${y - 6}" width="15" height="8" rx="4" fill="#1f1b2e"/><rect x="${x + 2}" y="${y - 6}" width="15" height="8" rx="4" fill="#1f1b2e"/>
      ${torso(x, y - 26, o.shirt, o.shirt2)}
      <rect x="${x - 31}" y="${y - 56}" width="11" height="28" rx="5.5" fill="${o.shirt}" stroke="${OL}" stroke-width="3"/>
      <rect x="${x + 20}" y="${y - 56}" width="11" height="28" rx="5.5" fill="${o.shirt}" stroke="${OL}" stroke-width="3" ${o.wave ? `transform="rotate(-140 ${x + 25} ${y - 54})"` : ''}/>
      <circle cx="${x - 25}" cy="${y - 26}" r="6" fill="${skin}" stroke="${OL}" stroke-width="3"/>
      ${o.wave ? `<circle cx="${x + 36}" cy="${y - 78}" r="6" fill="${skin}" stroke="${OL}" stroke-width="3"/>` : `<circle cx="${x + 25}" cy="${y - 26}" r="6" fill="${skin}" stroke="${OL}" stroke-width="3"/>`}
      ${o.hold || ''}
      ${head(x, y - 78, o)}</g>`;
  }
  // Portrait (pour l'interface) : tête et épaules
  function portrait(o, size = 64) {
    return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true"><circle cx="32" cy="32" r="31" fill="${o.bg || '#ffe9a8'}"/>
      <g transform="translate(0 6)">${torso(32, 66, o.shirt, o.shirt2)}${head(32, 30, o)}</g></svg>`;
  }

  // ── Meubles ─────────────────────────────────────────────────────────────────────
  const desk = (x, y, w = 96, top = '#f4d7a8', front = '#d9a96a') => `${shadow(x, y + 42, w / 2 + 6, 7)}${rr(x - w / 2, y - 2, w, 12, 4, top)}${rr(x - w / 2 + 5, y + 9, w - 10, 30, 4, front)}<rect x="${x - w / 2 + 14}" y="${y + 18}" width="${w - 28}" height="4" rx="2" fill="${OL}" opacity=".18"/>`;
  function monitorBack(x, y, w = 50, h = 30, glow = '#22d3ee', cls = '') {
    return `<g class="${cls}"><rect x="${x - w / 2 - 3}" y="${y - h - 4}" width="${w + 6}" height="${h + 6}" rx="6" fill="${glow}" opacity=".35" class="tg-glow"/>
      ${rr(x - w / 2, y - h - 1, w, h, 5, '#3a3650')}<circle cx="${x}" cy="${y - h / 2 - 1}" r="5" fill="${glow}" opacity=".9"/>
      <rect x="${x - 4}" y="${y - 2}" width="8" height="5" fill="#2d2a3e"/></g>`;
  }
  const laptop = (x, y, c = '#cbd5e1') => `${rr(x - 20, y - 22, 40, 22, 4, c)}<circle cx="${x}" cy="${y - 11}" r="3.5" fill="#fff" opacity=".8"/>${rr(x - 24, y - 2, 48, 5, 2, '#94a3b8')}`;
  function chairBack(x, y, tier, c1, c2) {
    if (tier <= 0) return '';
    if (tier === 1) return rr(x - 22, y - 52, 44, 44, 8, '#4b5563');
    const top = tier >= 3 ? y - 92 : y - 80;
    return `${rr(x - 27, top, 54, y - top - 4, 14, c1)}<rect x="${x - 6}" y="${top + 6}" width="12" height="${y - top - 18}" rx="6" fill="${c2}"/>${tier >= 4 ? `<rect x="${x - 25}" y="${top + 14}" width="4" height="${y - top - 32}" rx="2" fill="${c2}" class="tg-glow"/><rect x="${x + 21}" y="${top + 14}" width="4" height="${y - top - 32}" rx="2" fill="${c2}" class="tg-glow"/>` : ''}`;
  }
  const plant = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${shadow(0, 2, 16, 5)}${rr(-12, -18, 24, 20, 5, '#e07a5f')}
    <path d="M0 -18 Q-18 -30 -14 -50 Q-2 -40 0 -18Z" fill="#4caf50" stroke="${OL}" stroke-width="3"/><path d="M0 -18 Q16 -34 14 -54 Q2 -42 0 -18Z" fill="#66bb6a" stroke="${OL}" stroke-width="3"/><path d="M0 -18 Q-4 -40 2 -60 Q8 -40 0 -18Z" fill="#81c784" stroke="${OL}" stroke-width="3"/></g>`;
  const poster = (x, y, label, bg, fg = '#fff', w = 46, h = 34) => `<g>${rr(x - w / 2, y - h / 2, w, h, 4, bg)}${txt(x, y + 5, label, 13, fg)}</g>`;
  const windowW = (x, y, w = 70, h = 34, night = false) => `${rr(x - w / 2, y - h / 2, w, h, 5, night ? '#3b4a8a' : '#a9e4ff')}<path d="M${x} ${y - h / 2} L${x} ${y + h / 2} M${x - w / 2} ${y} L${x + w / 2} ${y}" stroke="${OL}" stroke-width="3"/><path d="M${x - w / 2 + 8} ${y - 6} L${x - w / 2 + 18} ${y - h / 2 + 4}" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>`;
  const shelf = (x, y, items = ['#ef4444', '#3b82f6', '#f59e0b', '#22c55e']) => `<g>${items.map((c, k) => rr(x - 34 + k * 17, y - 22, 13, 20, 2, c)).join('')}${rr(x - 40, y - 3, 80, 7, 3, '#b07d4f')}</g>`;
  const trophy = (x, y, c = '#fbbf24', s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-9 -26 L9 -26 L7 -12 Q0 -6 -7 -12Z" fill="${c}" stroke="${OL}" stroke-width="2.5"/><rect x="-2" y="-9" width="4" height="6" fill="${c}" stroke="${OL}" stroke-width="2"/>${rr(-7, -4, 14, 5, 2, '#6b4f2a')}</g>`;
  const sofa = (x, y, c = '#6366f1') => `<g>${shadow(x, y + 4, 62, 8)}${rr(x - 56, y - 40, 112, 26, 10, mix(c, '#000000', 0.15))}${rr(x - 60, y - 22, 120, 26, 10, c)}${rr(x - 66, y - 34, 16, 38, 7, mix(c, '#000000', 0.2))}${rr(x + 50, y - 34, 16, 38, 7, mix(c, '#000000', 0.2))}</g>`;
  const rug = (x, y, w, h, c) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${c}" opacity=".55" stroke="${OL}" stroke-width="2" stroke-dasharray="2 5"/>`;
  const tv = (x, y, w, h, label, c = '#22d3ee') => `<g>${rr(x - w / 2, y - h / 2, w, h, 6, '#1f1b2e')}<rect x="${x - w / 2 + 6}" y="${y - h / 2 + 6}" width="${w - 12}" height="${h - 12}" rx="3" fill="${c}" opacity=".85" class="tg-glow"/>${label ? txt(x, y + 6, label, 15, '#fff', `stroke="${OL}" stroke-width="3" paint-order="stroke"`) : ''}</g>`;
  const whiteboard = (x, y) => `<g>${rr(x - 40, y - 20, 80, 40, 4, '#ffffff')}<path d="M${x - 30} ${y + 8} Q${x - 18} ${y - 12} ${x - 4} ${y + 2} M${x + 6} ${y - 8} L${x + 28} ${y - 8} M${x + 6} ${y + 2} L${x + 22} ${y + 2}" fill="none" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/><circle cx="${x + 12}" cy="${y + 10}" r="4" fill="none" stroke="#3b82f6" stroke-width="3"/></g>`;
  const tripodCam = (x, y) => `<g>${shadow(x, y + 2, 18, 5)}<path d="M${x} ${y - 38} L${x - 14} ${y} M${x} ${y - 38} L${x + 14} ${y} M${x} ${y - 38} L${x} ${y}" stroke="${OL}" stroke-width="4" stroke-linecap="round"/>${rr(x - 15, y - 58, 30, 22, 5, '#374151')}<circle cx="${x}" cy="${y - 47}" r="7" fill="#60a5fa" stroke="${OL}" stroke-width="3"/><circle cx="${x + 11}" cy="${y - 54}" r="2.5" fill="#ef4444" class="tg-blink"/></g>`;
  const softbox = (x, y) => `<g>${shadow(x, y + 2, 14, 4)}<path d="M${x} ${y - 46} L${x - 10} ${y} M${x} ${y - 46} L${x + 10} ${y}" stroke="${OL}" stroke-width="3.5" stroke-linecap="round"/><path d="M${x - 18} ${y - 74} L${x + 18} ${y - 74} L${x + 10} ${y - 46} L${x - 10} ${y - 46}Z" fill="#fff7d6" stroke="${OL}" stroke-width="3" stroke-linejoin="round" class="tg-glow"/></g>`;
  const ringLight = (x, y) => `<g><path d="M${x} ${y - 34} L${x} ${y}" stroke="${OL}" stroke-width="4"/><circle cx="${x}" cy="${y - 48}" r="15" fill="none" stroke="${OL}" stroke-width="9"/><circle cx="${x}" cy="${y - 48}" r="15" fill="none" stroke="#fff8d1" stroke-width="5" class="tg-glow"/></g>`;
  const micArm = (x, y) => `<g><path d="M${x} ${y} L${x - 8} ${y - 30} L${x + 14} ${y - 44}" fill="none" stroke="${OL}" stroke-width="4" stroke-linecap="round"/>${rr(x + 9, y - 56, 12, 18, 6, '#374151')}</g>`;
  const pcTower = (x, y, rgb, c = '#1f2937') => `<g>${shadow(x, y + 2, 18, 5)}${rr(x - 14, y - 48, 28, 50, 5, c)}${rgb ? `<circle cx="${x}" cy="${y - 34}" r="7" fill="none" stroke="${rgb}" stroke-width="3" class="tg-spin"/><circle cx="${x}" cy="${y - 14}" r="7" fill="none" stroke="${rgb}" stroke-width="3" class="tg-spin"/>` : `<rect x="${x - 8}" y="${y - 40}" width="16" height="4" rx="2" fill="#4b5563"/>`}</g>`;
  const rack = (x, y, colors) => `<g>${shadow(x, y + 2, 40, 5)}<path d="M${x - 36} ${y} L${x - 36} ${y - 62} L${x + 36} ${y - 62} L${x + 36} ${y}" fill="none" stroke="${OL}" stroke-width="4"/>${colors.map((c, k) => `<path d="M${x - 30 + k * 15} ${y - 58} l-7 8 l3 26 l16 0 l3 -26 l-7 -8Z" fill="${c}" stroke="${OL}" stroke-width="2.5" stroke-linejoin="round"/>`).join('')}</g>`;
  const counter = (x, y, w = 110) => `<g>${shadow(x, y + 30, w / 2 + 4, 6)}${rr(x - w / 2, y - 4, w, 34, 5, '#f8fafc')}${rr(x - w / 2 - 3, y - 10, w + 6, 10, 4, '#fbbf24')}${rr(x + w / 2 - 34, y - 28, 24, 18, 3, '#4b5563')}</g>`;
  const printer = (x, y) => `<g>${shadow(x, y + 2, 32, 5)}${rr(x - 30, y - 36, 60, 38, 6, '#e5e7eb')}<rect x="${x - 22}" y="${y - 28}" width="44" height="8" rx="3" fill="#1f2937"/><rect x="${x - 16}" y="${y - 16}" width="32" height="10" fill="#21d4c6" class="tg-glow"/></g>`;
  const coffee = (x, y) => `<g>${rr(x - 14, y - 34, 28, 36, 5, '#374151')}<rect x="${x - 7}" y="${y - 14}" width="14" height="10" rx="2" fill="#fff"/><path d="M${x - 3} ${y - 20} q3 -6 0 -10 M${x + 3} ${y - 20} q3 -6 0 -10" stroke="#fff" stroke-width="2" fill="none" opacity=".7" class="tg-steam"/></g>`;
  const table = (x, y, w = 120, h = 46, c = '#f4d7a8') => `<g>${shadow(x, y + h / 2 + 6, w / 2 + 6, 7)}${rr(x - w / 2, y - h / 2, w, h, 12, c)}</g>`;
  const stage = (x, y, w, c) => `<g>${rr(x - w / 2, y - 20, w, 26, 6, '#3f3f5a')}<rect x="${x - w / 2 + 8}" y="${y - 16}" width="${w - 16}" height="6" rx="3" fill="${c}" class="tg-glow"/></g>`;
  const bleachers = (x, y, w) => `<g>${[0, 1, 2].map(k => rr(x - w / 2, y - 14 * k - 12, w, 14, 3, ['#94a3b8', '#a8b5c7', '#cbd5e1'][k])).join('')}</g>`;
  const neonSign = (x, y, label, c) => `<g class="tg-neon">${txt(x, y, label, 26, c, `stroke="${c}" stroke-width="1" style="filter:drop-shadow(0 0 6px ${c})"`)}</g>`;
  const cone = (x, y) => `<g><path d="M${x - 9} ${y} L${x} ${y - 24} L${x + 9} ${y}Z" fill="#fb923c" stroke="${OL}" stroke-width="2.5" stroke-linejoin="round"/><rect x="${x - 5}" y="${y - 14}" width="10" height="4" fill="#fff"/></g>`;
  const tree = (x, y, s = 1, c = '#3fa34d', palm = false) => palm
    ? `<g transform="translate(${x} ${y}) scale(${s})">${shadow(0, 4, 20, 6)}<path d="M-3 4 Q-8 -30 2 -62 L8 -61 Q0 -30 5 4Z" fill="#a16207" stroke="${OL}" stroke-width="3"/><path d="M4 -62 q-30 -6 -40 8 q22 -12 40 -6 q-24 4 -30 26 q16 -22 30 -26 q14 18 34 20 q-14 -22 -34 -22 q26 -14 40 -6 q-14 -14 -40 6z" fill="${c}" stroke="${OL}" stroke-width="3" stroke-linejoin="round"/></g>`
    : `<g transform="translate(${x} ${y}) scale(${s})">${shadow(0, 4, 26, 8)}<rect x="-6" y="-24" width="12" height="28" rx="4" fill="#8b5a2b" stroke="${OL}" stroke-width="3"/><circle cx="0" cy="-46" r="30" fill="${c}" stroke="${OL}" stroke-width="3"/><circle cx="-10" cy="-54" r="10" fill="#fff" opacity=".25"/></g>`;
  const bush = (x, y) => `<g>${shadow(x, y + 3, 20, 5)}<circle cx="${x - 10}" cy="${y - 8}" r="12" fill="#4caf50" stroke="${OL}" stroke-width="3"/><circle cx="${x + 9}" cy="${y - 10}" r="14" fill="#5cbf60" stroke="${OL}" stroke-width="3"/></g>`;
  function mascot(id, x, y, sc = 1) {
    const c = { 'mascot:chat': '#f97316', 'mascot:robot': '#94a3b8', 'mascot:renard': '#ea580c', 'mascot:dragon': '#16a34a', 'mascot:k13': '#21d4c6' }[id];
    if (!c) return '';
    const ears = id === 'mascot:robot' ? `<rect x="-2" y="-40" width="4" height="10" fill="${OL}"/><circle cx="0" cy="-42" r="4" fill="#ef4444"/>` : id === 'mascot:dragon' ? `<path d="M-12 -30 l-6 -12 l10 6Z M12 -30 l6 -12 l-10 6Z" fill="${c}" stroke="${OL}" stroke-width="2.5"/>` : `<path d="M-14 -24 l-4 -16 l12 8Z M14 -24 l4 -16 l-12 8Z" fill="${c}" stroke="${OL}" stroke-width="2.5"/>`;
    return `<g class="tg-pet" style="--x:${x}px;--y:${y}px"><g transform="scale(${sc})">${shadow(0, 2, 16, 5)}<ellipse cx="0" cy="-10" rx="16" ry="12" fill="${c}" stroke="${OL}" stroke-width="3"/>${ears}<circle cx="0" cy="-24" r="14" fill="${c}" stroke="${OL}" stroke-width="3"/><circle cx="-5" cy="-25" r="2.4" fill="${OL}"/><circle cx="5" cy="-25" r="2.4" fill="${OL}"/>${id === 'mascot:k13' ? txt(0, -6, 'GG', 9, '#fff') : ''}</g></g>`;
  }

  // ── Une salle : sol, murs, nom ───────────────────────────────────────────────────
  function shell(o) {
    const { w = W, h = H, floor, th, label, img, door } = o;
    const neonC = o.neon;
    const wall = th.wall, side = th.side;
    const pat = o.pattern || 'tg-wood';
    const d = door || 'bottom';
    const doorRect = d === 'bottom' ? `<rect x="${w / 2 - 34}" y="${h - 9}" width="68" height="12" fill="${th.corridor}"/>` : d === 'top' ? '' : d === 'left' ? `<rect x="-3" y="${WALL + (h - WALL) / 2 - 34}" width="12" height="68" fill="${th.corridor}"/>` : `<rect x="${w - 9}" y="${WALL + (h - WALL) / 2 - 34}" width="12" height="68" fill="${th.corridor}"/>`;
    return `<rect x="0" y="0" width="${w}" height="${h}" fill="${floor}"/>
      <rect x="0" y="${WALL}" width="${w}" height="${h - WALL}" fill="url(#${pat})" opacity=".55"/>
      ${img ? `<image href="${esc(img)}" x="0" y="${WALL}" width="${w}" height="${h - WALL}" preserveAspectRatio="xMidYMid slice"/>` : ''}
      <rect x="0" y="0" width="${w}" height="${WALL}" fill="${wall}"/>
      <rect x="0" y="${WALL - 8}" width="${w}" height="8" fill="${mix(wall, '#000000', 0.12)}"/>
      ${neonC ? `<rect x="10" y="${WALL - 6}" width="${w - 20}" height="4" rx="2" fill="${neonC}" class="tg-glow"/>` : ''}
      <rect x="0" y="0" width="${w}" height="9" fill="${th.wallTop}"/>
      <rect x="0" y="0" width="9" height="${h}" fill="${side}"/><rect x="${w - 9}" y="0" width="9" height="${h}" fill="${side}"/><rect x="0" y="${h - 9}" width="${w}" height="9" fill="${side}"/>
      ${doorRect}
      ${d === 'top' ? `<rect x="${w - 96}" y="14" width="56" height="${WALL - 14}" rx="4" fill="${mix(th.corridor, '#000000', 0.18)}" stroke="${OL}" stroke-width="3"/><rect x="${w - 96}" y="${WALL - 4}" width="56" height="8" fill="${th.corridor}"/>` : ''}
      <rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="${OL}" stroke-width="4"/>
      ${label ? `<g>${rr(14, 13, Math.min(176, 22 + label.length * 8.6), 30, 9, '#2a2040')}<text x="25" y="34" font-size="16" fill="#fff" font-family="Lilita One, Nunito, sans-serif">${esc(label)}</text></g>` : ''}`;
  }

  // Postes d'un pôle : places des persos selon la taille de la salle
  const SPOTS = [[92, 150], [218, 150], [190, 212]];
  const WORKER = [['#60a5fa', '#1e3a8a'], ['#f472b6', '#831843'], ['#34d399', '#065f46'], ['#fbbf24', '#78350f'], ['#a78bfa', '#4c1d95'], ['#f87171', '#7f1d1d']];
  function worker(seed, o = {}) {
    const k = seed % WORKER.length;
    return { skin: (seed * 7) % SKINS.length, hair: (seed * 3) % 4, hairColor: (seed * 5) % HAIRS.length, shirt: WORKER[k][0], shirt2: WORKER[k][1], cap: WORKER[(k + 2) % WORKER.length][0], ...o };
  }
  // Un pôle selon son niveau (meubles), ses équipements et son staff
  function pole(i, room, def, o) {
    const th = o.th, f = o.furni, g = room.gear || [0, 0, 0], neon = o.neon, kind = def.art || def.id;
    const floor = mix(def.color, th.mixTo, th.tint);
    const people = Math.max(1, Math.min(3, 1 + Math.floor(f / 4)));
    let back = '', mid = '', front = '';
    // Décor commun selon les paliers atteints
    // Mur du fond : plaque du nom à gauche, objet du pôle au centre-droit (x 228), poster K13 à droite (x 302)
    if (f >= 2) back += poster(302, 30, 'GG', '#0d2b26', '#21d4c6', 40, 30);
    if (f >= 9) back += neonSign(302, 30, '★', neon);
    if (f >= 1) mid += plant(28, 236, 0.8);
    if (f >= 4) mid += rug(170, 180, 190, 70, mix(def.color, '#ffffff', 0.35));
    if (f >= 6) mid += plant(150, 236, 0.7);
    if (f >= 7) mid += plant(312, 236, 0.8);
    // Spécifique au pôle (les équipements se voient)
    const work = [];
    const sit = (n, x, y, extra = '') => { const p = worker(i * 5 + n, { headset: kind === 'stream' ? 1 : 0 }); work.push({ y, s: `${chairBack(x, y, 2, '#334155', def.color)}${seated(x, y, p)}${extra}${desk(x, y)}${hands(x, y, SKINS[p.skin])}` }); };
    if (kind === 'stream') {
      back += tv(228, 30, 70, 34, 'LIVE', '#ef4444');
      for (let n = 0; n < people; n++) { const [x, y] = SPOTS[n]; sit(n, x, y); work[work.length - 1].s += monitorBack(x, y - 2, 50, 28, '#9146ff') + (g[0] ? `<circle cx="${x}" cy="${y - 34}" r="5" fill="#111" stroke="${OL}" stroke-width="2"/>` : '') + (g[1] ? micArm(x + 40, y) : ''); }
      if (g[2]) { mid += ringLight(30, 150); if (g[2] >= 3) mid += ringLight(286, 150); }
    } else if (kind === 'clips') {
      back += poster(228, 30, '▶ CLIPS', '#ec4899', '#fff', 76, 30);
      for (let n = 0; n < people; n++) { const [x, y] = SPOTS[n]; sit(n, x, y); work[work.length - 1].s += monitorBack(x, y - 2, g[1] ? 62 : 48, g[1] ? 32 : 28, '#ec4899') + (g[2] ? rr(x + 30, y - 6, 24, 6, 2, '#1f2937') : ''); }
      if (g[0]) mid += tv(300, 112, 44, 30, '', '#f9a8d4');
    } else if (kind === 'coaching') {
      back += g[1] ? tv(228, 30, 76, 36, 'REPLAY', '#22c55e') : poster(228, 30, 'VOD', '#22c55e', '#fff', 60, 30);
      if (g[0]) mid += whiteboard(290, 100);
      if (g[2]) mid += sofa(170, 230, '#16a34a');
      const coach = worker(i * 7, { shirt: '#16a34a', shirt2: '#052e16', wave: true });
      work.push({ y: 176, s: standing(232, 176, coach) });
      for (let n = 1; n < people; n++) { const [x, y] = [[92, 150], [110, 212]][n - 1]; sit(n, x, y); work[work.length - 1].s += laptop(x, y - 2); }
    } else if (kind === 'youtube') {
      back += `<rect x="190" y="12" width="84" height="44" fill="${g[2] ? '#fde68a' : '#e5e7eb'}" stroke="${OL}" stroke-width="3"/>${g[2] ? txt(232, 42, 'GG TV', 17, '#b45309') : ''}`;
      work.push({ y: 150, s: standing(170, 150, worker(i * 3, { shirt: '#ef4444', shirt2: '#7f1d1d', wave: true })) });
      mid += tripodCam(170, 226);
      if (g[0]) mid += tripodCam(80, 214);
      if (g[1]) { mid += softbox(60, 160); mid += softbox(282, 160); }
      for (let n = 1; n < Math.min(3, people); n++) { const [x, y] = [[270, 214], [80, 214]][n - 1]; work.push({ y, s: standing(x, y, worker(i * 3 + n)) }); }
    } else if (kind === 'merch') {
      back += poster(228, 30, 'SHOP', '#f59e0b', '#fff', 70, 30);
      mid += rack(70, 140, ['#21d4c6', '#0d2b26', '#fff', '#21d4c6']);
      if (g[0]) mid += rack(270, 140, ['#f59e0b', '#111827', '#ef4444', '#fff']);
      if (g[1]) mid += printer(270, 226);
      const v = worker(i * 11, { shirt: '#f59e0b', shirt2: '#78350f' });
      work.push({ y: 196, s: `${seated(140, 196, v)}${counter(150, 196, g[2] ? 130 : 100)}` });
      for (let n = 1; n < people; n++) work.push({ y: 150 + n * 20, s: standing(150 + n * 50, 150 + n * 20, worker(i + n * 13)) });
    } else if (kind === 'spons') {
      back += g[2] ? tv(228, 30, 80, 36, 'DEALS', '#0ea5e9') : poster(228, 30, 'DEALS', '#0ea5e9', '#fff', 70, 30);
      if (g[1]) mid += coffee(318, 116);
      for (let n = 0; n < people; n++) { const [x, y] = SPOTS[n]; sit(n, x, y); work[work.length - 1].s += laptop(x, y - 2, g[0] ? '#e2e8f0' : '#cbd5e1'); }
    } else if (kind === 'lan') {
      mid += stage(170, 98, g[1] ? 200 : 140, neon);
      back += tv(228, 30, 84, 36, 'LAN', '#6366f1');
      const n = 2 + g[0];
      for (let k = 0; k < n; k++) { const x = 40 + k * (260 / Math.max(1, n - 1)), y = 160; sit(k, x, y); work[work.length - 1].s += monitorBack(x, y - 2, 40, 24, neon); }
      if (g[2]) mid += bleachers(170, 238, 220);
    } else {
      back += g[2] ? `${trophy(204, 46)}${trophy(228, 46, '#e5e7eb')}${trophy(252, 46, '#d97706')}` : poster(228, 30, 'AGENCE', '#14b8a6', '#fff', 76, 30);
      if (g[1]) mid += table(262, 214, 90, 40, '#e2e8f0');
      for (let n = 0; n < people; n++) { const [x, y] = [[92, 150], [200, 150], [150, 212]][n]; sit(n, x, y); work[work.length - 1].s += monitorBack(x, y - 2, 44, 26, '#14b8a6'); }
      if (g[0]) mid += plant(312, 160, 0.7);
    }
    // Staff (manager) près de la porte
    let staff = '';
    const mx = 304, my = o.door === 'top' ? 140 : 160;
    if (room.mgr) staff = standing(mx, my, worker(i * 17 + 3, { shirt: '#ffffff', shirt2: def.color, hold: `<rect x="${mx - 8}" y="${my - 56}" width="16" height="20" rx="2" fill="#fef3c7" stroke="${OL}" stroke-width="2.5"/>` }));
    work.sort((a, b) => a.y - b.y);
    return `${shell({ th, floor, label: `${def.emoji} ${def.name}`, img: o.img, door: o.door, neon, pattern: ['tg-carpet', 'tg-wood', 'tg-tiles'][i % 3] })}${back}${mid}${work.map(x => x.s).join('')}${staff}${front}`;
  }

  // La salle de jeu : les joueurs de l'équipe et leur setup
  function gamingRoom(o) {
    const { w, h, th, players, outfit, neon, wins, mascotId, recruit } = o;
    const ids = o.ids || players.map((_, k) => k);
    const floor = th.dark ? '#1b1838' : '#3a3358';
    let back = `${windowW(70, 30, 74, 30, th.dark)}${neonSign(w / 2, 44, String(o.teamName || 'ESPORT').toUpperCase().slice(0, 16), neon)}`;
    if (w > 500) back += windowW(w - 70, 30, 74, 30, th.dark);
    else back += poster(w - 56, 30, 'GG', '#7c3aed');
    const nT = Math.min(6, wins || 0);
    if (nT) back += `<g>${rr(w - 160, 46, 100, 7, 3, '#b07d4f')}${Array.from({ length: nT }, (_, k) => trophy(w - 150 + k * 17, 46, k % 3 === 2 ? '#e5e7eb' : '#fbbf24', 0.8)).join('')}</g>`;
    const slots = players.length + (recruit ? 1 : 0);
    const cols = w > h ? Math.min(3, slots) : Math.min(2, slots);
    const rows = Math.ceil(slots / cols);
    // Chaque poste (plaque + perso + bureau) fait ~190 × 220 à l'échelle 1 : on choisit l'échelle pour que tout tienne
    const cellW = (w - 30) / cols, cellH = (h - WALL - 30) / rows;
    const SC0 = Math.max(0.6, Math.min(1.3, cellW / 200, cellH / 225));
    const pos = Array.from({ length: slots }, (_, k) => {
      const r = Math.floor(k / cols), c = k % cols, inRow = Math.min(cols, slots - r * cols);
      const x = w / 2 + (c - (inRow - 1) / 2) * cellW;
      return [x, WALL + 15 + r * cellH + cellH / 2 + 40 * SC0];
    });
    const items = [];
    players.forEach((p, k) => {
      const [x, y] = pos[k], L = id => (o.setup || {})[id] || 0;
      const look = { skin: p.look.skin, hair: p.look.hair, hairColor: p.look.hairColor, shirt: outfit[0], shirt2: outfit[1] || '#111827', cap: outfit[0], headset: L('headset') >= 6 ? 2 : L('headset') >= 1 ? 1 : 0, neon };
      const ct = L('chair') >= 8 ? 4 : L('chair') >= 5 ? 3 : L('chair') >= 2 ? 2 : L('chair') >= 1 ? 1 : 0;
      const ns = L('screen') >= 8 ? 3 : L('screen') >= 4 ? 2 : 1;
      const SC = SC0, gk = ids[k];
      let s = `<g class="tg-player" data-player="${gk}" style="cursor:pointer" transform="translate(${x} ${y}) scale(${SC}) translate(${-x} ${-y})">`;
      if (L('led') >= 2) s += `<ellipse cx="${x}" cy="${y + 42}" rx="70" ry="14" fill="${neon}" opacity=".35" class="tg-glow"/>`;
      s += chairBack(x, y, ct, outfit[1] || '#111827', outfit[0]);
      s += seated(x, y, look);
      s += desk(x, y, 112, L('pc') >= 8 ? '#2f2b45' : '#f4d7a8', L('pc') >= 8 ? '#1f1b2e' : '#d9a96a');
      if (ns >= 2) s += monitorBack(x - 46, y - 2, 34, 22, neon);
      if (ns >= 3) s += monitorBack(x + 46, y - 2, 34, 22, neon);
      s += monitorBack(x, y - 2, 46 + L('screen') * 1.5, 28, L('led') >= 4 ? neon : '#38bdf8');
      s += hands(x, y, SKINS[look.skin % SKINS.length], 36);
      if (L('mic') >= 3) s += micArm(x + 48, y);
      if (L('pc') >= 1) s += pcTower(x + 72, y + 36, L('pc') >= 4 ? neon : '', L('pc') >= 7 ? '#0f172a' : '#374151');
      // Plaque : pseudo + PR
      const py = y - (ct >= 3 ? 150 : 136);
      s += `<g class="tg-plate">${rr(x - 60, py, 120, 30, 10, '#2a2040')}${txt(x, py + 21, p.name, 17, '#fff')}</g>`;
      s += `<g id="tg-ppr-${gk}">${rr(x - 46, py + 27, 92, 24, 8, '#ffd23f')}<text id="tg-pprt-${gk}" x="${x}" y="${py + 45}" font-size="16" fill="#2a2040" text-anchor="middle" font-family="Lilita One, sans-serif">0 PR</text></g>`;
      s += '</g>';
      items.push({ y, s });
    });
    if (recruit) {
      const [x, y] = pos[players.length];
      const SC = SC0;
      items.push({ y, s: `<g class="tg-recruit${recruit.free ? ' free' : ''}" data-open="${recruit.free ? 'team' : 'recruit'}" data-arg="${recruit.free ? (recruit.game || 'dropzone') : (o.team || 0)}" style="cursor:pointer" transform="translate(${x} ${y}) scale(${SC}) translate(${-x} ${-y})">${desk(x, y, 112, '#e9e3f5', '#cfc6e6')}${chairBack(x, y, 1)}
        <g class="tg-bob">${rr(x - 62, y - 70, 124, 46, 14, recruit.free ? '#f59e0b' : recruit.ok ? '#3ccf4e' : '#8b84a6')}${txt(x, y - 50, recruit.title || '+ Place', 17, '#fff')}${recruit.coin ? `${txt(x - 7, y - 32, recruit.label, 12, '#fff')}${coin(x - 7 + textW(recruit.label, 12) / 2 + 9, y - 36, 6)}` : txt(x, y - 32, recruit.label, 12, '#fff')}</g></g>` });
    }
    items.sort((a, b) => a.y - b.y);
    const pet = mascotId && mascotId !== 'mascot:none' ? `<g transform="translate(0 0) scale(1)">${mascot(mascotId, 50, h - 26, 1.5)}</g>` : '';
    return `${shell({ w, h, th, floor, label: '', img: o.img, door: o.door, neon, pattern: 'tg-grid' })}${back}${rug(w / 2, h - 60, w * 0.6, 60, neon)}${plant(30, h - 14, 0.9)}${items.map(x => x.s).join('')}${pet}${o.broken ? `<g class="tg-bob" data-open="room" data-arg="${o.team || 0}" style="cursor:pointer">${rr(w - 118, WALL + 8, 104, 34, 12, '#f97316')}${txt(w - 66, WALL + 31, 'En panne', 16, '#fff')}</g>` : ''}`;
  }

  // Chantier : la prochaine salle à ouvrir
  function plot(o) {
    const { w = W, h = H, def, cost, ok } = o;
    return `<rect x="0" y="0" width="${w}" height="${h}" fill="#c9a26b" opacity=".9"/><rect x="0" y="0" width="${w}" height="${h}" fill="url(#tg-dirt)" opacity=".5"/>
      <rect x="2" y="2" width="${w - 4}" height="${h - 4}" fill="none" stroke="${OL}" stroke-width="4" stroke-dasharray="14 10"/>
      ${cone(36, 60)}${cone(w - 36, 60)}${cone(36, h - 24)}${cone(w - 36, h - 24)}
      <g class="tg-plotbtn" data-act="open" data-i="${o.i}" style="cursor:pointer"><g class="${ok ? 'tg-bob' : ''}">
        ${rr(w / 2 - 110, h / 2 - 58, 220, 116, 18, '#fff8ec')}
        ${txt(w / 2, h / 2 - 22, `🚧 ${def.name}`, 20, '#2a2040')}
        ${rr(w / 2 - 96, h / 2 - 6, 192, 46, 14, ok ? '#3ccf4e' : '#a8a3b8')}
        <text id="tg-plotc" x="${w / 2 - 10}" y="${h / 2 + 24}" font-size="19" fill="#fff" text-anchor="middle" font-family="Lilita One, sans-serif" stroke="${OL}" stroke-width="3" paint-order="stroke">Ouvrir · ${esc(cost)}</text>
        <g id="tg-plotcoin" transform="translate(${Math.round(w / 2 - 10 + textW(`Ouvrir · ${cost}`, 19) / 2 + 13)} ${h / 2 + 17})">${coin(0, 0, 9)}</g>
      </g></g>`;
  }

  // Motifs de sol (définis une fois)
  const DEFS = `<defs>
    <pattern id="tg-wood" width="60" height="22" patternUnits="userSpaceOnUse"><rect width="60" height="22" fill="none"/><path d="M0 21 H60 M30 0 V11 M0 11 H60 M12 11 V22" stroke="#000" stroke-opacity=".10" stroke-width="2"/></pattern>
    <pattern id="tg-tiles" width="34" height="34" patternUnits="userSpaceOnUse"><path d="M0 33 H34 M33 0 V34" stroke="#000" stroke-opacity=".10" stroke-width="2"/></pattern>
    <pattern id="tg-carpet" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.6" fill="#000" fill-opacity=".10"/><circle cx="12" cy="12" r="1.6" fill="#000" fill-opacity=".10"/></pattern>
    <pattern id="tg-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M0 39 H40 M39 0 V40" stroke="#fff" stroke-opacity=".08" stroke-width="2"/></pattern>
    <pattern id="tg-dirt" width="30" height="30" patternUnits="userSpaceOnUse"><circle cx="6" cy="8" r="2.5" fill="#8b6b3d"/><circle cx="20" cy="22" r="3" fill="#8b6b3d"/><circle cx="24" cy="6" r="1.5" fill="#8b6b3d"/></pattern>
    <pattern id="tg-lawn" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M8 12 l3 -6 l3 6 M30 34 l3 -6 l3 6 M36 10 l2 -5 l2 5" stroke="#2f7d32" stroke-opacity=".35" stroke-width="2" fill="none"/></pattern>
    <pattern id="tg-corr" width="44" height="44" patternUnits="userSpaceOnUse"><path d="M0 43 H44 M43 0 V44" stroke="#000" stroke-opacity=".08" stroke-width="2"/></pattern>
  </defs>`;


  // ── Icônes maison (cartoon, contour épais) : remplacent les emojis de l'interface ──────
  const S = (body, vb = 48) => `<svg class="tg-svgi" viewBox="0 0 ${vb} ${vb}" aria-hidden="true">${body}</svg>`;
  const o = `stroke="${OL}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
  const ICONS = {
    pack: S(`<rect x="14" y="5" width="26" height="36" rx="5" fill="#a855f7" ${o} transform="rotate(12 27 23)"/><rect x="8" y="8" width="26" height="36" rx="5" fill="#ffd23f" ${o}/><path d="M12 14 H30" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/><text x="21" y="33" text-anchor="middle" font-size="12" font-family="Lilita One,sans-serif" fill="${OL}">PRO</text>`),
    event: S(`<circle cx="24" cy="26" r="17" fill="#fff" ${o}/><path d="M24 26 V15 M24 26 L31 30" stroke="${OL}" stroke-width="3.5" stroke-linecap="round"/><path d="M19 4 H29 M24 4 V9" stroke="${OL}" stroke-width="3" stroke-linecap="round"/><path d="M34 6 C40 9 44 16 43 22 C39 18 37 14 34 6Z" fill="#ff5a36" ${o}/>`),
    market: S(`<path d="M9 9 H28 a3 3 0 0 1 3 3 V40 a3 3 0 0 1 -3 3 H9 a3 3 0 0 1 -3 -3 V12 a3 3 0 0 1 3 -3Z" fill="#ffc93c" ${o}/><text x="18" y="22" text-anchor="middle" font-size="11" font-family="Lilita One, sans-serif" fill="${OL}">99</text><circle cx="18" cy="31" r="5" fill="#fff" ${o}/><path d="M24 15 H39 a3 3 0 0 1 3 3 V38 a3 3 0 0 1 -3 3 H32" fill="#38d3f5" ${o}/><path d="M37 22 v12 M34 25 h4.5 a2 2 0 0 1 0 4 h-3 a2 2 0 0 0 0 4 h4.5" fill="none" stroke="${OL}" stroke-width="2.4" stroke-linecap="round"/>`),
    coin: S(`<circle cx="24" cy="24" r="19" fill="#ffc93c" ${o}/><circle cx="24" cy="24" r="13" fill="#ffe27a" stroke="#e0a100" stroke-width="2.5"/><path d="M24 15 l3 6.2 6.8 .8 -5 4.6 1.4 6.7 -6.2 -3.5 -6.2 3.5 1.4 -6.7 -5 -4.6 6.8 -.8z" fill="#f59e0b"/><path d="M12 17 a14 14 0 0 1 8 -7" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>`),
    gem: S(`<path d="M10 18 L17 8 H31 L38 18 L24 41 Z" fill="#38d3f5" ${o}/><path d="M10 18 H38 M17 8 L21 18 L24 41 M31 8 L27 18 L24 41" fill="none" stroke="${OL}" stroke-width="2.2"/><path d="M17 8 L21 18 H10 Z" fill="#a5f3fc"/><path d="M21 18 H27 L24 41Z" fill="#67e8f9"/>`),
    pr: S(`<path d="M14 8 H34 V18 a10 10 0 0 1 -20 0 Z" fill="#ffc93c" ${o}/><path d="M14 11 H8 a6 7 0 0 0 8 11 M34 11 H40 a6 7 0 0 1 -8 11" fill="none" ${o}/><rect x="21" y="27" width="6" height="7" fill="#f59e0b" ${o}/><rect x="14" y="34" width="20" height="7" rx="2" fill="#7c4a1e" ${o}/><text x="24" y="21" text-anchor="middle" font-size="9" font-family="Lilita One,sans-serif" fill="${OL}">PR</text>`),
    usd: S(`<rect x="5" y="13" width="38" height="22" rx="4" fill="#4ade80" ${o}/><rect x="10" y="17" width="28" height="14" rx="3" fill="#bbf7d0" stroke="#16a34a" stroke-width="2"/><text x="24" y="29" text-anchor="middle" font-size="13" font-family="Lilita One,sans-serif" fill="#166534">$</text>`),
    ticket: S(`<path d="M6 14 H42 V20 a4 4 0 0 0 0 8 V34 H6 V28 a4 4 0 0 0 0 -8 Z" fill="#ff9f1c" ${o}/><path d="M30 15 V33" stroke="${OL}" stroke-width="2" stroke-dasharray="3 3"/><path d="M18 18 l2 4 4.4 .6 -3.2 3 .8 4.4 -4 -2.2 -4 2.2 .8 -4.4 -3.2 -3 4.4 -.6z" fill="#fff"/>`),
    hype: S(`<circle cx="24" cy="24" r="20" fill="#ffedd5" ${o}/><path d="M27 6 L13 27 H23 L20 42 L35 20 H25 Z" fill="#ffb020" ${o}/>`),
    boost: S(`<circle cx="24" cy="24" r="20" fill="#ffe4e6" ${o}/><path d="M24 7 C32 12 34 22 30 31 H18 C14 22 16 12 24 7Z" fill="#f8fafc" ${o}/><circle cx="24" cy="19" r="4" fill="#38bdf8" stroke="${OL}" stroke-width="2.5"/><path d="M18 26 L12 32 L17 33 M30 26 L36 32 L31 33" fill="#ef4444" ${o}/><path d="M20 32 Q24 42 28 32" fill="#ff9f1c" ${o}/>`),
    chest: S(`<path d="M7 20 Q7 9 24 9 Q41 9 41 20 Z" fill="#b45309" ${o}/><rect x="7" y="20" width="34" height="19" rx="3" fill="#d97706" ${o}/><path d="M7 26 H41" stroke="${OL}" stroke-width="2.5"/><rect x="20" y="22" width="8" height="9" rx="2" fill="#ffd23f" ${o}/><path d="M14 9.6 V39 M34 9.6 V39" stroke="#fbbf24" stroke-width="3"/>`),
    team: S(`<circle cx="17" cy="17" r="7" fill="#f1c7a5" ${o}/><path d="M5 40 Q5 27 17 27 Q29 27 29 40 Z" fill="#6d4aff" ${o}/><circle cx="32" cy="15" r="7" fill="#e0ac85" ${o}/><path d="M22 38 Q22 25 32 25 Q43 25 43 38 Z" fill="#21d4c6" ${o}/>`),
    missions: S(`<circle cx="24" cy="24" r="19" fill="#fff" ${o}/><circle cx="24" cy="24" r="12" fill="#ef4444" ${o}/><circle cx="24" cy="24" r="5" fill="#fff" ${o}/><path d="M24 24 L40 8 M34 8 H40 V14" fill="none" stroke="${OL}" stroke-width="3.5" stroke-linecap="round"/>`),
    defis: S(`<rect x="9" y="7" width="30" height="36" rx="4" fill="#fff" ${o}/><rect x="17" y="4" width="14" height="7" rx="3" fill="#6d4aff" ${o}/><path d="M15 20 l3 3 6 -6 M15 32 l3 3 6 -6" fill="none" stroke="#22c55e" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M28 20 H34 M28 32 H34" stroke="${OL}" stroke-width="3" stroke-linecap="round"/>`),
    pass: S(`<rect x="6" y="9" width="36" height="30" rx="5" fill="#8b5cf6" ${o}/><path d="M24 14 l3.2 6.6 7.2 1 -5.2 5 1.2 7.2 -6.4 -3.4 -6.4 3.4 1.2 -7.2 -5.2 -5 7.2 -1z" fill="#ffd23f" ${o}/>`),
    shop: S(`<path d="M9 16 H39 L36 42 H12 Z" fill="#ff6b8b" ${o}/><path d="M17 20 V13 a7 7 0 0 1 14 0 V20" fill="none" ${o}/><circle cx="17" cy="21" r="2" fill="${OL}"/><circle cx="31" cy="21" r="2" fill="${OL}"/>`),
    rewards: S(`<path d="M6 22 L22 6 H40 V24 L24 40 Z" fill="#ffd23f" ${o}/><circle cx="33" cy="13" r="3.5" fill="#fff" ${o}/><text x="21" y="29" text-anchor="middle" font-size="11" font-family="Lilita One,sans-serif" fill="${OL}" transform="rotate(-45 21 25)">-%</text>`),
    top: S(`<rect x="17" y="12" width="14" height="30" rx="2" fill="#ffc93c" ${o}/><rect x="4" y="22" width="13" height="20" rx="2" fill="#cbd5e1" ${o}/><rect x="31" y="28" width="13" height="14" rx="2" fill="#f59e0b" ${o}/><text x="24" y="25" text-anchor="middle" font-size="11" font-family="Lilita One,sans-serif" fill="${OL}">1</text>`),
    cup: S(`<path d="M13 7 H35 V19 a11 11 0 0 1 -22 0 Z" fill="#ffd23f" ${o}/><path d="M13 10 H6 a7 8 0 0 0 9 12 M35 10 H42 a7 8 0 0 1 -9 12" fill="none" ${o}/><rect x="20.5" y="29" width="7" height="6" fill="#f59e0b" ${o}/><rect x="13" y="35" width="22" height="7" rx="2" fill="#6d4aff" ${o}/><path d="M18 12 l2.5 3 3.5 -5 3.5 5 2.5 -3 v7 h-12z" fill="#fff" stroke="${OL}" stroke-width="2"/>`),
    move: S(`<rect x="4" y="14" width="26" height="20" rx="3" fill="#21d4c6" ${o}/><path d="M30 20 H38 L44 27 V34 H30 Z" fill="#6d4aff" ${o}/><circle cx="13" cy="37" r="5" fill="#334155" ${o}/><circle cx="36" cy="37" r="5" fill="#334155" ${o}/><path d="M9 19 H25 M9 24 H20" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`),
    star: S(`<path d="M24 5 l5.6 11.6 12.6 1.8 -9.1 8.9 2.2 12.6 -11.3 -6 -11.3 6 2.2 -12.6 -9.1 -8.9 12.6 -1.8z" fill="#ffd23f" ${o}/>`),
    lock: S(`<path d="M15 22 V15 a9 9 0 0 1 18 0 V22" fill="none" stroke="${OL}" stroke-width="10"/><path d="M15 23 V15 a9 9 0 0 1 18 0 V23" fill="none" stroke="#dbe4f0" stroke-width="4.6"/><rect x="8" y="21" width="32" height="23" rx="5" fill="#ffd23f" ${o}/><circle cx="24" cy="31" r="3.2" fill="${OL}"/><path d="M24 32 V37" stroke="${OL}" stroke-width="3" stroke-linecap="round"/>`),
    staff: S(`<circle cx="24" cy="16" r="9" fill="#f1c7a5" ${o}/><path d="M8 42 Q8 28 24 28 Q40 28 40 42 Z" fill="#fff" ${o}/><path d="M24 29 L21 42 M24 29 L27 42" stroke="#6d4aff" stroke-width="3"/><path d="M15 15 Q15 5 24 5 Q33 5 33 15" fill="none" stroke="${OL}" stroke-width="4"/><rect x="11" y="13" width="5" height="8" rx="2" fill="#334155"/><rect x="32" y="13" width="5" height="8" rx="2" fill="#334155"/>`),
    gear: S(`<path d="M24 6 l4 5 6-2 1 6 6 2 -2 6 4 5 -5 3 1 6 -6 1 -2 6 -6 -2 -5 4 -4 -5 -6 1 -1 -6 -6 -3 3 -5 -3 -6 6 -2 1 -6 6 1z" fill="#cbd5e1" ${o}/><circle cx="24" cy="25" r="7" fill="#fff" ${o}/>`),
    train: S(`<rect x="4" y="18" width="7" height="12" rx="2" fill="#475569" ${o}/><rect x="37" y="18" width="7" height="12" rx="2" fill="#475569" ${o}/><rect x="10" y="14" width="7" height="20" rx="2" fill="#ef4444" ${o}/><rect x="31" y="14" width="7" height="20" rx="2" fill="#ef4444" ${o}/><rect x="17" y="21" width="14" height="6" fill="#cbd5e1" ${o}/>`),
    chair: S(`<rect x="14" y="5" width="20" height="22" rx="6" fill="#6d4aff" ${o}/><rect x="11" y="25" width="26" height="7" rx="3" fill="#4c1d95" ${o}/><path d="M24 32 V39 M15 43 L24 39 L33 43" fill="none" ${o}/>`),
    mouse: S(`<rect x="14" y="6" width="20" height="34" rx="10" fill="#e2e8f0" ${o}/><path d="M24 6 V18 M14 18 H34" stroke="${OL}" stroke-width="2.5"/><rect x="22" y="10" width="4" height="6" rx="2" fill="#22d3ee"/>`),
    keyboard: S(`<rect x="4" y="14" width="40" height="22" rx="4" fill="#334155" ${o}/>${[0, 1, 2].map(r => [0, 1, 2, 3, 4, 5].map(c => `<rect x="${8 + c * 6}" y="${18 + r * 5.5}" width="4.4" height="3.6" rx="1" fill="${r === 2 && c > 1 && c < 4 ? '#22d3ee' : '#cbd5e1'}"/>`).join('')).join('')}`),
    headset: S(`<path d="M9 28 V22 a15 15 0 0 1 30 0 V28" fill="none" stroke="${OL}" stroke-width="5"/><rect x="5" y="24" width="10" height="16" rx="4" fill="#ef4444" ${o}/><rect x="33" y="24" width="10" height="16" rx="4" fill="#ef4444" ${o}/>`),
    screen: S(`<rect x="4" y="7" width="40" height="27" rx="3" fill="#1e293b" ${o}/><rect x="8" y="11" width="32" height="19" fill="#38bdf8"/><path d="M8 26 L18 18 L24 23 L31 15 L40 24 V30 H8Z" fill="#22c55e"/><path d="M20 34 L18 41 H30 L28 34" fill="#64748b" ${o}/>`),
    pc: S(`<rect x="12" y="4" width="24" height="40" rx="4" fill="#1f2937" ${o}/><circle cx="24" cy="16" r="6" fill="none" stroke="#a855f7" stroke-width="3"/><circle cx="24" cy="31" r="6" fill="none" stroke="#22d3ee" stroke-width="3"/>`),
    led: S(`<path d="M24 5 a12 12 0 0 1 7 22 V32 H17 V27 a12 12 0 0 1 7 -22Z" fill="#fde047" ${o}/><rect x="17" y="32" width="14" height="8" rx="2" fill="#94a3b8" ${o}/><path d="M6 14 L10 16 M42 14 L38 16 M24 1 V3" stroke="#f59e0b" stroke-width="3" stroke-linecap="round"/>`),
    mic: S(`<rect x="17" y="4" width="14" height="24" rx="7" fill="#475569" ${o}/><path d="M11 22 a13 13 0 0 0 26 0" fill="none" ${o}/><path d="M24 35 V42 M17 43 H31" ${o}/><path d="M20 10 H28 M20 15 H28 M20 20 H28" stroke="#cbd5e1" stroke-width="2"/>`),
  };
  const icon = (k, cls = '') => (ICONS[k] ? ICONS[k].replace('class="tg-svgi"', `class="tg-svgi ${cls}"`) : '');

  // Un joueur à son bureau, seul (bande des joueurs sur téléphone)
  function deskPlayer(p, outfit, neon, size = 64) {
    const L = id => (p.setup || {})[id] || 0;
    const look = { skin: p.look.skin, hair: p.look.hair, hairColor: p.look.hairColor, shirt: outfit[0], shirt2: outfit[1] || '#111827', cap: outfit[0], headset: L('headset') >= 6 ? 2 : L('headset') >= 1 ? 1 : 0, neon };
    const ct = L('chair') >= 8 ? 4 : L('chair') >= 5 ? 3 : L('chair') >= 2 ? 2 : L('chair') >= 1 ? 1 : 0;
    const ns = L('screen') >= 8 ? 3 : L('screen') >= 4 ? 2 : 1;
    let s = chairBack(0, 0, ct, outfit[1] || '#111827', outfit[0]) + seated(0, 0, look) + desk(0, 0, 112, L('pc') >= 8 ? '#2f2b45' : '#f4d7a8', L('pc') >= 8 ? '#1f1b2e' : '#d9a96a');
    if (ns >= 2) s += monitorBack(-46, -2, 34, 22, neon);
    if (ns >= 3) s += monitorBack(46, -2, 34, 22, neon);
    s += monitorBack(0, -2, 46 + L('screen') * 1.5, 28, L('led') >= 4 ? neon : '#38bdf8') + hands(0, 0, SKINS[look.skin % SKINS.length], 36);
    if (L('pc') >= 1) s += pcTower(70, 36, L('pc') >= 4 ? neon : '', L('pc') >= 7 ? '#0f172a' : '#374151');
    return `<svg viewBox="-66 -96 156 146" width="${size}" height="${Math.round(size * 0.94)}" aria-hidden="true">${s}</svg>`;
  }
  window.TycoonArt = { coin, textW, deskPlayer, ICONS, icon, worldLook, landmark, flag, landDeco, cactus, mascot, THEMES_LIST: THEMES, W, H, WALL, OL, THEMES, theme, mix, esc, SKINS, HAIRS, DEFS, portrait, worker, seated, hands, monitorBack, laptop, chairBack, plant, trophy, sofa, tripodCam, softbox, ringLight, micArm, pcTower, coffee, cone, pole, gamingRoom, plot, tree, bush, standing, rr, txt, shadow };
}());
