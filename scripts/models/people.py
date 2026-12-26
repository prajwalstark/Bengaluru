"""Turns one openly licensed human into the five kinds of people of the web app, with clothes draped by Blender's cloth solver.

  python scripts/models/people.py <human_example.gltf> <work folder> <kind 0-4> [keep]       one kind (keep: clothes already draped); needs the `bpy` package
  python scripts/models/people.py <human_example.gltf> <work folder> join <people.bin>      all kinds into the file of the app

The source is the human example of ASAM OpenMATERIAL 3D (MPL 2.0): it gives head, hair, arms, hands and shoes, and the body
the cloth falls on. The figure is fitted to the joints that src/world/agents/people.ts bends. Blender axes here:
x forward, y to the person's left, z up; metres.
"""
import json, math, os, sys
import bpy, bmesh, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mesh import normals, shade, thin

C = dict(Top=0, Skin=1, Legs=2, Hair=3, Saree=4, Shoe=5, Blouse=6, Bag=7, Phone=8, Wrap=9, Flower=10, Eye=11, Uniform=12, Shorts=13, Helmet=14, Face=15, Ball=16, Iris=17, Lips=18, Brow=19, Sole=20)
BODY, LEG, ARM, SKIRT, HEAD = range(5)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))

# ------------------------------------------------------------------ the open model
def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=path); out = {}
    for name in ('Body_Human', 'Hair_Short'):
        o = bpy.data.objects[name]; b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); bmesh.ops.triangulate(b, faces=b.faces); d = b.verts.layers.deform.active; g = {v.index: v.name for v in o.vertex_groups}
        co = np.array([v.co for v in b.verts]); tri = np.array([[v.index for v in f.verts] for f in b.faces]); mat = [o.data.materials[f.material_index].name for f in b.faces]; W = {n: np.zeros(len(co)) for n in g.values()}
        for v in b.verts:
            for k, x in v[d].items(): W[g[k]][v.index] = x
        out[name] = (co, tri, np.array(mat), W)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    return out

def piece(co, tri, keep):
    """the triangles chosen, with only the points they use"""
    t = tri[keep]; u, ix = np.unique(t, return_inverse=True); return u, ix.reshape(-1, 3)

# ------------------------------------------------------------------ fitting it to the app's joints
S0, E0, H0 = np.array([-.067, .182, 1.37]), np.array([-.071, .352, 1.138]), np.array([-.042, .476, .956])
def trunk(p, w):
    x, y, z = p.T; Z = np.interp(z, [0, .072, .452, .811, .93, 1.37, 1.46, 1.52, 1.8], [0, .078, .5, .895, .985, 1.402, 1.482, 1.53, 1.80])
    X = x + np.interp(z, [0, .452, .811, 1.1, 1.37, 1.5, 1.65], [.03, .04, .015, .015, .04, .03, .025]); Y = y.copy()
    if w:
        X0 = np.interp(Z, [0, .5, .9, 1.4, 1.5, 1.6], [0, 0, 0, -.015, -.03, -.01]); Y *= np.interp(Z, [.3, .75, .92, 1.0, 1.1, 1.25, 1.4, 1.47, 1.53, 1.58, 1.65, 1.8], [.97, 1.02, 1.05, .97, .84, .84, .80, .84, .82, .88, .95, .95])
        X = X0 + (X - X0) * np.interp(Z, [.3, .75, .92, 1.0, 1.1, 1.25, 1.4, 1.5, 1.56, 1.66, 1.8], [.97, 1.02, 1.08, .98, .88, .9, .88, .84, .93, .96, .97])
        X += .034 * np.exp(-((abs(Y) - .062) / .042) ** 2 - ((Z - 1.262) / .055) ** 2) * smooth(-.02, .06, X)
        X -= .22 * np.maximum(0, X - .088) * smooth(1.58, 1.60, Z) * smooth(1.665, 1.65, Z)
    return np.stack([X, Y, Z], 1)
def turn(v, a): return np.stack([v[:, 0], v[:, 1] * math.cos(a) - v[:, 2] * math.sin(a), v[:, 1] * math.sin(a) + v[:, 2] * math.cos(a)], 1)
def pose(p, W, w, t):
    """t 0: arms held out as modelled, 1: hanging; the blend of joints is that of the model"""
    out = trunk(p, w)
    for s, side in ((1, 'Left'), (-1, 'Right')):
        up = W['Upper_Arm_' + side]; lo = sum(W[b + side] for b in ('Lower_Arm_', 'Hand_', 'Full_Fingers_', 'Full_Thumb_')); m = (up + lo) > 0
        if not m.any(): continue
        q = p[m] * [1, s, 1]; S1 = trunk(S0[None], w)[0]; thick = .86 if w else 1; a0 = math.atan2(E0[1] - S0[1], S0[2] - E0[2]); b0 = math.atan2(H0[1] - E0[1], E0[2] - H0[2]); a1 = a0 + ((.20 if w else .17) - a0) * t; b1 = b0 + (.09 - b0) * t
        def limb(o, to, along, n, a): u = to - o; L = np.linalg.norm(u); u /= L; d = n - o; k = (d @ u)[:, None]; return turn(k * u * along + (d - k * u) * thick, a)
        u1 = S1 + limb(S0, E0, .92, q, a1 - a0); E1 = S1 + limb(S0, E0, .92, E0[None], a1 - a0)[0]; l1 = E1 + limb(E0, H0, 1.04 if not w else 1.0, q, b1 - b0)
        out[m] = (out[m] * [1, s, 1] * (1 - up[m] - lo[m])[:, None] + u1 * up[m][:, None] + l1 * lo[m][:, None]) * [1, s, 1]
    return out

# ------------------------------------------------------------------ small mesh tools
def vnormals(c, tri):
    g = np.cross(c[tri[:, 1]] - c[tri[:, 0]], c[tri[:, 2]] - c[tri[:, 0]]); n = np.zeros_like(c)
    for i in range(3): np.add.at(n, tri[:, i], g)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
