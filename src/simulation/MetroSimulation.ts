import { world, type Station, type Track } from '../world/WorldData';

export interface Line { id: 'purple' | 'green'; pts: Float32Array; y: Float32Array; tunnel: Uint8Array; L: number; stops: { s: number; st: Station }[]; dir: 1 | -1; run: Float32Array }
export const STEP = 8, DECK = 12.5, CAR = 21.2, CARS = 6;
const DWELL = 22, VMAX = 19, ACC = 1;

/** Namma Metro on its mapped alignment. Train positions are a pure function of time. */
export class MetroSimulation {
  lines: Line[] = [];
  constructor() {
    for (const pts of chain(world.metro.tracks.filter((t) => t.kind === 'metro'))) this.lines.push(this.build(pts));
    // left-hand running: of each pair, the track on the left of travel gets that direction
    for (const a of this.lines) {
      const b = this.lines.find((l) => l !== a && l.id === a.id); if (!b) continue;
      const m = Math.floor(a.L / STEP / 2), p = this.at(a, m * STEP), q = this.nearest(b, p.x, p.z), side = p.dx * (q.z - p.z) - p.dz * (q.x - p.x);
      a.dir = side > 0 ? 1 : -1; // partner on the right-hand side means we already run on the left
    }
    for (const l of this.lines) l.run = this.timetable(l);
  }
  private build(c: { p: [number, number]; t: number }[]): Line {
    let L = 0; const cum = c.map((q, i) => (i ? (L += Math.hypot(q.p[0] - c[i - 1].p[0], q.p[1] - c[i - 1].p[1])) : 0)), n = Math.floor(L / STEP) + 1;
    const pts = new Float32Array(n * 2), tunnel = new Uint8Array(n), g = new Float32Array(n), y = new Float32Array(n);
    for (let i = 0, k = 0; i < n; i++) { const d = i * STEP; while (k < c.length - 2 && cum[k + 1] < d) k++; const t = (d - cum[k]) / (cum[k + 1] - cum[k] || 1); pts[i * 2] = c[k].p[0] + (c[k + 1].p[0] - c[k].p[0]) * t; pts[i * 2 + 1] = c[k].p[1] + (c[k + 1].p[1] - c[k].p[1]) * t; tunnel[i] = c[k].t; g[i] = world.h(pts[i * 2], pts[i * 2 + 1]) }
    const dist = new Float32Array(n).fill(1e6); for (let i = 0; i < n; i++) dist[i] = tunnel[i] ? 0 : i ? dist[i - 1] + STEP : 1e6; for (let i = n - 2; i >= 0; i--) dist[i] = Math.min(dist[i], dist[i + 1] + STEP);
    const W = 22; for (let i = 0; i < n; i++) { let s = 0, m = 0; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) { s += g[j]; m++ } y[i] = s / m + Math.min(DECK, Math.max(-9, dist[i] * 0.04 - 6)) }
    const stops: Line['stops'] = [], l = { pts, y, tunnel, L: (n - 1) * STEP, stops, dir: 1 as const, run: new Float32Array(0), id: 'green' as Line['id'] };
    for (const st of world.metro.stations) if (st.kind === 'subway_station') { const q = this.nearest(l, st.x, st.z); if (q.d < 30) stops.push({ s: q.s, st }) }
    stops.sort((a, b) => a.s - b.s); l.id = stops.some((s) => /Vijayanagar|Magadi/.test(s.st.name)) ? 'purple' : 'green';
    return l;
  }
  nearest(l: { pts: Float32Array }, x: number, z: number) { let d = 1e9, k = 0; for (let i = 0; i < l.pts.length / 2; i++) { const q = Math.hypot(l.pts[i * 2] - x, l.pts[i * 2 + 1] - z); if (q < d) { d = q; k = i } } return { d, s: k * STEP, x: l.pts[k * 2], z: l.pts[k * 2 + 1] } }
  at(l: Line, s: number) {
    const n = l.y.length, u = Math.min(Math.max(s / STEP, 0), n - 1.001), i = Math.floor(u), t = u - i, p = l.pts, x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[i * 2 + 2], z1 = p[i * 2 + 3], d = Math.hypot(x1 - x0, z1 - z0) || 1;
    return { x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, y: l.y[i] + (l.y[i + 1] - l.y[i]) * t, dx: (x1 - x0) / d, dz: (z1 - z0) / d, tunnel: l.tunnel[i] === 1 };
  }
  /** seconds -> distance table for one run end to end, with trapezoidal speed and dwell */
  private timetable(l: Line) {
    const st = [0, ...l.stops.map((s) => (l.dir > 0 ? s.s : l.L - s.s)).sort((a, b) => a - b).filter((s) => s > 150 && s < l.L - 150), l.L], out: number[] = [];
    for (let i = 0; i + 1 < st.length; i++) {
      const D = st[i + 1] - st[i], vm = Math.min(VMAX, Math.sqrt(D * ACC)), ta = vm / ACC, tc = (D - vm * ta) / vm, T = 2 * ta + tc;
      for (let t = 0; t < T; t += 0.5) out.push(st[i] + (t < ta ? 0.5 * ACC * t * t : t < ta + tc ? 0.5 * vm * ta + vm * (t - ta) : D - 0.5 * ACC * (T - t) ** 2));
      for (let t = 0; t < DWELL; t += 0.5) out.push(st[i + 1]);
    }
    return Float32Array.from(out);
  }
  readonly headway = 165;
  /** head-of-train distances currently on a line */
  trains(l: Line, t: number): number[] {
    const T = l.run.length / 2, out: number[] = [], o = l.dir > 0 ? 40 : 95;
    for (let k = Math.floor((t + o - T) / this.headway); k <= Math.floor((t + o) / this.headway); k++) { const u = (t + o - k * this.headway) * 2; if (u < 0 || u >= l.run.length - 1) continue; const i = Math.floor(u), s = l.run[i] + (l.run[i + 1] - l.run[i]) * (u - i); out.push(l.dir > 0 ? s : l.L - s) }
    return out;
  }
  /** seconds until the next arrival at a station, per direction */
  arrivals(name: string, t: number): { line: Line; eta: number; towards: string }[] {
    const out: { line: Line; eta: number; towards: string }[] = [];
    for (const l of this.lines) {
      const s = l.stops.find((q) => q.st.name === name); if (!s) continue;
      const target = l.dir > 0 ? s.s : l.L - s.s, i = l.run.findIndex((v) => v >= target - 0.5); if (i < 0) continue;
      const o = l.dir > 0 ? 40 : 95, eta = ((((i / 2 - (t + o)) % this.headway) + this.headway) % this.headway);
      out.push({ line: l, eta, towards: towards(l) });
    }
    return out;
  }
}
function towards(l: Line) { const a = l.pts, n = a.length, e = l.dir > 0 ? [a[n - 2], a[n - 1]] : [a[0], a[1]], b = l.dir > 0 ? [a[0], a[1]] : [a[n - 2], a[n - 1]]; return l.id === 'purple' ? (e[0] > b[0] ? 'Whitefield' : 'Challaghatta') : e[1] < b[1] ? 'Madavara' : 'Silk Institute' }

/** join mapped ways end to end into full running lines, leaving out crossovers */
function chain(tr: Track[]) {
  const len = (t: Track) => t.pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - t.pts[i - 1][0], p[1] - t.pts[i - 1][1]) : 0), 0);
  const segs = tr.filter((t) => len(t) > 260).map((t) => t.pts.map((p, i) => ({ p, t: t.tunnel[i] })));
  const same = (a: { p: [number, number] }, b: { p: [number, number] }) => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < 1.5;
  for (let go = true; go; ) {
    go = false;
    outer: for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
      const a = segs[i], b = segs[j]; let m = null;
      if (same(a[a.length - 1], b[0])) m = [...a, ...b.slice(1)]; else if (same(a[0], b[b.length - 1])) m = [...b, ...a.slice(1)];
      else if (same(a[0], b[0])) m = [...[...a].reverse(), ...b.slice(1)]; else if (same(a[a.length - 1], b[b.length - 1])) m = [...a, ...[...b].reverse().slice(1)];
      if (m) { segs.splice(j, 1); segs[i] = m; go = true; break outer }
    }
  }
  return segs.filter((s) => s.length > 60);
}
