/// <reference lib="webworker" />
import earcut from 'earcut';
import { readTwin, type TwinArray } from '../utils/twin';
import { cachedFetch, useCacheVersion } from '../performance/AssetCache';
import { sampleTerrain, type TerrainGrid } from '../world/heightField';
import { B, M } from '../world/materialsIds';
import { BuildingMesh, GroundMesh, MarkMesh } from './meshBuilder';
import { FRONT, Fronts, h11, type Wall } from './fronts';
import { type House, roofExtras } from './roofExtras';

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

/** small mapped outlines that are part of a hand-built landmark: the shrines and porch of the ISKCON terrace, the pergolas and the wing on the square at Orion Mall (x0, x1, z0, z1) */
const MODELLED = [[874, 885, -2024, -1972], [855, 886, -2058, -2045], [1350, 1384, -2162, -2092]];
/** Mapped footprints extruded to their sourced height. `detail` adds procedural architecture on top. */
function buildings(A: Arrays, cx: number, cz: number, detail: boolean) {
  const g = new BuildingMesh(), extra = new BuildingMesh(), fronts = new Fronts(), later: [number, number, number, House, number[], number][] = [], clamp3 = (t: number) => Math.min(2.99, Math.max(0, t * 3));
  const x0 = cx * CH, z0 = cz * CH;
  const n = A.bType.length, P = new Float32Array(A.bPos.length);
  for (let i = 0; i < P.length; i += 2) { P[i] = x0 + A.bPos[i] / 50; P[i + 1] = z0 + A.bPos[i + 1] / 50 }
  const gap = detail ? kerbGap(cx, cz) : () => 0;
  const base = new Float32Array(n), centre = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const r0 = A.bRing[i], r1 = A.bRing[i + 1], a = A.bRingV[r0], b = A.bRingV[r0 + 1];
    let lo = 1e9, hi = -1e9, mx = 0, mz = 0;
    for (let k = a; k < b; k++) { const y = H(P[k * 2], P[k * 2 + 1]); lo = Math.min(lo, y); hi = Math.max(hi, y); mx += P[k * 2]; mz += P[k * 2 + 1] }
    mx /= b - a; mz /= b - a; centre[i * 2] = mx; centre[i * 2 + 1] = mz;
    const floor = (lo + hi) / 2 + 0.2, h = A.bH[i] / 10, type = A.bType[i], lift = A.bBase[i] / 10;
    base[i] = floor;
    if (skipLandmarks && (A.bLm[i] || MODELLED.some((m) => mx > m[0] && mx < m[1] && mz > m[2] && mz < m[3]))) continue; // hand-built model replaces this footprint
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
    const taken: number[] = []; // spots on the roof that are already in use: x, z, radius
    if (detail) details(g, P, a, b, A.bWall as Uint8Array, type, floor, h, roofY, rnd, !!A.bMain[i], gap, taken, fronts);
    if (detail) later.push([Math.floor(clamp3((mx - x0) / CH)) * 3 + Math.floor(clamp3((mz - z0) / CH)), i, g.seed, { P, a, b, wall: A.bWall as Uint8Array, type, floor, h, roofY, main: !!A.bMain[i], area: area(P, a, b), units: fronts.units.splice(0) }, taken, Math.round(mx * 71) ^ Math.round(mz * 131)]);
  }
  // the clutter is sorted into nine cells, so that only what is close has to be drawn
  const cells: number[] = []; later.sort((a, b) => a[0] - b[0]);
  for (let c = 0, k = 0; c < 9; c++) { const from = extra.ix.n; for (; k < later.length && later[k][0] === c; k++) { const [, i, seed, house, taken, r] = later[k]; extra.seed = seed; extra.bld = i; extra.hdm = Math.round(house.h * 10); roofExtras(extra, house, taken, rand(r), inRing) } if (extra.ix.n > from) cells.push(from, extra.ix.n - from) }
  return { mesh: g.done(), extra: { ...extra.done(), cells }, fronts: new Float32Array(fronts.out), units: fronts.boxes.done(), base, centre };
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

