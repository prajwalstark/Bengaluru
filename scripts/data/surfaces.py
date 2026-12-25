"""Packs Poly Haven photo textures (CC0) into two images the app turns into texture arrays.

surfaces-colour.webp: how each spot differs from the average colour of its surface, so the city keeps its own paint colours.
surfaces-relief.webp: red and green hold the slope, blue the roughness.
Usage: python3 scripts/data/surfaces.py <folder with <name>_diff.jpg, _nor.jpg, _rough.jpg, _ao.jpg at 1k> public/data
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

# order matters: the numbers are used in src/world/photo.ts. The second value is how much of the texture's own colour variation stays, the third the most contrast it may have.
LAYERS = [('asphalt_04', .5, .17), ('gravel_embedded_concrete', .5, .3), ('concrete_floor_02', .5, .2), ('concrete_pavers_02', .8, .25), ('brown_mud_dry', .7, .36), ('leafy_grass', .9, .35),
          ('plaster_grey_04', .6, .15), ('cracked_concrete_wall', .8, .24), ('concrete_layers_02', .5, .14), ('red_brick', 1., .33), ('bark_brown_02', .45, .5)]
N = 512
src, out = sys.argv[1], sys.argv[2]

def load(name, kind, size=N):
    return np.asarray(Image.open(f'{src}/{name}_{kind}.jpg').convert('RGB').resize((size, size), Image.LANCZOS), np.float32) / 255

def wide(a, r):  # blur that wraps round, so tiles still meet
    n = a.shape[0]; t = np.tile(a, (3, 3)); im = Image.fromarray(np.uint8(np.clip(t * 127, 0, 255))).filter(ImageFilter.GaussianBlur(r)); return np.asarray(im, np.float32)[n:2 * n, n:2 * n] / 127

colour, relief = [], []
for name, keep, most in LAYERS:
    c = load(name, 'diff') ** 2.2 * (load(name, 'ao')[..., :1] * .6 + .4)
    grey = c @ np.array([.3, .59, .11], np.float32); mean = grey.mean()
    c = (c / c.reshape(-1, 3).mean(0)) * keep + (grey / mean)[..., None] * (1 - keep)
    low = wide(np.clip(grey / mean, 0, 2), 70)[..., None]; c = c / (low * .65 + .35)  # large blotches would give the repeat away
    c /= c.reshape(-1, 3).mean(0); c = 1 + (c - 1) * min(1, most / c.std())
    colour.append(np.sqrt(np.clip(c, 0, 2) / 2)[::-1])
    n, r = load(name, 'nor'), load(name, 'rough')[..., 0]
    relief.append(np.dstack([n[..., 0], n[..., 1], np.clip(r - r.mean() + .5, 0, 1)])[::-1])
    print(name, 'mean', c.mean().round(3), 'spread', c.std().round(3))
for stack, file, q in ((colour, 'surfaces-colour.webp', 84), (relief, 'surfaces-relief.webp', 86)):
    Image.fromarray(np.uint8(np.clip(np.vstack(stack), 0, 1) * 255 + .5)).save(f'{out}/{file}', quality=q, method=6)
