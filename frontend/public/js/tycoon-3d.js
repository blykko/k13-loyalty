/* K13 Tycoon : le QG en 3D low-poly (Three.js). Affiche la partie, ne décide rien (le serveur fait foi). */
import * as THREE from '/vendor/three.module.min.js';

const E = window.TycoonEngine;
const FLOOR_H = 3.1, ROOM_W = 7, ROOM_D = 4.2, SHAFT_W = 1.6;

// Couleurs de chaque salle (sol, mur, accent)
const ROOM_STYLE = {
  grind: ['#334155', '#1e293b', '#22d3ee'], clips: ['#3b0764', '#4c1d95', '#f472b6'], stream: ['#1e1b4b', '#312e81', '#a78bfa'],
  scrim: ['#14532d', '#166534', '#4ade80'], merch: ['#7c2d12', '#9a3412', '#fdba74'], spons: ['#0c4a6e', '#075985', '#38bdf8'],
  lan: ['#111827', '#1f2937', '#f43f5e'], studio: ['#064e3b', '#065f46', '#34d399'], arena: ['#422006', '#713f12', '#facc15'],
  world: ['#082f49', '#0c4a6e', '#22d3ee'],
};
const antenneStyle = i => { const h = (i * 47) % 360; return [`hsl(${h},35%,22%)`, `hsl(${h},40%,28%)`, `hsl(${(h + 40) % 360},85%,62%)`]; };
const THEMES = {
  'theme:base': { wall: '#e2e8f0', trim: '#1eaaa9', ground: '#14b8a6', sky: ['#0f172a', '#1e3a8a'] },
  'theme:bois': { wall: '#a16207', trim: '#fef3c7', ground: '#3f6212', sky: ['#1c1917', '#7c2d12'] },
  'theme:neon': { wall: '#111827', trim: '#22d3ee', ground: '#0f172a', sky: ['#020617', '#1e1b4b'] },
  'theme:cyber': { wall: '#2e1065', trim: '#ec4899', ground: '#1e1b4b', sky: ['#0b0420', '#4a044e'] },
  'theme:or': { wall: '#fef3c7', trim: '#d97706', ground: '#365314', sky: ['#1c1917', '#78350f'] },
  'theme:k13': { wall: '#0d2b26', trim: '#21d4c6', ground: '#134e4a', sky: ['#021714', '#0f766e'] },
};

const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.85, ...o });
const glow = c => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.4, flatShading: true });
const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

// Texte sur un sprite (étiquettes des salles, +pièces)
function textSprite(lines, { w = 380, h = 96, bg = 'rgba(15,23,42,.82)', scale = 1.6 } = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(scale * w / h, scale, 1); sp.renderOrder = 10;
  sp.userData.draw = (ls, color = '#fff') => {
    const g = cv.getContext('2d'); g.clearRect(0, 0, w, h);
    if (bg) { g.fillStyle = bg; const r = 18; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, r); g.fill(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    ls.forEach((l, n) => { g.font = `${n ? 600 : 800} ${n ? 26 : 32}px system-ui, sans-serif`; g.fillStyle = n ? '#9ff5ec' : color; g.fillText(l, w / 2, h / (ls.length + 1) * (n + 1) + (ls.length === 1 ? 0 : 0)); });
    tex.needsUpdate = true;
  };
  sp.userData.draw(lines);
  return sp;
}

// Un perso low-poly (tenue = couleurs du skin)
function character(colors, seed = 0) {
  const g = new THREE.Group();
  const [c1, c2] = colors;
  const skin = ['#f1c27d', '#c68642', '#8d5524', '#ffdbac', '#e0ac69'][seed % 5];
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.32, 3, 8), mat(c1)); body.position.y = 0.55; g.add(body);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 1), mat(skin)); head.position.y = 1.0; g.add(head);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(c2)); hood.position.y = 1.03; g.add(hood);
  const headset = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.03, 6, 12, Math.PI), mat('#111827')); headset.position.y = 1.02; headset.rotation.y = Math.PI / 2; g.add(headset);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.25, 2, 6), mat(c1)); arm.position.set(s * 0.25, 0.62, 0.12); arm.rotation.x = -1.1; g.add(arm);
    g.userData[s < 0 ? 'armL' : 'armR'] = arm;
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.22, 2, 6), mat('#1f2937')); leg.position.set(s * 0.1, 0.2, 0.08); leg.rotation.x = -1.3; g.add(leg);
  }
  g.userData.head = head; g.userData.body = body;
  return g;
}

