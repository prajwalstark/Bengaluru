"""Builds the leaf sheet for the trees: four sprays, each growing from the middle of its lower edge.

Feathery (rain tree, gulmohar) and broad (mango, honge, tabebuia) sprays are put together from leaves photographed by Poly Haven (CC0);
ashoka uses the same broad leaves, drawn narrow and hanging. The coconut frond is drawn, because no photograph of one is available there.
Usage: python3 scripts/data/leaves.py <folder with jacaranda_tree_leaves_* and island_tree_01_leaves_* at 1k> public/data
"""
import math
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

src, out = sys.argv[1], sys.argv[2]
W, CELL = 1024, 512
rng = np.random.default_rng(11)

def pieces(name, turn, whole=False):
    """cuts a sheet into single leaves, each with its stem at the bottom"""
    rgb = np.asarray(Image.open(f'{src}/{name}_leaves_diff_1k.png').convert('RGB'))
    a = np.asarray(Image.open(f'{src}/{name}_leaves_alpha_1k.png').convert('L'))
    lab, n = ndimage.label(ndimage.binary_dilation(a > 100, iterations=2)); got = []
    for i, box in enumerate(ndimage.find_objects(lab)):
        m = lab[box] == i + 1
        if m.sum() < 9000: continue
        if whole:  # bits of other pictures cling to some leaves: keep the largest piece that is still there after thinning
            core, k = ndimage.label(ndimage.binary_opening(m & (a[box] > 100), iterations=9)); size = ndimage.sum(core > 0, core, range(1, k + 1))
            m = ndimage.binary_dilation(core == 1 + int(np.argmax(size)), iterations=11) & m; r = rgb[box].astype(int); m &= ~((r.min(-1) > 150) | (r[..., 2] > r[..., 1]))
        im = Image.fromarray(np.dstack([rgb[box], np.where(m, a[box], 0).astype('u1')]), 'RGBA'); got.append(im)
    return [im.rotate(turn(k), expand=True) for k, im in enumerate(got)]

