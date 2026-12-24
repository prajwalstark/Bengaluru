import { roadNet, type EdgePoint } from '../navigation/RoadNet';
import { mulberry } from '../utils/math';
import { KIND_MIX, personScale } from '../world/agents/people';
import { world } from '../world/WorldData';
import type { TrafficSimulation } from './TrafficSimulation';

export interface Ped { id: number; kind: number; tone: number; e: number; fwd: boolean; side: number; s: number; v: number; x: number; y: number; z: number; yaw: number; phase: number; cross: number; hub: number; hx: number; hz: number; pause: number; nudge: number; move: number }
export const PED_DENSITY = { low: 90, medium: 220, high: 420, rush: 640 } as const;
const P: EdgePoint = { x: 0, y: 0, z: 0, dx: 0, dz: 0 };

/** People on the mapped street network: footpath walking, zebra crossings that stop traffic, and crowds at busy places. */
export class PedestrianSimulation {
  peds: Ped[] = [];
  private net = roadNet();
  private rnd = mulberry(4242);
  private id = 1;
  private crossAt = new Map<number, number[]>();
  private grid = new Map<number, Ped[]>();
  reset(seed: number) { this.rnd = mulberry(seed); this.peds = [] }
  constructor(private traffic: TrafficSimulation, private hubs: { x: number; z: number; r: number; n: number }[]) {
    const c = world.roads.crossings;
    for (let i = 0; i < c.length; i += 2) (this.crossAt.get(c[i]) ?? this.crossAt.set(c[i], []).get(c[i])!).push(c[i + 1]);
  }
  /** mapped paths that lead through a building, such as mall corridors: no clearance on either side */
  private indoor = (() => { const r = this.net.r, out = new Uint8Array(r.eA.length); for (let e = 0; e < out.length; e++) for (let k = r.eStart[e]; k < r.eStart[e + 1] - 1; k++) if (r.pClr[k * 2] < 3 && r.pClr[k * 2 + 1] < 3) { out[e] = 1; break } return out })();
  private walkable(e: number) { if (this.indoor[e]) return false; const c = this.net.r.eCls[e]; return (this.net.r.eFlags[e] & 4) !== 0 && !(this.net.r.eFlags[e] & (16 | 64)) && c !== 0 && c !== 11 }
  private off(e: number) { const c = this.net.r.eCls[e]; return c >= 8 && c <= 12 ? 0.4 : this.net.width(e) / 2 + (c <= 3 ? 1.1 : 0.45) }

  private spawn(cx: number, cz: number, R: number, edges: number[]) {
    const r = this.rnd, near = this.hubs.map((h, i) => [h, i] as const).filter(([h]) => Math.hypot(h.x - cx, h.z - cz) < R);
    let pick = r(), kind = 0; while (kind < KIND_MIX.length - 1 && pick > KIND_MIX[kind]) pick -= KIND_MIX[kind++];
    const base = { id: this.id++, kind, tone: r(), v: 1.05 + r() * 0.5, x: 0, y: 0, z: 0, yaw: r() * 6.28, phase: r() * 6.28, cross: 0, pause: 0, nudge: 0, move: 1 };
    if (near.length && r() < 0.42) {
      const [h, i] = near[Math.floor(r() * near.length)]; if (this.peds.filter((p) => p.hub === i).length >= h.n) return;
      const a = r() * 6.28, d = Math.sqrt(r()) * h.r, x = h.x + Math.cos(a) * d, z = h.z + Math.sin(a) * d; if (world.obstacle(x, z) > 2) return;
      this.peds.push({ ...base, e: -1, fwd: true, side: 1, s: 0, hub: i, x, z, y: world.h(x, z) + 0.15, hx: x, hz: z, pause: r() * 5 }); return;
    }
    if (!edges.length) return;
    const e = edges[Math.floor(r() * edges.length)], s = r() * this.net.len(e), fwd = r() < 0.5, side = r() < 0.5 ? 1 : -1; this.net.at(e, s, fwd, this.off(e) * side, P);
    if (Math.hypot(P.x - cx, P.z - cz) > R) return;
    this.peds.push({ ...base, e, fwd, side, s, hub: -1, x: P.x, y: P.y + 0.15, z: P.z, hx: 0, hz: 0 });
  }

