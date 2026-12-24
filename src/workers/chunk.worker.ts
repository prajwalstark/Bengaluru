/// <reference lib="webworker" />
import earcut from 'earcut';
import { readTwin, type TwinArray } from '../utils/twin';
import { cachedFetch, useCacheVersion } from '../performance/AssetCache';
import { sampleTerrain, type TerrainGrid } from '../world/heightField';
import { B, M } from '../world/materialsIds';
import { BuildingMesh, GroundMesh, MarkMesh } from './meshBuilder';

export interface WorkerInit { type: 'init'; terrain: TerrainGrid; roads: RoadLite; version: string; chunk: number; landmarkModels: boolean }
export interface RoadLite {
  eA: Uint32Array; eB: Uint32Array; eCls: Uint8Array; eFlags: Uint8Array; eWidth: Uint8Array; eStart: Uint32Array; eLen: Float32Array;
  pPos: Float32Array; pOff: Float32Array; nPos: Float32Array; signals: Uint32Array; crossings: Float32Array;
}
export interface WorkerJob { type: 'chunk' | 'detail'; id: number; cx: number; cz: number }

let T: TerrainGrid, R: RoadLite, CH = 400, skipLandmarks = true;
const byChunk = new Map<string, number[]>();
const crossByEdge = new Map<number, number[]>();
let nodeHalf: Float32Array, nodeDeg: Uint8Array, isSignal: Uint8Array;
const H = (x: number, z: number) => sampleTerrain(T, x, z);
const FOOT_FROM = 8, FOOT_TO = 12; // class ids of footways
const isFoot = (c: number) => c >= FOOT_FROM && c <= FOOT_TO;

function init(m: WorkerInit) {
  T = m.terrain; R = m.roads; CH = m.chunk; skipLandmarks = m.landmarkModels;
  useCacheVersion(m.version);
  const n = R.nPos.length / 2;
  nodeHalf = new Float32Array(n); nodeDeg = new Uint8Array(n); isSignal = new Uint8Array(n);
  for (const s of R.signals) isSignal[s] = 1;
  for (let e = 0; e < R.eA.length; e++) {
    const mid = (R.eStart[e] + R.eStart[e + 1]) >> 1;
    const k = `${Math.floor(R.pPos[mid * 2] / CH)}_${Math.floor(R.pPos[mid * 2 + 1] / CH)}`;
    (byChunk.get(k) ?? byChunk.set(k, []).get(k)!).push(e);
    if (isFoot(R.eCls[e])) continue;
    for (const v of [R.eA[e], R.eB[e]]) { nodeDeg[v]++; nodeHalf[v] = Math.max(nodeHalf[v], R.eWidth[e] / 20) }
  }
  for (let i = 0; i < R.crossings.length; i += 2) {
    const e = R.crossings[i];
    (crossByEdge.get(e) ?? crossByEdge.set(e, []).get(e)!).push(R.crossings[i + 1]);
  }
}

const rand = (s: number) => { let t = (s * 0x9e3779b1) >>> 0; return () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296 } };

