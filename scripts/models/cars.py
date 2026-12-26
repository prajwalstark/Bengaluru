"""Turns one openly licensed car into the hatchback, saloon and SUV of the web app.

  python scripts/models/cars.py <aisim_archer.gltf> <out folder>      needs the `bpy` package (Blender as a Python module)

The source is "aiSim Archer" from ASAM OpenMATERIAL 3D (MPL 2.0). It is reshaped to Indian sizes, mirrored to right-hand
drive, thinned out, given soft contact shade per corner and packed into vehicles.bin (read by src/world/agents/models.ts).
"""
import json, math, os, sys
import bpy, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

SRC, OUT = sys.argv[1], sys.argv[2]
ONLY = sys.argv[3].split(',') if len(sys.argv) > 3 else None

def smooth(xs, ys):
    """monotone cubic through the given points"""
    xs, ys = np.array(xs, float), np.array(ys, float); h = np.diff(xs); d = np.diff(ys) / h; m = np.empty(len(xs)); m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(xs) - 1): m[i] = 0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])
    def f(v):
        i = np.clip(np.searchsorted(xs, v) - 1, 0, len(h) - 1); t = (v - xs[i]) / h[i]; a = np.clip(t, 0, 1); b, c = a * a, a * a * a
        return (2 * c - 3 * b + 1) * ys[i] + (c - 2 * b + a) * h[i] * m[i] + (3 * b - 2 * c) * ys[i + 1] + (c - b) * h[i] * m[i + 1] + np.where(t < 0, (v - xs[0]) * m[0], 0) + np.where(t > 1, (v - xs[-1]) * m[-1], 0)
    return f

AX, BX, R0 = 1.39, -1.47, 0.38                         # axles and tyre radius of the source
def shape(L, W, r, front, rear, z, tail):
    q, e = r / R0, 0.45; Z = [(0.10, z[0]), (R0, r), (0.80, r + 0.42 * q), (1.00, z[1]), (1.53, z[2])]
    fx = smooth([-2.29, BX - e, BX + e, AX - e, AX + e, 2.29], [-L / 2, rear - e * q, rear + e * q, front - e * q, front + e * q, L / 2])
    fz, up, w = smooth(*zip(*Z)), smooth([-2.3, -2.1, -1.9, -1.7, -1.5, -1.3, -1.1, -0.8, 0], [1 + v * tail for v in (0, .30, .46, .40, .33, .22, .11, .02, 0)]), W / 1.92
    back = smooth([-2.3, -2.1, -1.9, -1.7, -1.5, -1.3, -0.9, 0], [0, -.04, -.17, -.30, -.36, -.30, 0, 0])   # carries the roof on to an upright tailgate
    def f(p):
        t = np.clip((p[:, 2] - .98) / .22, 0, 1); x, y, h = p[:, 0], p[:, 1], fz(p[:, 2]); fx2 = fx(x + back(x) * t * t * (3 - 2 * t) * tail) ; return np.stack([fx2, y * w, np.where(h > z[1], z[1] + (h - z[1]) * up(x), h)], 1)
    return dict(f=f, q=q, r=r, front=front, rear=rear, w=w)
