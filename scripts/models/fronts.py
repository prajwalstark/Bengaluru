"""Things on the walls of the street buildings, prepared in Blender from Poly Haven models (CC0): window frames, doors,
shop shutters, air conditioners, potted plants, plastic chairs and crates. Every item is thinned, gets soft contact shade
baked in and a tile of one shared picture; Fronts.tsx puts them where the walls already show a window or a door.

  python scripts/models/fronts.py <folder with the Poly Haven models> <public/data>        needs the `bpy` package
"""
import bpy, bmesh, json, os, sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mesh import normals, shade

SRC, OUT = sys.argv[1], sys.argv[2]
SIZE = 2048
FACADE = 'modular_urban_apartments_facade'
# picture, tile in the shared one (x, y, side in 256ths), how it is treated: 'paint' leaves only light and dark, so that any colour can be laid over it; 'wire' is a mask
TILES = dict(objects=(f'{FACADE}/textures/{FACADE}_objects', 0, 0, 4, 'paint'), trim=(f'{FACADE}/textures/{FACADE}_trim_01', 4, 4, 1, 'paint'),
             ac1=('exterior_aircon_unit/textures/exterior_aircon_unit_01', 4, 0, 2, ''), ac2=('exterior_aircon_unit/textures/exterior_aircon_unit_01', 6, 0, 2, 'wire'), rust1=('exterior_aircon_unit/textures/exterior_aircon_unit_rusted_01', 4, 2, 2, ''), rust2=('exterior_aircon_unit/textures/exterior_aircon_unit_rusted_02', 6, 2, 2, 'wire'),
             shutter=('rollershutter_window_02/textures/rollershutter_window_02', 0, 4, 2, 'paint'), chair=('plastic_monobloc_chair_01/textures/plastic_monobloc_chair_01', 2, 4, 2, 'paint'), crate=('plastic_crate_02/textures/plastic_crate_02', 0, 6, 2, 'paint'), plant=('anthurium_botany_01/textures/anthurium_botany_01', 2, 6, 2, ''), pot=('planter_pot_clay/textures/planter_pot_clay', 5, 4, 1, ''))
TILE_OF = {f'{FACADE}_objects': 'objects', f'{FACADE}_trim_01': 'trim', 'exterior_aircon_unit_01': 'ac1', 'exterior_aircon_unit_02': 'ac2', 'exterior_aircon_unit_rusted_01': 'rust1', 'exterior_aircon_unit_rusted_02': 'rust2', 'rollershutter_window_02': 'shutter', 'plastic_monobloc_chair_01': 'chair', 'plastic_crate_02': 'crate', 'planter_pot_clay': 'pot'}

def picture(path):
    im = bpy.data.images.load(path); a = np.empty(im.size[0] * im.size[1] * 4, 'f4'); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_get(a); a = a.reshape(im.size[1], im.size[0], 4)[..., :3]; bpy.data.images.remove(im); return a   # first row is the bottom one
def shrink(a, n):
    k = a.shape[0] // n; return a.reshape(n, k, n, k, 3).mean((1, 3)) if k > 1 else a if k == 1 else a.repeat(n // a.shape[0], 0).repeat(n // a.shape[1], 1)
