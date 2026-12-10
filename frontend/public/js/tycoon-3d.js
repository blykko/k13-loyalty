/* K13 Tycoon : les locaux K13 en 3D (Three.js), vus en coupe comme Idle Miner.
 * Un seul canvas collé derrière une liste HTML qui défile : chaque étage du dessin est aligné sur sa ligne
 * (boutons d'achat juste à côté). La chambre du joueur change avec son setup ; chaque local se remplit
 * de mobilier et de monde quand son niveau monte. Affiche la partie, ne décide rien (le serveur fait foi). */
import * as THREE from '/vendor/three.module.min.js';

const E = window.TycoonEngine;
export const FLOOR = 3;                 // hauteur d'un étage (monde)
export const MAIN_K = 1.7;              // la chambre est plus haute
const DEPTH = 3.4, WIDTH = 16, PITCH = 0.2;

const ROOM_STYLE = {
  stream: ['#3b2a63', '#2a1f4a', '#a78bfa', '#6d28d9'], clips: ['#5b2245', '#3f1631', '#f472b6', '#be185d'],
  coaching: ['#1f4d3a', '#163a2c', '#4ade80', '#15803d'], youtube: ['#5a1f1f', '#3f1515', '#f87171', '#b91c1c'],
  merch: ['#5b3a1d', '#432a14', '#fdba74', '#c2410c'], spons: ['#1d3b5a', '#142a40', '#38bdf8', '#0369a1'],
  lan: ['#22262e', '#16191f', '#f43f5e', '#9f1239'], agence: ['#33363b', '#24262a', '#facc15', '#a16207'],
};
const THEMES = {
  'theme:base': { wall: '#d6dde6', floor: '#a47551', trim: '#1eaaa9', sky: '#1e293b' },
  'theme:bois': { wall: '#c8a27a', floor: '#7c4a21', trim: '#fef3c7', sky: '#292524' },
  'theme:neon': { wall: '#1f2433', floor: '#2b3040', trim: '#22d3ee', sky: '#020617' },
  'theme:cyber': { wall: '#2e1a4f', floor: '#231338', trim: '#ec4899', sky: '#0b0420' },
  'theme:or': { wall: '#f3e9d2', floor: '#8a6a3a', trim: '#d97706', sky: '#1c1917' },
  'theme:k13': { wall: '#123a34', floor: '#0d2b26', trim: '#21d4c6', sky: '#021714' },
};
const SKIN = ['#f1c7a3', '#d9a066', '#a86b3c', '#6b4226', '#f7d7c4', '#c68642'];
const HAIR = ['#1b1b1b', '#3b2416', '#6b4a2b', '#c9a24a', '#8a2e1f', '#2a2a2a'];

const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0.05, ...o });
const glow = (c, k = 1.5) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: k, roughness: 0.4 });
const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
const cyl = (rt, rb, h, m, seg = 14) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
const put = (parent, o, x, y, z) => { o.position.set(x, y, z); parent.add(o); return o; };

