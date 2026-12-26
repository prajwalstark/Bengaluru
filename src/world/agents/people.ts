import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { directPlus, patchStandard } from '../materials';
import { along, arm, both, crease, ELBOW, foot, hang, head, lay, leg, neck, round, shade, SHOULDER, side, type Solid, torso, wrap, WRIST, yoke } from './body';
import { ball, column, skin, tube, type V3 } from './figure';

/** colour groups, chosen per person in the shader */
export const C = { Top: 0, Skin: 1, Legs: 2, Hair: 3, Saree: 4, Shoe: 5, Blouse: 6, Bag: 7, Phone: 8, Wrap: 9, Flower: 10, Eye: 11, Uniform: 12, Shorts: 13, Helmet: 14, Face: 15, Ball: 16, Iris: 17, Lips: 18, Brow: 19, Sole: 20, Pupil: 21, Belt: 22 } as const;
/** which joint chain moves a vertex */
const J = { Body: 0, Leg: 1, Arm: 2, Skirt: 3, Head: 4 } as const;
/** things only some people have; the shader folds them away for the rest */
const OPT = { None: 0, Moustache: 1, Bag: 2, Phone: 3, Bun: 4, Braid: 5, Cap: 6, Helmet: 7, Hair: 8 } as const;

/** aLimb: colour group, joint chain, side (-1, 0, 1; doubled under a wrap), option */
function part(g: THREE.BufferGeometry, col: number, joint: number, side = 0, opt = 0) {
  g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([col, joint, side, opt], i * 4); g.setAttribute('aLimb', new THREE.BufferAttribute(a, 4)); return g;
}
/** level of detail: 0 a few steps away, 1 along the street, 2 far */
type Detail = 0 | 1 | 2;
const every = (l: number[], d: Detail) => (d === 0 ? l : l.filter((_, i) => i === 0 || i === l.length - 1 || i % (d === 1 ? 2 : 4) === 0));
const between = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
const FACE = [1.44, 1.48, 1.51, 1.525, 1.535, 1.543, 1.551, 1.559, 1.5655, 1.57, 1.574, 1.5785, 1.584, 1.59, 1.596, 1.602, 1.608, 1.615, 1.622, 1.628, 1.634, 1.64, 1.646, 1.652, 1.66, 1.67, 1.684, 1.7, 1.718, 1.735, 1.747, 1.7545];
/** lower edge of the hair as an angle above the middle of the skull, by direction from the face: brow, temple, sideburn, ear, nape */
const HAIRLINE: [number, number][][] = [[[0, 0.45], [0.5, 0.47], [0.85, 0.3], [1.12, 0.0], [1.28, -0.5], [1.5, -0.5], [1.66, -0.12], [2.05, -0.35], [2.5, -0.72], [3.15, -0.8]], [[0, 0.42], [0.45, 0.32], [0.75, 0.02], [0.98, -0.22], [1.18, -0.44], [1.5, -0.34], [1.8, -0.4], [2.4, -0.62], [3.15, -0.72]]];
const edge = (w: number, a: number) => { const L = HAIRLINE[w], q = Math.abs(a); let i = 0; while (i < L.length - 2 && q > L[i + 1][0]) i++; const t = Math.min(1, (q - L[i][0]) / (L[i + 1][0] - L[i][0])), s = t * t * (3 - 2 * t); return L[i][1] + (L[i + 1][1] - L[i][1]) * s };

function hair(w: number, skull: Solid, d: Detail) {
  const seg = [36, 18, 9][d], rows = [13, 7, 4][d], C0: V3 = [0, 1.668, -0.012], thick = w ? 0.011 : 0.013;
  const f: Solid = (x, y, z) => { const X = x, Y = y - C0[1], Z = z - C0[2], a = Math.atan2(X, Z), e = Math.atan2(Y, Math.hypot(X, Z)), up = Math.min(1, Math.max(0, (e - edge(w, a)) / 0.32)), taper = 0.1 + 0.9 * Math.sqrt(up), part = w ? 1 - 0.35 * Math.exp(-((x / 0.006) ** 2)) * Math.max(0, z * 8) : 1; return skull(x, y, z) - (thick * taper + (w ? 0 : 0.009 * Math.max(0, e - 0.35) * (1 + 0.35 * Math.sin(a * 2 + 0.6)))) * part - 0.0016 * Math.sin(a * 21 + e * 9) * taper };
  return wrap(f, Array.from({ length: rows }, (_, i) => Array.from({ length: seg }, (_, j): V3 => { const a = (j / seg) * Math.PI * 2, b = edge(w, a > Math.PI ? a - Math.PI * 2 : a), e = b + (Math.PI / 2 - b) * (i / (rows - 1)); return [C0[0] + Math.sin(a) * Math.cos(e) * 0.2, C0[1] + Math.sin(e) * 0.2, C0[2] + Math.cos(a) * Math.cos(e) * 0.2] })), () => C0);
}

