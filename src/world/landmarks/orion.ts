import * as THREE from 'three';
import { curtain, escalator } from './gtworld';
import { Front, inset, Kit, storeBase, type P2 } from './kit';
import { groundOf, ORION, steps } from './outlines';
import { world } from '../WorldData';

const LAKE: P2[] = [ORION[3], ORION[6]];

/** raised tree on a stone wall: branches that fork, with star-shaped leaves; the same every time */
function relief(f: Front, s: number, o: number, y: number, h: number, seed: number) {
  let r = seed; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const leaf = (a: number, b: number, k: number) => { f.box('whitePanel', a - k, a + k, o, o + 0.07, b - k * 0.28, b + k * 0.28); f.box('whitePanel', a - k * 0.28, a + k * 0.28, o, o + 0.075, b - k, b + k) };
  const grow = (a: number, b: number, dir: number, len: number, t: number, d: number) => { const a1 = a + Math.sin(dir) * len, b1 = b + Math.cos(dir) * len; f.bar('panel', [a, o, b], [a1, o, b1], t, 5); if (d === 0) { leaf(a1, b1, 0.24 + rnd() * 0.12); return } for (const q of d > 3 ? [-1, 0, 1] : [-1, 1]) grow(a1, b1, dir + q * (0.36 + rnd() * 0.3) + (rnd() - 0.5) * 0.2, len * (0.66 + rnd() * 0.16), t * 0.68, d - 1) };
  grow(s, y, 0, h * 0.3, 0.17, 5); return rnd;
}

/**
 * Orion Mall. The lake side follows photographs and drone footage of it: a tall glass hall between black stone frames with a hung
 * canopy, a pale stone wall with a relief of trees, slanted white sunshades over the terraces, and boxes framed in dark stone.
 * The road side is in the same manner but not checked against pictures. The concourse inside can be walked.
 */