// ── Un humain assis (proportions réalistes, visage, cheveux, tenue du skin) ──────────────────
function human({ outfit = ['#1eaaa9', '#0d2b26'], seed = 0, seated = true, headset = 1 } = {}) {
  const g = new THREE.Group();
  const skin = mat(SKIN[seed % SKIN.length]), hair = mat(HAIR[(seed * 7 + 3) % HAIR.length]);
  const top = mat(outfit[0]), top2 = mat(outfit[1] || outfit[0]), jeans = mat(['#1e3a5f', '#27272a', '#3f3f46', '#1f2937'][seed % 4]), shoe = mat(['#f8fafc', '#111827', '#e11d48'][seed % 3]);
  const hipY = seated ? 0.62 : 1.0;
  // Bassin et jambes
  put(g, box(0.36, 0.2, 0.26, jeans), 0, hipY, 0);
  for (const s of [-1, 1]) {
    if (seated) {
      put(g, box(0.15, 0.15, 0.48, jeans), s * 0.1, hipY, 0.24);                 // cuisse
      put(g, box(0.13, 0.5, 0.14, jeans), s * 0.1, hipY - 0.27, 0.47);            // tibia
      put(g, box(0.14, 0.09, 0.26, shoe), s * 0.1, 0.05, 0.53);                   // chaussure
    } else {
      put(g, box(0.15, 0.85, 0.16, jeans), s * 0.1, 0.5, 0);
      put(g, box(0.14, 0.09, 0.26, shoe), s * 0.1, 0.05, 0.05);
    }
  }
  // Buste (sweat), capuche, cou, tête
  const torso = put(g, cyl(0.19, 0.17, 0.56, top, 10), 0, hipY + 0.36, 0); torso.scale.z = 0.72;
  put(g, box(0.3, 0.08, 0.2, top2), 0, hipY + 0.2, 0.08);                         // poche
  const hood = put(g, new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.05, 8, 14), top2), 0, hipY + 0.66, -0.04); hood.rotation.x = Math.PI / 2;
  put(g, cyl(0.055, 0.06, 0.1, skin, 8), 0, hipY + 0.69, 0);
  const head = new THREE.Group(); put(g, head, 0, hipY + 0.86, 0.01);
  const skull = put(head, new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), skin), 0, 0, 0); skull.scale.set(0.92, 1.08, 1);
  put(head, new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), skin), 0, -0.07, 0.06).scale.set(1.3, 0.8, 1);      // mâchoire
  for (const s of [-1, 1]) {
    put(head, new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), mat('#111827')), s * 0.045, 0.02, 0.118);           // yeux
    put(head, box(0.05, 0.012, 0.01, hair), s * 0.045, 0.06, 0.118);                                                   // sourcils
    put(head, new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), skin), s * 0.122, 0, 0);                           // oreilles
  }
  put(head, box(0.025, 0.04, 0.03, skin), 0, -0.01, 0.13);                                                             // nez
  put(head, box(0.05, 0.01, 0.01, mat('#7f1d1d')), 0, -0.06, 0.122);                                                   // bouche
  // Cheveux : 4 coupes
  const style = seed % 4;
  const cap = put(head, new THREE.Mesh(new THREE.SphereGeometry(0.138, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair), 0, 0.02, -0.005); cap.scale.set(0.95, 1.1, 1.05);
  if (style === 1) for (let k = 0; k < 6; k++) { const sp = put(head, new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 5), hair), -0.08 + k * 0.032, 0.14, 0.02 - (k % 2) * 0.03); sp.rotation.z = (k - 2.5) * 0.15; }
  if (style === 2) put(head, box(0.26, 0.26, 0.06, hair), 0, -0.05, -0.1);                                            // cheveux longs
  if (style === 3) put(head, box(0.28, 0.05, 0.3, mat(outfit[1] || '#111827')), 0, 0.12, 0.03);                      // casquette
  // Casque audio
  if (headset) {
    const band = put(head, new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 6, 16, Math.PI), mat('#0f172a')), 0, 0.03, 0); band.rotation.y = Math.PI / 2;
    for (const s of [-1, 1]) put(head, cyl(0.05, 0.05, 0.04, headset > 1 ? glow('#22d3ee', 0.8) : mat('#111827'), 12), s * 0.14, 0, 0).rotation.z = Math.PI / 2;
  }
  // Bras (épaule → coude → main sur le clavier)
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); put(g, sh, s * 0.21, hipY + 0.58, 0);
    const upper = put(sh, new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.24, 4, 8), top), 0, -0.14, 0.04); upper.rotation.x = 0.35;
    const elbow = new THREE.Group(); put(sh, elbow, 0, -0.28, 0.1);
    const fore = put(elbow, new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.22, 4, 8), top), 0, 0, 0.13); fore.rotation.x = Math.PI / 2;
    put(elbow, new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), skin), 0, 0, 0.29);
    arms.push(elbow);
  }
  g.userData = { head, arms, torso };
  return g;
}