/** metres from a point to the nearest place where people walk or cars drive, negative inside it; decides what may stand on the pavement */
function kerbGap(cx: number, cz: number) {
  const S: number[] = [];
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const e of byChunk.get(`${cx + i}_${cz + j}`) ?? []) {
    if (R.eFlags[e] & 16) continue; const c = R.eCls[e], w = R.eFlags[e] & 64 ? (isFoot(c) ? 1.3 : R.eWidth[e] / 20) + 0.6 : // ramps, and the ground with the pillars below a deck
       isFoot(c) ? 0.9 : R.eWidth[e] / 20 + (c <= 3 ? 1.1 : 0.45) + 0.45; // the footpath lines of PedestrianSimulation
    for (let k = R.eStart[e]; k < R.eStart[e + 1] - 1; k++) S.push(R.pPos[k * 2], R.pPos[k * 2 + 1], R.pPos[k * 2 + 2], R.pPos[k * 2 + 3], w);
  }
  const G = new Map<number, number[]>(), C = 24, key = (i: number, j: number) => (i + 5000) * 20000 + j + 5000;
  for (let q = 0; q < S.length; q += 5) for (let i = Math.floor((Math.min(S[q], S[q + 2]) - 20) / C); i <= Math.floor((Math.max(S[q], S[q + 2]) + 20) / C); i++) for (let j = Math.floor((Math.min(S[q + 1], S[q + 3]) - 20) / C); j <= Math.floor((Math.max(S[q + 1], S[q + 3]) + 20) / C); j++) (G.get(key(i, j)) ?? G.set(key(i, j), []).get(key(i, j))!).push(q);
  return (x: number, z: number) => {
    let best = 99;
    for (const q of G.get(key(Math.floor(x / C), Math.floor(z / C))) ?? []) { const dx = S[q + 2] - S[q], dz = S[q + 3] - S[q + 1], l = dx * dx + dz * dz, t = l ? Math.min(1, Math.max(0, ((x - S[q]) * dx + (z - S[q + 1]) * dz) / l)) : 0; best = Math.min(best, Math.hypot(x - S[q] - dx * t, z - S[q + 1] - dz * t) - S[q + 4]) }
    return best;
  };
}

/** Raised parts of one row of shops; the shader divides the wall into the same bays, so boards, awnings and goods line up with the openings. */
function shopfront(g: BuildingMesh, ax: number, az: number, ux: number, uz: number, nx: number, nz: number, L: number, floor: number, fh: number, floors: number, type: number, rnd: () => number, gap: (x: number, z: number) => number, F: Fronts, W: Wall) {
  const bays = Math.max(1, Math.floor(L / 3.6)), sw = L / bays, y1 = floor + Math.min(3.7, fh), y0 = y1 - 0.95, P = (s: number, d: number): [number, number] => [ax + ux * s + nx * d, az + uz * s + nz * d];
  const block = (s0: number, s1: number, d0: number, d1: number, a: number, b: number, t: number, bottom = false) => { g.type = t; const p = P((s0 + s1) / 2, (d0 + d1) / 2); g.box(p[0], p[1], ux, uz, (s1 - s0) / 2, (d1 - d0) / 2, a, b, a, bottom) };
  if (fh > 2.7) {
    const a = P(0, 0.17), b = P(L, 0.17); g.type = B.Board; g.wall(a[0], a[1], b[0], b[1], y0, y1, y0);
    block(0, L, 0, 0.165, y0, y1, B.Metal, true);
  }
  block(0.05, L - 0.05, 0, 0.32, floor - 0.35, floor + 0.05, B.Trim);
  for (let i = 0; i < bays; i++) {
    const s0 = i * sw, r = rnd(), r2 = rnd(), r3 = rnd();
    if (r < 0.42) {
      // cloth awning on a slope, seen from both sides
      const q = [P(s0 + 0.15, 0.17), P(s0 + sw - 0.15, 0.17), P(s0 + sw - 0.15, 1.35), P(s0 + 0.15, 1.35)], ya = y0 - 0.02, yb = y0 - 0.42, keep = g.seed; g.type = B.Awning; g.seed = (keep + i * 37) & 255;
      for (const f of [1, -1]) { const k = g.count; q.forEach((p, m) => g.v(p[0], m < 2 ? ya : yb, p[1], nx * 0.32 * f, 0.94 * f, nz * 0.32 * f, m === 0 || m === 3 ? 0 : sw, 0, sw)); if (f > 0) { g.tri(k, k + 2, k + 1); g.tri(k, k + 3, k + 2) } else { g.tri(k, k + 1, k + 2); g.tri(k, k + 2, k + 3) } }
      g.wall(q[3][0], q[3][1], q[2][0], q[2][1], yb - 0.16, yb, floor); g.wall(q[2][0], q[2][1], q[3][0], q[3][1], yb - 0.16, yb, floor); g.seed = keep;
    }
    // stock put out in front, only where people still have room to walk past
    const m = P(s0 + sw / 2, 0.9);
    // a chair for the shopkeeper and crates by the door
    if (gap(m[0], m[1]) > 0.1) {
      const v = h11(g.seed * 1.37 + i * 5.3), c = h11(v * 71.3), n = c < 0.4 ? 1 + Math.floor(c * 10) : 0; if (v < 0.45) for (let j = 0; j < (v < 0.12 ? 2 : 1); j++) F.put(FRONT.chair, W, s0 + sw * 0.74 + j * 0.72, floor + 0.05, 0.62, 1, 1, 1, h11(v * 31), (v * 9 + j) % 1 - 0.5);
      for (let j = 0; j < n; j++) F.put(FRONT.crate, W, s0 + sw * (v < 0.45 ? 0.94 : 0.8), floor + 0.05 + j * 0.235, 0.6, 1, 1, 1, h11(c * 19 + j * 1.7), h11(c * 7 + j) * 0.2);
    }
    if (r2 < 0.55 && gap(m[0], m[1]) > 0.1) {
      const keep = g.seed; g.seed = Math.floor(r3 * 256); let s = s0 + 0.25; const end = s0 + sw * (r2 < 0.3 ? 0.42 : 0.62);
      while (s < end) { const w = 0.5 + rnd() * 0.25, tall = rnd(); block(s, s + w, 0.36, 0.86, floor - 0.35, floor + (tall < 0.4 ? 0.62 : 0.34), B.Goods); s += w + 0.06; g.seed = (g.seed + 53) & 255 } g.seed = keep;
    }
  }
  if (floors > 1 && fh > 2.6) for (let f = 1; f < Math.min(floors, 4); f++) if (rnd() < 0.45) {
    const s = 0.3 + rnd() * (L - 0.6), y = floor + f * fh + 0.9, keep = g.seed, p = P(s, 0.6); g.seed = Math.floor(rnd() * 256); g.type = B.Blade; g.box(p[0], p[1], nx, nz, 0.42, 0.06, y, y + 0.8, y, true); g.seed = keep; block(s - 0.02, s + 0.02, 0, 0.2, y + 0.38, y + 0.42, B.Metal);
  }
  g.type = type;
}

