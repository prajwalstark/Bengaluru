import * as THREE from 'three';
import { world } from '../WorldData';
import { inset, Kit, type Mat, type P2 } from './kit';

/** the square of the main shrine and the long terrace in front of it, both from the outline in OpenStreetMap */
const HALL: P2[] = [[855, -1903.8], [906.5, -1903.8], [906.5, -1952.3], [855, -1952.3]];
const TERRACE: P2[] = [[861.4, -1952.3], [899.3, -1952.3], [896, -2045.3], [855.7, -2043.7]];
const GATE = 875.9;

/** things placed relative to a point, turned by ry: x along the long face, z out of the front */
function placer(k: Kit, x: number, z: number, ry: number) {
  const c = Math.cos(ry), n = Math.sin(ry), at = (a: number, b: number): P2 => [x + a * c + b * n, z - a * n + b * c];
  return {
    at,
    box: (m: Mat, a: number, b: number, y: number, w: number, h: number, d: number) => { const p = at(a, b); k.box(m, p[0], y, p[1], w, h, d, ry) },
    cyl: (m: Mat, a: number, b: number, y: number, r0: number, r1: number, h: number, seg = 8) => { const p = at(a, b); k.cyl(m, p[0], y, p[1], r0, r1, h, seg) },
    dome: (m: Mat, a: number, b: number, y: number, r: number, q = 1, seg = 10) => { const p = at(a, b); k.dome(m, p[0], y, p[1], r, q, seg) },
    /** barrel roof; `across` turns it so that its round end looks out of the front */
    vault: (m: Mat, a: number, b: number, y: number, r: number, len: number, across = false, q = 1) => { const p = at(a, b); k.vault(m, p[0], y, p[1], r, len, ry + (across ? Math.PI / 2 : 0), q) },
    ball: (m: Mat, a: number, b: number, y: number, r: number) => { const p = at(a, b); k.add(m, new THREE.SphereGeometry(r, 8, 6), p[0], y, p[1]) },
    ring: (m: Mat, a: number, b: number, y: number, r: number, t: number, out = 0) => { const p = at(a, b + out); k.add(m, new THREE.TorusGeometry(r, t, 5, 14, Math.PI * 1.25), p[0], y, p[1], ry, 0, -Math.PI * 0.125) },
  };
}

/** water-pot finial */
const kalasha = (p: ReturnType<typeof placer>, a: number, b: number, y: number, s: number) => { p.cyl('gold', a, b, y, s * 0.35, s * 0.2, s * 0.35, 8); p.ball('gold', a, b, y + s * 0.75, s * 0.42); p.cyl('gold', a, b, y + s * 1.05, s * 0.16, s * 0.28, s * 0.25, 8); p.cyl('gold', a, b, y + s * 1.3, s * 0.2, 0.01, s * 0.9, 8) };

/**
 * A southern gate tower: storeys that shrink towards the top, each with pilasters, a rounded eave and a parapet of little
 * shrines (domed at the corners, barrel-roofed between them), under one large barrel roof with a row of pots.
 */