/** one kind of person; `extra` leaves out what the model made in Blender brings itself: body, face, hair and clothes */
function person(kind: number, d: Detail, extra = false) {
  const woman = kind === 1 || kind === 3, w = woman ? 1 : 0, o: THREE.BufferGeometry[] = [], far = d === 2, close = d === 0, n = (a: number, b: number, c: number) => [a, b, c][d], sh = SHOULDER(w), el = ELBOW(w), wr = WRIST(w);
  const trunk = torso(w), skull = both(head(w), neck(w), 0.02), ARM = arm(w), LEG = leg(w), school = kind === 4;
  // what the figure wears, as solids
  const pull = (y: number) => 0.55 + 0.9 * Math.exp(-(((y - 1.05) / 0.09) ** 2)), shirt = kind === 0 || kind === 2 ? crease(both(trunk, hang([[0.78, 0.18, 0.139, 0], [0.98, 0.158, 0.116, 0], [1.15, 0.13, 0.092, 0], [1.24, 0.08, 0.06, 0]]), 0.05), 0.011, 0.0036, pull) : crease(trunk, 0.012, 0.0035, pull);
  const kurta = crease(both(trunk, hang([[0.44, 0.215, 0.172, 0], [0.62, 0.198, 0.158, 0], [0.82, 0.184, 0.142, 0], [0.98, 0.158, 0.118, 0], [1.08, 0.122, 0.092, 0], [1.16, 0.08, 0.06, 0]], 9, 0.009), 0.05), 0.011, 0.0028, pull);
  const saree = hang([[0.02, 0.232, 0.2, 0.008], [0.14, 0.222, 0.188, 0.006], [0.4, 0.202, 0.165, 0], [0.62, 0.19, 0.15, 0], [0.84, 0.186, 0.144, -0.004], [0.96, 0.165, 0.126, -0.002], [1.03, 0.138, 0.106, 0]], 13, 0.011), lungi = hang([[0.1, 0.182, 0.162, 0.004], [0.35, 0.172, 0.15, 0.002], [0.62, 0.166, 0.136, 0], [0.8, 0.164, 0.122, 0], [0.97, 0.152, 0.11, 0], [1.03, 0.135, 0.1, 0]], 6, 0.009);
  const top = kind === 1 ? C.Blouse : school ? C.Uniform : C.Top, tight = crease(trunk, 0.006, 0.0012), chest = kind === 1 ? tight : kind === 3 ? kurta : shirt;
  const near = side(both(ARM, LEG, 0.001), 0), all: Solid = kind === 1 ? (x, y, z) => Math.min(chest(x, y, z), saree(x, y, z), near(x, y, z), skull(x, y, z)) : kind === 2 ? (x, y, z) => Math.min(chest(x, y, z), lungi(x, y, z), near(x, y, z), skull(x, y, z)) : (x, y, z) => Math.min(chest(x, y, z), near(x, y, z), skull(x, y, z));
  const add = (g: THREE.BufferGeometry, col: number, joint: number, s = 0, opt = 0, lit = 0) => { part(g, col, joint, s, opt); if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); const a = far || lit || extra ? new Float32Array(g.attributes.position.count).fill(lit || 0.9) : shade(all, g); if (woman) for (let i = 0; i < a.length; i++) a[i] += 2; g.setAttribute('aShade', new THREE.BufferAttribute(a, 1)); o.push(g) };

  // head and neck: more columns towards the face than behind
  if (!extra) {
  const hs = n(32, 16, 8); add(wrap(skull, every(FACE, d).map((y) => Array.from({ length: hs }, (_, j): V3 => { const u = (j / hs) * Math.PI * 2, a = u - (far ? 0.3 : 0.6) * Math.sin(u); return [Math.sin(a) * 0.2, y, Math.cos(a) * 0.2] })), (p) => [0, p[1], -0.004]), C.Skin, J.Head);
  add(hair(w, head(w), d), C.Hair, J.Head, 0, 0, 0.95);
  if (!far) for (const x of [-1, 1]) { const f: Solid = (X, y, z) => { const Y = (y - 1.622) / 0.031, Z = (z + 0.004 + (y - 1.622) * 0.25) / 0.0175, r = Math.hypot(Y, Z * (1 + 0.25 * Math.max(0, -Y))), rim = Math.exp(-(((r - 0.82) / 0.2) ** 2)) * 0.0035; return (Math.hypot(Y, Z, (X * x - 0.075 - 0.0035 * Math.max(0, -Z)) / 0.009) - 1) * 0.009 - rim }; const c: V3 = [x * 0.075, 1.622, -0.004], g = ball(0.012, 0.034, 0.02, c[0], c[1], c[2] - 0.0, close ? 12 : 7), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = f(p.getX(i), p.getY(i), p.getZ(i)); p.setX(i, p.getX(i) - x * Math.max(-0.004, Math.min(0.004, q))) } g.computeVertexNormals(); add(g, C.Skin, J.Head) }
  }
  if (woman) { add(ball(0.05, 0.047, 0.04, 0, 1.612, -0.118, n(12, 8, 5)), C.Hair, J.Head, 0, OPT.Bun, 0.95); if (!far) add(new THREE.TorusGeometry(0.046, 0.011, 6, n(18, 10, 5)).translate(0, 1.612, -0.108), C.Flower, J.Head, 0, OPT.Bun, 1); add(tube([[0, 1.63, -0.095], [0, 1.52, -0.118], [0, 1.3, -0.14], [0, 1.08, -0.142]], [0.042, 0.027, 0.024, 0.009], n(9, 6, 4)), C.Hair, J.Body, 0, OPT.Braid, 0.95) }
  else if (!school) { add(column([[1.692, 0.09, 0.11, 0, -0.006], [1.725, 0.088, 0.107, 0, -0.006], [1.757, 0.073, 0.09, 0, -0.008], [1.778, 0.044, 0.054, 0, -0.008], [1.784, 0.01, 0.012, 0, -0.008]], n(20, 12, 6)), C.Bag, J.Head, 0, OPT.Cap, 1); add(skin([[1.704, 0.092, 0.082], [1.702, 0.12, 0.078], [1.696, 0.152, 0.06], [1.69, 0.168, 0.03]].map(([y, z, q]) => between(-1, 1, 7).map((k): V3 => [q * k, y - k * k * 0.01, z - k * k * 0.028])), false, false), C.Bag, J.Head, 0, OPT.Cap, 1) }

  // riders of two-wheelers wear a helmet, open at the face
  if (kind === 0 || kind === 3) {
    const H: [number, number, number, number][] = [[1.572, 0.094, 0.104, 0.86], [1.61, 0.107, 0.12, 0.92], [1.655, 0.113, 0.129, 0.86], [1.69, 0.114, 0.131, 0.5], [1.706, 0.113, 0.13, 0], [1.745, 0.1, 0.118, 0], [1.78, 0.072, 0.086, 0], [1.798, 0.036, 0.044, 0], [1.803, 0.003, 0.004, 0]], hn = n(22, 12, 7); add(skin((far ? H.filter((_, i) => i % 2 === 0) : H).map(([y, a, c, g]) => between(g, Math.PI * 2 - g, hn).map((t): V3 => [Math.sin(t) * a, y, -0.012 + Math.cos(t) * c])), false, false), C.Helmet, J.Head, 0, OPT.Helmet, 1);
    if (!far) add(skin([[1.7, 0.118, 0.137], [1.73, 0.112, 0.131], [1.757, 0.1, 0.119]].map(([y, a, c]) => between(-1.15, 1.15, n(11, 7, 4)).map((t): V3 => [Math.sin(t) * a, y, -0.012 + Math.cos(t) * c])), false, false), C.Phone, J.Head, 0, OPT.Helmet, 1);
  }

  // trunk; the neckline is an angle seen from the middle of the chest: front, side, back
  const scoop = (front: number, flank: number, back: number) => (a: number) => { const q = Math.abs(a) / (Math.PI / 2), t = q < 1 ? q : 2 - q, s = t * t * (3 - 2 * t); return (q < 1 ? front : back) + (flank - (q < 1 ? front : back)) * s };
  const ts = n(34, 18, 8);
  if (extra) { /* draped in Blender */ } else if (kind === 1) {
    add(round(trunk, every(between(0.99, 1.2, 7), d), ts), C.Skin, J.Body); add(round(tight, every([1.165, 1.19, 1.22, 1.25, 1.28, 1.31, 1.335], d), ts), C.Blouse, J.Body); add(yoke(tight, () => 0.124, scoop(0.86, 1.09, 0.95), n(9, 6, 3), ts), C.Blouse, J.Body); add(yoke(trunk, scoop(0.76, 0.99, 0.85), () => 1.24, n(7, 5, 2), ts), C.Skin, J.Body);
    add(round(saree, every(between(0.025, 1.035, 13), d), n(58, 26, 9), 0, 0, 0.4), C.Saree, J.Skirt);
    // the free end goes from the right hip across the chest, over the left shoulder and hangs behind
    const under: Solid = (x, y, z) => Math.min(tight(x, y, z), saree(x, y, z)), P: { c: V3; w: V3; free?: number }[] = [{ c: [-0.135, 0.985, 0.03], w: [-0.02, 0.06, -0.03] }, { c: [-0.09, 1.04, 0.09], w: [-0.05, 0.085, -0.01] }, { c: [-0.03, 1.12, 0.12], w: [-0.075, 0.085, 0] }, { c: [0.025, 1.2, 0.13], w: [-0.085, 0.075, 0] }, { c: [0.06, 1.28, 0.13], w: [-0.085, 0.055, 0] }, { c: [0.08, 1.35, 0.1], w: [-0.075, 0.03, 0] }, { c: [0.09, 1.415, 0.05], w: [-0.055, 0.012, 0] }, { c: [0.093, 1.45, -0.01], w: [-0.048, 0.012, 0] }, { c: [0.093, 1.42, -0.075], w: [-0.05, 0.01, 0] }, { c: [0.09, 1.32, -0.115], w: [-0.065, 0, 0] }, { c: [0.085, 1.18, -0.13], w: [-0.078, 0, 0], free: 0.6 }, { c: [0.085, 1.02, -0.14], w: [-0.088, 0, 0], free: 1 }, { c: [0.085, 0.85, -0.165], w: [-0.095, 0, 0], free: 1 }, { c: [0.085, 0.66, -0.175], w: [-0.1, 0, 0], free: 1 }];
    const pallu = lay(under, P, n(12, 8, 3), 0.009, far ? 0 : 0.0055); pallu.setAttribute('normal', pallu.attributes.normal); add(pallu, C.Saree, J.Body, 0, 0, 0.92);
  } else if (kind === 3) {
    add(round(kurta, every(between(0.45, 0.95, 8), d), n(46, 22, 8), 0, 0, 0.4), C.Top, J.Skirt); add(round(kurta, every([0.95, 0.99, 1.03, 1.07, 1.11, 1.15, 1.19, 1.23, 1.27, 1.31, 1.335], d), ts), C.Top, J.Body); add(yoke(kurta, () => 0.124, scoop(0.96, 1.1, 1.06), n(9, 6, 3), ts), C.Top, J.Body); add(yoke(trunk, scoop(0.86, 1.0, 0.96), () => 1.24, n(7, 5, 2), ts), C.Skin, J.Body);
    const half: { c: V3; w: V3; free?: number }[] = [{ c: [-0.1, 0.92, -0.15], w: [0.06, 0, 0], free: 1 }, { c: [-0.1, 1.08, -0.14], w: [0.055, 0, 0], free: 1 }, { c: [-0.1, 1.24, -0.125], w: [0.05, 0, 0] }, { c: [-0.098, 1.38, -0.085], w: [0.042, 0.005, 0] }, { c: [-0.095, 1.445, -0.01], w: [0.036, 0.012, 0] }, { c: [-0.088, 1.405, 0.06], w: [0.034, 0.018, 0] }, { c: [-0.06, 1.335, 0.11], w: [0.03, 0.034, 0] }, { c: [-0.03, 1.29, 0.13], w: [0.016, 0.042, 0] }], U = [...half, { c: [0, 1.275, 0.135] as V3, w: [0, 0.046, 0] as V3 }, ...half.map((q) => ({ ...q, c: [-q.c[0], q.c[1], q.c[2]] as V3, w: [-q.w[0], q.w[1], q.w[2]] as V3 })).reverse()];
    add(lay(kurta, U, n(8, 5, 2), 0.008, far ? 0 : 0.005), C.Saree, J.Body, 0, 0, 0.95);
  } else {
    add(round(shirt, every(school ? [0.95, 0.98, 1.01, 1.04, 1.07, 1.1, 1.14, 1.18, 1.22, 1.26, 1.3, 1.335] : [0.815, 0.85, 0.89, 0.93, 0.97, 1, 1.03, 1.06, 1.09, 1.12, 1.16, 1.2, 1.24, 1.28, 1.335], d), ts), top, J.Body); add(yoke(shirt, () => 0.124, scoop(1.1, 1.2, 1.215), n(11, 7, 3), ts), top, J.Body);
    // collar: a stand round the neck and two folded points
    if (!far) for (const s of [-1, 1]) add(lay(shirt, [{ c: [0, 1.489, -0.09], w: [0, -0.014, -0.004] }, { c: [s * 0.045, 1.489, -0.072], w: [s * 0.004, -0.015, -0.004] }, { c: [s * 0.07, 1.484, -0.02], w: [s * 0.008, -0.016, 0] }, { c: [s * 0.058, 1.474, 0.03], w: [s * 0.008, -0.018, 0.006] }, { c: [s * 0.036, 1.458, 0.058], w: [s * 0.012, -0.023, 0.006] }, { c: [s * 0.014, 1.442, 0.07], w: [s * 0.014, -0.022, 0.004] }], close ? 3 : 1, 0.008), top, J.Body, 0, 0, 1);
    if (kind === 2) add(round(lungi, every(between(0.105, 1.02, 10), d), n(48, 22, 8), 0, 0, 0.4), C.Wrap, J.Skirt); else add(round(crease(trunk, school ? 0.015 : 0.002, 0.0005), every([0.8, 0.84, 0.88, 0.92, 0.96, 0.99], d), ts), school ? C.Shorts : C.Legs, J.Body);
  }

  const x0 = woman ? 0.082 : 0.088, lerp = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], flip = (p: V3, s: number): V3 => [p[0] * s, p[1], p[2]];
  for (const s of [-1, 1]) {
    // side 2 marks legs under a wrap, which take the same step with a stiffer knee
    const sl = kind === 1 || kind === 2 ? s * 2 : s, bare = side(LEG, s), loose = (off: number, hem: number): Solid => crease(both(side(LEG, s), side((x, y, z) => Math.hypot(x - x0, z + 0.008) - (hem + Math.max(0, y - 0.1) * 0.02 + Math.max(0, 0.06 - y)), s), 0.03), off, 0.0042, (y) => 0.35 + 1.1 * Math.exp(-(((y - 0.5) / 0.1) ** 2)) + 1.3 * Math.exp(-(((y - 0.1) / 0.07) ** 2)));
    const ls = n(18, 10, 5), LY = [0.045, 0.07, 0.1, 0.14, 0.2, 0.28, 0.36, 0.43, 0.48, 0.52, 0.57, 0.64, 0.72, 0.8, 0.87, 0.94];
    if (kind === 0 || kind === 3) { if (!extra) add(round(loose(kind === 0 ? 0.012 : 0.014, kind === 0 ? 0.05 : 0.036), every(LY, d), ls, x0 * s, 0, 0.16), C.Legs, J.Leg, sl) }
    else if (school) { add(round(bare, every([0.2, 0.25, 0.32, 0.4, 0.47, 0.53, 0.6], d), ls, x0 * s, 0, 0.16), C.Skin, J.Leg, sl); add(round(crease(bare, 0.004, 0.0015), every([0.07, 0.11, 0.16, 0.2, 0.225], d), ls, x0 * s, 0, 0.16), C.Flower, J.Leg, sl); if (!extra) add(round(crease(side((x, y, z) => LEG(x, y, z) - 0.004 - Math.max(0, 0.88 - y) * 0.085, s), 0, 0.003), every([0.53, 0.58, 0.65, 0.73, 0.82, 0.92], d), ls, x0 * s, 0, 0.16), C.Shorts, J.Leg, sl) }
    else add(round(bare, every([0.06, 0.1, 0.16, 0.24, 0.33, 0.42], d), ls, x0 * s, 0, 0.16), C.Skin, J.Leg, sl);
    // feet: closed shoes, or bare in sandals
    const open = woman || kind === 2, F = side(foot(w, !open), s), fx = x0 * s + s * 0.002; if (open || !extra) add(along(F, (far ? [-0.09, -0.03, 0.09, 0.2] : close ? [-0.09, -0.07, -0.045, -0.015, 0.02, 0.055, 0.09, 0.125, 0.155, 0.176, 0.2] : [-0.09, -0.055, 0, 0.07, 0.14, 0.2]).map((z): V3 => [fx, 0.034, z]), n(16, 9, 5), 0.13), open ? C.Skin : C.Shoe, J.Leg, sl);
    if (!far && open) add(skin([-0.085, -0.05, 0.03, 0.11, 0.165, 0.19].map((z, i) => { const q = [0.018, 0.036, 0.036, 0.047, 0.036, 0.012][i]; return [[-q, 0.001], [q, 0.001], [q, 0.014], [-q, 0.014]].map(([X, y]): V3 => [fx + X, y, z]).reverse() })), C.Shoe, J.Leg, sl, 0, 0.9), add(lay(F, [-1, -0.6, 0, 0.6, 1].map((k) => ({ c: [fx + k * 0.05, 0.02 + 0.05 * (1 - k * k), 0.085 - 0.02 * (1 - Math.abs(k))] as V3, w: [0, 0, 0.011] as V3 })), 2, 0.004), C.Shoe, J.Leg, sl, 0, 0.95);
    if (extra) continue;
    // arms: sleeve, skin, hand with fingers
    const A = side(ARM, s), palm: Solid = side((x, y, z) => Math.hypot((x - wr[0] - 0.003) / 0.0135, (y - 0.853) / 0.05, (z - 0.022) / 0.036) * 0.0135 - 0.0135, s), H = both(A, palm, 0.02), S = (p: V3) => flip(p, s), length = kind === 3 ? 1.35 : kind === 1 ? 0.48 : 0.72;
    const slv = crease(side((x, y, z) => ARM(x, y, z) - (kind === 1 ? 0 : kind === 3 ? 0.012 * Math.max(0, 1.38 - y) : 0.03 * Math.max(0, 1.38 - y)), s), kind === 1 ? 0.007 : 0.013, kind === 1 ? 0.001 : 0.003), down = (k: number) => (k < 1 ? lerp(sh, el, k) : lerp(el, wr, k - 1));
    add(along(both(slv, chest, 0.035), [[sh[0] * 0.62, 1.408, -0.012] as V3, [sh[0] * 0.86, 1.404, -0.01] as V3, ...every(between(0.06, length, close ? 9 : 7), d).map(down)].map(S), n(18, 10, 5), 0.1), top, J.Arm, s);
    add(along(H, [...every([Math.min(length - 0.12, 0.7), 0.85, 1, 1.12, 1.28, 1.5, 1.72, 1.9, 2], d).filter((k) => k > length - 0.25).map(down), [wr[0] + 0.002, 0.872, 0.019] as V3, [wr[0] + 0.003, 0.842, 0.022] as V3, [wr[0] + 0.003, 0.814, 0.024] as V3].map(S), n(14, 8, 5), 0.07), C.Skin, J.Arm, s);
    if (close) for (let i = 0; i < 4; i++) { const z = 0.001 + i * 0.0155, L = [0.8, 0.95, 1, 0.9][i]; add(tube(([[wr[0] + 0.004, 0.826, z], [wr[0] + 0.005, 0.803, z + 0.001], [wr[0] - 0.001, 0.803 - 0.027 * L, z + 0.004], [wr[0] - 0.012, 0.803 - 0.047 * L, z + 0.008]] as V3[]).map(S), [0.0085, 0.0088, 0.0078, 0.0056], 6), C.Skin, J.Arm, s, 0, 0.8) }
    else add(ball(0.0105, 0.036, 0.03, s * (wr[0] - 0.001), 0.79, 0.027, far ? 4 : 6), C.Skin, J.Arm, s, 0, 0.8);
    if (!far) add(tube(([[wr[0] - 0.002, 0.877, 0.036], [wr[0] - 0.009, 0.852, 0.056], [wr[0] - 0.014, 0.823, 0.06]] as V3[]).map(S), [0.0115, 0.0105, 0.007], 6), C.Skin, J.Arm, s, 0, 0.85);
  }
  if (!far) add(new THREE.BoxGeometry(0.01, 0.15, 0.072).translate(wr[0] - 0.012 + (extra ? 0.03 : 0), 0.83, 0.048), C.Phone, J.Arm, 1, OPT.Phone, 1);
  if (school) { add(column([[0.98, 0.115, 0.05, 0, -0.165], [1.02, 0.14, 0.075, 0, -0.18], [1.2, 0.14, 0.085, 0, -0.185], [1.36, 0.12, 0.066, 0, -0.17], [1.42, 0.07, 0.035, 0, -0.155]], n(18, 12, 6)), C.Bag, J.Body, 0, 0, 0.95); if (!far) for (const x of [-1, 1]) add(lay(shirt, ([[0.085, 1.4, -0.11], [0.09, 1.455, -0.03], [0.09, 1.42, 0.045], [0.095, 1.32, 0.09], [0.115, 1.2, 0.08], [0.15, 1.1, 0.0]] as V3[]).map((c) => ({ c: flip(c, x), w: [0.016, 0, 0] as V3 })), 1, 0.007), C.Bag, J.Body, 0, 0, 1) }
  else { const h = woman ? 0.86 : 1; add(column([[0.8, 0.03, 0.12, -0.245 * h, -0.02], [0.83, 0.05, 0.14, -0.25 * h, -0.02], [0.95, 0.05, 0.135, -0.245 * h, -0.02], [1.02, 0.03, 0.125, -0.24 * h, -0.02], [1.03, 0.008, 0.12, -0.24 * h, -0.02]], n(14, 9, 6)), C.Bag, J.Body, 0, OPT.Bag, 0.95); if (!far) add(lay(kind === 1 ? (x, y, z) => Math.min(tight(x, y, z), saree(x, y, z)) - 0.012 : (x, y, z) => chest(x, y, z) - (kind === 3 ? 0.01 : 0), ([[-0.24 * h, 1.02, 0.02], [-0.16, 1.14, 0.09], [-0.06, 1.27, 0.13], [0.04, 1.38, 0.09], [0.085, 1.45, 0.0], [0.06, 1.4, -0.09], [-0.05, 1.25, -0.13], [-0.16, 1.12, -0.1], [-0.24 * h, 1.02, -0.05]] as V3[]).map((c) => ({ c, w: [0.007, 0.009, 0] as V3 })), 1, 0.012), C.Bag, J.Body, 0, OPT.Bag, 1) }
  return mergeGeometries(o)!;
}
/** shirt and trousers, saree, shirt and lungi, salwar kameez, schoolchild */
export const KINDS = 5;
/** faces and fingers for those nearest, simpler figures along the street, and very simple ones far off; filled by dressPeople */
export const PEOPLE: THREE.BufferGeometry[] = [], PEOPLE_MID: THREE.BufferGeometry[] = [], PEOPLE_FAR: THREE.BufferGeometry[] = [];
/** hair, cap and helmet need a little more room on the modelled head */
function roomy(g: THREE.BufferGeometry) {
  const p = g.attributes.position, a = g.attributes.aLimb;
  for (let i = 0; i < p.count; i++) { const o = a.getW(i); if (o === OPT.Cap || o === OPT.Helmet) p.setXYZ(i, p.getX(i) * 1.07, 1.6 + (p.getY(i) - 1.6) * 1.09, p.getZ(i) * 1.05 - 0.002); else if (o === OPT.Bag) p.setXYZ(i, p.getX(i) + Math.sign(p.getX(i)) * 0.012, p.getY(i), p.getZ(i) * 1.1) }
  return g;
}
/** bag straps lie on top of the modelled clothes: every stretch of strap is lifted along the cloth under it until all of it is clear */
function strapped(g: THREE.BufferGeometry, cloth: THREE.BufferGeometry) {
  const p = g.attributes.position, a = g.attributes.aLimb, lit = g.attributes.aShade, P = cloth.attributes.position, N = cloth.attributes.normal, L = cloth.attributes.aLimb, on: number[] = [], under: number[] = [];
  for (let i = 0; i < p.count; i++) if (a.getX(i) === C.Bag && a.getY(i) === J.Body && lit.getX(i) % 2 === 1) on.push(i);
  if (!on.length) return g; for (let i = 0; i < P.count; i++) if (P.getY(i) > 0.9 && P.getY(i) < 1.55 && Math.floor(L.getY(i)) !== J.Head && L.getX(i) !== C.Skin) under.push(i);
  for (let pass = 0; pass < 3; pass++) {
  const V = on.map((i) => { let q = 0, best = 9; for (const j of under) { const d = (P.getX(j) - p.getX(i)) ** 2 + (P.getY(j) - p.getY(i)) ** 2 + (P.getZ(j) - p.getZ(i)) ** 2; if (d < best) { best = d; q = j } } const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = [N.getX(q), N.getY(q), N.getZ(q)]; return { x, y, z, n, up: 0.009 - (x - P.getX(q)) * n[0] - (y - P.getY(q)) * n[1] - (z - P.getZ(q)) * n[2] } });
  V.forEach((v, k) => { let up = 0; const n = [0, 0, 0]; for (const w of V) if ((w.x - v.x) ** 2 + (w.y - v.y) ** 2 + (w.z - v.z) ** 2 < 0.03 ** 2) { up = Math.max(up, w.up); for (let c = 0; c < 3; c++) n[c] += w.n[c] } const l = Math.min(up, 0.05) / (Math.hypot(n[0], n[1], n[2]) || 1); p.setXYZ(on[k], v.x + n[0] * l, v.y + n[1] * l, v.z + n[2] * l) });
  } return g;
}
/** Puts the crowd together, once, before anything is drawn: bodies and clothes from Blender (by kind, near and mid) with sandals, bags, caps and helmets from here; without them, the figures drawn in code. */
export function dressPeople(made: THREE.BufferGeometry[][] | null) {
  [PEOPLE, PEOPLE_MID, PEOPLE_FAR].forEach((l, d) => { for (let k = 0; k < KINDS; k++) l[k] = made && d < 2 ? mergeGeometries([made[k][d], strapped(roomy(person(k, d as Detail, true)), made[k][d])])! : person(k, d as Detail) });
}
/** share of each kind on the street, summing to one */
export const KIND_MIX = [0.42, 0.2, 0.1, 0.2, 0.08];
const KIND_SIZE = [1, 0.955, 0.98, 0.96, 0.74];
/** height of one person against the model */
export const personScale = (kind: number, tone: number) => (0.95 + tone * 0.1) * KIND_SIZE[kind];
/** slight or stout, without changing the height or the step */
export const personGirth = (tone: number) => 0.93 + 0.2 * ((tone * 57.31) % 1);

