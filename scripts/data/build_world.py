"""Turn the cached open datasets into the streaming world under public/data/.

Outputs: world.json, terrain.twin, roads.twin, metro.json, pois.json, landmarks.json,
satellite.jpg and chunks/<cx>_<cz>.twin. See docs/DATA.md for provenance rules.
"""
import collections, json, math, re, shutil, sys, time
from multiprocessing import Pool
import mapbox_earcut as earcut
import numpy as np
import pyarrow.parquet as pq
import shapely
from PIL import Image
from scipy.ndimage import gaussian_filter, percentile_filter, map_coordinates
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra, connected_components
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import substring, unary_union
from config import *
from pack import pack

T0 = time.time()
log = lambda *a: print(f"[{time.time()-T0:5.1f}s]", *a, flush=True)
WORLD = box(X0, Z0, X1, Z1)
rng = np.random.default_rng(560010)  # Rajajinagar PIN code; keeps the build deterministic


def load(name):
    t = pq.read_table(CACHE / f"{name}.parquet")
    g = shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))
    g = shapely.transform(g, lambda c: np.column_stack(to_local(c[:, 0], c[:, 1])))
    rows = t.drop_columns(["geometry", "bbox"]).to_pylist()
    return rows, g


def primary(r):
    return ((r.get("names") or {}).get("primary") or "").strip()


def source(r):
    """-> (dataset code, numeric OSM id, OSM type letter)"""
    s = r["sources"][0]
    d, rid = s["dataset"], s.get("record_id") or ""
    if d == "OpenStreetMap" and (m := re.match(r"([nwr])(\d+)", rid)):
        return 0, int(m[2]), m[1]
    return (1 if d.startswith("Google") else 2 if d.startswith("Microsoft") else 3), 0, ""


# ---------------------------------------------------------------- terrain
PADT = 2000.0
dem = np.load(CACHE / "dem.npy").astype("f8")
# Copernicus is a surface model: a low percentile removes rooftops, the blur removes 30 m stair-steps
bare = gaussian_filter(percentile_filter(dem, 25, size=5), 2.2)
NTX, NTZ = int((X1 - X0 + 2 * PADT) / CELL) + 1, int((Z1 - Z0 + 2 * PADT) / CELL) + 1
_i, _j = np.meshgrid(np.arange(NTZ) - 0.5, np.arange(NTX) - 0.5, indexing="ij")
terr = map_coordinates(bare, [_i, _j], order=1, mode="nearest")
BASE = float(np.floor(terr.min()))
terr = (terr - BASE).astype("f4")
TX0, TZ0 = X0 - PADT, Z0 - PADT


def flatten_lakes():
    """open water must be level; the surface model is not"""
    _, g = load("water")
    xs, zs = TX0 + np.arange(NTX) * CELL, TZ0 + np.arange(NTZ) * CELL
    for w in g:
        if w.geom_type in ("Polygon", "MultiPolygon") and 1500 < w.area < 5e5 and w.intersects(WORLD):
            a = w.buffer(CELL * 1.45)
            i0, i1, j0, j1 = np.searchsorted(xs, a.bounds[0]), np.searchsorted(xs, a.bounds[2]), np.searchsorted(zs, a.bounds[1]), np.searchsorted(zs, a.bounds[3])
            gx, gz = np.meshgrid(xs[i0:i1], zs[j0:j1])
            m = shapely.contains_xy(a, gx, gz)
            if m.any() and np.ptp(terr[j0:j1, i0:i1][m]) < 8:
                terr[j0:j1, i0:i1][m] = np.percentile(terr[j0:j1, i0:i1][m], 20)


def height(x, z):
    """Same triangle interpolation the renderer, physics and agents use."""
    u, v = (np.asarray(x) - TX0) / CELL, (np.asarray(z) - TZ0) / CELL
    i, j = np.clip(u.astype(int), 0, NTX - 2), np.clip(v.astype(int), 0, NTZ - 2)
    fx, fz = u - i, v - j
    a, b, c, d = terr[j, i], terr[j, i + 1], terr[j + 1, i], terr[j + 1, i + 1]
    return np.where(fx > fz, a + fx * (b - a) + fz * (d - b), a + fz * (c - a) + fx * (d - c))


# ---------------------------------------------------------------- roads
CLS = ["trunk", "primary", "secondary", "tertiary", "residential", "living_street", "service", "unclassified",
       "pedestrian", "footway", "path", "steps", "cycleway", "track"]
CID = {c: i for i, c in enumerate(CLS)}
CID.update(motorway=0, unknown=CID["service"])
FOOT = {CID[c] for c in ("pedestrian", "footway", "path", "steps", "cycleway")}
#        one-way width, two-way width, footpath, default km/h
SPEC = {0: (10.5, 14, 2.4, 50), 1: (9.5, 13, 2.4, 45), 2: (8.5, 11.5, 2.2, 40), 3: (7, 9, 1.8, 35), 4: (5.5, 6.5, 1.2, 25),
        5: (4.5, 5, 0.8, 15), 6: (3.8, 4.5, 0, 15), 7: (5.5, 6.5, 1.2, 25), 8: (4, 4, 0, 5), 9: (2, 2, 0, 5), 10: (1.6, 1.6, 0, 5),
        11: (2, 2, 0, 5), 12: (2, 2, 0, 12), 13: (3, 3, 0, 15)}
F_FWD, F_BACK, F_WALK, F_BRIDGE, F_TUNNEL, F_LINK, F_ELEV = 1, 2, 4, 8, 16, 32, 64
VEHICLE_MODES = {"motor_vehicle", "vehicle", "car"}


def ranged(rules, key, t):
    """value of an Overture linearly-referenced rule at fraction t"""
    for r in rules or []:
        b = r.get("between") or [0, 1]
        if b[0] - 1e-9 <= t <= b[1] + 1e-9:
            return r[key]
    return None


