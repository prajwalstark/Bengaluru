// The film keeps the vehicles it was made with, riders included; the app draws those in world/agents/vehicles.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchStandard } from '../world/materials';
import { ball, column, skin, tube, type V3 } from '../world/agents/figure';

/** aPart: 0 instance paint, 1 fixed colour, 2 headlamp, 3 tail lamp, 4 glass, 5 interior light, 6 bright metal, 7 clothing (red channel picks the garment, the vehicle picks its colour) */
type Part = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
function part(g: THREE.BufferGeometry, p: Part, hex = 0xffffff) {
  if (!g.attributes.normal) g.computeVertexNormals(); const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new THREE.Color(hex), a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b, p], i * 4);
  q.setAttribute('aCol', new THREE.BufferAttribute(a, 4)); q.deleteAttribute('uv'); return q;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, p: Part, c?: number, rx = 0) => part(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), p, c);
const rod = (a: V3, b: V3, r: number, p: Part, c?: number, seg = 6) => part(tube([a, b], [r, r], seg), p, c);
/** garments of driver and passenger: shirt, trousers, helmet */
const WEAR = { shirt: 0x200000, legs: 0x600000, helmet: 0xa00000, shirt2: 0x400000, legs2: 0x800000 };
const BLACK = 0x0d0d0e, GREY = 0x3a3d40, STEEL = 0xa9aeb2;

/** tyre with a rounded shoulder and a spoked rim, standing on the ground; `side` faces the rim outwards (0 = both) */
function wheel(r: number, w: number, x: number, z: number, side = 0, spokes = 5, seg = 14, rim: number = STEEL) {
  const h = w / 2, prof: [number, number][] = [[r * 0.6, h], [r * 0.9, h], [r, h * 0.6], [r, -h * 0.6], [r * 0.9, -h], [r * 0.6, -h]], tyre = skin(prof.map(([q, X]) => Array.from({ length: seg }, (_, j): V3 => { const a = (j / seg) * Math.PI * 2; return [x + X, r + Math.sin(a) * q, z + Math.cos(a) * q] })), false), o = [part(tyre, 1, BLACK)];
  for (const s of side ? [side] : [-1, 1]) {
    const d = new THREE.CircleGeometry(r * 0.62, seg).rotateY((s * Math.PI) / 2).translate(x + s * h * 0.55, r, z); o.push(part(d, 1, 0x1a1b1d), part(new THREE.TorusGeometry(r * 0.6, r * 0.045, 4, seg).rotateY(Math.PI / 2).translate(x + s * h * 0.9, r, z), 6, rim), part(new THREE.CylinderGeometry(r * 0.14, r * 0.14, 0.02, 7).rotateZ(Math.PI / 2).translate(x + s * h * 0.8, r, z), 6, rim));
    for (let i = 0; i < spokes; i++) o.push(part(new THREE.BoxGeometry(0.014, r * 0.56, r * (spokes > 5 ? 0.07 : 0.17)).translate(0, r * 0.32, 0).rotateX((i / spokes) * Math.PI * 2 + 0.3).translate(x + s * h * 0.76, r, z), 6, rim));
  }
  return o;
}
/** half outline of a rounded body section, from the middle of the floor to the middle of the top: [share of half width, share of height] */
const SECTION: [number, number][] = [[0, 0], [0.8, 0], [0.95, 0.07], [0.985, 0.22], [1, 0.45], [0.99, 0.68], [0.955, 0.86], [0.88, 0.965], [0.72, 1], [0, 1.02]];
/** stations along the length: [z, half width, floor, top] */
const shell = (st: [number, number, number, number][]) => skin(st.map(([z, w, y0, y1]) => { const h = SECTION.map(([u, v]): V3 => [u * w, y0 + (y1 - y0) * v, z]); return [...h, ...h.slice(1, -1).reverse().map(([x, y, q]): V3 => [-x, y, q])].reverse() }));
/** rounded rectangle at one height: half width at the back and front, then the two ends */
function plan(y: number, wb: number, wf: number, z0: number, z1: number, r: number): V3[] {
  const o: V3[] = [], arc = (cx: number, cz: number, q: number, a0: number) => { for (let i = 0; i < 4; i++) { const a = a0 + (i / 3) * (Math.PI / 2); o.push([cx + Math.cos(a) * q, y, cz + Math.sin(a) * q]) } };
  arc(wf - r, z1 - r, r, 0); arc(-wf + r, z1 - r, r, Math.PI / 2); arc(-wb + r, z0 + r, r, Math.PI); arc(wb - r, z0 + r, r, Math.PI * 1.5); return o.reverse();
}
/** thin dark line round a body at z, for the gaps between panels */
function seam(z: number, w: number, y0: number, y1: number) { const o: V3[][] = [-0.004, 0.004].map((d) => SECTION.slice(2, 8).map(([u, v]): V3 => [u * w + 0.004, y0 + (y1 - y0) * v, z + d])); const a = skin(o, false, false), b = a.clone().scale(-1, 1, 1), i = b.index!.array; for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]; b.computeVertexNormals(); return [part(a, 1, 0x101112), part(b, 1, 0x101112)] }

