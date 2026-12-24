import * as THREE from 'three';
import { world } from '../WorldData';
import { inset, Kit, type P2 } from './kit';

/**
 * Hand-built models standing on the exact OSM outlines (local metres). Outlines, positions and tagged
 * heights are mapped data; facades, roof structures and interiors are an artist's reconstruction.
 */
const ORION: P2[] = [[1288.7, -2012.3], [1273, -2012], [1273.8, -1966.6], [1356.8, -1968.1], [1356, -2013.7], [1354.7, -2087.9], [1352.9, -2179.7], [1270.8, -2178.5], [1271.7, -2132.2], [1283.2, -2132.4], [1283.3, -2125.5], [1271.3, -2125.3], [1271.9, -2091.4], [1287.3, -2091.7], [1287.7, -2069.1], [1272, -2068.8], [1272.9, -2019.2], [1288.6, -2019.5]];
const WTC: P2[] = [[1401.5, -2252.6], [1389.8, -2253.3], [1394.5, -2235.9], [1403.6, -2235.3], [1383.6, -2207.6], [1403.5, -2206], [1420.1, -2202.4], [1434.5, -2197.5], [1451.1, -2190.4], [1464, -2182.5], [1473.6, -2173.1], [1472.8, -2201.5], [1468.5, -2204.9], [1475.1, -2221.7], [1469, -2229.4], [1454.9, -2237.2], [1437.6, -2244.7], [1421.1, -2249.6]];
const SHERATON_PODIUM: P2[] = [[1321.7, -2224.2], [1354.6, -2224.2], [1354.6, -2281.4], [1281.6, -2281.4], [1281.6, -2224.2]];
const SHERATON_TOWER: P2[] = [[1354.1, -2237], [1354.1, -2279], [1283.4, -2279], [1283.4, -2237]];
const GT: P2[] = [[939.7, 2022.1], [895.8, 2076.8], [909.4, 2088.3], [970.2, 2115.9], [989.7, 2067.8]];
const groundOf = (r: P2[]) => { let lo = 1e9, hi = -1e9; for (const [x, z] of r) { const y = world.h(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y) } return { lo, hi, y: (lo + hi) / 2 + 0.2 } };
/** entrance steps from an interior floor down to the pavement; (dx, dz) points out of the building */
function steps(k: Kit, x: number, z: number, dx: number, dz: number, w: number, y: number) {
  const ry = Math.atan2(dx, dz); let top = y;
  for (let i = 0; i < 24; i++) { const X = x + dx * (0.2 + i * 0.4), Z = z + dz * (0.2 + i * 0.4), g = world.h(X, Z); if (top <= g + 0.12) break; k.box('paving', X, g - 0.6, Z, w, top - g + 0.6, 0.42, ry); top -= 0.16 }
}

export const INTERIORS: { id: string; x: number; z: number; r: number }[] = [
  { id: 'orion', x: 1318, z: -2080, r: 110 },
  { id: 'gtworld', x: 943, z: 2068, r: 45 },
];