function inRing(px: number, pz: number, p: Float32Array, a: number, b: number) {
  let c = false;
  for (let i = a, j = b - 1; i < b; j = i++) {
    const xi = p[i * 2], zi = p[i * 2 + 1], xj = p[j * 2], zj = p[j * 2 + 1];
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

type Arrays = Record<string, TwinArray>;

/** Mapped footprints extruded to their sourced height. `detail` adds procedural architecture on top. */
function buildings(A: Arrays, cx: number, cz: number, detail: boolean) {
  const g = new BuildingMesh();
  const x0 = cx * CH, z0 = cz * CH;
  const n = A.bType.length, P = new Float32Array(A.bPos.length);
  for (let i = 0; i < P.length; i += 2) { P[i] = x0 + A.bPos[i] / 50; P[i + 1] = z0 + A.bPos[i + 1] / 50 }
  const base = new Float32Array(n), centre = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const r0 = A.bRing[i], r1 = A.bRing[i + 1], a = A.bRingV[r0], b = A.bRingV[r0 + 1];
    let lo = 1e9, hi = -1e9, mx = 0, mz = 0;
    for (let k = a; k < b; k++) { const y = H(P[k * 2], P[k * 2 + 1]); lo = Math.min(lo, y); hi = Math.max(hi, y); mx += P[k * 2]; mz += P[k * 2 + 1] }
    mx /= b - a; mz /= b - a; centre[i * 2] = mx; centre[i * 2 + 1] = mz;
    const floor = (lo + hi) / 2 + 0.2, h = A.bH[i] / 10, type = A.bType[i], lift = A.bBase[i] / 10;
    base[i] = floor;
    if (skipLandmarks && A.bLm[i]) continue; // hand-built model replaces this footprint
    const top = floor + h, bot = lift > 0 ? floor + lift : lo - 0.3;
    const rnd = rand(Math.round(mx * 53) ^ Math.round(mz * 97));
    g.type = type; g.seed = Math.floor(rnd() * 256); g.bld = i; g.hdm = Math.round(h * 10);
    if (type === B.Roof) { canopy(g, P, a, b, floor, h); continue }
    const parapet = h > 3 && type !== B.Industrial ? Math.min(0.9, h * 0.15) : 0;
    const roofY = detail ? top - parapet : top;
    const gable = type === B.Industrial && b - a === 4 && r1 - r0 === 1;
    for (let r = r0; r < r1; r++) {
      const s = A.bRingV[r], e = A.bRingV[r + 1];
      for (let k = s; k < e; k++) {
        const q = k + 1 === e ? s : k + 1;
        // holes are wound the other way, so the same normal rule faces the courtyard
        g.flags = A.bWall[k] | (A.bMain[i] ? 4 : 0);
        g.wall(P[k * 2], P[k * 2 + 1], P[q * 2], P[q * 2 + 1], bot, top, floor);
        if (detail && parapet && r === r0) {
          g.type = B.Trim; g.wall(P[q * 2], P[q * 2 + 1], P[k * 2], P[k * 2 + 1], roofY, top, roofY); g.type = type;
        }
      }
    }
    g.flags = 0;
    if (gable) roofGable(g, P, a, top, h);
    else {
      const co: number[] = [], holes: number[] = [];
      for (let r = r0; r < r1; r++) { if (r > r0) holes.push(co.length / 2); for (let k = A.bRingV[r]; k < A.bRingV[r + 1]; k++) co.push(P[k * 2], P[k * 2 + 1]) }
      const tri = earcut(co, holes), v0 = g.count;
      for (let k = 0; k < co.length; k += 2) g.v(co[k], roofY, co[k + 1], 0, 1, 0, co[k] - mx, h, 0);
      for (let k = 0; k < tri.length; k += 3) {
        const [p, q, s] = [tri[k], tri[k + 1], tri[k + 2]];
        const c = (co[q * 2] - co[p * 2]) * (co[s * 2 + 1] - co[p * 2 + 1]) - (co[q * 2 + 1] - co[p * 2 + 1]) * (co[s * 2] - co[p * 2]);
        if (c < 0) g.tri(v0 + p, v0 + q, v0 + s); else g.tri(v0 + p, v0 + s, v0 + q);
      }
    }
    if (type === B.Temple) temple(g, P, a, b, mx, mz, top, h, detail);
    else if (type === B.Mosque) { g.type = B.TankWhite; g.dome(mx, mz, Math.min(4, Math.sqrt(area(P, a, b)) * 0.25), top, 1.1) }
    if (detail) details(g, P, a, b, A.bWall as Uint8Array, type, floor, h, roofY, rnd, !!A.bMain[i]);
  }
  return { mesh: g.done(), base, centre };
}

function area(P: Float32Array, a: number, b: number) {
  let s = 0;
  for (let i = a, j = b - 1; i < b; j = i++) s += P[j * 2] * P[i * 2 + 1] - P[i * 2] * P[j * 2 + 1];
  return Math.abs(s / 2);
}

function canopy(g: BuildingMesh, P: Float32Array, a: number, b: number, floor: number, h: number) {
  const y = floor + Math.max(h, 3.5), co: number[] = [];
  g.type = B.Metal; g.flags = 0;
  for (let k = a; k < b; k++) {
    const q = k + 1 === b ? a : k + 1;
    g.wall(P[k * 2], P[k * 2 + 1], P[q * 2], P[q * 2 + 1], y - 0.35, y, floor);
    co.push(P[k * 2], P[k * 2 + 1]);
  }
  const tri = earcut(co), up = g.count;
  for (let k = 0; k < co.length; k += 2) g.v(co[k], y, co[k + 1], 0, 1, 0);
  const dn = g.count;
  for (let k = 0; k < co.length; k += 2) g.v(co[k], y - 0.35, co[k + 1], 0, -1, 0);
  for (let k = 0; k < tri.length; k += 3) {
    const [p, q, s] = [tri[k], tri[k + 1], tri[k + 2]];
    const c = (co[q * 2] - co[p * 2]) * (co[s * 2 + 1] - co[p * 2 + 1]) - (co[q * 2 + 1] - co[p * 2 + 1]) * (co[s * 2] - co[p * 2]);
    const [i, j] = c < 0 ? [q, s] : [s, q];
    g.tri(up + p, up + i, up + j); g.tri(dn + p, dn + j, dn + i);
  }
  let mx = 0, mz = 0;
  for (let k = a; k < b; k++) { mx += P[k * 2] / (b - a); mz += P[k * 2 + 1] / (b - a) }
  for (let k = a; k < b; k++) {
    const x = P[k * 2] + (mx - P[k * 2]) * 0.06, z = P[k * 2 + 1] + (mz - P[k * 2 + 1]) * 0.06;
    g.box(x, z, 1, 0, 0.14, 0.14, H(x, z), y - 0.35);
  }
}

function roofGable(g: BuildingMesh, P: Float32Array, a: number, top: number, h: number) {
  const q = [0, 1, 2, 3].map((k) => [P[(a + k) * 2], P[(a + k) * 2 + 1]]);
  const l0 = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), l1 = Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]);
  const o = l0 >= l1 ? 0 : 1, c = (k: number) => q[(k + o) % 4], span = Math.min(l0, l1), rise = Math.min(span * 0.16, 5);
  const r0 = [(c(0)[0] + c(3)[0]) / 2, (c(0)[1] + c(3)[1]) / 2], r1 = [(c(1)[0] + c(2)[0]) / 2, (c(1)[1] + c(2)[1]) / 2];
  const slope = (p: number[], s: number[], r: number[], t: number[]) => {
    const dx = s[0] - p[0], dz = s[1] - p[1], L = Math.hypot(dx, dz) || 1, n = Math.hypot(rise, span / 2);
    const nx = (dz / L) * (rise / n), nz = (-dx / L) * (rise / n), ny = span / 2 / n, k = g.count;
    g.v(p[0], top, p[1], nx, ny, nz, 0, h); g.v(s[0], top, s[1], nx, ny, nz, L, h); g.v(r[0], top + rise, r[1], nx, ny, nz, L, h); g.v(t[0], top + rise, t[1], nx, ny, nz, 0, h);
    g.tri(k, k + 2, k + 1); g.tri(k, k + 3, k + 2);
  };
  slope(c(0), c(1), r1, r0); slope(c(2), c(3), r0, r1);
  const end = (p: number[], s: number[], r: number[]) => {
    const dx = s[0] - p[0], dz = s[1] - p[1], L = Math.hypot(dx, dz) || 1, k = g.count;
    for (const [v, y] of [[p, top], [s, top], [r, top + rise]] as [number[], number][]) g.v(v[0], y, v[1], dz / L, 0, -dx / L, 0, h);
    g.tri(k, k + 2, k + 1);
  };
  end(c(1), c(2), r1); end(c(3), c(0), r0);
}

