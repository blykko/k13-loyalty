#!/usr/bin/env python3
"""12 variantes d'icône autour des pistes A (champion + coupe) et D (gros plan du pro)."""
import math, subprocess, os, sys
sys.path.insert(0, '/home/claude/icons')
import importlib.util
spec = importlib.util.spec_from_file_location('g', __import__('os').path.join(__import__('os').path.dirname(__file__), 'gen.py'))
OUT = '/home/claude/icons/v'
os.makedirs(OUT, exist_ok=True)
# reprend les briques (pièces, gemmes, coupe, rayons, étincelles) sans relancer la génération
src = open(__import__('os').path.join(__import__('os').path.dirname(__file__), 'gen.py')).read().split("for name, fn in")[0]
g = {}
exec(src, g)
OL, sunburst, sparkle, coin, gem, trophy, svg = g['OL'], g['sunburst'], g['sparkle'], g['coin'], g['gem'], g['trophy'], g['svg']


def face(cx, cy, r, o):
    """Tête de pro, version paramétrable : o = skin, hair (spiky|long|bun|none), hairc, cap (couleur|None),
    back (casquette à l'envers), eyes (open|wink|shades|fire), mouth (open|grin|shout), headset, neon."""
    k = r / 100
    sw = 7.5 * k
    P = []
    X = lambda v: f'{cx + v * k:.1f}'
    Y = lambda v: f'{cy + v * k:.1f}'
    skin = o.get('skin', '#e8b48f')
    hairc = o.get('hairc', '#2b1d14')
    hair = o.get('hair', 'spiky')
    if hair == 'long':  # cheveux longs derrière la tête
        P.append(f'<path d="M{X(-112)} {Y(-10)} Q{X(-130)} {Y(150)} {X(-80)} {Y(190)} L{X(80)} {Y(190)} Q{X(130)} {Y(150)} {X(112)} {Y(-10)}Z" fill="{hairc}" stroke="{OL}" stroke-width="{sw:.1f}" stroke-linejoin="round"/>')
    if hair == 'bun':
        P.append(f'<circle cx="{X(0)}" cy="{Y(-128)}" r="{42 * k:.1f}" fill="{hairc}" stroke="{OL}" stroke-width="{sw:.1f}"/>')
    for sx in (-1, 1):
        P.append(f'<circle cx="{X(sx * 98)}" cy="{Y(14)}" r="{24 * k:.1f}" fill="{skin}" stroke="{OL}" stroke-width="{sw:.1f}"/>')
    P.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{skin}" stroke="{OL}" stroke-width="{sw:.1f}"/>')
    cap = o.get('cap')
    if cap:
        P.append(f'<path d="M{X(-102)} {Y(-14)} Q{X(-104)} {Y(-128)} {X(0)} {Y(-126)} Q{X(104)} {Y(-128)} {X(102)} {Y(-14)}Z" fill="{cap}" stroke="{OL}" stroke-width="{sw:.1f}"/>')
        if o.get('back'):  # casquette à l'envers : patte + bouton à l'arrière, mèche devant
            P.append(f'<path d="M{X(-60)} {Y(-112)} Q{X(-120)} {Y(-150)} {X(-150)} {Y(-118)} Q{X(-150)} {Y(-96)} {X(-96)} {Y(-90)}Z" fill="{cap}" stroke="{OL}" stroke-width="{sw:.1f}" stroke-linejoin="round"/>')
            P.append(f'<path d="M{X(-90)} {Y(-16)} L{X(-70)} {Y(-46)} L{X(-50)} {Y(-24)} L{X(-26)} {Y(-50)} L{X(-4)} {Y(-24)} L{X(22)} {Y(-48)} L{X(44)} {Y(-22)} L{X(70)} {Y(-44)} L{X(90)} {Y(-16)}Z" fill="{hairc}" stroke="{OL}" stroke-width="{sw:.1f}" stroke-linejoin="round"/>')
        else:
            P.append(f'<path d="M{X(20)} {Y(-50)} Q{X(120)} {Y(-78)} {X(168)} {Y(-52)} Q{X(170)} {Y(-26)} {X(96)} {Y(-22)} Q{X(50)} {Y(-22)} {X(20)} {Y(-30)}Z" fill="{cap}" stroke="{OL}" stroke-width="{sw:.1f}" stroke-linejoin="round"/>')
        P.append(f'<path d="M{X(-40)} {Y(-110)} Q{X(-70)} {Y(-80)} {X(-70)} {Y(-40)}" fill="none" stroke="#fff" stroke-width="{10 * k:.1f}" stroke-linecap="round" opacity=".45"/>')
        if o.get('logo'):
            P.append(f'<circle cx="{X(-20)}" cy="{Y(-84)}" r="{22 * k:.1f}" fill="#ffd23f" stroke="{OL}" stroke-width="{5 * k:.1f}"/><path d="M{X(-20)} {Y(-98)} l{4 * k:.1f} {9 * k:.1f} l{10 * k:.1f} {1 * k:.1f} l{-8 * k:.1f} {7 * k:.1f} l{3 * k:.1f} {10 * k:.1f} l{-9 * k:.1f} {-5 * k:.1f} l{-9 * k:.1f} {5 * k:.1f} l{3 * k:.1f} {-10 * k:.1f} l{-8 * k:.1f} {-7 * k:.1f} l{10 * k:.1f} {-1 * k:.1f}Z" fill="{OL}"/>')
    elif hair in ('spiky',):
        pts = [(-102, -8), (-96, -98), (-56, -78), (-40, -138), (-4, -92), (26, -142), (48, -88), (92, -116), (104, -10), (60, -58), (0, -66), (-60, -54)]
        P.append(f'<path d="M' + ' L'.join(f'{X(x)} {Y(y)}' for x, y in pts) + f'Z" fill="{hairc}" stroke="{OL}" stroke-width="{sw:.1f}" stroke-linejoin="round"/>')
        P.append(f'<path d="M{X(-70)} {Y(-84)} L{X(-52)} {Y(-104)}" stroke="#fff" stroke-width="{9 * k:.1f}" stroke-linecap="round" opacity=".4"/>')
    elif hair in ('long', 'bun'):
        P.append(f'<path d="M{X(-104)} {Y(10)} Q{X(-112)} {Y(-118)} {X(0)} {Y(-112)} Q{X(112)} {Y(-118)} {X(104)} {Y(10)} Q{X(70)} {Y(-40)} {X(10)} {Y(-56)} Q{X(-40)} {Y(-30)} {X(-104)} {Y(10)}Z" fill="{hairc}" stroke="{OL}" stroke-width="{sw:.1f}" stroke-linejoin="round"/>')
        P.append(f'<path d="M{X(-66)} {Y(-80)} Q{X(-40)} {Y(-100)} {X(-10)} {Y(-100)}" stroke="#fff" stroke-width="{9 * k:.1f}" stroke-linecap="round" fill="none" opacity=".4"/>')
    eyes = o.get('eyes', 'open')
    # sourcils
    if eyes != 'shades':
        for sx in (-1, 1):
            P.append(f'<path d="M{X(sx * 62)} {Y(-22)} L{X(sx * 20)} {Y(-12)}" stroke="{OL}" stroke-width="{11 * k:.1f}" stroke-linecap="round"/>')
    if eyes == 'shades':
        P.append(f'<path d="M{X(-88)} {Y(-6)} H{X(88)} Q{X(86)} {Y(44)} {X(48)} {Y(42)} Q{X(14)} {Y(40)} {X(8)} {Y(12)} H{X(-8)} Q{X(-14)} {Y(40)} {X(-48)} {Y(42)} Q{X(-86)} {Y(44)} {X(-88)} {Y(-6)}Z" fill="#141022" stroke="{OL}" stroke-width="{sw:.1f}" stroke-linejoin="round"/>')
        P.append(f'<path d="M{X(-70)} {Y(6)} L{X(-50)} {Y(28)} M{X(28)} {Y(6)} L{X(48)} {Y(28)}" stroke="#7df9ff" stroke-width="{8 * k:.1f}" stroke-linecap="round" opacity=".85"/>')
    else:
        for sx in (-1, 1):
            ex, ey = cx + sx * 38 * k, cy + 16 * k
            if eyes == 'wink' and sx == 1:
                P.append(f'<path d="M{ex - 18 * k:.1f} {ey + 2 * k:.1f} Q{ex:.1f} {ey - 14 * k:.1f} {ex + 18 * k:.1f} {ey + 2 * k:.1f}" fill="none" stroke="{OL}" stroke-width="{9 * k:.1f}" stroke-linecap="round"/>')
                continue
            if eyes == 'joy':
                P.append(f'<path d="M{ex - 18 * k:.1f} {ey + 8 * k:.1f} Q{ex:.1f} {ey - 18 * k:.1f} {ex + 18 * k:.1f} {ey + 8 * k:.1f}" fill="none" stroke="{OL}" stroke-width="{10 * k:.1f}" stroke-linecap="round"/>')
                continue
            if eyes == 'fire':
                P.append(f'<ellipse cx="{ex:.1f}" cy="{ey:.1f}" rx="{17 * k:.1f}" ry="{21 * k:.1f}" fill="{OL}"/><path d="M{ex:.1f} {ey - 12 * k:.1f} q{9 * k:.1f} {10 * k:.1f} {0:.1f} {20 * k:.1f} q{-9 * k:.1f} {-10 * k:.1f} 0 {-20 * k:.1f}Z" fill="#ffb020"/>')
                continue
            P.append(f'<ellipse cx="{ex:.1f}" cy="{ey:.1f}" rx="{15 * k:.1f}" ry="{20 * k:.1f}" fill="{OL}"/>')
            P.append(f'<circle cx="{ex + 5 * k:.1f}" cy="{ey - 7 * k:.1f}" r="{6 * k:.1f}" fill="#fff"/><circle cx="{ex - 5 * k:.1f}" cy="{ey + 8 * k:.1f}" r="{3 * k:.1f}" fill="#fff"/>')
    for sx in (-1, 1):
        P.append(f'<ellipse cx="{X(sx * 64)}" cy="{Y(50)}" rx="{17 * k:.1f}" ry="{11 * k:.1f}" fill="#ff6b8b" opacity=".55"/>')
    mouth = o.get('mouth', 'open')
    if mouth == 'grin':  # sourire en coin sûr de lui
        P.append(f'<path d="M{X(-30)} {Y(56)} Q{X(6)} {Y(80)} {X(40)} {Y(48)}" fill="none" stroke="{OL}" stroke-width="{9 * k:.1f}" stroke-linecap="round"/>')
        P.append(f'<path d="M{X(-6)} {Y(66)} Q{X(14)} {Y(70)} {X(30)} {Y(58)} L{X(28)} {Y(66)} Q{X(12)} {Y(76)} {X(-4)} {Y(72)}Z" fill="#fff"/>')
    elif mouth == 'shout':
        P.append(f'<ellipse cx="{X(0)}" cy="{Y(74)}" rx="{30 * k:.1f}" ry="{34 * k:.1f}" fill="#7a1f3d" stroke="{OL}" stroke-width="{7 * k:.1f}"/><ellipse cx="{X(0)}" cy="{Y(90)}" rx="{16 * k:.1f}" ry="{10 * k:.1f}" fill="#ff7b9c"/><path d="M{X(-20)} {Y(50)} H{X(20)}" stroke="#fff" stroke-width="{8 * k:.1f}" stroke-linecap="round"/>')
    else:
        P.append(f'<path d="M{X(-34)} {Y(46)} Q{X(0)} {Y(52)} {X(34)} {Y(46)} Q{X(30)} {Y(94)} {X(0)} {Y(94)} Q{X(-30)} {Y(94)} {X(-34)} {Y(46)}Z" fill="#7a1f3d" stroke="{OL}" stroke-width="{7 * k:.1f}" stroke-linejoin="round"/>')
        P.append(f'<path d="M{X(-18)} {Y(84)} Q{X(0)} {Y(70)} {X(18)} {Y(84)} Q{X(0)} {Y(92)} {X(-18)} {Y(84)}Z" fill="#ff7b9c"/><path d="M{X(-26)} {Y(50)} H{X(26)} L{X(22)} {Y(60)} H{X(-22)}Z" fill="#fff"/>')
    if o.get('headset', True):
        neon = o.get('neon', '#22d3ee')
        hb = f'M{X(-112)} {Y(10)} Q{X(-116)} {Y(-140)} {X(0)} {Y(-140)} Q{X(116)} {Y(-140)} {X(112)} {Y(10)}'
        P.append(f'<path d="{hb}" fill="none" stroke="{OL}" stroke-width="{26 * k:.1f}" stroke-linecap="round"/><path d="{hb}" fill="none" stroke="#3b3355" stroke-width="{12 * k:.1f}" stroke-linecap="round"/>')
        for sx in (-1, 1):
            x0 = cx + sx * 118 * k
            P.append(f'<rect x="{x0 - 26 * k:.1f}" y="{cy - 34 * k:.1f}" width="{52 * k:.1f}" height="{88 * k:.1f}" rx="{22 * k:.1f}" fill="#2d2a3e" stroke="{OL}" stroke-width="{sw:.1f}"/>')
            P.append(f'<rect x="{x0 + sx * 12 * k - 6 * k:.1f}" y="{cy - 16 * k:.1f}" width="{12 * k:.1f}" height="{52 * k:.1f}" rx="{6 * k:.1f}" fill="{neon}"/>')
        P.append(f'<path d="M{X(-112)} {Y(46)} Q{X(-92)} {Y(104)} {X(-44)} {Y(94)}" fill="none" stroke="{OL}" stroke-width="{11 * k:.1f}" stroke-linecap="round"/><circle cx="{X(-42)}" cy="{Y(94)}" r="{11 * k:.1f}" fill="{OL}"/>')
    return ''.join(P)