// ── Mobilier ────────────────────────────────────────────────────────────────────
function chair(color, tier = 2) {
  const g = new THREE.Group();
  if (tier <= 0) { put(g, cyl(0.2, 0.2, 0.06, mat('#78716c')), 0, 0.5, 0); for (let k = 0; k < 3; k++) put(g, cyl(0.02, 0.02, 0.5, mat('#57534e')), Math.cos(k * 2.1) * 0.14, 0.25, Math.sin(k * 2.1) * 0.14); return g; }
  put(g, box(0.5, 0.08, 0.5, mat(color)), 0, 0.5, 0);
  put(g, box(0.5, tier >= 2 ? 0.85 : 0.55, 0.08, mat(color)), 0, tier >= 2 ? 0.95 : 0.8, -0.25);
  if (tier >= 2) put(g, box(0.36, 0.14, 0.1, mat('#111827')), 0, 1.28, -0.22);
  if (tier >= 3) { const e = glow('#22d3ee', 1); put(g, box(0.52, 0.03, 0.03, e), 0, 1.38, -0.21); }
  put(g, cyl(0.04, 0.04, 0.4, mat('#374151')), 0, 0.27, 0);
  for (let k = 0; k < 5; k++) put(g, box(0.28, 0.04, 0.05, mat('#374151')), Math.cos(k * 1.256) * 0.12, 0.06, Math.sin(k * 1.256) * 0.12).rotation.y = -k * 1.256;
  return g;
}
function desk(w = 1.6, color = '#1f2937') {
  const g = new THREE.Group();
  put(g, box(w, 0.06, 0.7, mat(color)), 0, 0.76, 0);
  for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) put(g, box(0.06, 0.74, 0.6, mat('#111827')), x, 0.38, 0);
  return g;
}
function monitor(accent, size = 1) {
  const g = new THREE.Group();
  put(g, box(0.62 * size, 0.38 * size, 0.04, mat('#0b0f19')), 0, 0.22 * size, 0);
  const screen = put(g, box(0.57 * size, 0.33 * size, 0.01, glow(accent, 1.1)), 0, 0.22 * size, 0.025);
  put(g, box(0.05, 0.18, 0.05, mat('#111827')), 0, -0.05, -0.02);
  put(g, box(0.22, 0.02, 0.14, mat('#111827')), 0, -0.13, -0.02);
  g.userData.screen = screen;
  return g;
}
function keyboard(rgb) { const g = new THREE.Group(); put(g, box(0.45, 0.03, 0.15, mat('#111827')), 0, 0, 0); if (rgb) put(g, box(0.44, 0.01, 0.13, glow('#a855f7', 0.9)), 0, 0.018, 0); put(g, box(0.07, 0.03, 0.11, mat(rgb ? '#22d3ee' : '#334155')), 0.34, 0, 0.02); return g; }
function plant() { const g = new THREE.Group(); put(g, cyl(0.16, 0.12, 0.3, mat('#b45309')), 0, 0.15, 0); for (let k = 0; k < 5; k++) { const l = put(g, new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.55, 5), mat('#16a34a')), Math.cos(k * 1.3) * 0.08, 0.5, Math.sin(k * 1.3) * 0.08); l.rotation.z = Math.cos(k) * 0.4; } return g; }
function shelf(items) { const g = new THREE.Group(); for (let k = 0; k < 3; k++) put(g, box(1.2, 0.04, 0.3, mat('#78350f')), 0, 0.4 + k * 0.45, 0); for (let k = 0; k < items; k++) put(g, box(0.18, 0.22, 0.18, mat(['#f43f5e', '#22d3ee', '#facc15', '#a78bfa', '#4ade80', '#fb923c'][k % 6])), -0.45 + (k % 5) * 0.22, 0.53 + Math.floor(k / 5) * 0.45, 0); return g; }
function trophies() { const g = new THREE.Group(); put(g, box(1.4, 0.05, 0.25, mat('#3f2d1b')), 0, 0, 0); for (let k = 0; k < 4; k++) { const c = put(g, cyl(0.07, 0.04, 0.16, glow('#facc15', 0.5)), -0.5 + k * 0.33, 0.13, 0); put(c, cyl(0.03, 0.06, 0.05, mat('#a16207')), 0, -0.1, 0); } return g; }
function sofa(color) { const g = new THREE.Group(); put(g, box(1.8, 0.4, 0.75, mat(color)), 0, 0.3, 0); put(g, box(1.8, 0.5, 0.18, mat(color)), 0, 0.65, -0.3); for (const s of [-1, 1]) put(g, box(0.18, 0.55, 0.75, mat(color)), s * 0.9, 0.4, 0); return g; }
function poster(text, bg, fg = '#fff') {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 360;
  const c = cv.getContext('2d'); c.fillStyle = bg; c.fillRect(0, 0, 256, 360);
  c.fillStyle = 'rgba(255,255,255,.12)'; for (let k = 0; k < 6; k++) c.fillRect(0, k * 60, 256, 20);
  c.fillStyle = fg; c.textAlign = 'center'; c.font = '800 84px system-ui'; c.fillText(text, 128, 205);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
}
function neonSign(text, color) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
  const c = cv.getContext('2d'); c.shadowColor = color; c.shadowBlur = 30; c.fillStyle = color; c.textAlign = 'center'; c.font = '900 120px system-ui'; c.fillText(text, 256, 125);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.56), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
}

