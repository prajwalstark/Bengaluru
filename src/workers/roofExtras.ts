import { B } from '../world/materialsIds';
import type { BuildingMesh } from './meshBuilder';

export interface House { P: Float32Array; a: number; b: number; wall: Uint8Array; type: number; floor: number; h: number; roofY: number; main: boolean; area: number; units: number[] }

/**
 * The untidy layer of a Bengaluru building, by rule and not surveyed: larger boards on the upper floors, drain pipes, dishes,
 * reinforcement bars left standing for the next storey, washing lines, a sheet-roofed shed on the terrace, a hoarding or a phone mast.
 * It goes into its own mesh, so the Blender version of the film stays as it was made.
 */
export function roofExtras(g: BuildingMesh, o: House, taken: number[], rnd: () => number, inRing: (x: number, z: number, P: Float32Array, a: number, b: number) => boolean) {
  const { P, a, b, wall, type, floor, h, roofY, main } = o, home = type === B.House || type === B.Apartment, shops = main && type >= 1, storeys = Math.max(1, Math.floor(h / 3.15 + 0.5)), fh = h / storeys;
  if (!(home || type === B.Commercial || type === B.Education || type === B.Office || type === B.Medical) || h < 3 || h > 45) return;
  const quad = (p: number[][], n: number[], uv: number[][], L: number, both = false) => { const k = g.count; p.forEach((q, i) => g.v(q[0], q[1], q[2], n[0], n[1], n[2], uv[i][0], uv[i][1], L)); g.tri(k, k + 1, k + 2); g.tri(k, k + 2, k + 3); if (both) { const m = g.count; p.forEach((q, i) => g.v(q[0], q[1], q[2], -n[0], -n[1], -n[2], uv[i][0], uv[i][1], 0)); g.tri(m, m + 2, m + 1); g.tri(m, m + 3, m + 2) } };
  /** thin upright with three sides and no ends: nobody can tell it from a round one */
  const rod = (x: number, z: number, r: number, y0: number, y1: number) => { const c = [0.5, 2.6, 4.7].map((t) => [x + Math.cos(t) * r * 1.25, z + Math.sin(t) * r * 1.25]); for (let i = 0; i < 3; i++) g.wall(c[i][0], c[i][1], c[(i + 1) % 3][0], c[(i + 1) % 3][1], y0, y1, y0) };
  const seedOf = (t: number, f: () => void, s = Math.floor(rnd() * 256)) => { const k = g.seed; g.seed = s; g.type = t; f(); g.seed = k };
  let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9, best = -1, bl = 0;
  for (let k = a; k < b; k++) {
    const q = k + 1 === b ? a : k + 1, ax = P[k * 2], az = P[k * 2 + 1], dx = P[q * 2] - ax, dz = P[q * 2 + 1] - az, L = Math.hypot(dx, dz); bx0 = Math.min(bx0, ax); bx1 = Math.max(bx1, ax); bz0 = Math.min(bz0, az); bz1 = Math.max(bz1, az);
    if (L < 2.4) continue; const ux = dx / L, uz = dz / L, nx = uz, nz = -ux, street = wall[k] & 1, shop = wall[k] & 2, at = (s: number, d: number): [number, number] => [ax + ux * s + nx * d, az + uz * s + nz * d];
    if ((shop || street) && L > bl) { bl = L; best = k }
    // rain-water and waste pipes run down the corners
    if (h < 30 && rnd() < (street ? 0.45 : 0.6)) { const s = rnd() < 0.5 ? 0.3 : L - 0.3, p = at(s, 0.09); g.type = rnd() < 0.7 ? B.TankWhite : B.Trim; rod(p[0], p[1], 0.055, floor, roofY + 0.3); if (rnd() < 0.5) { const p2 = at(s + (s < 1 ? 0.22 : -0.22), 0.08); rod(p2[0], p2[1], 0.04, floor, roofY) } }
    if (street && rnd() < 0.4) { const p = at(0.7, 0.1); g.type = B.Metal; g.box(p[0], p[1], ux, uz, 0.2, 0.1, floor + 1.2, floor + 1.75, floor + 1.2, true) } // electricity meter
    if (!(shops && shop)) continue;
    // boards of offices, clinics and tuition centres on the floors above the shops
    for (let f = 1; f < Math.min(storeys, 5); f++) {
      if (type === B.Commercial && h > 14 && f > 2) break; let s = 0.35 + rnd() * 1.2;
      while (s < L - 2.6) { const w = Math.min(L - s - 0.3, 2.6 + rnd() * 2.6), t = w * (0.25 + rnd() * 0.05); if (rnd() < (f === 1 ? 0.62 : 0.4) && !o.units.some((v, i) => i % 3 === 0 && v === k && o.units[i + 1] === f && o.units[i + 2] > s - 0.55 && o.units[i + 2] < s + w + 0.55)) { const y0 = floor + f * fh - 0.1 + rnd() * 0.25, y1 = y0 + t, m = at(s + w / 2, 0.09), p = at(s, 0.185), q2 = at(s + w, 0.185); g.type = B.Metal; g.box(m[0], m[1], ux, uz, w / 2 + 0.03, 0.09, y0 - 0.03, y1 + 0.03, y0, true); seedOf(B.Board, () => quad([[p[0], y0, p[1]], [p[0], y1, p[1]], [q2[0], y1, q2[1]], [q2[0], y0, q2[1]]], [nx, 0, nz], [[0.02, 0.01], [0.02, 0.94], [3.18, 0.94], [3.18, 0.01]], 3.2)) } s += w + 0.4 + rnd() * 2.5 }
    }
  }
  if (o.area < 28 || h > 26) return;
  const q0 = best < 0 ? a : best, q1 = q0 + 1 === b ? a : q0 + 1, l = Math.hypot(P[q1 * 2] - P[q0 * 2], P[q1 * 2 + 1] - P[q0 * 2 + 1]) || 1, ux = (P[q1 * 2] - P[q0 * 2]) / l, uz = (P[q1 * 2 + 1] - P[q0 * 2 + 1]) / l, nx = uz, nz = -ux;
  const inside = (x: number, z: number) => inRing(x, z, P, a, b);
  const spot = (hu: number, hv: number): [number, number] | null => { const r = Math.hypot(hu, hv); for (let t = 0; t < 8; t++) { const x = bx0 + rnd() * (bx1 - bx0), z = bz0 + rnd() * (bz1 - bz0); let ok = true; for (let i = 0; i < taken.length && ok; i += 3) ok = Math.hypot(taken[i] - x, taken[i + 1] - z) > taken[i + 2] + r * 0.8; if (ok && [[1, 1], [-1, 1], [1, -1], [-1, -1]].every(([i, j]) => inside(x + ux * hu * i - uz * hv * j, z + uz * hu * i + ux * hv * j))) { taken.push(x, z, r * 0.8); return [x, z] } } return null };
  const post = (x: number, z: number, y0: number, y1: number, r = 0.035, t: number = B.Metal) => { g.type = t; rod(x, z, r, y0, y1) };
  // hoarding over the street, on a steel frame
  if (shops && best >= 0 && bl > 6.5 && h > 5 && h < 17 && rnd() < 0.2) {
    const w = Math.min(bl - 0.8, 5 + rnd() * 4), t = w * 0.5, s = 0.4 + rnd() * (bl - w - 0.8), y0 = roofY + 1.5, at = (p: number, d: number): [number, number] => [P[q0 * 2] + ux * p - nx * d, P[q0 * 2 + 1] + uz * p - nz * d], A = at(s, 0.35), C = at(s + w, 0.35);
    if (inside(...at(s, 2)) && inside(...at(s + w, 2))) {
      seedOf(B.Hoarding, () => quad([[A[0], y0, A[1]], [A[0], y0 + t, A[1]], [C[0], y0 + t, C[1]], [C[0], y0, C[1]]], [nx, 0, nz], [[1, 0], [1, 1], [0, 1], [0, 0]], 1, true));
      for (let i = 0; i <= 3; i++) { const p = at(s + (w * i) / 3, 0.45), q = at(s + (w * i) / 3, 1.9); post(p[0], p[1], roofY, y0 + t, 0.05); const k = 5; for (let j = 0; j < k; j++) { const f = (j + 0.5) / k; g.box(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, nx, nz, 1.45 / k / 2 + 0.03, 0.03, roofY + (y0 + t * 0.6 - roofY) * (1 - (j + 1) / k), roofY + (y0 + t * 0.6 - roofY) * (1 - j / k), roofY) } }
      for (const y of [y0 + 0.05, y0 + t * 0.5, y0 + t - 0.1]) { const m = at(s + w / 2, 0.45); g.type = B.Metal; g.box(m[0], m[1], ux, uz, w / 2, 0.03, y, y + 0.06, y, true) }
    }
  }
  // phone mast
  else if (type !== B.House && h > 9 && o.area > 110 && rnd() < 0.07) {
    const p = spot(1, 1); if (p) { const H = 9 + rnd() * 5; for (const [i, j] of [[-0.55, -0.4], [0.55, -0.4], [0, 0.6]]) post(p[0] + i, p[1] + j, roofY, roofY + H, 0.05); g.type = B.Metal; for (let y = 1; y < H; y += 1.2) g.box(p[0], p[1], 1, 0, 0.6, 0.5, roofY + y, roofY + y + 0.05, roofY + y, true); for (let i = 0; i < 3; i++) { const t = i * 2.094 + 0.4; g.type = B.TankWhite; g.box(p[0] + Math.cos(t) * 0.95, p[1] + Math.sin(t) * 0.95, -Math.sin(t), Math.cos(t), 0.16, 0.07, roofY + H - 2.3, roofY + H - 0.2, roofY, true); g.type = B.Metal; g.box(p[0] + Math.cos(t) * 0.5, p[1] + Math.sin(t) * 0.5, Math.cos(t), Math.sin(t), 0.45, 0.03, roofY + H - 1.3, roofY + H - 1.24, roofY, true) } g.type = B.TankWhite; g.box(p[0] + 1.3, p[1], 1, 0, 0.4, 0.35, roofY, roofY + 1.5, roofY) }
  }
  if (home || type === B.Commercial) {
    // columns left ready for another storey
    if (h < 14 && rnd() < 0.3) for (let k = a; k < b; k++) { if (rnd() < 0.25) continue; const x = P[k * 2], z = P[k * 2 + 1], cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2, d = Math.hypot(cx - x, cz - z) || 1, X = x + ((cx - x) / d) * 0.4, Z = z + ((cz - z) / d) * 0.4; if (!inside(X, Z)) continue; g.type = B.Trim; g.box(X, Z, ux, uz, 0.16, 0.16, roofY, roofY + 1.15, roofY); const H = 1.7 + rnd() * 0.6; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) post(X + i * 0.1, Z + j * 0.1, roofY + 1.1, roofY + H, 0.012, B.Rust) }
    // shed of painted steel sheet on thin posts
    if (o.area > 60 && h < 16 && rnd() < 0.3) {
      const hu = 1.8 + rnd() * 1.6, hv = 1.5 + rnd() * 1.1, p = spot(hu, hv); if (p) { const y = roofY + 2.15, c = (i: number, j: number, Y: number): number[] => [p[0] + ux * hu * i - uz * hv * j, Y, p[1] + uz * hu * i + ux * hv * j]; for (const [i, j] of [[-0.94, -0.94], [0.94, -0.94], [0.94, 0.94], [-0.94, 0.94]]) { const q = c(i, j, 0); post(q[0], q[2], roofY, y + (j < 0 ? 0.5 : 0), 0.04) } const Y = [y + 0.52, y + 0.02], m = 1 / Math.hypot(1, 0.5 / (2 * hv)), s = (0.25 / hv) * m; seedOf(B.Sheet, () => { const k = [c(-1.06, -1.1, Y[0]), c(-1.06, 1.1, Y[1]), c(1.06, 1.1, Y[1]), c(1.06, -1.1, Y[0])]; quad(k, [-uz * s, m, ux * s], [[0, 0], [0, 1], [hu * 2, 1], [hu * 2, 0]], 1, true) }) }
    }
    // washing line
    if (home && rnd() < 0.4) {
      const w = 1.6 + rnd() * 1.4, p = spot(w, 0.3); if (p) { const y = roofY + 1.75, X = (s: number) => p[0] + ux * s, Z = (s: number) => p[1] + uz * s; post(X(-w), Z(-w), roofY, y + 0.05, 0.025); post(X(w), Z(w), roofY, y + 0.05, 0.025); g.type = B.Metal; g.box(p[0], p[1], ux, uz, w, 0.006, y, y + 0.012, y); let s = -w + 0.15; while (s < w - 0.5) { const c = 0.35 + rnd() * 0.65, d = 0.5 + rnd() * 0.85; if (rnd() < 0.8) seedOf(B.Cloth, () => quad([[X(s), y - d, Z(s)], [X(s), y, Z(s)], [X(s + c), y, Z(s + c)], [X(s + c), y - d, Z(s + c)]], [nx, 0, nz], [[0, 0], [0, d], [c, d], [c, 0]], 1, true)); s += c + 0.06 } }
    }
  }
  // satellite dishes look south-east to the satellites over the equator
  const dishes = home ? (rnd() < 0.55 ? 1 : 0) + (type === B.Apartment && rnd() < 0.6 ? 2 : 0) : rnd() < 0.25 ? 1 : 0;
  for (let i = 0; i < dishes; i++) { const p = spot(0.4, 0.4); if (!p) continue; const y = roofY + 0.95, t = 0.35 + (rnd() - 0.5) * 0.3, n = [Math.sin(t) * 0.62, 0.78, Math.cos(t) * 0.62], e = [Math.cos(t), 0, -Math.sin(t)], f = [n[1] * e[2], n[2] * e[0] - n[0] * e[2], -n[1] * e[0]], R = 0.4, N = 10; post(p[0], p[1], roofY, y, 0.03); g.type = B.TankWhite; for (const q of [1, -1]) { const k = g.count; g.v(p[0] - n[0] * 0.1, y - n[1] * 0.1, p[1] - n[2] * 0.1, n[0] * q, n[1] * q, n[2] * q); for (let j = 0; j <= N; j++) { const A = (j / N) * Math.PI * 2, c = Math.cos(A) * R, s = Math.sin(A) * R; g.v(p[0] + e[0] * c + f[0] * s, y + e[1] * c + f[1] * s, p[1] + e[2] * c + f[2] * s, n[0] * q, n[1] * q, n[2] * q); if (j) { if (q > 0) g.tri(k, k + j, k + j + 1); else g.tri(k, k + j + 1, k + j) } } } g.type = B.Metal; g.box(p[0] + n[0] * 0.42, p[1] + n[2] * 0.42, 1, 0, 0.045, 0.045, y + n[1] * 0.42 - 0.05, y + n[1] * 0.42 + 0.05, y, true) }
  // a pipe across the roof from the tank, and pots with plants
  if (taken.length > 2 && rnd() < 0.6) { const x = taken[0], z = taken[1], q = [P[q0 * 2] - nx * 0.25, P[q0 * 2 + 1] - nz * 0.25], d = Math.hypot(q[0] - x, q[1] - z); if (d > 1 && d < 16) { g.type = B.TankWhite; g.box((x + q[0]) / 2, (z + q[1]) / 2, (q[0] - x) / d, (q[1] - z) / d, d / 2, 0.035, roofY + 0.08, roofY + 0.15, roofY) } }
  if (type === B.House && rnd() < 0.35 && best >= 0) for (let i = 0, n = 3 + Math.floor(rnd() * 5); i < n; i++) { const s = 0.5 + rnd() * (l - 1), x = P[q0 * 2] + ux * s - nx * 0.45, z = P[q0 * 2 + 1] + uz * s - nz * 0.45; if (!inside(x, z)) continue; const y = roofY + 0.28; g.type = B.Rust; g.cyl(x, z, 0.13, roofY, y, 6, 0.17); g.type = B.Leaf; g.dome(x, z, 0.24 + rnd() * 0.12, y, 1.5, 6, 3) }
}