  update(dt: number, cx: number, cz: number, want: number, R: number, player: { x: number; z: number } | null) {
    const { net, rnd } = this; want = Math.round(want); // density times a quality factor can be fractional
    this.peds = this.peds.filter((p) => Math.hypot(p.x - cx, p.z - cz) < R * 1.2); if (this.peds.length > want) this.peds.length = want;
    if (this.peds.length < want) {
      const edges: number[] = []; for (const e of net.edgesNear(cx, cz, R)) if (this.walkable(e)) { const c = net.r.eCls[e], n = c <= 3 ? 6 : c === 9 || c === 8 ? 4 : 1; for (let i = 0; i < n; i++) edges.push(e) }
      const fill = this.peds.length < want * 0.3; for (let i = 0; i < (fill ? want * 2 : 4) && this.peds.length < want; i++) this.spawn(cx, cz, R, edges);
    }
    const crossing = this.traffic.crossing; crossing.clear(); this.grid.clear();
    const key = (x: number, z: number) => (Math.floor(x / 2) + 5000) * 20000 + Math.floor(z / 2) + 5000;
    for (const p of this.peds) { const k = key(p.x, p.z); (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(p) }
    for (const p of this.peds) {
      const ox = p.x, oz = p.z;
      if (p.hub >= 0) this.mill(p, dt);
      else {
        if (p.pause > 0) p.pause -= dt;
        const L = net.len(p.e), prev = p.s; let lat = this.off(p.e) * p.side;
        if (p.cross) {
          // walking straight over the zebra
          p.cross += dt * 1.25; const w = this.off(p.e) * 2, q = Math.min(1, p.cross / w); lat = this.off(p.e) * p.side * (1 - 2 * q);
          (crossing.get(p.e) ?? crossing.set(p.e, []).get(p.e)!).push(p.fwd ? p.s : L - p.s); if (q >= 1) { p.side = -p.side; p.cross = 0; p.s += 0.2; lat = this.off(p.e) * p.side }
        } else if (p.pause <= 0) {
          p.s += p.v * dt;
          for (const c of this.crossAt.get(p.e) ?? []) { const at = p.fwd ? c : L - c; if (prev < at && p.s >= at && rnd() < 0.45) { if (this.clear(p.e, c)) { p.s = at; p.cross = 0.01 } else { p.s = prev; p.pause = 0.6 } } }
          // people also cross mid-block when they see a gap
          if (!p.cross && net.r.eCls[p.e] <= 5 && net.width(p.e) < 18 && p.s > 6 && p.s < L - 6 && rnd() < dt / 70 && this.clear(p.e, p.fwd ? p.s : L - p.s)) p.cross = 0.01;
          if (p.s >= L) this.nextEdge(p);
        }
        net.at(p.e, p.s, p.fwd, p.cross ? lat : lat + p.nudge * p.side, P);
        // ease round corners instead of snapping to the next footpath
        const k = 1 - Math.exp(-dt * 3.2), far = Math.hypot(P.x - p.x, P.z - p.z); if (far > 70) { p.x = P.x; p.z = P.z } else { const m = Math.min(far * k, 2.2 * dt + 0.001) / (far || 1); p.x += (P.x - p.x) * m; p.z += (P.z - p.z) * m; if (far > 2.5) p.s = prev }
        p.y = world.h(p.x, p.z) + (Math.abs(lat) < net.width(p.e) / 2 && net.r.eCls[p.e] < 8 ? 0.02 : 0.15);
      }
      // personal space
      let push = 0; for (const o of this.grid.get(key(p.x, p.z)) ?? []) if (o !== p) { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz); if (d < 0.75 && d > 1e-3) { push = 0.5; p.x += (dx / d) * (0.75 - d) * 0.5; p.z += (dz / d) * (0.75 - d) * 0.5 } }
      if (player) { const dx = p.x - player.x, dz = p.z - player.z, d = Math.hypot(dx, dz); if (d < 1 && d > 1e-3) { p.x += (dx / d) * (1 - d); p.z += (dz / d) * (1 - d) } }
      p.nudge += ((push && (p.id & 1) ? 0.5 : 0) - p.nudge) * Math.min(1, dt * 2);
      const mx = p.x - ox, mz = p.z - oz, sp = Math.hypot(mx, mz) / Math.max(dt, 1e-3); p.move += (Math.min(1, sp / 1.1) - p.move) * Math.min(1, dt * 8);
      if (sp > 0.25) { const yaw = Math.atan2(mx, mz); let d = yaw - p.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; p.yaw += d * Math.min(1, dt * 7) }
      p.phase += (Math.min(sp, 2) * dt * 4.4) / personScale(p.kind, p.tone);
    }
  }
  private clear(e: number, c: number) { const L = this.net.len(e); for (const v of this.traffic.vehicles) if (v.e === e && !v.turn) { const g = (v.fwd ? c : L - c) - v.s; if (g > -4 && g < v.v * 2.2 + 3) return false } return true }
  private nextEdge(p: Ped) {
    const net = this.net, r = net.r, node = p.fwd ? r.eB[p.e] : r.eA[p.e], over = p.s - net.len(p.e), opts = [...net.adj[node]].filter((e) => e !== p.e && this.walkable(e));
    if (!opts.length) { p.fwd = !p.fwd; p.side = -p.side; p.s = over; return }
    // stay on this kerb: take the option whose footpath starts closest
    let best = opts[0], bf = true, bs = 1, bd = 1e9;
    for (const e of opts) { const f = r.eA[e] === node; for (const s of [1, -1]) { net.at(e, Math.min(3, net.len(e) / 2), f, this.off(e) * s, P); const d = Math.hypot(P.x - p.x, P.z - p.z) + this.rnd() * 9; if (d < bd) { bd = d; best = e; bf = f; bs = s } } }
    if (bd > 24) { p.fwd = !p.fwd; p.side = -p.side; p.s = over; return }
    p.e = best; p.fwd = bf; p.side = bs; p.s = Math.min(3, net.len(best) / 2);
  }
  private mill(p: Ped, dt: number) {
    const h = this.hubs[p.hub]; if (p.pause > 0) {
      // people who stop beside someone turn to face them
      p.pause -= dt; let near: Ped | null = null, best = 2.2; for (const o of this.peds) if (o !== p && o.hub === p.hub && o.pause > 0) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < best) { best = d; near = o } }
      if (near) { let d = Math.atan2(near.x - p.x, near.z - p.z) - p.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; p.yaw += d * Math.min(1, dt * 2.5) } return
    }
    const dx = p.hx - p.x, dz = p.hz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.4) { const r = this.rnd; for (let i = 0; i < 6; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * h.r, x = h.x + Math.cos(a) * q, z = h.z + Math.sin(a) * q; if (world.obstacle(x, z) <= 2 && world.obstacle((x + p.x) / 2, (z + p.z) / 2) <= 2) { p.hx = x; p.hz = z; break } } p.pause = r() < 0.55 ? 2 + r() * 9 : 0; return }
    p.x += (dx / d) * p.v * 0.8 * dt; p.z += (dz / d) * p.v * 0.8 * dt; p.y = world.h(p.x, p.z) + 0.15;
  }
}
