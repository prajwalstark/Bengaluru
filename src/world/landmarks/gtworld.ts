import * as THREE from 'three';
import { Front, inset, Kit, storeBase, type Mat, type P2 } from './kit';
import { groundOf, GT, steps } from './outlines';

/** flat ring between two ovals of the same centre, with its inner edge as a curved front */
export function oval(k: Kit, m: Mat, x: number, z: number, rx: number, rz: number, outer: P2[], y: number, t: number, edge: Mat) {
  const N = 40, ring = (g: number): P2[] => Array.from({ length: N }, (_, i) => [x + Math.cos((i / N) * Math.PI * 2) * (rx + g), z + Math.sin((i / N) * Math.PI * 2) * (rz + g)]);
  k.slab(m, outer, y, [ring(0)]); k.slab('white', outer, y - t, [ring(0)], true); k.wallsIn(edge, ring(0), y - t, y + 0.12); return ring;
}

/** moving stairs from (x0, y0, z0) up to (x1, y1, z1) */
export function escalator(k: Kit, a: [number, number, number], b: [number, number, number], w = 1.3) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dz), ry = Math.atan2(dx, dz), rx = -Math.atan2(dy, L), len = Math.hypot(L, dy), m: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], sx = Math.cos(ry), sz = -Math.sin(ry);
  k.add('metalDark', new THREE.BoxGeometry(w, 0.5, len), m[0], m[1] - 0.25, m[2], ry, rx); k.close(() => { for (const s of [-1, 1]) { k.add('glassClear', new THREE.BoxGeometry(0.04, 0.95, len * 0.97), m[0] + sx * s * w * 0.52, m[1] + 0.5, m[2] + sz * s * w * 0.52, ry, rx); k.add('skin', new THREE.BoxGeometry(0.1, 0.07, len), m[0] + sx * s * w * 0.52, m[1] + 1, m[2] + sz * s * w * 0.52, ry, rx) } const n = Math.round(dy / 0.2); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; k.box('steel', a[0] + dx * t, a[1] + dy * t - 0.06, a[2] + dz * t, w * 0.92, 0.12, L / n + 0.02, ry) } });
}

/** glass wall held by a grid of slim posts, seen through from both sides */
export function curtain(f: Front, s0: number, s1: number, o: number, y0: number, y1: number, bay: number, row: number, m: Mat = 'metalDark') {
  f.box('glassFront', s0, s1, o - 0.02, o + 0.02, y0, y1); const n = Math.max(1, Math.round((s1 - s0) / bay)), q = Math.max(1, Math.round((y1 - y0) / row));
  f.k.close(() => { for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; f.box(m, s - 0.035, s + 0.035, o - 0.16, o + 0.04, y0, y1) } for (let i = 0; i <= q; i++) { const y = y0 + ((y1 - y0) * i) / q; f.box(m, s0, s1, o - 0.1, o + 0.04, y - 0.03, y + 0.03) } });
}

/**
 * GT World Mall after photographs of it: a glass hall framed in grey on Magadi Road, a long curved white roof over a tilted
 * glass band that juts out above it, and a plain white block of signs at the other end. Shops and brands are not shown.
 */
