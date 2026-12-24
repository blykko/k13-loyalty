"""Rayons de l'ouverture des packs : images fixes, tournées par le téléphone (aucun canvas)."""
import numpy as np, os
from PIL import Image
OUT = os.path.join(os.path.dirname(__file__), '../../../frontend/public/img/app/pack')
COL = {'base': (205,190,255), 'bronze': (236,160,108), 'argent': (214,226,245), 'or': (255,204,64), 'legende': (45,230,200), 'icone': (140,165,255), 'coach': (180,150,255)}
S = 512; y, x = np.mgrid[0:S, 0:S] - (S - 1) / 2
r = np.hypot(x, y) / (S / 2); a = np.arctan2(y, x)
d = np.abs((a / (2 * np.pi) * 18 + .5) % 1 - .5) / 18 * 2 * np.pi          # angle au rayon le plus proche
soft = np.maximum(.004, .9 / np.maximum(1, r * S / 2))
al = np.clip((.07 - d) / soft + .5, 0, 1) * np.clip(1 - r, 0, 1) ** 1.1
for k, c in COL.items():
    im = np.zeros((S, S, 4), np.uint8); im[..., :3] = c; im[..., 3] = (al * 255).astype(np.uint8)
    Image.fromarray(im).save(f'{OUT}/rays-{k}.webp', quality=70, method=6)
