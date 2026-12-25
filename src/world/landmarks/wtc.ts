import { Front, inset, Kit, type Mat, type P2 } from './kit';
import { along, groundOf, SHERATON_PODIUM, SHERATON_TOWER, strip, WTC } from './outlines';

const FLOOR = 3.9;
/** boxes laid end to end along a bent line */
const run = (k: Kit, m: Mat, line: P2[], out: number, deep: number, y0: number, y1: number) => { for (let i = 0; i + 1 < line.length; i++) { const f = new Front(k, line[i], line[i + 1]); f.box(m, -0.05, f.L + 0.05, out, out + deep, y0, y1) } };
const len = (l: P2[]) => l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0);

/**
 * World Trade Center: a slab with one hollow and one bulging face, in green glass with a pale line at every floor. The deep framed
 * opening high on the lake side, the grey service floor on the other, the thin roof edge, helipad and sign follow drone footage.
 */
export function wtc() {
  const k = new Kit(), { lo, y: Y } = groundOf(WTC), top = Y + 124, T = inset(WTC, 2.2), lake = T.slice(4, 11), north = [...T.slice(13), T[0]], y0 = Y + 13, y1 = top - 7.8;
  const lines = Math.ceil(y0 / FLOOR), nF = Math.floor(y1 / FLOOR);
  // ---- foot: lobby glass behind columns, a wide flat canopy
  k.walls('granite', inset(WTC, -0.1), lo - 0.5, Y + 0.6); k.slab('paving', inset(WTC, -0.1), Y + 0.6); k.walls('glassTower', inset(WTC, 1.4), Y + 0.6, y0 - 1.6); k.walls('whitePanel', inset(WTC, -1.2), y0 - 2.2, y0); k.slab('whitePanel', inset(WTC, -1.2), y0); k.slab('white', inset(WTC, -1.2), y0 - 2.2, [], true);
  const rim = inset(WTC, -0.7), RL = [...rim, rim[0]], total = len(RL); for (let s = 2; s < total; s += 7.4) { const q = along(RL, s, s + 0.1)[0]; if (q) k.cyl('whitePanel', q[0], lo - 0.4, q[1], 0.55, 0.55, y0 - 1.8 - lo, 18) }
  // ---- glass shaft with a pale sunshade at each floor
  k.walls('glassTower', T, y0, y1); const loop = [...T, T[0]];
  for (let i = lines; i <= nF; i++) { const y = i * FLOOR; if (i % 4 === lines % 4) run(k, 'white', loop, 0, 0.42, y - 0.16, y + 0.1); else k.close(() => run(k, 'white', loop, 0, 0.34, y - 0.1, y + 0.06)) }
  // corner blades from the foot to above the roof
  for (const i of [4, 10, 13, 0]) { const p = T[i], a = T[(i + 17) % 18], b = T[(i + 1) % 18], cx = (a[0] + b[0]) / 2 - p[0], cz = (a[1] + b[1]) / 2 - p[1], L = Math.hypot(cx, cz) || 1; k.box('whitePanel', p[0] - (cx / L) * 0.25, y0, p[1] - (cz / L) * 0.25, 1.15, top - y0 - 0.6, 1.15, Math.atan2(cx, cz)) }
  // the narrow ends: a dark slot with balconies
  for (const [a, b] of [[T[10], T[13]], [T[0], T[4]]] as const) { const f = new Front(k, a, b); k.close(() => { for (let i = lines; i < nF; i++) { const y = i * FLOOR, m = f.L / 2; f.box('white', m - 1.7, m + 1.7, -3.2, 0.5, y - 0.12, y + 0.05); f.box('steel', m - 1.7, m + 1.7, 0.45, 0.5, y + 0.95, y + 1.02); f.box('glassClear', m - 1.7, m + 1.7, 0.46, 0.49, y + 0.1, y + 0.95) } }) }
  // ---- grey service floor on the outer side
  { const i = Math.round((Y + 70) / FLOOR), s1 = len(north); run(k, 'steel', along(north, 1, s1 - 1), 0.02, 0.5, i * FLOOR, i * FLOOR + FLOOR - 0.1); k.close(() => { for (let q = 0; q < 8; q++) run(k, 'metalDark', along(north, 1.2, s1 - 1.2), 0.5, 0.1, i * FLOOR + 0.3 + q * 0.44, i * FLOOR + 0.42 + q * 0.44) }) }
  // ---- framed openings on the lake side
  const LL = len(lake), snap = (v: number) => Math.round((Y + v) / FLOOR) * FLOOR;
  for (const [a, b, h0, h1] of [[LL * 0.17, LL * 0.38, 80, 113], [LL * 0.62, LL * 0.97, 12, 30]] as const) {
    const q0 = snap(h0), q1 = snap(h1), t = 0.7; strip(k, 'metalDark', lake, a, b, 0.02, 0.1, q0, q1); strip(k, 'glassTower', lake, a + t, b - t, 0.12, 0.08, q0 + t, q1 - t);
    strip(k, 'white', lake, a, b, 0, 1.5, q1 - t, q1); strip(k, 'white', lake, a, b, 0, 1.5, q0, q0 + t); strip(k, 'white', lake, a, a + t, 0, 1.5, q0, q1); strip(k, 'white', lake, b - t, b, 0, 1.5, q0, q1);
    k.close(() => { for (let y = q0 + FLOOR; y < q1 - 1; y += FLOOR) { strip(k, 'white', lake, a + t, b - t, 0.2, 0.9, y - 0.12, y + 0.08); strip(k, 'glassClear', lake, a + t, b - t, 1.04, 0.04, y + 0.08, y + 1.05) } });
  }
  // ---- open floor under the roof, then the thin roof edge; the sign hangs in a band on the outer side
  k.slab('whitePanel', T, y1); k.walls('glassTower', inset(WTC, 5.2), y1, top - 1.4); for (let s = 1.5; s < len(loop); s += 5.6) { const q = along(loop, s, s + 0.1, 0.8)[0]; if (q) k.box('white', q[0], y1, q[1], 0.42, top - 1.4 - y1, 0.42) }
  k.close(() => { for (const h of [1.1, 2.3, 3.5]) run(k, 'steel', loop, -0.4, 0.09, y1 + h, y1 + h + 0.09) });
  k.walls('whitePanel', inset(WTC, -0.4), top - 1.4, top - 0.5); k.slab('whitePanel', inset(WTC, -0.4), top - 1.4, [], true); k.slab('whitePanel', inset(WTC, -0.4), top - 0.5, [inset(WTC, 1.6)]); k.walls('whitePanel', inset(WTC, 1), top - 0.5, top + 1); k.wallsIn('white', inset(WTC, 1.6), top - 1.6, top + 1); k.slab('white', inset(WTC, 1), top + 1, [inset(WTC, 1.6)]); k.slab('roofDeck', inset(WTC, 1.3), top - 1.6);
  run(k, 'whitePanel', along(north, 0, len(north)), 0.1, 0.5, y1 + 0.5, top - 1.4); k.signAlong('WORLD TRADE CENTER BENGALURU', north, 0.75, y1 + 3.4, 4.1, '#24505a', '700 100px Arial, sans-serif', true);
  // ---- helipad on its drum, then plant
  const hx = 1419, hz = -2227, hy = top + 2.4; k.cyl('white', hx, top - 1.6, hz, 7.5, 7.5, 3.2, 40); k.cyl('white', hx, hy - 0.8, hz, 12.4, 12.4, 0.8, 56); k.cyl('helipad', hx, hy, hz, 12, 12, 0.06, 56); k.cyl('yellow', hx, hy + 0.03, hz, 10.6, 10.6, 0.05, 56); k.cyl('helipad', hx, hy + 0.04, hz, 10, 10, 0.06, 56);
  for (const o of [-2.6, 2.6]) k.box('orange', hx + o * 0.94, hy + 0.06, hz + o * 0.34, 1.5, 0.06, 8.4, -0.35); k.box('orange', hx, hy + 0.06, hz, 3.8, 0.06, 1.5, -0.35);
  k.close(() => { for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, b = ((i + 1) / 24) * Math.PI * 2, R = 13.4; k.bar('steel', [hx + Math.cos(a) * 12.3, hy - 0.2, hz + Math.sin(a) * 12.3], [hx + Math.cos(a) * R, hy + 0.15, hz + Math.sin(a) * R], 0.05); k.bar('steel', [hx + Math.cos(a) * R, hy + 0.15, hz + Math.sin(a) * R], [hx + Math.cos(b) * R, hy + 0.15, hz + Math.sin(b) * R], 0.05) } });
  k.box('whitePanel', 1446, top - 1.6, -2216, 14, 4.6, 9, 0.35); k.box('concrete', 1460, top - 1.6, -2209, 8, 5.4, 6, 0.4);
  for (let i = 0; i < 4; i++) { const x = 1440 + i * 6.2, z = -2233 + i * 2.5; k.box('steel', x, top - 1.6, z, 4.6, 2.5, 3.2, 0.35); k.cyl('metalDark', x, top + 0.9, z, 1.1, 1.1, 0.5) }
  for (const [x, z] of [[1398, -2238], [1402, -2215]]) k.box('steel', x, top - 1.6, z, 4, 2.2, 4); k.cyl('white', 1455, top + 3.8, -2210, 1.6, 1.6, 2.4); k.cyl('steel', 1461, top + 3.8, -2208, 0.3, 0.08, 14, 8);
  k.close(() => { for (const [x, z, r] of [[1450, -2214, 1.1], [1443, -2219, 0.8]]) { k.cyl('steel', x, top + 3, z, 0.07, 0.07, 1.4, 6); k.cyl('white', x, top + 4.2, z, 0.1, r, 0.5, 18) } });
  // gate to the lobby on the lake side
  { const m = along(lake, LL * 0.46, LL * 0.46 + 14), f = new Front(k, m[m.length - 1], m[0]); f.box('whitePanel', -2, f.L + 2, -9, -1, Y + 5.6, Y + 6.1); k.close(() => { for (const s of [0, f.L]) for (const o of [-8.4]) f.cyl('steel', s, o, lo - 0.3, 0.2, 0.2, Y + 5.6 - lo + 0.3, 14) }) }
  return k.build('wtc');
}

