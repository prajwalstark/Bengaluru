import * as THREE from 'three';
import { type Line, type MetroSimulation, STEP } from '../../simulation/MetroSimulation';
import { world } from '../WorldData';
import { roadNet } from '../../navigation/RoadNet';
import { Kit, type P2 } from './kit';

type V3 = [number, number, number];
const quad = (out: number[], a: V3, b: V3, c: V3, d: V3) => out.push(...a, ...b, ...c, ...a, ...c, ...d);

/** ground taken by pillars, stairs and stations, so street furniture stays off it */
export const metroGround: { x: number; z: number; r: number }[] = [];

/** Elevated guideway along the mapped alignment, with piers, plus the seven or so elevated stations in the area. */
export function metroStructures(sim: MetroSimulation) {
  const k = new Kit(), done = new Set<Line>(), deck: number[] = [], rail: number[] = [];
  for (const a of sim.lines) {
    if (done.has(a)) continue;
    const b = sim.lines.find((l) => l !== a && l.id === a.id && !done.has(l)); done.add(a); if (b) done.add(b);
    let prev: { L: P2; R: P2; y: number; t: P2[] } | null = null, run = 0;
    for (let i = 0; i < a.y.length; i++) {
      const p = sim.at(a, i * STEP), g = world.h(p.x, p.z);
      const q = b ? sim.nearest(b, p.x, p.z) : null, near = q && q.d < 14 ? q : null;
      if (p.tunnel || p.y < g - 0.5) { prev = null; continue }
      const nx = -p.dz, nz = p.dx, side = near ? Math.sign((near.x - p.x) * nx + (near.z - p.z) * nz) || 1 : 1, gap = near ? Math.abs((near.x - p.x) * nx + (near.z - p.z) * nz) : 0;
      const L: P2 = [p.x - nx * side * 2.5, p.z - nz * side * 2.5], R: P2 = [p.x + nx * side * (gap + 2.5), p.z + nz * side * (gap + 2.5)], y = p.y - 1.05;
      const t: P2[] = []; for (const o of [0, gap]) for (const r of [-0.72, 0.72]) t.push([p.x + nx * side * (o + r), p.z + nz * side * (o + r)]);
      if (prev) {
        const f = (A: P2, B: P2, C: P2, D: P2, y0: number, y1: number, out = deck) => { const v = (q: P2, h: number): V3 => [q[0], h, q[1]]; side > 0 ? quad(out, v(A, y0), v(B, y0), v(C, y1), v(D, y1)) : quad(out, v(D, y1), v(C, y1), v(B, y0), v(A, y0)) };
        const mix = (a: P2, b: P2, u: number): P2 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], P = prev;
        f(P.L, P.R, R, L, P.y, y); // top
        const wall = (e0: P2, e1: P2, lo0: number, hi0: number, lo1: number, hi1: number, flip: boolean) => { const v: V3[] = [[e0[0], P.y + lo0, e0[1]], [e1[0], y + lo1, e1[1]], [e1[0], y + hi1, e1[1]], [e0[0], P.y + hi0, e0[1]]]; quad(deck, v[0], v[1], v[2], v[3]); quad(deck, v[3], v[2], v[1], v[0]); void flip };
        wall(P.L, L, -0.5, 1.1, -0.5, 1.1, false); wall(P.R, R, -0.5, 1.1, -0.5, 1.1, true);
        // box girder underneath
        const l0 = mix(P.L, P.R, 0.28), r0 = mix(P.L, P.R, 0.72), l1 = mix(L, R, 0.28), r1 = mix(L, R, 0.72), v = (q: P2, h: number): V3 => [q[0], h, q[1]];
        for (const [A, B, C, D] of [[v(P.L, P.y - 0.5), v(L, y - 0.5), v(l1, y - 2), v(l0, P.y - 2)], [v(l0, P.y - 2), v(l1, y - 2), v(r1, y - 2), v(r0, P.y - 2)], [v(r0, P.y - 2), v(r1, y - 2), v(R, y - 0.5), v(P.R, P.y - 0.5)]] as V3[][]) { quad(deck, A, B, C, D); quad(deck, D, C, B, A) }
        for (let j = 0; j < t.length; j += 1) { const w = 0.05, A = P.t[j], B = t[j], h = 0.18; if (!A) continue; quad(rail, [A[0] - nx * w, P.y + h, A[1] - nz * w], [A[0] + nx * w, P.y + h, A[1] + nz * w], [B[0] + nx * w, y + h, B[1] + nz * w], [B[0] - nx * w, y + h, B[1] - nz * w]) }
      }
      prev = { L, R, y, t }; run += STEP;
      if (run >= 28) {
        const mx = (L[0] + R[0]) / 2, mz = (L[1] + R[1]) / 2, ry = Math.atan2(p.dx, p.dz), net = roadNet();
        // stand the pier in the median: slide it across the deck to the spot furthest from any lane
        let o = 0, best = -1e9; for (let c = -9; c <= 9; c += 0.5) { const q = Math.min(1.6, net.kerbDistance(mx + nx * c, mz + nz * c) - 0.95) - Math.abs(c) * 0.06; if (q > best) { best = q; o = c } }
        const clear = net.kerbDistance(mx + nx * o, mz + nz * o); if (clear < 0.7 && run < 52) continue; // look for a better spot further along
        run = 0; const cx = mx + nx * o, cz = mz + nz * o, gy = world.h(cx, cz), h = y - 2.1 - gy, thin = clear < 0.95 ? Math.max(0.55, clear) : 0.9;
        if (h > 1.5) { metroGround.push({ x: cx, z: cz, r: thin + 0.2 }); k.cyl('concrete', cx, gy - 0.5, cz, thin + 0.05, thin, h - 0.6, 14); k.box('concrete', mx + (nx * o) / 2, gy + h - 1.3, mz + (nz * o) / 2, Math.min(7, gap + 3) + Math.abs(o), 1.3, 1.9, ry) }
      }
    }
    for (const s of a.stops) if (!sim.at(a, s.s).tunnel) station(k, sim, a, b, s.s, s.st.name);
  }
  const add = (m: 'concrete' | 'steel', a: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); k.add(m, g) };
  add('concrete', deck); add('steel', rail);
  return k.build('metro');
}