/** Dravidian vimana over the mapped footprint: stepped tiers and a kalasha */
function temple(g: BuildingMesh, P: Float32Array, a: number, b: number, mx: number, mz: number, top: number, h: number, detail: boolean) {
  const ar = area(P, a, b), half = Math.min(Math.sqrt(ar) * 0.27, 4.5);
  if (ar < 12) return;
  const L = Math.hypot(P[(a + 1) * 2] - P[a * 2], P[(a + 1) * 2 + 1] - P[a * 2 + 1]) || 1;
  const ux = (P[(a + 1) * 2] - P[a * 2]) / L, uz = (P[(a + 1) * 2 + 1] - P[a * 2 + 1]) / L;
  const tiers = detail ? 5 : 4, H1 = Math.min(half * 2.3, 9);
  g.type = B.Gopuram; g.hdm = Math.round((h + H1) * 10);
  for (let t = 0; t < tiers; t++) {
    const s = half * (1 - (t / tiers) * 0.72), y = top + (H1 * t) / tiers;
    g.box(mx, mz, ux, uz, s, s * 0.85, y, y + (H1 / tiers) * 0.72, top); g.box(mx, mz, ux, uz, s * 1.08, s * 0.93, y + (H1 / tiers) * 0.72, y + H1 / tiers, top);
  }
  g.dome(mx, mz, half * 0.34, top + H1, 1.1, 8, 4);
  g.type = B.Gold; g.cyl(mx, mz, half * 0.09, top + H1 + half * 0.36, top + H1 + half * 0.7, 6, 0.02);
}