MODELS = {
    'hatch': shape(3.72, 1.68, 0.305, 1.19, -1.18, (0.17, 0.93, 1.52), 1.0) | dict(rim=(0xb9bdc0, 6), seat=0x2b2c2f, grille=[(.50, .56, .645), (.62, .27, .42)], sill=0),
    'sedan': shape(4.42, 1.75, 0.320, 1.38, -1.25, (0.17, 0.93, 1.48), 0.0) | dict(rim=(0xc3c7ca, 6), seat=0x8a7d68, grille=[(.46, .53, .66), (.66, .27, .40)], sill=0),
    'suv':   shape(4.35, 1.82, 0.360, 1.33, -1.28, (0.22, 1.07, 1.69), 1.0) | dict(rim=(0x7d8286, 6), seat=0x3a3734, grille=[(.52, .47, .67), (.62, .24, .38)], sill=.33),
}
# triangles kept, by first match of the name: close to the viewer, along the street
KEEP = [('Body', 9500, 2600), ('Door_Front', 1100, 360), ('Door_Rim_Inner', 160, 0), ('Door_Rim_Outer', 320, 60), ('Door_Window', 59, 30), ('Door', 760, 200), ('Interior_Cabin', 2400, 0), ('Rim', 1300, 190), ('Tire', 480, 110), ('Brake', 90, 0),
        ('Seat', 330, 0), ('Steering_Wheel_Rim', 300, 0), ('Steering', 90, 0), ('Mirror_Side_Joint', 460, 70), ('Mirror_Side_View', 24, 0), ('Mirror_Side_Mount', 120, 24), ('Mirror_Rearview', 60, 0), ('Light_Covers', 700, 0), ('Windows', 1100, 360), ('Light_Case', 140, 50), ('Light', 56, 14)]

def paint(name, mat, m):
    """surface number and colour, as listed in src/world/agents/vehicles.ts"""
    if mat == 'CarPaint': return 0, 0xffffff
    if mat == 'Glass': return 4, 0x0c1216
    if mat in ('Chrome',): return m['rim'][1], m['rim'][0]
    if mat == 'Metal': return 6, 0x55585b
    if mat in ('ReflectiveChrome',): return 6, 0xd4d8db
    if mat == 'Mirror': return 6, 0x9fb0b8
    if mat == 'Grille': return 9, 0x0d0e0f
    if mat == 'Cladding': return 1, 0x1d1f21
    if mat == 'Rubber': return 1, 0x141416
    if name.startswith('Seat'): return 7, m['seat']
    if name.startswith('Interior'): return 7, 0x2a2b2e
    if 'Lens' in name:
        if 'Indicator' in name and 'Day' not in name: return (3, 0x7a1a08) if '_2' in name else (10, 0xb05a10)
        return (6, 0xd8dcdf) if 'Reverse' in name else (3, 0x7a0b08) if any(k in name for k in ('Brake', 'Tail', 'Fog')) else (2, 0xf4f6ff)
    return 1, 0x16181a

def source():
    """every mesh of the car in metres: corner positions, normals and material per triangle"""
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=SRC); bpy.context.view_layer.update(); out = []
    for o in bpy.context.scene.objects:
        if o.type != 'MESH': continue
        me = o.data; me.calc_loop_triangles(); T = me.loop_triangles; n = len(T); M = np.array(o.matrix_world)
        co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        nr = np.empty(len(me.loops) * 3); me.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3) @ np.linalg.inv(M[:3, :3])
        v, l, mi = np.empty(n * 3, int), np.empty(n * 3, int), np.empty(n, int); T.foreach_get('vertices', v); T.foreach_get('loops', l); T.foreach_get('material_index', mi)
        out.append((o.name, co, v.reshape(-1, 3), nr[l].reshape(-1, 3, 3), mi, [x.name for x in me.materials]))
    return out

def hip(m): return m['f'](np.array([[.46, 0., .95]]))[0, 0] - .43   # of whoever sits in front

def reshape(m, name, co, tri, nr):
    if name.split('_')[0] in ('Tire', 'Rim', 'Brake'):
        c = np.array([AX if co[:, 0].mean() > 0 else BX, 0, R0]); t = np.array([m['front'] if c[0] > 0 else m['rear'], 0, m['r']]); y = co[:, 1].mean(); q = m['q']
        return np.stack([(co[:, 0] - c[0]) * q + t[0], (co[:, 1] - y) * q * .94 + (y * m['w']) - math.copysign(.012, y), (co[:, 2] - c[2]) * q + t[2]], 1), nr
    # seats in front and the steering wheel keep their true size, an arm's length apart
    at = lambda x, z: m['f'](np.array([[x, 0., z]]))[0]
    if name.startswith('Steering'): return np.stack([co[:, 0] - .39 + at(.46, .95)[0], co[:, 1] * m['w'], co[:, 2] - 1 + at(.46, 1.0)[2]], 1), nr
    if name.startswith('Seat') and '_0_' in name: return np.stack([co[:, 0] - .21 + hip(m), co[:, 1] * m['w'], co[:, 2] - .55 + at(0, .55)[2]], 1), nr
    f, e = m['f'], 1e-3; p = co[tri].reshape(-1, 3); J = np.stack([(f(p + np.eye(3)[i] * e) - f(p - np.eye(3)[i] * e)) / (2 * e) for i in range(3)], 2)   # d out / d in
    n = np.einsum('nji,nj->ni', np.linalg.inv(J), nr.reshape(-1, 3)); return f(co), (n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)).reshape(-1, 3, 3)