feather = pieces('jacaranda_tree', lambda k: 90)
for k, im in enumerate(feather):  # the stem end is the thin one: turn the sprig round where it came out on top
    a = np.asarray(im)[..., 3] > 100; h = a.shape[0]
    if a[:h // 6].sum() < a[-h // 6:].sum(): feather[k] = im.rotate(180)
broad = pieces('island_tree_01', lambda k: 0, True)
print('feathery leaves', len(feather), 'broad leaves', len(broad))

def put(sheet, leaf, x, y, ang, length, narrow=1., shade=1.):
    """stem at x, y; ang is measured from straight up, clockwise"""
    k = length / leaf.height; im = leaf.resize((max(2, int(leaf.width * k * narrow)), max(2, int(length))), Image.LANCZOS)
    r, g, b, a = im.split(); im = Image.merge('RGBA', [c.point(lambda v: min(255, int(v * shade))) for c in (r, g, b)] + [a])
    pad = Image.new('RGBA', (im.width, im.height * 2)); pad.paste(im, (0, 0))  # turn about the stem
    pad = pad.rotate(-math.degrees(ang), expand=True, resample=Image.BICUBIC); layer = Image.new('RGBA', sheet.size); layer.paste(pad, (int(x - pad.width / 2), int(y - pad.height / 2))); sheet.alpha_composite(layer)

def twig(sheet, pts, w, col=(92, 74, 50, 255)):
    ImageDraw.Draw(sheet).line([tuple(p) for p in pts], fill=col, width=w, joint='curve')

def spray(leaves, twigs, length, spread, narrow=1.):
    s = Image.new('RGBA', (W, W)); todo = []
    for x0, y0, ang, L, n in twigs:
        pts = []; a = ang
        for j in range(n + 1):
            pts.append((x0, y0)); x0 += math.sin(a) * L / n; y0 -= math.cos(a) * L / n; a += rng.normal(0, .05)
        twig(s, pts, 5)
        for j in range(1, n + 1):
            side = 1 if j % 2 else -1; t = j / n; tip = j == n
            todo.append((rng.random() * .5 + t * .5, pts[j], ang + (0 if tip else side * (spread + rng.normal(0, .18))), length * (1.05 - .25 * t) * rng.uniform(.82, 1.12)))
    todo.sort(key=lambda q: q[0])
    for i, (z, p, a, l) in enumerate(todo): put(s, leaves[int(rng.integers(len(leaves)))], *p, a, l, narrow * rng.uniform(.85, 1.1), .62 + .42 * i / len(todo))
    return s

mid = W / 2
fan = lambda y, a, L, n: [(mid, W - y, -a, L, n), (mid, W - y - 25, a, L, n)]
S_feather = spray(feather, [(mid, W - 14, 0, 700, 9), *fan(90, 1.15, 300, 4), *fan(170, .75, 430, 5), *fan(330, .95, 330, 4), *fan(470, .5, 260, 3)], 330, .95)
S_broad = spray(broad, [(mid, W - 14, 0, 830, 17), *fan(70, 1.2, 380, 9), *fan(130, .8, 560, 12), *fan(270, 1.05, 420, 9), *fan(330, .45, 500, 10), *fan(480, .9, 320, 7)], 190, .85)
S_ashoka = spray(broad, [(mid, W - 14, 0, 840, 19), *fan(60, .7, 560, 13), *fan(110, .38, 700, 16), *fan(260, .62, 480, 11), *fan(380, .3, 480, 11)], 235, .42, .45)

def frond():
    s = Image.new('RGBA', (W, W)); d = ImageDraw.Draw(s)
    for j in range(74):
        t = j / 73; y = W - 60 - t * (W - 190); reach = 470 * math.sin(math.pi * (.16 + .80 * t)) ** .7
        for side in (-1, 1):
            a = 1.18 - .62 * t + rng.normal(0, .045); L = reach * rng.uniform(.9, 1.03); ex, ey = mid + side * math.sin(a) * L, y - math.cos(a) * L; w = 6.6 - 2.4 * t; v = rng.uniform(.72, 1.1)
            nx, ny = math.cos(a) * w, side * math.sin(a) * w; mx, my = mid + (ex - mid) * .45, y + (ey - y) * .45 - 5
            d.polygon([(mid, y + w * .6), (mx + side * nx * .2, my + w), (ex, ey), (mx - side * nx * .2, my - w), (mid, y - w * .6)], fill=(int(74 * v), int(104 * v), int(36 * v), 255))
            d.line([(mid, y), (mx, my), (ex, ey)], fill=(int(108 * v), int(138 * v), int(62 * v), 255), width=2)
    d.polygon([(mid - 9, W), (mid + 9, W), (mid + 2, 70), (mid - 2, 70)], fill=(140, 138, 74, 255)); return s

# brightness and hue each spray should average in linear light; every tree then varies around this
GOAL = [(.080, .135, .036), (.066, .122, .032), (.047, .105, .030), (.092, .142, .046)]
sheet = np.zeros((W, W, 4), np.float32)
for i, (s, goal) in enumerate(zip((S_feather, S_broad, S_ashoka, frond()), GOAL)):
    edge = np.asarray(s.resize((CELL, CELL), Image.LANCZOS), np.float32) / 255; a = edge[..., 3]; c = edge[..., :3] ** 2.2
    a[:4] = a[-1:] = 0; a[:, :4] = a[:, -4:] = 0; m = a > .5; c = c * (np.array(goal) / c[m].mean(0)) * .8 + np.array(goal) * (c @ np.array([.3, .59, .11]) / (c[m] @ np.array([.3, .59, .11])).mean())[..., None] * .2
    near = ndimage.distance_transform_edt(~m, return_distances=False, return_indices=True); c = c[near[0], near[1]]  # leaf colour runs on under the cut-out, so edges stay green when shrunk
    y, x = (i // 2) * CELL, (i % 2) * CELL; sheet[y:y + CELL, x:x + CELL, :3] = np.clip(c * 3, 0, 1) ** (1 / 2.2); sheet[y:y + CELL, x:x + CELL, 3] = a; print(['feather', 'broad', 'ashoka', 'palm'][i], 'covers', round(float(m.mean()), 2))
Image.fromarray(np.uint8(np.clip(sheet, 0, 1) * 255 + .5), 'RGBA').save(f'{out}/leaves.webp', quality=82, alpha_quality=80, method=6, exact=True)