/**
 * The walk. iAnim: phase, stride (0 standing, 1 walking, more when running), tone seed, clock.
 * One full phase covers 1.43 m, which is what the hip angle and leg length reach, so a planted foot stays put.
 * A negative stride means seated, on whatever `aboard` in vehicles.ts put this person: the number says how. The hips then rest 82 cm above the model's origin.
 */
export const SEAT_HEIGHT = 0.82;
const POSE = /* glsl */ `
  float jc = floor(aLimb.y + .001), soft = aLimb.y - jc, sd = aLimb.z, mv = max(iAnim.y, 0.), sat = max(-iAnim.y, 0.), wk = min(mv, 1.), run = clamp((mv - 1.) * 3., 0., 1.), seed = iAnim.z, tm = iAnim.w; vec3 q = position, m = normal;
  float ph = iAnim.x + (sd < 0. ? 3.14159265 : 0.), still = (1. - wk) * step(sat, .5), amp = .428 * mv;
  float opt = aLimb.w, has = opt < .5 ? 1. : opt < 1.5 ? step(fract(seed * 37.7), .5) : opt < 2.5 ? step(fract(seed * 23.3), .3) : opt < 3.5 ? step(fract(seed * 29.7), .16) : opt < 4.5 ? step(fract(seed * 41.9), .5) : opt < 5.5 ? 1. - step(fract(seed * 41.9), .5) : opt < 6.5 ? step(fract(seed * 61.3), .1) : opt < 7.5 ? step(.5, sat) * step(sat, 2.5) : 1. - step(.5, sat) * step(sat, 2.5);
  if (sat > .5) { if (opt == 2. || opt == 3. || (sat < 2.5 && (opt == 4. || opt == 6.))) has = 0.; }
  // no two faces quite alike: width of the jaw, length of the nose
  if (jc == 4. && opt < .5) { float low = smoothstep(1.655, 1.58, q.y); q.x *= 1. + (fract(seed * 13.7) - .5) * .13 * low; q.z += (fract(seed * 47.3) - .4) * .012 * smoothstep(.022, .004, abs(q.x)) * smoothstep(1.592, 1.608, q.y) * smoothstep(1.665, 1.62, q.y) * step(.06, q.z); q.y -= (fract(seed * 83.1) - .5) * .012 * smoothstep(1.60, 1.54, q.y) * step(1.52, q.y); }
  vec3 q0 = q;
  if (sat > .5) {
    // hip, knee, shoulder, elbow; then how far the knees are apart and the back leans
    vec4 A = sat < 1.5 ? vec4(1.30, 1.22, .80, .55) : sat < 2.5 ? vec4(1.10, 1.50, .86, .42) : sat < 3.5 ? vec4(1.16, 1.50, .40, 1.05) : sat < 4.5 ? vec4(1.36, 1.0, .95, .70) : sat < 5.5 ? vec4(1.46, 1.38, .40, .98) : sat < 6.5 ? vec4(1.50, .52, .95, .62) : vec4(1.50, .60, .40, .98); vec2 B = sat < 1.5 ? vec2(.05, .04) : sat < 2.5 ? vec2(.17, .10) : sat < 3.5 ? vec2(.20, .03) : sat < 4.5 ? vec2(.07, -.10) : sat < 5.5 ? vec2(.02, -.10) : vec2(.05, -.20); float y = position.y;
    if (jc == 1. || jc == 3.) { float s = jc == 1. ? sign(sd) : clamp(q.x * 12., -1., 1.); if (jc == 1.) bend(q, m, .085, (A.y - A.x) * smoothstep(.12, .07, y)); bend(q, m, .5, -A.y * smoothstep(.58, .42, y)); q.x += s * B.x * smoothstep(.95, .5, y); bend(q, m, .92, A.x * smoothstep(1., .84, y)); if (jc == 3.) q += m * .02 * smoothstep(1., .9, y) * smoothstep(.7, .8, y); } // shirt tails and skirts lie outside the trousers when sitting
    else if (jc == 2.) { q.x -= sd * (sat < 2.5 ? -.05 : (sat > 3.5 && sat < 4.5) || (sat > 5.5 && sat < 6.5) ? .04 : .11) * smoothstep(1.2, .86, y); bend(q, m, 1.14, A.w * smoothstep(1.19, 1.09, y)); bend(q, m, 1.4, A.z * smoothstep(1.46, 1.36, y)); }
    else if (jc == 4.) { float look = .35 * sin(tm * .31 + seed * 90.) * smoothstep(.3, .9, sin(tm * .17 + seed * 50.)), c = cos(look), s = sin(look); q.xz = vec2(q.x * c + q.z * s, q.z * c - q.x * s); m.xz = vec2(m.x * c + m.z * s, m.z * c - m.x * s); }
    if (soft > .02) { q = mix(q, q0, soft); m = normalize(mix(m, normal, soft)); }
    if (jc != 1. && jc != 3.) q.z += B.y * max(0., y - .92);
  } else if (jc == 1.) {
    float hip = amp * sin(ph), sw = max(0., cos(ph + .5)), knee = (wk * .07 + mv * (.92 + .5 * run) * pow(sw, 1.6)) * (abs(sd) > 1.5 ? .12 : 1.), ank = (knee - hip) * mix(.92, .35, smoothstep(0., .6, sw));
    bend(q, m, .085, ank * smoothstep(.12, .07, q.y)); bend(q, m, .5, -knee * smoothstep(.56, .44, position.y)); bend(q, m, .92, hip * smoothstep(1., .86, position.y));
  } else if (jc == 2.) {
    float phone = step(fract(seed * 29.7), .16) * step(.5, sd), talk = still * step(.55, fract(seed * 71.1)) * (1. - phone);
    float sh = -.36 * mv * sin(ph) + .04 + talk * (.28 + .16 * sin(tm * 1.9 + seed * 60. + sd)), el = .16 + wk * (.16 + .22 * max(0., -sin(ph))) + run * 1.1 + talk * (.95 + .35 * sin(tm * 2.6 + seed * 90. + sd * 2.));
    sh = mix(sh, .5, phone); el = mix(el, 1.72, phone); bend(q, m, 1.14, el * smoothstep(1.19, 1.09, position.y)); bend(q, m, 1.4, sh * smoothstep(1.46, 1.36, position.y));
  } else if (jc == 3.) {
    float r = sin(iAnim.x) * amp, side = mix(-r, r, smoothstep(-.09, .09, q.x)), lead = q.z > 0. ? abs(r) : -abs(r), d = max(0., .92 - q.y); q.z += d * mix(side, lead, .6); q.x *= 1. - .05 * wk * d;
  } else if (jc == 4.) {
    float look = still * .55 * sin(tm * .37 + seed * 90.) * step(.16, fract(seed * 29.7)), c = cos(look), s = sin(look); q.xz = vec2(q.x * c + q.z * s, q.z * c - q.x * s); m.xz = vec2(m.x * c + m.z * s, m.z * c - m.x * s); bend(q, m, 1.5, -.42 * (1. - step(.16, fract(seed * 29.7))));
  }
  if (sat < .5) { if (soft > .02) { q = mix(q, q0, soft); m = normalize(mix(m, normal, soft)); } }
  if (jc != 1. && sat < .5) { float up = smoothstep(.95, 1.42, position.y); if (jc != 3.) { q.z -= q.x * .16 * wk * sin(iAnim.x) * up * (jc == 4. ? .3 : 1.); q.z += (.035 * wk + .16 * run) * max(0., position.y - .92); } }
  q.x += still * .022 * sin(tm * .53 + seed * 40.) * smoothstep(.1, .95, position.y) + .014 * wk * cos(iAnim.x) * smoothstep(0., .9, position.y);
  q.y -= .83 * (1. - cos(amp * sin(iAnim.x)));
  if (has < .5) q = vec3(0., 1.2, 0.);`;