interface CarSpec { L: number; W: number; belt: number; roof: number; hood: number; wind: number; rear: number; tail: number; boot: number; clad?: boolean; rails?: boolean; floor?: number }
function car(s: CarSpec) {
  const f = s.L / 2, b = -f, w = s.W / 2, g = s.floor ?? 0.2, r = s.clad ? 0.345 : 0.31, ax = s.L * 0.31, o: THREE.BufferGeometry[] = [], deck = s.boot < s.tail - 0.1 ? 0.03 : 0.0;
  o.push(part(shell([[b, w * 0.8, g + 0.2, s.belt - 0.3], [b + 0.05, w * 0.92, g + 0.09, s.belt - 0.12], [b + 0.2, w * 0.975, g + 0.03, s.belt - 0.03 - deck], [s.tail + 0.1, w, g, s.belt - deck], [-0.2, w, g, s.belt], [s.wind - 0.1, w, g, s.belt], [s.wind + 0.2, w * 0.99, g, s.belt - 0.035], [f - 0.62, w * 0.975, g, s.hood + 0.015], [f - 0.3, w * 0.94, g + 0.01, s.hood - 0.04], [f - 0.11, w * 0.86, g + 0.05, s.hood - 0.14], [f - 0.02, w * 0.74, g + 0.1, s.hood - 0.28], [f, w * 0.64, g + 0.16, s.hood - 0.4]]), 0));
  // glasshouse, roof skin and pillars
  const y1 = s.roof - 0.07, zf = s.wind - 0.74, zr = s.rear + 0.02, half = (k: number) => w * (0.925 - 0.165 * k), gl = (k: number, y = s.belt - 0.03 + (y1 - s.belt + 0.03) * k) => plan(y, half(k) * 0.97, half(k) * 0.96, s.tail + (zr - s.tail) * k, s.wind + (zf - s.wind) * k, 0.13);
  o.push(part(skin([gl(0), gl(0.35), gl(0.7), gl(1)], false), 4, 0x0c1216)); o.push(part(skin([plan(y1 - 0.02, half(1) + 0.012, half(1) + 0.012, zr - 0.02, zf + 0.03, 0.15), plan(s.roof - 0.015, half(1) - 0.03, half(1) - 0.03, zr + 0.06, zf - 0.09, 0.16), plan(s.roof + 0.012, half(1) - 0.16, half(1) - 0.16, zr + 0.24, zf - 0.3, 0.16)]), 0));
  for (const x of [-1, 1]) {
    const P = (k: number, z0: number, z1: number, e = 0.004): V3 => [x * (half(k) + e), s.belt - 0.03 + (y1 - s.belt + 0.03) * k, z0 + (z1 - z0) * k], corner = 0.05;
    o.push(part(tube([[x * (half(0) - corner), s.belt - 0.03, s.wind - 0.03], [x * (half(1) - corner), y1, zf - 0.01]], [0.035, 0.03], 6), 0), part(tube([[x * (half(0) - corner), s.belt - 0.03, s.tail + 0.04], [x * (half(1) - corner), y1, zr + 0.04]], [0.06, 0.05], 6), 0));
    const mid = (s.wind + s.tail) / 2 - 0.12, bz = Math.max(s.rear - 0.1, s.tail + 0.42); o.push(part(tube([P(0, mid, mid), P(1, mid - 0.06, mid - 0.06)], [0.034, 0.03], 5), 1, 0x111315), part(tube([P(0, bz, bz), P(1, bz + 0.12, bz + 0.12)], [0.05, 0.045], 5), 0));
    // chrome or black line under the windows, door handles, mirrors
    o.push(part(tube([[x * (w * 0.935), s.belt - 0.012, s.tail + 0.15], [x * (w * 0.94), s.belt - 0.008, s.wind - 0.12]], [0.012, 0.012], 4), 1, 0x17181a)); for (const z of [mid + 0.16, bz + 0.2]) o.push(part(ball(0.018, 0.016, 0.075, x * w * 1.0, s.belt - 0.16, z, 6), 0));
    o.push(part(ball(0.085, 0.062, 0.05, x * (w + 0.075), s.belt + 0.075, s.wind - 0.3, 8), 0), part(ball(0.07, 0.048, 0.02, x * (w + 0.075), s.belt + 0.075, s.wind - 0.345, 6), 6, 0x9fb0b8), rod([x * w * 0.93, s.belt + 0.02, s.wind - 0.28], [x * (w + 0.04), s.belt + 0.06, s.wind - 0.3], 0.018, 1, BLACK, 4));
    // lamps wrap round the corners
    o.push(part(ball(0.165, 0.042, 0.14, x * w * 0.7, s.hood - 0.185, f - 0.165, 10), 2, 0xf4f6ff), part(ball(0.215, 0.068, 0.13, x * w * 0.7, s.hood - 0.19, f - 0.185, 10), 1, 0x1b1d20), part(ball(0.055, 0.04, 0.03, x * w * 0.62, g + 0.2, f - 0.06, 6), 6, 0xcfd6da));
    o.push(part(s.clad || deck === 0 ? ball(0.09, 0.17, 0.1, x * w * 0.86, s.belt - 0.22, b + 0.1, 8) : ball(0.2, 0.075, 0.1, x * w * 0.72, s.belt - 0.2, b + 0.1, 8), 3, 0x7a0d0b));
    // dark wheel arches, wheels, sills
    for (const z of [ax, -ax]) { const c = new THREE.CircleGeometry(r + (s.clad ? 0.1 : 0.055), 18).rotateY((x * Math.PI) / 2).translate(x * (w + 0.002), r + 0.015, z), a = c.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, Math.max(g + 0.015, a.getY(i))); o.push(part(c, 1, s.clad ? 0x1d1f21 : 0x060607), ...wheel(r, 0.2, x * (w - 0.085), z, x)) }
    o.push(part(ball(0.03, s.clad ? 0.075 : 0.045, ax - r - 0.06, x * (w - 0.012), g + 0.05, 0, 8), 1, 0x1a1b1d)); if (s.rails) o.push(part(tube([[x * half(1) * 0.86, s.roof - 0.02, zf - 0.2], [x * half(1) * 0.86, s.roof + 0.05, zf - 0.36], [x * half(1) * 0.86, s.roof + 0.05, zr + 0.36], [x * half(1) * 0.86, s.roof - 0.02, zr + 0.2]], [0.014, 0.016, 0.016, 0.014], 5), 6, 0x8d9296));
  }
  for (const z of [s.wind - 0.16, (s.wind + s.tail) / 2 - 0.12, Math.max(s.rear - 0.1, s.tail + 0.42) - 0.12]) o.push(...seam(z, w, g, s.belt));
  // grille, intake, badge, plates, wipers, rear bumper, exhaust, aerial
  o.push(part(ball(w * 0.5, 0.058, 0.05, 0, s.hood - 0.23, f - 0.05, 10), 1, 0x101113), part(ball(0.045, 0.035, 0.02, 0, s.hood - 0.22, f - 0.0, 8), 6, 0xd5dadd), part(ball(w * 0.62, 0.075, 0.06, 0, g + 0.13, f - 0.09, 10), 1, 0x141517), box(0.48, 0.105, 0.02, 0, g + 0.27, f + 0.012, 1, 0xe6e6e0), box(0.4, 0.05, 0.022, 0, g + 0.27, f + 0.014, 1, 0x1c1c1c));
  o.push(part(ball(w * 0.86, 0.1, 0.07, 0, g + 0.15, b + 0.07, 10), 1, 0x1a1b1d), box(0.48, 0.105, 0.02, 0, s.belt - 0.42, b + 0.0, 1, 0xe6e6e0), box(0.4, 0.05, 0.022, 0, s.belt - 0.42, b - 0.002, 1, 0x1c1c1c), rod([-0.45, g + 0.03, b + 0.2], [-0.45, g + 0.03, b + 0.02], 0.028, 6, 0x777c80));
  for (const x of [-0.3, 0.22]) o.push(rod([x, s.belt + 0.02, s.wind - 0.02], [x + 0.42, s.belt + 0.12, s.wind - 0.17], 0.008, 1, BLACK, 4)); o.push(rod([0, s.roof, zr + 0.25], [0, s.roof + 0.2, zr + 0.08], 0.006, 1, BLACK, 4));
  return mergeGeometries(o)!;
}