/** Sheraton Grand: a white grid of deep windows to the north, blue glass towards the lake, on a black stone podium */
export function sheraton() {
  const k = new Kit(), { lo, y: Y } = groundOf(SHERATON_PODIUM), P = SHERATON_PODIUM, H = 59, t = inset(SHERATON_TOWER, 2.4);
  k.walls('concrete', P, lo - 0.5, Y); k.extrude('granite', P, Y, Y + 14); k.walls('glassHotel', inset(P, -0.12), Y + 0.8, Y + 5.6); k.walls('granite', inset(P, -0.5), Y + 13.5, Y + 14.4); k.slab('granite', inset(P, -0.5), Y + 14.4, [inset(P, 0.4)]); k.walls('granite', inset(P, -0.4), Y + 5.6, Y + 6.3);
  k.close(() => { P.forEach((a, i) => { const f = new Front(k, P[(i + 1) % 5], a), n = Math.floor(f.L / 6.2); for (let q = 0; q < n; q++) { const s = (q + 0.5) * (f.L / n); if (q % 3 !== 1) f.box('glassHotel', s - 2, s + 2, -0.16, -0.05, Y + 8, Y + 11.6); f.box('metalDark', s - 2.95, s - 2.85, -0.2, 0, Y + 0.8, Y + 13.5) } }) });
  k.extrude('glassHotel', t, Y + 14, Y + H);
  // the white grid: every window sits deep between posts and slabs; some bays are closed, as on the real front
  const grid = (a: P2, b: P2, bays: number) => { const f = new Front(k, a, b), rows = 11, ph = (H - 15.5) / rows, w = f.L / bays, sg = -1; for (let r = 0; r <= rows; r++) f.box('whitePanel', -0.3, f.L + 0.3, 0, sg * 0.9, Y + 14.4 + r * ph - 0.55, Y + 14.4 + r * ph + 0.55); for (let c = 0; c <= bays; c++) f.box('whitePanel', c * w - 0.75, c * w + 0.75, 0, sg * 0.88, Y + 14, Y + H); k.close(() => { for (let r = 0; r < rows; r++) for (let c = 0; c < bays; c++) if ((r * 7 + c * 5) % 11 < 2) f.box('whitePanel', c * w + 0.75, (c + (r % 2 ? 0.55 : 1)) * w - 0.3, 0, sg * 0.8, Y + 14.9 + r * ph, Y + 14 + (r + 1) * ph) }) };
  grid(t[2], t[1], 15); grid(t[3], t[2], 9); // north and west
  k.walls('whitePanel', inset(SHERATON_TOWER, 1.6), Y + H - 1, Y + H + 2); k.wallsIn('white', inset(SHERATON_TOWER, 2.2), Y + H - 1, Y + H + 2); k.slab('white', inset(SHERATON_TOWER, 1.6), Y + H + 2, [inset(SHERATON_TOWER, 2.2)]); k.box('whitePanel', 1318.7, Y + H, -2258, 26, 5, 18); k.box('granite', 1318.7, Y + H + 5, -2258, 26.6, 0.4, 18.6); for (let i = 0; i < 4; i++) { k.box('steel', 1294 + i * 4.6, Y + H, -2250, 3.6, 2, 3); k.cyl('metalDark', 1294 + i * 4.6, Y + H + 2, -2250, 1, 1, 0.4, 16) }
  k.box('granite', 1300, Y + 5.6, -2219, 22, 0.6, 11); for (const x of [1291, 1309]) k.cyl('granite', x, lo, -2214.5, 0.5, 0.5, Y - lo + 5.6, 16); k.box('glassClear', 1335, Y + 14.4, -2230, 30, 1.1, 0.06);
  k.sign('Sheraton Grand', 1318.7, Y + H - 4.5, -2239.1, 4.4, 0, '#fff4dd'); k.sign('Sheraton', 1284.6, Y + H - 4.5, -2258, 4.4, -Math.PI / 2, '#fff4dd');
  return k.build('sheraton');
}