// Un poste de jeu (bureau, écran, chaise)
function desk(accent) {
  const g = new THREE.Group();
  const top = box(1.1, 0.06, 0.55, mat('#0f172a')); top.position.y = 0.62; g.add(top);
  for (const x of [-0.5, 0.5]) { const leg = box(0.05, 0.6, 0.5, mat('#0f172a')); leg.position.set(x, 0.31, 0); g.add(leg); }
  const screen = box(0.7, 0.42, 0.04, glow(accent)); screen.position.set(0, 0.95, -0.18); g.add(screen);
  const stand = box(0.06, 0.2, 0.06, mat('#111827')); stand.position.set(0, 0.72, -0.18); g.add(stand);
  const chair = box(0.45, 0.08, 0.45, mat('#111827')); chair.position.set(0, 0.42, 0.5); g.add(chair);
  const back = box(0.45, 0.55, 0.07, mat(accent)); back.position.set(0, 0.72, 0.72); g.add(back);
  g.userData.screen = screen;
  return g;
}

// Décor propre à chaque salle
function roomProps(id, accent) {
  const g = new THREE.Group();
  const add = (o, x, y, z) => { o.position.set(x, y, z); g.add(o); return o; };
  if (id === 'clips') { add(box(0.05, 1.4, 0.05, mat('#111')), 2.4, 0.7, -1.2); add(new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.05, 6, 20), glow('#fff7ed')), 2.4, 1.5, -1.2); }
  if (id === 'stream') { add(box(2.4, 1.1, 0.08, glow(accent)), 1.6, 1.25, -1.95); add(box(0.25, 0.5, 0.25, mat('#111827')), 2.6, 0.9, 0); }
  if (id === 'merch') { add(box(2, 0.05, 0.05, mat('#e5e7eb')), 2, 1.5, -1.5); for (let n = 0; n < 4; n++) add(box(0.36, 0.5, 0.05, mat(['#f8fafc', '#1eaaa9', '#0f172a', '#f8fafc'][n])), 1.3 + n * 0.45, 1.18, -1.5); }
  if (id === 'spons') { add(box(1.8, 0.9, 0.05, mat('#f8fafc')), 1.8, 1.3, -1.95); add(box(1.2, 0.25, 0.06, glow(accent)), 1.8, 1.3, -1.9); }
  if (id === 'studio') add(box(3, 1.7, 0.05, mat('#16a34a')), 1.4, 1.0, -1.95);
  if (id === 'arena') { add(box(3, 0.25, 1.4, mat('#facc15')), 1.5, 0.12, -1.1); add(box(1.6, 0.8, 0.06, glow('#fde047')), 1.5, 1.4, -1.95); }
  if (id === 'world') add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), mat('#0ea5e9')), 2.3, 1.1, -0.9);
  if (id === 'lan' || id === 'scrim') for (let n = 0; n < 2; n++) { const d = desk(accent); d.position.set(1.4 + n * 1.3, 0, -0.9); d.scale.setScalar(0.8); g.add(d); }
  if (id === 'grind') { const pl = add(new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.6, 6), mat('#15803d')), 2.8, 0.45, -1.5); pl.userData.plant = true; add(box(0.3, 0.2, 0.3, mat('#92400e')), 2.8, 0.1, -1.5); }
  if (id.startsWith('antenne')) { add(new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 8), glow(accent)), 2.6, 1.3, -1.4).rotation.x = Math.PI; add(new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), glow(accent)), 2.6, 1.7, -1.4); }
  return g;
}