/** someone seated: hips at (z, y), hands on (hx, hy, hz), feet on the ground plane fy */
function rider(z: number, y: number, o: { shirt: Part; c: number; legs?: number; helmet?: boolean; hands: V3; feet: V3; skin?: number; lean?: number; knee?: V3; hair?: boolean }) {
  const sk = o.skin ?? 0x6b4630, L = o.lean ?? 0.06, sy = y + 0.5, sz = z + L, out: THREE.BufferGeometry[] = [], legs = o.legs ?? WEAR.legs;
  const lv: [number, number, number, number, number][] = [[y - 0.04, 0.165, 0.125, 0, 0], [y + 0.1, 0.155, 0.118, 0, 0.1], [y + 0.26, 0.16, 0.115, 0, 0.4], [y + 0.4, 0.178, 0.112, 0, 0.75], [y + 0.49, 0.17, 0.095, 0, 0.95], [y + 0.545, 0.09, 0.07, 0, 1.05]]; out.push(part(column(lv.map(([Y, a, b, x, k]) => [Y, a, b, x, z + k * L]), 10), o.shirt, o.c));
  const hz = sz + 0.04, hy = y + 0.72; out.push(part(tube([[0, y + 0.52, sz], [0, y + 0.64, hz - 0.01]], [0.052, 0.05], 7), 1, sk), part(ball(0.075, 0.105, 0.092, 0, hy, hz + 0.015, 9), 1, sk));
  if (o.helmet) out.push(part(ball(0.13, 0.135, 0.15, 0, hy + 0.035, hz, 10), 7, WEAR.helmet), part(ball(0.1, 0.055, 0.05, 0, hy + 0.01, hz + 0.115, 8), 4, 0x0c1216), part(ball(0.095, 0.045, 0.06, 0, hy - 0.06, hz + 0.09, 7), 7, WEAR.helmet));
  else { out.push(part(ball(0.083, 0.095, 0.1, 0, hy + 0.035, hz - 0.018, 9), 1, 0x120d0b)); if (o.hair) out.push(part(tube([[0, hy, hz - 0.1], [0, hy - 0.18, hz - 0.16], [0, hy - 0.4, hz - 0.17]], [0.045, 0.03, 0.012], 6), 1, 0x120d0b)) }
  for (const x of [-1, 1]) {
    const [hx, Y, Z] = o.hands, [fx, fy, fz] = o.feet, k: V3 = o.knee ? [x * o.knee[0], o.knee[1], o.knee[2]] : [x * 0.17, y + 0.06, z + 0.42], sh: V3 = [x * 0.175, sy - 0.05, sz], el: V3 = [x * (Math.max(hx, 0.2) + 0.06), (sy + Y) / 2 - 0.09, (sz + Z) / 2 - 0.05];
    out.push(part(tube([[x * 0.12, sy - 0.02, sz], sh, [(sh[0] + el[0]) / 2, (sh[1] + el[1]) / 2, (sh[2] + el[2]) / 2], el], [0.05, 0.056, 0.05, 0.044], 7), o.shirt, o.c), part(tube([el, [x * hx, Y + 0.01, Z - 0.03]], [0.037, 0.027], 6), 1, sk), part(ball(0.03, 0.026, 0.045, x * hx, Y + 0.01, Z, 6), 1, sk));
    out.push(part(tube([[x * 0.09, y + 0.02, z], [(x * 0.09 + k[0]) / 2, (y + k[1]) / 2 + 0.035, (z + k[2]) / 2], k, [(k[0] + x * fx) / 2, (k[1] + fy) / 2 + 0.03, (k[2] + fz) / 2 - 0.02], [x * fx, fy + 0.07, fz - 0.05]], [0.088, 0.08, 0.063, 0.056, 0.045], 7), 7, legs), part(ball(0.045, 0.042, 0.12, x * fx, fy + 0.03, fz + 0.02, 7), 1, 0x17120e));
  }
  return out;
}
/** gearless scooter */
function scooter(ridden: boolean) {
  const o: THREE.BufferGeometry[] = [...wheel(0.235, 0.095, 0, 0.63, 0, 5, 14), ...wheel(0.235, 0.1, 0, -0.58, 0, 5, 14)];
  // rear body, floor, apron, front mudguard
  o.push(part(shell([[-0.95, 0.07, 0.6, 0.74], [-0.86, 0.13, 0.5, 0.79], [-0.6, 0.175, 0.44, 0.8], [-0.3, 0.17, 0.36, 0.78], [-0.14, 0.13, 0.32, 0.7]]), 0), part(shell([[-0.2, 0.15, 0.27, 0.35], [0.3, 0.17, 0.26, 0.34], [0.42, 0.14, 0.28, 0.4]]), 1, GREY));
  o.push(part(skin([[0.34, 0.15, 0.46], [0.5, 0.19, 0.5], [0.72, 0.2, 0.47], [0.9, 0.17, 0.41], [0.99, 0.1, 0.37]].map(([y, w, z]) => [[-w, y, z - 0.07], [-w * 0.6, y, z + 0.03], [0, y, z + 0.06], [w * 0.6, y, z + 0.03], [w, y, z - 0.07], [0, y, z - 0.1]].map((p) => p as V3).reverse())), 0), part(skin(Array.from({ length: 7 }, (_, i) => { const a = -0.35 + i * 0.4, R = 0.275; return [[-0.06, 0], [0, 0.03], [0.06, 0], [0, -0.012]].map(([x, h]): V3 => [x, 0.235 + Math.sin(a + 0.4) * (R + h), 0.63 + Math.cos(a + 0.4) * (R + h)]) })), 0));
  o.push(part(shell([[-0.84, 0.1, 0.79, 0.86], [-0.6, 0.15, 0.78, 0.9], [-0.25, 0.14, 0.77, 0.87], [-0.12, 0.09, 0.75, 0.82]]), 1, 0x131313), rod([0, 0.35, 0.58], [0, 0.98, 0.38], 0.03, 1, GREY), part(ball(0.13, 0.085, 0.11, 0, 1.03, 0.36, 9), 0), part(ball(0.075, 0.055, 0.05, 0, 1.035, 0.43, 8), 2, 0xf4f6ff), part(ball(0.09, 0.04, 0.035, 0, 0.7, -0.93, 7), 3, 0x7a0d0b), box(0.18, 0.1, 0.015, 0, 0.54, -0.93, 1, 0xe6e6e0, 0.2), box(0.13, 0.07, 0.015, 0, 0.62, 0.545, 1, 0xe6e6e0, -0.1), rod([0.14, 0.3, -0.3], [0.15, 0.33, -0.86], 0.045, 1, GREY, 7), part(tube([[-0.13, 0.84, -0.72], [-0.12, 0.93, -0.9], [0.12, 0.93, -0.9], [0.13, 0.84, -0.72]], [0.012, 0.014, 0.014, 0.012], 5), 6, 0x8d9296));
  for (const x of [-1, 1]) o.push(rod([x * 0.08, 1.03, 0.36], [x * 0.33, 1.05, 0.29], 0.016, 1, BLACK), rod([x * 0.22, 1.06, 0.32], [x * 0.27, 1.22, 0.3], 0.007, 1, BLACK, 4), part(ball(0.05, 0.034, 0.012, x * 0.28, 1.235, 0.3, 7), 1, 0x25282b), part(ball(0.03, 0.022, 0.02, x * 0.17, 0.88, 0.45, 6), 1, 0xc9721a));
  if (ridden) o.push(...rider(-0.3, 0.88, { shirt: 7, c: WEAR.shirt, helmet: true, hands: [0.3, 1.04, 0.28], feet: [0.12, 0.33, 0.2], knee: [0.14, 0.8, 0.14], hair: false })); return mergeGeometries(o)!;
}
/** commuter motorcycle, usually with two people on it */
function motorcycle(ridden: boolean, behind: 'pillion' | 'box' | '' = 'pillion') {
  const o: THREE.BufferGeometry[] = [...wheel(0.3, 0.075, 0, 0.68, 0, 8, 16), ...wheel(0.3, 0.085, 0, -0.62, 0, 8, 16)], r = (a: V3, b: V3, q: number, c = 0x1a1b1d, p: Part = 1) => o.push(rod(a, b, q, p, c));
  o.push(part(shell([[-0.12, 0.07, 0.74, 0.86], [0.0, 0.12, 0.72, 0.93], [0.2, 0.145, 0.72, 0.98], [0.36, 0.11, 0.76, 0.95], [0.42, 0.06, 0.8, 0.9]]), 0), part(shell([[-0.88, 0.07, 0.78, 0.86], [-0.6, 0.12, 0.76, 0.87], [-0.2, 0.12, 0.76, 0.85], [-0.06, 0.08, 0.77, 0.86]]), 1, 0x121212), part(shell([[-0.9, 0.05, 0.7, 0.78], [-0.7, 0.1, 0.62, 0.79], [-0.35, 0.115, 0.56, 0.78], [-0.15, 0.08, 0.6, 0.76]]), 0));
  o.push(box(0.2, 0.24, 0.3, 0, 0.42, 0.1, 6, 0x70757a), part(new THREE.CylinderGeometry(0.09, 0.1, 0.24, 8).rotateX(0.45).translate(0, 0.6, 0.18), 6, 0x5b6064)); for (let i = 0; i < 4; i++) o.push(part(new THREE.CylinderGeometry(0.115, 0.115, 0.012, 8).rotateX(0.45).translate(0, 0.54 + i * 0.045, 0.155 + i * 0.022), 6, 0x9aa0a4));
  r([0, 0.36, 0.28], [0, 0.93, 0.44], 0.026); r([0, 0.36, -0.12], [0, 0.78, -0.3], 0.026); r([0.1, 0.32, 0.05], [0.13, 0.34, -0.8], 0.04, 0xa9aeb2, 6); r([-0.1, 0.3, -0.62], [-0.08, 0.38, 0], 0.024); r([0.1, 0.3, -0.62], [0.08, 0.38, 0], 0.024);
  for (const x of [-1, 1]) { r([x * 0.085, 0.3, 0.68], [x * 0.085, 0.98, 0.42], 0.022, 0x9aa0a4, 6); r([x * 0.12, 0.33, -0.62], [x * 0.12, 0.76, -0.52], 0.028, 0x9aa0a4, 6); r([0, 1.0, 0.41], [x * 0.33, 1.05, 0.27], 0.015); r([x * 0.2, 1.04, 0.34], [x * 0.27, 1.2, 0.32], 0.007); o.push(part(ball(0.05, 0.034, 0.012, x * 0.28, 1.215, 0.32, 7), 1, 0x25282b), part(ball(0.026, 0.026, 0.03, x * 0.17, 0.87, 0.48, 6), 1, 0xc9721a)); r([x * 0.08, 0.32, 0.08], [x * 0.24, 0.32, 0.08], 0.013) }
  o.push(part(ball(0.095, 0.1, 0.08, 0, 0.93, 0.5, 9), 1, 0x17181a), part(ball(0.08, 0.085, 0.04, 0, 0.93, 0.555, 9), 2, 0xf4f6ff), part(ball(0.075, 0.035, 0.035, 0, 0.77, -0.9, 7), 3, 0x7a0d0b), box(0.18, 0.1, 0.015, 0, 0.6, -0.91, 1, 0xe6e6e0, 0.2), box(0.15, 0.07, 0.015, 0, 0.78, 0.6, 1, 0xe6e6e0, -0.1), part(skin(Array.from({ length: 6 }, (_, i) => { const a = 0.4 + i * 0.36, R = 0.335; return [[-0.05, 0], [0, 0.025], [0.05, 0], [0, -0.01]].map(([x, h]): V3 => [x, 0.3 + Math.sin(a) * (R + h), 0.68 + Math.cos(a) * (R + h)]) })), 0));
  if (ridden) o.push(...rider(-0.2, 0.89, { shirt: 7, c: WEAR.shirt, helmet: true, hands: [0.3, 1.05, 0.26], feet: [0.2, 0.28, 0.1], knee: [0.19, 0.74, 0.22], lean: 0.1 })); if (ridden && behind === 'pillion') o.push(...rider(-0.56, 0.93, { shirt: 7, c: WEAR.shirt2, legs: WEAR.legs2, hands: [0.13, 1.18, -0.33], feet: [0.21, 0.36, -0.36], knee: [0.23, 0.82, -0.2], skin: 0x84583b, hair: true })); if (behind === 'box') o.push(box(0.44, 0.42, 0.42, 0, 1.14, -0.72, 1, 0xb8431c), box(0.46, 0.05, 0.44, 0, 1.37, -0.72, 1, 0x7d2a10), box(0.445, 0.09, 0.425, 0, 1.16, -0.72, 1, 0xe8e2d6)); return mergeGeometries(o)!;
}
/** green and yellow auto-rickshaw */
function auto(driven = true, guest = driven) {
  const G = 0x146b35, Y = 0xe0b010, o: THREE.BufferGeometry[] = [...wheel(0.225, 0.1, 0, 0.98, 0, 0, 12, 0xd8d8d0)];
  // tub behind, floor, nose
  o.push(part(shell([[-1.32, 0.5, 0.42, 0.9], [-1.27, 0.6, 0.34, 0.99], [-0.95, 0.645, 0.3, 1.0], [-0.42, 0.65, 0.29, 0.98], [-0.36, 0.64, 0.29, 0.6], [-0.3, 0.64, 0.29, 0.44], [0.5, 0.6, 0.29, 0.42]]), 1, G), part(shell([[0.4, 0.58, 0.3, 0.46], [0.62, 0.55, 0.32, 0.98], [0.82, 0.47, 0.36, 1.06], [1.02, 0.36, 0.44, 1.0], [1.16, 0.25, 0.52, 0.88], [1.22, 0.14, 0.58, 0.78]]), 1, G));
  o.push(part(skin(Array.from({ length: 7 }, (_, i) => { const a = 0.1 + i * 0.42, R = 0.27; return [[-0.09, -0.02], [0, 0.03], [0.09, -0.02], [0, -0.03]].map(([x, h]): V3 => [x, 0.225 + Math.sin(a) * (R + h), 0.98 + Math.cos(a) * (R + h)]) })), 1, Y));
  // canopy: rounded hood closed at the back
  const arch = (z: number, w: number, y0: number, y1: number, out = 0): V3[] => Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), 0.42) * (w + out), y0 + (y1 - y0 + out) * Math.pow(s, 0.42), z] as V3 });
  const hood = [arch(0.66, 0.56, 1.52, 1.72), arch(0.5, 0.6, 1.5, 1.77), arch(0, 0.635, 1.48, 1.8), arch(-0.7, 0.64, 1.46, 1.8), arch(-1.1, 0.625, 1.2, 1.76), arch(-1.28, 0.6, 0.98, 1.66), arch(-1.34, 0.55, 0.97, 1.5)]; const top = skin(hood, false, false), under = skin(hood.map((r) => r.map(([x, y, z]): V3 => [x * 0.975, y - 0.02, z])).reverse(), false, false); o.push(part(top, 1, Y), part(under, 1, 0x2a2618), part(skin([arch(-1.34, 0.55, 0.97, 1.5), arch(-1.345, 0.02, 1.1, 1.2)], false, false), 1, Y), box(0.62, 0.24, 0.02, 0, 1.3, -1.352, 4, 0x141b1e, 0.02));
  // windscreen in its frame, wiper, posts, side rail
  o.push(part(skin([[1.0, 0.45, 0.86], [1.52, 0.52, 0.7]].map(([y, w, z]): V3[] => [[-w, y, z - 0.08], [-w * 0.5, y, z], [w * 0.5, y, z], [w, y, z - 0.08]]).reverse(), false, false), 4, 0x141b1e), rod([-0.5, 1.53, 0.68], [0.5, 1.53, 0.68], 0.02, 1, BLACK), rod([0.05, 1.05, 0.88], [0.22, 1.38, 0.78], 0.007, 1, BLACK, 4));
  for (const x of [-1, 1]) {
    o.push(...wheel(0.225, 0.1, x * 0.56, -0.85, x, 0, 12, 0xd8d8d0), part(ball(0.03, 0.14, 0.26, x * 0.635, 0.44, -0.85, 8), 1, 0x0b2f18), rod([x * 0.5, 0.98, 0.8], [x * 0.55, 1.58, 0.62], 0.022, 1, BLACK), rod([x * 0.62, 0.42, -0.36], [x * 0.625, 1.52, -0.36], 0.02, 1, BLACK), part(ball(0.075, 0.045, 0.03, x * 0.44, 0.76, -1.31, 7), 3, 0x7a0d0b), part(ball(0.05, 0.05, 0.03, x * 0.36, 0.84, 1.04, 7), 1, 0xc9721a), rod([x * 0.5, 1.2, 0.76], [x * 0.66, 1.2, 0.8], 0.01, 1, BLACK, 4), part(ball(0.055, 0.07, 0.014, x * 0.69, 1.2, 0.8, 7), 1, 0x25282b));
    o.push(box(0.012, 0.07, 1.1, x * 0.655, 0.86, -0.85, 1, Y));
  }
  o.push(part(ball(0.095, 0.095, 0.06, 0, 0.84, 1.17, 9), 2, 0xf4f6ff), part(new THREE.TorusGeometry(0.098, 0.014, 5, 12).translate(0, 0.84, 1.19), 6, 0xb9bec2), box(0.36, 0.09, 0.015, 0, 0.6, 1.232, 1, 0xf0c428), box(0.3, 0.045, 0.016, 0, 0.6, 1.234, 1, 0x1c1c1c), box(0.4, 0.1, 0.015, 0, 0.62, -1.335, 1, 0xf0c428), box(0.32, 0.05, 0.016, 0, 0.62, -1.337, 1, 0x1c1c1c), rod([-0.5, 0.36, -1.36], [0.5, 0.36, -1.36], 0.028, 1, BLACK));
  // seats, handlebar, meter
  o.push(part(shell([[-0.86, 0.52, 0.55, 0.74], [-0.78, 0.55, 0.52, 0.78], [-0.42, 0.55, 0.52, 0.76], [-0.36, 0.52, 0.55, 0.72]]), 1, 0x1b1b1b), part(shell([[-1.0, 0.52, 0.76, 1.3], [-0.88, 0.54, 0.74, 1.32], [-0.82, 0.52, 0.76, 1.28]]), 1, 0x1b1b1b), part(shell([[-0.08, 0.22, 0.5, 0.7], [0.0, 0.24, 0.48, 0.74], [0.24, 0.23, 0.48, 0.73], [0.3, 0.2, 0.52, 0.7]]), 1, 0x1b1b1b), rod([0, 0.45, 0.8], [0, 1.0, 0.6], 0.03, 1, GREY), rod([-0.3, 1.02, 0.55], [0.3, 1.02, 0.55], 0.016, 1, BLACK), box(0.13, 0.17, 0.09, -0.36, 1.08, 0.72, 1, 0xd8b21c));
  if (driven) o.push(...rider(0.08, 0.76, { shirt: 1, c: 0x9a8a55,  hands: [0.27, 1.03, 0.52], feet: [0.17, 0.42, 0.46], knee: [0.2, 0.8, 0.46], lean: 0.03 })); if (guest) o.push(...rider(-0.66, 0.8, { shirt: 7, c: WEAR.shirt2, legs: WEAR.legs2, hands: [0.12, 0.94, -0.36], feet: [0.13, 0.44, -0.1], knee: [0.13, 0.86, -0.22], skin: 0x7b5035, lean: -0.08 }));
  return mergeGeometries(o)!;
}
/** city bus; the instance colour is the livery (blue ordinary, green, red air-conditioned) */
function bus() {
  const L = 11.8, W = 2.5, w = W / 2, f = L / 2, b = -f, o: THREE.BufferGeometry[] = [], SIDE: [number, number][] = [[0, 0], [0.93, 0], [0.99, 0.03], [1, 0.12], [1, 0.8], [0.985, 0.9], [0.94, 0.965], [0.82, 1], [0, 1.02]];
  const body = (st: [number, number, number, number][]) => skin(st.map(([z, k, y0, y1]) => { const h = SIDE.map(([u, v]): V3 => [u * k, y0 + (y1 - y0) * v, z]); return [...h, ...h.slice(1, -1).reverse().map(([x, y, q]): V3 => [-x, y, q])].reverse() }));
  o.push(part(body([[b, w * 0.9, 0.55, 2.95], [b + 0.08, w * 0.985, 0.44, 3.05], [b + 0.4, w, 0.4, 3.08], [f - 0.6, w, 0.4, 3.08], [f - 0.18, w * 0.985, 0.42, 3.03], [f - 0.03, w * 0.93, 0.5, 2.9], [f, w * 0.86, 0.6, 2.75]]), 0));
  o.push(box(w * 1.7, 1.08, 0.05, 0, 1.92, f - 0.005, 4, 0x10171b), rod([0, 1.44, f + 0.012], [0, 2.44, f + 0.012], 0.018, 1, BLACK, 4), box(w * 1.5, 0.27, 0.05, 0, 2.63, f - 0.0, 1, BLACK), box(w * 1.34, 0.2, 0.06, 0, 2.63, f + 0.004, 5, 0xffa020), box(W * 0.7, 0.72, 0.05, 0, 2.1, b - 0.005, 4, 0x10171b), box(w * 1.1, 0.2, 0.05, 0, 2.68, b + 0.01, 5, 0xffa020), box(W * 0.8, 0.4, 0.04, 0, 0.95, b - 0.004, 1, 0x1d2023));
  for (const z of [2.6, -2.2]) o.push(part(shell([[z - 0.75, 0.4, 3.04, 3.12], [z - 0.6, 0.55, 3.04, 3.22], [z + 0.6, 0.55, 3.04, 3.22], [z + 0.75, 0.4, 3.04, 3.12]]), 1, 0xd5d9da)); o.push(box(w * 1.3, 0.16, 0.05, 0, 0.72, f + 0.0, 1, 0x1a1c1e), box(0.5, 0.11, 0.03, 0, 0.56, f + 0.012, 1, 0xf0c428), box(0.5, 0.11, 0.03, 0, 0.68, b - 0.02, 1, 0xf0c428));
  for (const x of [-1, 1]) {
    // window band, bars between panes, lower band, doors on the kerb side, which is the left in India
    o.push(box(0.012, 0.92, L - 1.5, x * (w + 0.002), 2.08, -0.15, 4, 0x121a1e), box(0.02, 0.05, L - 0.6, x * (w + 0.006), 1.57, 0, 1, 0xe8eaea), box(0.018, 0.2, L - 0.5, x * (w + 0.004), 1.22, 0, 1, 0xe8eaea), box(0.03, 0.07, L - 0.7, x * (w - 0.0), 0.44, 0, 1, 0x1a1c1e));
    for (let i = 0; i < 9; i++) { const z = f - 1.15 - i * 1.18; o.push(box(0.03, 0.94, 0.07, x * (w + 0.004), 2.08, z, 1, 0x1a1c1e)); if (i < 8 && i % 2 === 0) o.push(box(0.016, 0.4, 1.05, x * (w + 0.004), 2.3, z - 0.59, 5, 0x2a2a24)); if (i < 8 && !(x > 0 && (i === 0 || i === 5))) o.push(box(0.03, 0.02, 1.1, x * (w + 0.006), 2.02, z - 0.59, 6, 0x9aa0a4)) }
    if (x > 0) for (const z of [f - 1.74, f - 1.15 - 5.5 * 1.18]) o.push(box(0.03, 2.02, 1.06, x * (w + 0.008), 1.54, z, 4, 0x182024), box(0.04, 2.02, 0.05, x * (w + 0.012), 1.54, z, 1, 0x2b2e31), box(0.05, 0.06, 1.1, x * (w + 0.01), 0.5, z, 1, 0xf0c428));
    o.push(part(ball(0.17, 0.11, 0.05, x * 0.9, 0.93, f - 0.03, 9), 2, 0xf4f6ff), part(ball(0.08, 0.06, 0.05, x * 0.62, 0.93, f - 0.01, 7), 1, 0xc9721a), part(ball(0.09, 0.24, 0.05, x * 1.03, 1.0, b + 0.03, 8), 3, 0x7a0d0b), rod([x * 1.05, 2.66, f - 0.06], [x * 1.42, 2.5, f + 0.24], 0.022, 1, BLACK, 5), part(ball(0.075, 0.18, 0.04, x * 1.43, 2.32, f + 0.24, 8), 1, 0x1a1c1e), rod([x * 0.12, 1.45, f + 0.02], [x * 0.75, 1.9, f + 0.03], 0.01, 1, BLACK, 4));
    for (const z of [L * 0.29, -L * 0.26]) { const c = new THREE.CircleGeometry(0.61, 20).rotateY((x * Math.PI) / 2).translate(x * (w + 0.006), 0.52, z), a = c.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, Math.max(0.42, a.getY(i))); o.push(part(c, 1, 0x060607), ...wheel(0.5, 0.29, x * (w - 0.13), z, x, 8, 18, 0x8f959a)) }
  }
  return mergeGeometries(o)!;
}
/** small goods carrier with a boxed load bed */
function van() {
  const W = 1.62, w = W / 2, o: THREE.BufferGeometry[] = [part(shell([[0.72, w * 0.96, 0.36, 1.84], [0.8, w, 0.34, 1.88], [1.25, w, 0.34, 1.86], [1.62, w * 0.985, 0.34, 1.62], [1.92, w * 0.97, 0.36, 1.16], [2.12, w * 0.93, 0.4, 0.98], [2.24, w * 0.82, 0.46, 0.86], [2.28, w * 0.7, 0.52, 0.78]]), 0)];
  o.push(part(skin([[1.18, 0.7, 1.95], [1.5, 0.67, 1.74], [1.76, 0.6, 1.54]].map(([y, q, z]): V3[] => [[-q, y, z - 0.1], [-q * 0.6, y, z + 0.012], [q * 0.6, y, z + 0.012], [q, y, z - 0.1]]).reverse(), false, false), 4, 0x10171b), box(1.5, 0.12, 3.02, 0, 0.6, -0.77, 1, 0x2b2e31), box(W + 0.06, 1.42, 2.9, 0, 1.4, -0.78, 1, 0xd5d2c8), box(W + 0.1, 0.4, 1.9, 0, 1.6, -0.78, 0), box(W + 0.09, 0.06, 2.94, 0, 0.7, -0.78, 1, 0x4a4d50), box(W + 0.09, 0.06, 2.94, 0, 2.1, -0.78, 1, 0x4a4d50), box(0.03, 1.3, 0.02, 0, 1.4, -2.24, 1, 0x4a4d50), rod([0.1, 1.0, -2.26], [0.1, 1.8, -2.26], 0.014, 6, 0x9aa0a4), box(1.3, 0.1, 0.06, 0, 0.42, -2.24, 1, 0x1a1c1e), box(w * 1.1, 0.12, 0.03, 0, 0.74, 2.285, 1, 0x141517), box(0.4, 0.1, 0.02, 0, 0.54, 2.29, 1, 0xf0c428), box(0.4, 0.1, 0.02, 0, 0.56, -2.28, 1, 0xf0c428));
  for (let i = 0; i < 5; i++) for (const x of [-1, 1]) o.push(box(0.02, 1.34, 0.05, x * (w + 0.035), 1.4, -2.05 + i * 0.63, 1, 0xb9b6ac));
  for (const x of [-1, 1]) { o.push(box(0.014, 0.44, 0.62, x * (w + 0.0), 1.42, 1.13, 4, 0x10171b), part(ball(0.13, 0.085, 0.07, x * 0.52, 0.8, 2.2, 8), 2, 0xf4f6ff), box(0.16, 0.13, 0.05, x * 0.7, 0.56, -2.25, 3, 0x7a0d0b), rod([x * w, 1.35, 1.6], [x * (w + 0.16), 1.42, 1.66], 0.013, 1, BLACK, 4), part(ball(0.05, 0.1, 0.03, x * (w + 0.18), 1.4, 1.66, 7), 1, 0x1a1c1e)); for (const z of [1.45, -1.35]) o.push(...wheel(0.28, 0.17, x * (w - 0.07), z, x, 0, 13, 0x9aa0a4)) }
  return mergeGeometries(o)!;
}
/** far model: body block plus lamp faces, so night traffic still reads as light streams */
function block(L: number, W: number, H: number, c?: number) {
  const o = [box(W, H * 0.5, L, 0, H * 0.32 + 0.1, 0, c === undefined ? 0 : 1, c), box(W * 0.86, H * 0.42, L * 0.55, 0, H * 0.78, -L * 0.05, c === undefined ? 4 : 1, c === undefined ? 0x141a1e : 0xe0b010)];
  o.push(box(W * 0.9, 0.16, 0.05, 0, H * 0.4, L / 2, 2, 0xf4f6ff), box(W * 0.9, 0.16, 0.05, 0, H * 0.45, -L / 2, 3, 0x7a0d0b)); return mergeGeometries(o)!;
}
/** seen from a distance: a slim machine under an upright rider */
const farBike = (on: boolean) => mergeGeometries([box(0.16, 0.42, 1.7, 0, 0.5, 0, 0), box(0.1, 0.3, 0.3, 0, 0.9, 0.38, 1, GREY), box(0.09, 0.09, 0.05, 0, 0.95, 0.56, 2, 0xf4f6ff), box(0.12, 0.07, 0.05, 0, 0.75, -0.88, 3, 0x7a0d0b), ...(on ? [box(0.34, 0.56, 0.26, 0, 1.15, -0.2, 1, 0x6f7c8c), part(ball(0.13, 0.14, 0.14, 0, 1.58, -0.14, 6), 1, 0x15181c)] : [])])!;