def build_roads():
    segs, geo = load("segment")
    names, nidx = [""], {"": 0}
    node_ids, nodes = {}, []
    E = collections.defaultdict(list)
    pts, seg_edges, prohib = [], collections.defaultdict(list), []

    def node(cid, p):
        if cid not in node_ids:
            node_ids[cid] = len(nodes)
            nodes.append(p)
        return node_ids[cid]

    for r, g in zip(segs, geo):
        if r["subtype"] != "road" or r["class"] not in CID or not g.intersects(WORLD):
            continue
        flags = r["road_flags"] or []
        if any(v in ("is_under_construction", "is_abandoned", "is_indoor") for f in flags for v in f["values"]):
            continue
        c = CID[r["class"]]
        fwd = back = c not in FOOT
        walk = c != 0
        for a in r["access_restrictions"] or []:
            if a["access_type"] != "denied" or a["between"]:
                continue
            w = a["when"] or {}
            mode = set(w.get("mode") or [])
            if w.get("during") or w.get("using") or w.get("recognized") or w.get("vehicle"):
                continue
            if not mode or mode & VEHICLE_MODES:
                h = w.get("heading")
                fwd &= h not in ("forward",) and h is not None
                back &= h not in ("backward",) and h is not None
            if "foot" in mode:
                walk = False
        nm = primary(r)
        if nm not in nidx:
            nidx[nm] = len(names)
            names.append(nm)
        L = g.length
        cons = sorted(r["connectors"], key=lambda k: k["at"])
        speed = next((s["max_speed"]["value"] for s in r["speed_limits"] or [] if s["max_speed"]), SPEC[c][3])
        one = fwd != back
        width = SPEC[c][0 if one else 1]
        link = any("is_link" in f["values"] for f in flags)
        if link:
            width = min(width, 6)
        for a, b in zip(cons, cons[1:]):
            if (b["at"] - a["at"]) * L < 0.3:
                # merge degenerate splits so routing never loses connectivity
                pass
            line = substring(g, a["at"], b["at"], normalized=True)
            if line.geom_type != "LineString" or line.length == 0:
                continue
            na, nb = node(a["connector_id"], g.interpolate(a["at"], normalized=True)), node(b["connector_id"], g.interpolate(b["at"], normalized=True))
            # densify so ribbons and vehicles follow the terrain
            co = shapely.get_coordinates(shapely.segmentize(line, 10.0))
            cum = np.r_[0, np.cumsum(np.hypot(*np.diff(co, axis=0).T))]
            ts = a["at"] + (b["at"] - a["at"]) * cum / max(cum[-1], 1e-6)
            tm = np.clip(ts, a["at"] + 1e-6, b["at"] - 1e-6)
            br = [any("is_bridge" in f["values"] and (f["between"] or [0, 1])[0] <= t <= (f["between"] or [0, 1])[1] for f in flags) for t in tm]
            tn = any("is_tunnel" in f["values"] for f in flags) and any(
                "is_tunnel" in f["values"] and (f["between"] or [0, 1])[0] <= tm[len(tm) // 2] <= (f["between"] or [0, 1])[1] for f in flags)
            lv = [ranged(r["level_rules"], "value", t) or 0 for t in tm]
            e = len(E["a"])
            E["a"].append(na); E["b"].append(nb); E["cls"].append(c); E["name"].append(nidx[nm])
            E["width"].append(width); E["speed"].append(min(speed, 60)); E["len"].append(cum[-1])
            E["flags"].append(fwd * F_FWD | back * F_BACK | walk * F_WALK | any(br) * F_BRIDGE | tn * F_TUNNEL | link * F_LINK)
            E["src"].append(source(r)[1])
            pts.append((co, np.array(br), np.array(lv)))
            seg_edges[r["id"]].append((e, a["connector_id"], b["connector_id"]))
        for p in r["prohibited_transitions"] or []:
            if len(p["sequence"]) == 1:
                prohib.append((r["id"], p["sequence"][0]["connector_id"], p["sequence"][0]["segment_id"], p["final_heading"]))

    restr = []
    for sid, con, tid, head in prohib:
        for e1, a1, b1 in seg_edges.get(sid, []):
            if b1 != con and a1 != con:
                continue
            for e2, a2, b2 in seg_edges.get(tid, []):
                if (head == "forward" and a2 == con) or (head == "backward" and b2 == con):
                    restr.append((e1, node_ids[con], e2))
    E = {k: np.array(v) for k, v in E.items()}
    return E, pts, np.array([[p.x, p.y] for p in nodes]), names, restr


def elevations(E, pts):
    """Flyover profiles: OSM says which stretch is a bridge and what it crosses, not how high it
    is. Give 6.2 m per level where something passes beneath and ramp down at 7 %."""
    n = len(pts)
    start = np.r_[0, np.cumsum([len(p[0]) for p in pts])]
    N_ = start[-1] + E["a"].max() + E["b"].max() + 2
    nodeoff = start[-1]
    co = np.vstack([p[0] for p in pts]); br = np.concatenate([p[1] for p in pts]); lv = np.concatenate([p[2] for p in pts])
    eid = np.repeat(np.arange(n), np.diff(start))
    foot = np.isin(E["cls"], list(FOOT))
    i = np.arange(start[-1] - 1); same = eid[i] == eid[i + 1]
    keep = same & ~foot[eid[i]]
    d = np.hypot(*(co[1:] - co[:-1]).T)
    rows = np.r_[i[keep], start[:-1][~foot], start[1:][~foot] - 1]
    cols = np.r_[i[keep] + 1, nodeoff + E["a"][~foot], nodeoff + E["b"][~foot]]
    w = np.r_[np.maximum(d[keep], 1e-3), np.full(2 * (~foot).sum(), 1e-3)]
    # side streets drop back to grade four times faster than the arterial carrying the bridge
    w[: keep.sum()] *= np.where(E["cls"][eid[i[keep]]] >= 4, 4, 1)
    G = coo_matrix((w, (rows, cols)), shape=(N_, N_)).tocsr()
    up = br & (lv >= 1) & ~foot[eid]
    H = np.where(lv >= 2, 11.5, 6.2)
    # crossings beneath each bridge run
    lines = shapely.linestrings(co, indices=eid)
    tree = STRtree(lines)
    src = {6.2: [], 11.5: []}
    for e in np.unique(eid[up]):
        for q in tree.query(lines[e], predicate="intersects"):
            if q == e or foot[q] or {E["a"][q], E["b"][q]} & {E["a"][e], E["b"][e]}:
                continue
            for p in shapely.get_coordinates(shapely.intersection(lines[e], lines[q]).representative_point()):
                k = start[e] + np.argmin(np.hypot(*(pts[e][0] - p).T))
                kq = start[q] + np.argmin(np.hypot(*(pts[q][0] - p).T))
                if up[k] and lv[k] > lv[kq]:
                    src[float(H[k])].append(k)
    GR = 0.07
    off = np.zeros(start[-1])
    for h, s in src.items():
        if s:
            dist = dijkstra(G, directed=False, indices=np.unique(s), min_only=True, limit=h / GR + 20)[: start[-1]]
            off = np.maximum(off, np.where(np.isfinite(dist), h - GR * np.maximum(dist - 12, 0), 0))
    ends = np.where(~up)[0]
    # long viaducts stay up between crossings: distance to the nearest abutment
    dist = dijkstra(G, directed=False, indices=ends, min_only=True, limit=200)[: start[-1]]
    dist = np.where(np.isfinite(dist), dist, 200)
    off = np.maximum(off, np.where(up, np.minimum(H, GR * dist), 0))
    # footbridges: flat deck, steep stairs
    fb = br & foot[eid]
    off[fb] = 6.0
    off[off < 0.05] = 0
    # one value per graph node
    nv = np.zeros(N_ - nodeoff)
    np.maximum.at(nv, E["a"][~foot], off[start[:-1][~foot]]); np.maximum.at(nv, E["b"][~foot], off[start[1:][~foot] - 1])
    off[start[:-1][~foot]] = nv[E["a"][~foot]]; off[start[1:][~foot] - 1] = nv[E["b"][~foot]]
    for e in np.unique(eid[off > 0.05]):
        E["flags"][e] |= F_ELEV
    return start, co, off, eid


def fit_widths(E, start, co, eid, btree, bgeo):
    """Cap carriageways by the real gap between building footprints either side."""
    dist = np.full(len(co), 99.0)
    q = btree.query_nearest(shapely.points(co), max_distance=12, return_distance=True, all_matches=False)
    dist[q[0][0]] = q[1]
    for e in range(len(E["a"])):
        if E["cls"][e] in FOOT or E["flags"][e] & (F_ELEV | F_BRIDGE):
            continue
        d = dist[start[e]:start[e + 1]]
        gap = np.percentile(d[1:-1] if len(d) > 3 else d, 20)
        E["width"][e] = max(min(E["width"][e], 2 * (gap - 0.7)), 2.8)


def side_clearance(E, start, co, bs, cap=3.5):
    """Free distance from the centreline to the nearest footprint, left and right, per polyline vertex.

    Widths are estimates while footprints are surveyed or measured, so where the two overlap locally
    everything that moves along the road uses this to keep out of the building."""
    solid = [b["g"] for b in bs if b["type"] != B_ROOF and b["base"] < 2.5]
    tree, half = STRtree(solid), np.repeat(E["width"] / 2, np.diff(start))
    out = np.repeat((half + cap)[:, None], 2, 1)
    last = np.zeros(len(co), bool); last[start[1:] - 1] = True
    i = np.where(~last)[0]; a, b = co[i], co[i + 1]; d = b - a; l = np.hypot(*d.T); ok = l > 0.01
    i, a, b, d = i[ok], a[ok], b[ok], (d / np.maximum(l, 0.01)[:, None])[ok]
    seg = shapely.linestrings(np.stack([a, b], 1))
    for side, sg in ((0, -1), (1, 1)):  # right of A to B is (-dz, dx)
        n = np.stack([-d[:, 1], d[:, 0]], 1) * sg; w = (half[i] + cap)[:, None]
        q, g = tree.query(quad := shapely.polygons(np.stack([a, b, b + n * w, a + n * w], 1)), predicate="intersects")
        dist = shapely.distance(seg[q], shapely.intersection(quad[q], np.array(solid, object)[g]))
        for end in (0, 1):
            np.minimum.at(out[:, side], i[q] + end, dist)
    return np.round(np.clip(out, 0, 25) * 10).astype("u1")


# ---------------------------------------------------------------- buildings
B_HOUSE, B_APT, B_COMM, B_IND, B_TEMPLE, B_EDU, B_MED, B_OFFICE, B_ROOF, B_STATION, B_MOSQUE, B_CHURCH = range(12)
BCLASS = {"apartments": B_APT, "dormitory": B_APT, "residential": B_HOUSE, "house": B_HOUSE, "detached": B_HOUSE, "terrace": B_HOUSE,
          "commercial": B_COMM, "retail": B_COMM, "hotel": B_OFFICE, "office": B_OFFICE, "industrial": B_IND, "warehouse": B_IND,
          "shed": B_IND, "storage_tank": B_IND, "temple": B_TEMPLE, "mosque": B_MOSQUE, "church": B_CHURCH, "university": B_EDU, "school": B_EDU,
          "college": B_EDU, "library": B_EDU, "hospital": B_MED, "train_station": B_STATION, "transportation": B_STATION, "roof": B_ROOF,
          "shelter": B_ROOF, "parking": B_COMM, "garage": B_ROOF, "grandstand": B_ROOF, "public": B_OFFICE, "civic": B_OFFICE, "post_office": B_OFFICE}
BSUB = {"residential": B_HOUSE, "commercial": B_COMM, "education": B_EDU, "industrial": B_IND, "medical": B_MED, "civic": B_OFFICE,
        "transportation": B_STATION, "entertainment": B_COMM, "religious": B_TEMPLE}
# Footprints replaced by hand-built models (OSM ids), see src/world/landmarks
LANDMARK_FOOTPRINTS = {133117494: "orion", 149418884: "wtc", 3307038: "iskcon", 323810985: "gtworld", 1206599927: "sheraton",
                       347055047: "guruvayur", 1337306146: "veeranjaneya"}
LM_NAMES = [*LANDMARK_FOOTPRINTS.values(), "metro"]  # elevated stations are modelled around their track


def build_buildings(E, lines_main, lines_all):
    rows, geo = load("building")
    prow, pgeo = load("building_part")
    lu_rows, lu_geo = load("land_use")
    lut = STRtree(lu_geo)
    rows = [dict(r, part=False) for r in rows] + [
        dict(r, part=True, subtype=None, sources=r["sources"], has_parts=False, **{"class": r.get("class")}) for r in prow]
    byid = {r["id"]: r for r in rows if not r["part"]}
    geo = np.concatenate([geo, pgeo])
    ok = np.array([g.geom_type in ("Polygon", "MultiPolygon") for g in geo]) & shapely.contains_xy(WORLD, shapely.get_coordinates(shapely.centroid(geo)))
    for i, r in enumerate(rows):
        ok[i] &= not r.get("is_underground") and (r.get("level") or 0) >= 0
    z = np.load(CACHE / "ob_heights.npz")
    hh, pr = z["height"].astype("f4"), z["presence"].astype("f4")
    out = []
    tr_main, tr_all = STRtree(lines_main), STRtree(lines_all)
    idx = np.where(ok)[0]
    g2 = shapely.simplify(shapely.make_valid(geo[idx]), 0.15)
    use = lut.query(shapely.point_on_surface(g2), predicate="intersects")
    usemap = collections.defaultdict(set)
    relig = collections.defaultdict(float)  # size of the religious precinct a footprint stands in
    for a, b in use.T:
        if lu_rows[b]["class"] == "religious": relig[a] = max(relig[a], lu_geo[b].area)
        usemap[a].add(lu_rows[b]["class"]); usemap[a].add(lu_rows[b]["subtype"])
    dmain = np.full(len(idx), 99.0)
    q = tr_main.query_nearest(g2, max_distance=16, return_distance=True, all_matches=False)
    dmain[q[0][0]] = q[1]
    for k, (i, g) in enumerate(zip(idx, g2)):
        r = rows[i]
        polys = [p for p in shapely.get_parts(g) if p.geom_type == "Polygon" and p.area > 4]
        if not polys:
            continue
        g = max(polys, key=lambda p: p.area)
        if g.interiors:
            g = Polygon(g.exterior, [h for h in g.interiors if Polygon(h).area > 6])
        g = shapely.geometry.polygon.orient(g, 1.0)
        area = g.area
        parent = byid.get(r.get("building_id")) if r["part"] else None
        t = BCLASS.get(r["class"] or (parent or {}).get("class"), BSUB.get(r["subtype"]))
        u = usemap[k]
        # measured height: Open Buildings 2.5D (2023) inside the footprint
        a0, b0, a1, b1 = g.bounds
        i0, i1, j0, j1 = int((b0 - Z0) / 2), int((b1 - Z0) / 2) + 1, int((a0 - X0) / 2), int((a1 - X0) / 2) + 1
        i0, j0 = max(i0, 0), max(j0, 0)
        ws, hs_ = pr[i0:i1, j0:j1], hh[i0:i1, j0:j1]
        meas = 0.0
        if ws.size:
            yy, xx = np.mgrid[i0:i0 + ws.shape[0], j0:j0 + ws.shape[1]]
            m = shapely.contains_xy(g, X0 + (xx + 0.5) * 2, Z0 + (yy + 0.5) * 2) if ws.size > 9 else np.ones_like(ws, bool)
            m &= ws > 0.3
            if m.any():
                meas = float(np.percentile(hs_[m], 70))
        lev = r["num_floors"] or 0
        if t is None:
            if u & {"industrial", "works"}: t = B_IND if area > 90 else B_HOUSE
            elif u & {"religious"}: t = B_TEMPLE if relig[k] < 2500 and area > 0.12 * relig[k] else B_EDU
            elif u & {"education", "school", "college", "university"}: t = B_EDU if area > 120 else B_HOUSE
            elif u & {"hospital", "medical", "clinic"}: t = B_MED if area > 120 else B_HOUSE
            elif u & {"commercial", "retail"} and area > 70: t = B_COMM
            elif area > 330 and meas > 12: t = B_APT
            elif area > 900: t = B_COMM if meas > 7 else B_IND
            elif dmain[k] < 13 and area > 60: t = B_COMM
            else: t = B_HOUSE
        if r["height"]: h, hs = r["height"], 0
        elif lev: h, hs = lev * 3.2 + 0.8, 1
        elif meas >= 2.6: h, hs = meas, 2
        else: h, hs = 3.6 + 3.1 * rng.integers(0, 3) if area > 35 else 3.4, 3
        base = 0.0
        if r["part"]:
            base = r.get("min_height") or 0
        elif r["has_parts"] and not lev and not r["height"]:
            h = min(h, 9)
        ds, oid, ot = source(parent or r)
        out.append(dict(g=g, type=t, h=float(h), hs=hs, base=float(base), lev=lev, ds=ds, oid=oid, ot=ot, name=primary(r) or "",
                        area=area, main=dmain[k] < 13, lm="metro" if r["class"] == "train_station" and (r.get("level") or 0) >= 1 else LANDMARK_FOOTPRINTS.get(oid) if not r["part"] or oid == 1206599927 else None))
    # which walls look onto a street
    mids, ref = [], []
    for b_i, b in enumerate(out):
        c = shapely.get_coordinates(b["g"].exterior)[:-1]
        mids.append((c + np.roll(c, -1, 0)) / 2); ref.append(len(c))
        b["c"] = c
    mids = np.vstack(mids)
    f = np.zeros(len(mids), "u1")
    for tr, bit, dmax in ((tr_all, 1, 9), (tr_main, 2, 15)):
        f[tr.query_nearest(shapely.points(mids), max_distance=dmax, all_matches=False)[0]] |= bit
    o = 0
    for b, n in zip(out, ref):
        b["wall"] = f[o:o + n]; o += n
    return out


# ---------------------------------------------------------------- ground partition
M_GROUND, M_ROAD, M_WALK, M_GRASS, M_WOOD, M_WATER, M_PITCH, M_RAIL, M_PAVED, M_DIRT = range(10)
LU_MAT = {"park": M_GRASS, "garden": M_GRASS, "grass": M_GRASS, "orchard": M_WOOD, "plant_nursery": M_WOOD, "cemetery": M_GRASS, "pitch": M_PITCH,
          "playground": M_PITCH, "recreation_ground": M_PITCH, "track": M_PITCH, "commercial": M_PAVED, "retail": M_PAVED, "religious": M_PAVED,
          "pedestrian": M_PAVED, "industrial": M_DIRT, "works": M_DIRT, "construction": M_DIRT, "brownfield": M_DIRT, "hospital": M_PAVED,
          "wood": M_WOOD, "forest": M_WOOD, "scrub": M_GRASS, "grassland": M_GRASS, "species_management_area": M_WOOD, "platform": M_PAVED,
          "scree": M_DIRT, "railway": M_RAIL}
G = {}


def polygonal(g):
    """drop the stray points and lines overlay operations leave behind"""
    if g.geom_type in ("Polygon", "MultiPolygon"):
        return g
    ps = [q for p in shapely.get_parts(g) for q in shapely.get_parts(p) if q.geom_type == "Polygon" and q.area > 1e-4]
    return unary_union(ps) if ps else Polygon()


def chunk_ground(key):
    cx, cz = key
    x0, z0 = cx * CHUNK, cz * CHUNK
    cb = box(x0, z0, x0 + CHUNK, z0 + CHUNK)
    big = box(x0 - 20, z0 - 20, x0 + CHUNK + 20, z0 + CHUNK + 20)
    def clip(name):
        tree, geoms = G[name]
        ids = tree.query(big, predicate="intersects")
        return ids, [geoms[i] for i in ids]
    rid, rl = clip("roads")
    hw = G["halfw"][rid]; sw = G["walkw"][rid]; foot = G["isfoot"][rid]
    drive = [i for i in range(len(rl)) if not foot[i]]
    clean = lambda g: polygonal(shapely.make_valid(shapely.simplify(g, 0.06)))
    U = lambda gs: unary_union(gs) if len(gs) else Polygon()
    road = U([shapely.buffer(rl[i], hw[i], quad_segs=4) for i in drive])
    # closing rounds off junction corners like real kerb radii
    road = clean(road.buffer(2.0, quad_segs=3).buffer(-2.0, quad_segs=3).intersection(cb))
    walk = clean(U([shapely.buffer(rl[i], hw[i] + sw[i], quad_segs=3) for i in drive if sw[i] > 0] +
                   [shapely.buffer(rl[i], hw[i], quad_segs=2) for i in range(len(rl)) if foot[i]]).intersection(cb))
    layers = [(M_WATER, U(clip("water")[1])), (M_ROAD, road), (M_WALK, walk), (M_RAIL, U(clip("rail")[1]))]
    ids, lg = clip("land")
    bym = collections.defaultdict(list)
    for i, g in zip(ids, lg):
        bym[G["landmat"][i]].append(g)
    for m in (M_PITCH, M_WOOD, M_GRASS, M_RAIL, M_PAVED, M_DIRT):
        if bym[m]:
            layers.append((m, U(bym[m])))
    taken, parts = Polygon(), []
    for m, g in layers:
        g = polygonal(shapely.make_valid(g.intersection(cb).difference(taken)))
        if not g.is_empty:
            taken = polygonal(shapely.make_valid(taken.union(g)))
            parts.append((m, g))
    parts.append((M_GROUND, polygonal(cb.difference(taken))))
    n = int(CHUNK / CELL)
    tri = []
    for j in range(n):
        for i in range(n):
            a, b, c, d = (x0 + i * CELL, z0 + j * CELL), (x0 + (i + 1) * CELL, z0 + j * CELL), (x0 + i * CELL, z0 + (j + 1) * CELL), (x0 + (i + 1) * CELL, z0 + (j + 1) * CELL)
            tri += [Polygon([a, b, d]), Polygon([a, d, c])]
    tri = np.array(tri)
    V, I, M, nv = [], [], [], 0
    for m, g in parts:
        shapely.prepare(g)
        hit = np.where(shapely.intersects(g, tri))[0]
        for p in shapely.get_parts(shapely.intersection(g, tri[hit])):
            for q in shapely.get_parts(p):
                if q.geom_type != "Polygon" or q.area < 0.01:
                    continue
                rings = [np.asarray(q.exterior.coords)[:-1]] + [np.asarray(h.coords)[:-1] for h in q.interiors]
                v = np.vstack(rings)[:, :2]
                t = earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype("u4"))
                V.append(v); I.append(t.astype("u4") + nv); M.append(np.full(len(v), m, "u1")); nv += len(v)
    V = np.vstack(V); I = np.concatenate(I)
    # wind upwards (three.js: +y normal for x/z plane)
    a, b, c = V[I[0::3]], V[I[1::3]], V[I[2::3]]
    u, w = b - a, c - a
    flip = u[:, 0] * w[:, 1] - u[:, 1] * w[:, 0] > 0
    I = I.reshape(-1, 3); I[flip] = I[flip][:, ::-1]; I = I.ravel()
    kerb = []
    dry = next((g for m, g in parts if m == M_ROAD), None)
    if dry is not None:
        bl = shapely.intersection(shapely.boundary(dry), shapely.boundary(cb).buffer(0.02).symmetric_difference(cb.buffer(1)))
        for s in shapely.get_parts(shapely.intersection(bl, tri)):
            for l in shapely.get_parts(s):
                if l.geom_type == "LineString" and l.length > 0.05:
                    c = np.asarray(l.coords)[:, :2]
                    kerb.append(np.column_stack([c[:-1], c[1:]]))
    kerb = np.vstack(kerb) if kerb else np.zeros((0, 4))
    q = lambda v: np.round((v - np.array([x0, z0] * (v.shape[1] // 2))) * 80).astype("i2")
    return key, dict(gPos=q(V), gIdx=I if nv > 65535 else I.astype("u2"), gMat=np.concatenate(M), kerb=q(kerb)), (road.area, walk.area)


def main():
    global rng
    flatten_lakes()
    log("roads")
    E, pts, nodes, names, restr = build_roads()
    start, co, off, eid = elevations(E, pts)
    lines = shapely.linestrings(co, indices=eid)
    drivable = np.array([c not in FOOT for c in E["cls"]])
    mainr = np.isin(E["cls"], [0, 1, 2, 3])
    log("edges", len(lines), "nodes", len(nodes), "elevated", int(((E["flags"] & F_ELEV) > 0).sum()), "restrictions", len(restr))
    B = build_buildings(E, lines[mainr], lines[drivable])
    bgeo = np.array([b["g"] for b in B]); btree = STRtree(bgeo)
    log("buildings", len(B), "height source", collections.Counter(b["hs"] for b in B), "types", collections.Counter(b["type"] for b in B))
    fit_widths(E, start, co, eid, btree, bgeo)
    clr = side_clearance(E, start, co, B)
    log('roads pinched by a footprint', int(((clr / 10).min(1) < np.repeat(E['width'] / 2, np.diff(start)) - 0.3).sum()), 'of', len(co), 'points')

    # ground inputs: at-grade pieces only
    pieces, hw, sw, isf = [], [], [], []
    for e in range(len(lines)):
        c = E["cls"][e]
        if E["flags"][e] & F_TUNNEL:
            continue
        o = off[start[e]:start[e + 1]]
        if (o > 0.25).any():
            low = o <= 0.25
            p = co[start[e]:start[e + 1]]
            runs = np.split(np.arange(len(p)), np.where(np.diff(low.astype(int)))[0] + 1)
            gs = [LineString(p[r]) for r in runs if low[r[0]] and len(r) > 1]
        else:
            gs = [lines[e]]
        for g in gs:
            pieces.append(g); hw.append(E["width"][e] / 2); sw.append(SPEC[c][2]); isf.append(c in FOOT)
    pieces = np.array(pieces)
    wr, wg = load("water")
    wat = [shapely.buffer(g, 2.0 if r["class"] == "drain" else 5.0) if g.geom_type.endswith("LineString") else g for r, g in zip(wr, wg)
           if g.geom_type != "Point" and r["class"] != "sea"]
    sr, sg = load("segment")
    rails = [(r, g) for r, g in zip(sr, sg) if r["subtype"] == "rail"]
    railb = [shapely.buffer(g, 2.4) for r, g in rails if r["class"] != "subway" and g.intersects(WORLD)]
    lr, lg = load("land_use"); nr, ng = load("land"); ir, ig = load("infrastructure")
    land, mats = [], []
    for r, g in list(zip(lr, lg)) + list(zip(nr, ng)) + list(zip(ir, ig)):
        m = LU_MAT.get(r["class"])
        if m is not None and g.geom_type in ("Polygon", "MultiPolygon"):
            land.append(shapely.make_valid(g)); mats.append(m)
    land = np.array(land); wat = np.array([shapely.make_valid(w) for w in wat]); railb = np.array(railb)
    G.update(roads=(STRtree(pieces), pieces), halfw=np.array(hw), walkw=np.array(sw), isfoot=np.array(isf), water=(STRtree(wat), wat),
             rail=(STRtree(railb), railb), land=(STRtree(land), land), landmat=mats)
    keys = [(cx, cz) for cz in range(CZ0, CZ1) for cx in range(CX0, CX1)]
    log("ground partition for", len(keys), "chunks")
    with Pool(4) as p:
        ground = {k: (a, s) for k, a, s in p.imap_unordered(chunk_ground, keys, chunksize=4)}
    log("ground verts", sum(len(a["gPos"]) for a, _ in ground.values()), "tris", sum(len(a["gIdx"]) // 3 for a, _ in ground.values()),
        "kerbs", sum(len(a["kerb"]) for a, _ in ground.values()))

    # ------------------------------------------------ vegetation: mapped trees + NDVI-driven placement
    s = np.load(CACHE / "sentinel.npz")
    red, nir = s["B04"][0].astype("f4"), s["B08"][0].astype("f4")
    ndvi = (nir - red) / (nir + red + 1)
    nd = lambda p: ndvi[((p[:, 1] - TZ0) / 5).astype(int).clip(0, ndvi.shape[0] - 1), ((p[:, 0] - TX0) / 5).astype(int).clip(0, ndvi.shape[1] - 1)]
    cand = []
    for e in np.where(drivable & ((E["flags"] & (F_ELEV | F_TUNNEL)) == 0))[0]:  # avenue trees at the kerb
        L = lines[e].length
        if L < 14: continue
        t = np.arange(7, L - 5, 8.0) + rng.uniform(-2, 2)
        a = shapely.get_coordinates(shapely.line_interpolate_point(lines[e], t)); b = shapely.get_coordinates(shapely.line_interpolate_point(lines[e], t + 0.5))
        d = b - a; d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
        o = E["width"][e] / 2 + 0.7
        nrm = np.column_stack([-d[:, 1], d[:, 0]])
        cand += [a + nrm * o, a - nrm * o]
    street = np.vstack(cand)
    gx, gz = np.meshgrid(np.arange(X0, X1, 6.5), np.arange(Z0, Z1, 6.5))
    fill = np.column_stack([gx.ravel(), gz.ravel()]); fill += rng.uniform(-2.6, 2.6, fill.shape)
    mt = np.array([[g.x, g.y] for r, g in zip(nr, ng) if r["class"] == "tree" and g.within(WORLD)])
    P = np.vstack([mt, street, fill]); kind = np.r_[np.zeros(len(mt)), np.ones(len(street)), np.full(len(fill), 2)]
    inw = (P[:, 0] > X0) & (P[:, 0] < X1) & (P[:, 1] > Z0) & (P[:, 1] < Z1)
    v = nd(P)
    prob = np.where(kind == 1, np.clip((v - 0.22) / 0.3, 0, 0.9), np.clip((v - 0.33) / 0.35, 0, 0.85))
    keep = inw & ((kind == 0) | (rng.random(len(P)) < prob))
    P, kind, v = P[keep], kind[keep], v[keep]
    pt = shapely.points(P)
    bad = np.zeros(len(P), bool)
    bad[btree.query(pt, predicate="dwithin", distance=0.7)[0]] = True
    rt = STRtree(shapely.buffer(pieces[~np.array(isf)], np.array(hw)[~np.array(isf)] + 0.25))
    bad[rt.query(pt, predicate="intersects")[0]] = True
    for tr in (STRtree(wat), STRtree(railb)):
        bad[tr.query(pt, predicate="intersects")[0]] = True
    P, kind, v = P[~bad | (kind == 0)], kind[~bad | (kind == 0)], v[~bad | (kind == 0)]
    size = np.clip(3.5 + 9 * v + rng.normal(0, 1.4, len(P)), 3.5, 14)
    spec = rng.integers(0, 4, len(P)).astype("u1")
    # palms are common in house gardens, rare along streets
    log("trees", len(P), "of which mapped in OSM", int((kind == 0).sum()))

    # ------------------------------------------------ street furniture
    lampP = []
    for e in np.where(np.isin(E["cls"], [0, 1, 2, 3, 4, 7]) & ((E["flags"] & F_TUNNEL) == 0))[0]:
        L, w = lines[e].length, E["width"][e]
        if L < 16: continue
        step = 28 if E["cls"][e] < 4 else 38
        for k, t in enumerate(np.arange(step / 2, L, step)):
            a, b = lines[e].interpolate(t), lines[e].interpolate(t + 0.5)
            dx, dz = b.x - a.x, b.y - a.y
            m = math.hypot(dx, dz) or 1
            sgn = 1 if k % 2 else -1
            lampP.append((a.x - dz / m * sgn * (w / 2 + 0.4), a.y + dx / m * sgn * (w / 2 + 0.4), math.atan2(dx * sgn, dz * sgn), np.interp(t, np.linspace(0, L, start[e + 1] - start[e]), off[start[e]:start[e + 1]]), E["cls"][e] < 4))
    lampP = np.array(lampP)
    bad = np.zeros(len(lampP), bool); lp = shapely.points(lampP[:, :2])
    bad[btree.query(lp, predicate="intersects")[0]] = True
    ground_r = STRtree(shapely.buffer(pieces[~np.array(isf)], np.array(hw)[~np.array(isf)]))
    bad[ground_r.query(lp, predicate="intersects")[0]] = True
    bad &= lampP[:, 3] < 1
    lampP = lampP[~bad]
    log("lamps", len(lampP))

    # ------------------------------------------------ chunk files
    shutil.rmtree(OUT / "chunks", ignore_errors=True)
    cof = lambda x, z: (np.floor(np.asarray(x) / CHUNK).astype(int), np.floor(np.asarray(z) / CHUNK).astype(int))
    cen = shapely.get_coordinates(shapely.centroid(bgeo))
    bx, bz = cof(cen[:, 0], cen[:, 1])
    bych = collections.defaultdict(list)
    for i, k in enumerate(zip(bx, bz)): bych[k].append(i)
    tx, tz = cof(P[:, 0], P[:, 1]); lx, lz = cof(lampP[:, 0], lampP[:, 1])
    bnames, chunk_index, total = [""], [], 0
    bnidx = {"": 0}
    for k in keys:
        x0, z0 = k[0] * CHUNK, k[1] * CHUNK
        a = dict(ground[k][0])
        ids = bych[k]
        rings, verts, wall = [0], [], []
        ringst = [0]
        for i in ids:
            b = B[i]
            rs = [b["c"]] + [np.asarray(h.coords)[:-1, :2] for h in b["g"].interiors]
            for q, r in enumerate(rs):
                verts.append(r); wall.append(b["wall"] if q == 0 else np.zeros(len(r), "u1")); rings.append(rings[-1] + len(r))
            ringst.append(ringst[-1] + len(rs))
            if b["name"] not in bnidx:
                bnidx[b["name"]] = len(bnames); bnames.append(b["name"])
        bs = [B[i] for i in ids]
        a.update(bRing=np.array(ringst, "u4"), bRingV=np.array(rings, "u4"),
                 bPos=np.round((np.vstack(verts) - [x0, z0]) * 50).astype("i2") if verts else np.zeros((0, 2), "i2"),
                 bWall=np.concatenate(wall) if wall else np.zeros(0, "u1"),
                 bType=np.array([b["type"] for b in bs], "u1"), bH=np.array([round(b["h"] * 10) for b in bs], "u2"),
                 bBase=np.array([round(b["base"] * 10) for b in bs], "u2"), bHs=np.array([b["hs"] for b in bs], "u1"),
                 bLev=np.array([min(b["lev"], 255) for b in bs], "u1"), bSrc=np.array([b["ds"] * 4 + " nwr".index(b["ot"] or " ") for b in bs], "u1"),
                 bOsm=np.array([b["oid"] for b in bs], "f8"), bName=np.array([bnidx[b["name"]] for b in bs], "u4"),
                 bMain=np.array([b["main"] for b in bs], "u1"),
                 bLm=np.array([0 if not b["lm"] else 1 + LM_NAMES.index(b["lm"]) for b in bs], "u1"))
        t = (tx == k[0]) & (tz == k[1]); l = (lx == k[0]) & (lz == k[1])
        a.update(tPos=np.round((P[t] - [x0, z0]) * 50).astype("i2"), tH=np.round(size[t] * 10).astype("u1"), tKind=(spec[t] + 4 * (kind[t] == 0)).astype("u1"),
                 lamp=np.column_stack([lampP[l, 0] - x0, lampP[l, 1] - z0, lampP[l, 2], lampP[l, 3], lampP[l, 4]]).astype("f4"))
        pack(OUT / "chunks" / f"{k[0]}_{k[1]}.twin", a, {"cx": k[0], "cz": k[1]})
        chunk_index.append([k[0], k[1], len(ids), round(max([b["h"] for b in bs], default=0), 1)])
    log("chunks written", sum(f.stat().st_size for f in (OUT / "chunks").iterdir()) // 1024, "KiB")

    # ------------------------------------------------ signals and crossings from OSM nodes
    deg = np.bincount(np.r_[E["a"][drivable], E["b"][drivable]], minlength=len(nodes))
    pt_of = lambda cls: np.array([[shapely.centroid(g).x, shapely.centroid(g).y] for r, g in zip(ir, ig) if r["class"] == cls and shapely.centroid(g).within(WORLD)])
    sig, cross = pt_of("traffic_signals"), pt_of("crossing")
    jn = np.where(deg >= 3)[0]; jt = STRtree(shapely.points(nodes[jn]))
    q = jt.query_nearest(shapely.points(sig), max_distance=35, all_matches=False)
    signals = np.unique(jn[q[1]])
    et = STRtree(lines[drivable]); de = np.where(drivable)[0]
    q = et.query_nearest(shapely.points(cross), max_distance=6, all_matches=False)
    crossings = [[int(de[b]), round(float(lines[de[b]].project(Point(cross[a]))), 1)] for a, b in q.T]
    nc, lab = connected_components(coo_matrix((np.ones(int(drivable.sum())), (E["a"][drivable], E["b"][drivable])), shape=(len(nodes),) * 2), directed=False)
    big = np.bincount(lab[np.unique(np.r_[E["a"][drivable], E["b"][drivable]])]).max() / len(np.unique(np.r_[E["a"][drivable], E["b"][drivable]]))
    log("signals", len(signals), "crossings", len(crossings), f"largest connected road component {big:.1%}")
    pack(OUT / "roads.twin", dict(nPos=nodes.astype("f4"), eA=E["a"].astype("u4"), eB=E["b"].astype("u4"), eCls=E["cls"].astype("u1"),
         eFlags=E["flags"].astype("u1"), eName=E["name"].astype("u4"), eWidth=np.round(E["width"] * 10).astype("u1"), eSpeed=E["speed"].astype("u1"),
         eLen=E["len"].astype("f4"), eStart=start.astype("u4"), eOsm=E["src"].astype("f8"), pPos=co.astype("f4"), pOff=off.astype("f4"), pClr=clr.ravel(),
         signals=signals.astype("u4"), crossings=np.array(crossings, "f4"), restrictions=np.array(restr, "u4").reshape(-1, 3)), {"names": names, "classes": CLS})
    pack(OUT / "terrain.twin", dict(h=terr), {"nx": NTX, "nz": NTZ, "x0": TX0, "z0": TZ0, "cell": CELL, "base": BASE})

    # ------------------------------------------------ metro and railway
    metro = []
    for r, g in rails:
        if r["class"] not in ("subway", "standard_gauge") or not g.intersects(WORLD): continue
        fl = r["rail_flags"] or []
        nmv = " ".join([primary(r)] + [str(v[1]) for v in ((r["names"] or {}).get("common") or [])] + [x["name"] or "" for x in r["routes"] or []])
        g2 = shapely.segmentize(g, 20)
        c = shapely.get_coordinates(g2)
        t = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; t = t / t[-1]
        tun = [int(any("is_tunnel" in f["values"] and (f["between"] or [0, 1])[0] <= q_ <= (f["between"] or [0, 1])[1] for f in fl)) for q_ in t]
        m = (c[:, 0] > X0 - 1500) & (c[:, 0] < X1 + 1500) & (c[:, 1] > Z0 - 1500) & (c[:, 1] < Z1 + 1500)
        for run in np.split(np.arange(len(c)), np.where(~m)[0]):
            run = run[m[run]]
            if len(run) > 1:
                metro.append(dict(kind="metro" if r["class"] == "subway" else "rail", name=nmv, osm=source(r)[1], pts=np.round(c[run], 2).tolist(), tunnel=[tun[i] for i in run]))
    stations = []
    for r, g in zip(ir, ig):
        if r["class"] in ("subway_station", "railway_station"):
            p = shapely.centroid(g)
            if WORLD.buffer(600).contains(p): stations.append(dict(name=primary(r), kind=r["class"], x=round(p.x, 1), z=round(p.y, 1), osm=source(r)[1]))
    json.dump(dict(tracks=metro, stations=stations), open(OUT / "metro.json", "w"), ensure_ascii=False, separators=(",", ":"))

    # ------------------------------------------------ obstacle raster for cameras and the drone: metres above ground, 8 m cells
    from rasterio.features import rasterize
    from rasterio.transform import from_origin as fo
    shapes = [(b["g"], min(255, math.ceil(b["h"]))) for b in sorted(B, key=lambda b: b["h"])]
    for t in metro:
        if t["kind"] == "metro":
            shapes += [(LineString([p, q]).buffer(7), 21) for p, q, u in zip(t["pts"], t["pts"][1:], t["tunnel"]) if not u and shapely.Point(p).within(WORLD)]
    # rasterio is north-up, so flip z
    rf = rasterize([(shapely.transform(g, lambda c: c * [1, -1]), v) for g, v in shapes], out_shape=(int((Z1 - Z0) / 8), int((X1 - X0) / 8)), transform=fo(X0, -Z0, 8, 8), all_touched=True, dtype="uint8")
    pack(OUT / "roof.twin", dict(h=rf), {"nx": rf.shape[1], "nz": rf.shape[0], "x0": X0, "z0": Z0, "cell": 8})

    # ------------------------------------------------ points of interest
    pr, pg = load("place")
    seen, pois = set(), []
    cats = collections.Counter()
    for r, g in zip(pr, pg):
        n = primary(r)
        cat = r.get("basic_category") or ((r.get("categories") or {}).get("primary")) or ""
        if not n or (r["confidence"] or 0) < 0.77 or r.get("operating_status") == "permanently_closed" or not g.within(WORLD): continue
        key = (re.sub(r"\W+", "", n.lower())[:14], round(g.x / 60), round(g.y / 60))
        if key in seen: continue
        seen.add(key); cats[cat] += 1
        pois.append([n[:60], cat, round(g.x, 1), round(g.y, 1)])
    osmp = []
    for r, g in list(zip(ir, ig)) + list(zip(lr, lg)) + list(zip(wr, wg)) + list(zip(nr, ng)):
        n = primary(r); p = shapely.centroid(g)
        if p.within(WORLD) and (n or r["class"] in ("bus_stop",)) and (source(r)[1] == 133117493 or r["class"] in (
                "bus_stop", "bus_station", "park", "school", "college", "university", "hospital", "clinic", "religious", "garden", "recreation_ground",
                "playground", "artwork", "peak", "lake", "pond", "cemetery", "retail", "substation")):
            osmp.append([n or "Bus stop", r["class"], round(p.x, 1), round(p.y, 1), source(r)[1]])
    for r, g in zip(*load("building")):  # underground buildings are listed, not drawn
        if primary(r) and (r.get("level") or 0) < 0 and g.within(WORLD):
            osmp.append([primary(r), "underground_market" if r["class"] == "retail" else "underground", round(g.centroid.x, 1), round(g.centroid.y, 1), source(r)[1]])
    dr, dg = load("division")
    areas = [[primary(r), r["subtype"], round(g.x, 1), round(g.y, 1), source(r)[1]] for r, g in zip(dr, dg)
             if primary(r) and source(r)[0] == 0 and g.geom_type == "Point" and g.within(WORLD) and r["subtype"] in ("neighborhood", "microhood", "macrohood", "locality")]
    json.dump(dict(places=pois, osm=osmp, areas=areas), open(OUT / "pois.json", "w"), ensure_ascii=False, separators=(",", ":"))
    log("pois", len(pois), "osm features", len(osmp), cats.most_common(12))

    # ------------------------------------------------ satellite drape
    img = np.clip((s["TCI"].transpose(1, 2, 0).astype("f4") / 255) ** 0.85 * 1.18, 0, 1)
    Image.fromarray((img * 255).astype("u1")).save(OUT / "satellite.jpg", quality=88)

    hs = collections.Counter(b["hs"] for b in B); ds = collections.Counter(b["ds"] for b in B)
    json.dump(dict(
        origin=dict(lon=LON0, lat=LAT0, mPerLon=MLON, mPerLat=MLAT), bounds=[X0, Z0, X1, Z1], bbox=[W, S, E_, N_], chunk=CHUNK, pad=PADT,
        chunks=chunk_index, buildingNames=bnames, version=f"{OVERTURE_RELEASE}/{int(time.time())}", landmarkFootprints=LM_NAMES,
        stats=dict(buildings=len(B), heightOsm=hs[0], heightLevels=hs[1], heightMeasured=hs[2], heightProcedural=hs[3], fromOsm=ds[0], fromGoogle=ds[1],
                   fromMicrosoft=ds[2], roadEdges=len(lines), roadKm=round(float(E["len"][drivable].sum()) / 1000, 1), connected=round(float(big), 4), trees=len(P),
                   treesMapped=int((kind == 0).sum()), pois=len(pois), signals=len(signals), crossings=len(crossings)),
        sources=[
            dict(name="OpenStreetMap", via=f"Overture Maps {OVERTURE_RELEASE}", license="ODbL 1.0", text="© OpenStreetMap contributors", url="https://www.openstreetmap.org/copyright"),
            dict(name="Google Open Buildings v3 / 2.5D Temporal (2023)", license="CC BY 4.0 / ODbL", text="Google Open Buildings", url="https://sites.research.google/gr/open-buildings/"),
            dict(name="Microsoft Global ML Building Footprints", license="ODbL 1.0", text="Microsoft", url="https://github.com/microsoft/GlobalMLBuildingFootprints"),
            dict(name="Copernicus DEM GLO-30", license="Copernicus DEM licence", text="© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA", url="https://dataspace.copernicus.eu/"),
            dict(name="Sentinel-2 L2A, 23 Nov 2026", license="Copernicus open data", text="Contains modified Copernicus Sentinel data 2026", url="https://sentinels.copernicus.eu/"),
            dict(name="Overture Maps Places", license="CDLA-Permissive 2.0", text="Overture Maps Foundation", url="https://docs.overturemaps.org/attribution/")]),
        open(OUT / "world.json", "w"), ensure_ascii=False, separators=(",", ":"))
    np.savez(CACHE / "debug.npz", co=co, off=off, start=start)
    log("done")


E_, N_ = E, N
if __name__ == "__main__":
    main()