/** Procedural (not surveyed) architecture: balconies, sunshades, stair heads, tanks, solar heaters. */
function details(g: BuildingMesh, P: Float32Array, a: number, b: number, wall: Uint8Array, type: number, floor: number, h: number, roofY: number, rnd: () => number, main: boolean) {
  const seed = g.seed, home = type === B.House || type === B.Apartment, floors = Math.max(1, Math.round(h / 3.1)), fh = h / floors;
  if ((home || type === B.Commercial || type === B.Education) && h > 5) {
    for (let k = a; k < b; k++) {
      if (!(wall[k] & 1)) continue;
      const q = k + 1 === b ? a : k + 1, ax = P[k * 2], az = P[k * 2 + 1], dx = P[q * 2] - ax, dz = P[q * 2 + 1] - az, L = Math.hypot(dx, dz);
      if (L < 3.5) continue;
      const ux = dx / L, uz = dz / L, nx = uz, nz = -ux;
      const slab = (s0: number, s1: number, d: number, y0: number, y1: number, t: number, bottom = true) => {
        g.type = t; const m = (s0 + s1) / 2;
        g.box(ax + ux * m + (nx * d) / 2, az + uz * m + (nz * d) / 2, ux, uz, (s1 - s0) / 2, d / 2, y0, y1, floor, bottom);
      };
      const side = rnd() > 0.5, bal = home && L > 5, w = Math.min(L * 0.55, 6);
      for (let f = 1; f < Math.min(floors, 24); f++) {
        const y = floor + f * fh;
        if (bal && (type === B.Apartment || seed % 5 !== 0)) {
          const s0 = side ? 0.3 : L - w - 0.3, d = 1.05;
          slab(s0, s0 + w, d, y - 0.14, y, B.Trim);
          g.type = seed % 3 ? B.Trim : B.Railing;
          const rail = (p: number, o: number, hu: number, along: boolean) => g.box(ax + ux * p + nx * o, az + uz * p + nz * o, along ? ux : nx, along ? uz : nz, hu, 0.05, y, y + 0.95, floor);
          rail(s0 + w / 2, d - 0.05, w / 2, true); rail(s0 + 0.05, d / 2, d / 2, false); rail(s0 + w - 0.05, d / 2, d / 2, false);
          const r0 = side ? s0 + w + 0.2 : 0.3, r1 = side ? L - 0.3 : s0 - 0.2;
          if (r1 - r0 > 1) slab(r0, r1, 0.45, y - 0.75, y - 0.67, B.Trim);
        } else if (floors < 9) slab(0.3, L - 0.3, 0.45, y - 0.75, y - 0.67, B.Trim);
      }
      if (main && wall[k] & 2 && type === B.Commercial && seed % 3 !== 1) slab(0.2, L - 0.2, 1.1, floor + 2.75, floor + 2.85, B.Awning);
    }
  }
  if (type === B.Industrial || type === B.Temple || type === B.Mosque || type === B.Station) return;
  const ar = area(P, a, b);
  if (ar < 28) return;
  let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9, li = a, ll = 0;
  for (let k = a; k < b; k++) {
    bx0 = Math.min(bx0, P[k * 2]); bx1 = Math.max(bx1, P[k * 2]); bz0 = Math.min(bz0, P[k * 2 + 1]); bz1 = Math.max(bz1, P[k * 2 + 1]);
    const q = k + 1 === b ? a : k + 1, l = Math.hypot(P[q * 2] - P[k * 2], P[q * 2 + 1] - P[k * 2 + 1]);
    if (l > ll) { ll = l; li = k }
  }
  const lq = li + 1 === b ? a : li + 1, ux = (P[lq * 2] - P[li * 2]) / ll, uz = (P[lq * 2 + 1] - P[li * 2 + 1]) / ll;
  /** find a spot whose whole footprint stays on the roof */
  const spot = (r: number): [number, number] | null => {
    for (let t = 0; t < 9; t++) {
      const x = bx0 + rnd() * (bx1 - bx0), z = bz0 + rnd() * (bz1 - bz0);
      if ([[r, r], [-r, r], [r, -r], [-r, -r]].every(([i, j]) => inRing(x + ux * i - uz * j, z + uz * i + ux * j, P, a, b))) return [x, z];
    }
    return null;
  };
  const head = ar > 42 && seed % 4 ? spot(1.9) : null;
  if (head) { g.type = B.Trim; g.box(head[0], head[1], ux, uz, 1.7, 1.3, roofY, roofY + 2.5, roofY); g.box(head[0], head[1], ux, uz, 1.95, 1.55, roofY + 2.5, roofY + 2.62, roofY, true) }
  const tanks = Math.min(6, 1 + Math.floor(ar / 160));
  for (let t = 0; t < tanks; t++) {
    const p = head && t === 0 ? head : spot(0.8);
    if (!p) continue;
    const y = head && t === 0 ? roofY + 2.62 : roofY + 0.5, r = 0.55 + rnd() * 0.25;
    if (y < roofY + 1) { g.type = B.Trim; g.box(p[0], p[1], ux, uz, r * 0.8, r * 0.8, roofY, y, roofY) }
    g.type = rnd() < 0.72 ? B.TankBlack : B.TankWhite;
    g.cyl(p[0], p[1], r, y, y + 1.15, 8);
  }
  if (home && seed % 7 === 0) {
    const p = spot(1.3);
    if (p) {
      g.type = B.Solar; const k = g.count, y = roofY + 0.3; // collectors face south (+z)
      g.v(p[0] - 1, y, p[1] + 0.8, 0, 0.8, 0.6); g.v(p[0] + 1, y, p[1] + 0.8, 0, 0.8, 0.6); g.v(p[0] + 1, y + 1.1, p[1] - 0.6, 0, 0.8, 0.6); g.v(p[0] - 1, y + 1.1, p[1] - 0.6, 0, 0.8, 0.6);
      g.tri(k, k + 1, k + 2); g.tri(k, k + 2, k + 3);
      g.type = B.TankWhite; g.box(p[0], p[1] - 0.75, 1, 0, 1, 0.22, y + 0.9, y + 1.35);
    }
  }
}

