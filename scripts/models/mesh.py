"""What the model scripts share: thinning a mesh, carrying its shading over, and soft contact shade."""
import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def thin(co, tri, mi, keep):
    """fewer triangles with the same outline"""
    me = bpy.data.meshes.new('t'); me.from_pydata(co.tolist(), [], tri.tolist())
    for _ in range(int(mi.max()) + 1): me.materials.append(bpy.data.materials.new('x'))
    me.polygons.foreach_set('material_index', mi); o = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(o)
    b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=2e-4); b.to_mesh(me); n = len(me.polygons)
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
