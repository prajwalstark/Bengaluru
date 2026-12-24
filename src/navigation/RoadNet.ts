import { RF, world, type RoadData } from '../world/WorldData';

export interface EdgePoint { x: number; y: number; z: number; dx: number; dz: number }
const CELL = 60;

/** Geometry and topology queries over the mapped road graph. */
export class RoadNet {
  r: RoadData;
  /** edges touching each node */
  adj: Uint32Array[]; // built lazily as plain arrays
  cum: Float32Array;
  trim: Float32Array; // junction radius at nodes
  degree: Uint8Array;
  signal: Uint8Array;
  private grid = new Map<number, number[]>();
  readonly n: number;

  constructor() {
    const r = (this.r = world.roads);
    this.n = r.eA.length;
    const nn = r.nPos.length / 2, lists: number[][] = Array.from({ length: nn }, () => []);
    this.trim = new Float32Array(nn); this.degree = new Uint8Array(nn); this.signal = new Uint8Array(nn);
    this.cum = new Float32Array(r.pOff.length);
    for (const s of r.signals) this.signal[s] = 1;
    for (let e = 0; e < this.n; e++) {
      lists[r.eA[e]].push(e); if (r.eB[e] !== r.eA[e]) lists[r.eB[e]].push(e);
      for (let k = r.eStart[e] + 1; k < r.eStart[e + 1]; k++) this.cum[k] = this.cum[k - 1] + Math.hypot(r.pPos[k * 2] - r.pPos[k * 2 - 2], r.pPos[k * 2 + 1] - r.pPos[k * 2 - 1]);
      if (this.drivable(e)) for (const v of [r.eA[e], r.eB[e]]) { this.degree[v]++; this.trim[v] = Math.max(this.trim[v], r.eWidth[e] / 20) }
      const seen = new Set<number>();
      for (let k = r.eStart[e]; k < r.eStart[e + 1]; k++) {
        const c = this.key(r.pPos[k * 2], r.pPos[k * 2 + 1]);
        if (!seen.has(c)) { seen.add(c); (this.grid.get(c) ?? this.grid.set(c, []).get(c)!).push(e) }
      }
    }
    for (let i = 0; i < nn; i++) this.trim[i] = this.degree[i] > 2 ? this.trim[i] + 1.5 : 0.4;
    this.adj = lists.map((l) => Uint32Array.from(l));
  }
  private key(x: number, z: number) { return (Math.floor(x / CELL) + 500) * 2000 + Math.floor(z / CELL) + 500 }
  /** cars may use it in at least one direction and it is not underground */
  drivable(e: number) { const f = this.r.eFlags[e]; return (f & 3) !== 0 && !(f & RF.Tunnel) && !(this.r.eCls[e] >= 8 && this.r.eCls[e] <= 12) }
  len(e: number) { return this.cum[this.r.eStart[e + 1] - 1] }
  oneway(e: number) { const f = this.r.eFlags[e] & 3; return f === 1 || f === 2 }
  allows(e: number, fwd: boolean) { return (this.r.eFlags[e] & (fwd ? 1 : 2)) !== 0 }
  width(e: number) { return this.r.eWidth[e] / 10 }
  name(e: number) { return this.r.names[this.r.eName[e]] }
  other(e: number, node: number) { return this.r.eA[e] === node ? this.r.eB[e] : this.r.eA[e] }
  /** lanes in one direction */
  lanes(e: number) { const w = this.width(e) / (this.oneway(e) ? 1 : 2); return Math.max(1, Math.min(4, Math.floor(w / 3 + 0.25))) }
  /** lateral offset of a lane centre from the road centre, positive to the right of travel. India drives on the left. */
  laneOffset(e: number, lane: number) {
    const w = this.width(e), n = this.lanes(e);
    if (this.oneway(e)) return -w / 2 + (w / n) * (lane + 0.5);
    return -w / 2 + (w / 2 / n) * (lane + 0.5);
  }
  /** point at distance s from node A; direction flips when travelling backwards */
  at(e: number, s: number, fwd = true, lat = 0, out: EdgePoint = { x: 0, y: 0, z: 0, dx: 0, dz: 1 }): EdgePoint {
    const r = this.r, a = r.eStart[e], b = r.eStart[e + 1] - 1, L = this.cum[b];
    const d = Math.min(Math.max(fwd ? s : L - s, 0), L);
    let lo = a, hi = b;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.cum[m] <= d) lo = m; else hi = m }
    const t = (d - this.cum[lo]) / (this.cum[hi] - this.cum[lo] || 1);
    const x0 = r.pPos[lo * 2], z0 = r.pPos[lo * 2 + 1], x1 = r.pPos[hi * 2], z1 = r.pPos[hi * 2 + 1];
    let dx = x1 - x0, dz = z1 - z0; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    // round the heading through bends, otherwise outer lanes would jump at every vertex
    const seg = this.cum[hi] - this.cum[lo], u = d - this.cum[lo], reach = Math.min(14, seg / 2);
    const nb = u < reach && lo > a ? lo - 1 : seg - u < reach && hi < b ? hi : -1;
    if (nb >= 0) {
      const ex = r.pPos[nb * 2 + 2] - r.pPos[nb * 2], ez = r.pPos[nb * 2 + 3] - r.pPos[nb * 2 + 1], el = Math.hypot(ex, ez) || 1;
      const near = nb < lo ? u : seg - u, w = 0.5 * (1 - near / (reach || 1));
      if (w > 0) { dx += (ex / el - dx) * w; dz += (ez / el - dz) * w; const m = Math.hypot(dx, dz) || 1; dx /= m; dz /= m }
    }
    if (!fwd) { dx = -dx; dz = -dz }
    const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, o = r.pOff[lo] + (r.pOff[hi] - r.pOff[lo]) * t;
    if (lat && !(r.eFlags[e] & RF.Elevated)) {
      // keep out of footprints that stand closer to the centreline than the estimated width allows
      const right = lat > 0 === fwd ? 1 : 0, room = (r.pClr[lo * 2 + right] + (r.pClr[hi * 2 + right] - r.pClr[lo * 2 + right]) * t) / 10, lim = Math.max(0, room - (Math.abs(lat) > this.width(e) / 2 ? 0.4 : 1.15));
      if (Math.abs(lat) > lim) lat = Math.sign(lat) * lim;
    }
    out.x = x - dz * lat; out.z = z + dx * lat; out.dx = dx; out.dz = dz;
    out.y = (o > 0.1 ? world.h(x, z) : world.h(out.x, out.z)) + o;
    return out;
  }
  edgesNear(x: number, z: number, radius: number): Set<number> {
    const out = new Set<number>(), R = Math.ceil(radius / CELL);
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (const e of this.grid.get((cx + i + 500) * 2000 + cz + j + 500) ?? []) out.add(e);
    return out;
  }
  /** metres between a point and the nearest carriageway edge; negative inside a lane. Decks count where they are lower than `deck` metres, as on ramps */
  kerbDistance(x: number, z: number, deck = 0) {
    const r = this.r; let best = 60;
    for (const e of this.edgesNear(x, z, 60)) {
      const up = !!(r.eFlags[e] & RF.Elevated); if (!this.drivable(e) || (up && !deck)) continue;
      for (let k = r.eStart[e]; k < r.eStart[e + 1] - 1; k++) { const ax = r.pPos[k * 2], az = r.pPos[k * 2 + 1], bx = r.pPos[k * 2 + 2] - ax, bz = r.pPos[k * 2 + 3] - az, l = bx * bx + bz * bz, t = l ? Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / l)) : 0; if (up && r.pOff[k] + (r.pOff[k + 1] - r.pOff[k]) * t > deck) continue; best = Math.min(best, Math.hypot(x - ax - bx * t, z - az - bz * t) - this.width(e) / 2) }
    }
    return best;
  }
  /** closest point on any edge passing the filter */
  nearest(x: number, z: number, ok: (e: number) => boolean, radius = 120): { e: number; s: number; d: number; x: number; z: number } | null {
    const r = this.r;
    for (let R = 60; ; R *= 2) {
      let best: { e: number; s: number; d: number; x: number; z: number } | null = null;
      for (const e of this.edgesNear(x, z, R)) {
        if (!ok(e)) continue;
        for (let k = r.eStart[e]; k < r.eStart[e + 1] - 1; k++) {
          const ax = r.pPos[k * 2], az = r.pPos[k * 2 + 1], bx = r.pPos[k * 2 + 2] - ax, bz = r.pPos[k * 2 + 3] - az, l = bx * bx + bz * bz;
          const t = l ? Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / l)) : 0, px = ax + bx * t, pz = az + bz * t, d = Math.hypot(x - px, z - pz);
          if (!best || d < best.d) best = { e, s: this.cum[k] + Math.sqrt(l) * t, d, x: px, z: pz };
        }
      }
      if (best && best.d <= R) return best;
      if (R >= radius) return best;
    }
  }
}
let net: RoadNet | undefined;
export const roadNet = () => (net ??= new RoadNet());