export function gtworld() {
  const k = new Kit(), { lo, hi } = groundOf(GT), Y = hi + 0.12, H = 21, f = new Front(k, GT[0], GT[1]), A = 20.5, B = 47.5, T = 12.6;
  // walls: the frontage is open where the glass hall stands
  k.walls('whitePanel', GT, Y, Y + H, [[0, A, B, T]]); k.walls('granite', inset(GT, -0.06), lo - 0.5, Y + 0.7, [[0, A - 0.1, B + 0.1, 9]]); k.walls('concrete', GT, lo - 0.5, Y); k.wallsIn('mallWall', inset(GT, 0.4), Y, Y + H - 0.5, [[0, A, B, T]]);
  { const p = f.at((A + B) / 2, 0.1); steps(k, p[0], p[1], f.n[0], f.n[1], 21, Y) }
  // ---- glass hall in its grey frame
  f.box('granite', A - 2.3, A, -0.6, 1.3, lo - 0.3, Y + T + 0.6); f.box('granite', B, B + 1.9, -0.6, 1.3, lo - 0.3, Y + T + 0.6); f.box('granite', A - 2.3, B + 1.9, -0.6, 1.3, Y + T - 1.5, Y + T + 0.6);
  curtain(f, A, B, 0.35, Y + 5, Y + T - 1.5, 1.95, 1.9); for (const [a, b] of [[A, A + 4.6], [B - 4.6, B]]) curtain(f, a, b, 0.35, Y, Y + 5, 1.55, 2.5); f.box('metalDark', A, B, 0.2, 0.5, Y + 4.8, Y + 5.05);
  f.board([{ t: 'ಜಿ.ಟಿ. ವರ್ಲ್ಡ್ ಮಾಲ್', kn: true, weight: 600 }], (A + B) / 2, 1.34, Y + T - 1.25, 13, 1.5, null, 0.55);
  // canopy: glass on steel ribs, hung from the wall
  const c0 = A + 3, c1 = B - 3, cy = Y + 5.2; f.box('glassClear', c0, c1, 0.5, 6.4, cy + 0.12, cy + 0.17); for (const o of [0.7, 2.6, 4.5, 6.3]) f.box('white', c0, c1, o - 0.09, o + 0.09, cy - 0.12, cy + 0.12); for (let s = c0; s <= c1 + 0.1; s += (c1 - c0) / 8) f.box('white', s - 0.05, s + 0.05, 0.5, 6.4, cy - 0.2, cy + 0.08);
  for (const s of [c0 + 2.4, (c0 + c1) / 2, c1 - 2.4]) { f.bar('white', [s, 5.8, cy + 0.1], [s - 1.6, 0.6, cy + 5], 0.09, 8); f.bar('white', [s, 5.8, cy + 0.1], [s + 1.6, 0.6, cy + 5], 0.09, 8) }
  f.board([{ t: 'G.T. WORLD MALL', weight: 450 }], (A + B) / 2, 6.45, cy + 0.2, 13.5, 1.5, null, 0.6);
  k.close(() => { for (const s of [c0, c1]) { f.box('granite', s - 2.6, s + 0.4, 5.6, 8.4, lo - 0.3, Y - 0.35); const p = f.at(s - 1.1, 7); k.dome('green', p[0], Y - 0.4, p[1], 1.25, 0.9, 12) } });
  // ---- curved roof and the tilted glass under it; the profile is drawn along the street
  const roofY = Y + 25.4, prof: P2[] = [[46.8, Y + T + 0.6], [46.8, roofY - 0.4], [34, roofY], [20, roofY - 0.2], [6, roofY - 1]];
  for (let i = 0; i <= 9; i++) { const a = Math.PI / 2 + (i / 9) * Math.PI * 0.62, r = 3.4; prof.push([1.8 + Math.cos(a) * r, roofY - 1.25 - r + Math.sin(a) * r]) } prof.push([-0.25, Y + T + 0.6]);
  const skin = (g: number): P2[] => prof.slice(1, -1).map(([s, y], i, l) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [s - ((b[1] - a[1]) / L) * g * -1, y - ((b[0] - a[0]) / L) * g] });
  f.prism('glassMall', prof, 1.7, -56, 'glassMall', 'whitePanel'); // the glass body
  f.prism('whitePanel', [...skin(0.05), ...skin(0.55).reverse()], 2.6, -56.4); // the white shell wrapped over it
  f.box('white', -0.4, 46.9, -0.6, 2.2, Y + T + 0.2, Y + T + 0.75);
  // the glass band is broken by the frame of the shell on the street side
  k.close(() => { for (let s = 1.4; s < 46; s += 1.9) f.box('metalDark', s - 0.04, s + 0.04, 1.7, 1.86, Y + T + 0.7, roofY - 1.5); for (const y of [4, 7.9]) f.box('white', 1, 46.8, 1.7, 1.95, Y + T + y, Y + T + y + 0.22); for (const o of [-10, -21, -32, -43]) { f.box('metalDark', 12, 40, o - 0.45, o + 0.45, roofY + 0.25, roofY + 0.62); f.box('glassClear', 12.2, 39.8, o - 0.35, o + 0.35, roofY + 0.62, roofY + 0.68) } });
  // ---- white block with the signs of the shops
  f.box('whitePanel', B + 1.9, f.L + 0.3, -13, 0.7, Y - 0.4, Y + 23.6); f.box('white', B + 1.7, f.L + 0.5, -13.2, 0.95, Y + 23.6, Y + 24); f.box('whitePanel', 57, 66, -10, -2, Y + 24, Y + 27.2); f.box('white', 56.7, 66.3, -10.3, -1.7, Y + 27.2, Y + 27.5);
  const col = (s: number, list: [string, string, string, string][]) => list.forEach(([kn, en, bg, ink], i) => { const y = Y + 19.6 - i * 2.75 - (i > 1 ? 1.2 : 0); f.box('metalDark', s - 2.95, s + 2.95, 0.7, 0.84, y - 0.06, y + 2.26); f.board([{ t: kn, kn: true, color: ink, size: 1.1 }, { t: en, color: ink }], s, 0.87, y, 5.7, 2.2, bg, 0.5) });
  col(B + 5.4, [['ಚಿತ್ರಮಂದಿರ', 'CINEMAS', '#16130a', '#f2c230'], ['ದಿನಸಿ ಮಾರುಕಟ್ಟೆ', 'SUPERMARKET', '#b3161c', '#ffffff'], ['ಉಡುಪು', 'FASHION', '#d9d9dc', '#26348c'], ['ಪಾದರಕ್ಷೆ', 'FOOTWEAR', '#33363b', '#ffffff'], ['ಪುಸ್ತಕ', 'BOOKS', '#ffffff', '#c22128']]);
  col(f.L - 4.4, [['ಆಟದ ವಲಯ', 'GAMES', '#101114', '#ffffff'], ['ಆಹಾರ ಮಳಿಗೆ', 'FOOD COURT', '#c0202a', '#ffffff'], ['ಎಲೆಕ್ಟ್ರಾನಿಕ್ಸ್', 'ELECTRONICS', '#0c7c86', '#ffffff'], ['ಆಭರಣ', 'JEWELLERY', '#4a0d2a', '#f0cf7a'], ['ಆಟಿಕೆ', 'TOYS', '#1c5fae', '#ffe14a']]);
  k.close(() => { for (let i = 0; i < 5; i++) { const y = Y + 5.4 + i * 3.7; f.box('glassMall', B + 9.6, B + 12.4, 0.66, 0.76, y, y + 1.1); f.box('white', B + 9.4, B + 12.6, 0.7, 0.95, y - 0.12, y); f.box('white', B + 9.4, B + 12.6, 0.7, 1.1, y + 1.1, y + 1.2) } });
  // posters between the corner and the glass hall
  f.box('metalDark', 3.4, 16.9, 0, 0.3, Y + 6.2, Y + 11.9); f.board([{ t: 'ಹಬ್ಬದ ಸಂಭ್ರಮ', kn: true, size: 1.3, color: '#fff3c4' }, { t: 'FESTIVE SEASON', size: 0.7 }], 10.15, 0.33, Y + 6.35, 13.2, 5.4, '#b01e23', 0.35);
  for (const [s, bg, a, b] of [[6.6, '#1d62a8', 'ಉಚಿತ ವೈ-ಫೈ', 'FREE WI-FI'], [13.6, '#23262b', 'ವಾಹನ ನಿಲುಗಡೆ', 'PARKING']] as const) { f.box('metalDark', s - 3.2, s + 3.2, 0, 0.3, Y + 1.7, Y + 5.2); f.board([{ t: a, kn: true }, { t: b, size: 0.8 }], s, 0.33, Y + 1.8, 6.2, 3.3, bg, 0.35) }
  // ---- roof behind the curve: plant, blue air ducts, a playing field with its fence, stair house
  const hole: P2[] = [[925, 2060], [952, 2060], [952, 2082], [925, 2082]]; k.slab('roofDeck', GT, Y + H, [hole]); k.walls('whitePanel', GT, Y + H, Y + H + 1.1, [[0, 0, f.L, 0]]); k.wallsIn('white', inset(GT, 0.3), Y + H, Y + H + 1.1);
  const g = (s: number, o: number) => f.at(s, o); for (const [s0, s1, o0, o1, y] of [[49, 51.5, -14, -46, 2.2], [52, 66, -16, -18, 1.4], [52, 54, -18, -40, 1.4]]) f.box('duct', s0, s1, o1, o0, Y + H + y - 1.6, Y + H + y + 0.2);
  f.box('lawn', 55.5, 68, -46, -20, Y + H + 0.05, Y + H + 0.12); k.close(() => { for (let i = 0; i <= 6; i++) for (const s of [55.5, 68]) f.cyl('steel', s, -20 - i * 4.33, Y + H, 0.05, 0.05, 5.5, 6); for (const y of [1.8, 3.6, 5.4]) { for (const s of [55.5, 68]) f.box('steel', s - 0.02, s + 0.02, -46, -20, Y + H + y, Y + H + y + 0.04); for (const o of [-20, -46]) f.box('steel', 55.5, 68, o - 0.02, o + 0.02, Y + H + y, Y + H + y + 0.04) } for (let i = 0; i < 4; i++) { const p = g(52.8, -44 - i * 3.4); k.box('steel', p[0], Y + H, p[1], 2.4, 1.9, 2.4, f.ry); k.cyl('metalDark', p[0], Y + H + 1.9, p[1], 0.9, 0.9, 0.25, 16) } });
  storeBase.storeB.value = Y;
  // ---- inside: five floors of shops around an oval void
  k.slab('lobbyFloor', inset(GT, 0.02), Y + 0.04); const ox = 938.5, oz = 2071, rx = 13, rz = 10.4;
  for (let q = 0; q < 4; q++) {
    const y = Y + q * 5.1, w = q ? 3 : 0, r: P2[] = [[925 - w, 2060 - w], [952 + w, 2060 - w], [952 + w, 2082 + w], [925 - w, 2082 + w]];
    // the north-west corner stays open at ground level for the way in
    k.walls('storeB', r, y, y + 4.8, q ? [] : [[0, 0, 12, 4.8], [3, 10, 22, 4.8]], true);
    if (q) { const ring = oval(k, 'lobbyFloor', ox, oz, rx, rz, r, y, 0.75, 'white'); k.wallsIn('purple', ring(-0.02), y - 0.5, y - 0.4); k.walls('glassClear', ring(-0.02), y + 0.1, y + 1.1); k.close(() => { const R = ring(0); R.forEach((p, i) => { const b = R[(i + 1) % R.length]; k.bar('steel', [p[0], y + 1.12, p[1]], [b[0], y + 1.12, b[1]], 0.035, 5) }) }) }
  }
  k.box('mallWall', ox, Y + H - 0.1, oz, 33, 0.3, 28); for (let i = -2; i <= 2; i++) k.box('lightPanel', ox + i * 5, Y + H - 0.16, oz, 0.5, 0.06, 18); k.close(() => { for (let i = -5; i <= 5; i++) k.box('white', ox, Y + H - 0.7, oz + i * 2.4, 32, 0.5, 0.18) });
  for (const [x, z] of [[930, 2064], [947, 2064], [930, 2078], [947, 2078]]) { k.cyl('white', x + Math.sign(x - ox) * 6.4, Y, z + Math.sign(z - oz) * 5.6, 0.55, 0.55, H - 0.2, 20) }
  // hall between the street glass and the shops: a floor at every level, open to the front
  for (let q = 1; q < 3; q++) { f.box('lobbyFloor', A, B, -7, -4.6, Y + q * 5.1 - 0.5, Y + q * 5.1); f.box('glassClear', A, B, -4.62, -4.58, Y + q * 5.1, Y + q * 5.1 + 1.1); f.box('lightPanel', A + 1, B - 1, -6, -5.7, Y + q * 5.1 - 0.56, Y + q * 5.1 - 0.5) } f.box('mallWall', A, B, -8, 0.3, Y + T - 0.2, Y + T); f.box('lightPanel', A + 1, B - 1, -3, -2.7, Y + T - 0.26, Y + T - 0.2); f.box('mallWall', A, B, -7.2, -7, Y + 5.1, Y + T);
  escalator(k, [939, Y, 2077.6], [928.7, Y + 5.1, 2077.6]); escalator(k, [938, Y + 5.1, 2064.4], [948.3, Y + 10.2, 2064.4]);
  k.box('lobbyFloor', 933.2, Y + 4.7, 2064.4, 9.8, 0.4, 2.4); for (const z of [2063.2, 2065.6]) k.box('glassClear', 933.2, Y + 5.1, z, 9.8, 1.1, 0.05);
  k.cyl('white', ox, Y, oz, 2.2, 2.5, 0.7, 28); k.dome('green', ox, Y + 0.7, oz, 2.1, 1.1, 14); k.close(() => { for (let i = 0; i < 26; i++) { const a = i * 2.4, r = Math.sqrt(i / 26) * 9; k.cyl('steel', ox + Math.cos(a) * r, Y + 13 + (i % 5) * 0.9, oz + Math.sin(a) * r * 0.75, 0.012, 0.012, H - 13.4 - (i % 5) * 0.9, 4); k.add('lightPanel', new THREE.SphereGeometry(0.16, 8, 6), ox + Math.cos(a) * r, Y + 13 + (i % 5) * 0.9, oz + Math.sin(a) * r * 0.75) } });
  return k.build('gtworld');
}
