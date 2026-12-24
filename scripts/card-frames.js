// Fonds des cartes de joueurs : un dessin par rareté, enregistré en image (frontend/public/img/app/cards/*.webp).
// Avant, ce dessin (jusqu'à 60 formes) était refait dans la page pour CHAQUE carte ; maintenant le téléphone affiche une image.
// À relancer seulement si on change le design : NODE_PATH=$(npm root -g) node scripts/card-frames.js   (demande Playwright et Pillow)
'use strict';
const path = require('path'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const TIERS = {
  bronze: { label: 'BRONZE', ink: '#3b1d0c', sub: '#6b3a1c', bg: ['#f6c79b', '#c98250', '#8d4f26'], edge: ['#ffe0c2', '#a5602f', '#5c2f12'] },
  argent: { label: 'ARGENT', ink: '#1e2733', sub: '#4b5563', bg: ['#ffffff', '#cfd6df', '#8e99a8'], edge: ['#ffffff', '#9aa5b4', '#4b5563'] },
  or: { label: 'OR', ink: '#3a2a05', sub: '#6b4d0b', bg: ['#fff3b0', '#f1c232', '#b8860b'], edge: ['#fff8d6', '#d4a017', '#7a5a06'] },
  legende: { label: 'LÉGENDE', ink: '#e8fffb', sub: '#7ff5e0', bg: ['#0f2a33', '#0b1a22', '#04090d'], edge: ['#a7fff1', '#14b8a6', '#0b4f47'] },
  icone: { label: 'ICÔNE', ink: '#fff7d6', sub: '#ffd76a', bg: ['#2b4bd8', '#14257a', '#070d36'], edge: ['#fff4c2', '#e8b931', '#8a6410'] },
  coach: { label: 'COACH', ink: '#f5f0ff', sub: '#c4b5fd', bg: ['#4c1d95', '#2e1065', '#14062e'], edge: ['#efe7ff', '#a78bfa', '#5b21b6'] },
};
const SHAPE = 'M9 0 H37 L41 3.2 H59 L63 0 H91 L100 7 V118 L92 126 L62 133 L50 140 L38 133 L8 126 L0 118 V7 Z';
const INNER = 'M11.5 4 H36 L40 7 H60 L64 4 H88.5 L96 9.5 V116 L89.5 122.5 L60.5 129 L50 135 L39.5 129 L10.5 122.5 L4 116 V9.5 Z';
function frame(t, id) {
  const T = TIERS[t];
  const pat = {
    bronze: `<g opacity=".18">${Array.from({ length: 16 }, (_, k) => `<path d="M${-40 + k * 10} 140 L${20 + k * 10} 0" stroke="#fff" stroke-width="1.6"/>`).join('')}</g>`,
    argent: `<g opacity=".35">${Array.from({ length: 10 }, (_, k) => `<path d="M0 ${18 + k * 12} Q50 ${8 + k * 12} 100 ${18 + k * 12}" stroke="#fff" stroke-width=".8" fill="none"/>`).join('')}</g>`,
    or: `<g opacity=".32" transform="translate(66 38)">${Array.from({ length: 24 }, (_, k) => `<path d="M0 0 L${Math.cos(k / 24 * 6.283) * 160} ${Math.sin(k / 24 * 6.283) * 160} L${Math.cos((k + 0.45) / 24 * 6.283) * 160} ${Math.sin((k + 0.45) / 24 * 6.283) * 160} Z" fill="#fff"/>`).join('')}</g>`,
    legende: `<g opacity=".55" stroke="#2dd4bf" stroke-width=".6" fill="none">${Array.from({ length: 9 }, (_, k) => `<path d="M${5 + k * 11} 140 V${100 - (k % 3) * 14} L${12 + k * 11} ${92 - (k % 3) * 14} V${40 + (k % 4) * 8}"/><circle cx="${12 + k * 11}" cy="${40 + (k % 4) * 8}" r="1.2" fill="#5eead4"/>`).join('')}</g><radialGradient id="lg${id}" cx=".68" cy=".26" r=".7"><stop offset="0" stop-color="#2dd4bf" stop-opacity=".45"/><stop offset="1" stop-color="#2dd4bf" stop-opacity="0"/></radialGradient><rect width="100" height="140" fill="url(#lg${id})"/>`,
    icone: `<radialGradient id="ig${id}" cx=".66" cy=".28" r=".75"><stop offset="0" stop-color="#7aa2ff" stop-opacity=".85"/><stop offset=".5" stop-color="#3b5bdb" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient><rect width="100" height="140" fill="url(#ig${id})"/>
      <g fill="#fff">${Array.from({ length: 38 }, (_, k) => { const x = (k * 37.7) % 100, y = (k * 53.3) % 140, r = 0.25 + ((k * 7) % 5) * 0.12; if ((x < 36 && y > 12 && y < 68) || (y > 74 && y < 128 && x > 8 && x < 92)) return ''; /* pas d'étoile sous un texte : elle a l'air d'un accent */ return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" opacity="${0.35 + (k % 4) * 0.15}"/>`; }).join('')}</g>`,
    coach: `<g opacity=".25" stroke="#c4b5fd" stroke-width=".7" fill="none">${Array.from({ length: 7 }, (_, k) => `<circle cx="66" cy="38" r="${10 + k * 12}"/>`).join('')}</g>`,
  }[t];
  return `<svg class="kc-frame" viewBox="0 0 100 140" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="bg${id}" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${T.bg[0]}"/><stop offset=".55" stop-color="${T.bg[1]}"/><stop offset="1" stop-color="${T.bg[2]}"/></linearGradient>
      <linearGradient id="ed${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${T.edge[0]}"/><stop offset=".35" stop-color="${T.edge[1]}"/><stop offset=".6" stop-color="${T.edge[0]}"/><stop offset="1" stop-color="${T.edge[2]}"/></linearGradient>
      <clipPath id="cp${id}"><path d="${SHAPE}"/></clipPath>
    </defs>
    <g clip-path="url(#cp${id})"><rect width="100" height="140" fill="url(#bg${id})"/>${pat}
      <path d="M0 0 H100 V46 Q50 58 0 46 Z" fill="#fff" opacity="${t === 'legende' || t === 'icone' || t === 'coach' ? 0.05 : 0.14}"/></g>
    <path d="${SHAPE}" fill="none" stroke="url(#ed${id})" stroke-width="3.2"/>
    <path d="${INNER}" fill="none" stroke="url(#ed${id})" stroke-width=".7" opacity=".9"/>
  </svg>`;
}
// Dos des cartes : nuit violette, liseré or, trophée du jeu et titre (vu pendant l'ouverture des packs)
function back() {
  global.window = global.window || {}; const A = window.TycoonArt || (require('../frontend/public/js/tycoon-engine.js'), require('../frontend/public/js/tycoon-art.js'), window.TycoonArt);
  const cup = A.ICONS.cup.replace(/<svg /, '<svg x="31" y="40" width="38" height="38" ');
  const poly = (r, y = 60) => Array.from({ length: 6 }, (_, k) => `${(50 + Math.sin(k / 6 * 6.283) * r).toFixed(2)} ${(y - Math.cos(k / 6 * 6.283) * r).toFixed(2)}`).join(' L');
  return `<svg viewBox="0 0 100 140">
    <defs><linearGradient id="bb" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#5a3fd0"/><stop offset=".5" stop-color="#2c1c78"/><stop offset="1" stop-color="#120a36"/></linearGradient>
      <linearGradient id="be" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".4" stop-color="#e2a92a"/><stop offset=".7" stop-color="#fff3b0"/><stop offset="1" stop-color="#9a6a10"/></linearGradient>
      <radialGradient id="bl" cx=".5" cy=".43" r=".6"><stop offset="0" stop-color="#a98bff" stop-opacity=".85"/><stop offset="1" stop-color="#a98bff" stop-opacity="0"/></radialGradient>
      <clipPath id="bc"><path d="${SHAPE}"/></clipPath></defs>
    <g clip-path="url(#bc)"><rect width="100" height="140" fill="url(#bb)"/><rect width="100" height="140" fill="url(#bl)"/>
      <g opacity=".13" fill="#fff">${Array.from({ length: 16 }, (_, k) => { const a = k / 16 * 6.283, b = (k + 0.5) / 16 * 6.283; return `<path d="M50 60 L${50 + Math.cos(a) * 130} ${60 + Math.sin(a) * 130} L${50 + Math.cos(b) * 130} ${60 + Math.sin(b) * 130} Z"/>`; }).join('')}</g></g>
    <path d="${SHAPE}" fill="none" stroke="url(#be)" stroke-width="3.2"/><path d="${INNER}" fill="none" stroke="url(#be)" stroke-width=".9"/>
    <path d="M${poly(31)}Z" fill="#160d3f" stroke="url(#be)" stroke-width="2.4" stroke-linejoin="round"/><path d="M${poly(26.5)}Z" fill="none" stroke="#8d6bff" stroke-width=".8" opacity=".8"/>${cup}
    <g font-family="Lilita" text-anchor="middle" stroke="#120a36" stroke-width="2.4" paint-order="stroke" stroke-linejoin="round"><text x="50" y="106" font-size="9.4" letter-spacing="1.6" fill="#fff">ESPORT</text><text x="50" y="118" font-size="12" letter-spacing="1" fill="#ffd23f">TYCOON</text></g>
  </svg>`;
}
// L'image déborde de la carte (viewBox -10 -6 120 162) pour porter son ombre : le jeu n'a plus aucun filtre à calculer
const SH = { icone: 'drop-shadow(0 0 5px rgba(255,215,106,.5)) drop-shadow(0 3.5px 4px rgba(0,0,0,.42))', legende: 'drop-shadow(0 0 5px rgba(45,212,191,.5)) drop-shadow(0 3.5px 4px rgba(0,0,0,.42))' };
(async () => {
  const out = path.join(__dirname, '../frontend/public/img/app/cards'); fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 120, height: 162 }, deviceScaleFactor: 6 });
  const font = fs.readFileSync(path.join(__dirname, '../frontend/public/fonts/lilita-one.woff2')).toString('base64');
  const only = process.argv.slice(2);
  for (const t of [...Object.keys(TIERS), 'back'].filter(x => !only.length || only.includes(x))) {
    await p.setContent(`<style>@font-face{font-family:Lilita;src:url(data:font/woff2;base64,${font})}</style><body style="margin:0;background:transparent"><div style="position:absolute;left:10px;top:6px;width:100px;height:140px;filter:${SH[t] || 'drop-shadow(0 3.5px 4px rgba(0,0,0,.38))'}">${(t === 'back' ? back() : frame(t, 'x')).replace('<svg ', '<svg style="width:100px;height:140px;overflow:visible" ')}</div></body>`);
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150);
    const png = path.join(os.tmpdir(), `card-${t}.png`); await p.screenshot({ path: png, omitBackground: true });
    // <rareté>-m.webp : version légère (336 px) des petites cartes
    execFileSync('python3', ['-c', 'import sys;from PIL import Image\ni=Image.open(sys.argv[1]);i.save(sys.argv[2]+".webp","WEBP",quality=86,method=6)\nif sys.argv[3]!="back": i.resize((336,round(336*i.height/i.width)),Image.LANCZOS).save(sys.argv[2]+"-m.webp","WEBP",quality=86,method=6)', png, path.join(out, t), t]);
  }
  await b.close(); console.log(fs.readdirSync(out).map(f => `${f} ${Math.round(fs.statSync(path.join(out, f)).size / 1024)} Ko`).join(' · '));
})();