/** Procedural (not surveyed) architecture: balconies, sunshades, stair heads, tanks, solar heaters. */
function details(g: BuildingMesh, P: Float32Array, a: number, b: number, wall: Uint8Array, type: number, floor: number, h: number, roofY: number, rnd: () => number, main: boolean, gap: (x: number, z: number) => number, taken: number[], F: Fronts) {
  const seed = g.seed, storeys = Math.max(1, Math.floor(h / 3.15 + 0.5)), fhs = h / storeys, shops = main && type >= 1, home = type === B.House || type === B.Apartment, floors = Math.max(1, Math.round(h / 3.1)), fh = h / floors;
  const wallOf = (k: number): Wall => { const q = k + 1 === b ? a : k + 1, ax = P[k * 2], az = P[k * 2 + 1], L = Math.hypot(P[q * 2] - ax, P[q * 2 + 1] - az) || 1; return { ax, az, ux: (P[q * 2] - ax) / L, uz: (P[q * 2 + 1] - az) / L, L, floor, h, type, seed, shop: main && !!(wall[k] & 2) } };
  for (let k = a; k < b; k++) if (wall[k] & 1) F.wall(wallOf(k));
  if ((home || type === B.Commercial || type === B.Education) && h > 5) {
    for (let k = a; k < b; k++) {
      if (!(wall[k] & 1)) continue;
      const q = k + 1 === b ? a : k + 1, ax = P[k * 2], az = P[k * 2 + 1], dx = P[q * 2] - ax, dz = P[q * 2 + 1] - az, L = Math.hypot(dx, dz);
      if (L < 3.5) continue;
      const ux = dx / L, uz = dz / L, nx = uz, nz = -ux, W = wallOf(k);
      const slab = (s0: number, s1: number, d: number, y0: number, y1: number, t: number, bottom = true) => {
        g.type = t; const m = (s0 + s1) / 2;
        g.box(ax + ux * m + (nx * d) / 2, az + uz * m + (nz * d) / 2, ux, uz, (s1 - s0) / 2, d / 2, y0, y1, floor, bottom);
      };
      // plain boxes for the Blender film; the app hangs a model there
      const unit = (s: number, y: number) => { const u = F.boxes; u.seed = seed; u.bld = g.bld; u.hdm = g.hdm; for (const [a0, a1, d, y0, y1, t] of [[-0.42, 0.42, 0.34, 0, 0.58, B.TankWhite], [-0.27, 0.17, 0.36, 0.07, 0.5, B.Railing]]) { const m = s + (a0 + a1) / 2; u.type = t; u.box(ax + ux * m + (nx * d) / 2, az + uz * m + (nz * d) / 2, ux, uz, (a1 - a0) / 2, d / 2, y + y0, y + y1, floor, true) } };
      // shops below and homes above is the usual pattern on these streets, so low commercial blocks get balconies too
      const flats = type === B.Commercial && h < 14 && floors > 1 && seed % 5 < 3 && L < 30;
      const side = rnd() > 0.5, bal = (home || flats) && L > 5, w = Math.min(L * 0.55, 6);
      for (let f = 1; f < Math.min(floors, 24); f++) {
        const y = floor + f * fh, clear = f > 1 || !(shops && wall[k] & 2); // no ledge across the shop boards
        if (bal && (type === B.Apartment || flats || seed % 5 !== 0)) {
          const s0 = side ? 0.3 : L - w - 0.3, d = 1.05;
          slab(s0, s0 + w, d, y - 0.14, y, B.Trim);
          g.type = seed % 3 ? B.Trim : B.Railing;
          const rail = (p: number, o: number, hu: number, along: boolean) => g.box(ax + ux * p + nx * o, az + uz * p + nz * o, along ? ux : nx, along ? uz : nz, hu, 0.05, y, y + 0.95, floor);
          for (let i = 0; i < 4; i++) { const v = h11(seed * 3.1 + f * 7.7 + i * 1.9 + k); if (v < 0.22) F.put(i & 1 ? FRONT.plant2 : FRONT.plant, W, s0 + 0.5 + ((w - 1) * (i + v * 2)) / 4, g.type === B.Railing ? y : y + 0.95, d - (g.type === B.Railing ? 0.32 : 0.05), 0.55 + v * 1.4, 0.55 + v * 1.4, 0.55 + v * 1.4, v * 4.5, v * 20) }
          rail(s0 + w / 2, d - 0.05, w / 2, true); rail(s0 + 0.05, d / 2, d / 2, false); rail(s0 + w - 0.05, d / 2, d / 2, false);
          const r0 = side ? s0 + w + 0.2 : 0.3, r1 = side ? L - 0.3 : s0 - 0.2;
          if (clear && r1 - r0 > 1) slab(r0, r1, 0.45, y - 0.75, y - 0.67, B.Trim);
        } else if (clear && floors < 9) slab(0.3, L - 0.3, 0.45, y - 0.75, y - 0.67, B.Trim);
      }
      // outdoor units of air conditioners, and signs of offices, clinics and tuition centres on the upper floors
      for (let f = 1; f < Math.min(floors, 6); f++) if (rnd() < (home ? 0.18 : 0.5)) { const s = 0.8 + rnd() * (L - 1.6), y = floor + f * fh + 0.12; unit(s, y); const v = h11(s * 17.3 + f * 3.1); F.units.push(k, f, s); F.put(v < 0.6 ? FRONT.ac : FRONT.acold, W, s, y - 0.01, 0, 1.1, 1, 1, 1) }
      if (shops && wall[k] & 2 && L >= 2.4) shopfront(g, ax, az, ux, uz, nx, nz, L, floor, fhs, floors, type, rnd, gap, F, W);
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
  if (head) { taken.push(head[0], head[1], 2.3); g.type = B.Trim; g.box(head[0], head[1], ux, uz, 1.7, 1.3, roofY, roofY + 2.5, roofY); g.box(head[0], head[1], ux, uz, 1.95, 1.55, roofY + 2.5, roofY + 2.62, roofY, true) }
  const tanks = Math.min(6, 1 + Math.floor(ar / 160));
  for (let t = 0; t < tanks; t++) {
    const p = head && t === 0 ? head : spot(0.8);
    if (!p) continue; if (p !== head) taken.push(p[0], p[1], 0.8);
    const y = head && t === 0 ? roofY + 2.62 : roofY + 0.5, r = 0.55 + rnd() * 0.25;
    if (y < roofY + 1) { g.type = B.Trim; g.box(p[0], p[1], ux, uz, r * 0.8, r * 0.8, roofY, y, roofY) }
    g.type = rnd() < 0.72 ? B.TankBlack : B.TankWhite;
    g.cyl(p[0], p[1], r, y, y + 1.15, 8);
  }
  if (home && seed % 7 === 0) {
    const p = spot(1.3);
    if (p) {
      taken.push(p[0], p[1], 1.3); g.type = B.Solar; const k = g.count, y = roofY + 0.3; // collectors face south (+z)
      g.v(p[0] - 1, y, p[1] + 0.8, 0, 0.8, 0.6); g.v(p[0] + 1, y, p[1] + 0.8, 0, 0.8, 0.6); g.v(p[0] + 1, y + 1.1, p[1] - 0.6, 0, 0.8, 0.6); g.v(p[0] - 1, y + 1.1, p[1] - 0.6, 0, 0.8, 0.6);
      g.tri(k, k + 1, k + 2); g.tri(k, k + 2, k + 3);
      g.type = B.TankWhite; g.box(p[0], p[1] - 0.75, 1, 0, 1, 0.22, y + 0.9, y + 1.35);
    }
  }
}

/** one electricity pole: place, sideways direction of its crossarm, high-tension or not */
interface Pole { x: number; z: number; nx: number; nz: number; ht: boolean; tr: boolean }
const poleCache = new Map<number, Pole[]>();
/** Overhead lines are not in the map data, so they follow a rule: one side of ordinary streets, a pole every thirty metres or so. Every block works this out alike. */
function polesOn(e: number): Pole[] {
  const known = poleCache.get(e); if (known) return known; const out: Pole[] = []; poleCache.set(e, out);
  const c = R.eCls[e]; if (c < 2 || c > 7 || c === 6 || R.eFlags[e] & (16 | 64)) return out; const f = frame(e), len = f.cum[f.n - 1]; if (len < 16) return out;
  const a = nodeDeg[R.eA[e]] > 2 ? nodeHalf[R.eA[e]] + 3.5 : 3, b = len - (nodeDeg[R.eB[e]] > 2 ? nodeHalf[R.eB[e]] + 3.5 : 3); if (b - a < 6) return out;
  const n = Math.max(1, Math.round((b - a) / 31)), dx = f.X(f.n - 1) - f.X(0), dz = f.Z(f.n - 1) - f.Z(0), side = Math.abs(dz) > Math.abs(dx) * 0.6 ? (-dz > 0 ? 1 : -1) : dx > 0 ? 1 : -1, off = R.eWidth[e] / 20 + 0.42, ht = c < 4;
  for (let i = 0, k = 0; i <= n; i++) {
    const s = a + ((b - a) * i) / n; while (k < f.n - 2 && f.cum[k + 1] < s) k++; const t = (s - f.cum[k]) / (f.cum[k + 1] - f.cum[k] || 1), ddx = f.X(k + 1) - f.X(k), ddz = f.Z(k + 1) - f.Z(k), l = Math.hypot(ddx, ddz) || 1, nx = (-ddz / l) * side, nz = (ddx / l) * side, x = f.X(k) + ddx * t + nx * off, z = f.Z(k) + ddz * t + nz * off;
    // never in another carriageway
    let ok = true; const I = Math.floor(x / CH), J = Math.floor(z / CH);
    for (let p = -1; p <= 1 && ok; p++) for (let q = -1; q <= 1 && ok; q++) for (const o of byChunk.get(`${I + p}_${J + q}`) ?? []) { if (o === e || isFoot(R.eCls[o])) continue; const w = R.eWidth[o] / 20 + 0.25; for (let m = R.eStart[o]; m < R.eStart[o + 1] - 1; m++) { const ax = R.pPos[m * 2], az = R.pPos[m * 2 + 1], ux = R.pPos[m * 2 + 2] - ax, uz = R.pPos[m * 2 + 3] - az, L = ux * ux + uz * uz, v = L ? Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / L)) : 0; if ((x - ax - ux * v) ** 2 + (z - az - uz * v) ** 2 < w * w) { ok = false; break } } if (!ok) break }
    if (ok) out.push({ x, z, nx, nz, ht, tr: ht && (e * 7 + i) % 8 === 3 });
  }
  return out;
}
const owned = (x: number, z: number, cx: number, cz: number) => Math.floor(x / CH) === cx && Math.floor(z / CH) === cz;
function near(cx: number, cz: number) { const out: number[] = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(byChunk.get(`${cx + i}_${cz + j}`) ?? [])); return out }

