import { roadNet, type EdgePoint, type RoadNet } from '../navigation/RoadNet';
import { clamp, mulberry } from '../utils/math';
import { Signals } from './Signals';

export const VT = { Hatch: 0, Sedan: 1, Suv: 2, Auto: 3, Bike: 4, Bus: 5, Van: 6 } as const;
/*                    len  wid  accel vmax  */
export const VSPEC = [[3.7, 1.65, 1.7, 15], [4.4, 1.72, 1.8, 16], [4.4, 1.82, 1.8, 16], [2.7, 1.3, 1.2, 10.5], [1.95, 0.7, 2.4, 15], [11.8, 2.55, 0.9, 12], [4.6, 1.75, 1.2, 12]] as const;
const MIX: [number, number][] = [[VT.Bike, 0.42], [VT.Hatch, 0.17], [VT.Sedan, 0.1], [VT.Suv, 0.09], [VT.Auto, 0.14], [VT.Van, 0.05], [VT.Bus, 0.03]];
export const DENSITY = { low: { n: 110, v: 1.05 }, medium: { n: 280, v: 1 }, high: { n: 560, v: 0.85 }, rush: { n: 950, v: 0.6 } } as const;
export type DensityId = keyof typeof DENSITY;

export interface Vehicle {
  id: number; type: number; hue: number;
  e: number; fwd: boolean; lane: number; s: number; v: number; a: number;
  ne: number; nf: boolean; nl: number; // next edge
  turn: null | { p: Float32Array; L: number; s: number }; // bezier across a junction
  x: number; y: number; z: number; yaw: number; pitch: number; jitter: number; wait: number; brake: number; signal: number; dead: boolean; stop: number;
}
const P: EdgePoint = { x: 0, y: 0, z: 0, dx: 0, dz: 0 }, Q: EdgePoint = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };
const WEIGHT = [10, 9, 7.5, 4.5, 0.55, 0.3, 0.12, 1];

/**
 * Microscopic traffic on the mapped road graph: Intelligent Driver Model for following, lanes on the
 * left, signals at mapped signal nodes, first-come yielding elsewhere, curved turns through junctions.
 */
export class TrafficSimulation {
  net: RoadNet = roadNet();
  signals = new Signals(this.net);
  vehicles: Vehicle[] = [];
  /** edges where someone is on the carriageway: edge -> distances from node A */
  crossing = new Map<number, number[]>();
  /** obstacle that is not simulated here, i.e. the player's vehicle */
  player: { x: number; z: number; v: number; yaw: number } | null = null;
  busStops = new Map<number, number[]>();
  private rnd = mulberry(77);
  private nextId = 1;
  private lanes = new Map<number, Vehicle[]>();
  private hold = new Map<number, { id: number; from: number; t: number }>();
  private banned = new Set<string>();
  private t = 0;
  get time() { return this.t }
  private pool: { edges: number[]; cum: number[]; x: number; z: number } | null = null;

  /** start over from a known state, so a film shot always meets the same traffic */
  reset(seed: number) { this.rnd = mulberry(seed); this.vehicles = []; this.hold.clear(); this.crossing.clear(); this.lanes.clear(); this.t = seed % 60 }
  constructor(busStops: [number, number][] = []) {
    const r = this.net.r.restrictions;
    for (let i = 0; i < r.length; i += 3) this.banned.add(`${r[i]}>${r[i + 2]}`);
    for (const [x, z] of busStops) { const h = this.net.nearest(x, z, (e) => this.net.drivable(e) && this.net.r.eCls[e] <= 3, 30); if (h && h.d < 25) (this.busStops.get(h.e) ?? this.busStops.set(h.e, []).get(h.e)!).push(h.s) }
  }
  private key(e: number, fwd: boolean, lane: number) { return e * 16 + (fwd ? 8 : 0) + lane }