def thin(co, tri, mi, keep):
    """fewer triangles with the same outline"""
    me = bpy.data.meshes.new('t'); me.from_pydata(co.tolist(), [], tri.tolist())
    for _ in range(int(mi.max()) + 1): me.materials.append(bpy.data.materials.new('x'))
    me.polygons.foreach_set('material_index', mi); o = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(o)
    import bmesh; b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=2e-4); b.to_mesh(me); n = len(me.polygons)
    if n > keep:
        seen = {}   # the line between two surfaces stays where it is
        for f in me.polygons:
            for v in f.vertices: seen.setdefault(v, set()).add(f.material_index)
        edge = [v for v, k in seen.items() if len(k) > 1]
        if edge: o.vertex_groups.new(name='edge').add(edge, 1, 'REPLACE')
        d = o.modifiers.new('d', 'DECIMATE'); d.ratio = keep / n; d.use_collapse_triangulate = True; d.vertex_group = 'edge' if edge else ''; d.invert_vertex_group = True; d.vertex_group_factor = 1000
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles(); T = e.loop_triangles; k = len(T)
    c, v, m2 = np.empty(len(e.vertices) * 3), np.empty(k * 3, int), np.empty(k, int); e.vertices.foreach_get('co', c); T.foreach_get('vertices', v); T.foreach_get('material_index', m2)
    bpy.data.objects.remove(o); return c.reshape(-1, 3), v.reshape(-1, 3), m2

def cut(co, tri, mi, nr, m):
    """splits the body along the edges of grille and cladding, so both end in straight lines; returns the surface of each triangle: 0 as before, 1 grille, 2 cladding"""
    planes = [(2, m['sill'], None)] if m['sill'] else []
    for w, lo, hi in m['grille']: planes += [(1, w, 1), (1, -w, 1), (2, lo, 1), (2, hi, 1)]
    P, N, M = co[tri], nr, mi
    for ax, at, front in planes:
        d = P[:, :, ax] - at; hit = (d.min(1) < -1e-5) & (d.max(1) > 1e-5)
        if front: hit &= P[:, :, 0].min(1) > 1.75
        oP, oN, oM = [P[~hit]], [N[~hit]], [M[~hit]]
        for p, n, k, e in zip(P[hit], N[hit], M[hit], d[hit]):
            i = next(i for i in range(3) if (e[i] > 0) != (e[i - 1] > 0) and (e[i] > 0) != (e[(i + 1) % 3] > 0)); a, b, c = i, (i + 1) % 3, (i + 2) % 3; u, v = e[a] / (e[a] - e[b]), e[a] / (e[a] - e[c])
            pu, pv, nu, nv = p[a] + (p[b] - p[a]) * u, p[a] + (p[c] - p[a]) * v, n[a] + (n[b] - n[a]) * u, n[a] + (n[c] - n[a]) * v
            oP.append(np.array([[p[a], pu, pv], [pu, p[b], p[c]], [pu, p[c], pv]])); oN.append(np.array([[n[a], nu, nv], [nu, n[b], n[c]], [nu, n[c], nv]])); oM.append(np.full(3, k))
        P, N, M = np.concatenate(oP), np.concatenate(oN), np.concatenate(oM)
    c = P.mean(1); g = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12); kind = np.zeros(len(P), int)
    if m['sill']: kind[c[:, 2] < m['sill']] = 2
    for w, lo, hi in m['grille']: kind[(c[:, 0] > 1.75) & (abs(c[:, 1]) < w) & (c[:, 2] > lo) & (c[:, 2] < hi) & (g[:, 0] > .2)] = 1
    q, ix = np.unique(np.round(P.reshape(-1, 3), 5), axis=0, return_inverse=True); return q, ix.reshape(-1, 3), M, N, kind

