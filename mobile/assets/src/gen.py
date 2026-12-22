#!/usr/bin/env python3
"""Pistes d'icône Esport Tycoon (1024×1024, plein cadre : iOS arrondit lui-même les coins)."""
import math, subprocess, os
OL = '#2a2040'
OUT = '/tmp/icons'

def sunburst(cx, cy, n, c1, r=1100, rot=0):
    out = []
    for k in range(n):
        a0 = rot + k * 2 * math.pi / n
        a1 = a0 + math.pi / n
        out.append(f'<path d="M{cx} {cy} L{cx + math.cos(a0) * r:.1f} {cy + math.sin(a0) * r:.1f} L{cx + math.cos(a1) * r:.1f} {cy + math.sin(a1) * r:.1f}Z" fill="{c1}"/>')
    return ''.join(out)

def sparkle(x, y, s, c='#fff', o=1):
    return f'<path d="M{x} {y - s} Q{x + s * .14} {y - s * .14} {x + s} {y} Q{x + s * .14} {y + s * .14} {x} {y + s} Q{x - s * .14} {y + s * .14} {x - s} {y} Q{x - s * .14} {y - s * .14} {x} {y - s}Z" fill="{c}" opacity="{o}"/>'

def coin(x, y, r, rot=0):
    return f'''<g transform="translate({x} {y}) rotate({rot})">
      <ellipse cx="0" cy="{r * .14:.1f}" rx="{r}" ry="{r}" fill="#c98a0b" stroke="{OL}" stroke-width="{r * .16:.1f}"/>
      <circle cx="0" cy="0" r="{r}" fill="#ffd23f" stroke="{OL}" stroke-width="{r * .16:.1f}"/>
      <circle cx="0" cy="0" r="{r * .66:.1f}" fill="none" stroke="#e6a817" stroke-width="{r * .12:.1f}"/>
      <path d="M0 {-r * .38:.1f} L{r * .11:.1f} {-r * .12:.1f} L{r * .36:.1f} {-r * .12:.1f} L{r * .16:.1f} {r * .05:.1f} L{r * .24:.1f} {r * .32:.1f} L0 {r * .16:.1f} L{-r * .24:.1f} {r * .32:.1f} L{-r * .16:.1f} {r * .05:.1f} L{-r * .36:.1f} {-r * .12:.1f} L{-r * .11:.1f} {-r * .12:.1f}Z" fill="#e6a817"/>
      <path d="M{-r * .62:.1f} {-r * .35:.1f} A{r * .72:.1f} {r * .72:.1f} 0 0 1 {-r * .1:.1f} {-r * .72:.1f}" fill="none" stroke="#fff6c9" stroke-width="{r * .14:.1f}" stroke-linecap="round"/>
    </g>'''

def gem(x, y, s, rot=0):
    return f'''<g transform="translate({x} {y}) rotate({rot}) scale({s})">
      <path d="M-40 -18 L-22 -40 H22 L40 -18 L0 40Z" fill="#38bdf8" stroke="{OL}" stroke-width="8" stroke-linejoin="round"/>
      <path d="M-40 -18 H40 M-22 -40 L-10 -18 L0 40 L10 -18 L22 -40" fill="none" stroke="{OL}" stroke-width="4" stroke-linejoin="round" opacity=".5"/>
      <path d="M-22 -40 L-10 -18 H-40Z" fill="#bae6fd"/><path d="M-10 -18 L0 40 L-40 -18Z" fill="#7dd3fc"/>
    </g>'''