const SUNK = new Set<number>([M.Road, M.Water]);

function ground(A: Arrays, cx: number, cz: number, key: string) {
  const g = new GroundMesh(), x0 = cx * CH, z0 = cz * CH, nV = A.gMat.length;
  for (let i = 0; i < nV; i++) {
    const x = x0 + A.gPos[i * 2] / 80, z = z0 + A.gPos[i * 2 + 1] / 80, m = A.gMat[i];
    const sx = H(x + 6, z) - H(x - 6, z), sz = H(x, z + 6) - H(x, z - 6), l = Math.hypot(sx, 12, sz);
    g.v(x, H(x, z) + (SUNK.has(m) ? 0 : 0.15), z, -sx / l, 12 / l, -sz / l, m);
  }
  g.ix.need(A.gIdx.length); g.ix.a.set(A.gIdx); g.ix.n = A.gIdx.length;
  const mk = new MarkMesh();
  for (const e of byChunk.get(key) ?? []) { if (R.eFlags[e] & 64) deck(g, e); if (!(R.eFlags[e] & 16)) marks(mk, e) }
  return { ground: g.done(), marks: mk.done() };
}

/** unit normals (to the right of travel) at every polyline vertex */
function frame(e: number) {
  const s = R.eStart[e], n = R.eStart[e + 1] - s, nx = new Float32Array(n), nz = new Float32Array(n), cum = new Float32Array(n);
  const X = (i: number) => R.pPos[(s + i) * 2], Z = (i: number) => R.pPos[(s + i) * 2 + 1];
  for (let i = 0; i < n; i++) {
    const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1), dx = X(q) - X(p), dz = Z(q) - Z(p), l = Math.hypot(dx, dz) || 1;
    nx[i] = -dz / l; nz[i] = dx / l;
    if (i) cum[i] = cum[i - 1] + Math.hypot(X(i) - X(i - 1), Z(i) - Z(i - 1));
  }
  return { s, n, nx, nz, cum, X, Z };
}