const HEAD = `attribute vec4 aLimb; attribute vec4 iAnim;
void bend(inout vec3 p, inout vec3 n, float y, float a){ float c = cos(a), s = sin(a); vec2 q = vec2(p.y - y, p.z); p.y = y + q.x * c + q.y * s; p.z = q.y * c - q.x * s; n.yz = vec2(n.y * c + n.z * s, n.z * c - n.y * s); }`;
export const peopleMaterial = patchStandard(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), 'people', {
  vertexHead: `${HEAD} attribute float aShade; varying float vP, vSeed, vShade; varying vec3 vQ;`,
  vertexMain: `${POSE} transformed = q; vP = aLimb.x; vSeed = iAnim.z; vShade = aShade; vQ = position; vNormal = normalize(normalMatrix * mat3(instanceMatrix) * m);`,
  fragHead: `varying float vP, vSeed, vShade; varying vec3 vQ; float vCut, vSkin, vGloss; vec3 hue(float h){ return clamp(abs(mod(h * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.); }
    float line(float d, float w, float px){ return 1. - smoothstep(w - px, w + px, abs(d)); }
    /** eyes, brows, lips and beard, drawn on the sculpted face; e is measured from the middle of an eye */
    vec3 face(vec3 c, vec3 q, float woman, float s1, float s2, float s3, float px, inout float gloss){
      vec2 e = vec2(abs(q.x) - .0315, q.y - 1.6345 - (abs(q.x) - .0315) * .06); float w = .0142, u = clamp(1. - e.x * e.x / (w * w), 0., 1.), shut = step(.965, fract(uTime * .21 + s1 * 9.)), up = mix(.0056 + .0008 * woman, -.0022, shut) * sqrt(u), lo = -.0040 * u, in_ = smoothstep(-px, px, up - e.y) * smoothstep(-px, px, e.y - lo) * step(abs(e.x), w);
      float r = length(e - vec2(0., .0004)); vec3 ball = mix(vec3(.50, .47, .43), mix(vec3(.045, .022, .012), vec3(.012), smoothstep(.0030 + px, .0030 - px, r)), smoothstep(.0061 + px, .0061 - px, r)); ball *= .55 + .45 * smoothstep(0., .0045, up - e.y);
      c *= 1. - .30 * smoothstep(.017, .004, length(e * vec2(.72, 1.25)));                                   // shade of the socket
      c *= 1. - .35 * line(e.y - up - .0042, .0008, px) * step(abs(e.x), w * .85);                            // fold of the lid
      c = mix(c, ball, in_); gloss = mix(gloss, .12, in_); c = mix(c, vec3(.010, .008, .007), line(e.y - up, .0011 + .0006 * woman, px) * step(abs(e.x), w + .0015 + .002 * woman) * .92); c *= 1. - .25 * line(e.y - lo, .0007, px) * step(abs(e.x), w);
      float bx = (abs(q.x) - .034) / .0205, by = q.y - (1.6555 + .0035 * woman + .0035 * (1. - bx * bx) - .0015 * bx), thick = mix(.0040, .0022, woman) * (1. - .45 * smoothstep(0., 1., bx)); float brow = line(by, thick, px + .0008) * smoothstep(1.05, .85, abs(bx)); c = mix(c, vec3(.016, .012, .010), brow * (.72 + .2 * sin(q.x * 2600. + q.y * 900.) * step(px, .0009)) * .95);
      float lx = q.x / mix(.0245, .0222, woman), m = 1. - lx * lx, cup = .0052 + .0012 * cos(q.x * 330.), lip = step(0., m) * smoothstep(-px, px, cup * m - (q.y - 1.5738)) * smoothstep(-px, px, (q.y - 1.5738) + .0078 * m) * step(.05, q.z); vec3 red = mix(c * vec3(1.02, .70, .66), vec3(.30, .06, .06), woman * step(.45, s2) * .75); c = mix(c, red, lip * .9); gloss = mix(gloss, .34, lip); c *= 1. - .6 * line(q.y - 1.5738 + .0012 * (1. - m), .0007, px) * step(0., m + .08) * step(.05, q.z);
      c = mix(c, c * vec3(1.14, .93, .88), .6 * smoothstep(.024, .006, length(q - vec3(sign(q.x) * .040, 1.603, .070)))); c *= 1. - .55 * smoothstep(.0042, .0018, length(vec2(abs(q.x) - .0068, q.y - 1.5935))) * step(.088, q.z); // cheeks, nostrils
      if (woman < .5) {
        float ear = smoothstep(.058, .045, abs(q.x)) , jaw = smoothstep(1.604, 1.590, q.y) * smoothstep(1.522, 1.540, q.y) * smoothstep(-.012, .012, q.z), side_ = smoothstep(.052, .062, abs(q.x)) * smoothstep(1.64, 1.60, q.y) * smoothstep(-.006, .008, q.z) * smoothstep(1.535, 1.55, q.y), tash = smoothstep(.0026, .0045, q.y - 1.5745) * smoothstep(1.5925, 1.5895, q.y + abs(q.x) * .28) * smoothstep(.034, .027, abs(q.x)) * step(.05, q.z);
        float patch_ = smoothstep(.013, .006, abs(q.x)) * smoothstep(1.5655, 1.5625, q.y), hairs = .78 + .22 * sin(q.x * 2100. + sin(q.y * 1300.) * 2.) * step(px, .0009), full = step(s3, .24), only = step(.24, s3) * step(s3, .62); jaw *= 1. - lip; jaw *= max(smoothstep(.018, .034, abs(q.x)), max(patch_, smoothstep(1.562, 1.556, q.y)));
        c = mix(c, vec3(.018, .014, .012), max(max(jaw, side_) * full, tash * max(full, only)) * hairs * .9); c *= 1. - .17 * max(jaw, tash) * (1. - full) * vec3(1., .9, .8);
      } else if (s1 > .35) c = mix(c, s2 < .5 ? vec3(.34, .02, .02) : vec3(.03, .01, .015), smoothstep(.0027 + px, .0027 - px, length(vec2(q.x, q.y - 1.6595))) * step(0., q.z));
      return c;
    }
    /** what a sculpted face still needs: lash line, moustache and beard, cheeks, bindi */
    vec3 features(vec3 c, vec3 q, float woman, float s1, float s2, float s3, float px, inout float gloss){
      vec2 e = vec2(abs(q.x) - mix(.0330, .0313, woman), q.y - 1.6592); float d = length(e / vec2(.0140, .0078)); c *= 1. - .22 * smoothstep(2.2, .9, d) * step(.03, q.z); c = mix(c, vec3(.012, .009, .008), smoothstep(1.24, 1.02, d) * step(.03, q.z) * (e.y > -.001 ? .6 : .12 + .3 * woman));
      c = mix(c, c * vec3(1.14, .93, .88), .55 * smoothstep(.026, .006, length(q - vec3(sign(q.x) * .043, 1.618, .070)))); 
      if (woman < .5) {
        float lip = smoothstep(.0305, .0265, abs(q.x)) * smoothstep(1.5745, 1.5775, q.y) * smoothstep(1.599, 1.5965, q.y), jaw = smoothstep(1.612, 1.598, q.y) * smoothstep(1.522, 1.540, q.y) * smoothstep(-.016, .010, q.z), side_ = smoothstep(.054, .064, abs(q.x)) * smoothstep(1.665, 1.625, q.y) * smoothstep(-.010, .004, q.z) * smoothstep(1.545, 1.56, q.y) * step(abs(q.x), .079);
        float tash = smoothstep(1.5955, 1.5985, q.y) * smoothstep(1.6115, 1.6075, q.y + abs(q.x) * .22) * smoothstep(.037, .029, abs(q.x)) * step(.05, q.z), patch_ = smoothstep(.013, .006, abs(q.x)) * smoothstep(1.5755, 1.5725, q.y), hairs = .78 + .22 * sin(q.x * 2100. + sin(q.y * 1300.) * 2.) * step(px, .0009), full = step(s3, .24), only = step(.24, s3) * step(s3, .62);
        jaw *= 1. - lip; jaw *= max(smoothstep(.018, .034, abs(q.x)), max(patch_, smoothstep(1.574, 1.567, q.y))); c = mix(c, vec3(.018, .014, .012), max(max(jaw, side_) * full, tash * max(full, only)) * hairs * .9); c *= 1. - .17 * max(jaw, tash) * (1. - full) * vec3(1., .9, .8);
      } else if (s1 > .35) c = mix(c, s2 < .5 ? vec3(.34, .02, .02) : vec3(.03, .01, .015), smoothstep(.0029 + px, .0029 - px, length(vec2(q.x, q.y - 1.6745))) * step(0., q.z));
      return c;
    }`,
  color: `float P1 = floor(vP + .5), form = 0.; if (P1 == 15.) { P1 = 1.; form = 1.; } float sd = floor(vSeed * 4096. + .5) / 4096.; float s1 = fract(sd * 17.3), s2 = fract(sd * 53.7), s3 = fract(sd * 91.1), s4 = fract(sd * 131.9), woman = step(1.5, vShade), open = clamp(vShade - 2. * woman, 0., 1.); vec3 c = vec3(.5); vCut = 0.; vSkin = 0.; float gloss = .88;
    float fw = max(max(fwidth(vQ.y), fwidth(vQ.x)), .0002), fine = 1. - smoothstep(.006, .02, fw), wv = vn(vec2(vQ.x * 9. + vQ.z * 7., vQ.y * 5.) + sd * 50.);
    vec3 shirt = s3 < .24 ? vec3(.58, .58, .56) : s3 < .38 ? vec3(.27, .37, .49) : s3 < .48 ? vec3(.47, .42, .32) : s3 < .56 ? vec3(.05, .07, .13) : s3 < .64 ? vec3(.30, .06, .06) : s3 < .72 ? vec3(.10, .20, .14) : s3 < .80 ? vec3(.05) : mix(hue(s1), vec3(.5), .6) * .48;
    vec3 rich = mix(hue(s2), vec3(.45), .40) * mix(.17, .40, s3);
    if (P1 == 0.) {
      c = shirt; if (woman > .5) { c = mix(hue(s1), vec3(.5), .5) * mix(.2, .5, s3); vec2 g = fract(vec2(atan(vQ.x, vQ.z) * 7., vQ.y * 17.) + vec2(.5 * step(.5, fract(vQ.y * 8.5)), 0.)) - .5; if (s4 < .6) c = mix(c, mix(c, vec3(.62, .55, .42), .6), fine * smoothstep(.17, .10, length(g))); if (vQ.y < .49 || (vQ.y > 1.34 && vQ.z > .04 && abs(vQ.x) < .016)) c = mix(c, vec3(.55, .42, .16), .65); }
      else { if (s4 < .4) { float k = 26. + 20. * s1, a = smoothstep(.66, .72, fract(vQ.x * k)), b = smoothstep(.66, .72, fract(vQ.y * k)); c = mix(c, c * .55, fine * max(a, b * step(s4, .22)) * .7); }
        if (vQ.z > .05 && vQ.y < 1.45) { c *= 1. - .30 * line(vQ.x - .013, .0009, fw) - .12 * line(vQ.x + .013, .0007, fw); float by = fract((vQ.y - .02) * 11.) / 11. - .045; c = mix(c, vec3(.55), .8 * fine * smoothstep(.0052 + fw, .0052 - fw, length(vec2(vQ.x, by)))); vec2 k = vec2(vQ.x - .075, vQ.y - 1.27); c *= 1. - .28 * fine * max(line(abs(k.x) - .042, .0008, fw) * step(abs(k.y), .05), line(abs(k.y) - .05, .0009, fw) * step(abs(k.x), .042)); } c *= 1. - .22 * line(vQ.y - .828, .0008, fw); }
    }
    else if (P1 == 1.) { vSkin = 1.; gloss = .5; c = mix(vec3(.150, .080, .048), vec3(.40, .245, .160), s1) * (.94 + .12 * vn(vQ.xy * 60. + vQ.z * 40.)); if (form > .5) c = features(c, vQ, woman, s1, s2, s3, max(fw * .7, .00035), gloss); else if (vQ.y > 1.5) c = face(c, vQ, woman, s1, s2, s3, max(fw * .7, .00035), gloss); else if (woman > .5 && s4 > .3 && vQ.y > .905 && vQ.y < .93 && abs(vQ.x) > .15) { float b = fract(vQ.y * 160.); c = mix(c, s2 < .5 ? vec3(.62, .42, .12) : rich.gbr, .85); gloss = .3; c *= .7 + .5 * b; } }
    else if (P1 == 2.) { c = woman > .5 ? mix(hue(s1), vec3(.5), .45) * mix(.45, .18, s3) : s2 < .42 ? vec3(.035, .055, .115) : s2 < .66 ? vec3(.045) : s2 < .84 ? vec3(.24, .20, .14) : vec3(.13, .135, .14); if (woman < .5) { c *= .92 + .16 * vn(vQ.xy * vec2(300., 90.)) * fine; float sx = abs(vQ.x) - .088; if (s2 < .42) c = mix(c, c * 1.9, .35 * smoothstep(.05, .0, abs(sx)) * smoothstep(.3, .6, vQ.y) * step(0., vQ.z)); c *= 1. - .25 * line(vQ.y - .062, .0009, fw); } }
    else if (P1 == 3.) { float a = atan(vQ.x, vQ.z + .012), st = woman > .5 ? vQ.x * 420. + sin(vQ.z * 60.) * 3. : a * 60. + vQ.y * 210.; c = (s4 > .86 ? vec3(.20, .19, .18) : vec3(.017, .013, .011)) * (.75 + .5 * fine * (.5 + .5 * sin(st)) * (.5 + vn(vec2(st * .07, vQ.y * 40.)))); gloss = .46; if (woman > .5 && abs(vQ.x) < .0022 && vQ.z > .02 && vQ.y > 1.69) c = mix(c, vec3(.16, .08, .05), .8 * fine);
    }
    else if (P1 == 4.) { c = rich; float m = smoothstep(.90, .94, fract(vQ.y * 13. + .5 * step(.5, fract(vQ.x * 6.5)))) * smoothstep(.76, .82, fract(vQ.x * 13.)); float hem = max(step(vQ.y, .10) * step(.05, abs(vQ.x) + abs(vQ.z)), line(vQ.y - .118, .003, fw)); c = mix(c, vec3(.60, .45, .15), max(m * fine * .75, hem * .85)); if (vQ.y > .62 && vQ.y < .76 && vQ.z < -.12) c = mix(rich.gbr, vec3(.60, .45, .15), .5 + .4 * step(.5, fract(vQ.y * 60.))); gloss = .52; }
    else if (P1 == 5.) { c = s1 < .5 ? vec3(.03) : s1 < .8 ? vec3(.10, .05, .025) : vec3(.42); if (vQ.y < .016 && woman < .5) c = s1 < .8 ? vec3(.02) : vec3(.55); gloss = .42; }
    else if (P1 == 6.) c = mix(rich.brg, vec3(.05), .25); else if (P1 == 7.) { c = s4 < .4 ? vec3(.04) : s4 < .7 ? vec3(.16, .08, .04) : vec3(.05, .10, .22); gloss = .6; }
    else if (P1 == 8.) c = vec3(.02);
    else if (P1 > 15.5) { // eyes, lips, brows and soles are modelled
      vec3 tone = mix(vec3(.150, .080, .048), vec3(.40, .245, .160), s1); float shut = step(.965, fract(uTime * .21 + s1 * 9.));
      if (P1 == 18.) { c = mix(tone * vec3(1.0, .66, .62), vec3(.30, .06, .06), woman * step(.45, s2) * .35); gloss = .42; vSkin = 1.; c *= 1. - .45 * line(vQ.y - 1.5868, .0011, fw); }
      else if (P1 == 19.) { c = s4 > .86 ? vec3(.17, .16, .15) : vec3(.016, .012, .010); c = mix(c, tone, .16 + .16 * woman); }
      else if (P1 == 22.) { c = vec3(.016); gloss = .4; if (vQ.z > 0. && abs(vQ.x) < .021 && (abs(vQ.x) > .015 || abs(vQ.y - .945) > .010)) { c = vec3(.5, .46, .38); gloss = .3; } }
      else if (P1 == 20.) c = s1 < .55 ? vec3(.022) : vec3(.50, .49, .46);
      else { vec2 e = vec2(abs(vQ.x) - mix(.0330, .0313, woman), vQ.y - 1.6592); float r = length(e), lid = e.y - .0062 * (1. - e.x * e.x / .00021), under = -.0052 * (1. - e.x * e.x / .00021) - e.y; vec3 white = vec3(.36, .325, .285) * (.4 + .6 * smoothstep(.0065, .0015, e.y)); c = P1 == 21. ? vec3(.005) : mix(vec3(.030, .015, .009), white, P1 == 17. ? 0. : smoothstep(.0058 - fw * .3, .0064 + fw * .3, r)); c = mix(c, vec3(.02, .014, .012), smoothstep(-.0016, .0, lid)); c = mix(c, tone * .62, max(smoothstep(.0010, .0022, lid), smoothstep(-.0002, .0010, under))); gloss = .1; if (shut > .5) { c = tone * .8; gloss = .5; vSkin = 1.; } }
    } else if (P1 == 9.) { c = s2 < .5 ? vec3(.60, .59, .56) : mix(hue(s1), vec3(.4), .45) * .33; float a = atan(vQ.x, vQ.z), k = smoothstep(.84, .88, fract(a * 4.5)) + smoothstep(.88, .92, fract(vQ.y * 9.)); c = mix(c, s2 < .5 ? c : c * 1.9, fine * min(k, 1.)); if (s2 < .5 && vQ.y < .16) c = mix(c, vec3(.45, .30, .08), step(.115, vQ.y) * step(vQ.y, .15)); }
    else if (P1 == 10.) c = vec3(.66, .64, .56); else if (P1 == 12.) c = s1 < .5 ? vec3(.58, .58, .56) : vec3(.32, .43, .56); else if (P1 == 14.) { c = s1 < .4 ? vec3(.025) : s1 < .6 ? vec3(.50) : s1 < .75 ? vec3(.30, .03, .03) : s1 < .88 ? vec3(.04, .08, .22) : vec3(.18, .19, .20); if (abs(abs(vQ.x) - .02) < .007 && s2 < .4) c = vec3(.45) * step(s1, .4) + c * step(.4, s1) * .5; gloss = .22; }
    else c = s1 < .5 ? vec3(.03, .05, .13) : vec3(.24, .06, .05);
    if (P1 != 1. && P1 != 3. && P1 != 8. && P1 < 15.5) { c *= .9 + .16 * wv; vCut = P1 == 5. || P1 == 7. || P1 == 14. ? 0. : 1.; }
    c *= mix(vec3(.42, .36, .34), vec3(1.), open); vGloss = gloss; diffuseColor.rgb = c * mix(1., .75, uWet);`,
  rough: 'roughnessFactor = vP > 7.5 && vP < 8.5 ? .15 : mix(vGloss, vGloss * .75, uWet);',
  // small creases and the weave of the cloth, only where they can be seen
  normal: `if (vCut > .5) { float px = length(fwidth(vQ)), k = 1. - smoothstep(.004, .012, px); if (k > 0.) { float w1 = sin(vQ.x * 19. + vSeed * 40.) + sin(vQ.z * 23. + vQ.y * 7.), w2 = sin(vQ.y * 21. + vSeed * 90.); float h = (sin(vQ.y * 62. + w1 * 2.1) * (.6 + .4 * w2) + .5 * sin(vQ.x * 71. - vQ.z * 66. + vQ.y * 23. + w1 * 1.7)) * .0011; vec3 X = dFdx(vViewPosition), Y = dFdy(vViewPosition), A = cross(Y, normal), B = cross(normal, X); float D = dot(X, A); vec3 G = sign(D) * (dFdx(h) * A + dFdy(h) * B); normal = normalize(abs(D) * normal + G * k); } }`,
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * uNight * vec3(.10, .075, .045) + (vP > 7.5 && vP < 8.5 ? vec3(.5, .7, 1.) * uNight * .5 : vec3(0.));',
});
// light goes a little way into skin and comes out redder, so shade creeps over a face instead of cutting it in two
{
  const base = peopleMaterial.onBeforeCompile, soft = directPlus('if (vSkin > .5) { float wrap = saturate((dot(geometryNormal, directLight.direction) + .35) / 1.35); reflectedLight.directDiffuse += directLight.color * max(wrap * wrap - dotNL, 0.) * vec3(1., .42, .26) * .55 * BRDF_Lambert(material.diffuseColor); }');
  peopleMaterial.onBeforeCompile = (s, r) => { base.call(peopleMaterial, s, r); s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', soft) };
}
/** shadows walk too */
export const peopleShadow = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
peopleShadow.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n vec3 bn = vec3(0., 1., 0.);\n${POSE.replace('m = normal', 'm = bn')} transformed = q;`) };
peopleShadow.customProgramCacheKey = () => 'people-shadow';

const chairs = new Map<string, THREE.InstancedMesh>();
/** one seated figure on its own, for the visitor's vehicle; kept, because its shape is shared with the crowd */
export function sitting(n: number, kind: number, pose: number, tone: number) {
  const k = `${n} ${kind} ${pose}`; let m = chairs.get(k);
  if (!m) { const g = new THREE.BufferGeometry(), s = PEOPLE[kind]; for (const a of ['position', 'normal', 'aLimb', 'aShade']) g.setAttribute(a, s.attributes[a]); g.setIndex(s.index); g.setAttribute('iAnim', new THREE.InstancedBufferAttribute(new Float32Array([0, -pose, tone, 0]), 4)); chairs.set(k, (m = new THREE.InstancedMesh(g, peopleMaterial, 1))); m.setMatrixAt(0, new THREE.Matrix4()); m.customDepthMaterial = peopleShadow; m.castShadow = m.receiveShadow = true; m.frustumCulled = false }
  const q = personScale(kind, tone); m.scale.setScalar(q); (m.geometry.attributes.iAnim as THREE.BufferAttribute).setZ(0, tone).needsUpdate = true; return m;
}
