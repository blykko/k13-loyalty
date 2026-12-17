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