export function tower(k: Kit, x: number, y: number, z: number, w: number, d: number, h: number, tiers: number, ry: number, o: { taperD?: number; pots?: number } = {}) {
  const p = placer(k, x, z, ry), M: Mat = 'carved', hs = Array.from({ length: tiers }, (_, i) => 1.14 - (0.28 * i) / Math.max(1, tiers - 1)), sum = hs.reduce((a, b) => a + b, 0); let y0 = y;
  const W = (i: number) => w * (1 - 0.40 * (i / tiers)), D = (i: number) => d * (1 - (o.taperD ?? 0.52) * (i / tiers));
  for (let i = 0; i < tiers; i++) {
    const th = (h * hs[i]) / sum, a = W(i), b = D(i), a1 = W(i + 1), b1 = D(i + 1), eave = y0 + th * 0.56;
    p.box(M, 0, 0, y0, a * 0.93, th * 0.58, b * 0.92); p.box(M, 0, 0, eave, a, th * 0.09, b); p.box(M, 0, 0, eave + th * 0.09, a1 * 0.98, th * 0.36, b1 * 0.98);
    // corner and middle shrines are large enough to shape the outline from far away
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const r = Math.min(a, b) * 0.085; p.box(M, u * (a / 2 - r), v * (b / 2 - r), eave + th * 0.09, r * 1.8, th * 0.16, r * 1.8); p.dome(M, u * (a / 2 - r), v * (b / 2 - r), eave + th * 0.25, r * 1.08, 1.15, 8) }
    for (const v of [-1, 1]) { p.box(M, 0, v * (b / 2 - b * 0.07), eave + th * 0.09, a * 0.3, th * 0.18, b * 0.14); p.vault(M, 0, v * (b / 2 - b * 0.07), eave + th * 0.27, b * 0.085, a * 0.31, false, 1.2) }
    const y1 = y0;
    k.close(() => {
      p.box(M, 0, 0, y1, a * 0.99, th * 0.05, b * 0.98); p.box(M, 0, 0, eave - th * 0.06, a * 0.965, th * 0.06, b * 0.955);
      for (const v of [-1, 1]) {
        const f = (v * b * 0.92) / 2, n = Math.max(6, Math.round(a / 1.05)) & ~1;
        // rounded eave with horseshoe arches on it
        p.vault(M, 0, v * (b / 2), eave + th * 0.01, th * 0.06, a * 1.01, false, 1.2);
        for (let q = 0; q <= n; q++) { const s = ((q / n) * 2 - 1) * a * 0.45; if (Math.abs(s) < a * 0.07) continue; p.box(M, s, f, y1 + th * 0.05, a * 0.028, th * 0.44, 0.24); p.box(M, s, f, y1 + th * 0.42, a * 0.045, th * 0.05, 0.36); if (q < n && q % 2 === 0 && Math.abs(s + a * 0.45 / n) > a * 0.1) { const c = s + (a * 0.9) / n / 2; /* figures in the niches */ p.cyl(M, c, f + v * 0.1, y1 + th * 0.06, th * 0.045, th * 0.055, th * 0.2, 6); p.ball(M, c, f + v * 0.1, y1 + th * 0.31, th * 0.045); p.cyl(M, c, f + v * 0.1, y1 + th * 0.33, th * 0.035, 0.01, th * 0.07, 6) } }
        p.box('skin', 0, f, y1 + th * 0.06, a * 0.075, th * 0.38, 0.12); for (const u of [-1, 1]) p.box(M, u * a * 0.052, f, y1 + th * 0.05, a * 0.022, th * 0.42, 0.4); p.box(M, 0, f, y1 + th * 0.45, a * 0.15, th * 0.05, 0.5);
        for (const u of [-0.245, 0.245, -0.36, 0.36]) { const r = a * (Math.abs(u) > 0.3 ? 0.026 : 0.042), g = v * (b / 2 - b * 0.06); p.box(M, u * a, g, eave + th * 0.09, r * 1.9, th * 0.14, b * 0.12); p.vault(M, u * a, g, eave + th * 0.23, r, b * 0.13, true, 1.35); p.ball(M, u * a, g, eave + th * 0.23 + r * 1.45, r * 0.24) }
        for (let q = -3; q <= 3; q++) p.ball(M, (q / 3) * a * 0.43, v * (b / 2 + th * 0.055), eave + th * 0.05, th * 0.034);
      }
      for (const u of [-1, 1]) { const g = (u * a * 0.93) / 2; for (let q = 0; q <= 3; q++) p.box(M, g, (q / 1.5 - 1) * b * 0.42, y1 + th * 0.05, 0.24, th * 0.44, b * 0.05); p.vault(M, u * (a / 2), 0, eave + th * 0.01, th * 0.06, b * 1.01, true, 1.2); p.box(M, u * (a / 2 - a * 0.04), 0, eave + th * 0.09, a * 0.07, th * 0.17, b * 0.34); p.vault(M, u * (a / 2 - a * 0.04), 0, eave + th * 0.26, a * 0.036, b * 0.35, true, 1.3) }
    }); y0 += th;
  }
  // the barrel roof: neck, drum, horseshoe ends, pots along the ridge
  const a = W(tiers) * 0.94, r = D(tiers) * 0.52, n = o.pots ?? 7; p.box(M, 0, 0, y0 - 0.1, a * 0.9, r * 0.55, r * 1.7); p.box(M, 0, 0, y0 + r * 0.4, a * 0.98, r * 0.18, r * 2.05); p.vault(M, 0, 0, y0 + r * 0.55, r, a, false, 1.25);
  k.close(() => { const e = placer(k, x, z, ry + Math.PI / 2); for (const u of [-1, 1]) { e.ring(M, 0, (u * a) / 2, y0 + r * 1.0, r * 0.86, r * 0.17); e.ring(M, 0, (u * a) / 2, y0 + r * 1.0, r * 0.5, r * 0.09); e.dome(M, 0, (u * a) / 2, y0 + r * 1.95, r * 0.24, 1.6, 8) } for (let q = 0; q <= 8; q++) p.box(M, ((q / 8) * 2 - 1) * a * 0.44, 0, y0 + r * 0.56, a * 0.02, r * 0.5, r * 2.02) });
  for (let q = 0; q < n; q++) kalasha(p, (n > 1 ? (q / (n - 1)) * 2 - 1 : 0) * a * 0.4, 0, y0 + r * 1.76, r * 0.42);
}