def trophy(x, y, s, gemc='#ef4444'):
    """Coupe dorée, centrée en x, y = bas du socle."""
    return f'''<g transform="translate({x} {y}) scale({s})">
      <path d="M-104 -300 Q-190 -300 -184 -226 Q-176 -150 -84 -138" fill="none" stroke="{OL}" stroke-width="44" stroke-linecap="round"/>
      <path d="M104 -300 Q190 -300 184 -226 Q176 -150 84 -138" fill="none" stroke="{OL}" stroke-width="44" stroke-linecap="round"/>
      <path d="M-104 -300 Q-190 -300 -184 -226 Q-176 -150 -84 -138" fill="none" stroke="#f5b511" stroke-width="22" stroke-linecap="round"/>
      <path d="M104 -300 Q190 -300 184 -226 Q176 -150 84 -138" fill="none" stroke="#f5b511" stroke-width="22" stroke-linecap="round"/>
      <rect x="-118" y="-70" width="236" height="70" rx="18" fill="#7c4a1e" stroke="{OL}" stroke-width="16"/>
      <rect x="-90" y="-52" width="180" height="22" rx="8" fill="#ffd23f" opacity=".85"/>
      <path d="M-34 -132 H34 L48 -70 H-48Z" fill="#e6a817" stroke="{OL}" stroke-width="16" stroke-linejoin="round"/>
      <path d="M-140 -330 H140 Q140 -150 0 -118 Q-140 -150 -140 -330Z" fill="#ffd23f" stroke="{OL}" stroke-width="18" stroke-linejoin="round"/>
      <path d="M60 -312 Q58 -190 6 -146 Q96 -176 110 -312Z" fill="#e6a817"/>
      <path d="M-106 -306 Q-108 -230 -70 -186" fill="none" stroke="#fff6c9" stroke-width="20" stroke-linecap="round"/>
      <ellipse cx="0" cy="-330" rx="140" ry="26" fill="#f5c518" stroke="{OL}" stroke-width="16"/>
      <path d="M0 -268 L16 -238 L50 -234 L24 -212 L32 -178 L0 -196 L-32 -178 L-24 -212 L-50 -234 L-16 -238Z" fill="{gemc}" stroke="{OL}" stroke-width="10" stroke-linejoin="round"/>
    </g>'''