// Une personne à son poste (bureau, écran, chaise, perso qui tape)
function station(root, x, outfit, seed, accent, { screens = 1, rgb = false, chairTier = 2, headset = 1, deskColor } = {}) {
  const g = new THREE.Group(); put(root, g, x, 0, -0.55);
  g.add(desk(1.6, deskColor));
  const mons = [];
  for (let k = 0; k < screens; k++) { const m = put(g, monitor(accent, screens > 1 ? 0.85 : 1), (k - (screens - 1) / 2) * 0.62, 0.92, -0.18); if (screens === 3) m.rotation.y = (1 - k) * 0.35; mons.push(m.userData.screen); }
  put(g, keyboard(rgb), -0.05, 0.8, 0.12);
  const ch = put(g, chair(outfit[1] || '#111827', chairTier), 0, 0, 0.95); ch.rotation.y = Math.PI;
  const p = put(g, human({ outfit, seed, headset }), 0, 0, 0.78); p.rotation.y = Math.PI;
  g.rotation.y = -2.1; // de 3/4 : le perso regarde vers la droite, on voit son visage
  return { group: g, person: p, screens: mons };
}

// ── Contenu d'un local selon son niveau (il se remplit petit à petit) ──────────────────────
function buildRoom(root, i, lvl, outfit, neon) {
  const R = E.ROOMS[i], st = ROOM_STYLE[R.id], t = E.furniture(lvl), people = [];
  const add = (o, x, y, z) => put(root, o, x, y, z);
  // Sol, mur du fond, plinthe
  add(box(WIDTH, 0.2, DEPTH, mat(st[1])), WIDTH / 2, 0.1, 0);
  add(box(WIDTH, FLOOR - 0.2, 0.12, mat(st[0])), WIDTH / 2, FLOOR / 2, -DEPTH / 2);
  add(box(WIDTH, 0.12, 0.06, mat(st[3])), WIDTH / 2, 0.26, -DEPTH / 2 + 0.08);
  if (lvl <= 0) { add(box(WIDTH, FLOOR - 0.2, 0.05, mat('#0f172a', { transparent: true, opacity: 0.6 })), WIDTH / 2, FLOOR / 2, DEPTH / 2); return people; }
  const sp = (k, x, extra) => { const s = station(root, x, outfit, i * 3 + k, st[2], extra); s.group.position.y = 0.2; people.push(s); };
  sp(0, 2.2, { screens: t >= 2 ? 2 : 1, rgb: t >= 3, chairTier: t >= 3 ? 3 : 2 });
  if (t >= 2) { add(poster(R.emoji, st[3]), 0.9, 1.9, -DEPTH / 2 + 0.08); add(new THREE.PointLight(st[2], 3, 4), 2.2, 2.4, 0.5); }
  if (t >= 3) add(box(WIDTH - 0.4, 0.05, 0.05, glow(neon, 1.6)), WIDTH / 2, FLOOR - 0.35, -DEPTH / 2 + 0.1);
  if (t >= 3) add(box(3, 0.02, 1.6, mat(st[3])), 4, 0.21, 0.6);
  if (t >= 4) sp(1, 5.2, { screens: 2, rgb: t >= 6 });
  if (t >= 5) { add(plant(), 0.5, 0.2, 0.9); add(shelf(Math.min(10, t)), 7.4, 0.2, -DEPTH / 2 + 0.25); }
  if (t >= 6) roomSpecial(root, R.id, st, t);
  if (t >= 7) sp(2, 11.2, { screens: 3, rgb: true, chairTier: 3 });
  if (t >= 8) add(sofa(st[3]), 8.6, 0.2, 0.9);
  if (t >= 9) add(trophies(), 5.2, 2.2, -DEPTH / 2 + 0.2);
  if (t >= 10) { add(box(2.2, 1.25, 0.06, mat('#0b0f19')), 13.6, 1.7, -DEPTH / 2 + 0.1); add(box(2.1, 1.15, 0.02, glow(st[2], 0.8)), 13.6, 1.7, -DEPTH / 2 + 0.14); }
  if (t >= 11) add(neonSign('K13', neon), 3, 2.35, -DEPTH / 2 + 0.1);
  if (t >= 12) add(box(WIDTH, 0.03, DEPTH, mat('#facc15', { metalness: 0.6, roughness: 0.3 })), WIDTH / 2, 0.21, 0);
  return people;
}
function roomSpecial(root, id, st, t) {
  const add = (o, x, y, z) => put(root, o, x, y, z);
  if (id === 'stream') { add(cyl(0.02, 0.02, 1.4, mat('#111827')), 9.6, 0.9, 0.4); add(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 8, 24), glow('#fff7ed', 1.2)), 9.6, 1.7, 0.4); }
  if (id === 'clips') { add(box(0.12, 0.22, 0.02, glow('#f472b6', 0.6)), 9.6, 1.5, 0.4); add(cyl(0.015, 0.015, 1.3, mat('#111')), 9.6, 0.85, 0.4); }
  if (id === 'coaching') { add(box(2.2, 1.2, 0.05, mat('#f8fafc')), 9.8, 1.7, -DEPTH / 2 + 0.1); for (let k = 0; k < 4; k++) add(box(0.5, 0.03, 0.01, mat(['#ef4444', '#3b82f6', '#22c55e', '#111827'][k])), 9.2 + (k % 2) * 0.9, 1.5 + Math.floor(k / 2) * 0.4, -DEPTH / 2 + 0.14); }
  if (id === 'youtube') { add(box(2.6, 2.2, 0.05, mat('#16a34a')), 9.9, 1.3, -DEPTH / 2 + 0.1); add(box(0.3, 0.2, 0.35, mat('#111827')), 9.9, 1.3, 0.8); }
  if (id === 'merch') { add(box(2.2, 0.05, 0.05, mat('#e5e7eb')), 9.8, 2, -0.6); for (let k = 0; k < 5; k++) add(box(0.36, 0.55, 0.05, mat(['#1eaaa9', '#0f172a', '#f8fafc', '#1eaaa9', '#0f172a'][k])), 9 + k * 0.42, 1.65, -0.6); }
  if (id === 'spons') { add(box(2, 0.06, 1, mat('#e2e8f0')), 9.8, 0.95, 0.2); add(box(1.8, 0.9, 0.04, glow('#38bdf8', 0.5)), 9.8, 1.9, -DEPTH / 2 + 0.1); }
  if (id === 'lan') for (let k = 0; k < 3; k++) add(box(0.5, 0.35, 0.04, glow('#f43f5e', 0.9)), 8.8 + k * 0.7, 1.15, -0.9);
  if (id === 'agence') { add(box(2.4, 0.06, 1.1, mat('#78350f')), 9.8, 0.95, 0.1); add(box(0.4, 0.5, 0.4, mat('#a16207')), 9.8, 1.25, 0.1); }
}

