import type { PlaceRef, Traffic } from '../state/worldStore';
import { findPath, type Profile } from './Pathfinding';
import { roadNet } from './RoadNet';

export interface Step { at: number; text: string; turn: 'start' | 'straight' | 'left' | 'right' | 'sleft' | 'sright' | 'uturn' | 'arrive'; road: string }
export interface Route { profile: Profile; to: PlaceRef; metres: number; seconds: number; pts: [number, number, number][]; cum: number[]; steps: Step[]; edges: number[] }
export const TRAFFIC_FACTOR: Record<Traffic, number> = { low: 1.1, medium: 0.9, high: 0.68, rush: 0.45 };

export function planRoute(from: { x: number; z: number }, to: PlaceRef, profile: Profile, traffic: Traffic): Route | null {
  const net = roadNet(), p = findPath(from, to, profile, profile === 'drive' ? TRAFFIC_FACTOR[traffic] : 1); if (!p) return null;
  const pts: Route['pts'] = [], cum: number[] = []; let d = 0;
  const steps: Step[] = []; let prevName = '', prevDir: [number, number] | null = null;
  p.legs.forEach((l, i) => {
    const len = l.to - l.from, n = Math.max(1, Math.ceil(len / 6)), lat = profile === 'drive' ? net.laneOffset(l.e, net.lanes(l.e) >= 3 ? 1 : 0) /* keep left, clear of the median */ : net.r.eCls[l.e] >= 8 ? 0 : -(net.width(l.e) / 2 + 0.6);
    const name = net.name(l.e) || (net.r.eCls[l.e] >= 8 ? 'footpath' : 'side road'), a = net.at(l.e, l.from, l.fwd), da: [number, number] = [a.dx, a.dz];
    if (!i) steps.push({ at: 0, text: `Head ${compass(da[0], da[1])} on ${name}`, turn: 'start', road: name });
    else if (prevDir) {
      const cr = prevDir[0] * da[1] - prevDir[1] * da[0], dt = prevDir[0] * da[0] + prevDir[1] * da[1], ang = (Math.atan2(cr, dt) * 180) / Math.PI;
      const turn: Step['turn'] = Math.abs(ang) > 155 ? 'uturn' : ang > 45 ? 'right' : ang < -45 ? 'left' : ang > 22 && name !== prevName ? 'sright' : ang < -22 && name !== prevName ? 'sleft' : 'straight';
      const branch = net.adj[l.fwd ? net.r.eA[l.e] : net.r.eB[l.e]].length > 2;
      if ((turn !== 'straight' && branch) || (name !== prevName && len > 25 && !/^(side road|footpath)$/.test(name))) { const verb = { left: 'Turn left', right: 'Turn right', sleft: 'Bear left', sright: 'Bear right', uturn: 'Make a U-turn', straight: 'Continue', start: '', arrive: '' }[turn]; steps.push({ at: d, text: `${verb} ${turn === 'straight' ? 'on' : 'onto'} ${/^(side road|footpath)$/.test(name) ? 'the ' : ''}${name}`, turn, road: name }) }
    }
    for (let k = i ? 1 : 0; k <= n; k++) { const s = l.from + (len * k) / n, q = net.at(l.e, s, l.fwd, lat); pts.push([q.x, q.y, q.z]); cum.push(d + (len * k) / n) }
    const z = net.at(l.e, l.to, l.fwd); prevDir = [z.dx, z.dz]; prevName = name; d += len;
  });
  steps.push({ at: d, text: `Arrive at ${to.name}`, turn: 'arrive', road: to.name });
  // drop instructions that follow each other within a few metres, keeping the sharper one
  const clean = steps.filter((s, i) => i === 0 || i === steps.length - 1 || !(s.turn === 'straight' && (s.at - steps[i - 1].at < 30 || steps[i + 1].at - s.at < 15)));
  return { profile, to, metres: p.metres, seconds: p.seconds, pts, cum, steps: clean, edges: p.legs.map((l) => l.e) };
}
const compass = (dx: number, dz: number) => ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][Math.round(((Math.atan2(dz, dx) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];

export interface Progress { along: number; left: number; eta: number; off: number; next: Step; nextIn: number; idx: number }
export function progressOn(r: Route, x: number, z: number, hint = 0): Progress {
  let best = 1e9, idx = 0, along = 0;
  const scan = (a: number, b: number) => { for (let i = Math.max(0, a); i < Math.min(r.pts.length - 1, b); i++) { const [ax, , az] = r.pts[i], [bx, , bz] = r.pts[i + 1], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l)), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < best) { best = d; idx = i; along = r.cum[i] + (r.cum[i + 1] - r.cum[i]) * t } } };
  scan(hint - 20, hint + 60); if (best > 25) scan(0, r.pts.length);
  const next = r.steps.find((s) => s.at > along + 4) ?? r.steps[r.steps.length - 1]; const left = Math.max(0, r.metres - along);
  return { along, left, eta: (r.seconds * left) / Math.max(1, r.metres), off: best, next, nextIn: Math.max(0, next.at - along), idx };
}
export const fmtDist = (m: number) => (m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
export const fmtTime = (s: number) => (s < 50 ? 'under 1 min' : s < 3570 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