def controller(x, y, s, c='#6d4bff', rot=0):
    return f'''<g transform="translate({x} {y}) rotate({rot}) scale({s})">
      <path d="M-120 -40 Q-140 -60 -100 -64 H100 Q140 -60 120 -40 L146 40 Q154 80 116 80 Q90 80 70 40 H-70 Q-90 80 -116 80 Q-154 80 -146 40Z" fill="{c}" stroke="{OL}" stroke-width="16" stroke-linejoin="round"/>
      <path d="M-84 -16 V24 M-104 4 H-64" stroke="#fff" stroke-width="16" stroke-linecap="round"/>
      <circle cx="70" cy="-10" r="12" fill="#ffd23f" stroke="{OL}" stroke-width="6"/><circle cx="98" cy="14" r="12" fill="#22d3ee" stroke="{OL}" stroke-width="6"/><circle cx="42" cy="14" r="12" fill="#ef4444" stroke="{OL}" stroke-width="6"/>
      <path d="M-110 -50 Q-60 -56 -20 -52" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity=".4" fill="none"/>
    </g>'''

def crown(x, y, s):
    return f'''<g transform="translate({x} {y}) scale({s})"><path d="M-90 40 L-110 -60 L-50 -10 L0 -90 L50 -10 L110 -60 L90 40Z" fill="#ffd23f" stroke="{OL}" stroke-width="16" stroke-linejoin="round"/>
      <rect x="-96" y="30" width="192" height="34" rx="10" fill="#e6a817" stroke="{OL}" stroke-width="16"/><circle cx="0" cy="-10" r="16" fill="#ef4444" stroke="{OL}" stroke-width="8"/></g>'''