export function orion() {
  const k = new Kit(), { lo, hi } = groundOf(ORION), Y = hi + 0.12, H = 25, f = new Front(k, LAKE[0], LAKE[1]); // s runs north from the south-east corner
  steps(k, 1287.4, -2080.4, -1, 0, 20, Y); steps(k, 1355.2, -2078, 1, 0, 21, Y); steps(k, 1314.5, -1967, 0, 1, 11, Y);
  // the lake edge is one straight front (edges 3 to 5 bend by less than half a metre), with the glass hall from A to B
  const A = 99, B = 121, D: [number, number, number, number][] = [[13, 6.6, 16, 5.2], [4, A - 45.6, B - 45.6, H - 1.4], [2, 36, 47, 5.2]];
  k.walls('panel', ORION, Y, Y + H, D); k.walls('concrete', ORION, lo - 0.5, Y); k.wallsIn('mallWall', inset(ORION, 0.4), Y, Y + H - 0.6, D);
  k.walls('granite', inset(ORION, -0.05), lo - 0.4, Y + 1.1, [[13, 6.4, 16.2, 9], [4, A - 45.8, B - 45.4, 9], [2, 35.8, 47.2, 9]]);
  // ---- glass hall
  for (const s of [A - 4.6, B]) { f.box('granite', s, s + 4.6, -0.5, 1.7, lo - 0.3, Y + H + 1.6); k.close(() => { for (let y = Y + 3; y < Y + H; y += 3) f.box('metalDark', s - 0.03, s + 4.63, 1.6, 1.74, y, y + 0.07) }) } f.box('granite', A - 4.6, B + 4.6, -0.5, 1.7, Y + H, Y + H + 1.9);
  curtain(f, A, B, 0.6, Y + 5.6, Y + H, 2.2, 2.42); for (const [a, b] of [[A, A + 5.4], [B - 5.4, B]]) curtain(f, a, b, 0.6, Y, Y + 5.6, 1.8, 2.8); f.box('metalDark', A, B, 0.4, 0.8, Y + 5.4, Y + 5.7);
  k.close(() => { for (const y of [10.4, 15.2, 20]) { for (const o of [-0.5, -1.6]) f.box('white', A, B, o - 0.07, o + 0.07, Y + y, Y + y + 0.14); for (let s = A; s < B; s += 1.57) { f.bar('white', [s, -0.5, Y + y + 0.07], [s + 0.78, -1.6, Y + y + 0.07], 0.045, 5); f.bar('white', [s + 0.78, -1.6, Y + y + 0.07], [s + 1.57, -0.5, Y + y + 0.07], 0.045, 5) } } });
  const cy = Y + 6.6, a = A - 1, b = B + 1; f.box('glassClear', a, b, 0.8, 8.4, cy + 0.2, cy + 0.26); f.box('white', a, b, 8.1, 8.5, cy - 0.35, cy + 0.25); k.close(() => { for (let q = 0; q < 6; q++) if (q % 2) f.box('yellow', a + q * 4 + 0.15, a + q * 4 + 3.85, 1.2, 7.9, cy + 0.27, cy + 0.3) }); for (let s = a; s <= b + 0.1; s += 4) { f.box('white', s - 0.09, s + 0.09, 0.6, 8.3, cy - 0.35, cy + 0.2); f.bar('steel', [s, 0.9, cy - 1.6], [s, 7.6, cy - 0.3], 0.06) } for (const s of [a + 1.5, b - 1.5]) { const q = s < 110 ? -1 : 1; f.bar('white', [s, 7.8, cy + 0.2], [s + q * 1.2, 0.8, cy + 8.2], 0.16, 8); f.bar('white', [s - q * 1.6, 7.8, cy + 0.2], [s + q * 1.2, 0.8, cy + 8.2], 0.1, 8) }
  f.board([{ t: 'ORION', weight: 420 }], 110, 0.78, cy + 3.6, 13, 3.1, null, 0.85); f.board([{ t: 'ಓರಾಯನ್ ಮಾಲ್', kn: true }], 110, 8.52, cy - 0.32, 6, 0.55, null, 0.5);
  // the hall behind the glass: galleries, warm ceilings
  f.box('mallWall', A - 0.4, A, -27, 0, Y, Y + H); f.box('mallWall', B, B + 0.4, -27, 0, Y, Y + H); f.box('mallWall', A, B, -27, 0.4, Y + H - 0.4, Y + H - 0.1);
  for (let q = 1; q < 4; q++) { const y = Y + q * 6; f.box('lobbyFloor', A, B, -27, -9 - q, y - 0.5, y); f.box('glassClear', A, B, -9.05 - q, -9 - q, y, y + 1.1); f.box('lightPanel', A + 1, B - 1, -12.6 - q, -12.2 - q, y - 0.56, y - 0.5); f.box('lightPanel', A + 1, B - 1, -20.6, -20.2, y - 0.56, y - 0.5) } for (const o of [-4, -8]) f.box('lightPanel', A + 1, B - 1, o - 0.2, o + 0.2, Y + H - 0.48, Y + H - 0.4);
  // ---- south of it: the stone wall with two trees and a clock, restaurants with awnings below
  f.box('panel', 6, A - 5.4, 0, 1.1, Y + 6.2, Y + H + 0.5); f.box('granite', 2, A - 4.6, 0, 0.35, Y, Y + 6.2); f.prism('panel', [[0.2, Y], [6, Y], [6, Y + H + 0.5], [2.6, Y + H + 0.5], [0.2, Y + 14]], 0.9, 0); k.close(() => { relief(f, 34, 1.12, Y + 8, 14, 77); relief(f, 66, 1.12, Y + 8, 15, 1234); const c = f.at(82, 1.14); k.bar('white', [c[0], Y + 20.5, c[1]], [c[0] + 0.12, Y + 20.5, c[1]], 1.35, 28); k.bar('metalDark', [c[0] + 0.02, Y + 20.5, c[1]], [c[0] + 0.1, Y + 20.5, c[1]], 1.48, 28); f.box('skin', 81.95, 82.05, 1.26, 1.3, Y + 20.5, Y + 21.6); f.box('skin', 82, 82.75, 1.26, 1.3, Y + 20.46, Y + 20.56);
    for (let i = 0; i < 34; i++) { const s = 12 + ((i * 37.7) % 78), y = Y + 17 + ((i * 5.3) % 7); f.box('whitePanel', s - 0.3, s + 0.3, 1.1, 1.17, y - 0.08, y + 0.08); f.box('whitePanel', s - 0.08, s + 0.08, 1.1, 1.18, y - 0.3, y + 0.3) } });
  const eatery = (s0: number, s1: number) => { f.box('glassMall', s0, s1, 0.3, 0.5, Y + 0.3, Y + 4.4); f.box('brown', s0, s1, 0.3, 0.7, Y - 0.3, Y + 0.9); for (let s = s0; s <= s1 + 0.1; s += (s1 - s0) / Math.round((s1 - s0) / 5)) { f.box('metalDark', s - 0.1, s + 0.1, 0.3, 0.65, Y - 0.3, Y + 5); f.bar('white', [s, 0.6, Y + 5.9], [s, 4.6, Y + 4.7], 0.05) } f.box('glassClear', s0, s1, 0.6, 4.5, Y + 4.72, Y + 4.76); k.close(() => { for (let s = s0; s < s1; s += 0.62) f.box('metalDark', s - 0.03, s + 0.03, 0.6, 4.5, Y + 4.78, Y + 4.86) }) };
  eatery(8, 34); eatery(37, 63); eatery(66, 92);
  // ---- north of it: sloping white sunshades over the lower terrace, a stone box, then frames of dark stone
  eatery(127, 150); eatery(176, 208); f.box('white', 125.7, 152, 0, 5.4, Y + 6.1, Y + 6.5); f.box('glassClear', 125.7, 152, 5.34, 5.4, Y + 6.5, Y + 7.6); f.box('glassMall', 126, 152, 0, 0.3, Y + 6.5, Y + 11.6);
  for (let s = 126.4; s < 151; s += 5.1) { f.prism('white', [[s, Y + 11.5], [s + 4.7, Y + 11.5], [s + 4.7, Y + 11.62], [s, Y + 11.62]], 0.2, 0.3); const m = s + 2.35, p = f.at(m, 2.35); k.add('white', boxOf(4.7, 0.06, 5.6), p[0], Y + 9.75, p[1], f.turn, 0.68); f.bar('steel', [s, 0.2, Y + 13.4], [s, 4.5, Y + 8.1], 0.05); f.bar('steel', [s + 4.7, 0.2, Y + 13.4], [s + 4.7, 4.5, Y + 8.1], 0.05) }
  f.box('panel', 126, 152, 0, 1.6, Y + 13.6, Y + H - 1); f.box('granite', 125.6, 152.4, 0, 2, Y + H - 1, Y + H + 1); k.close(() => { for (let q = 0; q < 9; q++) f.box('metalDark', 131, 147, 1.6, 1.72, Y + 15 + q * 0.8, Y + 15.35 + q * 0.8) });
  // the box in the dark frame, its top edge rising in a shallow curve towards the north
  const frame = (s0: number, s1: number, y0: number, y1: number, rise: number, t: number, deep: number) => { const n = 10, up = (q: number): P2 => [s0 + ((s1 - s0) * q) / n, y1 + rise * Math.sin((q / n) * Math.PI * 0.5)], crown = Array.from({ length: n + 1 }, (_, q) => up(q)); f.prism('granite', [...crown, ...crown.map(([s, y]): P2 => [s, y - t]).reverse()], deep, 0); f.box('granite', s0, s0 + t, 0, deep, y0, y1 - t * 0.5); f.box('granite', s1 - t, s1, 0, deep, y0, y1 + rise - t * 0.5); f.box('granite', s0, s1, 0, deep, y0, y0 + t) };
  frame(154, 176, Y + 5.6, Y + 23.6, 2.6, 1.1, 3); f.box('panel', 155.1, 163.6, 0, 1.4, Y + 6.7, Y + 23.8); f.box('glassMall', 163.6, 174.9, 0, 0.8, Y + 6.7, Y + 25); f.box('white', 163.6, 174.9, 0.8, 2.6, Y + 12.2, Y + 12.6); f.box('glassClear', 163.6, 174.9, 2.54, 2.6, Y + 12.6, Y + 13.7);
  f.box('glassMall', 177.4, 182.6, 0, 1.2, Y + 6.2, Y + H); k.close(() => { for (let y = Y + 7; y < Y + H; y += 1.5) f.box('green', 177.4, 182.6, 1.2, 1.26, y, y + 0.2) });
  frame(184, 210, Y + 5.6, Y + 21, 3.4, 1.1, 3.4); f.box('panel', 185.1, 208.9, 0, 1.5, Y + 6.7, Y + 21.6); k.close(() => { for (let s = 187; s < 207; s += 1.1) f.box('brown', s, s + 0.5, 1.5, 1.75, Y + 8, Y + 19.5) });
  k.board([{ t: 'ಚಿತ್ರಮಂದಿರ', kn: true, size: 0.8, color: '#f2c230' }, { t: 'CINEMAS', color: '#f2c230' }], ...pt(f, 159.3, 1.46, Y + 16), 7, 3.4, f.turn, '#141310', 0.6);
  // lower lake terrace: tables under parasols
  for (let i = 0; i < 14; i++) { const s = i < 8 ? 10 + i * 11 : 128 + (i - 8) * 14, o = 7.6 + (i % 2) * 2.2, y = ((p) => world.h(p[0], p[1]))(f.at(s, o)) + 0.15; f.cyl('wood', s, o, y, 0.05, 0.05, 2.5, 6); f.cyl(i % 3 ? 'white' : 'red', s, o, y + 2.25, 1.7, 0.06, 0.55, 8); f.cyl('wood', s, o, y + 0.7, 0.62, 0.62, 0.05, 12); k.close(() => { for (let q = 0; q < 4; q++) { const t = q * 1.57 + 0.5; f.box('brown', s + Math.cos(t) * 1.1 - 0.22, s + Math.cos(t) * 1.1 + 0.22, o + Math.sin(t) * 1.1 - 0.22, o + Math.sin(t) * 1.1 + 0.22, y + 0.42, y + 0.47); f.box('brown', s + Math.cos(t) * 1.3 - 0.2, s + Math.cos(t) * 1.3 + 0.2, o + Math.sin(t) * 1.3 - 0.04, o + Math.sin(t) * 1.3 + 0.04, y, y + 0.9) } }) }
  // ---- road side: portal in the mapped recess, bays of glass between fins
  k.box('granite', 1286.4, lo, -2092.6, 3.2, Y + H + 1.2 - lo, 2.2); k.box('granite', 1286.4, lo, -2068, 3.2, Y + H + 1.2 - lo, 2.2); k.box('granite', 1286.4, Y + H - 0.8, -2080.3, 3.2, 2, 26.6); k.box('glassMall', 1287.1, Y + 5.4, -2080.3, 0.5, H - 6.2, 22.4);
  k.box('glassClear', 1281.4, Y + 5.5, -2080.4, 11, 0.06, 19); for (let z = -2089.4; z < -2070; z += 3.05) k.box('white', 1281.4, Y + 5.1, z, 11, 0.36, 0.16); for (const x of [1276.2, 1281.4]) k.box('white', x, Y + 5, -2080.4, 0.2, 0.5, 19); for (const z of [-2088, -2080.4, -2072.8]) k.bar('white', [1276.4, Y + 5.5, z], [1286.4, Y + 11.5, z], 0.1, 8);
  for (const [z0, z1] of [[-2066, -2022], [-2009, -1970], [-2176, -2134], [-2123, -2094]]) { const n = Math.round((z1 - z0) / 7.2), x = z0 > -2015 ? 1273.2 : 1272.1; for (let i = 0; i < n; i++) { const c = z0 + ((i + 0.5) * (z1 - z0)) / n; if (i % 3 === 1) { k.box('glassMall', x, Y + 6.4, c, 0.8, 15.6, 5.4); k.box('granite', x - 0.4, Y + 21.9, c, 1.6, 0.7, 6.4); k.box('granite', x - 0.4, Y + 5.7, c, 1.6, 0.7, 6.4); for (const q of [-2.95, 2.95]) k.box('granite', x - 0.4, Y + 5.7, c + q, 1.6, 16.8, 0.5) } else k.close(() => { for (let q = 0; q < 6; q++) k.box('white', x - 0.05, Y + 8, c - 2.5 + q, 0.5, 13, 0.18) }) } }
  k.board([{ t: 'ಓರಾಯನ್ ಮಾಲ್', kn: true, size: 0.8 }, { t: 'ORION MALL', weight: 500 }], 1284.7, Y + H - 7.4, -2080.4, 15, 5, -Math.PI / 2, null, 0.85); k.board([{ t: 'ORION MALL', weight: 500 }], 1314, Y + H - 5.6, -1966.2, 14, 2.6, 0, null, 0.7);
  // ---- roof: ribbed metal, skylight over the concourse, cinema boxes, cooling plant and ducts
  k.walls('white', inset(ORION, -0.25), Y + H - 0.4, Y + H + 0.1); k.walls('panel', ORION, Y + H, Y + H + 1.1); k.wallsIn('white', inset(ORION, 0.45), Y + H, Y + H + 1.1); k.slab('white', ORION, Y + H + 1.1, [inset(ORION, 0.45)]);
  const sky: P2[] = [[1311, -2160], [1325, -2160], [1325, -1985], [1311, -1985]]; k.slab('roofDeck', ORION, Y + H, [sky]); k.vault('glassClear', 1318, Y + H, -2072.5, 7, 175, Math.PI / 2, 0.45); for (let z = -2158; z <= -1986; z += 8.6) { k.box('steel', 1318, Y + H - 0.1, z, 14, 0.35, 0.25); k.arch('white', 1318, Y + H, z, 7.05, 0.09, -Math.PI / 2, 0.45) }
  k.box('roofMetal', 1340, Y + H + 0.9, -2024, 27, 0.4, 84); k.box('panel', 1339.5, Y + H, -2150, 24, 8, 50); k.box('granite', 1339.5, Y + H + 8, -2150, 25, 0.6, 51); k.box('panel', 1291, Y + H, -2152, 34, 6, 44); k.box('white', 1291, Y + H + 6, -2152, 34.6, 0.4, 44.6);
  for (const [x, z] of [[1296, -2110], [1296, -2098], [1296, -2040], [1297, -1990], [1286, -2110], [1303, -2030]]) { k.box('steel', x, Y + H, z, 8, 2.6, 5); for (const q of [-2, 2]) k.cyl('metalDark', x + q, Y + H + 2.6, z, 1.1, 1.1, 0.45, 18); k.close(() => { for (let q = 0; q < 9; q++) k.box('metalDark', x, Y + H + 0.3 + q * 0.24, z + 2.52, 7.6, 0.1, 0.06) }) }
  k.close(() => { k.box('roofMetal', 1305, Y + H + 0.8, -2070, 1.4, 1, 70); k.box('roofMetal', 1298, Y + H + 0.8, -2052, 14, 0.8, 1.2); k.box('roofMetal', 1298, Y + H + 0.8, -2016, 14, 0.8, 1.2); for (let i = 0; i < 5; i++) k.cyl('white', 1280 + i * 3, Y + H, -1978, 1.1, 1.1, 2.2, 14) });
  storeBase.storeA.value = Y;
  // ---- inside: ground-floor concourse with galleries above
  k.slab('lobbyFloor', inset(ORION, 0.02), Y + 0.04);
  for (const [z0, z1] of [[-2172, -2089], [-2067, -1974]] as const) for (const [x, s] of [[1310, 1], [1326, -1]] as const) for (let q = 0; q < 4; q++) {
    const w = q ? 2.4 : 0, r: P2[] = s > 0 ? [[x, z0], [x, z1]] : [[x, z1], [x, z0]]; // galleries step back from the void
    k.walls('storeA', [[r[0][0] - s * w, r[0][1]], [r[1][0] - s * w, r[1][1]], [r[1][0] - s * (w + 0.05), r[1][1]], [r[0][0] - s * (w + 0.05), r[0][1]]], Y + q * 6, Y + q * 6 + 5.5, [], true);
    if (q) { k.box('mallWall', x - s * 1.2, Y + q * 6 - 0.5, (z0 + z1) / 2, 2.4, 0.5, z1 - z0); k.box('glassClear', x, Y + q * 6, (z0 + z1) / 2, 0.06, 1.1, z1 - z0); k.close(() => { k.box('steel', x, Y + q * 6 + 1.1, (z0 + z1) / 2, 0.08, 0.07, z1 - z0); k.box('lightPanel', x - s * 1.6, Y + q * 6 + 5.4, (z0 + z1) / 2, 0.16, 0.05, z1 - z0 - 2) }) }
  }
  // cross passage from the road to the glass hall, with bridges over it
  for (const z of [-2087, -2074]) k.box('storeA', 1299, Y, z, 22, 5.5, 0.3); k.box('mallWall', 1299, Y + 5.5, -2080.5, 22, 0.4, 13); for (let q = 1; q < 4; q++) for (const x of [1308.8, 1327.2]) { k.box('mallWall', x, Y + q * 6 - 0.5, -2078, 2.4, 0.5, 22); k.box('glassClear', x + (x < 1318 ? 1.2 : -1.2), Y + q * 6, -2078, 0.06, 1.1, 22) } k.box('mallWall', 1307.4, Y + 6, -2078, 0.2, H - 6.4, 22);
  for (const x of [1311, 1325]) for (let z = -2166; z < -1976; z += 18) if (Math.abs(z + 2078) > 13) k.cyl('white', x, Y, z, 0.5, 0.5, H - 0.6, 18);
  for (let z = -2165; z < -1978; z += 9) { k.box('lightPanel', 1310.4, Y + 5.35, z, 0.5, 0.08, 3); k.box('lightPanel', 1325.6, Y + 5.35, z, 0.5, 0.08, 3) } for (let x = 1291; x < 1308; x += 6) k.box('lightPanel', x, Y + 5.42, -2080.5, 2.5, 0.06, 0.5);
  for (const z of [-2140, -2110, -2040, -2005]) { k.cyl('white', 1318, Y, z, 1.5, 1.7, 0.6, 20); k.dome('green', 1318, Y + 0.6, z, 1.5, 1.2, 12) } k.box('concrete', 1318, Y, -2172.5, 16, 24, 0.4); k.box('concrete', 1318, Y + 5.3, -1973.5, 16, 18.7, 0.4);
  escalator(k, [1321.6, Y, -2124], [1321.6, Y + 6, -2134]); escalator(k, [1314.4, Y, -2026], [1314.4, Y + 6, -2016]); for (const z of [-2135, -2015]) k.box('lobbyFloor', 1318, Y + 5.6, z, 16, 0.4, 2.6);
  k.close(() => { for (const [z, c, t, e] of [[-2100, '#8c1c2c', 'ಸ್ವಾಗತ', 'WELCOME'], [-2056, '#155e75', 'ಹೊಸ ಋತು', 'NEW SEASON']] as const) for (const q of [0, Math.PI]) k.board([{ t, kn: true, size: 1.2 }, { t: e, size: 0.7 }], 1318, Y + 11, z + (q ? -0.02 : 0.02), 3.4, 8, q, c, 0.3) });
  plaza(k); return k.build('orion');
}
const pt = (f: Front, s: number, o: number, y: number): [number, number, number] => { const p = f.at(s, o); return [p[0], y, p[1]] };