def normals(co, tri, full, ftri, fnr):
    """the shading of the full model carried over to the thin one, so highlights stay smooth"""
    t = BVHTree.FromPolygons(full.tolist(), ftri.tolist()); out = np.empty((len(tri), 3, 3))
    for i, f in enumerate(tri):
        P = co[f]; mid = P.mean(0); g = np.cross(P[1] - P[0], P[2] - P[0]); g /= max(np.linalg.norm(g), 1e-12)
        for j in range(3):
            q = Vector(P[j] * .97 + mid * .03); h = t.find_nearest(q); n = g
            if h[2] is not None:
                A = full[ftri[h[2]]]; v0, v1, v2 = A[1] - A[0], A[2] - A[0], np.array(h[0]) - A[0]; a, b, c, d, e = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; D = a * c - b * b
                if D > 1e-18: v, w = (c * d - b * e) / D, (a * e - b * d) / D; k = fnr[h[2]].T @ np.array([1 - v - w, v, w]); s = np.linalg.norm(k); n = k / s if s > 1e-6 and k @ g / s > .2 else g
            out[i, j] = n
    # corners that meet at a point share one normal unless there is an edge between them
    by = {}
    for i, f in enumerate(tri):
        for j in range(3): by.setdefault(f[j], []).append((i, j))
    for c in by.values():
        left = list(c)
        while left:
            a = out[left[0]]; near = [k for k in left if out[k] @ a > .87]; left = [k for k in left if k not in near]; n = sum(out[k] for k in near); n /= max(np.linalg.norm(n), 1e-9)
            for k in near: out[k] = n
    return out

rng = np.random.default_rng(3); u = (np.arange(48) + .5) / 48; ph = np.pi * (1 + 5 ** .5) * np.arange(48); DIRS = np.stack([np.sqrt(u) * np.cos(ph), np.sqrt(u) * np.sin(ph), np.sqrt(1 - u)], 1)
def shade(P, N, tree, reach=.9):
    """share of the sky each corner cannot see, nearer things counting more; the ground is part of it"""
    o = np.empty(len(P))
    for i, (p, n) in enumerate(zip(P, N)):
        a = np.array([0, 0, 1.]) if abs(n[2]) < .9 else np.array([1., 0, 0]); t = np.cross(a, n); t /= np.linalg.norm(t); b = np.cross(n, t); s = 0; q = Vector(p + n * .006)
        for d in DIRS @ np.stack([t, b, n]):
            h = tree.ray_cast(q, Vector(d), reach); g = p[2] / -d[2] if d[2] < -.05 else 9; r = min(h[3] if h[3] is not None else 9, g)
            if r < reach: s += (1 - r / reach) ** .7 * (.55 if r == g else 1)
        o[i] = s / len(DIRS)
    return o

def pack(P, N, part, col, occ):
    """welds equal corners; app axes are x left-to-right seen from behind mirrored, y up, z forward"""
    P = np.stack([-P[:, 1], P[:, 2], P[:, 0]], 1); N = np.stack([-N[:, 1], N[:, 2], N[:, 0]], 1)   # a mirror image, for right-hand drive: hence the reversed corners below
    rows = np.concatenate([np.round(P * 12000).astype(np.int32), np.round(np.clip(N, -1, 1) * 127).astype(np.int32), part[:, None], col, np.round(np.clip(occ, 0, 1) * 255 / 8).astype(np.int32)[:, None] * 8], 1)
    q, ix = np.unique(rows, axis=0, return_inverse=True); ix = ix.reshape(-1, 3)[:, ::-1]; ix = ix[(ix[:, 0] != ix[:, 1]) & (ix[:, 1] != ix[:, 2]) & (ix[:, 0] != ix[:, 2])]
    order = np.full(len(q), -1); flat = ix.reshape(-1); _, first = np.unique(flat, return_index=True); seq = flat[np.sort(first)]; order[seq] = np.arange(len(seq)); q, ix = q[seq], order[ix]
    return q, ix