def even(c, tri, size, *extra):
    """a cloth of points about evenly spaced"""
    me = bpy.data.meshes.new('e'); me.from_pydata(c.tolist(), [], tri.tolist()); b = bmesh.new(); b.from_mesh(me)
    for _ in range(4):
        long = [e for e in b.edges if e.calc_length() > size * 1.35]
        if not long: break
        bmesh.ops.subdivide_edges(b, edges=long, cuts=1); bmesh.ops.triangulate(b, faces=b.faces)
    bmesh.ops.beautify_fill(b, faces=b.faces, edges=b.edges); bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context='VERTS'); left = set(b.verts); parts = []
    while left:   # only the largest piece; loose scraps would fly about
        st = [left.pop()]; got = set(st)
        while st:
            for k in st.pop().link_edges:
                for v in k.verts:
                    if v in left: left.discard(v); got.add(v); st.append(v)
        parts.append(got)
    big = max(parts, key=len); bmesh.ops.delete(b, geom=[v for v in b.verts if v not in big], context='VERTS'); b.verts.index_update(); q = np.array([v.co for v in b.verts]); t = np.array([[v.index for v in f.verts] for f in b.faces]); old = tree(c, tri); near = [old.find_nearest(Vector(p)) for p in q]; ix = [min(tri[h[2]], key=lambda k: ((c[k] - p) ** 2).sum()) for h, p in zip(near, q)]
    b.free(); return (q, t, *(x[ix] for x in extra))
def trim(c, tri, *extra):
    """takes off hems that are rolled inwards (all open edges but the top one), so that a garment can be made longer from there"""
    for last in [False] * 12 + [True]:
        R = rims(tri); top = max(R, key=lambda r: c[r, 2].mean()); drop = np.zeros(len(tri), bool)
        for r in R:
            if r is top: continue
            p = c[r]; mid = p.mean(0); a = np.linalg.svd(p - mid)[2][2]; near = r
            for _ in range(5): near = np.unique(tri[np.isin(tri, near).any(1)])
            q = (c[near] - mid) @ a; wide = near
            for _ in range(4): wide = np.unique(tri[np.isin(tri, wide).any(1)])
            q *= -np.sign(((c[wide] - mid) @ a).mean()); drop |= np.isin(tri, r).any(1) & (last or q.max() > .003)
        if not drop.any(): continue
        u, t = piece(np.arange(len(c)), tri, ~drop); c = c[u]; extra = tuple(x[u] for x in extra); tri = t
    return (c, tri, *extra)
def rims(tri):
    """open edges, as closed loops of points running the way the triangles do"""
    e = {}; seen = set()
    for t in tri:
        for i in range(3): seen.add((t[i], t[(i + 1) % 3]))
    for a, b in seen:
        if (b, a) not in seen: e[a] = b
    out = []
    while e:
        a, b = e.popitem(); l = [a]
        while b != l[0] and b in e: l.append(b); b = e.pop(b)
        if len(l) > 8: out.append(np.array(l))
    return out
def grow(c, tri, rim, rows, *extra):
    """adds rows of points beyond an open edge; rows[k] holds the places of row k"""
    last = rim; T = [tri]; P = [c]; n = len(c); m = len(rim); r = np.arange(m)
    for q in rows: new = n + r; T += [np.stack([np.roll(last, -1), last, new], 1), np.stack([np.roll(last, -1), new, np.roll(new, -1)], 1)]; P.append(q); last = new; n += m
    return (np.concatenate(P), np.concatenate(T), last, *(np.concatenate([x] + [x[rim]] * len(rows)) for x in extra))
def sheet(P):
    """a grid of points rows x columns as a cloth; closed when the last column repeats"""
    n, m = P.shape[:2]; i = np.arange(n * m).reshape(n, m); a, b, c, d = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, 1:].ravel(), i[1:, :-1].ravel(); return P.reshape(-1, 3), np.concatenate([np.stack([a, d, b], 1), np.stack([b, d, c], 1)])
def tube(P): n, m = P.shape[:2]; i = np.arange(n * m).reshape(n, m); j = np.roll(i, -1, 1); a, b, c, d = i[:-1].ravel(), j[:-1].ravel(), j[1:].ravel(), i[1:].ravel(); return P.reshape(-1, 3), np.concatenate([np.stack([a, d, b], 1), np.stack([b, d, c], 1)])
def outward(c, tri, mid): # turns the whole cloth so that it faces away from the body
    g = np.cross(c[tri[:, 1]] - c[tri[:, 0]], c[tri[:, 2]] - c[tri[:, 0]]); q = c[tri].mean(1); return tri if ((q - mid(q)) * g).sum() > 0 else tri[:, ::-1]
tree = lambda c, tri: BVHTree.FromPolygons(c.tolist(), tri.tolist())
def lift(c, body, gap, hold=None):
    """no point of the cloth inside the body"""
    c = c.copy()
    for i, p in enumerate(c):
        h = body.find_nearest(Vector(p), .06)
        if h[0] is not None:
            d = (Vector(p) - h[0]).dot(h[1])
            if d < gap and (hold is None or hold[i] < .5): c[i] = p + np.array(h[1]) * (gap - d)
    return c

# ------------------------------------------------------------------ cloth
def drape(c, tri, pin, bodies, btri, frames, stretch=0., bend=.25, own=False, mass=.18, rub=8):
    """lets a cloth fall on the body; bodies are its shapes, one after the other over the middle third of the time"""
    s = bpy.context.scene; s.frame_start = 1; s.frame_end = frames; B = bpy.data.meshes.new('body'); B.from_pydata(bodies[0].tolist(), [], btri.tolist()); bo = bpy.data.objects.new('body', B); s.collection.objects.link(bo)
    if len(bodies) > 1:
        bo.shape_key_add(name='0'); f = np.linspace(frames * .2, frames * .6, len(bodies))
        for k in range(1, len(bodies)):
            sk = bo.shape_key_add(name=str(k)); sk.data.foreach_set('co', bodies[k].ravel()); sk.value = 0; sk.keyframe_insert('value', frame=f[k - 1]); sk.value = 1; sk.keyframe_insert('value', frame=f[k])
            if k < len(bodies) - 1: sk.value = 0; sk.keyframe_insert('value', frame=f[k + 1])
        a = B.shape_keys.animation_data.action
        for cu in a.layers[0].strips[0].channelbags[0].fcurves:
            for q in cu.keyframe_points: q.interpolation = 'LINEAR'
    bo.modifiers.new('hit', 'COLLISION'); bo.collision.thickness_outer = .003; bo.collision.thickness_inner = .02; bo.collision.cloth_friction = rub
    me = bpy.data.meshes.new('cloth'); me.from_pydata(c.tolist(), [], tri.tolist()); o = bpy.data.objects.new('cloth', me); s.collection.objects.link(o); g = o.vertex_groups.new(name='pin')
    for i in np.nonzero(pin > 0)[0]: g.add([int(i)], float(pin[i]), 'REPLACE')
    m = o.modifiers.new('cloth', 'CLOTH'); q = m.settings; q.quality = 5; q.mass = mass; q.tension_stiffness = q.compression_stiffness = 12; q.shear_stiffness = 4; q.bending_stiffness = bend; q.vertex_group_mass = 'pin'; q.pin_stiffness = 1; q.shrink_min = -stretch; q.air_damping = 2
    m.collision_settings.distance_min = .003; m.collision_settings.collision_quality = 2; m.collision_settings.use_self_collision = own; m.collision_settings.self_distance_min = .003; m.point_cache.frame_end = frames
    for f in range(1, frames + 1): s.frame_set(f)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); out = np.empty(len(c) * 3); e.vertices.foreach_get('co', out); bpy.data.objects.remove(o); bpy.data.objects.remove(bo); out = out.reshape(-1, 3); far = np.linalg.norm(out - c, axis=1).max(); assert far < .75, f'the cloth flew off: {far:.2f} m'; return out