/** a long flight of steps going down along (dx, dz) from height y until it meets the ground */
function flight(k: Kit, x: number, z: number, dx: number, dz: number, w: number, y: number, floor?: number) {
  const ry = Math.atan2(dx, dz); let top = y, i = 0;
  for (; i < 80; i++) { const X = x + dx * (0.17 + i * 0.34), Z = z + dz * (0.17 + i * 0.34), g = floor ?? world.h(X, Z); if (top <= g + 0.1) break; k.box('temple', X, g - 0.5, Z, w, top - g + 0.5, 0.35, ry); top -= 0.165 } return i * 0.34;
}

/** stone pillar with base, shaft and bracket */
const pillar = (k: Kit, x: number, z: number, y: number, h: number, w: number, m: Mat = 'temple') => { k.box(m, x, y, z, w, h, w); k.close(() => { k.box(m, x, y, z, w * 1.45, h * 0.1, w * 1.45); k.box(m, x, y + h * 0.42, z, w * 1.2, h * 0.08, w * 1.2); k.box(m, x, y + h * 0.84, z, w * 1.35, h * 0.06, w * 1.35); k.box(m, x, y + h * 0.9, z, w * 1.8, h * 0.1, w * 1.8) }) };

/**
 * Hare Krishna Hill. Layout after drone footage of the temple: a pillared stone storey, five sloping bands of blue glass under a
 * red roof with a gilded pot, a white gate tower in the middle of every side, and a terrace with two small shrines leading
 * north to the entrance tower above the garden. Outlines are mapped; heights and ornament are by eye.
 */