export function orion() {
  const k = new Kit(), { lo, hi } = groundOf(ORION), Y = hi + 0.12, H = 25;
  steps(k, 1287.4, -2080.4, -1, 0, 20, Y); steps(k, 1355.2, -2078, 1, 0, 11, Y); steps(k, 1314.5, -1967, 0, 1, 11, Y);
  // west entrance in the mapped recess (edge 13), lake entrance opposite (edge 4)
  k.walls('sandstone', ORION, Y, Y + H, [[13, 6.6, 16, 5.2], [4, 58, 69, 5.2], [2, 36, 47, 5.2]], false);
  k.walls('concrete', ORION, lo - 0.5, Y);
  k.wallsIn('mallWall', inset(ORION, 0.4), Y, Y + H - 0.6, [[13, 6.6, 16, 5.2], [4, 58, 69, 5.2], [2, 36, 47, 5.2]]);
  // glazed bays in the two recesses and along the lake
  k.box('glass', 1287.0, Y + 5.3, -2080.4, 0.6, 17.5, 21.5); k.box('glass', 1288.2, Y + 5, -2015.9, 0.5, 18, 6);
  for (const z of [-2000, -2045, -2110, -2150]) k.box('glass', 1355 - (z + 2000) * 0.012, Y + 5.5, z, 1, 16, 22);
  k.box('steel', 1281, Y + 5.3, -2080.4, 13, 0.35, 15); for (const z of [-2087, -2074]) k.cyl('steel', 1276, Y, z, 0.18, 0.18, 5.3, 8);
  k.box('steel', 1359.5, Y + 5.3, -2077, 9, 0.35, 16);
  // cornice bands
  for (const h of [6, 12.2, 18.4, 24.4]) k.walls('white', inset(ORION, -0.35), Y + h, Y + h + 0.45);
  k.wallsIn('white', inset(ORION, 0.45), Y + H, Y + H + 1.1); k.walls('white', ORION, Y + H, Y + H + 1.1);
  // roof with skylight slot over the concourse, multiplex box, plant
  const sky: P2[] = [[1311, -2160], [1325, -2160], [1325, -1985], [1311, -1985]];
  k.slab('roofDeck', ORION, Y + H, [sky]); k.vault('glassClear', 1318, Y + H, -2072.5, 7, 175, Math.PI / 2, 0.45);
  for (let z = -2158; z <= -1986; z += 8.6) k.box('steel', 1318, Y + H - 0.1, z, 14, 0.35, 0.25);
  k.box('sandstone', 1339.5, Y + H, -2150, 24, 8, 50); k.box('white', 1339.5, Y + H + 8, -2150, 25, 0.5, 51); k.box('sandstone', 1291, Y + H, -2152, 34, 6, 44);
  for (const [x, z] of [[1340, -2040], [1340, -2010], [1296, -2040], [1297, -1990], [1342, -2090]]) { k.box('steel', x, Y + H, z, 8, 2.6, 5); k.cyl('steel', x - 2, Y + H + 2.6, z, 1.1, 1.1, 0.5); k.cyl('steel', x + 2, Y + H + 2.6, z, 1.1, 1.1, 0.5) }
  // lakeside terraces with dining decks
  for (let f = 0; f < 3; f++) {
    const y = Y + 0.05 + f * 6.2, w = 11 - f * 3; if (f) { k.box('white', 1354.4 + w / 2, y - 0.4, -2128, w, 0.4, 72); k.box('glassClear', 1354.4 + w, y, -2128, 0.06, 1.1, 72) }
    for (let i = 0; i < 9; i++) { const z = -2160 + i * 8; k.cyl('wood', 1355 + w * 0.55, y, z, 0.05, 0.05, 2.4, 6); k.cyl(i % 2 ? 'red' : 'white', 1355 + w * 0.55, y + 2.2, z, 1.6, 0.05, 0.55, 8); k.cyl('wood', 1355 + w * 0.55, y + 0.7, z, 0.6, 0.6, 0.06, 10) }
  }
  // interior: walkable ground-floor concourse with galleries above
  k.slab('mallFloor', inset(ORION, 0.5), Y + 0.04);
  const zs: [number, number][] = [[-2172, -2087], [-2074, -1974]];
  for (const [a, b] of zs) for (const [x, s] of [[1310, 1], [1326, -1]] as const) for (let f = 0; f < 4; f++) {
    const r: P2[] = s > 0 ? [[x, a], [x, b]] : [[x, b], [x, a]];
    const w = f ? 2.4 : 0; // galleries step back from the void
    k.walls('shop', [[r[0][0] - s * w, r[0][1]], [r[1][0] - s * w, r[1][1]]].concat([[r[1][0] - s * (w + 0.05), r[1][1]], [r[0][0] - s * (w + 0.05), r[0][1]]] as P2[]) as P2[], Y + f * 6, Y + f * 6 + 5.5, [], true);
    if (f) { k.box('mallWall', x - s * 1.2, Y + f * 6 - 0.5, (a + b) / 2, 2.4, 0.5, b - a); k.box('glassClear', x, Y + f * 6, (a + b) / 2, 0.06, 1.1, b - a) }
  }
  // cross passage linking the road entrance to the lake
  for (const z of [-2087, -2074]) for (const [a, b] of [[1288, 1310], [1326, 1354]]) k.box('shop', (a + b) / 2, Y, z, b - a, 5.5, 0.3);
  k.box('mallWall', 1299, Y + 5.5, -2080.5, 22, 0.4, 13); k.box('mallWall', 1340, Y + 5.5, -2080.5, 28, 0.4, 13);
  for (let z = -2165; z < -1978; z += 9) { k.box('lightPanel', 1310.4, Y + 5.35, z, 0.5, 0.08, 3); k.box('lightPanel', 1325.6, Y + 5.35, z, 0.5, 0.08, 3) }
  for (let x = 1291; x < 1354; x += 6) if (x < 1308 || x > 1328) k.box('lightPanel', x, Y + 5.42, -2080.5, 2.5, 0.06, 0.5);
  for (const z of [-2140, -2110, -2040, -2005]) { k.cyl('white', 1318, Y, z, 1.5, 1.7, 0.6, 16); k.dome('green', 1318, Y + 0.6, z, 1.5, 1.2, 10) }
  k.box('concrete', 1318, Y, -2172.5, 16, 24, 0.4); k.box('concrete', 1318, Y + 5.3, -1973.5, 16, 18.7, 0.4);
  k.sign('ORION MALL', 1271.2, Y + 21, -2080.4, 4.2, -Math.PI / 2, '#f6e7c4'); k.sign('ORION MALL', 1356.6, Y + 21.6, -2045, 3.6, Math.PI / 2, '#f6e7c4'); k.sign('PVR', 1355, Y + 14, -2150, 3, Math.PI / 2, '#f2c230');
  return k.build('orion');
}