# ------------------------------------------------------------------ garments
class Wardrobe:
    def __init__(self, M, w, steps=7):
        self.w = w; self.co, self.tri, self.mat, self.W = M['Body_Human']; self.co = self.iron(self.co); self.made = pose(self.co, self.W, w, 0), pose(self.co, self.W, w, 1)
        self.tri0, self.mat0 = self.tri, self.mat
        # cloth would catch on the hems of the T-shirt of the model: they are melted into the body
        S = self.mat == 'Shirt'; u, t = piece(np.arange(len(self.co)), self.tri, S); _, t2, u2 = trim(self.co[u], t, u); R = rims(t2); neck = max(R, key=lambda r: self.co[u2[r], 2].mean()); edge = self.co[u2[np.concatenate([r for r in R if r is not neck])]]; below = tree(self.co, self.tri[np.isin(self.mat, ('Skin', 'Pants'))]); co = self.co.copy()
        for i in u2:
            d = np.sqrt(((edge - co[i]) ** 2).sum(1).min())
            if d < .045: h = below.find_nearest(Vector(co[i]), .05); co[i] += 0 if h[0] is None else (np.array(h[0]) - np.array(h[1]) * .003 - co[i]) * (1 - smooth(.004, .045, d))
        self.co = co; self.tri = np.concatenate([self.tri[~S], u2[t2]]); self.mat = np.concatenate([self.mat[~S], np.full(len(t2), 'Shirt')]); self.steps = [pose(self.co, self.W, w, t) for t in np.linspace(0, 1, steps)]; self.c = self.steps[-1]; self.arm = sum(self.W[b + s] for b in ('Upper_Arm_', 'Lower_Arm_', 'Hand_', 'Full_Fingers_', 'Full_Thumb_') for s in ('Left', 'Right')); self.solid = tree(self.c, self.tri); z = self.c[self.tri][:, :, 2].mean(1); arm = self.arm[self.tri].max(1) > .5; pocket = self.pockets()
        self.upper = self.tri[(z > np.where(arm, 1.02, .5)) & (z < 1.5) & ~pocket]; self.lower = self.tri[(z < 1.12) & ~arm & ~pocket]; self.hips = tree(self.c, self.lower)
    def iron(self, co):
        """the slits of the front pockets are modelled as folds, which would crumple the cloth: flat now"""
        u, t = piece(np.arange(len(co)), self.tri, (self.mat == 'Pants') & ~self.pockets()); c = co[u].copy(); w = smooth(.79, .815, c[:, 2]) * smooth(.934, .92, c[:, 2]) * smooth(.05, .075, abs(c[:, 1])) * smooth(-.06, -.03, c[:, 0]); e = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), axis=1), axis=0); n = np.zeros(len(c)); np.add.at(n, e[:, 0], 1); np.add.at(n, e[:, 1], 1)
        for _ in range(400): m = np.zeros_like(c); np.add.at(m, e[:, 0], c[e[:, 1]]); np.add.at(m, e[:, 1], c[e[:, 0]]); c += (m / n[:, None] - c) * w[:, None]
        out = co.copy(); out[u] = c; return out
    def cut_from(self, name, low=None, at=0):
        """a garment starts as the matching part of the modelled body, arms held out"""
        a = self.made[at]; keep = self.mat0 == name
        if name == 'Pants': keep &= ~self.pockets(self.tri0, self.mat0)
        if low is not None: keep &= self.made[1][self.tri0][:, :, 2].min(1) > low
        u, t = piece(a, self.tri0, keep); return a[u], t, self.arm[u]
    def pockets(self, tri=None, mat=None):
        tri, mat = (self.tri, self.mat) if tri is None else (tri, mat); p = np.nonzero(mat == 'Pants')[0]; root = {}
        def find(x):
            while root.setdefault(x, x) != x: root[x] = root[root[x]]; x = root[x]
            return x
        for f in tri[p]: a, b, c = (find(x) for x in f); root[a] = b; root[find(c)] = b
        n = {}; k = [find(f[0]) for f in tri[p]]
        for x in k: n[x] = n.get(x, 0) + 1
        out = np.zeros(len(mat), bool); out[p] = [n[x] < 1000 for x in k]; return out

    def top(self, hem, sleeve, ease, wide=None, tucked=False, over=None, tailored=False, frames=66, bend=.25, stretch=.012, flare=1.03):
        """shirt or kurta: hem is its height above ground, sleeve how much longer than the T-shirt of the model"""
        c, t, aw = trim(*self.cut_from('Shirt', at=int(tailored))); c, t, aw = even(c, t, .017, aw); n = vnormals(c, t); z = c[:, 2]; away = smooth(1.46, 1.38, z)
        c = c + n * (.003 + away * np.interp(z, [.95, 1.1, 1.25, 1.4], ease))[:, None]; R = rims(t); neck = max(R, key=lambda r: c[r, 2].mean()); R = [r for r in R if r is not neck]; low = max(R, key=lambda r: -abs(c[r, 1].mean()))
        for r in R:
            if r is low: continue
            s = np.sign(c[r, 1].mean()); mid = c[r].mean(0); d = trunk(H0[None] * [1, s, 1], self.w)[0]; d = (H0 - S0) * [1, s, 1]; d = d if not tailored else self.c[(self.W['Lower_Arm_' + ('Left' if s > 0 else 'Right')] > .6)].mean(0) - mid; d /= np.linalg.norm(d); k = max(1, round(sleeve / .017))
            c, t, _, aw = grow(c, t, r, [mid + (c[r] - mid) * (1 + (flare - 1) * (i + 1) / k) + d * sleeve * (i + 1) / k for i in range(k)], aw)
        pin = np.zeros(len(c)); pin[neck] = 1; pin[:len(z)] = np.maximum(pin[:len(z)], smooth(1.455, 1.475, z) * (aw[:len(z)] < .05))
        if tucked:
            q = smooth(1.02, .97, c[:, 2]) * (aw < .05); mid = c[low].mean(0); c[:, :2] = c[:, :2] - (c[:, :2] - mid[:2]) * (.06 * q)[:, None]; pin[low] = 1; hem = .90
        if True:
            b = c[low].copy(); mid = b.mean(0); drop = b[:, 2].mean() - hem; k = max(1, round(drop / .018)); rows = []; r = b[:, :2] - mid[:2]; L = np.linalg.norm(r, axis=1, keepdims=True); r /= L; a = np.arctan2(r[:, 1], r[:, 0]); most = L[:, 0].copy()
            under = tree(np.concatenate([self.c, over[0]]), np.concatenate([self.lower, over[1] + len(self.c)])) if over else self.hips
            for i in range(1, k + 1):
                p = b.copy(); f = i / k; H = b[:, 2].mean() - drop * f
                if H > .72:
                    for q, (x, y) in enumerate(r):
                        h = under.ray_cast(Vector((mid[0] + x * .5, mid[1] + y * .5, H)), Vector((-x, -y, 0)), .45)
                        if h[0] is not None: most[q] = max(most[q], .5 - h[3] + .013)
                R_ = most + .010 * f
                if wide: A, B = (np.interp(H, wide[0], wide[j]) for j in (1, 2)); R_ = np.maximum(R_, 1 / np.sqrt((np.cos(a) / B) ** 2 + (np.sin(a) / A) ** 2))
                for _ in range(3): R_ = (np.roll(R_, 1) + 2 * R_ + np.roll(R_, -1)) / 4
                p[:, :2] = mid[:2] + r * R_[:, None]; p[:, 2] = b[:, 2] + (H - b[:, 2].mean()) + (b[:, 2].mean() - b[:, 2]) * f; rows.append(p)
            c = lift(c, under, .012, pin); c, t, low, aw, pin = grow(c, t, low, rows, aw, pin)
        steps, on, solid = self.steps, self.upper, self.solid
        if tailored: steps = [self.c]; pin = np.maximum(pin, np.maximum((aw > 0) * 1., smooth(1.0, 1.06, c[:, 2]))); on = self.lower   # only the skirt of it falls
        if over: n = len(self.c); steps = [np.concatenate([q, over[0]]) for q in steps]; limb = self.arm[on].max(1) > .5; on = np.concatenate([on[limb | (self.c[on][:, :, 2].mean(1) > .985)], over[1] + n]); solid = tree(steps[-1], on)   # falls over what is worn below
        out = drape(c, t, pin, steps, on, frames, stretch, bend); out = lift(out, solid, .003)
        if tucked:   # inside the waistband
            for i in np.nonzero((out[:, 2] < 1.01) & (aw < .05))[0]: h = self.hips.find_nearest(Vector(out[i])); out[i] += (np.array(h[0]) + np.array(h[1]) * .0015 - out[i]) * (1 - smooth(.99, 1.01, out[i, 2]))
        self.neck = neck; return out, t, aw
    def collar(self, c, t):
        """a stand round the neck and two folded points, laid on the finished shirt"""
        r = self.neck; p = c[r]; ax = np.array([p[:, 0].mean() - .004, 0]); a = np.arctan2(p[:, 1], p[:, 0] - ax[0]); f = abs(a) / math.pi; top = np.interp(f, [0, .25, .6, 1], [1.476, 1.488, 1.512, 1.520]); skin_ = []
        for A, z in zip(a, top): d = Vector((math.cos(A), math.sin(A), 0)); h = self.solid.ray_cast(Vector((ax[0], 0, z)) + d * .3, -d); q = h[0] if h[0] is not None else Vector((ax[0], 0, z)) + d * .06; skin_.append(np.array(q) + np.array(d) * .006)
        skin_ = np.array(skin_); d = np.stack([np.cos(a), np.sin(a), 0 * a], 1); on = tree(c, t); leaf = np.interp(f, [0, .035, .09, .2, .5, 1], [.002, .030, .050, .040, .034, .036]); rows = [p * .5 + skin_ * .5 + [0, 0, .003], skin_, skin_ + d * .005 + [0, 0, .003]]
        for k in (.35, .7, 1.):
            q = skin_ + d * (.010 + .016 * k) + np.array([0, 0, -1]) * (leaf * k)[:, None]; q = np.array([(np.array(h[0]) + np.array(h[1]) * .005) if (h := on.find_nearest(Vector(x), .05))[0] is not None and (Vector(x) - h[0]).dot(h[1]) < .005 else x for x in q]); rows.append(q)
        P = np.stack(rows); q, T = tube(P); T = outward(q, T, lambda x: np.stack([0 * x[:, 0] + ax[0], 0 * x[:, 1], x[:, 2]], 1)); return q, T
    def legs(self, radius, hem, ease=.004, cut=None, frames=45, stretch=.02, bend=.3):
        """trousers, leggings or shorts; radius of the cloth by height"""
        c, t, _ = trim(*self.cut_from('Pants', cut)); c, t = even(c, t, .018); n = vnormals(c, t); z0 = c[:, 2].copy(); c = c + n * ease; s = np.sign(c[:, 1]); below = smooth(.87, .79, z0)
        L = self.c[np.unique(self.tri[self.mat == 'Pants'])]; hs = np.linspace(.14, .78, 17); ax = {k: np.array([L[(L[:, 1] * k > 0) & (abs(L[:, 2] - h) < .022)][:, :2].mean(0) for h in hs]) for k in (1, -1)}
        A = np.stack([np.where(s > 0, np.interp(c[:, 2], hs, ax[1][:, j]), np.interp(c[:, 2], hs, ax[-1][:, j])) for j in (0, 1)], 1); r = c[:, :2] - A; l = np.maximum(np.linalg.norm(r, axis=1), 1e-6); R = np.maximum(l, np.interp(c[:, 2], *radius)); R = l + (R - l) * below; c[:, :2] = A + r * (R / l)[:, None]; c[:, 1] = np.where(z0 < .84, s * np.maximum(abs(c[:, 1]), .004), c[:, 1])
        rs = rims(t); waist = max(rs, key=lambda q: c[q, 2].mean()); pin = np.zeros(len(c)); pin[c[:, 2] > .93] = 1
        for q in rs:
            if q is waist: continue
            b = c[q]; drop = b[:, 2].mean() - hem
            if drop > .01: k = max(1, round(drop / .018)); c, t, _, pin = grow(c, t, q, [np.concatenate([b[:, :2], b[:, 2:] + (hem - b[:, 2:]) * (i + 1) / k], 1) for i in range(k)], pin)
        out = drape(c, t, pin, [self.c], self.lower, frames, stretch, bend); return lift(out, self.hips, .002), t
    def skirt(self, shape, pleats, frames=55, around=150, down=40, own=True, bend=.15):
        """a cloth wound round the hips; shape is height, half width, half depth; pleats gather in front"""
        z = np.linspace(shape[0][0], shape[-1][0], down); a = np.linspace(-math.pi, math.pi, around, endpoint=False); h, A, B = (np.array([q[i] for q in shape]) for i in range(3)); P = np.empty((down, around, 3)); most = np.zeros(around)
        for i, H in enumerate(z):
            r = 1 / np.sqrt((np.sin(a) / np.interp(-H, -h, A)) ** 2 + (np.cos(a) / np.interp(-H, -h, B)) ** 2); f = i / (down - 1)
            for j, x in enumerate(a):
                d = Vector((math.cos(x), math.sin(x), 0)); q = self.hips.ray_cast(Vector((0, 0, H)) + d * .5, -d, .5) if H > .72 else (None,)
                if q[0] is not None: most[j] = max(most[j], (q[0].xy).length + .007)
            r = np.maximum(r, most * (1 if H > .8 else .97)); n, wide, deep, at_ = pleats; g = np.exp(-(((a - at_) / wide) ** 4)); r = r + deep * (.25 + .75 * f) * (g * np.sin((a - at_) * n) + .28 * (1 - g) * np.sin(a * 9 + 1.3)) * min(1, f * 6); P[i] = np.stack([np.cos(a) * r, np.sin(a) * r, np.full(around, H)], 1)
        c, t = tube(P); t = outward(c, t, lambda q: q * [0, 0, 1]); pin = np.zeros(len(c)); pin[: around * 3] = 1; return lift(drape(c, t, pin, [self.c], self.lower, frames, 0, bend, own, rub=2), self.hips, .003), t
    def sash(self, path, under, wide=22, gather=(5, .006), frames=50, pins=(), bend=.12):
        """a long cloth laid over the shoulder: middle, half width (app axes: left, up, forward) and how far it hangs free"""
        q = np.array([[*p[0], *p[1], p[2] if len(p) > 2 else 0] for p in path], float); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q[:, :3], axis=0), axis=1))]); m = round(d[-1] / .014); s = np.linspace(0, d[-1], m); q = np.stack([np.interp(s, d, q[:, i]) for i in range(7)], 1)
        for _ in range(6): q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4
        k = np.linspace(-1, 1, wide); on = tree(*under); P = np.empty((m, wide, 3)); fold = gather[1] * (1 + np.sin(k * math.pi * gather[0]))
        for i in range(m):
            for j in range(wide):
                x = q[i, :3] + q[i, 3:6] * k[j]; v = Vector((x[2], x[0], x[1])); h = on.find_nearest(v); p = h[0] + h[1] * (.007 + fold[j]); f = q[i, 6]; out = v if (v - h[0]).dot(h[1]) > .007 else p; P[i, j] = np.array(p) * (1 - f) + np.array(out) * f
        c, t = sheet(P); g = np.cross(c[t[:, 1]] - c[t[:, 0]], c[t[:, 2]] - c[t[:, 0]]); pin = np.zeros((m, wide))
        for a, b in pins: pin[round(a * (m - 1)):round(b * (m - 1)) + 1] = 1
        n = [on.find_nearest(Vector(x))[1] for x in c[t].mean(1)]; t = t if (np.array(n) * g).sum() > 0 else t[:, ::-1]; return lift(drape(c, t, pin.ravel(), [under[0]], under[1], frames, 0, bend), on, .003), t

