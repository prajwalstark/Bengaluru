import { world } from '../WorldData';
import type { Kit, P2 } from './kit';

/** outlines mapped in OpenStreetMap, in local metres */
export const ORION: P2[] = [[1288.7, -2012.3], [1273, -2012], [1273.8, -1966.6], [1356.8, -1968.1], [1356, -2013.7], [1354.7, -2087.9], [1352.9, -2179.7], [1270.8, -2178.5], [1271.7, -2132.2], [1283.2, -2132.4], [1283.3, -2125.5], [1271.3, -2125.3], [1271.9, -2091.4], [1287.3, -2091.7], [1287.7, -2069.1], [1272, -2068.8], [1272.9, -2019.2], [1288.6, -2019.5]];
export const WTC: P2[] = [[1401.5, -2252.6], [1389.8, -2253.3], [1394.5, -2235.9], [1403.6, -2235.3], [1383.6, -2207.6], [1403.5, -2206], [1420.1, -2202.4], [1434.5, -2197.5], [1451.1, -2190.4], [1464, -2182.5], [1473.6, -2173.1], [1472.8, -2201.5], [1468.5, -2204.9], [1475.1, -2221.7], [1469, -2229.4], [1454.9, -2237.2], [1437.6, -2244.7], [1421.1, -2249.6]];
export const SHERATON_PODIUM: P2[] = [[1321.7, -2224.2], [1354.6, -2224.2], [1354.6, -2281.4], [1281.6, -2281.4], [1281.6, -2224.2]];
export const SHERATON_TOWER: P2[] = [[1354.1, -2237], [1354.1, -2279], [1283.4, -2279], [1283.4, -2237]];
export const GT: P2[] = [[939.7, 2022.1], [895.8, 2076.8], [909.4, 2088.3], [970.2, 2115.9], [989.7, 2067.8]];
export const groundOf = (r: P2[]) => { let lo = 1e9, hi = -1e9; for (const [x, z] of r) { const y = world.h(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y) } return { lo, hi, y: (lo + hi) / 2 + 0.2 } };
/** entrance steps from an interior floor down to the pavement; (dx, dz) points out of the building */
export function steps(k: Kit, x: number, z: number, dx: number, dz: number, w: number, y: number) {
  const ry = Math.atan2(dx, dz); let top = y;
  for (let i = 0; i < 24; i++) { const X = x + dx * (0.2 + i * 0.4), Z = z + dz * (0.2 + i * 0.4), g = world.h(X, Z); if (top <= g + 0.12) break; k.box('paving', X, g - 0.6, Z, w, top - g + 0.6, 0.42, ry); top -= 0.16 }
}

/** the part of a polyline between two distances, pushed out sideways (positive = left of the direction of travel) */
export function along(line: P2[], s0: number, s1: number, out = 0): P2[] {
  const r: P2[] = []; let d = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), f = Math.max(s0 - d, 0), t = Math.min(s1 - d, L), u = (b[0] - a[0]) / L, w = (b[1] - a[1]) / L;
    if (f < t) { const p = (q: number): P2 => [a[0] + u * q - w * out, a[1] + w * q + u * out]; if (!r.length) r.push(p(f)); r.push(p(t)) } d += L;
  }
  return r;
}
/** a strip following a curved face, `deep` metres thick */
export const strip = (k: Kit, m: Parameters<Kit['box']>[0], line: P2[], s0: number, s1: number, out: number, deep: number, y0: number, y1: number) => { const f = along(line, s0, s1, out), g = along(line, s0, s1, out + deep); k.extrude(m, [...f, ...g.reverse()], y0, y1, m); k.slab(m, [...f, ...g], y0, [], true) };