// Mascottes
function mascot(id) {
  const g = new THREE.Group();
  const add = (o, x, y, z) => { o.position.set(x, y, z); g.add(o); return o; };
  if (id === 'mascot:chat' || id === 'mascot:renard') {
    const c = id === 'mascot:chat' ? '#f97316' : '#ea580c';
    add(box(0.5, 0.3, 0.3, mat(c)), 0, 0.3, 0); add(box(0.28, 0.26, 0.26, mat(c)), 0.32, 0.5, 0);
    for (const z of [-0.08, 0.08]) add(new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 4), mat(c)), 0.34, 0.7, z);
    const tail = add(box(0.06, 0.06, id === 'mascot:renard' ? 0.5 : 0.35, mat(id === 'mascot:renard' ? '#fff7ed' : c)), -0.3, 0.4, 0); tail.rotation.y = Math.PI / 2; tail.rotation.x = 0.6;
    for (const [x, z] of [[-0.18, -0.1], [-0.18, 0.1], [0.18, -0.1], [0.18, 0.1]]) add(box(0.07, 0.18, 0.07, mat(c)), x, 0.09, z);
  } else if (id === 'mascot:robot') {
    add(box(0.35, 0.4, 0.3, mat('#94a3b8')), 0, 0.4, 0); add(box(0.3, 0.25, 0.28, mat('#cbd5e1')), 0, 0.75, 0);
    add(box(0.2, 0.06, 0.02, glow('#22d3ee')), 0, 0.77, 0.15); add(box(0.03, 0.2, 0.03, mat('#64748b')), 0, 0.98, 0);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), glow('#f43f5e')), 0, 1.1, 0);
  } else if (id === 'mascot:dragon') {
    add(box(0.6, 0.35, 0.35, mat('#16a34a')), 0, 0.45, 0); add(box(0.3, 0.28, 0.3, mat('#22c55e')), 0.4, 0.7, 0);
    for (const z of [-1, 1]) { const w = add(new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.6, 3), mat('#4ade80')), -0.05, 0.75, z * 0.3); w.rotation.x = z * 1.2; g.userData[z < 0 ? 'wingL' : 'wingR'] = w; }
  } else if (id === 'mascot:k13') {
    add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), mat('#21d4c6')), 0, 0.5, 0);
    for (const x of [-0.13, 0.13]) add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), mat('#ffffff')), x + 0.05, 0.6, 0.33);
  }
  return g;
}