// ── La chambre du joueur : son setup ────────────────────────────────────────────
function buildBedroom(root, s, outfit, neon, theme) {
  const H = FLOOR * MAIN_K, L = n => s.setup[n] || 0;
  const add = (o, x, y, z) => put(root, o, x, y, z);
  add(box(WIDTH, 0.2, DEPTH, mat(theme.floor)), WIDTH / 2, 0.1, 0);
  add(box(WIDTH, H - 0.2, 0.12, mat(theme.wall)), WIDTH / 2, H / 2, -DEPTH / 2);
  // Fenêtre (nuit, étoiles)
  add(box(2.2, 1.5, 0.05, mat('#0b1026')), 11.5, 2.9, -DEPTH / 2 + 0.07);
  for (let k = 0; k < 8; k++) add(new THREE.Mesh(new THREE.SphereGeometry(0.02, 4, 4), glow('#fef9c3', 2)), 10.6 + (k * 37 % 18) / 10, 2.3 + (k * 53 % 12) / 10, -DEPTH / 2 + 0.11);
  add(box(2.3, 0.08, 0.1, mat('#f8fafc')), 11.5, 2.15, -DEPTH / 2 + 0.1);
  // Lit
  add(box(2.4, 0.4, 1.4, mat('#334155')), 13.9, 0.4, 0.2);
  add(box(2.3, 0.18, 1.35, mat(outfit[0])), 13.9, 0.68, 0.2);
  add(box(0.6, 0.18, 0.8, mat('#f8fafc')), 14.7, 0.82, 0.2);
  add(box(0.15, 1.1, 1.4, mat('#1f2937')), 15.15, 0.7, 0.2);
  // Posters K13
  add(poster('K13', '#0d2b26', '#21d4c6'), 8.9, 2.9, -DEPTH / 2 + 0.07);
  add(poster('GG', '#7c3aed'), 9.8, 2.7, -DEPTH / 2 + 0.07).rotation.z = 0.05;
  // Poste du joueur (au centre, de 3/4) : bureau, écrans, PC, clavier, souris, micro selon le setup
  const desk0 = new THREE.Group(); put(root, desk0, 7.2, 0.2, -0.2); desk0.rotation.y = -2.1;
  const dw = 1.8 + Math.min(1.2, L('screen') * 0.12);
  desk0.add(desk(dw, L('pc') >= 8 ? '#0f172a' : '#3f3f46'));
  const nScreens = L('screen') >= 8 ? 3 : L('screen') >= 4 ? 2 : 1, size = 0.8 + L('screen') * 0.05;
  const screens = [];
  for (let k = 0; k < nScreens; k++) { const m = put(desk0, monitor('#38bdf8', size), (k - (nScreens - 1) / 2) * 0.66 * size, 0.92, -0.18); if (nScreens === 3) m.rotation.y = (1 - k) * 0.3; screens.push(m.userData.screen); }
  if (L('pc') <= 1) put(desk0, box(0.45, 0.03, 0.32, mat('#94a3b8')), -dw / 2 + 0.35, 0.8, 0);
  else { const tall = L('pc') >= 7 ? 0.8 : 0.6; put(desk0, box(0.32, tall, 0.6, mat('#111827')), dw / 2 + 0.25, tall / 2, 0); if (L('pc') >= 4) put(desk0, box(0.02, tall - 0.1, 0.5, glow(neon, 0.9)), dw / 2 + 0.08, tall / 2, 0); }
  put(desk0, keyboard(L('keyboard') >= 4), -0.05, 0.8, 0.12);
  put(desk0, box(0.09, 0.03, 0.13, L('mouse') >= 4 ? glow('#22d3ee', 0.6) : mat('#1f2937')), 0.5, 0.8, 0.12);
  if (L('mouse') >= 2) put(desk0, box(0.5, 0.01, 0.38, mat('#0f172a')), 0.5, 0.78, 0.12);
  if (L('mic') >= 3) { put(desk0, cyl(0.015, 0.015, 0.5, mat('#111')), -0.7, 1.05, 0).rotation.z = 0.5; put(desk0, cyl(0.05, 0.05, 0.16, mat('#334155')), -0.85, 1.28, 0.1); }
  else if (L('mic') >= 1) put(desk0, cyl(0.04, 0.05, 0.2, mat('#334155')), -0.6, 0.88, 0);
  if (L('mic') >= 5) put(desk0, box(0.1, 0.06, 0.05, mat('#111827')), 0, 1.4 + size * 0.1, -0.18);
  if (L('mic') >= 8) { add(cyl(0.02, 0.02, 1.6, mat('#111827')), 9.6, 1.0, 0.6); add(box(0.5, 0.35, 0.05, glow('#fff7ed', 1.1)), 9.6, 1.85, 0.6).rotation.y = -0.6; }
  // Ambiance : lampe → bandeau LED → RGB → néon K13
  if (L('led') >= 1) add(new THREE.PointLight('#fde68a', 2.5, 5), 2, 3.5, 0.5);
  if (L('led') >= 3) add(box(WIDTH - 0.5, 0.05, 0.05, glow(neon, 1.6)), WIDTH / 2, H - 0.4, -DEPTH / 2 + 0.1);
  if (L('led') >= 3) add(new THREE.PointLight(neon, 3, 6), 6, H - 0.8, 0);
  if (L('led') >= 9) add(neonSign('K13', neon), 4.2, H - 1.1, -DEPTH / 2 + 0.1);
  // Plante, étagère, trophées selon les victoires
  add(plant(), 0.6, 0.2, -0.9);
  if ((s.stats.wins || 0) > 0) add(trophies(), 5.6, 2.9, -DEPTH / 2 + 0.2);
  // Le joueur sur sa chaise (même repère que le bureau)
  const chairTier = L('chair') >= 8 ? 4 : L('chair') >= 5 ? 3 : L('chair') >= 2 ? 2 : L('chair') >= 1 ? 1 : 0;
  const ch = put(desk0, chair(outfit[1] || '#111827', chairTier), 0, 0, 0.95); ch.rotation.y = Math.PI;
  const p = put(desk0, human({ outfit, seed: 11, headset: L('headset') >= 6 ? 2 : L('headset') >= 1 ? 1 : 0 }), 0, 0, 0.78); p.rotation.y = Math.PI;
  return [{ person: p, screens, chair: ch, main: true }];
}