function station(k: Kit, sim: MetroSimulation, a: Line, b: Line | undefined, s: number, name: string) {
  const p = sim.at(a, s), q = b ? sim.nearest(b, p.x, p.z) : { x: p.x, z: p.z }, cx = (p.x + q.x) / 2, cz = (p.z + q.z) / 2, ry = Math.atan2(p.dx, p.dz), Y = p.y - 1.05, len = 136;
  const at = (across: number, along: number): P2 => [cx + p.dz * across + p.dx * along, cz - p.dx * across + p.dz * along];
  const box = (m: Parameters<Kit['box']>[0], ac: number, al: number, y: number, w: number, h: number, d: number) => { const c = at(ac, al); k.box(m, c[0], y, c[1], w, h, d, ry) };
  const band = a.id === 'purple' ? 'white' : 'glassStation';
  for (let al = -64; al <= 64; al += 8) metroGround.push({ x: at(0, al)[0], z: at(0, al)[1], r: 14 });
  for (const o of [-1, 1]) {
    box('paving', o * 6.4, 0, Y - 0.2, 4.6, 1.25, len); box('concrete', o * 6.4, 0, Y - 1.4, 4.7, 1.2, len);
    box('white', o * 8.9, 0, Y - 1.2, 0.25, 3.6, len); box('glassClear', o * 8.9, 0, Y + 2.4, 0.08, 1.4, len);
    for (let z = -len / 2 + 4; z < len / 2; z += 11) { box('steel', o * 8.6, z, Y + 1, 0.3, 4.6, 0.3); let off = 0, bq = -1e9; for (let c = -4; c <= 5; c += 0.5) { const q = at(o * (7.4 + c), z), v = Math.min(1, roadNet().kerbDistance(q[0], q[1]) - 0.55) - Math.abs(c) * 0.05; if (v > bq) { bq = v; off = c } } const g = at(o * (7.4 + off), z), gy = world.h(g[0], g[1]); if (off) box('concrete', o * (7.4 + off / 2), z, Y - 2.2, 1.2 + Math.abs(off), 0.9, 1); k.cyl('concrete', g[0], gy - 0.5, g[1], 0.55, 0.55, Y - 1.4 - gy + 0.5, 10) }
    // covered stairs down to the footpath
    const st = at(o * 11.4, 20), gy = world.h(st[0], st[1]), top = Y - 4.6 - gy, n = 14;
    for (let i = 0; i < n; i++) box('concrete', o * 11.4, 6 + i * 1.05, gy - 0.3, 3, Math.max(0.3, (top * (n - i)) / n + 0.3), 1.05);
    box('steel', o * 11.4, 13.5, Y - 1.3, 3.4, 0.15, 17); box(band, o * 9.9, 0, Y - 4.6, 0.3, 3.2, 44);
    for (const al of [-30, 30]) { const c = at(o * 10.1, al * 0.3); k.sign(name.replace(/ Station.*$/, '').toUpperCase(), c[0], Y - 2.4, c[1], 1.5, ry + (o * Math.PI) / 2, '#ffffff', a.id === 'purple' ? '#5b2a86' : '#1b7a3d', '700 100px Arial, sans-serif'); if (al < 0) break }
  }
  box('paving', 0, 0, Y - 5, 19.6, 0.4, 44); // concourse slab
  // arched canopy, open along the middle
  const seg = 9, pos: number[] = [], W = 10.4;
  const pt = (i: number, z: number): V3 => { const u = (i / seg) * 2 - 1, c = at(u * W, z); return [c[0], Y + 5.4 + 3 * (1 - u * u), c[1]] };
  for (let i = 0; i < seg; i++) { const v = [pt(i, -len / 2), pt(i + 1, -len / 2), pt(i + 1, len / 2), pt(i, len / 2)] as const; quad(pos, v[0], v[1], v[2], v[3]); const d = v.map((c) => [c[0], c[1] - 0.12, c[2]] as V3); quad(pos, d[3], d[2], d[1], d[0]) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  // make sure the upper skin faces the sky
  if ((g.attributes.normal as THREE.BufferAttribute).getY(0) < 0) { const arr = g.attributes.position.array as Float32Array; for (let i = 0; i < arr.length; i += 9) for (let c = 0; c < 3; c++) { const t = arr[i + c]; arr[i + c] = arr[i + 6 + c]; arr[i + 6 + c] = t } g.computeVertexNormals() }
  k.add('roofMetal', g);
}