def scarf(R, c, t):
    """laid over the smooth body, swollen by the thickness of the kurta, then clear of the kurta itself"""
    n = vnormals(R.c, R.tri); body = R.c + n * .010; on = R.tri[(R.arm[R.tri].max(1) < .5) & (body[R.tri][:, :, 2].mean(1) > .6) & (body[R.tri][:, :, 2].mean(1) < 1.5) & ~R.pockets()]
    q, k = R.sash(DUPATTA, (body, on), 16, (3, .006), pins=((.24, .34), (.66, .76))); return lift(lift(q, tree(c, t), .004), tree(c, t), .004), k
Wardrobe.scarf = scarf

# ------------------------------------------------------------------ who wears what
STRAIGHT, SLIM, SHORT = ([0, .1, .5, .8], [.060, .062, .076, .092]), ([0, .1, .3, .5, .8], [.036, .038, .056, .066, .092]), ([.4, .8], [.108, .096])
SAREE = [(1.0, .150, .115), (.84, .186, .146), (.62, .192, .155), (.4, .204, .17), (.14, .222, .19), (.02, .232, .2)]
LUNGI = [(1.0, .150, .115), (.80, .172, .138), (.62, .174, .142), (.35, .178, .152), (.10, .184, .165)]
PALLU = [([-.135, .985, .03], [-.02, .06, -.03]), ([-.09, 1.04, .09], [-.05, .085, -.01]), ([-.03, 1.12, .12], [-.075, .085, 0]), ([.025, 1.2, .13], [-.085, .075, 0]), ([.06, 1.28, .13], [-.085, .055, 0]), ([.08, 1.35, .1], [-.07, .03, 0]), ([.088, 1.415, .05], [-.05, .012, 0]), ([.09, 1.45, -.01], [-.044, .012, 0]), ([.09, 1.42, -.075], [-.048, .01, 0]), ([.09, 1.32, -.115], [-.065, 0, 0]), ([.085, 1.18, -.13], [-.078, 0, 0], .6), ([.085, 1.02, -.14], [-.088, 0, 0], 1), ([.085, .85, -.165], [-.095, 0, 0], 1), ([.085, .66, -.175], [-.1, 0, 0], 1)]
half = [([-.1, .92, -.15], [.06, 0, 0], 1), ([-.1, 1.08, -.14], [.055, 0, 0], 1), ([-.1, 1.24, -.125], [.05, 0, 0]), ([-.098, 1.38, -.085], [.042, .005, 0]), ([-.095, 1.445, -.01], [.036, .012, 0]), ([-.088, 1.405, .06], [.034, .018, 0]), ([-.06, 1.335, .11], [.03, .034, 0]), ([-.03, 1.29, .13], [.016, .042, 0])]
flip = lambda p: ([-p[0][0], *p[0][1:]], [-p[1][0], *p[1][1:]], *p[2:])
DUPATTA = [*half, ([0, 1.275, .135], [0, .046, 0]), *(flip(p) for p in reversed(half))]