export function iskcon() {
  const k = new Kit(), cx = 880.75, cz = -1928.05, g = [...HALL, ...TERRACE].map(([x, z]) => world.h(x, z)), F = Math.max(...HALL.map(([x, z]) => world.h(x, z))) + 0.5, lo = Math.min(...g) - 1.5, T = Math.min(F - 2, Math.max(world.h(861, -1985), world.h(898, -1985), world.h(880, -1985)) + 0.7);
  // ---- main shrine: plinth, pillared storey
  k.walls('temple', HALL, lo, F); k.slab('paving', HALL, F); k.walls('temple', inset(HALL, -0.35), F - 0.5, F + 0.02); k.slab('temple', inset(HALL, -0.35), F + 0.02, [HALL]);
  const S = 7.4, base = inset(HALL, 3.4), top = F + S; k.walls('cobalt', inset(HALL, 4.6), F, top - 0.9); k.walls('temple', inset(HALL, 4.4), F, F + 0.9); k.walls('temple', base, top - 1, top); k.slab('temple', base, top - 1, [], true);
  // the pillars stand in pairs, leaving the middle to the doors under the towers
  const hx = 25.75 - 3.9, hz = 24.25 - 3.9;
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) { const t = (i / 6) * 2 - 1; if (Math.abs(t) > 0.2) { pillar(k, cx + t * hx, cz + s * hz, F, S - 1, i % 6 ? 1.15 : 1.7); if (i % 6) pillar(k, cx + s * hx, cz + t * hz, F, S - 1, 1.15) } }
  k.walls('temple', inset(HALL, 2.2), top, top + 0.55); k.slab('temple', inset(HALL, 2.2), top + 0.55); k.slab('temple', inset(HALL, 2.2), top, [], true); k.close(() => { k.walls('temple', inset(HALL, 2.75), top - 0.45, top); k.slab('temple', inset(HALL, 2.75), top - 0.45, [], true); for (let i = 0; i < 26; i++) for (const s of [-1, 1]) { const t = (i / 25) * 2 - 1; k.box('temple', cx + t * 22.4, top - 0.95, cz + s * 21.2, 0.32, 0.5, 0.9); k.box('temple', cx + s * 22.7, top - 0.95, cz + t * 20.9, 0.9, 0.5, 0.32) } });
  // ---- blue glass in five sloping bands, each a step back from the one below
  let y = top + 0.55, i0 = 3.2; for (let i = 0; i < 5; i++) { k.loft('cobalt', inset(HALL, i0), y, inset(HALL, i0 + 1.35), y + 2.45); y += 2.45; k.walls('white', inset(HALL, i0 + 1.05), y - 0.05, y + 0.42); k.slab('white', inset(HALL, i0 + 1.05), y + 0.42, [inset(HALL, i0 + 2.4)]); k.slab('white', inset(HALL, i0 + 1.05), y - 0.05, [], true); y += 0.42; i0 += 1.75 }
  const crown = inset(HALL, i0 - 0.4); k.walls('redRoof', crown, y, y + 0.9); k.wallsIn('redRoof', inset(HALL, i0 + 1.6), y, y + 0.9); k.slab('redRoof', crown, y + 0.9, [inset(HALL, i0 + 1.6)]); for (const [x, z] of crown) k.box('white', x + Math.sign(cx - x), y + 0.9, z + Math.sign(cz - z), 1.3, 0.9, 1.3);
  k.loft('tile', inset(HALL, i0 + 1.6), y + 0.1, inset(HALL, 20.5), y + 3); k.slab('tile', inset(HALL, 20.5), y + 3);
  k.cyl('white', cx, y + 2.6, cz, 3.7, 3.5, 0.8, 32); k.dome('white', cx, y + 3.4, cz, 3.1, 0.3, 28); const pot = placer(k, cx, cz, 0); k.cyl('gold', cx, y + 4.1, cz, 1.3, 0.8, 0.5, 20); kalasha(pot, 0, 0, y + 4.5, 1.9); k.bar('steel', [cx, y + 7, cz], [cx, y + 11.5, cz], 0.05); k.box('orange', cx + 0.75, y + 10.4, cz, 1.5, 0.95, 0.04);
  // ---- four towers, each above a carved doorway
  for (const [dx, dz] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
    const ry = Math.atan2(dx, dz), off = dx ? 25.75 : 24.25, X = cx + dx * (off - 5.6), Z = cz + dz * (off - 5.6), p = placer(k, X, Z, ry);
    p.box('temple', 0, 2.6, F, 12.6, S + 0.6, 5); p.box('wood', 0, 5.12, F, 3.4, 4.6, 0.1); k.close(() => { for (const u of [-1, 1]) { p.box('temple', u * 2.2, 5.3, F, 0.7, 5.2, 0.9); p.box('temple', u * 5.6, 5.2, F, 0.9, S - 0.4, 0.8); p.cyl('temple', u * 3.7, 6.1, F, 0.4, 0.36, 4.6, 10) } p.box('temple', 0, 5.5, F + 5, 9, 0.7, 2.2); p.box('gold', 0, 5.2, F + 4.65, 3.6, 0.25, 0.2); p.box('gold', 0, 5.18, F, 0.08, 4.6, 0.12) });
    tower(k, X, F + S + 0.55, Z, 13, 9.6, 14.2, 5, ry);
  }
  // ---- terrace: high stone walls, the stair cut into its front
  const cut: P2[] = [[GATE + 2.7, -2044.5], [GATE + 2.7, -2034], [GATE - 2.7, -2034], [GATE - 2.7, -2044.5]], ring: P2[] = [TERRACE[0], TERRACE[1], TERRACE[2], ...cut, TERRACE[3]];
  k.walls('temple', ring, lo, T); k.slab('paving', ring, T); k.box('paving', cx, T - 0.5, -1959.2, 37.4, F - T + 0.5, 13.8);
  flight(k, cx, -1966.1, 0, -1, 9, F, T); flight(k, GATE, -2034, 0, -1, 5.3, T);
  // breast walls along both sides of the terrace
  for (const [a, b] of [[1, 2], [3, 0]]) { const p = TERRACE[a], q = TERRACE[b], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = a === 1 ? -0.3 : 0.3; k.box('temple', (p[0] + q[0]) / 2 + n, T, (p[1] + q[1]) / 2, 0.4, 1.05, L, Math.atan2(q[0] - p[0], q[1] - p[1])) }
  // the upper court is paved in light and dark squares
  k.close(() => { for (let a = 0; a < 7; a++) for (let b = 0; b < 5; b++) if (Math.abs(a - 3) > 0) k.box('marble', 866 + a * 4.9, F, -1963.6 + b * 2.4, 3, 0.02, 1.4) });
  // mouldings and pilasters on the long walls
  const course = (yy: number, t: number, out: number) => { for (const [a, b] of [[1, 2], [3, 0]]) { const p = TERRACE[a], q = TERRACE[b], L = Math.hypot(q[0] - p[0], q[1] - p[1]); k.box('temple', (p[0] + q[0]) / 2, yy, (p[1] + q[1]) / 2, out * 2, t, L + out, Math.atan2(q[0] - p[0], q[1] - p[1])) } for (const [a, b] of [[TERRACE[3][0], GATE - 2.7], [GATE + 2.7, TERRACE[2][0]]]) k.box('temple', (a + b) / 2, yy, -2044.6, b - a, t, out * 2, 0.02) };
  k.close(() => { course(T - 0.5, 0.5, 0.55); course(T - 1.1, 0.3, 0.3); course(T - 4.2, 0.35, 0.35); for (let s = 0; s < 17; s++) for (const e of [[TERRACE[3], TERRACE[0]], [TERRACE[2], TERRACE[1]]]) { const t = (s + 0.5) / 17, x = e[0][0] + (e[1][0] - e[0][0]) * t, z = e[0][1] + (e[1][1] - e[0][1]) * t; k.box('temple', x, world.h(x, z) - 0.4, z, 0.7, T - world.h(x, z), 0.8) } for (const x of [858, 862, 866, 870, 882, 886, 890, 894]) k.box('temple', x, world.h(x, -2045) - 0.4, -2044.8, 0.8, T - world.h(x, -2045), 0.7) });
  // lower wings either side of the garden stair
  for (const [a, b] of [[850.5, 871.5], [880.3, 901]]) { const x = (a + b) / 2, q = Math.min(world.h(a, -2049), world.h(b, -2049)); k.box('temple', x, q - 1, -2047.6, b - a, T - 3.4 - q + 1, 4.4); k.close(() => { k.box('temple', x, T - 3.4, -2049.6, b - a + 0.6, 0.35, 0.7); for (let s = a + 1.2; s < b; s += 3.1) k.box('temple', s, q - 1, -2049.8, 0.6, T - 3.6 - q + 1, 0.5) }) }
  // railings of the stair
  for (const s of [-1, 1]) k.bar('steel', [GATE + s * 2.35, T + 0.95, -2034], [GATE + s * 2.35, world.h(GATE, -2050) + 0.95, -2050], 0.04);
  // ---- entrance tower over the head of the stair
  for (const s of [-1, 1]) { k.box('temple', GATE + s * 5.95, T, -2038.6, 6.4, 5.6, 9.4); for (const z of [-2043.4, -2033.8]) for (const x of [3.3, 5.2, 7.2, 8.7]) k.close(() => k.box('temple', GATE + s * x, T, z, 0.6, 5.2, 0.5)) } k.box('temple', GATE, T + 4.6, -2038.6, 5.6, 1, 9.4); k.box('temple', GATE, T + 5.6, -2038.6, 19.4, 0.6, 10.6); k.box('duct', GATE, T + 3.5, -2043.6, 5.4, 1.1, 0.16);
  tower(k, GATE, T + 6.2, -2038.6, 16.5, 9.2, 13.8, 5, Math.PI, { pots: 9 });
  // ---- pillared galleries along both edges of the terrace, and the two flat-roofed halls
  for (const s of [-1, 1]) {
    const X = (z: number) => { const t = (z + 2045) / 93; return s < 0 ? 855.7 + 5.7 * t + 2.6 : 896 + 3.3 * t - 2.6 }, a = -2042.5, b = -2004; const n = 9; for (let i = 0; i <= n; i++) { const z = a + ((b - a) * i) / n; for (const o of [-1.7, 1.7]) pillar(k, X(z) + o, z, T, 3.4, 0.5) }
    const m = (a + b) / 2; k.box('white', X(m), T + 3.4, m, 5.2, 0.45, b - a + 1.6, s < 0 ? 0.061 : 0.035); k.close(() => { for (let i = 0; i <= 16; i++) { const z = a + ((b - a) * i) / 16; k.dome('white', X(z) + s * 2.4, T + 3.85, z, 0.32, 1.3, 6) } });
    const xh = s < 0 ? 866.4 : 891.6; k.box('whitePanel', xh, T, -1990.5, 8.4, 5.4, 22); k.box('white', xh, T + 5.4, -1990.5, 9, 0.35, 22.6); k.close(() => { for (let z = -1999; z < -1981; z += 4.4) k.box('cobalt', xh - s * 4.22, T + 1.1, z, 0.08, 2.6, 2.6); k.box('steel', xh, T + 5.75, -1994, 2.4, 1.3, 1.6); k.cyl('white', xh, T + 5.75, -1986, 0.9, 0.9, 1.4, 14) });
  }
  // ---- the way to the shrine: roofed mandapa, two small shrines, gilded flag staff
  for (const x of [875.6, 881.3]) for (let i = 0; i < 5; i++) pillar(k, x, -2021 + i * 4, T, 3.6, 0.55); k.box('temple', 878.45, T + 3.6, -2013, 7.4, 0.5, 18.4); k.box('brown', 878.45, T + 4.1, -2013, 8, 0.4, 19); k.close(() => { for (let i = 0; i < 12; i++) k.box('brown', 878.45, T + 4.5, -2021.6 + i * 1.56, 8, 0.12, 0.3) });
  for (const [z, w, h, n] of [[-1994, 6.2, 6.6, 4], [-1981.5, 5, 5, 3]] as const) { k.box('temple', 879, T, z, w, 0.8, w); k.box('carved', 879, T + 0.8, z, w * 0.86, 3.4, w * 0.86); for (const s of [-1, 1]) k.box('wood', 879, T + 0.8, z + s * w * 0.434, 1.5, 2.4, 0.06); k.close(() => { for (const a of [-1, 1]) for (const b of [-1, 1]) k.box('carved', 879 + a * w * 0.42, T + 0.8, z + b * w * 0.42, 0.5, 3.4, 0.5) }); k.box('carved', 879, T + 4.2, z, w * 1.02, 0.35, w * 1.02); tower(k, 879, T + 4.55, z, w * 0.94, w * 0.94, h, n, 0, { taperD: 0.42, pots: 1 }); k.dome('gold', 879, T + 4.4 + h + 0.7, z, w * 0.2, 1.2, 14) }
  k.box('temple', 879, T, -2027, 2.6, 1.3, 2.6); k.cyl('gold', 879, T + 1.3, -2027, 0.3, 0.17, 17, 12); k.close(() => { for (let i = 1; i < 22; i++) k.cyl('gold', 879, T + 1.3 + i * 0.74, -2027, 0.36 - i * 0.006, 0.36 - i * 0.006, 0.07, 12); for (let i = 0; i < 3; i++) { k.box('gold', 879.7 - i * 0.12, T + 16.9 + i * 0.5, -2027, 1.7 - i * 0.24, 0.07, 0.3); k.dome('gold', 880.5 - i * 0.24, T + 16.65 + i * 0.5, -2027, 0.13, 1.3, 8) } });
  // ---- covered bridge to the lecture hall on the east side
  const by = F + 0.6, bx = 906.5; k.box('steel', bx + 4.2, by - 0.4, -1946, 9.4, 0.3, 2.8); k.vault('roofMetal', bx + 4.2, by + 2.6, -1946, 1.7, 9.4, 0, 0.6); for (const s of [-1, 1]) { k.box('glassClear', bx + 4.2, by, -1946 + s * 1.35, 9.2, 1.1, 0.05); for (let i = 0; i < 4; i++) k.box('duct', bx + 0.4 + i * 2.6, by, -1946 + s * 1.4, 0.12, 2.6, 0.12) }
  k.board([{ t: 'ಹರೇ ಕೃಷ್ಣ ಗಿರಿ', kn: true, size: 1.2 }, { t: 'HARE KRISHNA HILL' }], GATE, T + 3.52, -2043.72, 5.2, 1.05, Math.PI, '#0d4f8f', 0.35);
  return k.build('iskcon');
}