// Mascotte (se balade dans la chambre)
function mascot(id) {
  const g = new THREE.Group();
  const add = (o, x, y, z) => put(g, o, x, y, z);
  if (id === 'mascot:chat' || id === 'mascot:renard') {
    const c = id === 'mascot:chat' ? '#f97316' : '#ea580c';
    add(box(0.45, 0.25, 0.22, mat(c)), 0, 0.25, 0); add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mat(c)), 0.27, 0.42, 0);
    for (const z of [-0.06, 0.06]) add(new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 4), mat(c)), 0.29, 0.56, z);
    add(box(0.05, 0.05, id === 'mascot:renard' ? 0.4 : 0.3, mat(id === 'mascot:renard' ? '#fff7ed' : c)), -0.3, 0.35, 0).rotation.y = Math.PI / 2;
    for (const [x, z] of [[-0.15, -0.07], [-0.15, 0.07], [0.15, -0.07], [0.15, 0.07]]) add(box(0.06, 0.15, 0.06, mat(c)), x, 0.08, z);
  } else if (id === 'mascot:robot') {
    add(box(0.3, 0.35, 0.25, mat('#94a3b8')), 0, 0.35, 0); add(box(0.26, 0.22, 0.24, mat('#cbd5e1')), 0, 0.65, 0); add(box(0.18, 0.05, 0.02, glow('#22d3ee')), 0, 0.67, 0.13);
  } else if (id === 'mascot:dragon') {
    add(box(0.5, 0.3, 0.3, mat('#16a34a')), 0, 0.4, 0); add(box(0.26, 0.24, 0.26, mat('#22c55e')), 0.34, 0.6, 0);
    for (const z of [-1, 1]) { const w = add(new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.5, 3), mat('#4ade80')), -0.05, 0.65, z * 0.25); w.rotation.x = z * 1.2; g.userData[z < 0 ? 'wingL' : 'wingR'] = w; }
  } else if (id === 'mascot:k13') {
    add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), mat('#21d4c6')), 0, 0.4, 0);
    for (const x of [-0.1, 0.1]) add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), mat('#fff')), x + 0.05, 0.48, 0.25);
  }
  return g;
}