def dress(M, kind):
    """garments of one kind: name, points, triangles, share of the arm in each point"""
    w = 1 if kind in (1, 3) else 0; R = Wardrobe(M, w); out = []
    low = None
    if kind == 0: low = R.legs(STRAIGHT, .035); out.append(('trousers', *low, None))
    if kind == 2: low = R.skirt(LUNGI, (13, .5, .013, .35)); out.append(('lungi', *low, None))
    if kind == 3: low = R.legs(SLIM, .055, .003, stretch=.03, bend=.1); out.append(('trousers', *low, None))
    if kind == 4: out.append(('shorts', *R.legs(SHORT, .53, .006, .60), None))
    if kind in (0, 2): c, t, aw = R.top(.815, .05, [.030, .022, .012, .006], over=low); out += [('shirt', c, t, aw), ('collar', *R.collar(c, t), None)]
    if kind == 4: c, t, aw = R.top(0, .055, [.020, .026, .016, .007], tucked=True); out += [('shirt', c, t, aw), ('collar', *R.collar(c, t), None)]
    if kind == 3: c, t, aw = R.top(.45, .17, [.012, .008, .005, .004], ([.45, .62, .82, .95], [.222, .205, .190, .172], [.180, .165, .148, .13]), over=low, tailored=True, frames=60, bend=.15, flare=1.25); out += [('kurta', c, t, aw), ('dupatta', *R.scarf(c, t), None)]
    if kind == 1:
        t = R.cut_from('Shirt')[1]; u = np.unique(R.tri0[R.mat0 == 'Shirt']); c = R.made[1][u]; c = c + vnormals(c, t) * .002; k = R.skirt(SAREE, (16, .55, .016, .15)); t = t[c[t][:, :, 2].max(1) > .985]
        for i in np.nonzero(c[:, 2] < 1.01)[0]: h = R.hips.find_nearest(Vector(c[i])); c[i] += (np.array(h[0]) + np.array(h[1]) * .001 - c[i]) * (1 - smooth(.985, 1.01, c[i, 2]))
        out += [('blouse', c, t, R.arm[u]), ('saree', *k, None), ('pallu', *R.sash(PALLU, (np.concatenate([c, k[0]]), np.concatenate([t, k[1] + len(c)])), 24, (3, .007), pins=((0, .10), (.42, .56))), None)]
    return R, out