def head(cx, cy, r, skin, hairc, eye='happy', headset=True, neon='#22d3ee', capc=None):
    k = r / 100
    sw = 7.5 * k
    parts = []
    # oreilles
    for sx in (-1, 1):
        parts.append(f'<circle cx="{cx + sx * 98 * k:.1f}" cy="{cy + 14 * k:.1f}" r="{24 * k:.1f}" fill="{skin}" stroke="{OL}" stroke-width="{sw:.1f}"/>')
    parts.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{skin}" stroke="{OL}" stroke-width="{sw:.1f}"/>')
    # cheveux en pointes
    pts = [(-102, -8), (-96, -98), (-56, -78), (-40, -138), (-4, -92), (26, -142), (48, -88), (92, -116), (104, -10), (60, -58), (0, -66), (-60, -54)]
    d = 'M' + ' L'.join(f'{cx + x * k:.1f} {cy + y * k:.1f}' for x, y in pts) + 'Z'
    if capc:
        parts.append(f'<path d="M{cx - 102 * k:.1f} {cy - 14 * k:.1f} Q{cx - 104 * k:.1f} {cy - 128 * k:.1f} {cx:.1f} {cy - 126 * k:.1f} Q{cx + 104 * k:.1f} {cy - 128 * k:.1f} {cx + 102 * k:.1f} {cy - 14 * k:.1f}Z" fill="{capc}" stroke="{OL}" stroke-width="{sw:.1f}"/>')
        parts.append(f'<path d="M{cx + 20 * k:.1f} {cy - 50 * k:.1f} Q{cx + 120 * k:.1f} {cy - 78 * k:.1f} {cx + 168 * k:.1f} {cy - 52 * k:.1f} Q{cx + 170 * k:.1f} {cy - 26 * k:.1f} {cx + 96 * k:.1f} {cy - 22 * k:.1f} Q{cx + 50 * k:.1f} {cy - 22 * k:.1f} {cx + 20 * k:.1f} {cy - 30 * k:.1f}Z" fill="{capc}" stroke="{OL}" stroke-width="{sw:.1f}" stroke-linejoin="round"/>')
        parts.append(f'<path d="M{cx - 40 * k:.1f} {cy - 110 * k:.1f} Q{cx - 70 * k:.1f} {cy - 80 * k:.1f} {cx - 70 * k:.1f} {cy - 40 * k:.1f}" fill="none" stroke="#fff" stroke-width="{10 * k:.1f}" stroke-linecap="round" opacity=".45"/>')
    else:
        parts.append(f'<path d="{d}" fill="{hairc}" stroke="{OL}" stroke-width="{sw:.1f}" stroke-linejoin="round"/>')
        parts.append(f'<path d="M{cx - 70 * k:.1f} {cy - 84 * k:.1f} L{cx - 52 * k:.1f} {cy - 104 * k:.1f}" stroke="#fff" stroke-width="{9 * k:.1f}" stroke-linecap="round" opacity=".4"/>')
    # sourcils déterminés
    for sx in (-1, 1):
        parts.append(f'<path d="M{cx + sx * 62 * k:.1f} {cy - 22 * k:.1f} L{cx + sx * 20 * k:.1f} {cy - 12 * k:.1f}" stroke="{OL}" stroke-width="{11 * k:.1f}" stroke-linecap="round"/>')
    # yeux
    for sx in (-1, 1):
        ex, ey = cx + sx * 38 * k, cy + 16 * k
        parts.append(f'<ellipse cx="{ex:.1f}" cy="{ey:.1f}" rx="{15 * k:.1f}" ry="{20 * k:.1f}" fill="{OL}"/>')
        parts.append(f'<circle cx="{ex + 5 * k:.1f}" cy="{ey - 7 * k:.1f}" r="{6 * k:.1f}" fill="#fff"/><circle cx="{ex - 5 * k:.1f}" cy="{ey + 8 * k:.1f}" r="{3 * k:.1f}" fill="#fff"/>')
    # joues
    for sx in (-1, 1):
        parts.append(f'<ellipse cx="{cx + sx * 64 * k:.1f}" cy="{cy + 46 * k:.1f}" rx="{17 * k:.1f}" ry="{11 * k:.1f}" fill="#ff6b8b" opacity=".55"/>')
    # grand sourire ouvert
    parts.append(f'<path d="M{cx - 34 * k:.1f} {cy + 46 * k:.1f} Q{cx:.1f} {cy + 52 * k:.1f} {cx + 34 * k:.1f} {cy + 46 * k:.1f} Q{cx + 30 * k:.1f} {cy + 94 * k:.1f} {cx:.1f} {cy + 94 * k:.1f} Q{cx - 30 * k:.1f} {cy + 94 * k:.1f} {cx - 34 * k:.1f} {cy + 46 * k:.1f}Z" fill="#7a1f3d" stroke="{OL}" stroke-width="{7 * k:.1f}" stroke-linejoin="round"/>')
    parts.append(f'<path d="M{cx - 18 * k:.1f} {cy + 84 * k:.1f} Q{cx:.1f} {cy + 70 * k:.1f} {cx + 18 * k:.1f} {cy + 84 * k:.1f} Q{cx:.1f} {cy + 92 * k:.1f} {cx - 18 * k:.1f} {cy + 84 * k:.1f}Z" fill="#ff7b9c"/>')
    parts.append(f'<path d="M{cx - 26 * k:.1f} {cy + 50 * k:.1f} H{cx + 26 * k:.1f} L{cx + 22 * k:.1f} {cy + 60 * k:.1f} H{cx - 22 * k:.1f}Z" fill="#fff"/>')
    if headset:
        hb = f'M{cx - 112 * k:.1f} {cy + 10 * k:.1f} Q{cx - 116 * k:.1f} {cy - 140 * k:.1f} {cx:.1f} {cy - 140 * k:.1f} Q{cx + 116 * k:.1f} {cy - 140 * k:.1f} {cx + 112 * k:.1f} {cy + 10 * k:.1f}'
        parts.append(f'<path d="{hb}" fill="none" stroke="{OL}" stroke-width="{26 * k:.1f}" stroke-linecap="round"/><path d="{hb}" fill="none" stroke="#3b3355" stroke-width="{12 * k:.1f}" stroke-linecap="round"/>')
        for sx in (-1, 1):
            x0 = cx + sx * 118 * k
            parts.append(f'<rect x="{x0 - 26 * k:.1f}" y="{cy - 34 * k:.1f}" width="{52 * k:.1f}" height="{88 * k:.1f}" rx="{22 * k:.1f}" fill="#2d2a3e" stroke="{OL}" stroke-width="{sw:.1f}"/>')
            parts.append(f'<rect x="{x0 + sx * 12 * k - 6 * k:.1f}" y="{cy - 16 * k:.1f}" width="{12 * k:.1f}" height="{52 * k:.1f}" rx="{6 * k:.1f}" fill="{neon}"/>')
        parts.append(f'<path d="M{cx - 112 * k:.1f} {cy + 46 * k:.1f} Q{cx - 92 * k:.1f} {cy + 104 * k:.1f} {cx - 44 * k:.1f} {cy + 94 * k:.1f}" fill="none" stroke="{OL}" stroke-width="{11 * k:.1f}" stroke-linecap="round"/>')
        parts.append(f'<circle cx="{cx - 42 * k:.1f}" cy="{cy + 94 * k:.1f}" r="{11 * k:.1f}" fill="{OL}"/>')
    return ''.join(parts)