def atlas():
    A = np.full((SIZE, SIZE, 3), .5, 'f4')
    for name, (base, x, y, s, how) in TILES.items():
        n = s * SIZE // 8; d = os.path.dirname(os.path.join(SRC, base)); stem = os.path.basename(base); pick = lambda *k: next((os.path.join(d, f) for f in sorted(os.listdir(d)) for q in k if f.startswith(f'{stem}_{q}')), None)
        if how == 'wire': A[y * SIZE // 8:y * SIZE // 8 + n, x * SIZE // 8:x * SIZE // 8 + n] = .12 + .55 * shrink(picture(pick('opacity')), n); continue   # wire mesh: a mask, light on a dark opening
        c = shrink(picture(pick('diff')) ** 2.2, n); ao = pick('arm', 'ao'); c = c * (.35 + .65 * shrink(picture(ao), n)[..., :1]) if ao else c
        if how == 'paint': l = c @ np.array([.2126, .7152, .0722]); m = np.percentile(l, 60); c = np.clip((l / m) ** .8 * .62, .03, 1)[..., None].repeat(3, 2)
        A[y * SIZE // 8:y * SIZE // 8 + n, x * SIZE // 8:x * SIZE // 8 + n] = np.clip(c, 0, 1) ** (1 / 2.2)
    im = bpy.data.images.new('atlas', SIZE, SIZE); im.pixels.foreach_set(np.concatenate([A, np.ones((SIZE, SIZE, 1), 'f4')], 2).ravel()); im.filepath_raw = os.path.join(OUT, 'fronts.webp'); im.file_format = 'WEBP'; im.save(quality=84); print('fronts.webp', os.path.getsize(im.filepath_raw) // 1000, 'kB', flush=True)

class Item:
    """corner soup: positions (x along the wall, y out of it, z up), picture coordinates, tile"""
    def __init__(s, P, U): s.P, s.U = P, U
    def __add__(s, o): return Item(np.concatenate([s.P, o.P]), np.concatenate([s.U, o.U]))
    def at(s, f): return Item(np.stack(f(*[s.P[..., i] for i in range(3)]), -1).astype(float), s.U)
    def only(s, k): return Item(s.P[k], s.U[k])
    def flip(s): return Item(s.P[:, ::-1], s.U[:, ::-1])

def take(asset, name, keep, skip=(), wild=None):
    """one object of a model, thinned with its picture coordinates kept; loose bits smaller than a coin are left out"""
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, asset, f'{asset}.gltf')); o = next(o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name.strip() == name.strip()); me = o.data; me.transform(o.matrix_world); o.parent = None; o.matrix_world.identity()
    b = bmesh.new(); b.from_mesh(me); names = [m.name.split('.')[0] for m in me.materials]; bmesh.ops.delete(b, geom=[f for f in b.faces if any(s in names[f.material_index] for s in ('glass', *skip))], context='FACES'); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-4)
    seen, small = set(), []
    for f in b.faces:
        if f in seen: continue
        isle, todo = [], [f]; seen.add(f)
        while todo:
            g = todo.pop(); isle.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in seen: seen.add(h); todo.append(h)
        if sum(g.calc_area() for g in isle) < 9e-4: small += isle
    bmesh.ops.delete(b, geom=small, context='FACES'); b.to_mesh(me); n = sum(len(p.vertices) - 2 for p in me.polygons)
    if n > keep: d = o.modifiers.new('d', 'DECIMATE'); d.ratio = keep / n; d.use_collapse_triangulate = True
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles(); T = e.loop_triangles; k = len(T); co, v, l, mi = np.empty(len(e.vertices) * 3), np.empty(k * 3, int), np.empty(k * 3, int), np.empty(k, int)
    e.vertices.foreach_get('co', co); T.foreach_get('vertices', v); T.foreach_get('loops', l); T.foreach_get('material_index', mi); uv = np.empty(len(e.loops) * 2); e.uv_layers[0].data.foreach_get('uv', uv); U = uv.reshape(-1, 2)[l].reshape(-1, 3, 2)
    U = np.clip(U - np.floor(U.min(1, keepdims=True) + 1e-4), .002, .998)
    for t in range(k): _, x, y, s, _ = TILES[TILE_OF.get(names[mi[t]], wild)]; U[t] = (U[t] * s + [x, y]) / 8
    print('  ', name, n, '->', k, flush=True); return Item(co.reshape(-1, 3)[v].reshape(-1, 3, 3), U)

def box(x0, x1, y0, y1, z0, z1, uv=(.25, .3)):
    """a steel bar: front, two sides and the top"""
    q = lambda *c: [[c[0], c[1], c[2]], [c[0], c[2], c[3]]]; A = [(x0, y1), (x1, y1), (x1, y0), (x0, y0)]; t = []
    t += q((x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)); t += q((x1, y1, z0), (x1, y1, z1), (x1, y0, z1), (x1, y0, z0)); t += q((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)); t += q((x0, y1, z1), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1)); P = np.array(t, float); return Item(P, np.full((len(P), 3, 2), uv))

def finish(it, wall, tree_extra=None):
    """shading, contact shade and one table of points; local x runs against the wall direction, so that the axes stay right-handed"""
    if wall: it = it.only(it.P[..., 1].max(1) > .002)
    co, ix = np.unique(np.round(it.P.reshape(-1, 3), 4), axis=0, return_inverse=True); tri = ix.reshape(-1, 3); ok = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2]); tri, U = tri[ok], it.U[ok]; g = np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]]); g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12); N = normals(co, tri, co, tri, g[:, None].repeat(3, 1))
    V, T = co.tolist(), tri.tolist()
    if wall: k = len(V); V += [[-3, 0, -3], [3, 0, -3], [3, 0, 5], [-3, 0, 5]]; T += [[k, k + 1, k + 2], [k, k + 2, k + 3]]
    tree = BVHTree.FromPolygons(V, T); P = co[tri].reshape(-1, 3); n = N.reshape(-1, 3); occ = shade(P + np.array([0, 0, 5.]) * 0, n, tree, .35)
    row = np.concatenate([np.round(P[:, [0, 2, 1]] * [-8000, 8000, 8000]), np.round(n[:, [0, 2, 1]] * [-127, 127, 127]), np.round((1 - .85 * np.clip(occ, 0, 1)) * 51)[:, None] * 5, np.round(U.reshape(-1, 2) * 65535)], 1).astype(np.int64); q, ix = np.unique(row, axis=0, return_inverse=True); return q, ix.reshape(-1, 3)