const boxOf = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

/** The square between the mall and the lake: the curved wing that pours water into the lake, pergolas on the mapped plots, pedal boats, the children's train. */
function plaza(k: Kit) {
  const g = (x: number, z: number) => world.h(x, z) + 0.15;
  // wing: an arched slab that rises out of the paving and reaches out over the edge of the lake
  const x0 = 1364, z0 = -2098, y0 = g(x0, z0), n = 18, f = new Front(k, [x0, z0], [x0 + 24, z0 - 5]), arc: P2[] = [], under: P2[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n; arc.push([t * 22, y0 - 0.6 + Math.sin(t * Math.PI * 0.62) * 6.2]); under.push([t * 22, y0 - 0.6 + Math.sin(t * Math.PI * 0.62) * 6.2 - 3.2 * (1 - t) ** 1.4 - 0.35]) }
  f.prism('whitePanel', [...arc, ...under.reverse()], 1.9, -1.9);
  // pergolas along the promenade
  for (const [x, z, w, d] of [[1368, -2154, 6, 7], [1373.5, -2139, 4.5, 15], [1377, -2110, 4, 6]] as const) { const y = g(x, z); for (const a of [-1, 1]) for (const b of [-1, 0, 1]) k.box('granite', x + (a * w) / 2, y - 0.4, z + (b * d) / 2, 0.4, 3.4, 0.4); k.box('white', x, y + 3, z, w + 1, 0.18, 0.25); for (const b of [-1, 1]) k.box('white', x + (b * w) / 2, y + 3, z, 0.25, 0.2, d + 1); k.close(() => { for (let q = 0; q <= d + 1; q += 0.6) k.box('white', x, y + 3.2, z - (d + 1) / 2 + q, w + 1.2, 0.16, 0.08); k.box('brown', x, y + 0.42, z, 0.6, 0.08, d - 1.5) }) }
  // train
  const T = new Front(k, [1382, -2052], [1379, -2076]), cars: [number, 'red' | 'green' | 'duct' | 'yellow'][] = [[7, 'red'], [10.6, 'green'], [14.2, 'duct'], [17.8, 'red']], ty = (s: number) => { const p = T.at(s); return g(p[0], p[1]) };
  for (const [s, m] of cars) { const y = ty(s); T.box(m, s - 1.45, s + 1.45, -0.75, 0.75, y + 0.35, y + 1.1); T.box(m, s - 1.55, s + 1.55, -0.85, 0.85, y + 2.15, y + 2.3); T.box('yellow', s - 1.5, s + 1.5, -0.8, 0.8, y + 1.1, y + 1.18); for (const a of [-1.38, -0.46, 0.46, 1.38]) for (const o of [-0.7, 0.7]) T.box(m, s + a - 0.05, s + a + 0.05, o - 0.05, o + 0.05, y + 1.1, y + 2.15); k.close(() => { for (const a of [-0.9, 0.9]) for (const o of [-0.72, 0.72]) T.bar('metalDark', [s + a, o - 0.06, y + 0.3], [s + a, o + 0.06, y + 0.3], 0.3, 14) }) }
  { const y = ty(2.5); T.box('skin', 3, 5, -0.7, 0.7, y + 0.35, y + 1.2); T.box('skin', 2.8, 5.2, -0.8, 0.8, y + 2.2, y + 2.34); for (const s of [3, 4.9]) for (const o of [-0.65, 0.65]) T.box('gold', s - 0.05, s + 0.05, o - 0.05, o + 0.05, y + 1.2, y + 2.2); T.bar('skin', [3, 0, y + 1.1], [0.4, 0, y + 1.1], 0.52, 16); T.cyl('skin', 0.9, 0, y + 1.5, 0.12, 0.3, 0.75, 14); for (const s of [0.6, 1.4, 2.2]) k.close(() => T.bar('gold', [s, 0, y + 1.1], [s + 0.09, 0, y + 1.1], 0.54, 18)); T.box('skin', 0.2, 4.8, -0.5, 0.5, y + 0.4, y + 0.6); T.prism('steel', [[-0.9, y + 0.15], [0.3, y + 0.15], [0.3, y + 0.8]], 0.6, -0.6); for (const [s, r] of [[1, 0.32], [2, 0.42], [3, 0.42]]) for (const o of [-0.62, 0.62]) T.bar('red', [s, o - 0.05, y + r], [s, o + 0.05, y + r], r, 16) }
}
/** pedal boats on the lake, floating at the given height */
export function boats(level: (x: number, z: number) => number | null) {
  const k = new Kit(); let n = 0;
  for (const [x, z, ry, m] of [[1424, -2140, 0.4, 'yellow'], [1434, -2128, 1.9, 'duct'], [1418, -2122, 2.7, 'yellow'], [1444, -2142, -0.7, 'red']] as const) {
    const y = level(x, z); if (y === null) continue; n++; const c = Math.cos(ry), s = Math.sin(ry), at = (a: number, b: number): P2 => [x + a * c + b * s, z - a * s + b * c], box = (q: typeof m | 'white' | 'steel', a: number, b: number, h: number, w: number, t: number, d: number) => { const p = at(a, b); k.box(q, p[0], y + h, p[1], w, t, d, ry) };
    for (const a of [-0.65, 0.65]) box(m, a, 0, -0.12, 0.5, 0.45, 2.9); box(m, 0, 0, 0.12, 1.7, 0.16, 2.6); box('white', 0, -0.3, 0.28, 1.4, 0.35, 0.5); box('white', 0, -0.6, 0.5, 1.4, 0.55, 0.12); for (const a of [-0.8, 0.8]) for (const b of [-1, 0.9]) box('steel', a, b, 0.28, 0.05, 1.55, 0.05); box(m === 'yellow' ? 'yellow' : m, 0, 0, 1.83, 2, 0.07, 2.4);
  }
  return n ? k.build('boats') : null;
}