// ── La scène ─────────────────────────────────────────────────────────────────────
export function createScene(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 200);
  camera.rotation.order = 'YXZ'; camera.rotation.set(-PITCH, 0, 0);
  scene.add(new THREE.HemisphereLight('#f1f5f9', '#475569', 1.6));
  const sun = new THREE.DirectionalLight('#ffffff', 1.6); sun.position.set(-6, 10, 12); scene.add(sun);
  const fill = new THREE.DirectionalLight('#c7d2fe', 0.5); fill.position.set(8, 4, 10); scene.add(fill);

  let world = new THREE.Group(); scene.add(world);
  const rowsGroups = new Map(); // clé → groupe d'un étage
  let rows = [], layout = { rowPx: 170, headPx: 80, mainPx: 289 }, scroll = 0, size = { w: 1, h: 1 }, mascotObj = null, rgbMats = [];

  // Position monde (haut de l'étage) de la ligne n (0 = chambre)
  const rowTop = n => (n === 0 ? 0 : -FLOOR * MAIN_K - (n - 1) * FLOOR);
  function setLayout(l) { Object.assign(layout, l); place(); }
  function place() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    if (w !== size.w || h !== size.h) { size = { w, h }; renderer.setSize(w, h, false); }
    const ppu = layout.rowPx / (FLOOR * Math.cos(PITCH));
    camera.left = -w / 2 / ppu; camera.right = w / 2 / ppu; camera.top = h / 2 / ppu; camera.bottom = -h / 2 / ppu;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const right = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, 1, 0).applyEuler(camera.rotation), fwd = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
    // Le coin haut-gauche avant de la chambre arrive à (x = 0 px, y = headPx − défilement)
    const P0 = new THREE.Vector3(-0.6, 0, DEPTH / 2);
    const v = (h / 2 - (layout.headPx - scroll)) / ppu, u = -w / 2 / ppu;
    camera.position.copy(P0).addScaledVector(right, -u).addScaledVector(up, -v).addScaledVector(fwd, -50);
  }
  function setScroll(y) { scroll = y; place(); }

  // Construit/actualise les étages (seulement ceux qui ont changé)
  function update(s, info) {
    const theme = THEMES[s.cos.eq.theme] || THEMES['theme:base'];
    const neon = (E.COS_BY_ID[s.cos.eq.neon] || E.COS_BY_ID['neon:cyan']).colors[0];
    const outfit = (E.COS_BY_ID[s.cos.eq.outfit] || E.COS_BY_ID['outfit:k13']).colors;
    scene.background = new THREE.Color(theme.sky);
    const wanted = [];
    wanted.push({ key: `main|${JSON.stringify(s.setup)}|${s.cos.eq.outfit}|${s.cos.eq.theme}|${s.cos.eq.neon}|${(s.stats.wins || 0) > 0}`, n: 0, build: g => buildBedroom(g, s, outfit, neon, theme) });
    const shown = Math.min(E.ROOMS.length, s.rooms.filter(r => r.lvl > 0).length + 1);
    for (let i = 0; i < shown; i++) {
      const lvl = s.rooms[i].lvl;
      wanted.push({ key: `room${i}|${E.furniture(lvl)}|${lvl > 0}|${s.cos.eq.outfit}|${s.cos.eq.neon}`, n: i + 1, build: g => buildRoom(g, i, lvl, outfit, neon) });
    }
    const keep = new Set();
    rows = wanted.map(wnt => {
      keep.add(wnt.key);
      let r = rowsGroups.get(wnt.key);
      if (!r) {
        const g = new THREE.Group(); g.position.y = rowTop(wnt.n) - (wnt.n === 0 ? FLOOR * MAIN_K : FLOOR);
        const people = wnt.build(g) || [];
        // Cloison de droite et plafond (le sol de l'étage du dessus)
        put(g, box(0.2, wnt.n === 0 ? FLOOR * MAIN_K : FLOOR, DEPTH, mat(theme.wall)), WIDTH + 0.1, (wnt.n === 0 ? FLOOR * MAIN_K : FLOOR) / 2, 0);
        r = { group: g, people, n: wnt.n, key: wnt.key };
        rowsGroups.set(wnt.key, r); world.add(g);
      }
      return r;
    });
    for (const [k, r] of rowsGroups) if (!keep.has(k)) { world.remove(r.group); r.group.traverse(o => { o.geometry?.dispose(); }); rowsGroups.delete(k); }
    // Façade du haut : toit et enseigne K13
    if (!world.userData.roof || world.userData.roofKey !== `${s.cos.eq.theme}|${neon}`) {
      if (world.userData.roof) world.remove(world.userData.roof);
      const roof = new THREE.Group();
      put(roof, box(WIDTH + 1.2, 0.35, DEPTH + 0.4, mat(theme.trim)), WIDTH / 2, 0.18, 0);
      const sign = put(roof, neonSign('K13 ESPORT', neon), 3.2, 0.95, DEPTH / 2 - 0.3); sign.scale.setScalar(1.3);
      world.add(roof); world.userData.roof = roof; world.userData.roofKey = `${s.cos.eq.theme}|${neon}`;
    }
    // Mascotte dans la chambre
    const mKey = s.cos.eq.mascot;
    if (world.userData.mascotKey !== mKey) {
      if (mascotObj) world.remove(mascotObj);
      mascotObj = mKey && mKey !== 'mascot:none' ? mascot(mKey) : null;
      if (mascotObj) { mascotObj.position.set(7, -FLOOR * MAIN_K + 0.2, 0.8); world.add(mascotObj); }
      world.userData.mascotKey = mKey;
    }
    rgbMats = s.cos.eq.neon === 'neon:rgb' ? [] : null;
    if (rgbMats) world.traverse(o => { if (o.material?.emissive && o.material.color.getHexString() === 'ff0000') rgbMats.push(o.material); });
    state = s; infoRef = info;
  }

  let state = null, infoRef = null, raf = 0, last = performance.now();
  function frame(t) {
    const sec = t / 1000;
    last = t;
    if (state) {
      const now = infoRef.now();
      for (const r of rows) {
        const p = r.n === 0 ? null : state.rooms[r.n - 1];
        const on = r.n === 0 ? true : !!p && E.working(p, now);
        const fast = p && p.ab > now;
        for (const st of r.people) {
          const a = st.person.userData;
          a.arms.forEach((e, k) => { e.rotation.x = on ? Math.sin(sec * (fast ? 28 : 15) + k * 1.7 + r.n) * 0.12 : 0.5; });
          a.head.rotation.x = on ? Math.sin(sec * 1.3 + r.n) * 0.05 : 0.45;
          a.head.rotation.y = on ? Math.sin(sec * 0.7 + r.n * 2) * 0.12 : 0;
          for (const sc of st.screens) sc.material.emissiveIntensity = on ? 1 + Math.sin(sec * 7 + r.n) * 0.15 + (fast ? 0.8 : 0) : 0.08;
        }
      }
      if (mascotObj) {
        mascotObj.position.x = 7 + Math.sin(sec * 0.35) * 2.2; mascotObj.rotation.y = Math.cos(sec * 0.35) > 0 ? Math.PI / 2 : -Math.PI / 2;
        mascotObj.position.y = -FLOOR * MAIN_K + 0.2 + Math.abs(Math.sin(sec * 5)) * 0.05;
        if (mascotObj.userData.wingL) { mascotObj.userData.wingL.rotation.x = -1.2 + Math.sin(sec * 8) * 0.4; mascotObj.userData.wingR.rotation.x = 1.2 - Math.sin(sec * 8) * 0.4; }
      }
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  const ro = new ResizeObserver(place); ro.observe(container);
  raf = requestAnimationFrame(frame);
  const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) raf = requestAnimationFrame(frame); };
  document.addEventListener('visibilitychange', vis);
  return { update, setScroll, setLayout, destroy() { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis); renderer.dispose(); renderer.domElement.remove(); } };
}