# ------------------------------------------------------------------ packing
KEEP = dict(head=(1900, 420), ball=(220, 24), iris=(40, 6), pupil=(24, 6), lips=(170, 30), brow=(150, 24), hair=(1000, 300), arm=(720, 170), shoe=(560, 90), sole=(120, 40),
            shirt=(2300, 640), collar=(300, 70), trousers=(1500, 420), shorts=(900, 260), kurta=(2600, 760), blouse=(1300, 380), saree=(2600, 760), pallu=(1300, 340), dupatta=(1000, 280), belt=(400, 120), lungi=(2200, 640))
PAINT = dict(head='Face', ball='Ball', iris='Iris', pupil='Pupil', lips='Lips', brow='Brow', hair='Hair', arm='Skin', shoe='Shoe', sole='Sole', shirt='Top', collar='Top', trousers='Legs', shorts='Shorts', kurta='Top', blouse='Blouse', saree='Saree', pallu='Saree', dupatta='Saree', lungi='Wrap', belt='Belt')
C['Belt'] = 22
C['Pupil'] = 21

def womanly(c):
    """narrower jaw and nose, softer brow, fuller lips"""
    c = c.copy(); x, y, z = c.T; f = smooth(.0, .05, x); jaw = smooth(1.625, 1.555, z) * smooth(1.47, 1.53, z); nose = smooth(.024, .010, abs(y)) * smooth(.085, .10, x) * smooth(1.600, 1.608, z) * smooth(1.672, 1.655, z); mouth = np.exp(-((z - 1.587) / .010) ** 2) * smooth(.034, .024, abs(y)) * f; ridge = np.exp(-((z - 1.682) / .012) ** 2) * f
    return np.stack([x - .005 * jaw * f - .005 * nose + .0015 * mouth - .0025 * ridge, y * (1 - .10 * jaw - .20 * nose - .08 * mouth), z + .006 * jaw * f * smooth(1.575, 1.55, z) + (z - 1.587) * .22 * mouth], 1)
def slim(c):
    """thinner, slightly arched brows"""
    c = c.copy(); a = abs(c[:, 1]); mid = np.interp(a, [.011, .03, .045, .055], [1.668, 1.6715, 1.6715, 1.666]); c[:, 2] = mid + .0035 + (c[:, 2] - mid) * .55 + .0016 * np.exp(-((a - .040) / .010) ** 2); return c
def belt(top, low):
    """round the waist, over the shirt and the shorts"""
    p = np.concatenate([top, low]); p = p[(p[:, 2] > .915) & (p[:, 2] < .975) & (abs(p[:, 1]) < .24)]; m = p.mean(0); q = np.arctan2(p[:, 1] - m[1], p[:, 0] - m[0]); r = np.hypot(p[:, 0] - m[0], p[:, 1] - m[1]); n = 48; a = np.arange(n) / n * 2 * math.pi - math.pi; w = np.array([np.percentile(r[abs((q - k + math.pi) % (2 * math.pi) - math.pi) < .13], 97) for k in a])
    for _ in range(3): w = np.maximum(w, (np.roll(w, 1) + np.roll(w, -1)) / 2)
    w += .003; rings = [np.stack([m[0] + np.cos(a) * (w + o), m[1] + np.sin(a) * (w + o), 0 * a + z], 1) for z, o in ((.928, -.006), (.929, .002), (.961, .002), (.962, -.006))]; c, t = tube(np.array(rings)); return c, outward(c, t, lambda x: np.array([m[0], m[1], 0]) * [1, 1, 0] + x * [0, 0, 1])