/** the part of a polyline between two distances, pushed out sideways (positive = left of the direction of travel) */
function along(line: P2[], s0: number, s1: number, out = 0): P2[] {
  const r: P2[] = []; let d = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), f = Math.max(s0 - d, 0), t = Math.min(s1 - d, L), u = (b[0] - a[0]) / L, w = (b[1] - a[1]) / L;
    if (f < t) { const p = (q: number): P2 => [a[0] + u * q - w * out, a[1] + w * q + u * out]; if (!r.length) r.push(p(f)); r.push(p(t)) } d += L;
  }
  return r;
}
/** a strip following a curved face, `deep` metres thick */
const strip = (k: Kit, m: Parameters<Kit['box']>[0], line: P2[], s0: number, s1: number, out: number, deep: number, y0: number, y1: number) => { const f = along(line, s0, s1, out), g = along(line, s0, s1, out + deep); k.extrude(m, [...f, ...g.reverse()], y0, y1, m); k.slab(m, [...f, ...g], y0, [], true) };

/** Curved green glass tower. The framed opening on the lake side, the helipad, roof plant and the sign on the north side follow drone footage of the building. */
export function wtc() {
  const k = new Kit(), { lo, y: Y } = groundOf(WTC), top = Y + 124;
  k.walls('concrete', WTC, lo - 0.5, Y + 0.6);
  k.extrude('white', inset(WTC, -1.2), Y + 0.6, Y + 13); k.walls('glass', inset(WTC, -1.3), Y + 1.4, Y + 11.5);
  const T = inset(WTC, 2.2), lake = T.slice(4, 11), north = T.slice(13).concat([T[0]]);
  k.extrude('glassGreen', T, Y + 13, top - 9.5);
  // open floor under the roof band, with columns
  k.walls('glass', inset(WTC, 5.5), top - 9.5, top - 5.6); for (const line of [lake, north]) for (let s = 3; s < 115; s += 6.5) { const q = along(line, s, s + 0.1, -1.2)[0]; if (q) k.box('white', q[0], top - 9.5, q[1], 0.5, 3.9, 0.5) }
  k.slab('white', inset(WTC, 1.2), top - 5.6, [], true); k.walls('steel', inset(WTC, 1.2), top - 5.6, top); k.walls('white', inset(WTC, 0.9), top - 0.2, top + 1); k.wallsIn('white', inset(WTC, 1.7), top - 1.6, top + 1); k.slab('white', inset(WTC, 0.9), top + 1, [inset(WTC, 1.7)]);
  k.slab('roofDeck', inset(WTC, 1.3), top - 1.6);
  // framed openings on the lake side: a tall one left of the middle and a low one at the foot
  for (const [a, b, y0, y1] of [[28, 55, 44, 96], [60, 88, 13, 31]] as const) {
    strip(k, 'glass', lake, a, b, 0.05, 0.25, Y + y0, Y + y1); for (let y = y0 + 3.9; y < y1 - 1; y += 3.9) strip(k, 'white', lake, a + 1, b - 1, 0.3, 0.5, Y + y, Y + y + 0.35);
    strip(k, 'white', lake, a, b, 0, 1.8, Y + y1, Y + y1 + 1.8); strip(k, 'white', lake, a, b, 0, 1.8, Y + y0 - 1.8, Y + y0); strip(k, 'white', lake, a, a + 1.6, 0, 1.8, Y + y0, Y + y1); strip(k, 'white', lake, b - 1.6, b, 0, 1.8, Y + y0, Y + y1);
  }
  // helipad on its drum, then the plant: chillers, tanks, a stair house and pipes
  const hx = 1419, hz = -2227, hy = top + 2.4; k.cyl('white', hx, top - 1.6, hz, 7.5, 7.5, 3.2, 40); k.cyl('white', hx, hy - 0.8, hz, 12.4, 12.4, 0.8, 56); k.cyl('helipad', hx, hy, hz, 12, 12, 0.06, 56);
  k.cyl('yellow', hx, hy + 0.03, hz, 10.6, 10.6, 0.05, 56); k.cyl('helipad', hx, hy + 0.04, hz, 10, 10, 0.06, 56);
  for (const o of [-2.6, 2.6]) k.box('orange', hx + o * 0.94, hy + 0.06, hz + o * 0.34, 1.5, 0.06, 8.4, -0.35); k.box('orange', hx, hy + 0.06, hz, 3.8, 0.06, 1.5, -0.35);
  k.box('white', 1446, top - 1.6, -2216, 14, 4.6, 9, 0.35); k.box('concrete', 1460, top - 1.6, -2209, 8, 5.4, 6, 0.4);
  for (let i = 0; i < 4; i++) { const x = 1440 + i * 6.2, z = -2233 + i * 2.5; k.box('steel', x, top - 1.6, z, 4.6, 2.5, 3.2, 0.35); k.cyl('steel', x, top + 0.9, z, 1.1, 1.1, 0.5) }
  for (const [x, z] of [[1398, -2238], [1402, -2215]]) k.box('steel', x, top - 1.6, z, 4, 2.2, 4); k.cyl('white', 1455, top + 3.8, -2210, 1.6, 1.6, 2.4); k.box('red', 1436, top - 1.4, -2224, 9, 0.35, 0.35, 0.35);
  k.cyl('steel', 1461, top + 3.8, -2208, 0.3, 0.08, 14, 8);
  k.signAlong('WORLD TRADE CENTER', north, 1.35, top - 2.9, 4.4, '#ffffff', '700 100px Arial, sans-serif', true);
  return k.build('wtc');
}

