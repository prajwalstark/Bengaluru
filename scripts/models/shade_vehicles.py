"""Soft contact shade for the vehicles that are drawn in code: no openly licensed model of an Indian auto, bus or scooter was found.

  node scripts/models/shade_vehicles.mjs http://127.0.0.1:5173 shapes.json
  python scripts/models/shade_vehicles.py shapes.json public/data/shade.bin        needs the `bpy` package
"""
import json, os, sys
import numpy as np
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

def one(e):
    from mathutils.bvhtree import BVHTree
    from mesh import shade
    f = lambda a: np.array(a, float).reshape(-1, 3)[:, [0, 2, 1]] * [1, -1, 1]   # y up to z up
    P, N, T = f(e['p']), f(e['n']), np.array(e['i']).reshape(-1, 3); N[np.linalg.norm(N, axis=1) < .5] = [0, 0, 1]; N /= np.linalg.norm(N, axis=1, keepdims=True); tree = BVHTree.FromPolygons(P.tolist(), T.tolist())
    # corners of these plain shapes sit where parts meet, so the shade is measured on the panels around them: half-way to the middle, and close to the corner
    q, ix = np.unique(np.round(np.concatenate([P, N], 1), 3), axis=0, return_inverse=True); ix = ix.reshape(-1); near = [[] for _ in q]
    for t in T:
        for v in t: near[ix[v]].append(P[t].mean(0))
    S, M, own = [], [], []
    for k, l in enumerate(near):
        for m in l[:: max(1, len(l) // 3)][:3]:
            for w in (.12, .6): S.append(q[k, :3] * (1 - w) + m * w); M.append(q[k, 3:]); own.append(k)
    M = np.array(M); M /= np.linalg.norm(M, axis=1, keepdims=True); o = shade(np.array(S) + M * .01, M, tree, .6); own = np.array(own); r = np.bincount(own, o, len(q)) / np.maximum(np.bincount(own, minlength=len(q)), 1); return np.round(np.clip((r[ix] - .3) * {3: .9, 6: .8}.get(e['kind'], .5), 0, .6) * 255).astype('u1')

if __name__ == '__main__':
    import bpy  # noqa: F401 (brings mathutils along)
    E = json.load(open(sys.argv[1]))
    with Pool(3) as p: R = p.map(one, E, 1)
    head, blob = [], b''
    for e, o in zip(E, R): head.append(dict(kind=e['kind'], level=e['level'], points=len(o), at=len(blob))); blob += o.tobytes(); print(e['kind'], e['level'], len(o), 'mean', round(o.mean() / 255, 2))
    h = json.dumps(head).encode(); h += b' ' * (-(len(h) + 4) % 4); open(sys.argv[2], 'wb').write(len(h).to_bytes(4, 'little') + h + blob); print((len(h) + len(blob)) // 1000, 'kB')