def scene(o):
    """Fond + buste + tête + accessoire, selon o."""
    c1, c2, c3 = o['bg']
    defs = f'''<radialGradient id="bg" cx=".5" cy="{o.get('gy', .42)}" r=".75"><stop offset="0" stop-color="{c1}"/><stop offset=".55" stop-color="{c2}"/><stop offset="1" stop-color="{c3}"/></radialGradient>
      <radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{o.get('glow', '#fff3b0')}" stop-opacity=".9"/><stop offset="1" stop-color="{o.get('glow', '#fff3b0')}" stop-opacity="0"/></radialGradient>'''
    b = ['<rect width="1024" height="1024" fill="url(#bg)"/>', f'<g opacity="{o.get("rays", .2)}">{sunburst(512, o.get("ry", 430), 18, "#ffffff")}</g>',
         f'<circle cx="512" cy="{o.get("ry", 430)}" r="430" fill="url(#glow)" opacity=".35"/>']
    if o.get('split'):
        b.insert(1, f'<path d="M0 0 H1024 L0 1024Z" fill="{o["split"]}"/>')
    hx, hy, hr = o.get('head', (500, 520, 250))
    shirt = o.get('shirt', '#ff5a7a')
    b.append(f'<path d="M150 1070 Q150 {hy + hr * 1.08:.0f} {hx - 150} {hy + hr * .98:.0f} H{hx + 150} Q874 {hy + hr * 1.08:.0f} 874 1070Z" fill="{shirt}" stroke="{OL}" stroke-width="22"/>')
    b.append(f'<path d="M{hx - 80} {hy + hr * .99:.0f} L{hx} {hy + hr * 1.32:.0f} L{hx + 80} {hy + hr * .99:.0f}" fill="none" stroke="{o.get("collar", "#ffd23f")}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>')
    b.append(face(hx, hy, hr, o))
    if o.get('crown'):
        b.append(f'<g transform="rotate(12 {hx} {hy})">' + crown(hx + 30, hy - hr * 1.3, hr / 260 * 1.9) + '</g>')
    prop = o.get('prop')
    if prop == 'trophy':
        b.append(f'<path d="M800 1070 Q830 880 760 700" fill="none" stroke="{OL}" stroke-width="118" stroke-linecap="round"/><path d="M800 1070 Q830 880 760 700" fill="none" stroke="{shirt}" stroke-width="80" stroke-linecap="round"/>')
        b.append(trophy(778, 640, .86, gemc=o.get('gem', '#ef4444')))
        b.append(f'<circle cx="760" cy="676" r="50" fill="{o.get("skin", "#e8b48f")}" stroke="{OL}" stroke-width="20"/>')
    elif prop == 'controller':
        b.append(controller(520, 930, 1.35, o.get('pad', '#6d4bff'), -6))
    elif prop == 'cup2':  # coupe à deux mains devant le buste
        b.append(trophy(512, 1010, 1.0, gemc=o.get('gem', '#38bdf8')))
        for sx in (-1, 1):
            b.append(f'<circle cx="{512 + sx * 150}" cy="760" r="48" fill="{o.get("skin", "#e8b48f")}" stroke="{OL}" stroke-width="20"/>')
    for x, y, s, c in o.get('sp', [(170, 220, 52, '#fff'), (880, 190, 40, '#fff'), (140, 560, 26, '#ffe680'), (920, 470, 30, '#ffe680')]):
        b.append(sparkle(x, y, s, c))
    for x, y, r, rot in o.get('coins', []):
        b.append(coin(x, y, r, rot))
    for x, y, s, rot in o.get('gems', []):
        b.append(gem(x, y, s, rot))
    if o.get('frame'):
        b.append(f'<rect x="22" y="22" width="980" height="980" rx="200" fill="none" stroke="{o["frame"]}" stroke-width="28" opacity=".9"/>')
    return svg(''.join(b), defs)