const CARS = [
  car({ L: 3.7, W: 1.64, belt: 0.95, roof: 1.5, hood: 0.9, wind: 1.0, rear: -1.35, tail: -1.72, boot: -1.7 }),
  car({ L: 4.4, W: 1.72, belt: 0.95, roof: 1.46, hood: 0.9, wind: 1.0, rear: -0.8, tail: -1.42, boot: -2.1 }),
  car({ L: 4.3, W: 1.8, belt: 1.09, roof: 1.68, hood: 1.05, wind: 1.05, rear: -1.72, tail: -2.0, boot: -2.0, clad: true, rails: true, floor: 0.26 }),
];
/** indexed by vehicle type, then the extra model: 7 is the motorcycle, chosen for some two-wheelers */
export const VEH_NEAR = [...CARS, auto(), scooter(true), bus(), van(), motorcycle(true)];
export const VEH_FAR = [block(3.7, 1.62, 1.46), block(4.4, 1.7, 1.42), block(4.4, 1.8, 1.68), block(2.6, 1.3, 1.8, 0x146b35), farBike(true), mergeGeometries([box(2.5, 2.7, 11.8, 0, 1.75, 0, 0), box(2.54, 0.8, 10.6, 0, 2.05, 0, 5, 0x20221f), box(2.2, 0.25, 0.05, 0, 0.8, 5.92, 2, 0xf4f6ff), box(2.2, 0.3, 0.05, 0, 1, -5.92, 3, 0x7a0d0b)])!, block(4.6, 1.75, 2.2), farBike(true)];
export const MOTORCYCLE = 7;
/** the visitor's own vehicle: an auto with or without a passenger, a motorcycle with or without a delivery box */
export const ownModel = (id: string, type: number, load: boolean) => (id === 'auto' ? auto(true, load) : id === 'bike' ? motorcycle(true, load ? 'box' : '') : VEH_NEAR[type].clone());
export const modelOf = (type: number, hue: number) => (type === 4 && (hue * 7.3) % 1 < 0.55 ? MOTORCYCLE : type);
/** what stands at the kerb: three cars, then an auto, a scooter and a motorcycle with nobody on them */
export const parkedModels = () => [...CARS.map((g) => g.clone()), auto(false), scooter(false), motorcycle(false)];
export const parkedFar = () => [...VEH_FAR.slice(0, 4).map((g) => g.clone()), farBike(false), farBike(false)];
/** model numbers the Blender export uses for the parked ones */
export const PARKED_KINDS = [0, 1, 2, 8, 9, 10];