def build(name, m, parts, level):
    full, thinned = [], []
    for n, co, tri, nr, mi, mats in parts:
        keep = next(k[1 + level] for k in KEEP if n.startswith(k[0]))
        if not keep: continue
        names, panel = list(mats), n == 'Body' or n.startswith('Door_Left') or n.startswith('Door_Right')
        if panel and level:   # along the street: thinned first, so that the cut lines cost few triangles and stay straight
            c, t, k = thin(co, tri, mi, keep); nr = normals(c, t, co, tri, nr); co, tri, mi = c, t, k
        if panel:
            co, tri, mi, nr, kind = cut(co, tri, mi, nr, m); painted = np.array([x == 'CarPaint' for x in mats])[mi]; mi = np.where(painted & (kind > 0), len(mats) - 1 + kind, mi); names += ['Grille', 'Cladding']
        c, r = reshape(m, n, co, tri, nr); f = np.cross(c[tri[:, 1]] - c[tri[:, 0]], c[tri[:, 2]] - c[tri[:, 0]]); ok = np.linalg.norm(f, axis=1) > 1e-12; tri2, r, mi2 = tri[ok], r[ok], mi[ok]
        if n in ('Windows', 'Light_Covers') or 'Window' in n:   # panes are modelled with both faces: the outer one is enough
            out = np.einsum('ij,ij->i', f[ok] / np.linalg.norm(f[ok], axis=1, keepdims=True), c[tri2].mean(1) - np.array([0, 0, .75])) > 0; tri2, r, mi2 = tri2[out], r[out], mi2[out]
        c2, t2, m2 = (c, tri2, mi2) if panel and level else thin(c, tri2, mi2, keep); N = r if panel and level else normals(c2, t2, c, tri2, r); pc = [paint(n, x, m) for x in names]
        part = np.array([p[0] for p in pc])[m2]; col = np.array([[p[1] >> 16, p[1] >> 8 & 255, p[1] & 255] for p in pc])[m2]; thinned.append((c2[t2], N, part, col))
    # number plates sit on the bumper
    P, N, part, col = (np.concatenate([t[i] for t in thinned]) for i in range(4)); body = BVHTree.FromPolygons(P.reshape(-1, 3).tolist(), np.arange(len(P) * 3).reshape(-1, 3).tolist())
    for s in (1, -1):
        z = m['r'] + .09 if s > 0 else m['f'](np.array([[-2.2, 0, .62]]))[0, 2]; h = [body.ray_cast(Vector((s * 4, y, z + dz)), Vector((-s, 0, 0))) for y in (-.25, 0, .25) for dz in (-.055, .055)]; x = max(s * k[0].x for k in h if k[0]) * s + s * .008
        c = [(x, -.25, z - .055), (x, .25, z - .055), (x, .25, z + .055), (x, -.25, z + .055)]; q = np.array([[c[0], c[1], c[2]], [c[0], c[2], c[3]]]) if s > 0 else np.array([[c[1], c[0], c[3]], [c[1], c[3], c[2]]])
        P = np.concatenate([P, q]); N = np.concatenate([N, np.tile([s, 0., 0.], (2, 3, 1))]); part = np.concatenate([part, [11, 11]]); col = np.concatenate([col, [[230, 230, 224]] * 2])
    if m['sill']:   # roof rails
        for s in (1, -1):
            L = []
            for x in np.linspace(.15, -1.35, 9):
                y = s * .60 * m['w'] / 1; q = body.ray_cast(Vector((m['f'](np.array([[x, 0, 1.5]]))[0, 0], y, 3)), Vector((0, 0, -1)))[0]; L.append(np.array([q.x, y, q.z + (.005 if x in (.15, -1.35) else .045)]))
            ring = [[p + np.array([0, math.cos(a) * .018, math.sin(a) * .016]) for a in np.arange(6) / 6 * 2 * math.pi] for p in L]
            for a, b in zip(ring, ring[1:]):
                for i in range(6):
                    j = (i + 1) % 6; q = np.array([[a[i], b[i], b[j]], [a[i], b[j], a[j]]]); nn = np.array([[0, math.cos((i + .5) / 3 * math.pi), math.sin((i + .5) / 3 * math.pi)]]); q = q if np.cross(q[0, 1] - q[0, 0], q[0, 2] - q[0, 0]) @ nn[0] > 0 else q[:, ::-1]
                    P = np.concatenate([P, q]); N = np.concatenate([N, np.tile(nn, (2, 3, 1))]); part = np.concatenate([part, [6, 6]]); col = np.concatenate([col, [[150, 156, 160]] * 2])
    solid = part != 4; tree = BVHTree.FromPolygons(P[solid].reshape(-1, 3).tolist(), np.arange(solid.sum() * 3).reshape(-1, 3).tolist()); P, N = P.reshape(-1, 3), N.reshape(-1, 3); key, back = np.unique(np.round(np.concatenate([P * 500, N * 6], 1)).astype(int), axis=0, return_index=True)[1], None
    k2, inv = np.unique(np.round(np.concatenate([P * 500, N * 6], 1)).astype(int), axis=0, return_inverse=True); occ = shade(P[key], N[key], tree)[inv.reshape(-1)]
    part, col = np.repeat(part, 3), np.repeat(col, 3, 0); res = {}
    for g, sel in (('solid', part != 4), ('glass', part == 4)):
        if level and g == 'glass': continue
        if level: sel = part >= 0
        res[g] = pack(P[sel], N[sel], part[sel], col[sel], occ[sel])
    print(name, level, {g: (len(q), len(i)) for g, (q, i) in res.items()}, 'size', np.round(P.max(0) - P.min(0), 2), flush=True); return res