export function sheraton() {
  const k = new Kit(), { lo, y: Y } = groundOf(SHERATON_PODIUM);
  k.walls('concrete', SHERATON_PODIUM, lo - 0.5, Y); k.extrude('sandstone', SHERATON_PODIUM, Y, Y + 14); k.walls('glass', inset(SHERATON_PODIUM, -0.12), Y + 0.8, Y + 5.6);
  for (const h of [6.2, 13.6]) k.walls('white', inset(SHERATON_PODIUM, -0.5), Y + h, Y + h + 0.6);
  const t = inset(SHERATON_TOWER, 2.4), H = 59;
  k.extrude('hotel', t, Y + 14, Y + H); k.walls('white', inset(SHERATON_TOWER, 2), Y + H - 1, Y + H + 1.6); k.wallsIn('white', inset(SHERATON_TOWER, 2.4), Y + H - 1, Y + H + 1.6);
  k.box('glass', 1318.7, Y + 14, -2239, 9, H - 10, 1.6); k.box('white', 1318.7, Y + H, -2258, 26, 5, 18);
  k.box('steel', 1300, Y + 5.6, -2219, 22, 0.5, 11); for (const x of [1291, 1309]) k.cyl('sandstone', x, lo, -2214.5, 0.5, 0.5, Y - lo + 5.6, 12);
  k.box('glassClear', 1335, Y + 14, -2230, 30, 1.1, 0.06);
  k.sign('Sheraton Grand', 1318.7, Y + H - 4.5, -2238, 5, 0, '#fff4dd'); k.sign('Sheraton', 1285.2, Y + H - 4.5, -2258, 5, -Math.PI / 2, '#fff4dd');
  return k.build('sheraton');
}

