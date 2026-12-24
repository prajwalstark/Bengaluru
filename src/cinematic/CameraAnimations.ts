import { findPath } from '../navigation/Pathfinding';
import { roadNet } from '../navigation/RoadNet';
import { type Focus, type Look, type MoveKind, type Shot, type Waypoint, wp } from './FlightPath';

export const MOVES: [Exclude<MoveKind, 'custom'>, string, string][] = [
  ['orbit', 'Orbit', 'Circle the subject at a fixed distance'], ['flyover', 'Flyover', 'Pass over the subject in a straight line'], ['reveal', 'Reveal', 'Come round and up to uncover the subject'], ['pushIn', 'Push in', 'Move towards the subject'],
  ['pullOut', 'Pull out', 'Back away and rise'], ['tracking', 'Road tracking', 'Follow the nearest street at eye level'], ['topDown', 'Top down', 'Look straight down while drifting'], ['ascend', 'Ascending reveal', 'Rise from street level to the skyline'],
];
const polar = (f: Focus, deg: number, r: number) => { const a = (deg * Math.PI) / 180; return [f.x + Math.sin(a) * r, f.z - Math.cos(a) * r] as const };

/** centre-of-lane waypoints along the real road graph between two places */
export function roadWaypoints(a: [number, number], b: [number, number], alt: number, lat = 0, every = 24, o: Partial<Waypoint> = {}): Waypoint[] {
  const net = roadNet(), ok = (e: number) => net.drivable(e), p = net.nearest(a[0], a[1], ok, 300), q = net.nearest(b[0], b[1], ok, 300); if (!p || !q) return [];
  const legs = (findPath(p, q, 'drive') ?? findPath(p, q, 'walk'))?.legs; if (!legs) return []; const out: Waypoint[] = [];
  for (const l of legs) { const len = l.to - l.from, n = Math.max(1, Math.round(len / every)); for (let i = 0; i <= n; i++) { const e = net.at(l.e, l.from + (len * i) / n, l.fwd, lat), z = out[out.length - 1]; if (!z || Math.hypot(z.x - e.x, z.z - e.z) > every * 0.55) out.push(wp(e.x, e.z, alt, o)) } }
  return out;
}
/** straight on along the street nearest to a point, for `metres`, starting towards the compass heading given */
export function streetWaypoints(x: number, z: number, heading: number, metres: number, alt: number, lat = 0, o: Partial<Waypoint> = {}): Waypoint[] {
  const net = roadNet(), r = net.r, h = net.nearest(x, z, (e) => net.drivable(e) && r.eCls[e] <= 7, 200); if (!h) return []; const a = (heading * Math.PI) / 180, p = net.at(h.e, h.s); let e = h.e, fwd = p.dx * Math.sin(a) - p.dz * Math.cos(a) >= 0, s = fwd ? h.s : net.len(e) - h.s, left = metres; const out: Waypoint[] = [], step = 14;
  while (left > -step) {
    if (s > net.len(e)) {
      const end = net.at(e, net.len(e), fwd), node = fwd ? r.eB[e] : r.eA[e]; let best = -1, bf = true, bd = 0.6;
      for (const n of net.adj[node]) { if (n === e || !net.drivable(n)) continue; const f = r.eA[n] === node, q = net.at(n, 3, f), d = q.dx * end.dx + q.dz * end.dz; if (d > bd) { bd = d; best = n; bf = f } }
      if (best < 0) break; s -= net.len(e); e = best; fwd = bf; continue;
    }
    const q = net.at(e, s, fwd, lat); out.push(wp(q.x, q.z, alt, o)); s += step; left -= step;
  }
  return out;
}
/** waypoints for a named move around a subject; heading is the compass side the camera starts from */
export function buildMove(kind: MoveKind, f: Focus, r = 180, alt = 70, heading = 200): { waypoints: Waypoint[]; look: Look; tilt: number } {
  const at = (deg: number, k: number, h: number, o: Partial<Waypoint> = {}) => { const [x, z] = polar(f, heading + deg, r * k); return wp(x, z, Math.max(2, h), o) };
  switch (kind) {
    case 'orbit': return { look: 'target', tilt: 0, waypoints: Array.from({ length: 9 }, (_, i) => at(i * 20, 1, alt)) };
    case 'flyover': return { look: 'path', tilt: -22, waypoints: [at(0, 1.6, alt), at(0, 0.7, alt), at(180, 0.4, alt), at(180, 1.5, alt * 1.05)] };
    case 'reveal': return { look: 'target', tilt: 0, waypoints: [at(-55, 1.25, alt * 0.25), at(-32, 1.15, alt * 0.4), at(-10, 1.05, alt * 0.8), at(12, 1, alt * 1.15), at(30, 0.95, alt * 1.3)] };
    case 'pushIn': return { look: 'target', tilt: 0, waypoints: [at(0, 1.9, alt * 1.2, { fov: 46 }), at(3, 1.2, alt * 0.9), at(6, 0.65, alt * 0.65, { fov: 38 })] };
    case 'pullOut': return { look: 'target', tilt: 0, waypoints: [at(0, 0.6, alt * 0.45), at(6, 1.2, alt), at(12, 2.1, alt * 1.9), at(18, 3.2, alt * 3)] };
    case 'topDown': return { look: 'free', tilt: 0, waypoints: [at(0, 0.7, alt * 2, { heading, pitch: -90 }), at(180, 0.7, alt * 2, { heading: heading + 14, pitch: -90 })] };
    case 'ascend': return { look: 'target', tilt: 0, waypoints: [at(0, 0.8, 3), at(2, 0.85, alt * 0.35), at(8, 1, alt), at(16, 1.3, alt * 2)] };
    case 'tracking': { const w = streetWaypoints(f.x, f.z, heading, Math.min(400, r), 3, -1, { fov: 54 }); return { look: 'path', tilt: 1, waypoints: w.length > 2 ? w : [at(0, 1, 3), at(180, 1, 3)] } }
    default: return { look: 'path', tilt: -10, waypoints: [at(0, 1, alt), at(90, 1, alt)] };
  }
}
let n = 0;
export function makeShot(kind: MoveKind, f: Focus, o: Partial<Shot> = {}, alt = 70, heading = 200): Shot {
  const radius = o.radius ?? 180, m = buildMove(kind, f, radius, alt, heading);
  return { id: `s${Date.now().toString(36)}${n++}`, name: MOVES.find((x) => x[0] === kind)?.[1] ?? 'Shot', move: kind, duration: 6, ease: 'sine.inOut', focus: f, radius, dof: 0, join: 'cut', time: 'golden', weather: 'clear', traffic: 'medium', label: '', sub: '', ...m, ...o };
}