  private ringEdges(x: number, z: number, R: number) {
    if (this.pool && Math.hypot(this.pool.x - x, this.pool.z - z) < 60) return this.pool;
    const edges: number[] = [], cum: number[] = []; let w = 0;
    for (const e of this.net.edgesNear(x, z, R)) {
      const c = this.net.r.eCls[e];
      if (!this.net.drivable(e) || c > 7 || this.net.len(e) < 8) continue;
      w += WEIGHT[c] * this.net.len(e); edges.push(e); cum.push(w);
    }
    return (this.pool = { edges, cum, x, z });
  }
  private spawn(x: number, z: number, R: number, initial: boolean, hidden: (x: number, z: number) => boolean) {
    const p = this.ringEdges(x, z, R); if (!p.edges.length) return;
    const u = this.rnd() * p.cum[p.cum.length - 1]; let lo = 0, hi = p.cum.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (p.cum[m] < u) lo = m + 1; else hi = m }
    const e = p.edges[lo], L = this.net.len(e), fwd = this.net.allows(e, true) && this.net.allows(e, false) ? this.rnd() < 0.5 : this.net.allows(e, true);
    let k = this.rnd(), type: number = VT.Hatch; for (const [t, w] of MIX) { if (k < w) { type = t; break } k -= w }
    const cls = this.net.r.eCls[e]; if (type === VT.Bus && (cls > 3 || this.net.width(e) < 6.5)) type = VT.Auto;
    if (this.net.width(e) < 4 && type !== VT.Bike && type !== VT.Auto) type = VT.Bike;
    const lane = Math.floor(this.rnd() * this.net.lanes(e)), s = this.rnd() * L;
    this.net.at(e, s, fwd, 0, P);
    const d = Math.hypot(P.x - x, P.z - z);
    if (d > R || (!initial && d < R * 0.55 && !hidden(P.x, P.z))) return;
    for (const o of this.lanes.get(this.key(e, fwd, lane)) ?? []) if (Math.abs(o.s - s) < 9 + VSPEC[o.type][0]) return;
    const v: Vehicle = { id: this.nextId++, type, hue: this.rnd(), e, fwd, lane, s, v: 4 + this.rnd() * 4, a: 0, ne: -1, nf: true, nl: 0, turn: null, x: P.x, y: P.y, z: P.z, yaw: 0, pitch: 0, jitter: (this.rnd() - 0.5) * (type === VT.Bike ? 1.5 : 0.35), wait: 0, brake: 0, signal: 0, dead: false, stop: 0 };
    this.choose(v); this.vehicles.push(v);
    const l = this.lanes.get(this.key(e, fwd, lane)); if (l) l.push(v); else this.lanes.set(this.key(e, fwd, lane), [v]);
  }
  /** pick the next edge: prefer going straight and staying on bigger roads, obey one-ways and turn bans */
  private choose(v: Vehicle) {
    const net = this.net, r = net.r, node = v.fwd ? r.eB[v.e] : r.eA[v.e], L = net.len(v.e); net.at(v.e, L, v.fwd, 0, P);
    let tot = 0; const opt: [number, boolean, number, number][] = [];
    for (const e of net.adj[node]) {
      if (e === v.e || !net.drivable(e)) continue;
      const f = r.eA[e] === node; if (!net.allows(e, f) || this.banned.has(`${v.e}>${e}`)) continue;
      if (v.type === VT.Bus && (r.eCls[e] > 3 || net.width(e) < 6)) continue;
      net.at(e, 0, f, 0, Q); const dot = P.dx * Q.dx + P.dz * Q.dz, crs = P.dx * Q.dz - P.dz * Q.dx;
      if (dot < -0.85) continue;
      const w = (WEIGHT[r.eCls[e]] ?? 0.1) * (0.25 + (dot + 1) * (dot + 1)); tot += w; opt.push([e, f, w, Math.abs(crs) < 0.35 ? 0 : Math.sign(crs)]);
    }
    v.ne = -1; v.signal = 0;
    let u = this.rnd() * tot;
    for (const [e, f, w, side] of opt) { u -= w; if (u <= 0) { v.ne = e; v.nf = f; v.signal = side; break } }
    if (v.ne >= 0) { const n = net.lanes(v.ne); v.nl = v.signal < 0 ? 0 : v.signal > 0 ? n - 1 : Math.min(v.lane, n - 1) }
  }

  update(dt: number, focus: { x: number; z: number }, density: DensityId, mult: number, R: number, hidden: (x: number, z: number) => boolean) {
    this.t += dt;
    const { net } = this, D = DENSITY[density], want = Math.round(D.n * mult), r = net.r;
    for (const l of this.lanes.values()) l.length = 0;
    this.vehicles = this.vehicles.filter((v) => !v.dead && Math.hypot(v.x - focus.x, v.z - focus.z) < R * 1.15);
    if (this.vehicles.length > want) this.vehicles.length = want;
    for (const v of this.vehicles) {
      // junction traffic already belongs to its next lane, at a negative distance
      const k = v.turn ? this.key(v.ne, v.nf, v.nl) : this.key(v.e, v.fwd, v.lane);
      (this.lanes.get(k) ?? this.lanes.set(k, []).get(k)!).push(v);
    }
    const pos = (v: Vehicle) => (v.turn ? v.turn.s - v.turn.L + Math.min(net.trim[v.nf ? r.eA[v.ne] : r.eB[v.ne]], net.len(v.ne) * 0.4) : v.s);
    for (const l of this.lanes.values()) if (l.length > 1) l.sort((a, b) => pos(a) - pos(b));
    const initial = this.vehicles.length < want * 0.3;
    for (let i = 0; i < (initial ? want * 3 : 6) && this.vehicles.length < want; i++) this.spawn(focus.x, focus.z, R, initial, hidden);
    for (const [n, h] of this.hold) if (this.t - h.t > 5) this.hold.delete(n);

    for (const v of this.vehicles) {
      const sp = VSPEC[v.type], len = sp[0], L = net.len(v.e), node = v.fwd ? r.eB[v.e] : r.eA[v.e], tr = Math.min(net.trim[node], L * 0.4);
      const cur = v.turn ? v.ne : v.e; let v0 = Math.min(sp[3], (r.eSpeed[cur] / 3.6) * D.v * (0.85 + v.hue * 0.3)); if (v.turn) v0 = Math.min(v0, v.signal ? 4.5 : 9);
      let gap = 1e9, dv = 0;
      const see = (g: number, vl: number) => { if (g < gap) { gap = g; dv = v.v - vl } };
      if (!v.turn) {
        const lane = this.lanes.get(this.key(v.e, v.fwd, v.lane))!, i = lane.indexOf(v), rem = L - tr - v.s;
        for (let j = i + 1; j < lane.length; j++) { const o = lane[j]; if (v.type === VT.Bike && Math.abs(o.jitter - v.jitter) > (VSPEC[o.type][1] + 0.7) / 2 && VSPEC[o.type][1] < 1.4) continue; see(o.s - v.s - (VSPEC[o.type][0] + len) / 2, o.v); break }
        if (v.ne < 0) { see(rem + 2, 0); if (rem < 3) v.dead = true }
        else if (rem < 45) {
          if (v.signal) v0 = Math.min(v0, 4.5 + Math.max(0, rem) * 0.35);
          const nx = this.lanes.get(this.key(v.ne, v.nf, v.nl)); if (nx?.length) see(rem + 4 + Math.max(-4, pos(nx[0])) - (VSPEC[nx[0].type][0] + len) / 2, nx[0].v);
          if (net.signal[node] && L > 22) { const st = this.signals.state(node, v.e, v.fwd, this.t); if (st === 2 || (st === 1 && rem > v.v * 1.6)) see(rem - len / 2 - 0.4, 0) }
          else if (net.degree[node] > 2) {
            const h = this.hold.get(node);
            if (rem < 16) { if (!h || h.from === v.e) { if (rem < 9 && gap > rem) this.hold.set(node, { id: v.id, from: v.e, t: this.t }) } else if (v.wait < 7) see(rem - len / 2 - 0.3, 0) }
            if (r.eCls[v.e] >= 4 && rem < 14) v0 = Math.min(v0, 4);
          }
        }
        const cs = this.crossing.get(v.e); if (cs) for (const c of cs) { const g = (v.fwd ? c : L - c) - v.s - len / 2 - 2.2; if (g > -0.5 && g < 30) see(Math.max(0.1, g), 0) }
        if (v.type === VT.Bus && v.stop <= 0) { const bs = this.busStops.get(v.e); if (bs) for (const c of bs) { const g = (v.fwd ? c : L - c) - v.s; if (g > -1 && g < 28 && v.stop === 0) { see(Math.max(0.05, g), 0); if (g < 2.5 && v.v < 0.6) v.stop = 7 } } }
        else if (v.stop > 0) { v.stop -= dt; v0 = 0.01; if (v.stop <= 0) v.stop = -12 }
        if (v.stop < 0) v.stop = Math.min(0, v.stop + dt);
      }
      else {
        // still curving through the junction: follow whoever is ahead in the lane being joined
        const lane = this.lanes.get(this.key(v.ne, v.nf, v.nl))!, me = pos(v);
        for (let j = lane.indexOf(v) + 1; j < lane.length; j++) { const o = lane[j]; see(pos(o) - me - (VSPEC[o.type][0] + len) / 2, o.v); break }
      }
      if (this.player) {
        const dx = this.player.x - v.x, dz = this.player.z - v.z, c = Math.sin(v.yaw), s = Math.cos(v.yaw), f = dx * c + dz * s, l = Math.abs(dx * s - dz * c);
        if (f > 0 && f < 30 && l < (Math.cos(this.player.yaw - v.yaw) < -0.5 ? 1.0 : 1.9)) see(f - len / 2 - 2.4, this.player.v);
      }
      // Intelligent Driver Model
      const s0 = v.type === VT.Bike ? 0.9 : 1.6, sStar = s0 + Math.max(0, v.v * 1.15 + (v.v * dv) / (2 * Math.sqrt(sp[2] * 3)));
      let a = sp[2] * (1 - Math.pow(v.v / Math.max(v0, 0.1), 4) - (gap < 1e8 ? Math.pow(sStar / Math.max(gap, 0.15), 2) : 0));
      a = clamp(a, -8, sp[2]); v.a = a; v.v = Math.max(0, v.v + a * dt); v.brake += ((a < -0.7 || v.v < 0.3 ? 1 : 0) - v.brake) * Math.min(1, dt * 9);
      v.wait = v.v < 0.4 ? v.wait + dt : 0; if (v.wait > 75) v.dead = true;
      if (v.turn) {
        v.turn.s += v.v * dt;
        if (v.turn.s >= v.turn.L) { const at = Math.min(net.trim[v.nf ? r.eA[v.ne] : r.eB[v.ne]], net.len(v.ne) * 0.4); const over = v.turn.s - v.turn.L; if (this.hold.get(node)?.id === v.id) this.hold.delete(node); v.e = v.ne; v.fwd = v.nf; v.lane = v.nl; v.s = at + over; v.turn = null; this.choose(v) }
      } else {
        v.s += v.v * dt;
        if (v.s >= L - tr && v.ne >= 0) this.beginTurn(v, L - tr);
      }
      this.place(v, dt);
    }
  }
  private lat(e: number, lane: number, v: Vehicle) { return this.net.laneOffset(e, lane) + v.jitter * Math.min(1, this.net.width(e) / 6) }
  private beginTurn(v: Vehicle, at: number) {
    const net = this.net, r = net.r, over = v.s - at; net.at(v.e, at, v.fwd, this.lat(v.e, v.lane, v), P);
    const n1 = v.nf ? r.eA[v.ne] : r.eB[v.ne], t1 = Math.min(net.trim[n1], net.len(v.ne) * 0.4); net.at(v.ne, t1, v.nf, this.lat(v.ne, v.nl, v), Q);
    const d = Math.hypot(Q.x - P.x, Q.z - P.z), k = d * 0.42, p = new Float32Array([P.x, P.y, P.z, P.x + P.dx * k, 0, P.z + P.dz * k, Q.x - Q.dx * k, 0, Q.z - Q.dz * k, Q.x, Q.y, Q.z]);
    v.turn = { p, L: Math.max(0.5, d * 1.06), s: Math.max(0, over) };
  }
  private place(v: Vehicle, dt: number) {
    let x: number, y: number, z: number, dx: number, dz: number;
    if (v.turn) {
      const p = v.turn.p, t = clamp(v.turn.s / v.turn.L, 0, 1), u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      x = a * p[0] + b * p[3] + c * p[6] + d * p[9]; z = a * p[2] + b * p[5] + c * p[8] + d * p[11]; y = p[1] + (p[10] - p[1]) * t;
      dx = u * u * (p[3] - p[0]) + 2 * u * t * (p[6] - p[3]) + t * t * (p[9] - p[6]); dz = u * u * (p[5] - p[2]) + 2 * u * t * (p[8] - p[5]) + t * t * (p[11] - p[8]);
    } else { this.net.at(v.e, v.s, v.fwd, this.lat(v.e, v.lane, v), P); x = P.x; y = P.y; z = P.z; dx = P.dx; dz = P.dz }
    const yaw = Math.atan2(dx, dz); let dy = yaw - v.yaw; if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2;
    v.yaw = v.wait === 0 && Math.abs(dy) < 1.2 && v.v > 0 ? v.yaw + dy * Math.min(1, dt * 9) : v.v > 0.1 || v.yaw === 0 ? yaw : v.yaw;
    const run = Math.hypot(x - v.x, z - v.z); if (run > 0.02 && run < 5) v.pitch += (Math.atan2(y - v.y, run) - v.pitch) * Math.min(1, dt * 5);
    v.x = x; v.y = y; v.z = z;
  }
}