/** white Dravidian tower with gold finials */
function gopuram(k: Kit, x: number, y: number, z: number, w: number, d: number, h: number, tiers: number, ry = 0) {
  for (let i = 0; i < tiers; i++) {
    const s = 1 - (i / tiers) * 0.66, y0 = y + (h * i) / tiers, th = h / tiers;
    k.box('marble', x, y0, z, w * s, th * 0.74, d * s, ry); k.box('marble', x, y0 + th * 0.74, z, w * s * 1.1, th * 0.14, d * s * 1.1, ry); k.box('gold', x, y0 + th * 0.88, z, w * s * 1.02, th * 0.05, d * s * 1.02, ry);
    if (i < tiers - 1) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const c = Math.cos(ry), n = Math.sin(ry), px = a * w * s * 0.46, pz = b * d * s * 0.46; k.dome('marble', x + px * c + pz * n, y0 + th * 0.9, z - px * n + pz * c, w * 0.055, 1.4, 8) }
  }
  k.vault('marble', x, y + h, z, d * 0.2, w * 0.4, ry, 1.25); for (const o of [-0.13, 0, 0.13]) k.cyl('gold', x + Math.cos(ry) * o * w, y + h + d * 0.24, z - Math.sin(ry) * o * w, w * 0.022, 0.02, w * 0.13, 8);
}

export function iskcon() {
  const k = new Kit(), cx = 880.7, S = -1928, N = -2000;
  const hall: P2[] = [[855, -1903.8], [906.5, -1903.8], [906.5, -1952.3], [855, -1952.3]], link: P2[] = [[861.4, -1952.3], [899.3, -1952.3], [896, -2045.3], [855.7, -2043.7]];
  const lo = Math.min(...[...hall, ...link].map(([x, z]) => world.h(x, z))), hi = Math.max(...[...hall, ...link].map(([x, z]) => world.h(x, z))), Y = hi + 0.4;
  // terraced plinth lifts the shrine above Hare Krishna Hill
  k.extrude('sandstone', inset(hall, -2.6), lo - 1, Y + 1.4, 'paving'); k.extrude('marble', inset(hall, -1.2), Y + 1.4, Y + 4, 'paving'); k.extrude('marble', link, lo - 1, Y + 11, 'roofDeck');
  k.extrude('marble', hall, Y + 4, Y + 15, 'redRoof'); k.walls('glass', inset(link, -0.15), Y + 3, Y + 9.5);
  // glass-walled assembly hall between the towers
  k.vault('glass', cx, Y + 11, N, 15, 82, Math.PI / 2, 0.62); for (let z = N - 38; z <= N + 38; z += 9.5) k.arch('white', cx, Y + 11.05, z, 15.1, 0.3, -Math.PI / 2, 0.62);
  // four corner gopurams around the central vimana
  for (const [x, z] of [[861.5, -1910.5], [900, -1910.5], [861.5, -1945.6], [900, -1945.6]]) gopuram(k, x, Y + 15, z, 10.5, 10.5, 15, 5);
  gopuram(k, cx, Y + 15, S, 17, 17, 24, 7); k.dome('gold', cx, Y + 39, S, 3.4, 1.35, 20); k.cyl('gold', cx, Y + 43.3, S, 0.5, 0.05, 4.2, 10);
  gopuram(k, cx, Y + 11, -2038, 20, 9, 14, 5);
  k.cyl('gold', cx, world.h(cx, -1896), -1896, 0.35, 0.2, 17, 10); // dhwaja stambha
  return k.build('iskcon');
}