parts = source(); head, blob = {}, bytearray()
def add(a):
    while len(blob) % 4: blob.append(0)
    at = len(blob); blob.extend(a.tobytes()); return at
for name, m in MODELS.items():
    if ONLY and name not in ONLY: continue
    entry = {}
    for level in (0, 1):
        for g, (q, ix) in build(name, m, parts, level).items():
            entry[f'{g}{level}'] = dict(n=len(q), i=ix.size, pos=add(q[:, :3].astype('<i2')), nrm=add(np.concatenate([q[:, 3:6], np.zeros((len(q), 1), int)], 1).astype('i1')), look=add(q[:, 6:7].astype('u1')), col=add(np.concatenate([q[:, 7:10], q[:, 10:11]], 1).astype('u1')), ix=add(ix.reshape(-1).astype('<u2' if len(q) < 65536 else '<u4')))
    # where people sit: hips of each, just above the cushion
    entry['seats'] = [[round(float(v), 3) for v in (-c[:, 1].mean(), np.percentile(c[:, 2], 55), hip(m) if '_0_' in n else m['f'](np.array([[-.93, 0., .6]]))[0, 0] + .15)] for n, co, tri, nr, *_ in parts if n.startswith('Seat_Seating') for c in [reshape(m, n, co, tri, nr)[0]]]
    entry['wheel'] = [round(float(v), 3) for v in (m['front'], m['rear'], m['r'])]; print(name, entry['seats'], entry['wheel']); head[name] = entry
h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-(len(h) + 4) % 4); path = os.path.join(OUT, 'vehicles.bin' if not ONLY else 'vehicles-test.bin'); open(path, 'wb').write(len(h).to_bytes(4, 'little') + h + blob); print(path, os.path.getsize(path) // 1000, 'kB')