def items():
    E = {}; a = take(FACADE, 'window_centered_small_03', 230, ('trim',)); s = take(FACADE, 'window_centered_small_03', 60, ('objects',)); c = lambda I: [(I.P[..., i].min() + I.P[..., i].max()) / 2 for i in range(3)]
    x0, _, _ = c(a); lo, hi = a.P[..., 2].min(), a.P[..., 2].max(); w = a.P[..., 0].max() - a.P[..., 0].min(); s = s.only(s.P[..., 2].max(1) < lo + .06)
    for n in (2, 3):   # opening of 1.9 x 1.5 m; a small ventilator over tall panes
        W, one = 1.9, 1.9 / n; f = lambda k: a.at(lambda x, y, z: ((x - x0) / w * (one + .02) + (k - (n - 1) / 2) * one, .178 - y, np.interp((z - lo) / (hi - lo), [0, .56, 1], [0, .73, 1]) * 1.5)); it = f(0)
        for k in range(1, n): it = it + f(k)
        if len(s.P): it = it + s.at(lambda x, y, z: ((x - x0) / .84 * (W + .1), .075 - (y + .04) * .6, (z - lo) * 1.2 + .0))
        it = it.flip(); E[f'win{n}'] = (it, 1); g = it   # flip: depth was turned round
        for i in range(17): x = -W / 2 + .05 + i * (W - .1) / 16; g = g + box(x - .006, x + .006, .078, .090, .03, 1.47)
        for z in (.36, .74, 1.11): g = g + box(-W / 2, W / 2, .070, .082, z - .009, z + .009)
        E[f'grill{n}'] = (g, 1)
    d = take(FACADE, 'door_offset_small_01', 420); x, _, _ = c(d); E['door'] = (d.at(lambda X, Y, Z: ((X - x) / 1.12 * 1.12, (.172 - Y) * .5, Z / 2.26 * 2.2)).flip(), 1)
    r = take('rollershutter_window_02', 'rollershutter_window_02', 420); x, _, _ = c(r); hi = r.P[..., 1].max(); E['shutter'] = (r.at(lambda X, Y, Z: (X - x, hi - Y - .02, Z)).flip(), 1)
    for k, nm in (('ac', 'exterior_aircon_unit'), ('acold', 'exterior_aircon_unit_rusted')):
        i = take('exterior_aircon_unit', nm, 1000); i = i.only(i.P[..., 2].min(1) > -.12); x, _, _ = c(i); hi = i.P[..., 1].max(); lo = i.P[..., 2].min(); E[k] = (i.at(lambda X, Y, Z: (X - x, hi - Y + .02, Z - lo)).flip(), 1)
    p = take('planter_pot_clay', bpy_first('planter_pot_clay'), 170); x, y, _ = c(p); p = p.at(lambda X, Y, Z: (X - x, Y - y, Z - p.P[..., 2].min())); top = p.P[..., 2].max()
    for k, nm, n in (('plant', 'anthurium_botany_01_a', 700), ('plant2', 'anthurium_botany_01_b', 620)):
        q = take('anthurium_botany_01', nm, n, wild='plant'); x, y, _ = c(q); z0 = q.P[..., 2].min(); E[k] = (p + q.at(lambda X, Y, Z: ((X - x) * .8, (Y - y) * .8, (Z - z0) * .95 + top * .75)), 0)
    h = take('plastic_monobloc_chair_01', bpy_first('plastic_monobloc_chair_01'), 900); x, y, _ = c(h); E['chair'] = (h.at(lambda X, Y, Z: (X - x, Y - y, Z)), 0)
    h = take('plastic_crate_02', bpy_first('plastic_crate_02'), 620); x, y, _ = c(h); E['crate'] = (h.at(lambda X, Y, Z: (X - x, Y - y, Z)), 0); return E
def bpy_first(asset):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, asset, f'{asset}.gltf')); return next(o.name for o in bpy.context.scene.objects if o.type == 'MESH')

if __name__ == '__main__':
    atlas(); blob, head = b'', []; pad = lambda b: b + b'\0' * (-len(b) % 4)
    for name, (it, wall) in items().items():
        q, t = finish(it, wall); head.append(dict(name=name, points=len(q), corners=t.size, at=len(blob))); blob += pad(q[:, :3].astype('<i2').tobytes()) + pad(q[:, 7:9].astype('<u2').tobytes()) + q[:, 3:6].astype('i1').tobytes() + q[:, 6].astype('u1').tobytes(); blob = pad(blob) + pad(t.astype('<u2').tobytes())
        p = q[:, :3] / 8000; print(f'{name:8s} {len(q):5d} points {len(t):5d} triangles', (p.max(0) - p.min(0)).round(2), 'from', p.min(0).round(2), flush=True)
    h = json.dumps(head).encode(); h += b' ' * (-(len(h) + 4) % 4); open(os.path.join(OUT, 'fronts.bin'), 'wb').write(len(h).to_bytes(4, 'little') + h + blob); print('fronts.bin', (len(h) + len(blob)) // 1000, 'kB')