def svg(body, defs=''):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><defs>{defs}</defs>{body}</svg>'

# ── A. Le champion : un pro surexcité qui brandit la coupe ───────────────────────────────────────
def concept_a():
    defs = '''<radialGradient id="bg" cx=".5" cy=".42" r=".72"><stop offset="0" stop-color="#9b7bff"/><stop offset=".55" stop-color="#5b33e0"/><stop offset="1" stop-color="#2a1280"/></radialGradient>
      <radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffe680" stop-opacity=".95"/><stop offset="1" stop-color="#ffe680" stop-opacity="0"/></radialGradient>
      <linearGradient id="shirt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5a7a"/><stop offset="1" stop-color="#d1294f"/></linearGradient>'''
    b = ['<rect width="1024" height="1024" fill="url(#bg)"/>', f'<g opacity=".16">{sunburst(512, 420, 18, "#ffffff")}</g>',
         '<circle cx="512" cy="400" r="420" fill="url(#glow)" opacity=".35"/>']
    # épaules / maillot
    b.append(f'<path d="M150 1060 Q150 790 360 760 H664 Q874 790 874 1060Z" fill="url(#shirt)" stroke="{OL}" stroke-width="22"/>')
    b.append(f'<path d="M430 762 L512 852 L594 762" fill="none" stroke="#ffd23f" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>')
    b.append(f'<path d="M232 860 Q270 800 330 790" fill="none" stroke="#fff" stroke-width="16" stroke-linecap="round" opacity=".35"/>')
    b.append(head(500, 520, 245, '#e8b48f', '#7c3aed', capc=None))
    # bras levé + coupe
    b.append(f'<path d="M800 1060 Q830 880 760 700" fill="none" stroke="{OL}" stroke-width="118" stroke-linecap="round"/><path d="M800 1060 Q830 880 760 700" fill="none" stroke="#ff5a7a" stroke-width="80" stroke-linecap="round"/>')
    b.append(trophy(778, 640, 0.86))
    b.append(f'<circle cx="760" cy="676" r="50" fill="#e8b48f" stroke="{OL}" stroke-width="20"/>')
    # étincelles + pièces
    b += [sparkle(196, 230, 54), sparkle(880, 176, 40), sparkle(140, 520, 26, '#ffe680'), sparkle(930, 420, 30, '#ffe680'), sparkle(612, 120, 22)]
    b.append(coin(150, 760, 62, -18)); b.append(coin(225, 650, 40, 14))
    return svg(''.join(b), defs)