/** Flyover deck, crash barriers, abutment walls and piers for a mapped bridge edge */
function deck(g: GroundMesh, e: number) {
  const { s, n, nx, nz, cum, X, Z } = frame(e), foot = isFoot(R.eCls[e]), w = foot ? 1.3 : R.eWidth[e] / 20;
  let nextPier = 14;
  for (let i = 0; i + 1 < n; i++) {
    const o0 = R.pOff[s + i], o1 = R.pOff[s + i + 1];
    if (Math.max(o0, o1) < 0.25) continue;
    const at = (k: number, side: number, o: number, extra = 0): number[] => { const x = X(k) + nx[k] * (w + extra) * side, z = Z(k) + nz[k] * (w + extra) * side; return [x, H(X(k), Z(k)) + o + 0.03, z] };
    const L0 = at(i, -1, o0), R0 = at(i, 1, o0), L1 = at(i + 1, -1, o1), R1 = at(i + 1, 1, o1);
    g.quad(L0, R0, R1, L1, foot ? M.Paved : M.Road);
    const up = (p: number[], h: number) => [p[0], p[1] + h, p[2]];
    const drop = (p: number[], o: number) => (o > 3 ? up(p, -1.1) : [p[0], H(p[0], p[2]) - 0.3, p[2]]);
    if (Math.max(o0, o1) > 0.5) for (const sd of [-1, 1]) {
      const a = at(i, sd, o0), b = at(i + 1, sd, o1), ao = at(i, sd, o0, 0.28), bo = at(i + 1, sd, o1, 0.28), h = foot ? 1.1 : 0.85;
      const f = (p: number[], q: number[], r: number[], t: number[], m: number) => (sd > 0 ? g.quad(p, q, r, t, m) : g.quad(q, p, t, r, m));
      f(b, a, up(a, h), up(b, h), M.Barrier); f(up(b, h), up(a, h), up(ao, h), up(bo, h), M.Barrier);
      f(drop(ao, o0), drop(bo, o1), up(bo, h), up(ao, h), M.Barrier);
    }
    if (Math.min(o0, o1) > 3) g.quad(up(L0, -1.1), up(L1, -1.1), up(R1, -1.1), up(R0, -1.1), M.Concrete);
    while (nextPier < cum[i + 1]) {
      const t = (nextPier - cum[i]) / (cum[i + 1] - cum[i] || 1), o = o0 + (o1 - o0) * t;
      if (t >= 0 && o > 3.2) {
        const x = X(i) + (X(i + 1) - X(i)) * t, z = Z(i) + (Z(i + 1) - Z(i)) * t, y = H(x, z);
        pier(g, x, z, nx[i], nz[i], foot ? 0.35 : Math.min(w * 0.45, 1.6), foot ? 0.35 : 0.8, y - 0.3, y + o - 1.1);
        if (!foot) pier(g, x, z, nx[i], nz[i], w * 0.92, 0.9, y + o - 2, y + o - 1.1);
      }
      nextPier += foot ? 18 : 27;
    }
  }
}
function pier(g: GroundMesh, x: number, z: number, ux: number, uz: number, hu: number, hv: number, y0: number, y1: number) {
  const px = -uz, pz = ux, c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + ux * hu * a + px * hv * b, z + uz * hu * a + pz * hv * b]);
  for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; g.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], M.Concrete) }
}

