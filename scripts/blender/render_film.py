"""Rebuilds the exported film scene in Blender and renders it, one image per frame.

  blender -b --factory-startup -P scripts/blender/render_film.py -- --shots 4 [--size 1920x1080] [--samples 32]
          [--engine eevee|cycles] [--frames 0,75] [--step 10] [--save]

Frames already on disk are kept, so an interrupted render carries on where it stopped."""
import argparse
import hashlib
import inspect
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Quaternion

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glsl import Nodes, Shader, V, num  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--data", default="output/blender")
ap.add_argument("--out", default="output/blender/frames")
ap.add_argument("--sat", default="public/data/satellite.jpg")
ap.add_argument("--shots")
ap.add_argument("--frames", help="frame numbers within the shot, e.g. 0,75")
ap.add_argument("--step", type=int, default=1)
ap.add_argument("--size", default="1920x1080")
ap.add_argument("--samples", type=int, default=32)
ap.add_argument("--engine", default="eevee", choices=["eevee", "cycles"])
ap.add_argument("--device", default="GPU", choices=["GPU", "CPU"])
ap.add_argument("--sky", type=float, help="strength of the light from the sky, chosen from the sun's height when left out")
ap.add_argument("--exposure", type=float)
ap.add_argument("--leafy", type=float, default=420, help="trees nearer than this many metres get individual leaves")
ap.add_argument("--trace", type=int, default=1, help="0 turns off screen tracing in EEVEE")
ap.add_argument("--save", action="store_true", help="also write the scene as a .blend file")
ap.add_argument("--only", help="build only these parts, for tests")
A = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
W, H = map(int, A.size.split("x"))
T0 = time.time()


def log(*a):
    print(f"[{time.time() - T0:6.1f}s]", *a, flush=True)


def swap(p):
    """app axes (y up, z south) to Blender axes (z up, y north)"""
    p = np.asarray(p, np.float32).reshape(-1, 3)
    return np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)


SWAP = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], np.float32)


class Bin:
    def __init__(self, path, table):
        self.raw, self.table = np.memmap(path, np.uint8, "r"), table

    def __contains__(self, k):
        return k in self.table

    def __getitem__(self, k):
        t, at, n = self.table[k]
        d = np.dtype("<" + t)
        return np.frombuffer(self.raw[at:at + n * d.itemsize], d)


# ------------------------------------------------------------------ materials
UNIFORMS, IMAGES = {}, {}
COMMON = """
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ return texture2D(uNoise, p / 256.).r; }
float fbm(vec2 p){ return vn(p) * .5 + vn(p * 2.03 + 17.) * .3 + vn(p * 4.1 + 43.) * .2; }
vec3 satAt(vec2 xz){ return texture2D(uSat, vec2((xz.x - uSatRect.x) * uSatRect.z, 1. - (xz.y - uSatRect.y) * uSatRect.w)).rgb; }
"""


def tidy(src):
    """spells out the few things that only make sense inside three.js"""
    return (src.replace("length(vW - cameraPosition)", "uDist").replace("(viewMatrix * vec4(rip.x, 0., rip.y, 0.)).xyz", "vec3(rip.x, 0., rip.y)")
            .replace("vec2 gx = vec2(dFdx(u), dFdx(v)), gy = vec2(dFdy(u), dFdy(v));", "vec2 gx = vec2(0.), gy = vec2(0.);").replace("normalize(vW - cameraPosition)", "uView")
            .replace("textureGrad(uShop, ", "texture2D(uShop, ").replace(", gx * vec2(.25, .0625), gy * vec2(.25, .0625))", ")").replace(", gx * vec2(.25, .125), gy * vec2(.25, .125))", ")"))


class Store:
    """Translated materials, kept on disk because building their node trees is slow and most shots share the same light."""

    def __init__(self):
        here = os.path.dirname(os.path.abspath(__file__))
        key = json.dumps([UNIFORMS, SHADERS], sort_keys=True) + open(os.path.join(here, "glsl.py")).read() + inspect.getsource(Mat) + inspect.getsource(Shot.wall)
        self.path = os.path.abspath(os.path.join(A.data, f"materials-{hashlib.sha1(key.encode()).hexdigest()[:12]}.blend"))
        self.new = {}
        if os.path.exists(self.path):
            with bpy.data.libraries.load(self.path) as (src, dst):
                dst.materials = list(src.materials)
            for m in bpy.data.materials:
                m.use_fake_user = False

    def save(self):
        if self.new:
            part = f"{self.path}.{os.getpid()}"
            bpy.data.libraries.write(part, set(bpy.data.materials) & (set(self.new.values()) | {m for m in bpy.data.materials if m.get("translated")}), fake_user=True)
            os.replace(part, self.path)


SHADERS, STORE = {}, None