# ── B. Le pack : une carte Icône 96 qui jaillit d'un pack déchiré ────────────────────────────────
SHAPE = 'M6 10 L50 2 L94 10 L94 112 L50 138 L6 112Z'
def concept_b():
    defs = '''<radialGradient id="bg" cx=".5" cy=".38" r=".75"><stop offset="0" stop-color="#ffcf4a"/><stop offset=".35" stop-color="#ff8a3d"/><stop offset=".7" stop-color="#c2185b"/><stop offset="1" stop-color="#4a0f63"/></radialGradient>
      <linearGradient id="card" x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#8fa2ff"/><stop offset=".5" stop-color="#5b4bf0"/><stop offset="1" stop-color="#271b8f"/></linearGradient>
      <linearGradient id="edge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6c9"/><stop offset=".35" stop-color="#ffcf3a"/><stop offset=".65" stop-color="#fff6c9"/><stop offset="1" stop-color="#c88a0a"/></linearGradient>
      <linearGradient id="holo" x1="0" y1="0" x2="1" y2="1"><stop offset=".2" stop-color="#ff5f6d" stop-opacity="0"/><stop offset=".38" stop-color="#ff5f6d" stop-opacity=".55"/><stop offset=".48" stop-color="#47f5a3" stop-opacity=".55"/><stop offset=".58" stop-color="#3ec5ff" stop-opacity=".55"/><stop offset=".72" stop-color="#b46bff" stop-opacity="0"/></linearGradient>
      <linearGradient id="pack" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3b1d9e"/><stop offset=".5" stop-color="#6d4bff"/><stop offset="1" stop-color="#3b1d9e"/></linearGradient>
      <clipPath id="cc"><path d="''' + SHAPE + '''"/></clipPath>'''
    b = ['<rect width="1024" height="1024" fill="url(#bg)"/>', f'<g opacity=".22">{sunburst(512, 420, 20, "#fff6c9")}</g>']
    # carte (penchée) qui sort
    b.append(f'<g transform="translate(512 430) rotate(-8) scale(4.9) translate(-50 -70)">')
    b.append(f'<path d="{SHAPE}" fill="#000" opacity=".3" transform="translate(3 5)"/>')
    b.append(f'<path d="{SHAPE}" fill="url(#card)"/>')
    b.append(f'<g clip-path="url(#cc)"><path d="M0 0 H100 V140 H0Z" fill="url(#holo)"/><circle cx="64" cy="58" r="32" fill="#fff" opacity=".12"/></g>')
    b.append(f'<path d="{SHAPE}" fill="none" stroke="url(#edge)" stroke-width="4.4" stroke-linejoin="round"/>')
    b.append(f'<text x="25" y="42" text-anchor="middle" font-family="Lilita One" font-size="30" fill="#ffe27a" stroke="{OL}" stroke-width="1.6" paint-order="stroke">96</text>')
    b.append(head(64, 62, 21, '#c68863', '#111827', headset=True, neon='#ff4fd8'))
    b.append(f'<path d="M36 112 Q36 92 52 90 H76 Q92 92 92 112Z" fill="#ffd23f" stroke="{OL}" stroke-width="1.6"/>')
    b.append('</g>')
    # pack déchiré au premier plan
    b.append(f'<path d="M230 1060 L230 720 L290 700 L340 730 L400 696 L456 728 L512 694 L568 728 L624 696 L684 730 L734 700 L794 720 L794 1060Z" fill="url(#pack)" stroke="{OL}" stroke-width="22" stroke-linejoin="round"/>')
    b.append(f'<path d="M262 760 V1040" stroke="#fff" stroke-width="18" stroke-linecap="round" opacity=".25"/>')
    b.append(f'<path d="M230 720 L290 700 L340 730 L400 696 L456 728 L512 694 L568 728 L624 696 L684 730 L734 700 L794 720" fill="none" stroke="#fff6c9" stroke-width="10" stroke-linejoin="round"/>')
    b.append(f'<text x="512" y="900" text-anchor="middle" font-family="Lilita One" font-size="120" fill="#ffd23f" stroke="{OL}" stroke-width="16" paint-order="stroke">🏆</text>')
    b += [sparkle(160, 200, 56), sparkle(880, 250, 44), sparkle(870, 600, 30, '#fff6c9'), sparkle(150, 560, 34, '#fff6c9'), sparkle(330, 120, 24)]
    return svg(''.join(b), defs)