export function gtworld() {
  const k = new Kit(), { lo, hi } = groundOf(GT), Y = hi + 0.12, H = 21;
  // Magadi Road frontage is the north-west edge (0)
  k.walls('white', GT, Y, Y + H, [[0, 28, 42, 5]]); k.walls('concrete', GT, lo - 0.5, Y); k.wallsIn('mallWall', inset(GT, 0.4), Y, Y + H - 0.5, [[0, 28, 42, 5]]);
  const d: P2 = [(895.8 - 939.7) / 70.1, (2076.8 - 2022.1) / 70.1], n: P2 = [-d[1], d[0]], ry = Math.atan2(-d[1], d[0]), at = (s: number, o: number): P2 => [939.7 + d[0] * s + n[0] * o, 2022.1 + d[1] * s + n[1] * o];
  const B = (m: Parameters<Kit['box']>[0], s: number, o: number, y: number, w: number, h: number, t: number) => { const p = at(s, o); k.box(m, p[0], y, p[1], w, h, t, ry) };
  { const p = at(35, 0.1); steps(k, p[0], p[1], n[0], n[1], 14, Y) }
  B('glass', 35, 0.4, Y + 5.2, 30, 14, 1); B('red', 10, 0.5, Y + 4.5, 16, 15.5, 1.2); B('red', 60.5, 0.5, Y + 4.5, 15, 15.5, 1.2); B('steel', 35, 4.5, Y + 5, 20, 0.4, 9); B('white', 35, 0.6, Y + H - 1.4, 71, 2.6, 1.6);
  for (const s of [27, 43]) { const p = at(s, 8); k.cyl('steel', p[0], lo, p[1], 0.22, 0.22, Y - lo + 5, 10) }
  const hole: P2[] = [[925, 2060], [952, 2060], [952, 2082], [925, 2082]];
  k.slab('roofDeck', GT, Y + H, [hole]); k.vault('glassClear', 938.5, Y + H, 2071, 11, 27, 0, 0.35); k.box('white', 962, Y + H, 2082, 24, 6, 26, 0.38); k.box('steel', 935, Y + H, 2048, 7, 2.5, 5);
  k.slab('mallFloor', inset(GT, 0.5), Y + 0.04);
  for (let f = 0; f < 4; f++) {
    const y = Y + f * 5.1, w = f ? 3 : 0, r: P2[] = [[925 - w, 2060 - w], [952 + w, 2060 - w], [952 + w, 2082 + w], [925 - w, 2082 + w]];
    // leave the north-west corner open at ground level for the entrance passage
    k.walls('shop', r, y, y + 4.8, f ? [] : [[0, 0, 12, 4.8], [3, 10, 22, 4.8]], true);
    if (f) { for (const [x, z, a, b] of [[938.5, 2058.5, 33, 3], [938.5, 2083.5, 33, 3], [923.5, 2071, 3, 22], [953.5, 2071, 3, 22]]) k.box('mallWall', x, y - 0.4, z, a, 0.4, b); k.box('glassClear', 938.5, y, 2060, 27, 1.1, 0.06); k.box('glassClear', 938.5, y, 2082, 27, 1.1, 0.06); k.box('glassClear', 925, y, 2071, 0.06, 1.1, 22); k.box('glassClear', 952, y, 2071, 0.06, 1.1, 22) }
  }
  for (const [x, z] of [[930, 2064], [947, 2064], [930, 2078], [947, 2078]]) k.box('lightPanel', x, Y + 4.6, z, 2.4, 0.06, 0.5);
  k.cyl('white', 938.5, Y, 2071, 2.2, 2.5, 0.7, 20); k.dome('green', 938.5, Y + 0.7, 2071, 2.1, 1.1, 12);
  const s1 = at(35, 1.5), s2 = at(10, 1.4), s3 = at(60.5, 1.4); k.sign('GT WORLD MALL', s1[0], Y + H + 0.1, s1[1], 3.6, Math.atan2(n[0], n[1]), '#ffffff', '#8c1010', '700 100px Arial, sans-serif'); k.sign('CINEMAS', s2[0], Y + 15, s2[1], 2.4, Math.atan2(n[0], n[1])); k.sign('FOOD COURT', s3[0], Y + 15, s3[1], 2, Math.atan2(n[0], n[1]));
  return k.build('gtworld');
}