/** kinds: 0 two-way, 1 one-way multi-lane, 2 minor centre dashes, 3 zebra, 4 stop line */
function marks(m: MarkMesh, e: number) {
  const c = R.eCls[e];
  if (isFoot(c) || c > 7) return;
  const { s, n, nx, nz, cum, X, Z } = frame(e), len = cum[n - 1], w = R.eWidth[e] / 10, oneway = !(R.eFlags[e] & 1) !== !(R.eFlags[e] & 2);
  const trim = (v: number) => (nodeDeg[v] > 2 ? nodeHalf[v] + 2.2 : 0);
  const t0 = trim(R.eA[e]), t1 = len - trim(R.eB[e]);
  const at = (d: number) => {
    let i = 0; while (i < n - 2 && cum[i + 1] < d) i++;
    const t = (d - cum[i]) / (cum[i + 1] - cum[i] || 1), L = (a: number, b: number) => a + (b - a) * t;
    const x = L(X(i), X(i + 1)), z = L(Z(i), Z(i + 1));
    return { x, z, nx: L(nx[i], nx[i + 1]), nz: L(nz[i], nz[i + 1]), o: L(R.pOff[s + i], R.pOff[s + i + 1]) };
  };
  const strip = (d0: number, d1: number, kind: number, half: number, from = -half) => {
    const ds = [d0]; for (let i = 0; i < n; i++) if (cum[i] > d0 + 0.2 && cum[i] < d1 - 0.2) ds.push(cum[i]); ds.push(d1);
    const k = m.count;
    ds.forEach((d, i) => {
      const p = at(d);
      for (const l of [from, half]) { const x = p.x + p.nx * l, z = p.z + p.nz * l; m.v(x, (p.o > 0.1 ? H(p.x, p.z) : H(x, z)) + p.o + 0.045, z, l, d - d0, d1 - d, w, kind) }
      if (i) { const j = k + i * 2; m.tri(j - 2, j - 1, j + 1); m.tri(j - 2, j + 1, j) }
    });
  };
  if (c <= 3 && t1 - t0 > 4) strip(t0, t1, c === 3 && !oneway ? 2 : oneway ? 1 : 0, w / 2);
  for (const d of crossByEdge.get(e) ?? []) if (d > 1.6 && d < len - 1.6 && w > 3.5) strip(d - 1.6, d + 1.6, 3, w / 2 - 0.3);
  // stop lines: traffic keeps left, so the approach lane is the left half
  if (t1 - t0 > 12) {
    if (isSignal[R.eB[e]] && R.eFlags[e] & 1) strip(t1 - 0.5, t1, 4, oneway ? w / 2 - 0.2 : -0.1, -w / 2 + 0.2);
    if (isSignal[R.eA[e]] && R.eFlags[e] & 2) strip(t0, t0 + 0.5, 4, w / 2 - 0.2, oneway ? -w / 2 + 0.2 : 0.1);
  }
}