# ── C. La coupe : trophée géant + pièces et gemmes qui explosent ─────────────────────────────────
def concept_c():
    defs = '''<radialGradient id="bg" cx=".5" cy=".45" r=".72"><stop offset="0" stop-color="#3fe0c5"/><stop offset=".5" stop-color="#1a8f9e"/><stop offset="1" stop-color="#123a6b"/></radialGradient>
      <radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fffbe0" stop-opacity="1"/><stop offset="1" stop-color="#fffbe0" stop-opacity="0"/></radialGradient>'''
    b = ['<rect width="1024" height="1024" fill="url(#bg)"/>', f'<g opacity=".2">{sunburst(512, 450, 16, "#ffffff")}</g>', '<circle cx="512" cy="440" r="380" fill="url(#glow)" opacity=".55"/>']
    b.append(coin(220, 300, 76, -20)); b.append(coin(820, 330, 64, 18)); b.append(coin(170, 640, 54, 10)); b.append(coin(860, 660, 70, -12))
    b.append(gem(300, 170, 1.4, -12)); b.append(gem(760, 150, 1.1, 14)); b.append(gem(880, 860, 1.2, 8))
    b.append(trophy(512, 900, 1.62, gemc='#38bdf8'))
    b += [sparkle(512, 120, 50), sparkle(130, 470, 30), sparkle(910, 480, 36), sparkle(330, 880, 26, '#fff6c9')]
    return svg(''.join(b), defs)

# ── D. Le pro à casquette, gros plan visage (lisible en tout petit) ─────────────────────────────
def concept_d():
    defs = '''<radialGradient id="bg" cx=".5" cy=".4" r=".75"><stop offset="0" stop-color="#ffe04a"/><stop offset=".55" stop-color="#ffb020"/><stop offset="1" stop-color="#e2621b"/></radialGradient>'''
    b = ['<rect width="1024" height="1024" fill="url(#bg)"/>', f'<g opacity=".22">{sunburst(512, 470, 18, "#ffffff")}</g>']
    b.append(f'<path d="M170 1060 Q170 840 360 800 H664 Q854 840 854 1060Z" fill="#6d4bff" stroke="{OL}" stroke-width="22"/>')
    b.append(f'<path d="M420 802 L512 880 L604 802" fill="none" stroke="#22d3ee" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>')
    b.append(head(512, 540, 270, '#c68863', '#111827', capc='#ef4444', neon='#22d3ee'))
    b += [sparkle(150, 210, 50), sparkle(890, 200, 38), sparkle(900, 640, 26), sparkle(130, 620, 30)]
    b.append(coin(860, 860, 72, -14)); b.append(gem(150, 880, 1.5, -10))
    return svg(''.join(b), defs)

for name, fn in [('a', concept_a), ('b', concept_b), ('c', concept_c), ('d', concept_d)]:
    p = os.path.join(OUT, f'icon-{name}.svg')
    open(p, 'w').write(fn())
    subprocess.run(['rsvg-convert', '-w', '1024', '-h', '1024', p, '-o', p.replace('.svg', '.png')], check=True)
print('ok')