const PAINT = [0xe9eaea, 0xdfe1e1, 0x9ea3a6, 0x5a5f63, 0x15171a, 0x7a1414, 0x1f3f73, 0xb8b2a4, 0x4a2a1c, 0xeeeeec, 0x2d5a50, 0xc4541c].map((c) => new THREE.Color(c));
const BUS = [0x1d5fa8, 0x1d5fa8, 0x2f7d46, 0xb3261e].map((c) => new THREE.Color(c));
const BIKE = [0x101214, 0x7a1414, 0x1f3f73, 0x2b2d30, 0x9ea3a6, 0x5a5f63, 0xd9dbdb, 0x3f6f86].map((c) => new THREE.Color(c));
export const paintOf = (type: number, hue: number) => { const p = type === 5 ? BUS : type === 4 || type === MOTORCYCLE ? BIKE : PAINT; return p[Math.floor(hue * p.length) % p.length] };

/** iState: brake 0..1, indicator -1/0/1, flash seed, lights on */
export const vehicleMaterial = patchStandard(new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide }), 'vehicle', {
  vertexHead: 'attribute vec4 aCol; attribute vec4 iState; varying vec4 vC; varying vec4 vS; varying vec3 vL;',
  vertexMain: 'vC = aCol; vS = iState; vL = position;',
  fragHead: 'varying vec4 vC; varying vec4 vS; varying vec3 vL; vec3 vGlow; float vR, vM; vec3 dye(float h){ return clamp(abs(mod(h * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.); }',
  color: `float p = floor(vC.a + .5); vec3 c = p < .5 ? diffuseColor.rgb : vC.rgb; vR = p < .5 ? .24 : p == 4. ? .05 : p == 6. ? .3 : .6; vM = p < .5 ? .25 : p == 6. ? .75 : 0.; vGlow = vec3(0.);
    float on = max(uNight, step(.5, uRain) * .8) * step(.5, vS.w);
    if (p < .5) { float dirt = smoothstep(.62, .22, vL.y + .1 * vn(vL.zy * 7. + vS.z * 30.)); c = mix(c, vec3(.17, .14, .11), dirt * .42 * (1. - uWet)); vR = mix(vR, .75, dirt * .7); }
    if (p == 7.) {
      float g = floor(vC.x * 40.), k = fract(vS.z * 61.7 + g * .377), j = fract(vS.z * 23.9 + g * .611);
      vec3 cloth = k < .26 ? vec3(.58, .58, .56) : k < .4 ? vec3(.28, .40, .55) : k < .5 ? vec3(.05) : mix(dye(j), vec3(.5), .4) * .5;
      c = vC.x > .3 ? (k < .5 ? vec3(.03) : k < .7 ? vec3(.5) : k < .85 ? vec3(.35, .03, .03) : vec3(.04, .08, .2)) : vC.x > .09 ? (k < .5 ? vec3(.035, .05, .11) : k < .8 ? vec3(.05) : vec3(.2, .17, .12)) : cloth; vR = vC.x > .3 ? .2 : .85;
    }
    if (p == 2.) vGlow = vec3(1., .93, .80) * on * 7.;
    if (p == 3.) { vGlow = vec3(1., .03, .015) * (on * .9 + vS.x * 5.); }
    if (p == 5.) { vGlow = vC.rgb * uNight * step(.5, vS.w) * (vC.r > .9 ? 1.6 : 9.); vR = .1; }
    if ((p == 2. || p == 3.) && vS.y * vL.x > .01) vGlow += vec3(1., .42, .02) * step(.5, fract(uTime * 1.4 + vS.z)) * 3.;
    diffuseColor.rgb = c;`,
  rough: 'roughnessFactor = mix(vR, vR * .5, uWet);', emissive: 'metalnessFactor = vM; totalEmissiveRadiance += vGlow + diffuseColor.rgb * uNight * vec3(.075, .058, .036);',
});