/** Poles as x, y, z, yaw, kind, and wires as two ends, sag and thickness. */
function wires(A: Arrays, cx: number, cz: number) {
  const poles: number[] = [], W: number[] = [], rnd = rand(cx * 9176 + cz * 131071 + 7), mine: Pole[] = [], ends = new Map<number, Pole[]>(), put = (n: number, p?: Pole) => { if (p) (ends.get(n) ?? ends.set(n, []).get(n)!).push(p) };
  const span = (a: Pole, b: Pole) => {
    const d = Math.hypot(a.x - b.x, a.z - b.z); if (d < 4 || d > 46) return; const ya = H(a.x, a.z), yb = H(b.x, b.z), g = a.nx * b.nx + a.nz * b.nz < 0 ? -1 : 1, sag = (d * d) / 2600;
    const run = (o: number, ha: number, hb: number, s: number, w: number) => W.push(a.x + a.nx * o, ya + ha, a.z + a.nz * o, b.x + b.nx * o * g, yb + hb, b.z + b.nz * o * g, s, w);
    if (a.ht && b.ht) { for (const o of [-0.75, 0.75]) run(o, 9.32, 9.32, sag, 0.014); run(0, 9.72, 9.72, sag, 0.014) }
    for (const o of [-0.6, -0.22, 0.22, 0.6]) run(o, 7.62, 7.62, sag * (1.05 + rnd() * 0.35), 0.012);
    // telephone, television and internet cables, slung lower and looser every year
    const m = 1 + Math.floor(rnd() * 3); for (let i = 0; i < m; i++) run((rnd() - 0.5) * 0.24, 6.1 - i * 0.28, 6.1 - i * 0.28, sag * (1.6 + rnd() * 1.6), 0.02 + rnd() * 0.022);
  };
  for (const e of near(cx, cz)) {
    const P = polesOn(e); if (!P.length) continue; put(R.eA[e], P[0]); if (P.length > 1) put(R.eB[e], P[P.length - 1]);
    P.forEach((p, i) => { if (!owned(p.x, p.z, cx, cz)) return; mine.push(p); poles.push(p.x, H(p.x, p.z), p.z, Math.atan2(p.nx, p.nz), p.tr ? 2 : p.ht ? 1 : 0); if (P[i + 1]) span(p, P[i + 1]) });
  }
  for (const [n, l] of ends) if (l.length > 1 && owned(R.nPos[n * 2], R.nPos[n * 2 + 1], cx, cz)) for (let i = 0; i + 1 < l.length; i++) span(l[i], l[i + 1]);
  // service lines to the nearest houses
  const x0 = cx * CH, z0 = cz * CH, B4: number[] = []; for (let i = 0; i < A.bType.length; i++) { const a = A.bRingV[A.bRing[i]], b = A.bRingV[A.bRing[i] + 1]; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let k = a; k < b; k++) { const x = x0 + A.bPos[k * 2] / 50, z = z0 + A.bPos[k * 2 + 1] / 50; u0 = Math.min(u0, x); u1 = Math.max(u1, x); v0 = Math.min(v0, z); v1 = Math.max(v1, z) } B4.push(u0, u1, v0, v1) }
  for (const p of mine) {
    const hit: [number, number, number, number][] = [];
    for (let i = 0; i < A.bType.length; i++) {
      if (A.bType[i] === B.Roof || A.bH[i] < 30 || A.bLm[i]) continue; const q = i * 4; if (p.x < B4[q] - 15 || p.x > B4[q + 1] + 15 || p.z < B4[q + 2] - 15 || p.z > B4[q + 3] + 15) continue;
      const a = A.bRingV[A.bRing[i]], b = A.bRingV[A.bRing[i] + 1]; let best = 15, X = 0, Z = 0; for (let k = a; k < b; k++) { const m = k + 1 === b ? a : k + 1, ax = x0 + A.bPos[k * 2] / 50, az = z0 + A.bPos[k * 2 + 1] / 50, dx = x0 + A.bPos[m * 2] / 50 - ax, dz = z0 + A.bPos[m * 2 + 1] / 50 - az, l = dx * dx + dz * dz || 1, t = Math.min(0.92, Math.max(0.08, ((p.x - ax) * dx + (p.z - az) * dz) / l)), d = Math.hypot(ax + dx * t - p.x, az + dz * t - p.z); if (d < best) { best = d; X = ax + dx * t; Z = az + dz * t } }
      if (best < 15 && best > 0.8) hit.push([best, X, Z, A.bH[i] / 10]);
    }
    hit.sort((a, b) => a[0] - b[0]); const y = H(p.x, p.z); for (const [d, X, Z, h] of hit.slice(0, 2 + Math.floor(rnd() * 4))) { const o = (rnd() - 0.5) * 0.5; W.push(p.x + p.nx * o, y + 7.4 - rnd() * 1.2, p.z + p.nz * o, X, H(X, Z) + Math.min(h - 0.2, 4.6 + rnd() * 2), Z, d * (0.03 + rnd() * 0.05), 0.011) }
  }
  return { poles: new Float32Array(poles), lines: new Float32Array(W) };
}

