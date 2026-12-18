/* K13 Tycoon — cartes de joueurs (designs originaux K13) et drapeaux en SVG.
 * K13Cards.card(c, opts) renvoie le HTML d'une carte. Cinq designs selon la note (bronze, argent, or, légende,
 * icône) plus une variante coach. Les reflets « holo » suivent le doigt ou la souris (K13Cards.tilt).
 * Les drapeaux sont dessinés (les emojis drapeaux ne s'affichent pas sous Windows). */
(function () {
  'use strict';
  const E = window.TycoonEngine;
  const A = window.TycoonArt;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ── Drapeaux (viewBox 30×20) ─────────────────────────────────────────────────
  const V3 = (a, b, c) => `<rect width="10" height="20" fill="${a}"/><rect x="10" width="10" height="20" fill="${b}"/><rect x="20" width="10" height="20" fill="${c}"/>`;
  const H3 = (a, b, c, h = [6.67, 6.67, 6.66]) => `<rect width="30" height="${h[0]}" fill="${a}"/><rect y="${h[0]}" width="30" height="${h[1]}" fill="${b}"/><rect y="${h[0] + h[1]}" width="30" height="${h[2]}" fill="${c}"/>`;
  const FLAGS = {
    fr: V3('#0055a4', '#fff', '#ef4135'),
    be: V3('#000', '#fdda24', '#ef3340'),
    it: V3('#009246', '#fff', '#ce2b37'),
    es: H3('#aa151b', '#f1bf00', '#aa151b', [5, 10, 5]),
    de: H3('#000', '#dd0000', '#ffce00'),
    nl: H3('#ae1c28', '#fff', '#21468b'),
    pl: '<rect width="30" height="10" fill="#fff"/><rect y="10" width="30" height="10" fill="#dc143c"/>',
    ch: '<rect width="30" height="20" fill="#d52b1e"/><rect x="13" y="4" width="4" height="12" fill="#fff"/><rect x="9" y="8" width="12" height="4" fill="#fff"/>',
    se: '<rect width="30" height="20" fill="#006aa7"/><rect x="9" width="4" height="20" fill="#fecc00"/><rect y="8" width="30" height="4" fill="#fecc00"/>',
    pt: '<rect width="30" height="20" fill="#da291c"/><rect width="12" height="20" fill="#046a38"/><circle cx="12" cy="10" r="4" fill="#ffe100" stroke="#da291c" stroke-width=".6"/>',
    ma: '<rect width="30" height="20" fill="#c1272d"/><path d="M15 5.2 L16.4 9.6 L21 9.6 L17.3 12.3 L18.7 16.7 L15 14 L11.3 16.7 L12.7 12.3 L9 9.6 L13.6 9.6 Z" fill="none" stroke="#006233" stroke-width="1.1"/>',
    br: '<rect width="30" height="20" fill="#009c3b"/><path d="M15 2.5 L27.5 10 L15 17.5 L2.5 10 Z" fill="#ffdf00"/><circle cx="15" cy="10" r="4.4" fill="#002776"/><path d="M10.8 9.2 Q15 8 19.2 10.6" stroke="#fff" stroke-width=".7" fill="none"/>',
    gb: '<rect width="30" height="20" fill="#012169"/><path d="M0 0 L30 20 M30 0 L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0 L30 20 M30 0 L0 20" stroke="#c8102e" stroke-width="1.4"/><path d="M15 0 V20 M0 10 H30" stroke="#fff" stroke-width="6"/><path d="M15 0 V20 M0 10 H30" stroke="#c8102e" stroke-width="3.4"/>',
    us: '<rect width="30" height="20" fill="#fff"/>' + [0, 2, 4, 6, 8, 10, 12].map(k => `<rect y="${k * 1.54}" width="30" height="1.54" fill="#b22234"/>`).join('') + '<rect width="13" height="10.8" fill="#3c3b6e"/>',
    jp: '<rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="5.6" fill="#bc002d"/>',
    kr: '<rect width="30" height="20" fill="#fff"/><path d="M10 10 A5 5 0 0 1 20 10 Z" fill="#cd2e3a"/><path d="M10 10 A5 5 0 0 0 20 10 Z" fill="#0047a0"/><g stroke="#000" stroke-width=".9"><path d="M4 4 L7 6.5 M4.8 3 L7.8 5.5 M3.2 5 L6.2 7.5"/><path d="M26 4 L23 6.5 M25.2 3 L22.2 5.5 M26.8 5 L23.8 7.5"/><path d="M4 16 L7 13.5 M4.8 17 L7.8 14.5 M3.2 15 L6.2 12.5"/><path d="M26 16 L23 13.5 M25.2 17 L22.2 14.5 M26.8 15 L23.8 12.5"/></g>',
    ca: '<rect width="30" height="20" fill="#fff"/><rect width="7.5" height="20" fill="#d80621"/><rect x="22.5" width="7.5" height="20" fill="#d80621"/><path d="M15 4 L16.1 6.4 L17.6 5.8 L17 9.4 L19 7.9 L19.6 9.2 L21.4 8.8 L20.6 11 L21.6 11.6 L17.8 14.2 L18.2 15.4 L15.4 15 L15.4 17.4 L14.6 17.4 L14.6 15 L11.8 15.4 L12.2 14.2 L8.4 11.6 L9.4 11 L8.6 8.8 L10.4 9.2 L11 7.9 L13 9.4 L12.4 5.8 L13.9 6.4 Z" fill="#d80621"/>',
    cn: '<rect width="30" height="20" fill="#ee1c25"/><path d="M5.00 2.00 L5.71 4.03 L7.85 4.07 L6.14 5.37 L6.76 7.43 L5.00 6.20 L3.24 7.43 L3.86 5.37 L2.15 4.07 L4.29 4.03 Z" fill="#ffff00"/><path d="M10.00 1.00 L10.24 1.68 L10.95 1.69 L10.38 2.12 L10.59 2.81 L10.00 2.40 L9.41 2.81 L9.62 2.12 L9.05 1.69 L9.76 1.68 Z" fill="#ffff00"/><path d="M12.00 3.00 L12.24 3.68 L12.95 3.69 L12.38 4.12 L12.59 4.81 L12.00 4.40 L11.41 4.81 L11.62 4.12 L11.05 3.69 L11.76 3.68 Z" fill="#ffff00"/><path d="M12.00 6.00 L12.24 6.68 L12.95 6.69 L12.38 7.12 L12.59 7.81 L12.00 7.40 L11.41 7.81 L11.62 7.12 L11.05 6.69 L11.76 6.68 Z" fill="#ffff00"/><path d="M10.00 8.00 L10.24 8.68 L10.95 8.69 L10.38 9.12 L10.59 9.81 L10.00 9.40 L9.41 9.81 L9.62 9.12 L9.05 8.69 L9.76 8.68 Z" fill="#ffff00"/>',
    dk: '<rect width="30" height="20" fill="#c8102e"/><rect x="9" width="3.4" height="20" fill="#fff"/><rect y="8.3" width="30" height="3.4" fill="#fff"/>',
    no: '<rect width="30" height="20" fill="#ba0c2f"/><rect x="8" width="5" height="20" fill="#fff"/><rect y="7.5" width="30" height="5" fill="#fff"/><rect x="9.25" width="2.5" height="20" fill="#00205b"/><rect y="8.75" width="30" height="2.5" fill="#00205b"/>',
    gr: '<rect width="30" height="20" fill="#0d5eaf"/><rect y="2.22" width="30" height="2.22" fill="#fff"/><rect y="6.67" width="30" height="2.22" fill="#fff"/><rect y="11.11" width="30" height="2.22" fill="#fff"/><rect y="15.56" width="30" height="2.22" fill="#fff"/><rect width="11.1" height="11.1" fill="#0d5eaf"/><rect x="4.44" width="2.22" height="11.1" fill="#fff"/><rect y="4.44" width="11.1" height="2.22" fill="#fff"/>',
    si: H3('#fff', '#0000ff', '#ff0000') + '<path d="M6 3.2 H11.4 V8.6 Q11.4 11 8.7 12 Q6 11 6 8.6 Z" fill="#005ce5" stroke="#ff0000" stroke-width=".7"/><path d="M6.4 9.4 L8 7.2 L8.7 8.2 L9.4 7.2 L11 9.4" stroke="#fff" stroke-width=".8" fill="none"/>',
    ro: V3('#002b7f', '#fcd116', '#ce1126'),
    rs: H3('#c6363c', '#0c4076', '#fff'),
    lv: H3('#9e3039', '#fff', '#9e3039', [8, 4, 8]),
    lt: H3('#fdb913', '#006a44', '#c1272d'),
    ru: H3('#fff', '#0039a6', '#d52b1e'),
    tr: '<rect width="30" height="20" fill="#e30a17"/><circle cx="11" cy="10" r="5" fill="#fff"/><circle cx="12.3" cy="10" r="4" fill="#e30a17"/><path d="M18.20 7.80 L18.72 9.29 L20.29 9.32 L19.04 10.27 L19.49 11.78 L18.20 10.88 L16.91 11.78 L17.36 10.27 L16.11 9.32 L17.68 9.29 Z" fill="#fff"/>',
    sa: '<rect width="30" height="20" fill="#006c35"/><path d="M8 8.2 H22 M9 10 H21" stroke="#fff" stroke-width="1" stroke-dasharray="1.6 .8"/><path d="M8.5 13.5 H21 L22 12.8" stroke="#fff" stroke-width=".9" fill="none"/>',
    au: '<rect width="30" height="20" fill="#012169"/><g transform="scale(.5)"><path d="M0 0 L30 20 M30 0 L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0 L30 20 M30 0 L0 20" stroke="#c8102e" stroke-width="1.4"/><path d="M15 0 V20 M0 10 H30" stroke="#fff" stroke-width="6"/><path d="M15 0 V20 M0 10 H30" stroke="#c8102e" stroke-width="3.4"/></g><path d="M7.50 12.60 L8.06 14.22 L9.78 14.26 L8.41 15.30 L8.91 16.94 L7.50 15.96 L6.09 16.94 L6.59 15.30 L5.22 14.26 L6.94 14.22 Z" fill="#fff"/><path d="M22.50 3.80 L22.78 4.61 L23.64 4.63 L22.96 5.15 L23.21 5.97 L22.50 5.48 L21.79 5.97 L22.04 5.15 L21.36 4.63 L22.22 4.61 Z" fill="#fff"/><path d="M19.50 8.80 L19.78 9.61 L20.64 9.63 L19.96 10.15 L20.21 10.97 L19.50 10.48 L18.79 10.97 L19.04 10.15 L18.36 9.63 L19.22 9.61 Z" fill="#fff"/><path d="M25.50 7.80 L25.78 8.61 L26.64 8.63 L25.96 9.15 L26.21 9.97 L25.50 9.48 L24.79 9.97 L25.04 9.15 L24.36 8.63 L25.22 8.61 Z" fill="#fff"/><path d="M22.50 14.80 L22.78 15.61 L23.64 15.63 L22.96 16.15 L23.21 16.97 L22.50 16.48 L21.79 16.97 L22.04 16.15 L21.36 15.63 L22.22 15.61 Z" fill="#fff"/>',
    id: H3('#ce1126', '#fff', '#fff', [10, 5, 5]),
    my: '<rect y="0.000" width="30" height="1.449" fill="#cc0001"/><rect y="1.429" width="30" height="1.449" fill="#fff"/><rect y="2.857" width="30" height="1.449" fill="#cc0001"/><rect y="4.286" width="30" height="1.449" fill="#fff"/><rect y="5.714" width="30" height="1.449" fill="#cc0001"/><rect y="7.143" width="30" height="1.449" fill="#fff"/><rect y="8.571" width="30" height="1.449" fill="#cc0001"/><rect y="10.000" width="30" height="1.449" fill="#fff"/><rect y="11.429" width="30" height="1.449" fill="#cc0001"/><rect y="12.857" width="30" height="1.449" fill="#fff"/><rect y="14.286" width="30" height="1.449" fill="#cc0001"/><rect y="15.714" width="30" height="1.449" fill="#fff"/><rect y="17.143" width="30" height="1.449" fill="#cc0001"/><rect y="18.571" width="30" height="1.449" fill="#fff"/><rect width="15" height="11.43" fill="#010066"/><circle cx="5.6" cy="5.7" r="3.6" fill="#fc0"/><circle cx="6.6" cy="5.7" r="3" fill="#010066"/><path d="M11.00 3.30 L11.56 4.92 L13.28 4.96 L11.91 6.00 L12.41 7.64 L11.00 6.66 L9.59 7.64 L10.09 6.00 L8.72 4.96 L10.44 4.92 Z" fill="#fc0"/>',
    sg: '<rect width="30" height="20" fill="#fff"/><rect width="30" height="10" fill="#ef3340"/><circle cx="6" cy="5" r="3.4" fill="#fff"/><circle cx="7.3" cy="5" r="3.2" fill="#ef3340"/><path d="M9.40 2.80 L9.54 3.21 L9.97 3.21 L9.63 3.47 L9.75 3.89 L9.40 3.64 L9.05 3.89 L9.17 3.47 L8.83 3.21 L9.26 3.21 Z" fill="#fff"/><path d="M10.92 3.91 L11.06 4.31 L11.49 4.32 L11.15 4.58 L11.27 4.99 L10.92 4.75 L10.57 4.99 L10.69 4.58 L10.35 4.32 L10.78 4.31 Z" fill="#fff"/><path d="M10.34 5.69 L10.48 6.10 L10.91 6.11 L10.57 6.37 L10.69 6.78 L10.34 6.53 L9.99 6.78 L10.11 6.37 L9.77 6.11 L10.20 6.10 Z" fill="#fff"/><path d="M8.46 5.69 L8.60 6.10 L9.03 6.11 L8.69 6.37 L8.81 6.78 L8.46 6.53 L8.11 6.78 L8.23 6.37 L7.89 6.11 L8.32 6.10 Z" fill="#fff"/><path d="M7.88 3.91 L8.02 4.31 L8.45 4.32 L8.11 4.58 L8.23 4.99 L7.88 4.75 L7.53 4.99 L7.65 4.58 L7.31 4.32 L7.74 4.31 Z" fill="#fff"/>',
  };
  const flag = (id, w = 30, cls = '') => `<svg class="kflag ${cls}" viewBox="0 0 30 20" width="${w}" height="${Math.round(w * 2 / 3)}" preserveAspectRatio="none" aria-hidden="true"><clipPath id="kfc"><rect width="30" height="20" rx="2.2"/></clipPath><g clip-path="url(#kfc)">${FLAGS[id] || FLAGS.fr}</g><rect width="30" height="20" rx="2.2" fill="none" stroke="rgba(0,0,0,.25)" stroke-width=".8"/></svg>`;

  // ── Thèmes de cartes ──────────────────────────────────────────────────────────
  const tierOf = (ovr, coach) => (coach ? 'coach' : ovr >= 95 ? 'icone' : ovr >= 90 ? 'legende' : ovr >= 80 ? 'or' : ovr >= 70 ? 'argent' : 'bronze');
  const TIERS = {
    bronze: { label: 'BRONZE', ink: '#3b1d0c', sub: '#6b3a1c', bg: ['#f6c79b', '#c98250', '#8d4f26'], edge: ['#ffe0c2', '#a5602f', '#5c2f12'] },
    argent: { label: 'ARGENT', ink: '#1e2733', sub: '#4b5563', bg: ['#ffffff', '#cfd6df', '#8e99a8'], edge: ['#ffffff', '#9aa5b4', '#4b5563'] },
    or: { label: 'OR', ink: '#3a2a05', sub: '#6b4d0b', bg: ['#fff3b0', '#f1c232', '#b8860b'], edge: ['#fff8d6', '#d4a017', '#7a5a06'] },
    legende: { label: 'LÉGENDE', ink: '#e8fffb', sub: '#7ff5e0', bg: ['#0f2a33', '#0b1a22', '#04090d'], edge: ['#a7fff1', '#14b8a6', '#0b4f47'] },
    icone: { label: 'ICÔNE', ink: '#fff7d6', sub: '#ffd76a', bg: ['#2b4bd8', '#14257a', '#070d36'], edge: ['#fff4c2', '#e8b931', '#8a6410'] },
    coach: { label: 'COACH', ink: '#f5f0ff', sub: '#c4b5fd', bg: ['#4c1d95', '#2e1065', '#14062e'], edge: ['#efe7ff', '#a78bfa', '#5b21b6'] },
  };
  // Forme : coins taillés, encoche en haut, pointe en bas (viewBox 100×140)
  const SHAPE = 'M9 0 H37 L41 3.2 H59 L63 0 H91 L100 7 V118 L92 126 L62 133 L50 140 L38 133 L8 126 L0 118 V7 Z';
  const INNER = 'M11.5 4 H36 L40 7 H60 L64 4 H88.5 L96 9.5 V116 L89.5 122.5 L60.5 129 L50 135 L39.5 129 L10.5 122.5 L4 116 V9.5 Z';
  const GSHORT = { dropzone: 'DROP', nitro: 'NITRO', board: 'BOARD', clutch: 'CLUTCH', lanes: 'LANES', frontline: 'FRONT' };
  const POS = { igl: 'IGL', fragger: 'FRG', support: 'SUP', flex: 'FLX' };
  let uid = 0;
  function frame(t, id) {
    const T = TIERS[t];
    const pat = {
      bronze: `<g opacity=".18">${Array.from({ length: 16 }, (_, k) => `<path d="M${-40 + k * 10} 140 L${20 + k * 10} 0" stroke="#fff" stroke-width="1.6"/>`).join('')}</g>`,
      argent: `<g opacity=".35">${Array.from({ length: 10 }, (_, k) => `<path d="M0 ${18 + k * 12} Q50 ${8 + k * 12} 100 ${18 + k * 12}" stroke="#fff" stroke-width=".8" fill="none"/>`).join('')}</g>`,
      or: `<g opacity=".32" transform="translate(66 38)">${Array.from({ length: 24 }, (_, k) => `<path d="M0 0 L${Math.cos(k / 24 * 6.283) * 160} ${Math.sin(k / 24 * 6.283) * 160} L${Math.cos((k + 0.45) / 24 * 6.283) * 160} ${Math.sin((k + 0.45) / 24 * 6.283) * 160} Z" fill="#fff"/>`).join('')}</g>`,
      legende: `<g opacity=".55" stroke="#2dd4bf" stroke-width=".6" fill="none">${Array.from({ length: 9 }, (_, k) => `<path d="M${5 + k * 11} 140 V${100 - (k % 3) * 14} L${12 + k * 11} ${92 - (k % 3) * 14} V${40 + (k % 4) * 8}"/><circle cx="${12 + k * 11}" cy="${40 + (k % 4) * 8}" r="1.2" fill="#5eead4"/>`).join('')}</g><radialGradient id="lg${id}" cx=".68" cy=".26" r=".7"><stop offset="0" stop-color="#2dd4bf" stop-opacity=".45"/><stop offset="1" stop-color="#2dd4bf" stop-opacity="0"/></radialGradient><rect width="100" height="140" fill="url(#lg${id})"/>`,
      icone: `<radialGradient id="ig${id}" cx=".66" cy=".28" r=".75"><stop offset="0" stop-color="#7aa2ff" stop-opacity=".85"/><stop offset=".5" stop-color="#3b5bdb" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient><rect width="100" height="140" fill="url(#ig${id})"/>
        <g fill="#fff">${Array.from({ length: 38 }, (_, k) => { const x = (k * 37.7) % 100, y = (k * 53.3) % 140, r = 0.25 + ((k * 7) % 5) * 0.12; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" opacity="${0.35 + (k % 4) * 0.15}"/>`; }).join('')}</g>
        <g opacity=".5" fill="none" stroke="#ffd76a" stroke-width=".55"><path d="M8 20 Q20 14 26 22 Q20 18 14 24"/><path d="M92 20 Q80 14 74 22 Q80 18 86 24"/><path d="M16 118 Q24 123 32 120 Q26 125 19 124"/><path d="M84 118 Q76 123 68 120 Q74 125 81 124"/></g>`,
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

  // ── La carte ─────────────────────────────────────────────────────────────────
  // c : { id, name, ovr, nat, role, game, stats, club, coach, look } ; opts : { w, fx, cls, attrs, price, foot }
  function card(c, o = {}) {
    const ovr = c.ovr || 50, coach = c.role === 'coach' || c.coach;
    const tr = E.cardTraits ? { ...E.cardTraits(c), ...(c.nat ? { nat: c.nat } : {}), ...(c.role ? { role: c.role } : {}) } : c;
    const t = tierOf(ovr, coach), T = TIERS[t], id = `k${++uid}`;
    const role = E.roleOf(coach ? 'coach' : tr.role), g = E.gameOf(c.game || tr.game);
    const look = c.look || (A.worker ? A.worker((c.id || 1) * 7 + String(c.name || '').length) : {});
    const shirt = { bronze: '#7c3f1d', argent: '#475569', or: '#7a5a06', legende: '#0f766e', icone: '#1e3a8a', coach: '#4c1d95' }[t];
    const portrait = A.portrait({ ...look, shirt, shirt2: '#0b1020', bg: 'transparent' }, 64);
    const st = c.stats || {};
    const stats = coach
      ? `<div class="kc-coachline"><b>+${String(E.coachLevel({ ovr })).replace('.', ',')}</b><span>niveau en cup</span></div>`
      : `<div class="kc-stats">${E.CARD_STATS.map(([k, ab]) => `<span><b>${st[k] ?? Math.max(30, Math.min(99, ovr - 6 + ((String(c.name || '').length * (k.length + 3)) % 11)))}</b><i>${ab}</i></span>`).join('')}<span class="kc-g" title="${esc(g.name)}"><b>${g.emoji}</b><i>${GSHORT[g.id] || 'DROP'}</i></span></div>`;
    const w = o.w || 150;
    return `<div class="kc t-${t}${o.fx ? ' fx' : ''}${o.cls ? ` ${o.cls}` : ''}" style="--w:${w}px" ${o.attrs || ''}>
      <div class="kc-in">
        ${frame(t, id)}
        <div class="kc-top"><b class="kc-ovr">${ovr}</b><i class="kc-pos">${esc(coach ? 'COACH' : POS[role.id] || role.name.slice(0, 3).toUpperCase())}</i>${flag(tr.nat || 'fr', 30, 'kc-flag')}</div>
        <div class="kc-face">${portrait}</div>
        <div class="kc-tier"><span>${T.label}</span>${c.club === 'K13' ? '<span> · K13</span>' : ''}</div>
        <div class="kc-name">${esc(c.name || '')}</div>
        ${stats}
        <i class="kc-holo"></i><i class="kc-glare"></i>${t === 'legende' || t === 'icone' ? '<i class="kc-shine"></i>' : ''}
      </div>
      ${o.foot || ''}
    </div>`;
  }

  // ── Reflets qui suivent le doigt / la souris ─────────────────────────────────
  // Sur toute carte .kc.fx (ou survolée) : inclinaison 3D + reflets holo / éclat.
  let active = null;
  function setFx(el, x, y) {
    const r = el.getBoundingClientRect();
    const mx = Math.max(0, Math.min(1, (x - r.left) / r.width)), my = Math.max(0, Math.min(1, (y - r.top) / r.height));
    el.style.setProperty('--mx', mx.toFixed(3)); el.style.setProperty('--my', my.toFixed(3));
    el.style.setProperty('--rx', `${((0.5 - my) * 16).toFixed(2)}deg`); el.style.setProperty('--ry', `${((mx - 0.5) * 20).toFixed(2)}deg`);
  }
  function reset(el) { if (!el) return; el.classList.remove('hot'); el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); }
  function tilt(root = document) {
    if (root.__kcTilt) return; root.__kcTilt = true;
    root.addEventListener('pointermove', e => {
      const el = e.target.closest && e.target.closest('.kc.fx, .kc.hov');
      if (el !== active) { reset(active); active = el; if (el) el.classList.add('hot'); }
      if (el) setFx(el, e.clientX, e.clientY);
    }, { passive: true });
    root.addEventListener('pointerleave', () => { reset(active); active = null; }, true);
  }

  window.K13Cards = { card, flag, FLAGS, tierOf, TIERS, tilt, setFx };
})();