function kerbs(A: Arrays, cx: number, cz: number) {
  const g = new GroundMesh(), x0 = cx * CH, z0 = cz * CH, K = A.kerb;
  for (let i = 0; i < K.length; i += 4) {
    const ax = x0 + K[i] / 80, az = z0 + K[i + 1] / 80, bx = x0 + K[i + 2] / 80, bz = z0 + K[i + 3] / 80, ya = H(ax, az), yb = H(bx, bz);
    g.quad([ax, ya - 0.02, az], [bx, yb - 0.02, bz], [bx, yb + 0.15, bz], [ax, ya + 0.15, az], M.Kerb);
  }
  return g.done();
}

const cache = new Map<string, Promise<Arrays>>();
function load(cx: number, cz: number) {
  const key = `${cx}_${cz}`;
  let p = cache.get(key);
  if (!p) {
    p = cachedFetch(`/data/chunks/${key}.twin`).then((b) => readTwin(b)).then((t) => t.arrays);
    cache.set(key, p);
    if (cache.size > 48) cache.delete(cache.keys().next().value!);
  }
  return p;
}

function collect(o: unknown, out: Set<ArrayBuffer>) {
  if (ArrayBuffer.isView(o)) out.add(o.buffer as ArrayBuffer);
  else if (o && typeof o === 'object') for (const v of Object.values(o)) collect(v, out);
}

self.onmessage = async (ev: MessageEvent<WorkerInit | WorkerJob>) => {
  const m = ev.data;
  if (m.type === 'init') return init(m);
  try {
    const A = await load(m.cx, m.cz);
    let result;
    if (m.type === 'chunk') {
      const b = buildings(A, m.cx, m.cz, false);
      const c = (k: string) => A[k].slice();
      result = {
        ...ground(A, m.cx, m.cz, `${m.cx}_${m.cz}`), buildings: b.mesh, trees: { pos: c('tPos'), h: c('tH'), kind: c('tKind') }, lamps: c('lamp'),
        meta: { base: b.base, centre: b.centre, type: c('bType'), h: c('bH'), hs: c('bHs'), lev: c('bLev'), src: c('bSrc'), osm: c('bOsm'), name: c('bName'), lm: c('bLm'), ring: c('bRing'), ringV: c('bRingV'), pos: c('bPos') },
      };
    } else result = { buildings: buildings(A, m.cx, m.cz, true).mesh, kerbs: kerbs(A, m.cx, m.cz) };
    const tr = new Set<ArrayBuffer>(); collect(result, tr);
    self.postMessage({ id: m.id, result }, [...tr]);
  } catch (e) {
    self.postMessage({ id: m.id, error: String(e) });
  }
};

export type ChunkResult = {
  ground: import('./meshBuilder').BuiltMesh; marks: import('./meshBuilder').MarksBuilt; buildings: import('./meshBuilder').BuiltMesh;
  trees: { pos: Int16Array; h: Uint8Array; kind: Uint8Array }; lamps: Float32Array;
  meta: { base: Float32Array; centre: Float32Array; type: Uint8Array; h: Uint16Array; hs: Uint8Array; lev: Uint8Array; src: Uint8Array; osm: Float64Array; name: Uint32Array; lm: Uint8Array; ring: Uint32Array; ringV: Uint32Array; pos: Int16Array };
};
export type DetailResult = { buildings: import('./meshBuilder').BuiltMesh; kerbs: import('./meshBuilder').BuiltMesh };