/** kinds of loose things on the pavement: half length along the kerb, half depth away from it */
const PROP: [number, number][] = [[0.36, 0.95], [2.2, 0.9], [1.05, 0.7], [0.95, 0.75], [1.0, 0.35], [0.5, 0.3], [0.45, 0.35], [1.35, 0.7], [0.7, 0.5]];
/** Things that stand on the open ground between the walking line and the buildings: x, z, yaw, kind, tint. Placed by rule, not surveyed. */
function props(A: Arrays, cx: number, cz: number) {
  const x0 = cx * CH, z0 = cz * CH, P = A.bPos, W: number[] = [], out: number[] = [], C = 8, gap = kerbGap(cx, cz), rnd = rand((cx + 900) * 7919 + (cz + 900) * 104729), key = (i: number, j: number) => (i + 50) * 1000 + j + 50;
  const walls = new Map<number, number[]>(), solid = new Map<number, number[]>(), put = (m: Map<number, number[]>, k: number, v: number) => void (m.get(k) ?? m.set(k, []).get(k)!).push(v);
  const boxes: [number, number, number, number, number, number][] = [];
  for (let i = 0; i < A.bType.length; i++) {
    const a = A.bRingV[A.bRing[i]], b = A.bRingV[A.bRing[i] + 1]; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (let k = a; k < b; k++) {
      const q = k + 1 === b ? a : k + 1, x = P[k * 2] / 50, z = P[k * 2 + 1] / 50, X = P[q * 2] / 50, Z = P[q * 2 + 1] / 50; u0 = Math.min(u0, x); u1 = Math.max(u1, x); v0 = Math.min(v0, z); v1 = Math.max(v1, z);
      const w = W.length; W.push(x, z, X, Z, A.bMain[i] && A.bWall[k] & 2 ? 1 : 0); for (let m = Math.floor((Math.min(x, X) - 4) / C); m <= Math.floor((Math.max(x, X) + 4) / C); m++) for (let n = Math.floor((Math.min(z, Z) - 4) / C); n <= Math.floor((Math.max(z, Z) + 4) / C); n++) put(walls, key(m, n), w);
    }
    boxes.push([u0, u1, v0, v1, a, b]); for (let m = Math.floor(u0 / C); m <= Math.floor(u1 / C); m++) for (let n = Math.floor(v0 / C); n <= Math.floor(v1 / C); n++) put(solid, key(m, n), i);
  }
  const L = new Float32Array(P.length); for (let i = 0; i < L.length; i++) L[i] = P[i] / 50;
  let shop = 0;
  /** distance to the nearest wall, -1 inside a building */
  const wall = (x: number, z: number) => {
    const k = key(Math.floor(x / C), Math.floor(z / C)); for (const i of solid.get(k) ?? []) { const b = boxes[i]; if (x > b[0] && x < b[1] && z > b[2] && z < b[3] && inRing(x, z, L, b[4], b[5])) return -1 }
    let best = 4; for (const w of walls.get(k) ?? []) { const dx = W[w + 2] - W[w], dz = W[w + 3] - W[w + 1], l = dx * dx + dz * dz || 1, t = Math.min(1, Math.max(0, ((x - W[w]) * dx + (z - W[w + 1]) * dz) / l)), d = Math.hypot(x - W[w] - dx * t, z - W[w + 1] - dz * t); if (d < best) { best = d; shop = W[w + 4] } } return best;
  };
  const posts = new Map<number, number[]>(), T = A.tPos, Q = A.lamp; let taken: number[] = [];
  const post = (x: number, z: number, r: number) => { taken.push(x, z, r); for (let m = -1; m <= 1; m++) for (let n = -1; n <= 1; n++) put(posts, key(Math.floor(x / C) + m, Math.floor(z / C) + n), taken.length - 3) };
  for (let i = 0; i < T.length; i += 2) post(T[i] / 50, T[i + 1] / 50, 0.45); for (let i = 0; i < Q.length; i += 5) post(Q[i], Q[i + 1], 0.3);
  for (const e of near(cx, cz)) for (const p of polesOn(e)) if (owned(p.x, p.z, cx, cz)) post(p.x - x0, p.z - z0, 0.35);
  const free = (x: number, z: number, r: number) => (posts.get(key(Math.floor(x / C), Math.floor(z / C))) ?? []).every((k) => Math.hypot(taken[k] - x, taken[k + 1] - z) > taken[k + 2] + r);
  /** true when the whole rectangle is on open ground */
  const fits = (x: number, z: number, ux: number, uz: number, a: number, d: number) => {
    if (x < a || z < a || x > CH - a || z > CH - a || !free(x, z, Math.hypot(a, d) * 0.9)) return false;
    for (const [i, j] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0]]) { const X = x + ux * a * i - uz * d * j, Z = z + uz * a * i + ux * d * j; if (gap(x0 + X, z0 + Z) < 0.1 || wall(X, Z) < 1.05) return false } return true;
  };
  const place = (x: number, z: number, ux: number, uz: number, k: number, yaw: number, turn = false) => { const [a, d] = turn ? [PROP[k][1], PROP[k][0]] : PROP[k]; if (!fits(x, z, ux, uz, a, d)) return false; out.push(x, z, yaw, k, rnd()); post(x, z, Math.min(a, d) + 0.15); return true };
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const e of byChunk.get(`${cx + i}_${cz + j}`) ?? []) {
    const c = R.eCls[e]; if (isFoot(c) || c > 7 || R.eFlags[e] & (16 | 64)) continue; const f = frame(e), len = f.cum[f.n - 1], half = R.eWidth[e] / 20 + (c <= 3 ? 1.1 : 0.45) + 0.6; if (len < 14) continue;
    const ends = [nodeDeg[R.eA[e]] > 2 ? nodeHalf[R.eA[e]] + 4 : 1, len - (nodeDeg[R.eB[e]] > 2 ? nodeHalf[R.eB[e]] + 4 : 1)];
    for (const side of [-1, 1]) for (let row = 0; row < (c <= 5 ? 4 : 2); row++) for (let s = ends[0] + rnd() * 5, k = 0; s < ends[1]; ) {
      while (k < f.n - 2 && f.cum[k + 1] < s) k++;
      const t = (s - f.cum[k]) / (f.cum[k + 1] - f.cum[k] || 1), dx0 = f.X(k + 1) - f.X(k), dz0 = f.Z(k + 1) - f.Z(k), l = Math.hypot(dx0, dz0) || 1, ux = dx0 / l, uz = dz0 / l, nx = -uz * side, nz = ux * side, bx = f.X(k) + dx0 * t - x0, bz = f.Z(k) + dz0 * t - z0;
      if (bx < -30 || bz < -30 || bx > CH + 30 || bz > CH + 30) { s += 12; continue }
      const spot = (d: number, o = 0): [number, number] => [bx + nx * (half + row * 3.6 + d) + ux * o, bz + nz * (half + row * 3.6 + d) + uz * o], out2 = Math.atan2(nx, nz), along = Math.atan2(ux, uz);
      const here = spot(1); shop = 0; const near = wall(here[0], here[1]), busy = near < 4 && shop ? 1 : 0, r = rnd(); if (near < 0) { s += 3; continue }
      if (r < (busy ? 0.55 : 0.2)) {
        // two-wheelers park side by side, noses to the street
        const n = busy ? 3 + Math.floor(rnd() * 7) : 1 + Math.floor(rnd() * 2); let done = 0; for (let q = 0; q < n; q++) { const p = spot(1.0, q * 0.82), lean = (rnd() - 0.5) * 0.3; if (place(p[0], p[1], ux, uz, 0, out2 + Math.PI + 0.25 + lean)) done++; else if (q === 0) { const p2 = spot(0.42); if (place(p2[0], p2[1], ux, uz, 0, along + lean * 0.4, true)) done++; break } } s += 0.82 * Math.max(1, done) + 1.5 + rnd() * (busy ? 5 : 16);
      } else {
        const v = rnd(), k2 = busy ? (v < 0.24 ? 2 : v < 0.4 ? 3 : v < 0.6 ? 1 : v < 0.74 ? 7 : v < 0.8 ? 4 : v < 0.88 ? 8 : v < 0.95 ? 6 : 5) : v < 0.46 ? 1 : v < 0.54 ? 7 : v < 0.6 ? 4 : v < 0.67 ? 2 : v < 0.73 ? 3 : v < 0.92 ? 8 : v < 0.96 ? 5 : 6, d = PROP[k2][1], p = spot(d + 0.02 + rnd() * 0.2), car = k2 === 1 || k2 === 7;
        const ok = place(p[0], p[1], ux, uz, k2, car ? along + (rnd() < 0.85 ? (side > 0 ? Math.PI : 0) : side > 0 ? 0 : Math.PI) : out2 + Math.PI); s += (ok ? PROP[k2][0] * 2 : 1) + 1.4 + rnd() * (busy ? 4.5 : 15);
      }
    }
  }
  return new Float32Array(out);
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
        ...ground(A, m.cx, m.cz, `${m.cx}_${m.cz}`), buildings: b.mesh, trees: { pos: c('tPos'), h: c('tH'), kind: c('tKind') }, lamps: c('lamp'), props: props(A, m.cx, m.cz),
        meta: { base: b.base, centre: b.centre, type: c('bType'), h: c('bH'), hs: c('bHs'), lev: c('bLev'), src: c('bSrc'), osm: c('bOsm'), name: c('bName'), lm: c('bLm'), ring: c('bRing'), ringV: c('bRingV'), pos: c('bPos') },
      };
    } else { const b = buildings(A, m.cx, m.cz, true); result = { buildings: b.mesh, extra: b.extra, fronts: b.fronts, units: b.units, kerbs: kerbs(A, m.cx, m.cz), wires: wires(A, m.cx, m.cz) } }
    const tr = new Set<ArrayBuffer>(); collect(result, tr);
    self.postMessage({ id: m.id, result }, [...tr]);
  } catch (e) {
    self.postMessage({ id: m.id, error: String(e) });
  }
};

export type ChunkResult = {
  ground: import('./meshBuilder').BuiltMesh; marks: import('./meshBuilder').MarksBuilt; buildings: import('./meshBuilder').BuiltMesh;
  trees: { pos: Int16Array; h: Uint8Array; kind: Uint8Array }; lamps: Float32Array; props: Float32Array;
  meta: { base: Float32Array; centre: Float32Array; type: Uint8Array; h: Uint16Array; hs: Uint8Array; lev: Uint8Array; src: Uint8Array; osm: Float64Array; name: Uint32Array; lm: Uint8Array; ring: Uint32Array; ringV: Uint32Array; pos: Int16Array };
};
export type DetailResult = { buildings: import('./meshBuilder').BuiltMesh; extra: import('./meshBuilder').BuiltMesh & { cells: number[] }; fronts: Float32Array; units: import('./meshBuilder').BuiltMesh; wires: { poles: Float32Array; lines: Float32Array }; kerbs: import('./meshBuilder').BuiltMesh };