def parting(R):
    """long hair, parted in the middle and combed back, laid over the skull"""
    line = np.array([[0, .60], [.25, .56], [.5, .44], [.72, .26], [.92, .06], [1.08, -.14], [1.2, -.36], [1.34, -.40], [1.5, -.24], [1.72, -.36], [2.4, -.62], [3.15, -.72]]); mid = np.array([-.012, 0, 1.668]); rows, around = 30, 132; P = np.empty((rows, around, 3)); N = 0
    for j in range(around):
        a = j / around * 2 * math.pi; q = a if a < math.pi else a - 2 * math.pi; low = np.interp(abs(q), line[:, 0], line[:, 1])
        for i in range(rows):
            f = i / (rows - 1); e = low + (math.pi / 2 - low) * f; d = np.array([math.cos(q) * math.cos(e), math.sin(q) * math.cos(e), math.sin(e)]); h = R.solid.ray_cast(Vector(mid + d * .25), Vector(-d)); r = .25 - h[3] if h[0] is not None else .09
            side = abs(d[1]) * r; r = r * .0700 / side if side > .0700 and e < .12 else r; up = min(1, (e - low) / .32); up = .1 + .9 * math.sqrt(max(0, up)); y = d[1] * r
            thick = .013 * up * (1 - .4 * math.exp(-(y / .005) ** 2) * max(0, min(1, d[0] * 2 + .4))) + .0011 * math.sin(q * 26 + e * 7) * up; P[i, j] = mid + d * (r + thick)
    for _ in range(2): P[1:-1] = (P[1:-1] * 2 + np.roll(P, 1, 1)[1:-1] + np.roll(P, -1, 1)[1:-1]) / 4
    c, t = tube(P[::-1]); return c, outward(c, t, lambda x: 0 * x + mid)

def split(P, N, A, f):
    """cuts triangles along f = 0"""
    d = f(P); hit = (d.min(1) < -1e-5) & (d.max(1) > 1e-5); o = [[X[~hit]] for X in (P, N, A)]
    for p, n, a_, e in zip(P[hit], N[hit], A[hit], d[hit]):
        i = next(i for i in range(3) if (e[i] > 0) != (e[i - 1] > 0) and (e[i] > 0) != (e[(i + 1) % 3] > 0)); a, b, c = i, (i + 1) % 3, (i + 2) % 3; u, v = e[a] / (e[a] - e[b]), e[a] / (e[a] - e[c])
        for k, X in enumerate((p, n, a_)): x, y = X[a] + (X[b] - X[a]) * u, X[a] + (X[c] - X[a]) * v; o[k].append(np.array([[X[a], x, y], [x, X[b], X[c]], [x, X[c], y]]))
    return [np.concatenate(k) for k in o]
def neckline(front, flank, back, ax): return lambda P: np.minimum(np.interp(abs(np.arctan2(P[..., 1], P[..., 0] - ax)) / math.pi, [0, .25, .5, .8, 1], [front, front * .93, flank, back, back]) - np.hypot(P[..., 0] - ax, P[..., 1]), (P[..., 2] - 1.31) * 4)

def spread(a, t, steps=14):
    """the hold of the arm on a garment fades over a few centimetres of cloth, so that a raised arm stretches the armpit instead of tearing it"""
    e = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), axis=1), axis=0); n = np.maximum(np.bincount(e.ravel(), minlength=len(a)), 1); a = a.astype(float)
    for _ in range(steps): m = np.bincount(e[:, 0], a[e[:, 1]], len(a)) + np.bincount(e[:, 1], a[e[:, 0]], len(a)); a = (a + m / n) / 2
    return a
def share(T, a, p):
    """value at p between the three corners of a triangle"""
    k = np.linalg.lstsq(np.vstack([T.T, [1e-1] * 3]), np.append(np.array(p), 1e-1), rcond=None)[0]; k = np.clip(k, 0, None); return float(k @ a / max(k.sum(), 1e-9))