V = [
    # 1 — A affinée : violet, cheveux violets, coupe
    dict(name='Champion violet', bg=('#9b7bff', '#5b33e0', '#2a1280'), hair='spiky', hairc='#7c3aed', prop='trophy', coins=[(150, 760, 62, -18), (225, 650, 40, 14)]),
    # 2 — D affinée : jaune, casquette rouge
    dict(name='Pro casquette', bg=('#ffe04a', '#ffb020', '#e2621b'), skin='#c68863', cap='#ef4444', shirt='#6d4bff', collar='#22d3ee', head=(512, 540, 270), coins=[(860, 860, 72, -14)], gems=[(150, 880, 1.5, -10)]),
    # 3 — D + coupe (le mélange)
    dict(name='Pro casquette + coupe', bg=('#ffe04a', '#ffb020', '#e2621b'), skin='#c68863', cap='#ef4444', shirt='#6d4bff', collar='#22d3ee', prop='trophy', coins=[(160, 780, 60, -12)]),
    # 4 — clin d'œil, fond rose
    dict(name='Clin d\u2019œil', bg=('#ff8fd0', '#e83e8c', '#7a1255'), eyes='wink', hair='spiky', hairc='#111827', skin='#f1c7a5', neon='#ffe04a', shirt='#22d3ee', collar='#ffffff', prop='trophy', gem='#7c3aed'),
    # 5 — joueuse, cheveux longs, fond turquoise
    dict(name='Joueuse', bg=('#5ff2d6', '#14b8a6', '#0b4f5c'), hair='long', hairc='#4a2f1d', skin='#e0ac85', neon='#ff4fd8', shirt='#ff5a7a', prop='trophy', gem='#38bdf8', glow='#ffffff'),
    # 6 — casquette à l'envers, bleu nuit néon
    dict(name='Casquette à l\u2019envers', bg=('#3a6bff', '#1c2f9e', '#0b0f3a'), cap='#ffd23f', back=True, hairc='#111827', skin='#8d5a3b', neon='#7df9ff', shirt='#ef4444', collar='#ffffff', prop='trophy', gem='#22d3ee', glow='#7df9ff', rays=.16),
    # 7 — lunettes de soleil, sûr de lui, orange
    dict(name='Lunettes', bg=('#ffb15c', '#ff6a2b', '#a3200f'), eyes='shades', mouth='grin', cap='#111827', logo=True, skin='#c68863', shirt='#111827', collar='#ffd23f', prop='trophy', head=(500, 520, 250)),
    # 8 — il crie de joie (victoire), rouge feu
    dict(name='Victoire !', bg=('#ffd166', '#ff4d4d', '#7a0f2a'), mouth='shout', eyes='joy', hair='spiky', hairc='#ffb020', skin='#f1c7a5', shirt='#7c3aed', prop='trophy', coins=[(160, 700, 56, -10), (240, 600, 36, 12), (130, 860, 44, 20)]),
    # 9 — couronne de champion, violet + or
    dict(name='Le roi', bg=('#a58bff', '#6d28d9', '#2e1065'), crown=True, hair='spiky', hairc='#111827', skin='#e0ac85', neon='#ffd23f', shirt='#ffd23f', collar='#7c3aed', head=(512, 560, 240), coins=[(160, 820, 64, -16), (870, 830, 64, 16)], gy=.5),
    # 10 — manette, fond vert
    dict(name='Manette', bg=('#a3ff7a', '#22c55e', '#0d5c33'), hair='spiky', hairc='#7c3aed', skin='#f1c7a5', shirt='#ffd23f', collar='#ef4444', prop='controller', pad='#6d4bff', head=(512, 470, 240)),
    # 11 — coupe à deux mains, cyan
    dict(name='Coupe à deux mains', bg=('#7ee8ff', '#0ea5e9', '#0b3a7a'), cap='#ef4444', skin='#c68863', shirt='#6d4bff', collar='#ffd23f', prop='cup2', gem='#ef4444', head=(512, 430, 230), gy=.35, ry=380),
    # 12 — fond coupé violet / jaune, liseré or
    dict(name='Badge doré', bg=('#ffe04a', '#ffb020', '#e2621b'), split='#6d4bff', hair='bun', hairc='#111827', skin='#e8b48f', neon='#ff4fd8', shirt='#ef4444', collar='#ffffff', prop='trophy', gem='#22d3ee', frame='#fff3b0'),
]

for i, o in enumerate(V, 1):
    p = f'{OUT}/v{i:02d}.svg'
    open(p, 'w').write(scene(o))
    subprocess.run(['rsvg-convert', '-w', '1024', '-h', '1024', p, '-o', p.replace('.svg', '.png')], check=True)
print('ok', len(V))
