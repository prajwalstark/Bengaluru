import { roadNet, type RoadNet } from './RoadNet';

export type Profile = 'drive' | 'walk';
export interface Leg { e: number; fwd: boolean; from: number; to: number } // metres along the direction of travel
export interface PathResult { legs: Leg[]; metres: number; seconds: number }

class Heap {
  k: number[] = []; v: number[] = [];
  push(v: number, k: number) { let i = this.k.length; this.k.push(k); this.v.push(v); while (i) { const p = (i - 1) >> 1; if (this.k[p] <= k) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p } this.k[i] = k; this.v[i] = v }
  pop() { const r = this.v[0], k = this.k.pop()!, v = this.v.pop()!, n = this.k.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && this.k[c + 1] < this.k[c]) c++; if (this.k[c] >= k) break; this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c } this.k[i] = k; this.v[i] = v } return r }
  get size() { return this.k.length }
}
let banned: Set<number> | null = null;
const WALK = 1.33; // m/s
const CLS_DRIVE = [1, 1, 1, 1, 1.1, 1.35, 1.7, 1.5];

export const usable = (n: RoadNet, p: Profile) => (e: number) => (p === 'drive' ? n.drivable(e) && n.r.eCls[e] <= 7 : (n.r.eFlags[e] & 4) !== 0);
/** typical free speed including friction from side streets, m/s */
export const driveSpeed = (n: RoadNet, e: number, factor = 1) => Math.max(3, (n.r.eSpeed[e] / 3.6) * 0.62 * factor);

/** drivable roads that can both be reached from the main network and lead back to it; mapped service lanes behind a gate do neither */
let open: Uint8Array | null = null;
function connected(net: RoadNet) {
  if (open) return open; const r = net.r, E = r.eA.length, ok = usable(net, 'drive'), walk = (seed: number, back: boolean) => {
    const seen = new Uint8Array(E * 2), stack = [seed]; seen[seed] = 1;
    while (stack.length) { const s = stack.pop()!, e = s >> 1, fwd = !(s & 1), node = fwd !== back ? r.eB[e] : r.eA[e]; for (const n of net.adj[node]) { if (!ok(n)) continue; const f = back ? r.eB[n] === node : r.eA[n] === node, t = n * 2 + (f ? 0 : 1); if (!seen[t] && net.allows(n, f)) { seen[t] = 1; stack.push(t) } } } return seen;
  };
  let best = new Uint8Array(E), size = 0, tries = 0;
  for (let e = 0; e < E && tries < 12; e++) { if (r.eCls[e] > 3 || !ok(e) || best[e] || !net.allows(e, true)) continue; tries++; const a = walk(e * 2, false), b = walk(e * 2, true), out = new Uint8Array(E); let n = 0; for (let i = 0; i < E; i++) if ((a[i * 2] && b[i * 2]) || (a[i * 2 + 1] && b[i * 2 + 1])) { out[i] = 1; n++ } if (n > size) { best = out; size = n } if (size > E * 0.4) break }
  return (open = best);
}
/** A* over directed edges, so one-way streets and mapped turn restrictions are honoured. */
export function findPath(a: { x: number; z: number }, b: { x: number; z: number }, profile: Profile, factor = 1): PathResult | null {
  const net = roadNet(), r = net.r, ok = usable(net, profile), main = profile === 'drive' ? connected(net) : null, near = (q: { x: number; z: number }) => (main && net.nearest(q.x, q.z, (e) => ok(e) && !!main[e], 900)) || net.nearest(q.x, q.z, ok, 900), A = near(a), B = near(b);
  if (!A || !B) return null;
  if (!banned) { banned = new Set(); for (let i = 0; i < r.restrictions.length; i += 3) banned.add(r.restrictions[i] * 200000 + r.restrictions[i + 2]) }
  const can = (e: number, f: boolean) => profile === 'walk' || net.allows(e, f), M = net.n * 2, g = new Float64Array(M).fill(Infinity), par = new Int32Array(M).fill(-1), done = new Uint8Array(M), heap = new Heap();
  const secs = (e: number, m: number) => (profile === 'walk' ? (m / WALK) * (r.eCls[e] <= 2 ? 1.15 : 1) : (m / driveSpeed(net, e, factor)) * (CLS_DRIVE[r.eCls[e]] ?? 2));
  const vmax = profile === 'walk' ? WALK : 14 * factor, h = (node: number) => Math.hypot(r.nPos[node * 2] - B.x, r.nPos[node * 2 + 1] - B.z) / vmax, end = (s: number) => (s & 1 ? r.eA[s >> 1] : r.eB[s >> 1]);
  const goalRest = (s: number) => (s >> 1 === B.e ? (s & 1 ? net.len(B.e) - B.s : B.s) : -1);
  let best = Infinity, bestState = -1;
  for (const f of [true, false]) {
    if (!can(A.e, f)) continue; const s = A.e * 2 + (f ? 0 : 1), at = f ? A.s : net.len(A.e) - A.s;
    if (A.e === B.e) { const to = goalRest(s); if (to >= at) { const c = secs(A.e, to - at); if (c < best) { best = c; bestState = -2 - (f ? 0 : 1) } } }
    g[s] = secs(A.e, net.len(A.e) - at); heap.push(s, g[s] + h(end(s)));
  }
  while (heap.size) {
    const s = heap.pop(); if (done[s]) continue; done[s] = 1; if (g[s] + h(end(s)) >= best) break;
    const e = s >> 1, node = end(s), penalty = profile === 'drive' ? (net.signal[node] ? 9 : net.degree[node] > 2 ? 1.5 : 0) : r.signals.length && net.signal[node] ? 12 : 0;
    for (const n of net.adj[node]) {
      if (!ok(n)) continue; const f = r.eA[n] === node; if (!can(n, f) || (n === e && net.adj[node].length > 1)) continue; if (profile === 'drive' && banned.has(e * 200000 + n)) continue;
      const t = n * 2 + (f ? 0 : 1); if (done[t]) continue; const base = g[s] + penalty;
      if (n === B.e) { const c = base + secs(n, goalRest(t)); if (c < best) { best = c; bestState = t; par[t] = s } }
      const c = base + secs(n, net.len(n)); if (c < g[t]) { g[t] = c; if (!(n === B.e && bestState === t)) par[t] = s; heap.push(t, c + h(end(t))) }
    }
  }
  if (bestState === -1) return null;
  const legs: Leg[] = [];
  if (bestState <= -2) { const f = bestState === -2, L = net.len(A.e); legs.push({ e: A.e, fwd: f, from: f ? A.s : L - A.s, to: f ? B.s : L - B.s }) }
  else { const seq: number[] = []; for (let s = bestState, i = 0; s >= 0 && i < 20000; s = par[s], i++) seq.push(s); seq.reverse(); seq.forEach((s, i) => { const e = s >> 1, f = !(s & 1), L = net.len(e); legs.push({ e, fwd: f, from: i ? 0 : f ? A.s : L - A.s, to: i === seq.length - 1 ? goalRest(s) : L }) }) }
  return { legs, metres: legs.reduce((q, l) => q + l.to - l.from, 0), seconds: best };
}
