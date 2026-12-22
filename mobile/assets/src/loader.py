#!/usr/bin/env python3
"""Calques de l'écran de chargement, dans l'univers de l'icône (contours épais, persos chibi, couleurs franches).
Sortie : frontend/public/img/app/load/*.webp + positions des salles (load.json)."""
import json, os, random, subprocess
from PIL import Image
OUT = '/home/claude/k13-loyalty/frontend/public/img/app/load'
TMP = '/home/claude/icons/load'
os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)
src = open('/home/claude/icons/gen.py').read().split("for name, fn in")[0]
g = {}; exec(src, g)
OL, coin, trophy, sparkle = g['OL'], g['coin'], g['trophy'], g['sparkle']
v = {}; exec(open('/home/claude/icons/variants.py').read().split("V = [")[0], v)
face = v['face']


def render(name, svg, w, h, scale=2):
    p = f'{TMP}/{name}.svg'
    open(p, 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{svg}</svg>')
    png = p.replace('.svg', '.png')
    subprocess.run(['rsvg-convert', '-w', str(w * scale), '-h', str(h * scale), p, '-o', png], check=True)
    Image.open(png).save(f'{OUT}/{name}.webp', 'WEBP', quality=90, method=6)


def rr(x, y, w, h, r, fill, sw=8):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{OL}" stroke-width="{sw}"/>'


def kid(x, y, s, skin, o):
    """Petit perso assis (buste + tête), x,y = bas du buste."""
    sh = o.pop('shirt', '#ff5a7a')
    body = f'<path d="M{x - 46 * s} {y} V{y - 30 * s} Q{x - 46 * s} {y - 58 * s} {x - 18 * s} {y - 58 * s} H{x + 18 * s} Q{x + 46 * s} {y - 58 * s} {x + 46 * s} {y - 30 * s} V{y}Z" fill="{sh}" stroke="{OL}" stroke-width="{7 * s}" stroke-linejoin="round"/>'
    return body + face(x, y - 104 * s, 44 * s, dict(o, skin=skin))


# ── Les salles du QG (comme dans le jeu : bandeau du haut, mur coloré, sol, bureau, écran) ──
RW, RH = 280, 190
ROOMS = [
    dict(n='stream', wall='#8a2a3c', tag='#ff5a7a', icon='live'),
    dict(n='lan', wall='#2b4f8f', tag='#38bdf8', icon='lan'),
    dict(n='coach', wall='#1f6f6a', tag='#2dd4bf', icon='pc'),
    dict(n='merch', wall='#7a4a1e', tag='#ffb020', icon='shop'),
    dict(n='studio', wall='#6a3a8a', tag='#c084fc', icon='pc'),
    dict(n='bureau', wall='#3f6b2a', tag='#a3e635', icon='pc'),
]
SK = ['#f1c7a5', '#e0ac85', '#c68863', '#8d5a3b']
HC = ['#1f1611', '#7c3aed', '#e6c27a', '#ef4444', '#111827']


def room_svg(r, seed):
    random.seed(seed)
    w, h = RW, RH
    P = [rr(6, 34, w - 12, h - 40, 14, r['wall'], 9)]
    P.append(f'<rect x="12" y="{34 + (h - 40) * .72:.0f}" width="{w - 24}" height="{(h - 40) * .26:.0f}" fill="#000" opacity=".18"/>')
    P.append(rr(2, 4, w - 4, 34, 10, '#3b2f5c', 8))
    P.append(f'<rect x="14" y="11" width="{w * .46:.0f}" height="20" rx="9" fill="{r["tag"]}"/>')
    P.append(f'<rect x="{w - 64}" y="11" width="48" height="20" rx="9" fill="#22c55e"/>')
    cx = w / 2
    kind = r['icon']
    if kind in ('pc', 'live'):
        P.append(kid(cx - (30 if kind == 'live' else 0), h * .8, .74, random.choice(SK), dict(hair='spiky', hairc=random.choice(HC), neon=random.choice(['#22d3ee', '#ff4fd8', '#ffd23f']), shirt=random.choice(['#ff5a7a', '#6d4bff', '#ffd23f', '#22c55e']))))
        P.append(rr(cx - 92 - (30 if kind == 'live' else 0), h * .74, 184, 20, 8, '#f4d7a8', 7))
        P.append(rr(cx - 80 - (30 if kind == 'live' else 0), h * .74 + 18, 160, 26, 6, '#d9a96a', 7))
        if kind == 'pc':
            P.append(rr(cx - 36, h * .57, 72, 36, 8, '#3a3650', 7))
            P.append(f'<circle cx="{cx}" cy="{h * .57 + 18:.0f}" r="8" fill="#22d3ee"/>')
        else:
            x0 = w - 70
            P.append(f'<path d="M{x0} {h * .45} L{x0 - 18} {h * .9} M{x0} {h * .45} L{x0 + 18} {h * .9}" stroke="{OL}" stroke-width="7" stroke-linecap="round"/>{rr(x0 - 26, h * .34, 52, 34, 8, "#374151", 7)}<circle cx="{x0}" cy="{h * .34 + 17:.0f}" r="9" fill="#60a5fa" stroke="{OL}" stroke-width="5"/><circle cx="40" cy="58" r="9" fill="#ef4444"/>')
    elif kind == 'lan':
        for k in range(2):
            x = w * (.29 + k * .42)
            P.append(kid(x, h * .8, .62, random.choice(SK), dict(hair='spiky', hairc=random.choice(HC), neon='#ff4fd8' if k else '#22d3ee', shirt=random.choice(['#ff5a7a', '#6d4bff', '#ffd23f']))))
            P.append(rr(x - 52, h * .75, 104, 18, 7, '#f4d7a8', 6))
            P.append(rr(x - 22, h * .6, 44, 28, 6, '#3a3650', 6))
    elif kind == 'shop':
        P.append(f'<path d="M40 70 V150 M40 70 H130 V150" stroke="{OL}" stroke-width="7" fill="none"/>')
        for k, c in enumerate(['#ef4444', '#22d3ee', '#ffd23f']):
            P.append(f'<path d="M{52 + k * 26} 76 l-9 9 l4 30 l20 0 l4 -30 l-9 -9Z" fill="{c}" stroke="{OL}" stroke-width="4"/>')
        P.append(kid(cx + 50, h * .8, .74, random.choice(SK), dict(hair='spiky', hairc=random.choice(HC), headset=False, shirt='#ffd23f')))
        P.append(rr(cx - 10, h * .74, 150, 40, 8, '#f8fafc', 7))
    return ''.join(P)


for i, r in enumerate(ROOMS):
    render(f'room{i}', room_svg(r, i * 3 + 1), RW, RH)

# ── Le bâtiment du QG : façade, toit, enseigne lumineuse ──
TW, TH = 680, 860
pos = []
gx, gy, gapx, gapy = 40, 230, 40, 26
for f in range(3):
    for c in range(2):
        pos.append(dict(x=gx + c * (RW + gapx), y=gy + f * (RH + gapy)))
body = [f'<path d="M20 170 L340 30 L660 170Z" fill="#ef4444" stroke="{OL}" stroke-width="14" stroke-linejoin="round"/>',
        '<path d="M70 160 L340 46" stroke="#fff" stroke-width="12" stroke-linecap="round" opacity=".35"/>',
        rr(20, 160, 640, 690, 26, '#2a1f4d', 14),
        '<rect x="40" y="180" width="600" height="30" rx="10" fill="#3b2f5c"/>',
        f'<rect x="250" y="810" width="180" height="40" rx="10" fill="#1a1238" stroke="{OL}" stroke-width="8"/>']
render('tower', ''.join(body), TW, TH)
# Enseigne au néon sur le toit (une coupe), clignote en CSS
sign = (f'<g transform="translate(110 130)">{trophy(0, 0, .3, gemc="#22d3ee")}</g>')
render('sign', sign, 220, 150)

# ── Trois cartes de joueurs (bronze, or, icône) ──
SHAPE = 'M6 10 L50 2 L94 10 L94 112 L50 138 L6 112Z'
CARDS = [
    dict(n='card-b', ovr=74, top='#f6cfa8', mid='#c0753f', bot='#5c2f14', edge='#ffe2c2', skin='#e0ac85', hair='#1f1611', flag=('#002395', '#fff', '#ed2939')),
    dict(n='card-o', ovr=86, top='#fff4b0', mid='#eab52b', bot='#7a5306', edge='#fff6c9', skin='#f1c7a5', hair='#e6c27a', flag=('#c60c30', '#fff', '#c60c30')),
    dict(n='card-i', ovr=96, top='#d2dbff', mid='#5b5cf0', bot='#1e1b4b', edge='#ffe27a', skin='#c68863', hair='#111827', flag=('#002395', '#fff', '#ed2939')),
]
for c in CARDS:
    s = f'''<defs><linearGradient id="g" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="{c['top']}"/><stop offset=".5" stop-color="{c['mid']}"/><stop offset="1" stop-color="{c['bot']}"/></linearGradient>
      <linearGradient id="h" x1="0" y1="0" x2="1" y2="1"><stop offset=".25" stop-color="#fff" stop-opacity="0"/><stop offset=".45" stop-color="#fff" stop-opacity=".45"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <clipPath id="cp"><path d="{SHAPE}"/></clipPath></defs>
      <g transform="translate(4 4)"><path d="{SHAPE}" fill="#000" opacity=".3" transform="translate(2 4)"/>
      <path d="{SHAPE}" fill="url(#g)"/>
      <g clip-path="url(#cp)"><rect width="100" height="140" fill="url(#h)"/><circle cx="62" cy="56" r="30" fill="#fff" opacity=".14"/></g>
      <path d="{SHAPE}" fill="none" stroke="{OL}" stroke-width="3.2" stroke-linejoin="round"/>
      <path d="M10 13 L50 6 L90 13 L90 110 L50 133 L10 110Z" fill="none" stroke="{c['edge']}" stroke-width="1.6" opacity=".8"/>
      <text x="24" y="38" text-anchor="middle" font-family="Lilita One" font-size="24" fill="#fff" stroke="{OL}" stroke-width="2" paint-order="stroke">{c['ovr']}</text>
      <rect x="13" y="44" width="22" height="14" rx="2" fill="{c['flag'][1]}" stroke="{OL}" stroke-width="1.2"/><rect x="13" y="44" width="7.3" height="14" fill="{c['flag'][0]}"/><rect x="27.7" y="44" width="7.3" height="14" fill="{c['flag'][2]}"/>
      {face(62, 52, 20, dict(skin=c['skin'], hair='spiky', hairc=c['hair'], neon='#22d3ee'))}
      <path d="M38 96 Q38 80 52 78 H72 Q86 80 86 96Z" fill="#6d4bff" stroke="{OL}" stroke-width="1.8"/>
      <rect x="14" y="98" width="72" height="14" rx="4" fill="#000" opacity=".25"/><text x="50" y="109" text-anchor="middle" font-family="Lilita One" font-size="10" fill="#fff">PRO</text></g>'''
    render(c['n'], s, 108, 148, scale=4)

# ── La coupe (récompense) ──
render('cup', f'<g transform="translate(200 410)">{trophy(0, 0, 1.0, gemc="#ef4444")}</g>', 400, 420)
# ── Le pro (buste de l'icône) ──
im = Image.open('/home/claude/icons/pro-crop.png'); im.save(f'{OUT}/pro.webp', 'WEBP', quality=90, method=6)

json.dump(dict(tower=dict(w=TW, h=TH), room=dict(w=RW, h=RH), rooms=pos), open(f'{TMP}/load.json', 'w'))
print(json.dumps(dict(tower=dict(w=TW, h=TH), room=dict(w=RW, h=RH), rooms=pos)))