class Mat:
    """One Blender material fed by a translated shader."""

    def __init__(self, name, patch=None, base=None, env=None, attrs=None, overlay=None, cull=False):
        if patch and name in bpy.data.materials:
            self.m = bpy.data.materials[name]
            return
        self.build(name, patch, base, env, attrs, overlay, cull)
        if patch:
            self.m["translated"] = True
            STORE.new[name] = self.m

    def build(self, name, patch, base, env, attrs, overlay, cull):
        self.thin = name.startswith("tree") and "trunk" not in name and not name.endswith(" 0")
        self.m = m = bpy.data.materials.new(name)
        self.tree = t = m.node_tree
        t.nodes.clear()
        N = self.N = Nodes(t)
        base = base or {}
        geo = N.new("ShaderNodeNewGeometry")
        xyz = N.new("ShaderNodeSeparateXYZ")
        N.link(geo.outputs["Position"], xyz.inputs[0])
        self.dist = dist = N.new("ShaderNodeCameraData").outputs["View Distance"]
        col = V(3, [float(x) for x in base.get("color") or (1, 1, 1)])
        out = {"diffuseColor": V(4, col.c + [1.0]), "roughnessFactor": num(base.get("roughness", 1)), "metalnessFactor": num(base.get("metalness", 0)), "totalEmissiveRadiance": V(3, [0.0] * 3)}
        alpha, normal = num(1), None
        if patch:
            e = {k: num(v) for k, v in UNIFORMS.items() if not isinstance(v, (list, tuple))}
            e.update(uSatRect=V(4, [float(x) for x in UNIFORMS["uSatRect"]]), uDrape=num(0), uReflOn=num(0), uFronts=num(0), uDist=V(1, [dist]), uPick=V(2, [-1.0, -1.0]), uUid=num(0),
                     uTime=V(1, [self.scene("uTime")]), vW=V(3, [xyz.outputs[0], xyz.outputs[2], N.s("*", xyz.outputs[1], -1.0)]), **out)
            if "vWN" in patch["fragHead"] and "vWN" not in {**(env or {}), **(attrs or {})}:
                nz = N.new("ShaderNodeSeparateXYZ")
                N.link(geo.outputs["True Normal"], nz.inputs[0])
                e["vWN"] = V(3, [nz.outputs[0], nz.outputs[2], N.s("*", nz.outputs[1], -1.0)])
            if "cameraPosition)" in patch["color"]:
                view = N.new("ShaderNodeSeparateXYZ")
                N.link(geo.outputs["Incoming"], view.inputs[0])
                nz = N.new("ShaderNodeSeparateXYZ")
                N.link(geo.outputs["True Normal"], nz.inputs[0])
                e["uFace"] = V(3, [nz.outputs[0], nz.outputs[2], N.s("*", nz.outputs[1], -1.0)])
                e["uView"] = V(3, [N.s("*", view.outputs[0], -1.0), N.s("*", view.outputs[2], -1.0), view.outputs[1]])
            for k, (kind, name_, n) in (attrs or {}).items():
                e[k] = self.attr(name_, n, kind)
            e.update({k: (v if isinstance(v, V) else num(v)) for k, v in (env or {}).items()})
            # how many metres one pixel covers here
            pix = N.s("*", dist, self.scene("pixel"))
            S = Shader(N, e, {"uNoise": self.noise, "uSat": self.sat, "uLeafT": self.leaf, "uShop": self.shop}, V(1, [pix]))
            for src in (COMMON, patch["fragHead"], patch["color"], patch.get("rough") or "", patch.get("emissive") or ""):
                S.include(tidy(src))
            out = {k: S.env[k] for k in out}
            if "rip" in (patch.get("normal") or "") and S.env["gPuddle"].known and S.env["gPuddle"].c[0] > .01:
                S.env["normal"] = V(3, [0.0, 1.0, 0.0])
                S.include(tidy(patch["normal"]))
                n = S.env["normal"]
                normal = N.vector(V(3, [N.part(n, 0), N.s("*", N.part(n, 2), -1.0), N.part(n, 1)]))
            alpha = S.keep if overlay != "alpha" else N.each("*", S.keep, V(1, [N.part(out["diffuseColor"], 3)]))
        glow = [float(x) * base.get("emissiveIntensity", 1) for x in base.get("emissive") or (0, 0, 0)]
        if base.get("map"):
            t_ = self.image(base["map"], None, "EXTEND")
            uv = N.new("ShaderNodeUVMap", uv_map="uv")
            N.link(uv.outputs[0], t_.inputs[0])
            out["diffuseColor"] = V(3, vec=t_.outputs[0])
            out["totalEmissiveRadiance"] = N.each("*", V(3, vec=t_.outputs[0]), V(3, glow))
            if base.get("transparent"):
                alpha = V(1, [N.s(">", t_.outputs[1], 0.3)])
        elif not patch:
            out["totalEmissiveRadiance"] = V(3, glow)
        if base.get("transparent") and not base.get("map") and not patch:
            alpha = num(base["opacity"])
        c = out["diffuseColor"]
        self.finish(V(3, vec=N.vector(V(3, [N.part(c, i) for i in range(3)]))) if c.n == 4 and not c.known else V(3, c.c[:3]) if c.known else c, out["roughnessFactor"], out["metalnessFactor"], out["totalEmissiveRadiance"], alpha, normal)
        m.use_backface_culling = cull
        m.surface_render_method = "BLENDED" if overlay else "DITHERED"
        if overlay:
            m.use_transparent_shadow = True

    # ---- inputs
    def scene(self, name):
        return self.N.once(("scene", name), lambda: self.N.new("ShaderNodeAttribute", attribute_type="VIEW_LAYER", attribute_name=f'["{name}"]')).outputs["Fac"]

    def attr(self, name, n, kind="GEOMETRY"):
        a = self.N.once(("attr", name, kind), lambda: self.N.new("ShaderNodeAttribute", attribute_type=kind, attribute_name=name))
        return V(1, [a.outputs["Fac"]]) if n == 1 else V(3, vec=a.outputs["Vector"])

    def image(self, name, uv, ext="REPEAT"):
        t = self.N.new("ShaderNodeTexImage", extension=ext, interpolation="Linear")
        t.image = IMAGES[name]
        if uv is not None:
            self.N.link(self.N.vector(uv), t.inputs[0])
        return t

    def noise(self, uv):
        o = self.N.once(("noise", self.N.vector(uv)), lambda: self.image("noise", uv).outputs[0])
        return V(4, vec=o)

    def sat(self, uv):
        o = self.N.once(("sat", self.N.vector(uv)), lambda: self.image("sat", uv, "EXTEND").outputs[0])
        return V(4, vec=o)

    def shop(self, uv):
        return V(4, vec=self.image("shop", uv, "EXTEND").outputs[0])

    def leaf(self, uv):
        t = self.image("leaf", uv, "CLIP")
        s = self.N.new("ShaderNodeSeparateXYZ")
        self.N.link(t.outputs[0], s.inputs[0])
        return V(4, [*s.outputs, t.outputs[1]])

    # ---- surface
    def finish(self, c, rough, metal, glow, alpha, normal):
        N = self.N
        p = N.new("ShaderNodeBsdfPrincipled")
        N.link(N.vector(c), p.inputs["Base Color"])
        N.link(rough.c[0], p.inputs["Roughness"])
        N.link(metal.c[0], p.inputs["Metallic"])
        if normal is not None:
            N.link(normal, p.inputs["Normal"])
        if not (glow.known and not any(glow.c)):
            N.link(N.vector(glow), p.inputs["Emission Color"])
            p.inputs["Emission Strength"].default_value = 1
        surf = p.outputs[0]
        if self.thin:
            # crowns shade themselves here, so the leaves start brighter than in the app
            c = N.each("*", c, V(3, [1.7] * 3))
            N.link(N.vector(c), p.inputs["Base Color"])
            t = N.new("ShaderNodeBsdfTranslucent")
            N.link(N.vector(N.each("*", c, V(3, [1.5, 1.6, 0.9]))), t.inputs[0])
            surf = self.mix(surf, t.outputs[0], 0.5)
            # light that has bounced around inside the crown, more than the renderer follows
            e = N.new("ShaderNodeEmission")
            N.link(N.vector(N.each("*", c, V(3, UNIFORMS["fill"]))), e.inputs[0])
            both = N.new("ShaderNodeAddShader")
            self.tree.links.new(surf, both.inputs[0])
            self.tree.links.new(e.outputs[0], both.inputs[1])
            surf = both.outputs[0]
        self.output(self.fog(surf), alpha)

    def mix(self, a, b, f):
        s = self.N.new("ShaderNodeMixShader")
        self.N.link(f, s.inputs[0])
        self.tree.links.new(a, s.inputs[1])
        self.tree.links.new(b, s.inputs[2])
        return s.outputs[0]

    def haze(self):
        N, q = self.N, None
        d = N.s("*", self.dist, self.scene("fog"))
        f = N.s("-", 1.0, N.s("pow", math.e, N.s("*", N.s("*", d, d), -1.0)))
        return N.s("*", f, N.once(("path",), lambda: N.new("ShaderNodeLightPath")).outputs["Is Camera Ray"])

    def fog(self, surf):
        e = self.N.new("ShaderNodeEmission")
        e.inputs[0].default_value = (*UNIFORMS["fogColor"], 1)
        return self.mix(surf, e.outputs[0], self.haze())

    def output(self, surf, alpha=None):
        o = self.N.new("ShaderNodeOutputMaterial")
        if alpha is not None and not (alpha.known and alpha.c[0] == 1.0):
            surf = self.mix(self.N.new("ShaderNodeBsdfTransparent").outputs[0], surf, alpha.c[0])
        self.tree.links.new(surf, o.inputs[0])


class Light(Mat):
    """A material that only adds light over what is behind it: lamp pools, beams and halos."""

    def __init__(self, name, color, falloff, near=None):
        self.m = m = bpy.data.materials.new(name)
        self.tree = m.node_tree
        self.tree.nodes.clear()
        N = self.N = Nodes(self.tree)
        self.dist = N.new("ShaderNodeCameraData").outputs["View Distance"]
        uv = self.attr("q", 3)
        S = Shader(N, {"v": uv, "uNight": num(UNIFORMS["uNight"]), "d": V(1, [self.dist])}, {}, num(0))
        S.include(falloff)
        e = N.new("ShaderNodeEmission")
        e.inputs[0].default_value = (*color, 1)
        a = N.s("*", S.env["a"].c[0], N.once(("path",), lambda: N.new("ShaderNodeLightPath")).outputs["Is Camera Ray"])
        N.link(N.s("*", a, N.s("-", 1.0, self.haze())), e.inputs[1])
        add = N.new("ShaderNodeAddShader")
        self.tree.links.new(N.new("ShaderNodeBsdfTransparent").outputs[0], add.inputs[0])
        self.tree.links.new(e.outputs[0], add.inputs[1])
        self.output(add.outputs[0])
        m.surface_render_method = "BLENDED"
        m.use_transparent_shadow = True