def pack(M, kind, folder):
    w = 1 if kind in (1, 3) else 0; Z = np.load(os.path.join(folder, f'kind{kind}.npz')); R = Wardrobe(M, w); c1 = R.made[1]; mat, tri = R.mat0, R.tri0; z = c1[tri][:, :, 2].mean(1); y = abs(c1[tri][:, :, 1].mean(1)); parts = []
    def own(name, keep): u, t = piece(np.arange(len(c1)), tri, keep); parts.append((name, c1[u], t, R.arm[u]))
    skin = mat == 'Skin'; own('head', skin & (z > 1.4) & (y < .13)); own('ball', mat == 'Eye'); own('iris', mat == 'Iris'); own('pupil', mat == 'Pupil'); own('lips', mat == 'Lips'); own('brow', mat == 'Brown_Hair')
    top = next(n for n in ('shirt', 'kurta', 'blouse') if n + '_c' in Z); sleeve = Z[top + '_c'][Z[top + '_aw'] > .9][:, 2].min(); arm = skin & (y > .13) & (c1[tri][:, :, 2].min(1) < sleeve + .05); own('arm', arm)
    if kind in (0, 4): own('shoe', np.isin(mat, ('Shoe_Default', 'Padding', 'Padding_2'))); own('sole', mat == 'Under_Shoe')
    if w: c, t = parting(R); parts.append(('hair', c, t, np.zeros(len(c))))
    else: h = M['Hair_Short']; parts.append(('hair', pose(h[0], h[3], w, 1), h[1], np.zeros(len(h[0]))))
    for n in ('shirt', 'collar', 'trousers', 'shorts', 'kurta', 'blouse', 'saree', 'pallu', 'dupatta', 'lungi'):
        if n + '_c' not in Z: continue
        c, t = Z[n + '_c'], Z[n + '_t']; a = Z[n + '_aw'] if n + '_aw' in Z else np.zeros(len(c))
        if n + '_aw' in Z: a = spread(a, t)
        if n == 'trousers': t = t[c[t][:, :, 2].min(1) < (.62 if kind == 3 else .93)]   # not where a shirt or kurta hides them
        parts.append((n, c, t, a))
    if kind == 4: c, t = belt(Z['shirt_c'], Z['shorts_c']); parts.append(('belt', c, t, np.zeros(len(c)))); parts = [(n, c, t[c[t][:, :, 2].mean(1) > .940] if n == 'shirt' else t[c[t][:, :, 2].mean(1) < .950] if n == 'shorts' else t, a) for n, c, t, a in parts]
    if w: parts = [(n, slim(womanly(c)) if n == 'brow' else womanly(c) if n in ('head', 'lips') else c, t, a) for n, c, t, a in parts]
    every = tree(np.concatenate([p[1] for p in parts]), np.concatenate([p[2] + k for p, k in zip(parts, np.cumsum([0] + [len(p[1]) for p in parts]))])); out = []; ax = c1[(abs(c1[:, 2] - 1.47) < .02) & (abs(c1[:, 1]) < .08)][:, 0].mean()
    for level in (0, 1):
        rows = []
        for n, c, t, aw in parts:
            f = neckline(.112, .082, .100, ax) if n == 'blouse' else neckline(.100, .074, .072, ax) if n == 'kurta' else None; low = lambda P: 1.165 - P[..., 2]; full = vnormals(c, t)[t]; ct, tt, mi = c, t, np.zeros(len(t), int)
            if f and not level:   # necklines cut in the full cloth, and kept when it is thinned
                T3 = split(c[t], full, aw[t][..., None], f); T3 = split(*T3, low) if n == 'blouse' else T3; m = T3[0].mean(1); mi = ((f(m) > 0) | ((low(m) > 0) & (T3[2].mean((1, 2)) < .3) if n == 'blouse' else False)).astype(int); ct, ix = np.unique(np.round(T3[0].reshape(-1, 3), 5), axis=0, return_inverse=True); tt = ix.reshape(-1, 3); ok = (tt[:, 0] != tt[:, 1]) & (tt[:, 1] != tt[:, 2]) & (tt[:, 0] != tt[:, 2]); tt, mi = tt[ok], mi[ok]
            c2, t2, mi = thin(ct, tt, mi, KEEP[n][level]); N = normals(c2, t2, c, t, full); flat = tree(c, t); A = np.empty(len(c2))
            vn = np.zeros((len(c2), 3)); np.add.at(vn, t2.ravel(), N.reshape(-1, 3)); vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-9)
            for i, p in enumerate(c2):   # sleeve and side touch at the armpit: take the layer that faces the same way
                near = flat.find_nearest_range(Vector(p), .02); h = min(near, key=lambda q: q[3] + .02 * (1 - q[1].dot(Vector(vn[i])))) if near else flat.find_nearest(Vector(p)); A[i] = share(c[t[h[2]]], aw[t[h[2]]], h[0]) if h[2] is not None else 0
            P, A = c2[t2], A[t2][..., None]; col = np.full(len(P), C[PAINT[n]])
            if kind == 4 and n in ('shirt', 'collar'): col[:] = C['Uniform']
            if f and level: P, N, A = split(P, N, A, f); m = P.mean(1); mi = ((f(m) > 0) | ((low(m) > 0) & (A.mean((1, 2)) < .3) if n == 'blouse' else False)).astype(int)
            if f: col = np.where(mi > 0, C['Skin'], C[PAINT[n]])
            N = N / np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9); x, y, z = P[..., 0], P[..., 1], P[..., 2]; A = A[..., 0]; s = np.where(y >= 0, 1, -1); joint, soft, side = np.zeros(z.shape, int), np.zeros(z.shape), np.zeros(z.shape, int)
            if n in ('head', 'ball', 'iris', 'pupil', 'lips', 'brow', 'hair'): joint[:] = HEAD; soft = 1 - smooth(1.465, 1.55, z)
            elif n == 'arm': joint[:] = ARM; side = s; soft = 1 - A
            elif n in ('shoe', 'sole', 'trousers', 'shorts'): joint[:] = LEG; side = s
            elif n in ('saree', 'lungi'): joint[:] = SKIRT
            elif n in ('shirt', 'kurta', 'blouse'):
                m = A > .02; joint = np.where(m, ARM, np.where((z < 1.0) & (n != 'blouse') & (kind != 4), SKIRT, BODY)); side = np.where(m, s, 0); soft = np.where(m, 1 - A, 0)
            q = np.concatenate([P.reshape(-1, 3), N.reshape(-1, 3)], 1); u, ix = np.unique(np.round(q, 4), axis=0, return_inverse=True); occ = shade(u[:, :3], u[:, 3:], every, .4)[ix.reshape(-1)] if n not in ('ball', 'iris', 'pupil', 'lips', 'brow') else np.full(len(q), .1)
            rows.append(np.concatenate([np.round(np.stack([y, z, x], -1).reshape(-1, 3) * 12000), np.round(N[..., [1, 2, 0]].reshape(-1, 3) * 127), np.repeat(col, 3)[:, None], joint.reshape(-1, 1), side.reshape(-1, 1), np.round(np.clip(soft, 0, .98).reshape(-1, 1) * 250), np.round((1 - .9 * np.clip(occ, 0, 1)) * 255 / 6)[:, None] * 6], 1).astype(np.int32))
        q, ix = np.unique(np.concatenate(rows), axis=0, return_inverse=True); ix = ix.reshape(-1, 3); ix = ix[(ix[:, 0] != ix[:, 1]) & (ix[:, 1] != ix[:, 2]) & (ix[:, 0] != ix[:, 2])]; flat = ix.reshape(-1); _, first = np.unique(flat, return_index=True); seq = flat[np.sort(first)]; order = np.full(len(q), -1); order[seq] = np.arange(len(seq)); out.append((q[seq], order[ix])); print(kind, level, len(seq), 'points', len(ix), 'triangles', flush=True)
    return out

if __name__ == '__main__':
    M = load(sys.argv[1]); folder = sys.argv[2]
    if sys.argv[3] == 'join':   # all kinds into one file for the app
        blob, head = b'', []
        for k in range(5):
            Z = np.load(os.path.join(folder, f'pack{k}.npz'))
            for l in (0, 1):
                q, t = Z[f'q{l}'], Z[f't{l}']; e = dict(kind=k, level=l, points=len(q), corners=t.size, at=len(blob)); blob += q[:, :3].astype('<i2').tobytes(); blob += b'\0' * (-len(blob) % 4); blob += q[:, 3:6].astype('i1').tobytes() + q[:, 6:8].astype('u1').tobytes() + q[:, 8].astype('i1').tobytes() + q[:, 9:].astype('u1').tobytes(); blob += b'\0' * (-len(blob) % 4); blob += t.astype('<u2').tobytes(); blob += b'\0' * (-len(blob) % 4); head.append(e)
        h = json.dumps(head).encode(); h += b' ' * (-(len(h) + 4) % 4); open(sys.argv[4], 'wb').write(len(h).to_bytes(4, 'little') + h + blob); print(sys.argv[4], (len(h) + len(blob)) // 1000, 'kB')
    else:
        k = int(sys.argv[3])
        if 'keep' not in sys.argv: R, G = dress(M, k); np.savez(os.path.join(folder, f'kind{k}.npz'), **{f'{n}_{q}': v for n, *a in G for q, v in zip(('c', 't', 'aw'), a) if v is not None}); print(k, [(n, len(c)) for n, c, *_ in G])
        np.savez(os.path.join(folder, f'pack{k}.npz'), **{f'{a}{l}': v for l, r in enumerate(pack(M, k, folder)) for a, v in zip('qt', r)})