/** Kerala style: low walls, stacked tiled hip roofs, tall brass lamp */
export function guruvayur() {
  const k = new Kit(), x = 867.4, z = -2179, r = 0.326, Y = world.h(x, z) + 0.2;
  k.box('sandstone', x, Y - 1.2, z, 21, 1.8, 23, r); k.box('plaster', x, Y + 0.6, z, 18.5, 3.2, 20.5, r); k.box('wood', x, Y + 3.5, z, 19, 0.3, 21, r);
  const hip = (w: number, d: number, h: number, y: number, t: number) => { const g = new THREE.CylinderGeometry(t, 0.7071, 1, 4, 1); g.rotateY(Math.PI / 4); g.scale(w, h, d); k.add('tile', g, x, y + h / 2, z, r) };
  hip(22, 24, 3.4, Y + 3.8, 0.4); k.box('plaster', x, Y + 7, z, 8.5, 1.8, 9.5, r); hip(11, 12, 3, Y + 8.6, 0.06); k.cyl('gold', x, Y + 11.5, z, 0.25, 0.03, 1.5, 8);
  k.cyl('gold', x + 12.5, Y - 0.6, z + 3, 0.3, 0.12, 11, 10); for (let i = 1; i < 7; i++) k.cyl('gold', x + 12.5, Y + i * 1.4, z + 3, 0.62 - i * 0.05, 0.62 - i * 0.05, 0.08, 12);
  return k.build('guruvayur');
}

/** Hillock temple with the tall monolithic Anjaneya (mapped precinct; figure is stylised) */
export function veeranjaneya() {
  const k = new Kit(), x = 395.6, z = -1840.8, r = 0.24, ys = [[422, -1855], [378, -1866], [368, -1826], [412, -1815]].map(([a, b]) => world.h(a, b)), Y = Math.max(...ys) + 0.3, lo = Math.min(...ys);
  k.box('rock', x, lo - 1, z, 44, Y - lo + 1.8, 41, r); k.box('paving', x, Y + 0.6, z, 43, 0.25, 40, r); k.box('marble', x - 6, Y + 0.8, z, 20, 5.2, 18, r); k.box('white', x - 6, Y + 6, z, 21.5, 0.5, 19.5, r); gopuram(k, x - 6, Y + 6.5, z, 9, 9, 11, 5, r);
  gopuram(k, x + 17, Y + 5.4, z + 4, 5, 10, 9, 4, r); for (const o of [-3.7, 3.7]) k.box('marble', x + 17 - o * 0.24, Y + 0.8, z + 4 + o, 4.6, 4.8, 2.4, r);
  const X = x + 7, Zz = z - 12, b = Y + 0.8; k.cyl('sandstone', X, b, Zz, 2.4, 2, 1.8, 16); const s = b + 1.8; // 6.7 m figure
  for (const o of [-0.5, 0.5]) k.cyl('orange', X, s, Zz + o, 0.42, 0.38, 2.7, 10); k.cyl('gold', X, s + 2.3, Zz, 0.98, 0.85, 0.9, 14); k.cyl('orange', X, s + 3, Zz, 0.78, 1.05, 1.9, 14);
  k.add('orange', new THREE.SphereGeometry(0.62, 16, 12), X, s + 5.5, Zz); k.cyl('gold', X, s + 5.8, Zz, 0.6, 0.1, 1.1, 12); for (const o of [-1.2, 1.2]) { k.cyl('orange', X + 0.2, s + 3, Zz + o, 0.24, 0.3, 1.8, 8); k.add('orange', new THREE.SphereGeometry(0.3, 10, 8), X + 0.35, s + 3, Zz + o) }
  k.cyl('gold', X + 0.7, s, Zz + 1.35, 0.1, 0.1, 3, 8); k.add('gold', new THREE.SphereGeometry(0.5, 14, 10), X + 0.7, s + 3.2, Zz + 1.35);
  return k.build('veeranjaneya');
}