# ------------------------------------------------------------------ meshes
def mesh(name, pos, index, mats=(), slots=None, attrs=None, normals=None, smooth=False, uv=None, shadow=True):
    """pos in Blender axes; attrs maps a name to per-vertex values"""
    me = bpy.data.meshes.new(name)
    fill(me, pos, index, slots, attrs, normals, smooth, uv)
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if not shadow:
        ob.visible_shadow = False
    return ob


def fill(me, pos, index, slots=None, attrs=None, normals=None, smooth=False, uv=None):
    index = np.asarray(index, np.int32)
    n = len(index) // 3
    me.vertices.add(len(pos))
    me.attributes["position"].data.foreach_set("vector", np.asarray(pos, np.float32).ravel()) if "position" in me.attributes else me.vertices.foreach_set("co", np.asarray(pos, np.float32).ravel())
    me.loops.add(n * 3)
    me.loops.foreach_set("vertex_index", index)
    me.polygons.add(n)
    me.polygons.foreach_set("loop_start", np.arange(0, n * 3, 3, dtype=np.int32))
    if slots is not None:
        me.polygons.foreach_set("material_index", np.asarray(slots, np.int32))
    for k, v in (attrs or {}).items():
        v = np.asarray(v, np.float32)
        a = me.attributes.new(k, "FLOAT" if v.ndim == 1 else "FLOAT_VECTOR", "POINT")
        a.data.foreach_set("value" if v.ndim == 1 else "vector", v.ravel())
    if uv is not None:
        u = me.uv_layers.new(name="uv")
        u.uv.foreach_set("vector", np.asarray(uv, np.float32)[index].ravel())
    me.polygons.foreach_set("use_smooth", np.full(n, smooth or normals is not None))
    me.update(calc_edges=True)
    if normals is not None:
        l = np.linalg.norm(normals, axis=1, keepdims=True)
        me.normals_split_custom_set_from_vertices(np.where(l > 1e-6, normals / np.maximum(l, 1e-6), [0, 0, 1]).astype(np.float32))


def compact(pos, tri, keep, *arrays):
    """drops faces not in `keep` and the vertices nobody uses any more"""
    tri = tri[keep]
    used = np.zeros(len(pos), bool)
    used[tri.ravel()] = True
    to = np.cumsum(used) - 1
    return pos[used], to[tri].astype(np.int32), [a[used] for a in arrays]


class View:
    """Everything the camera sees during the shot, with room to spare for shadows and reflections."""

    def __init__(self, frames, aspect):
        pick = frames[::12] + [frames[-1]]
        self.cams = [(np.array(f["pos"], np.float32), np.array(Quaternion((f["quat"][3], *f["quat"][:3])).to_matrix(), np.float32), math.tan(math.radians(f["fov"]) / 2)) for f in pick]
        self.aspect = aspect

    def sees(self, p, r, near=260.0):
        """p in app axes, r is a radius around each point; anything within `near` metres always counts"""
        hit, dist = np.zeros(len(p), bool), np.full(len(p), 1e9, np.float32)
        for c, R, k in self.cams:
            v = (p - c) @ R
            d = np.linalg.norm(v, axis=1)
            z = -v[:, 2]
            slack = r + 25 + 0.03 * d
            hit |= (z > -r) & (np.abs(v[:, 0]) < z * k * self.aspect + slack * 1.6) & (np.abs(v[:, 1]) < z * k + slack * 1.6)
            dist = np.minimum(dist, d)
        return hit | (dist < near), dist