export function createScene(container, { onPick } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, -200, 400);
  scene.add(new THREE.HemisphereLight('#e0e7ff', '#334155', 1.7));
  const sun = new THREE.DirectionalLight('#ffffff', 1.8); sun.position.set(-14, 25, 16); scene.add(sun);
  const fill = new THREE.DirectionalLight('#a5f3fc', 0.6); fill.position.set(10, 8, 20); scene.add(fill);

  let world = new THREE.Group(); scene.add(world);
  let floors = [], shaft = null, shop = null, mascotObj = null, neonMats = [], coins = [], sign = null, shapeKey = '';
  const view = { yaw: -Math.PI / 4, zoom: window.innerWidth < 600 ? 1.3 : 1.6, panY: 0, height: 6 };
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();

  function fit() {
    const w = container.clientWidth || 600, h = container.clientHeight || 500;
    renderer.setSize(w, h, false);
    const span = Math.max(12, view.height * 0.55 + 4) / view.zoom, a = w / h;
    camera.left = -span * a; camera.right = span * a; camera.top = span; camera.bottom = -span;
    camera.updateProjectionMatrix();
    placeCamera();
  }
  function placeCamera() {
    const ty = Math.min(view.height * 0.45, 5) + view.panY, r = 40;
    camera.position.set(Math.sin(view.yaw) * r, ty + 26, Math.cos(view.yaw) * r);
    camera.lookAt(0, ty, 0);
  }

  // Construit le bâtiment (seulement quand la forme change : salles, skins, QG)
  function build(s, info) {
    scene.remove(world); world = new THREE.Group(); scene.add(world);
    floors = []; neonMats = []; coins = [];
    const theme = THEMES[s.cos.eq.theme] || THEMES['theme:base'];
    const neon = (E.COS_BY_ID[s.cos.eq.neon] || E.COS_BY_ID['neon:cyan']).colors[0];
    const outfit = (E.COS_BY_ID[s.cos.eq.outfit] || E.COS_BY_ID['outfit:k13']).colors;
    const stage = E.HQ_STAGES.indexOf(E.hqStage(s.hq));
    scene.background = new THREE.Color(theme.sky[0]);
    scene.fog = new THREE.Fog(theme.sky[0], 60, 140);
    const n = s.rooms.length, totalH = (n + 1) * FLOOR_H;
    view.height = totalH + 2;

    // Sol, trottoir, arbres, lampadaires (plus de déco avec le niveau du QG)
    const ground = box(60, 0.4, 60, mat(theme.ground)); ground.position.y = -0.2; world.add(ground);
    const walk = box(ROOM_W + SHAFT_W + 6, 0.1, 3, mat('#94a3b8')); walk.position.set(0, 0.05, ROOM_D / 2 + 1.6); world.add(walk);
    const road = box(60, 0.05, 4, mat('#1f2937')); road.position.set(0, 0.03, ROOM_D / 2 + 5); world.add(road);
    for (let k = -2; k <= 2; k++) { const l = box(1.5, 0.02, 0.2, mat('#fbbf24')); l.position.set(k * 4, 0.07, ROOM_D / 2 + 5); world.add(l); }
    const trees = 4 + stage * 2;
    for (let k = 0; k < trees; k++) {
      const side = k % 2 ? 1 : -1, x = side * (ROOM_W / 2 + SHAFT_W + 2 + (k >> 1) * 2.2), z = -1 - (k % 3);
      const trunk = box(0.25, 0.8, 0.25, mat('#78350f')); trunk.position.set(x, 0.4, z); world.add(trunk);
      const top = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.8, 6), mat(k % 3 ? '#15803d' : '#166534')); top.position.set(x, 1.6, z); world.add(top);
    }
    for (const x of [-ROOM_W / 2 - 1, ROOM_W / 2 + 1]) {
      const pole = box(0.1, 2.4, 0.1, mat('#334155')); pole.position.set(x, 1.2, ROOM_D / 2 + 2.6); world.add(pole);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), glow('#fde68a')); lamp.position.set(x, 2.45, ROOM_D / 2 + 2.6); world.add(lamp);
    }

    // Rez-de-chaussée : la boutique (vitrine, auvent, comptoir, vendeur)
    shop = new THREE.Group(); shop.userData.target = 'boutique';
    const floor0 = box(ROOM_W, 0.2, ROOM_D, mat('#e5e7eb')); floor0.position.y = 0.1; shop.add(floor0);
    const back0 = box(ROOM_W, FLOOR_H, 0.15, mat(theme.wall)); back0.position.set(0, FLOOR_H / 2, -ROOM_D / 2); shop.add(back0);
    const awning = box(ROOM_W + 0.4, 0.15, 1.1, mat(theme.trim)); awning.position.set(0, FLOOR_H - 0.1, ROOM_D / 2 + 0.4); awning.rotation.x = 0.25; shop.add(awning);
    const counter = box(3, 0.9, 0.7, mat('#0f172a')); counter.position.set(0.8, 0.45, 1.2); shop.add(counter);
    const till = box(0.4, 0.3, 0.3, glow('#22d3ee')); till.position.set(1.6, 1.05, 1.2); shop.add(till);
    const shelf = box(2, 1.6, 0.4, mat('#a16207')); shelf.position.set(-2.1, 0.9, -1.7); shop.add(shelf);
    for (let k = 0; k < 6; k++) { const it = box(0.25, 0.3, 0.25, mat(['#f43f5e', '#22d3ee', '#facc15', '#a78bfa', '#4ade80', '#fb923c'][k])); it.position.set(-2.8 + (k % 3) * 0.6, 0.6 + Math.floor(k / 3) * 0.6, -1.5); shop.add(it); }
    const seller = character(outfit, 7); seller.scale.setScalar(1.35); seller.position.set(0.8, 0, 0.4); shop.add(seller); shop.userData.char = seller;
    const shopSign = textSprite(['🛒 BOUTIQUE'], { w: 320, h: 80, bg: theme.trim, scale: 0.9 }); shopSign.position.set(0, FLOOR_H + 0.35, ROOM_D / 2 + 0.6); shop.add(shopSign);
    world.add(shop);

    // Étages : une salle par étage
    s.rooms.forEach((r, i) => {
      const R = E.ROOMS[i], st = ROOM_STYLE[R.id] || antenneStyle(i);
      const g = new THREE.Group(); g.position.y = (i + 1) * FLOOR_H; g.userData.target = String(i);
      const slab = box(ROOM_W, 0.2, ROOM_D, mat(st[0])); slab.position.y = 0.1; g.add(slab);
      const back = box(ROOM_W, FLOOR_H, 0.15, mat(st[1])); back.position.set(0, FLOOR_H / 2, -ROOM_D / 2); g.add(back);
      const side = box(0.15, FLOOR_H, ROOM_D, mat(theme.wall)); side.position.set(ROOM_W / 2, FLOOR_H / 2, 0); g.add(side);
      const lip = box(ROOM_W + 0.1, 0.12, 0.12, mat(theme.trim)); lip.position.set(0, 0.2, ROOM_D / 2); g.add(lip);
      const strip = box(ROOM_W, 0.05, 0.05, glow(neon)); strip.position.set(0, FLOOR_H - 0.1, -ROOM_D / 2 + 0.12); g.add(strip); neonMats.push(strip.material);
      const lamp = new THREE.PointLight(st[2], 6, 6, 1.6); lamp.position.set(0, FLOOR_H - 0.4, 0.4); g.add(lamp);
      const d = desk(st[2]); d.position.set(0.4, 0.2, 0.1); d.scale.setScalar(1.25); g.add(d);
      const ch = character(outfit, i); ch.scale.setScalar(1.35); ch.position.set(0.4, 0.2, 0.85); ch.rotation.y = Math.PI * 0.82; g.add(ch);
      const props = roomProps(R.id, st[2]); props.position.set(-4.4, 0.2, 1.0); g.add(props);
      const label = textSprite([`${R.emoji} ${R.name}`, ''], { scale: 0.72 }); label.position.set(2.3, FLOOR_H - 0.35, ROOM_D / 2 + 0.2); g.add(label);
      const zzz = textSprite(['💤'], { w: 96, h: 96, bg: null, scale: 0.8 }); zzz.position.set(0.4, 2.3, 0.9); g.add(zzz);
      g.userData = { ...g.userData, char: ch, screen: d.userData.screen, label, zzz, i };
      world.add(g); floors.push(g);
    });

    // Toit : enseigne K13 + néons + antenne
    const roofY = (n + 1) * FLOOR_H;
    const roof = box(ROOM_W + 0.4, 0.3, ROOM_D + 0.4, mat(theme.wall)); roof.position.y = roofY + 0.15; world.add(roof);
    sign = textSprite(['K13'], { w: 256, h: 128, bg: null, scale: 2.4 }); sign.userData.draw(['K13'], neon); sign.position.set(0, roofY + 1.5, 0); world.add(sign);
    const ant = box(0.08, 2, 0.08, mat('#64748b')); ant.position.set(ROOM_W / 2 - 0.5, roofY + 1.2, -1); world.add(ant);
    const blink = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), glow('#f43f5e')); blink.position.set(ROOM_W / 2 - 0.5, roofY + 2.25, -1); world.add(blink); world.userData.blink = blink;
    for (const [x, z] of [[ROOM_W / 2 + 0.1, -ROOM_D / 2 - 0.1], [-ROOM_W / 2 - 0.1, -ROOM_D / 2 - 0.1]]) { const e = box(0.1, roofY, 0.1, glow(neon)); e.position.set(x, roofY / 2, z); world.add(e); neonMats.push(e.material); }
    const crown = box(ROOM_W + 0.5, 0.08, 0.08, glow(neon)); crown.position.set(0, roofY + 0.32, ROOM_D / 2 + 0.2); world.add(crown); neonMats.push(crown.material);

    // La régie : un ascenseur vitré sur le côté qui monte chercher la production
    shaft = new THREE.Group(); shaft.userData.target = 'regie';
    const sx = -ROOM_W / 2 - SHAFT_W / 2;
    const tube = box(SHAFT_W, roofY, ROOM_D * 0.7, new THREE.MeshStandardMaterial({ color: '#93c5fd', transparent: true, opacity: 0.18 })); tube.position.set(sx, roofY / 2, 0); shaft.add(tube);
    for (const z of [-ROOM_D * 0.35, ROOM_D * 0.35]) { const rail = box(0.08, roofY, 0.08, mat(theme.trim)); rail.position.set(sx, roofY / 2, z); shaft.add(rail); }
    const cab = box(SHAFT_W - 0.25, 1.2, ROOM_D * 0.55, mat('#f59e0b')); cab.position.set(sx, 0.7, 0); shaft.add(cab);
    const crate = box(0.6, 0.5, 0.6, mat('#78350f')); crate.position.set(0, -0.2, 0.1); cab.add(crate);
    const op = character(outfit, 3); op.scale.setScalar(0.8); op.position.set(0, -0.6, -0.4); cab.add(op);
    shaft.userData.cab = cab; shaft.userData.top = roofY - FLOOR_H + 0.7;
    const regieLabel = textSprite(['🎛️ Régie', ''], { scale: 0.72 }); regieLabel.position.set(sx, roofY + 0.9, 0); shaft.add(regieLabel); shaft.userData.label = regieLabel;
    const shopLabel = textSprite(['🛒 Boutique', ''], { scale: 0.72 }); shopLabel.position.set(2.3, FLOOR_H - 0.35, ROOM_D / 2 + 0.2); shop.add(shopLabel); shop.userData.label = shopLabel;
    const zz = textSprite(['💤'], { w: 96, h: 96, bg: null, scale: 0.8 }); zz.position.set(0.8, 1.7, 0); shop.add(zz); shop.userData.zzz = zz;
    const zzR = textSprite(['💤'], { w: 96, h: 96, bg: null, scale: 0.8 }); zzR.position.set(0, 1.2, 0.5); cab.add(zzR); shaft.userData.zzz = zzR;
    world.add(shaft);

    // Mascotte qui se balade devant le QG
    mascotObj = null;
    if (s.cos.eq.mascot && s.cos.eq.mascot !== 'mascot:none') { mascotObj = mascot(s.cos.eq.mascot); mascotObj.position.set(2, 0.1, ROOM_D / 2 + 1.6); world.add(mascotObj); }
    fit();
  }

  // ── Mise à jour à chaque image ──────────────────────────────────────────────
  let last = performance.now(), cur = null, info = null, labelTick = 0, coinTick = 0;
  function update(s, inf) {
    cur = s; info = inf;
    const key = [s.rooms.length, s.cos.eq.theme, s.cos.eq.outfit, s.cos.eq.neon, s.cos.eq.mascot, E.hqStage(s.hq).from].join('|');
    if (key !== shapeKey) { shapeKey = key; build(s, inf); }
  }
  function frame(t) {
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    if (cur) {
      const now = info.now(), mods = info.mods;
      const sec = t / 1000;
      // Persos : tapent au clavier quand ils travaillent, dorment sinon
      floors.forEach(f => {
        const p = cur.rooms[f.userData.i]; if (!p) return;
        const on = E.working(p, now), boost = p.ab > now;
        const ch = f.userData.char;
        ch.userData.armL.rotation.x = -1.1 + (on ? Math.sin(sec * (boost ? 30 : 16) + f.userData.i) * 0.25 : 0.3);
        ch.userData.armR.rotation.x = -1.1 + (on ? Math.cos(sec * (boost ? 30 : 16) + f.userData.i) * 0.25 : 0.3);
        ch.userData.head.rotation.z = on ? Math.sin(sec * 2 + f.userData.i) * 0.08 : 0.35;
        f.userData.screen.material.emissiveIntensity = on ? 1.2 + Math.sin(sec * 9 + f.userData.i) * 0.3 + (boost ? 1 : 0) : 0.15;
        f.userData.zzz.visible = !on; if (!on) f.userData.zzz.position.y = 2.3 + Math.sin(sec * 2) * 0.1;
      });
      // Ascenseur de la régie
      if (shaft) {
        const on = E.working(cur.regie, now), cab = shaft.userData.cab;
        const top = shaft.userData.top, speed = cur.regie.ab > now ? 1.4 : 0.6;
        if (on) cab.position.y = 0.7 + (Math.sin(sec * speed) * 0.5 + 0.5) * Math.max(0, top - 0.7);
        shaft.userData.zzz.visible = !on;
      }
      if (shop) {
        const on = E.working(cur.boutique, now);
        shop.userData.zzz.visible = !on;
        shop.userData.char.rotation.y = on ? Math.sin(sec * 3) * 0.6 : 0;
        // Pièces qui sortent de la boutique quand elle vend
        coinTick += dt;
        if (on && coinTick > 0.35) { coinTick = 0; spawnCoin(); }
      }
      coins = coins.filter(c => { c.position.y += dt * 1.8; c.rotation.y += dt * 6; c.userData.life -= dt; c.material.opacity = Math.min(1, c.userData.life); if (c.userData.life <= 0) { world.remove(c); return false; } return true; });
      // Néons RGB animés
      if (cur.cos.eq.neon === 'neon:rgb') { const c = new THREE.Color().setHSL((sec * 0.15) % 1, 1, 0.55); neonMats.forEach(m => { m.color.copy(c); m.emissive.copy(c); }); }
      if (world.userData.blink) world.userData.blink.material.emissiveIntensity = Math.sin(sec * 4) > 0 ? 2 : 0.2;
      if (mascotObj) {
        mascotObj.position.x = Math.sin(sec * 0.4) * 3.5; mascotObj.rotation.y = Math.cos(sec * 0.4) > 0 ? Math.PI / 2 : -Math.PI / 2;
        mascotObj.position.y = 0.1 + Math.abs(Math.sin(sec * 6)) * 0.08;
        if (mascotObj.userData.wingL) { mascotObj.userData.wingL.rotation.x = -1.2 + Math.sin(sec * 8) * 0.4; mascotObj.userData.wingR.rotation.x = 1.2 - Math.sin(sec * 8) * 0.4; }
      }
      // Étiquettes (niveau, débit) : rafraîchies 3 fois par seconde
      labelTick += dt;
      if (labelTick > 0.33) {
        labelTick = 0;
        floors.forEach(f => { const i = f.userData.i, p = cur.rooms[i]; if (!p) return; f.userData.label.userData.draw([`${E.ROOMS[i].emoji} ${E.ROOMS[i].name}`, `niv. ${p.lvl} · ${E.fmt(E.roomRate(cur, i, mods, now))}/s`]); });
        shaft?.userData.label.userData.draw(['🎛️ Régie', `niv. ${cur.regie.lvl} · ${E.fmt(E.postRate(cur, 'regie', mods, now))}/s`]);
        shop?.userData.label.userData.draw(['🛒 Boutique', `niv. ${cur.boutique.lvl} · ${E.fmt(E.postRate(cur, 'boutique', mods, now))}/s`]);
      }
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  const coinGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.05, 12);
  function spawnCoin() {
    if (coins.length > 30) return;
    const c = new THREE.Mesh(coinGeo, new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#a16207', emissiveIntensity: 0.6, transparent: true, metalness: 0.4 }));
    c.rotation.x = Math.PI / 2; c.position.set(1.6 + (Math.random() - 0.5) * 1.2, 1.3, 0.8 + Math.random() * 0.5); c.userData.life = 1.4;
    world.add(c); coins.push(c);
  }
  // +X pièces qui s'envolent (après un achat, une mission…)
  function burst(text, target = 'boutique') {
    const sp = textSprite([text], { w: 320, h: 80, bg: null, scale: 1 }); sp.userData.draw([text], '#facc15');
    const y = target === 'boutique' ? FLOOR_H : (Number(target) + 1) * FLOOR_H + 1;
    sp.position.set(0, y + 1, ROOM_D / 2 + 0.5); world.add(sp);
    const t0 = performance.now();
    const step = () => { const k = (performance.now() - t0) / 1400; sp.position.y = y + 1 + k * 1.5; sp.material.opacity = 1 - k; if (k < 1) requestAnimationFrame(step); else world.remove(sp); };
    step();
  }

  // ── Contrôles : glisser pour tourner / monter-descendre, molette ou pincer pour zoomer, clic pour choisir ──
  let drag = null, moved = 0;
  const el = renderer.domElement;
  el.style.touchAction = 'none';
  el.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; moved = 0; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag = { x: e.clientX, y: e.clientY }; moved += Math.abs(dx) + Math.abs(dy);
    view.yaw -= dx * 0.008; view.yaw = Math.max(-Math.PI / 2 - 0.25, Math.min(0.25, view.yaw));
    view.panY = Math.max(-view.height * 0.4, Math.min(view.height * 0.5, view.panY + dy * 0.03 / view.zoom));
    placeCamera();
  });
  el.addEventListener('pointerup', e => {
    if (drag && moved < 6) pick(e);
    drag = null;
  });
  el.addEventListener('wheel', e => { e.preventDefault(); view.zoom = Math.max(0.6, Math.min(2.6, view.zoom * (e.deltaY > 0 ? 0.9 : 1.1))); fit(); }, { passive: false });
  function pick(e) {
    const r = el.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects(world.children, true);
    for (const h of hits) { let o = h.object; while (o && o.userData.target === undefined) o = o.parent; if (o) { onPick?.(o.userData.target); return; } }
  }
  function focus(target) {
    if (target === 'boutique') view.panY = -view.height * 0.4;
    else if (target === 'regie') view.panY = 0;
    else view.panY = (Number(target) + 1) * FLOOR_H - view.height * 0.45;
    placeCamera();
  }

  const ro = new ResizeObserver(fit); ro.observe(container);
  let raf = requestAnimationFrame(frame);
  // Pause quand l'onglet est caché (batterie des téléphones)
  const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  document.addEventListener('visibilitychange', vis);
  return {
    update, burst, focus,
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', vis); renderer.dispose(); el.remove(); },
  };
}