# ------------------------------------------------------------------ instancing
def scatter(name, source, mats4, attrs=None, vec=None, shadow=True):
    """Draws `source` once per matrix. Values in attrs and vec reach the material as instancer attributes."""
    me = bpy.data.meshes.new(name)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    source.hide_render = source.hide_viewport = True
    g = bpy.data.node_groups.new(name, "GeometryNodeTree")
    g.interface.new_socket("Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    g.interface.new_socket("Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    n = g.nodes
    i, o, info = n.new("NodeGroupInput"), n.new("NodeGroupOutput"), n.new("GeometryNodeObjectInfo")
    info.inputs["Object"].default_value = source
    info.inputs["As Instance"].default_value = True
    on, mx, put = n.new("GeometryNodeInstanceOnPoints"), n.new("GeometryNodeInputNamedAttribute"), n.new("GeometryNodeSetInstanceTransform")
    mx.data_type = "FLOAT4X4"
    mx.inputs[0].default_value = "xf"
    L = g.links.new
    L(i.outputs[0], on.inputs["Points"])
    L(info.outputs["Geometry"], on.inputs["Instance"])
    L(on.outputs[0], put.inputs[0])
    L(next(s for s in mx.outputs if s.enabled and s.type == "MATRIX"), put.inputs["Transform"])
    L(put.outputs[0], o.inputs[0])
    ob.modifiers.new("scatter", "NODES").node_group = g
    if not shadow:
        ob.visible_shadow = False
    place(ob, mats4, attrs, vec)
    return ob


def place(ob, mats4, attrs=None, vec=None):
    me, n = ob.data, len(mats4)
    me.clear_geometry()
    me.vertices.add(n)
    if n:
        me.vertices.foreach_set("co", mats4[:, 3, :3].ravel())
    a = me.attributes.new("xf", "FLOAT4X4", "POINT")
    if n:
        a.data.foreach_set("value", mats4.astype(np.float32).ravel())
    for k, v in (attrs or {}).items():
        b = me.attributes.new(k, "FLOAT", "POINT")
        if n:
            b.data.foreach_set("value", v.astype(np.float32).ravel())
    for k, v in (vec or {}).items():
        b = me.attributes.new(k, "FLOAT_VECTOR", "POINT")
        if n:
            b.data.foreach_set("vector", v.astype(np.float32).ravel())
    me.update()


def to_blender(cols):
    """n x 4 x 3 columns in app axes (three axes and the position) to n x 4 x 4 in Blender axes, stored column by column"""
    c = np.asarray(cols, np.float32).reshape(-1, 4, 3) @ SWAP.T
    m = np.zeros((len(c), 4, 4), np.float32)
    # the model itself is already in Blender axes: its x, y, z are the app's x, -z, y
    m[:, 0, :3], m[:, 1, :3], m[:, 2, :3], m[:, 3, :3], m[:, 3, 3] = c[:, 0], -c[:, 2], c[:, 1], c[:, 3], 1
    return m


def from16(a):
    return np.asarray(a, np.float32).reshape(-1, 4, 4)[:, :, :3]


# ------------------------------------------------------------------ one shot
class Shot:
    def __init__(self, folder):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.dir = folder
        self.meta = M = json.load(open(os.path.join(folder, "scene.json")))
        self.S, self.D = Bin(os.path.join(folder, "static.bin"), M["static"]), Bin(os.path.join(folder, "frames.bin"), M["dynamic"])
        if M["uniforms"]["uRain"] > 0.02:
            log("note: falling rain is not drawn, only wet surfaces")
        UNIFORMS.clear()
        UNIFORMS.update(M["uniforms"], uSatRect=M["satRect"], fogColor=M["fogColor"])
        UNIFORMS["fill"] = [0.16 * (a * M["envIntensity"] + b * M["hemi"]["intensity"] / math.pi) for a, b in zip(M["fogColor"], M["hemi"]["sky"])]
        self.mats, self.frames = M["materials"], M["frames"]
        self.view = View(self.frames, W / H)
        self.sc = bpy.context.scene
        for k, v in (("uTime", 0.0), ("fog", 0.0), ("pixel", 0.001)):
            self.sc[k] = v
        global STORE
        SHADERS.clear()
        SHADERS.update({k: m["patch"] for k, m in self.mats.items() if m.get("patch")})
        STORE = Store()
        self.images()
        only = set(A.only.split(",")) if A.only else None
        for name in ("ground", "buildings", "marks", "landmarks", "trees", "furniture", "agents", "lights"):
            if only is None or name in only or name == "lights":
                t = time.time()
                getattr(self, name)()
                log(f"{name} built in {time.time() - t:.1f} s")
        STORE.save()
        self.camera()
        self.settings()

    def images(self):
        IMAGES.clear()
        have = {i.name: i for i in bpy.data.images}
        if "noise" in have and os.path.basename(A.sat) in have:
            IMAGES.update(noise=have["noise"], sat=have[os.path.basename(A.sat)])
        else:
            self.shared()
        for f in os.listdir(self.dir):
            if f.endswith(".png"):
                IMAGES[f[:-4]] = bpy.data.images.load(os.path.abspath(os.path.join(self.dir, f)), check_existing=True)
                if f == "leaf.png":
                    IMAGES["leaf"].colorspace_settings.name = "Non-Color"

    def shared(self):
        n = self.meta["noiseWidth"]
        im = IMAGES["noise"] = bpy.data.images.new("noise", n, n, alpha=False, float_buffer=True, is_data=True)
        px = np.repeat((self.S["noise"].reshape(-1, 4)[:, :1] / 255.0).astype(np.float32), 4, 1)
        px[:, 3] = 1
        im.pixels.foreach_set(px.ravel())
        im.pack()
        IMAGES["sat"] = bpy.data.images.load(os.path.abspath(A.sat))

    def patch(self, key):
        return self.mats[key]["patch"]

    # ---- ground and kerbs: one material per surface type
    def ground(self):
        S = self.S
        for part in ("ground", "kerb"):
            if f"{part}/index" not in S:
                continue
            p, tri, am = S[f"{part}/position"].reshape(-1, 3), S[f"{part}/index"].reshape(-1, 3), S[f"{part}/aMat"]
            c = p[tri].mean(1)
            keep, _ = self.view.sees(c, np.linalg.norm(p[tri[:, 0]] - c, axis=1))
            p, tri, (am,) = compact(p, tri, keep, am)
            kind = am[tri[:, 0]].astype(int)
            ids = np.unique(kind)
            mats = [Mat(f"ground {k}", self.patch("ground"), self.mats["ground"], {"vMat": float(k)}).m for k in ids]
            mesh(part, swap(p), tri.ravel(), mats, np.searchsorted(ids, kind))
            log(f"{part}: {len(tri)} triangles, surfaces {ids.tolist()}")
        mesh("terrain", swap(S["terrain/position"]), S["terrain/index"], [Mat("terrain", self.patch("terrain"), self.mats["terrain"]).m], smooth=True)

    # ---- buildings: walls and roofs split by type, so each material carries one branch of the shader
    def buildings(self):
        S = self.S
        p, tri = S["building/position"].reshape(-1, 3), S["building/index"].reshape(-1, 3)
        uv, d, info = S["building/aUv"].reshape(-1, 3), S["building/aData"].reshape(-1, 4), S["building/aInfo"].reshape(-1, 2)
        c = p[tri].mean(1)
        keep, _ = self.view.sees(c, np.linalg.norm(p[tri[:, 0]] - c, axis=1))
        p, tri, (uv, d, info) = compact(p, tri, keep, uv, d, info)
        a, b, c = p[tri[:, 0]], p[tri[:, 1]], p[tri[:, 2]]
        n = np.cross(b - a, c - a)
        roof = np.abs(n[:, 1]) > 0.5 * np.maximum(np.linalg.norm(n, axis=1), 1e-9)
        f = tri[:, 0]
        kind, flags, tall = d[f, 0].astype(int), d[f, 2].astype(int), info[f, 1] * 0.1
        plain = kind >= 20
        glassy = ((kind == 7) & (tall >= 9)) | ((kind == 2) & (tall > 14))
        shop = (flags % 4 >= 2) & (flags >= 4)
        key = np.where(plain, kind * 8, kind * 8 + np.where(roof, 1, 2 + 2 * shop + glassy))
        ids = np.unique(key)
        mats = []
        for k in ids:
            t, w = divmod(int(k), 8)
            fold = {"vD": None, "vWN": V(3, [0.0, 1.0, 0.0] if w == 1 else [1.0, 0.0, 0.0])}
            t0 = time.time()
            mats.append(self.wall(t, w, fold))
            if time.time() - t0 > 3:
                log(f"building surface {t}.{w}: {len(mats[-1].node_tree.nodes)} nodes in {time.time() - t0:.0f} s")
        mesh("buildings", swap(p), tri.ravel(), mats, np.searchsorted(ids, key), {"bU": uv, "bD": np.stack([d[:, 1], d[:, 2], info[:, 1]], 1).astype(np.float32)})
        log(f"buildings: {len(tri)} triangles, {len(ids)} materials")

    def wall(self, t, w, fold):
        P = dict(self.patch("building"))
        src = P["color"]
        # facts already known for this group of faces
        if w in (2, 3):
            src = src.replace("float shop = shopw * mainR *", "float shop = 0. *")
        if w in (2, 4):
            src = src.replace("float glassy = type == 7. ? step(9., H) : (type == 2. && H > 14. && h11(seed * 7.7) > .45) ? 1. : 0.;", "float glassy = 0.;")
        # the shop rooms need the way the wall really faces; everywhere else a fixed direction lets the roof branch fold away
        src = src.replace("dot(vd, vWN)", "dot(vd, uFace)").replace("vWN.x * vd.z - vWN.z * vd.x", "uFace.x * vd.z - uFace.z * vd.x")
        P["color"] = src.replace("float type = floor(vD.x + .5), seed = floor(vD.y + .5), fl = floor(vD.z + .5), H = floor(vInfo.y + .5) * .1;", f"float type = {t}., seed = floor(bD.x + .5), fl = floor(bD.y + .5), H = floor(bD.z + .5) * .1;")
        assert P["color"] != src
        fold = {"vWN": fold["vWN"], "vInfo": V(2, [0.0, 0.0])}
        return Mat(f"building {t}.{w}", P, self.mats["building"], fold, {"vUv3": ("GEOMETRY", "bU", 3), "bD": ("GEOMETRY", "bD", 3)}).m

    def marks(self):
        S = self.S
        if "marks/index" not in S:
            return
        p, tri, r, k = S["marks/position"].reshape(-1, 3).copy(), S["marks/index"].reshape(-1, 3), S["marks/aR"].reshape(-1, 4), S["marks/aK"]
        p[:, 1] += 0.03
        c = p[tri].mean(1)
        keep, dist = self.view.sees(c, np.linalg.norm(p[tri[:, 0]] - c, axis=1), 60)
        p, tri, (r, k) = compact(p, tri, keep & (dist < 1100), r, k)
        kind = k[tri[:, 0]].astype(int)
        ids, mats = np.unique(kind), []
        for q in ids:
            P = dict(self.patch("marks"))
            P["color"] = P["color"].replace("lat = vR.x, al = vR.y, w = vR.w", "lat = vR.x, al = vR.y, w = vRw")
            mats.append(Mat(f"marks {q}", P, self.mats["marks"], {"vK": float(q)}, {"vR": ("GEOMETRY", "mR", 3), "vRw": ("GEOMETRY", "mW", 1)}, overlay="alpha").m)
        mesh("marks", swap(p), tri.ravel(), mats, np.searchsorted(ids, kind), {"mR": r[:, :3], "mW": r[:, 3]}, shadow=False)

    def landmarks(self):
        S, made = self.S, {}
        for i, l in enumerate(self.meta["landmarks"]):
            b = self.mats[l["mat"]]
            if l["mat"] not in made:
                made[l["mat"]] = Mat(l["mat"], b.get("patch"), b, None, {"vWN": ("GEOMETRY", "lN", 3)}).m
            p = S[f"lm{i}/position"].reshape(-1, 3)
            ix = S[f"lm{i}/index"] if l["index"] else np.arange(len(p), dtype=np.int32)
            mesh(f"landmark {i}", swap(p), ix, [made[l["mat"]]], attrs={"lN": S[f"lm{i}/normal"].reshape(-1, 3)}, normals=swap(S[f"lm{i}/normal"]), uv=S[f"lm{i}/uv"].reshape(-1, 2) if l["uv"] else None, shadow=not b.get("transparent"))

    def model(self, name, mat, attrs=(), local=False):
        S, p = self.S, self.S[f"{name}/position"].reshape(-1, 3)
        a = {}
        for k, n in attrs:
            v = S[f"{name}/{k}"].reshape(len(p), -1)
            a.update({k: v[:, :3], k + "W": v[:, 3]} if n == 4 else {k: v[:, 0] if n == 1 else np.pad(v, ((0, 0), (0, 3 - n))) if n == 2 else v})
        if local:
            a["aL"], a["aN"] = p, S[f"{name}/normal"].reshape(-1, 3)
        ix = S[f"{name}/index"] if f"{name}/index" in S else np.arange(len(p), dtype=np.int32)
        return mesh("model " + name, swap(p), ix, [mat], attrs=a, normals=swap(S[f"{name}/normal"]))

    # ---- trees: leafy models near the path, rounder ones beyond
    def trees(self):
        T = self.S["trees"].reshape(-1, 8)
        keep, dist = self.view.sees(T[:, :3] + [0, 5, 0], T[:, 5] * 0.6, 120)
        T, dist = T[keep], dist[keep]
        c, s, w, h = np.cos(T[:, 3]), np.sin(T[:, 3]), T[:, 4], T[:, 5]
        o = np.zeros_like(w)
        cols = np.stack([np.stack([c * w, o, -s * w], 1), np.stack([o, h, o], 1), np.stack([s * w, o, c * w], 1), T[:, :3]], 1)
        M = to_blender(cols)
        common = {"vH": ("GEOMETRY", "aH", 1), "vTint": ("INSTANCER", "tint", 1)}
        near = {part: self.leafy(part, common) for part in (0, 1, 2)}
        far = {part: Mat(f"tree far {part}", self.patch("treeF"), self.mats["treeF"], {"vLeaf": float(part), "vUvT": V(2, [0.0, 0.0])}, common).m for part in (0, 1)}
        tiers = (("tree", 0, A.leafy, near), ("treeM", A.leafy, 1500, far), ("treeF", 1500, 1e9, far))
        for name, a, b, mats in tiers:
            for k in range(4):
                on = (T[:, 6] == k) & (dist >= a) & (dist < b)
                if not on.any():
                    continue
                S, p = self.S, self.S[f"{name}{k}/position"].reshape(-1, 3)
                leaf, ix = S[f"{name}{k}/aLeaf"], S[f"{name}{k}/index"] if f"{name}{k}/index" in S else np.arange(len(p), dtype=np.int32)
                at = {"aH": p[:, 1]}
                if name == "tree":
                    at["aUvT"] = np.pad(S[f"{name}{k}/uv"].reshape(-1, 2), ((0, 0), (0, 1)))
                part = np.floor(leaf[ix[::3]] + 0.5).astype(int)
                src = mesh(f"model {name}{k}", swap(p), ix, list(mats.values()), np.minimum(part, len(mats) - 1), at, swap(S[f"{name}{k}/normal"]))
                scatter(f"{name}{k}", src, M[on], {"tint": T[on, 7]})
        log("trees: " + ", ".join(f"{int(((dist >= a) & (dist < b)).sum())} {n}" for n, a, b, _ in tiers))

    def leafy(self, part, common):
        at = dict(common, vUvT=("GEOMETRY", "aUvT", 3))
        P = dict(self.patch("treeN"))
        return Mat(f"tree near {part}", P, self.mats["treeN"], {"vLeaf": float(part)}, at if part else common).m if part else Mat("tree trunk", P, self.mats["treeN"], {"vLeaf": 0.0, "vUvT": V(2, [0.0, 0.0])}, common).m

    # ---- lamps, signals and shelters
    def furniture(self):
        S = self.S
        P = dict(self.patch("prop"))
        P["color"], P["emissive"] = P["color"].replace("vC.rgb", "vC"), P["emissive"].replace("vC.rgb", "vC").replace("vC.a", "vCw")
        prop = Mat("prop", P, self.mats["prop"], None, {"vC": ("GEOMETRY", "aCol", 3), "vCw": ("GEOMETRY", "aColW", 1)}).m
        for name in ("lamp", "pole", "stop"):
            src, m = self.model(name, prop, [("aCol", 4)]), from16(S[f"{name}/m"])
            keep, dist = self.view.sees(m[:, 3], 8.0, 80)
            scatter(name + "s", src, to_blender(m[keep & (dist < (1400 if name == "lamp" else 700))]))
        for name in ("cart", "kiosk", "bench", "electric", "bins", "planter"):
            if f"{name}/m" not in S or not len(S[f"{name}/m"]):
                continue
            src, m = self.model(name, prop, [("aCol", 4)]), from16(S[f"{name}/m"])
            keep, dist = self.view.sees(m[:, 3], 3.0, 40)
            scatter(name + "s", src, to_blender(m[keep & (dist < 500)]))
        self.night = UNIFORMS["uNight"] > 0.02
        # signal lenses change colour while the shot runs
        m = from16(S["bulb/m"])
        ang = np.arange(10) / 10 * 2 * np.pi
        disc = np.stack([np.cos(ang) * 0.125, np.sin(ang) * 0.125, np.full(10, 0.015)], 1)
        p = np.einsum("nij,vi->nvj", m[:, :3], disc) + m[:, None, 3]
        fan = np.array([[0, i, i + 1] for i in range(1, 9)])
        lens = Mat.__new__(Mat)
        lens.m = bpy.data.materials.new("signal lens")
        lens.tree = lens.m.node_tree
        lens.tree.nodes.clear()
        N = lens.N = Nodes(lens.tree)
        lens.dist = N.new("ShaderNodeCameraData").outputs["View Distance"]
        e = N.new("ShaderNodeEmission")
        N.link(lens.attr("col", 3).vec, e.inputs[0])
        lens.output(lens.fog(e.outputs[0]))
        self.bulbs = mesh("signal lenses", swap(p.reshape(-1, 3)), (fan[None] + np.arange(len(m))[:, None, None] * 10).ravel(), [lens.m], attrs={"col": np.zeros((len(m) * 10, 3))}, shadow=False)
        self.halo = None
        if self.night:
            pool = from16(S["pool/m"])
            keep, dist = self.view.sees(pool[:, 3], 13.0, 20)
            pool = pool[keep & (dist < 2600)]
            g = np.linspace(-1, 1, 6)
            q = np.stack([np.tile(g, 6), np.zeros(36), np.repeat(g, 6)], 1)
            p = np.einsum("nij,vi->nvj", pool[:, :3], q) + pool[:, None, 3]
            quad = np.array([[a, a + 6, a + 7, a, a + 7, a + 1] for j in range(5) for a in range(j * 6, j * 6 + 5)]).reshape(-1, 3)
            mat = Light("lamp pool", (1, .74, .42), "float a = pow(max(0., 1. - length(v.xy)), 1.9) * uNight * .42 * (1. - smoothstep(900., 2600., d));").m
            mesh("lamp pools", swap(p.reshape(-1, 3)), (quad[None] + np.arange(len(pool))[:, None, None] * 36).ravel(), [mat], attrs={"q": np.tile(q[:, [0, 2, 1]], (len(pool), 1))}, shadow=False)
            lamp = from16(S["lamp/m"])
            head = lamp[:, 3] + lamp[:, 1] * 7.9 + lamp[:, 2] * 1.75
            keep, _ = self.view.sees(head, 3.0, 5)
            self.heads = head[keep]
            self.halo_mat = Light("lamp halo", (1, .72, .40), "float r = length(v.xy), a = pow(max(0., 1. - r), 2.) * 1.6 * v.z;").m
            self.halo = mesh("lamp halos", np.zeros((3, 3)), [0, 1, 2], [self.halo_mat], attrs={"q": np.zeros((3, 3))}, shadow=False)

    # ---- vehicles, trains and people
    def agents(self):
        P = dict(self.patch("vehicle"))
        P["color"] = P["color"].replace("vC.rgb", "vC").replace("vC.a", "vCw").replace("vC.r ", "vC.x ").replace("diffuseColor.rgb : vC", "iCol : vC")
        P["color"] = P["color"].replace("vS.w", "vSw")
        at = {"vC": ("GEOMETRY", "aCol", 3), "vCw": ("GEOMETRY", "aColW", 1), "vS": ("INSTANCER", "st", 3), "vSw": ("INSTANCER", "lit", 1), "vL": ("GEOMETRY", "aL", 3), "iCol": ("INSTANCER", "col", 3)}
        mats = [Mat(f"vehicle part {k}", dict(P, color=P["color"].replace("float p = floor(vCw + .5);", f"float p = {k}.;")), self.mats["vehicle"], None, at).m for k in range(8)]
        none = np.zeros((0, 4, 4), np.float32)
        self.veh = []
        for k in range(sum(f"veh{k}/position" in self.S for k in range(20))):  # the last ones are parked with nobody on them
            src = self.model(f"veh{k}", mats[0], [("aCol", 4)], local=True)
            part = np.floor(self.S[f"veh{k}/aCol"].reshape(-1, 4)[::3, 3] + 0.5).astype(np.int32)
            for m in mats[1:]:
                src.data.materials.append(m)
            src.data.polygons.foreach_set("material_index", part)
            self.veh.append(scatter(f"vehicles {k}", src, none, {"lit": np.zeros(0)}, {"st": np.zeros((0, 3)), "col": np.zeros((0, 3))}))
        P = dict(self.patch("train"))
        P["color"] = P["color"].replace("diffuseColor.rgb;", "iCol;", 1)
        tm = Mat("train", P, self.mats["train"], None, {"vL": ("GEOMETRY", "aL", 3), "vN2": ("GEOMETRY", "aN", 3), "vE": ("INSTANCER", "end", 1), "iCol": ("INSTANCER", "col", 3)}).m
        self.train = scatter("trains", self.model("train", tm, local=True), none, {"end": np.zeros(0)}, {"col": np.zeros((0, 3))})
        self.ped_mat = Mat("people", self.patch("people"), self.mats["people"], None, {"vP": ("GEOMETRY", "aP", 1), "vSeed": ("GEOMETRY", "aSeed", 1), "vQ": ("GEOMETRY", "aQ", 3)}).m
        self.people = []
        for k in range(sum(f"ped{k}/position" in self.S for k in range(20))):
            self.people.append((self.S[f"ped{k}/position"].reshape(-1, 3), self.S[f"ped{k}/aLimb"].reshape(-1, 4), self.S[f"ped{k}/index"].astype(np.int32)))
        self.crowd = mesh("people", np.zeros((3, 3)), [0, 1, 2], [self.ped_mat], attrs={"aP": np.zeros(3), "aSeed": np.zeros(3), "aQ": np.zeros((3, 3))})
        self.beam = None
        if UNIFORMS["uNight"] > 0.15:
            mat = Light("headlight beam", (1, .9, .72), "float w = mix(.35, 1., v.y), a = smoothstep(w, 0., abs(v.x)) * smoothstep(0., .12, v.y) * pow(1. - v.y, 1.5) * uNight * .5;").m
            self.beam_mat, self.beam = mat, mesh("headlight beams", np.zeros((3, 3)), [0, 1, 2], [mat], attrs={"q": np.zeros((3, 3))}, shadow=False)

    # ---- sun, sky and lens
    def lights(self):
        M = self.meta
        d = swap(M["sun"]["dir"])[0]
        L = bpy.data.lights.new("sun", "SUN")
        L.color, L.energy, L.angle = (1, 1, 1), 1, math.radians(0.6)
        c = np.array(M["sun"]["color"]) * M["sun"]["intensity"]
        L.energy = float(max(c.max(), 1e-4))
        L.color = tuple(c / L.energy)
        ob = bpy.data.objects.new("sun", L)
        ob.rotation_mode = "QUATERNION"
        ob.rotation_quaternion = Matrix(((0, 0, d[0]), (0, 0, d[1]), (0, 0, d[2]))).to_3x3().col[2].to_track_quat("Z", "Y")
        self.sc.collection.objects.link(ob)
        w = M["skyWidth"]
        sky = np.roll(self.S["sky"].reshape(w // 2, w, 4), w // 2, 1).copy()
        # the light on the city comes from a calm copy of the sky, without the sun's disc, which has its own lamp
        k = w // 512
        soft = np.minimum(sky, np.append(np.percentile(sky[w // 4 + 40:, :, :3], 99.5, (0, 1)) * 1.5, 1)).reshape(w // 2 // k, k, 512, k, 4).mean((1, 3))
        el = (np.arange(len(soft)) + 0.5) / len(soft) * np.pi - np.pi / 2
        t = (np.sin(el) * 0.5 + 0.5)[:, None, None]
        hemi = (np.array(M["hemi"]["ground"]) * (1 - t) + np.array(M["hemi"]["sky"]) * t) * M["hemi"]["intensity"] / math.pi
        lit = soft.copy()
        # streets are shaded for real here, where the app only darkens corners, so the open sky has to give more
        lit[..., :3] = (soft[..., :3] * M["envIntensity"] + hemi) * (A.sky or 1.7 - 0.1 * self.day())
        wd = bpy.data.worlds.new("sky")
        self.sc.world = wd
        N = Nodes(wd.node_tree)
        wd.node_tree.nodes.clear()
        bg = []
        for name, a in (("sky seen", sky), ("sky light", lit)):
            im = bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=False, float_buffer=True)
            im.colorspace_settings.name = "Linear Rec.709"
            im.pixels.foreach_set(a.astype(np.float32).ravel())
            im.pack()
            t_ = N.new("ShaderNodeTexEnvironment", image=im)
            b = N.new("ShaderNodeBackground")
            N.link(t_.outputs[0], b.inputs[0])
            bg.append(b)
        mix, out = N.new("ShaderNodeMixShader"), N.new("ShaderNodeOutputWorld")
        N.link(N.new("ShaderNodeLightPath").outputs["Is Camera Ray"], mix.inputs[0])
        wd.node_tree.links.new(bg[1].outputs[0], mix.inputs[1])
        wd.node_tree.links.new(bg[0].outputs[0], mix.inputs[2])
        wd.node_tree.links.new(mix.outputs[0], out.inputs[0])
        wd.sun_threshold = 0
        wd.cycles.sampling_method = "MANUAL"
        wd.cycles.sample_map_resolution = 512

    def camera(self):
        cd = bpy.data.cameras.new("camera")
        self.cam = ob = bpy.data.objects.new("camera", cd)
        self.sc.collection.objects.link(ob)
        self.sc.camera = ob
        cd.sensor_fit, cd.sensor_width, cd.sensor_height, cd.clip_start, cd.clip_end = "VERTICAL", 36, 36 * H / W, 0.2, 20000
        ob.rotation_mode = "QUATERNION"
        first, last = self.frames[0]["f"], self.frames[-1]["f"]
        q0 = None
        turn = Quaternion((math.sqrt(0.5), math.sqrt(0.5), 0, 0))
        for f in self.frames:
            t = f["f"]
            ob.location = swap(f["pos"])[0]
            q = turn @ Quaternion((f["quat"][3], *f["quat"][:3]))
            if q0 is not None and q0.dot(q) < 0:
                q.negate()
            q0 = ob.rotation_quaternion = q
            cd.lens = cd.sensor_height / 2 / math.tan(math.radians(f["fov"]) / 2)
            cd.dof.use_dof = f["dof"] > 0.02
            cd.dof.focus_distance = f["focus"]
            # the same far blur, in pixels, that the app's lens gives
            blur = max(f["dof"], 0.001) * 16 / 1080 * cd.sensor_height
            cd.dof.aperture_fstop = cd.lens ** 2 / (f["focus"] * 1000 * blur)
            for o, path in ((ob, "location"), (ob, "rotation_quaternion"), (cd, "lens"), (cd.dof, "focus_distance"), (cd.dof, "aperture_fstop")):
                (o.keyframe_insert(path, frame=t) if o is ob or path == "lens" else cd.keyframe_insert("dof." + path, frame=t))
        for o in (ob, cd):
            for fc in o.animation_data.action.layers[0].strips[0].channelbags[0].fcurves:
                fc.extrapolation = "LINEAR"
                for k in fc.keyframe_points:
                    k.interpolation = "LINEAR"
        self.sc.frame_start, self.sc.frame_end = first, last

    def day(self):
        """0 with the sun at the horizon, 1 once it is well up"""
        return min(1.0, max(0.0, (self.meta["elevation"] - 3) / 7))

    def settings(self):
        sc, r = self.sc, self.sc.render
        r.resolution_x, r.resolution_y, r.resolution_percentage, r.fps = W, H, 100, self.meta["fps"]
        r.use_motion_blur, r.motion_blur_shutter = True, 0.5
        r.image_settings.file_format, r.image_settings.color_mode, r.image_settings.compression = "PNG", "RGB", 30
        r.use_persistent_data = True
        r.threads_mode = "AUTO"
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Punchy" if self.day() > 0 else "AgX - Medium High Contrast"
        day = self.day()
        sc.view_settings.exposure = A.exposure if A.exposure is not None else 0.45 + 0.4 * day - 0.3 * min(1.0, max(0.0, -self.meta["elevation"] / 3))
        night = UNIFORMS["uNight"]
        if A.engine == "cycles":
            r.engine = "CYCLES"
            c = sc.cycles
            if A.device == "GPU":
                p = bpy.context.preferences.addons["cycles"].preferences
                p.compute_device_type = "METAL" if sys.platform == "darwin" else p.compute_device_type
                p.get_devices()
                for d in p.devices:
                    d.use = d.type != "CPU"
            c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = A.device, A.samples, True, 0.03
            c.use_denoising, c.denoiser, c.denoising_use_gpu = True, "OPENIMAGEDENOISE", A.device == "GPU"
            c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 3, 2, 2, 2, 64
            c.caustics_reflective = c.caustics_refractive = False
            c.sample_clamp_indirect = 4
            c.blur_glossy = 0.5
            c.use_fast_gi, c.fast_gi_method, c.ao_bounces_render = True, "REPLACE", 1
            sc.world.light_settings.distance = 12
        else:
            r.engine = "BLENDER_EEVEE"
            e = sc.eevee
            e.taa_render_samples = A.samples
            e.use_raytracing = bool(A.trace)
            e.ray_tracing_method = "SCREEN"
            e.ray_tracing_options.resolution_scale = "2"
            e.use_fast_gi = True
            e.fast_gi_distance = 0
            e.shadow_resolution_scale = 1.0
            e.shadow_ray_count, e.shadow_step_count = 1, 6
            e.motion_blur_steps = 1
        self.post(0.30 + night * 0.45)

    def post(self, strength):
        """bloom and a soft vignette, as in the app"""
        t = bpy.data.node_groups.new("finish", "CompositorNodeTree")
        t.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        n, L = t.nodes, t.links.new
        rl, gl, out = n.new("CompositorNodeRLayers"), n.new("CompositorNodeGlare"), n.new("NodeGroupOutput")
        s = gl.inputs
        for k, v in (("Type", "Bloom"), ("Quality", "High"), ("Threshold", 1.2), ("Smoothness", 0.3), ("Strength", strength * 0.55), ("Size", 0.6), ("Maximum", 12.0)):
            if k in s:
                s[k].default_value = v
        L(rl.outputs["Image"], s["Image"])
        L(gl.outputs["Image"], out.inputs[0])
        self.sc.compositing_node_group = t
        self.sc.render.compositor_device = "GPU" if A.device == "GPU" else "CPU"

    # ---- the moving parts of one frame
    def dress(self, i):
        f, D, me = self.frames[i], self.D, None
        n = f["f"]
        self.sc["uTime"], self.sc["fog"], self.sc["pixel"] = f["time"], f["fog"], 2 * math.tan(math.radians(f["fov"]) / 2) / H
        self.sc.frame_set(n)
        cam = np.array(f["pos"], np.float32)
        if hasattr(self, "veh"):
            k, m = D[f"{n}/veh/k"], to_blender(D[f"{n}/veh/m"])
            c, a = D[f"{n}/veh/c"].reshape(-1, 3), D[f"{n}/veh/a"].reshape(-1, 4)
            for t, ob in enumerate(self.veh):
                on = k == t
                place(ob, m[on], {"lit": a[on, 3]}, {"st": a[on, :3], "col": c[on]})
            place(self.train, to_blender(D[f"{n}/train/m"]), {"end": D[f"{n}/train/a"]}, {"col": D[f"{n}/train/c"].reshape(-1, 3)})
            self.walk(n)
            if self.beam:
                b = D[f"{n}/beam/m"].reshape(-1, 4, 3)
                g = np.array([[x, 0, z] for z in np.linspace(0, 1, 5) for x in (-0.5, 0, 0.5)], np.float32)
                tri = np.array([[a, a + 3, a + 4, a, a + 4, a + 1] for j in range(4) for a in (j * 3, j * 3 + 1)]).reshape(-1, 3)
                self.redo(self.beam, np.einsum("nij,vi->nvj", b[:, :3], g) + b[:, None, 3], tri, {"q": np.stack([g[:, 0] * 2, g[:, 2], g[:, 1]], 1)})
        if hasattr(self, "bulbs"):
            col = np.repeat(D[f"{n}/bulb"].reshape(-1, 3), 10, 0)
            self.bulbs.data.attributes["col"].data.foreach_set("vector", col.ravel())
            self.bulbs.data.update()
            if self.halo:
                R = np.array(Quaternion((f["quat"][3], *f["quat"][:3])).to_matrix(), np.float32)
                z = -((self.heads - cam) @ R)[:, 2]
                ok = z > 1
                h, z = self.heads[ok], z[ok]
                k = 2 * math.tan(math.radians(f["fov"]) / 2)
                size = 0.75 * k
                least = 0.8 * k * z / 1080  # never thinner than a pixel or two, so distant streets stay lit
                r = np.maximum(size, least)[:, None, None]
                a = UNIFORMS["uNight"] * np.minimum(1, size / least) * (1 - np.clip((z - 1500) / 3500, 0, 1))
                g = np.array([[-1, -1, 0], [1, -1, 0], [1, 1, 0], [-1, 1, 0]], np.float32)
                q = np.tile(g, (len(h), 1))
                q[:, 2] = np.repeat(a, 4)
                self.redo(self.halo, h[:, None] + (g @ R.T)[None] * r, np.array([[0, 1, 2], [0, 2, 3]]), {"q": q}, True)

    def redo(self, ob, p, tri, attrs, full=False):
        """replaces a mesh made of the same small patch many times"""
        n, v = p.shape[:2]
        ob.data.clear_geometry()
        ob.hide_render = n == 0
        if n:
            fill(ob.data, swap(p.reshape(-1, 3)), (tri[None] + np.arange(n)[:, None, None] * v).ravel(), None, {k: a if full else np.tile(a, (n, 1)) for k, a in attrs.items()})

    def walk(self, n):
        """poses every person for this frame. The numbers are those of POSE in src/world/agents/people.ts"""
        k, m = self.D[f"{n}/ped/k"], self.D[f"{n}/ped/m"].reshape(-1, 4, 3)
        a = self.D[f"{n}/ped/a"].reshape(-1, 4).astype(np.float64)
        P, I, at, base = [], [], {"aP": [], "aSeed": [], "aQ": []}, 0
        ss = lambda e0, e1, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - e0) / (e1 - e0), 0, 1))
        fr = lambda x: x - np.floor(x)

        def bend(q, sel, y0, an):
            y, z = q[:, sel, 1] - y0, q[:, sel, 2]
            c, s = np.cos(an), np.sin(an)
            q[:, sel, 1], q[:, sel, 2] = y0 + y * c + z * s, z * c - y * s

        for kind, (p, l, ix) in enumerate(self.people):
            on = k == kind
            c = on.sum()
            if not c:
                continue
            phase, mv, seed, tm = (a[on, j][:, None] for j in range(4))
            q, joint, side, opt = np.repeat(p[None].astype(np.float64), c, 0), np.round(l[:, 1]).astype(int), l[:, 2], np.round(l[:, 3]).astype(int)
            wk, run = np.minimum(mv, 1), np.clip((mv - 1) * 3, 0, 1)
            still, amp = 1 - wk, .428 * mv
            phone_user = fr(seed * 29.7) <= .16
            y0, x0, z0 = p[None, :, 1], p[None, :, 0], p[None, :, 2]
            j = joint == 1
            sd, y = side[None, j], y0[:, j]
            ph = phase + np.where(sd < 0, math.pi, 0)
            hip, sw = amp * np.sin(ph), np.maximum(0, np.cos(ph + .5))
            knee = (wk * .07 + mv * (.92 + .5 * run) * sw ** 1.6) * np.where(np.abs(sd) > 1.5, .12, 1)
            t = ss(0, .6, sw)
            bend(q, j, .085, (knee - hip) * (.92 + (.35 - .92) * t) * (1 - ss(.07, .12, y)))
            bend(q, j, .5, -knee * (1 - ss(.44, .56, y)))
            bend(q, j, .92, hip * (1 - ss(.86, 1, y)))
            j = joint == 2
            sd, y = side[None, j], y0[:, j]
            ph = phase + np.where(sd < 0, math.pi, 0)
            phone = phone_user * (sd >= .5)
            talk = still * (fr(seed * 71.1) >= .55) * (1 - phone)
            sh = -.36 * mv * np.sin(ph) + .04 + talk * (.28 + .16 * np.sin(tm * 1.9 + seed * 60 + sd))
            el = .16 + wk * (.16 + .22 * np.maximum(0, -np.sin(ph))) + run * 1.1 + talk * (.95 + .35 * np.sin(tm * 2.6 + seed * 90 + sd * 2))
            sh, el = np.where(phone > 0, .5, sh), np.where(phone > 0, 1.72, el)
            bend(q, j, 1.14, el * (1 - ss(1.09, 1.19, y)))
            bend(q, j, 1.4, sh * (1 - ss(1.36, 1.46, y)))
            j = joint == 3
            r, d = np.sin(phase) * amp, np.maximum(0, .92 - y0[:, j])
            g = ss(-.09, .09, x0[:, j])
            q[:, j, 2] += d * ((-r + 2 * r * g) * .4 + np.where(z0[:, j] > 0, np.abs(r), -np.abs(r)) * .6)
            q[:, j, 0] *= 1 - .05 * wk * d
            j = joint == 4
            look = still * .55 * np.sin(tm * .37 + seed * 90) * ~phone_user
            x, z = q[:, j, 0].copy(), q[:, j, 2].copy()
            q[:, j, 0], q[:, j, 2] = x * np.cos(look) + z * np.sin(look), z * np.cos(look) - x * np.sin(look)
            bend(q, j, 1.5, -.42 * phone_user)
            up = ss(.95, 1.42, y0)
            q[..., 2] -= np.where((joint != 1) & (joint != 3), q[..., 0] * .16 * wk * np.sin(phase) * up * np.where(joint == 4, .3, 1), 0)
            q[..., 2] += np.where((joint != 1) & (joint != 3), (.035 * wk + .16 * run) * np.maximum(0, y0 - .92), 0)
            q[..., 0] += still * .022 * np.sin(tm * .53 + seed * 40) * ss(.1, .95, y0) + .014 * wk * np.cos(phase) * ss(0, .9, y0)
            q[..., 1] -= .83 * (1 - np.cos(amp * np.sin(phase)))
            bun = fr(seed * 41.9) <= .5
            for o, has in ((1, fr(seed * 37.7) <= .5), (2, fr(seed * 23.3) <= .3), (3, phone_user), (4, bun), (5, ~bun), (6, fr(seed * 61.3) <= .1)):
                gone = (opt == o)[None] & ~has
                q[gone] = (0, 1.2, 0)
            P.append((np.einsum("nij,nvi->nvj", m[on][:, :3], q) + m[on][:, None, 3]).reshape(-1, 3).astype(np.float32))
            I.append((ix[None] + np.arange(c)[:, None] * len(p)).ravel() + base)
            base += c * len(p)
            at["aP"].append(np.tile(l[:, 0], c))
            at["aSeed"].append(np.repeat(seed.ravel().astype(np.float32), len(p)))
            at["aQ"].append(np.tile(p, (c, 1)))
        self.crowd.data.clear_geometry()
        self.crowd.hide_render = not P
        if P:
            fill(self.crowd.data, swap(np.concatenate(P)), np.concatenate(I), None, {q: np.concatenate(v) for q, v in at.items()}, smooth=True)

    def meter(self):
        """like a camera's light meter: opens up for shots in deep shade, measured once per shot on its middle frame"""
        path = os.path.abspath(os.path.join(A.data, f"meter-{self.meta['shot']:02d}.json"))
        key = hashlib.sha1(json.dumps([A.engine, A.sky, self.meta["frames"][0], STORE.path]).encode()).hexdigest()
        got = json.load(open(path)) if os.path.exists(path) else {}
        if got.get("key") != key:
            r, small = self.sc.render, path[:-5] + ".png"
            self.dress(len(self.frames) // 2)
            r.resolution_percentage, r.filepath = max(5, 24000 // W), small
            r.use_motion_blur = False
            bpy.ops.render.render(write_still=True)
            r.resolution_percentage, r.use_motion_blur = 100, True
            im = bpy.data.images.load(small, check_existing=False)
            px = np.empty(len(im.pixels), np.float32)
            im.pixels.foreach_get(px)
            px = px.reshape(im.size[1], im.size[0], -1)[: im.size[1] * 2 // 3, :, :3]
            bpy.data.images.remove(im)
            os.remove(small)
            mean = float((px @ [0.2126, 0.7152, 0.0722]).mean())
            want = 0.27 if self.meta["uniforms"]["uNight"] < 0.5 else 0.17
            got = {"key": key, "mean": mean, "ev": min(1.4, max(0.0, 0.9 * math.log2(want / max(mean, 1e-3))))}
            json.dump(got, open(path, "w"))
        log(f"light meter: picture brightness {got['mean']:.3f}, exposure {got['ev']:+.2f}")
        self.sc.view_settings.exposure += got["ev"]

    def render(self):
        os.makedirs(A.out, exist_ok=True)
        if A.exposure is None:
            self.meter()
        want = [int(x) for x in A.frames.split(",")] if A.frames else range(0, len(self.frames), A.step)
        times = []
        for i in want:
            if i >= len(self.frames):
                continue
            path = os.path.abspath(os.path.join(A.out, f"{self.meta['first'] + self.frames[i]['f']:05d}.png"))
            if os.path.exists(path) and os.path.getsize(path):
                continue
            t = time.time()
            self.dress(i)
            t1 = time.time()
            part = path[:-4] + ".part.png"
            self.sc.render.filepath = part
            bpy.ops.render.render(write_still=True)
            os.replace(part, path)
            times.append(time.time() - t)
            log(f"shot {self.meta['shot']} frame {i}: {times[-1]:.1f} s, of which {t1 - t:.1f} s setting up")
        if len(times) > 2:
            log(f"shot {self.meta['shot']}: {len(times)} frames, {np.median(times[1:]):.2f} s each after the first")


shots = [int(x) for x in A.shots.split(",")] if A.shots else sorted(int(d[5:]) for d in os.listdir(A.data) if d.startswith("shot-"))
for s in shots:
    folder = os.path.join(A.data, f"shot-{s:02d}")
    log(f"shot {s}: building")
    shot = Shot(folder)
    if A.save:
        shot.dress(0)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(A.data, f"shot-{s:02d}.blend")), compress=True)
        log("saved the scene file")
    shot.render()
