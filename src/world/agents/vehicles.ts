import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { directPlus, patchStandard } from '../materials';
import { ball, skin, tube, type V3 } from './figure';

/**
 * aCol.w is the surface: 0 the vehicle's own paint, 1 plain colour, 2 headlamp, 3 tail lamp, 4 glass, 5 interior light, 6 bright metal,
 * 7 cabin cloth, 8 gloss plastic, 9 grille, 10 fixed glossy paint, 11 number plate, 12 the lining of a lit bus. For paint, aCol.xyz tells where the wheels are cut out: axle distance, radius, height.
 */
type Part = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
/** level of detail: 0 with a cabin behind clear glass, 1 along the street */
type Detail = 0 | 1;
function part(g: THREE.BufferGeometry, p: Part, hex?: number, arch?: V3) {
  if (!g.attributes.normal) g.computeVertexNormals(); const n = g.attributes.position.count, c = new THREE.Color(hex ?? 0xffffff), v: V3 = arch ?? (p === 0 ? [0, 0, 0] : [c.r, c.g, c.b]), a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a.set([...v, p], i * 4); if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
  g.setAttribute('aCol', new THREE.BufferAttribute(a, 4)); g.deleteAttribute('uv'); return g;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, p: Part, c?: number, rx = 0) => part(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), p, c);
const rod = (a: V3, b: V3, r: number, p: Part, c?: number, seg = 6) => part(tube([a, b], [r, r], seg), p, c);
const BLACK = 0x0d0d0e, GREY = 0x3a3d40, STEEL = 0xa9aeb2, TRIM = 0x1c1e21;
const { abs, cos, sin, min, max, PI } = Math;

/** tyre with a rounded shoulder round a dished rim, standing on the ground; `side` faces the rim outwards (0 = both) */
function wheel(r: number, w: number, x: number, z: number, side = 0, spokes = 5, seg = 14, rim: number = STEEL) {
  const h = w / 2, k = r > 0.29 && w > 0.12 ? 0.68 : 0.76, prof: [number, number][] = [[r * k, h * 0.8], [r * (k + 0.06), h * 0.96], [r * 0.9, h], [r * 0.975, h * 0.86], [r, h * 0.55], [r, -h * 0.55], [r * 0.975, -h * 0.86], [r * 0.9, -h], [r * (k + 0.06), -h * 0.96], [r * k, -h * 0.8]];
  const turned = (q: [number, number][], s = 1) => skin(q.map(([a, X]) => Array.from({ length: seg }, (_, j): V3 => { const t = (j / seg) * PI * 2 * s; return [x + X, r + sin(t) * a, z + cos(t) * a] })), false), o = [part(turned(prof), 1, 0x121214)];
  for (const s of side ? [side] : [-1, 1]) {
    // rim: lip, barrel, dark brake behind, hub, then the spokes, thick at the hub and leaning inwards
    o.push(part(turned([[r * (k + 0.015), s * h * 0.86], [r * (k - 0.03), s * h * 0.9], [r * (k - 0.07), s * h * 0.6], [r * (k - 0.08), s * h * 0.05]], s), 6, rim), part(new THREE.CircleGeometry(r * (k - 0.07), seg).rotateY((s * PI) / 2).translate(x + s * h * 0.05, r, z), 1, 0x17181a)); if (w > 0.12) o.push(part(new THREE.CircleGeometry(r * 0.42, seg).rotateY((s * PI) / 2).translate(x + s * h * 0.12, r, z), 6, 0x6d7174));
    o.push(part(skin([[r * 0.17, 0.3], [r * 0.16, 0.62], [r * 0.1, 0.68]].map(([a, X]) => Array.from({ length: 8 }, (_, j): V3 => { const t = (j / 8) * PI * 2 * s; return [x + s * h * X, r + sin(t) * a, z + cos(t) * a] }))), 6, rim));
    for (let i = 0; i < spokes; i++) { const a = (i / spokes) * PI * 2 + 0.3, wide = spokes > 5 ? 0.028 : 0.085, bar = skin([[0.1, wide * 1.25, 0.6, 0.2], [k - 0.25, wide, 0.72, 0.34], [k - 0.035, wide * 1.15, 0.82, 0.5]].map(([q, t, X, Y]): V3[] => [[Y, q, -t], [X, q, -t * 0.75], [X, q, t * 0.75], [Y, q, t]].map(([X1, q1, t1]): V3 => { const b = a, u = q1 * r, v = t1 * r; return [x + s * h * X1, r + sin(b) * u + cos(b) * v, z + cos(b) * u - sin(b) * v] })), false); o.push(part(bar, 6, rim)) }
  }
  return o;
}
/** half outline of a rounded body section, from the middle of the floor to the middle of the top: [share of half width, share of height] */
const SECTION: [number, number][] = [[0, 0], [0.8, 0], [0.95, 0.07], [0.985, 0.22], [1, 0.45], [0.99, 0.68], [0.955, 0.86], [0.88, 0.965], [0.72, 1], [0, 1.02]];
/** a car's side: sill, a waist pressed in below the shoulder line, and the ledge under the windows */
const CARBODY: [number, number][] = [[0, 0], [0.8, 0], [0.905, 0.02], [0.95, 0.07], [0.968, 0.16], [0.977, 0.3], [0.983, 0.46], [0.99, 0.6], [1, 0.71], [0.998, 0.77], [0.982, 0.83], [0.97, 0.9], [0.945, 0.955], [0.9, 0.985], [0.85, 0.994], [0.6, 1.006], [0.3, 1.013], [0, 1.016]];
const halfRing = (sec: [number, number][], [z, w, y0, y1]: Key): V3[] => sec.map(([u, v]): V3 => [u * w, y0 + (y1 - y0) * v, z]);
const ringOf = (h: V3[]) => [...h, ...h.slice(1, -1).reverse().map(([x, y, q]): V3 => [-x, y, q])].reverse();
/** stations along the length: [z, half width, floor, top] */
type Key = [number, number, number, number];
const shell = (st: Key[]) => skin(st.map((k) => ringOf(halfRing(SECTION, k))));
/** smooth stations between the given ones, without overshooting them */
function finer(keys: Key[], times: number): Key[] {
  if (times < 2) return keys; const n = keys.length, m = [1, 2, 3].map((c) => { const d = keys.slice(1).map((k, i) => (k[c] - keys[i][c]) / (k[0] - keys[i][0])); return keys.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]))) }), o: Key[] = [];
  for (let i = 0; i < n - 1; i++) for (let q = 0; q < times; q++) { const a = keys[i], b = keys[i + 1], h = b[0] - a[0], t = q / times, t2 = t * t, t3 = t2 * t; o.push([a[0] + h * t, ...[1, 2, 3].map((c) => (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * h * m[c - 1][i] + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * h * m[c - 1][i + 1])] as Key) }
  return [...o, keys[n - 1]];
}
type Cut = (x: number, y: number, z: number) => boolean;
/** drop the faces whose middle is inside an opening */
function open(g: THREE.BufferGeometry, cut: Cut) { const p = g.attributes.position, ix = g.index!.array, o: number[] = []; for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [ix[i], ix[i + 1], ix[i + 2]]; if (!cut((p.getX(a) + p.getX(b) + p.getX(c)) / 3, (p.getY(a) + p.getY(b) + p.getY(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3)) o.push(a, b, c) } g.setIndex(o); return g }
/** a body stretched over stations, with faceted ends that can be curved afterwards */
function hull(sec: [number, number][], keys: Key[], cut: Cut = () => false, cols = 8) {
  const halves = keys.map((k) => halfRing(sec, k)), end = (h: V3[], front: boolean) => { const rows = h.slice(1, -1), g = skin(rows.map((q) => Array.from({ length: cols + 1 }, (_, c): V3 => [((c / cols) * 2 - 1) * q[0], q[1], q[2]])), false, false); if (!front) { const i = g.index!.array; for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]; g.computeVertexNormals() } return g };
  return mergeGeometries([skin(halves.map(ringOf), false), end(halves[halves.length - 1], true), end(halves[0], false)].map((g) => open(g, cut)))!;
}
/** curve nose and tail as seen from above */
function bow(g: THREE.BufferGeometry, w: number, f: number, front: number, back: number) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), x = min(1, abs(p.getX(i)) / w) ** 2.3, a = max(0, (z - f + 0.6) / 0.6), b = max(0, (-z - f + 0.45) / 0.45); p.setZ(i, z - front * x * a * a + back * x * b * b) } g.computeVertexNormals(); return g }
/** something flat pressed onto a body: lamps, grilles and gaps lie on the real surface */
class Press {
  private t: Float32Array;
  constructor(g: THREE.BufferGeometry) { const p = g.attributes.position, ix = g.index!.array; this.t = new Float32Array(ix.length * 3); for (let i = 0; i < ix.length; i++) this.t.set([p.getX(ix[i]), p.getY(ix[i]), p.getZ(ix[i])], i * 3) }
  /** first surface met from 2 m before `o` along `d` */
  hit(o: V3, d: V3, off: number): V3 | null {
    const t = this.t, ox = o[0] - d[0] * 2, oy = o[1] - d[1] * 2, oz = o[2] - d[2] * 2; let best = 1e9;
    for (let i = 0; i < t.length; i += 9) {
      const e1x = t[i + 3] - t[i], e1y = t[i + 4] - t[i + 1], e1z = t[i + 5] - t[i + 2], e2x = t[i + 6] - t[i], e2y = t[i + 7] - t[i + 1], e2z = t[i + 8] - t[i + 2], px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz; if (abs(det) < 1e-12) continue;
      const sx = ox - t[i], sy = oy - t[i + 1], sz = oz - t[i + 2], u = (sx * px + sy * py + sz * pz) / det; if (u < -1e-4 || u > 1.0001) continue; const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < -1e-4 || u + v > 1.0001) continue; const T = (e2x * qx + e2y * qy + e2z * qz) / det; if (T > 0 && T < best) best = T;
    }
    return best > 1e8 ? null : [ox + d[0] * (best - off), oy + d[1] * (best - off), oz + d[2] * (best - off)];
  }
  /** a patch: P gives a point for each s, t in 0..1 */
  patch(P: (s: number, t: number) => V3, d: V3, nu: number, nv: number, off = 0.006) {
    const pos: number[] = [], ok: boolean[] = [], ix: number[] = []; for (let i = 0; i <= nv; i++) for (let j = 0; j <= nu; j++) { const h = this.hit(P(j / nu, i / nv), d, off); ok.push(!!h); pos.push(...(h ?? [0, 0, 0])) }
    for (let i = 0; i < nv; i++) for (let j = 0; j < nu; j++) { const a = i * (nu + 1) + j, b = a + 1, c = a + nu + 1, e = c + 1; if (ok[a] && ok[b] && ok[c] && ok[e]) ix.push(a, b, e, a, e, c) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); const n = g.attributes.normal; let s = 0; for (let i = 0; i < n.count; i++) s += n.getX(i) * d[0] + n.getY(i) * d[1] + n.getZ(i) * d[2]; if (s > 0) { for (let k = 0; k < ix.length; k += 3) [ix[k], ix[k + 1]] = [ix[k + 1], ix[k]]; g.setIndex(ix); g.computeVertexNormals() } return g;
  }
  /** a line `w` wide through points on the surface */
  line(pts: V3[], d: V3, w: number, off = 0.004, step = 5) { const at = (s: number): V3 => { const q = s * (pts.length - 1), i = min(pts.length - 2, Math.floor(q)), t = q - i; return [0, 1, 2].map((c) => pts[i][c] + (pts[i + 1][c] - pts[i][c]) * t) as V3 }; return this.patch((s, t) => { const p = at(s), a = at(max(0, s - 0.02)), b = at(min(1, s + 0.02)), T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], c = [T[1] * d[2] - T[2] * d[1], T[2] * d[0] - T[0] * d[2], T[0] * d[1] - T[1] * d[0]], l = Math.hypot(...c) || 1, k = ((t - 0.5) * w) / l; return [p[0] + c[0] * k, p[1] + c[1] * k, p[2] + c[2] * k] }, d, (pts.length - 1) * step, 1, off) }
}
/** rounded rectangle at one height: half width at the back and front, then the two ends */
function plan(y: number, wb: number, wf: number, z0: number, z1: number, r: number): V3[] {
  const o: V3[] = [], arc = (cx: number, cz: number, q: number, a0: number) => { for (let i = 0; i < 4; i++) { const a = a0 + (i / 3) * (PI / 2); o.push([cx + cos(a) * q, y, cz + sin(a) * q]) } };
  arc(wf - r, z1 - r, r, 0); arc(-wf + r, z1 - r, r, PI / 2); arc(-wb + r, z0 + r, r, PI); arc(wb - r, z0 + r, r, PI * 1.5); return o.reverse();
}
/** a model with its glass apart, because clear glass is drawn after everything else */
interface Model { solid: THREE.BufferGeometry; glass: THREE.BufferGeometry | null }
function model(o: THREE.BufferGeometry[], clear: boolean): Model { const isGlass = (g: THREE.BufferGeometry) => g.attributes.aCol.getW(0) === 4, G = clear ? o.filter(isGlass) : []; return { solid: mergeGeometries(clear ? o.filter((g) => !isGlass(g)) : o)!, glass: G.length ? mergeGeometries(G)! : null } }

// ------------------------------------------------------------------ cabins
const SEAT = [0x2a2b2e, 0x8a7d68, 0x4a4540];
/** a seat with cushion, back and head restraint; y is where one sits */
function seat(x: number, y: number, z: number, w: number, c: number, rests: number[] = [0]) {
  const o = [part(shell([[z - 0.24, w * 0.46, y - 0.14, y - 0.03], [z - 0.16, w * 0.5, y - 0.16, y], [z + 0.2, w * 0.5, y - 0.15, y + 0.015], [z + 0.27, w * 0.46, y - 0.13, y - 0.02]]).translate(x, 0, 0), 7, c), part(shell([[-0.07, w * 0.44, 0.02, 0.5], [-0.03, w * 0.5, 0, 0.56], [0.045, w * 0.49, 0, 0.55], [0.07, w * 0.4, 0.05, 0.48]]).rotateX(-0.2).translate(x, y - 0.03, z - 0.24), 7, c)];
  for (const q of rests) o.push(part(ball(0.125, 0.07, 0.045, x + q, y + 0.57, z - 0.36, 10), 7, c)); return o;
}
const steering = (x: number, y: number, z: number, r = 0.18, tilt = -0.45) => [part(new THREE.TorusGeometry(r, 0.015, 6, 20).rotateX(tilt).translate(x, y, z), 1, 0x111113), part(ball(r * 0.34, r * 0.3, 0.03, x, y, z, 8), 1, 0x1a1b1e), ...[0, 2.2, -2.2].map((a) => { const g = tube([[0, 0, 0], [sin(a) * r, -cos(a) * r, 0]], [0.014, 0.012], 5).rotateX(tilt).translate(x, y, z); return part(g, 1, 0x1a1b1e) })];
/** dashboard from side to side: outline in height and length */
const dash = (w: number, y: number, z: number) => part(skin([[-1, 0.96], [-0.5, 1], [0.5, 1], [1, 0.96]].map(([k, q]) => ([[z, y], [z - 0.2, y + 0.035], [z - 0.36, y + 0.02], [z - 0.41, y - 0.05], [z - 0.37, y - 0.2], [z - 0.24, y - 0.36], [z, y - 0.36]] as [number, number][]).map(([Z, Y]): V3 => [k * w * q, Y, Z]))), 1, TRIM);
/** glass, pillars and roof above the belt line */
interface House { w: number; belt: number; roof: number; tail: number; rear: number; wind: number; front: number; lean?: number; narrow?: number }
function house(h: House, d: Detail, o: THREE.BufferGeometry[], pillars: [number, number, number, boolean][]) {
  const y0 = h.belt - 0.03, y1 = h.roof - 0.07, half = (k: number) => h.w * (0.925 - (h.narrow ?? 0.165) * k + 0.03 * k * (1 - k)), zr = h.rear, zf = h.front, gl = (k: number) => plan(y0 + (y1 - y0) * k, half(k) * 0.965, half(k) * 0.955, h.tail + (zr - h.tail) * k, h.wind + (zf - h.wind) * k, 0.13);
  const first = o.length; o.push(part(skin([0, 0.25, 0.5, 0.75, 1].filter((_, i) => d === 0 || i % 2 === 0).map(gl), false), 4, 0x0c1216));
  const crown = (y: number, q: number) => plan(y, half(1) - q, half(1) - q, zr + q * 1.25 - 0.02, zf - q * 1.5 + 0.03, 0.16 * max(0.35, 1 - q));
  o.push(part(skin([[0.0, -0.025], [0.004, 0.035], [0.035, 0.055], [0.12, 0.075], [0.28, 0.088], [half(1) * 0.7, 0.094]].filter((_, i) => d === 0 || i !== 3).map(([q, y]) => crown(y1 + y, q - 0.012))), 0));
  if (d === 0) o.push(part(skin([plan(y1 - 0.024, half(1) - 0.01, half(1) - 0.01, zr, zf + 0.01, 0.15), plan(y1 - 0.02, half(1) * 0.5, half(1) * 0.5, zr + 0.4, zf - 0.4, 0.1)]), 7, 0xb8b2a6));
  for (const x of [-1, 1]) {
    const P = (k: number, z: number, e = 0.002): V3 => [x * (half(k) * 0.965 + e), y0 + (y1 - y0) * k, z], c = 0.045, seg = d === 0 ? 8 : 5;
    const bar = (a: V3, b: V3, r: number, p: Part, col?: number) => part(tube([a, [(a[0] + b[0]) / 2 + x * h.w * 0.0072, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], b], [r, r * 0.92, r * 0.86], seg), p, col);
    o.push(bar([x * (half(0) * 0.955 - c), y0, h.wind - 0.035], [x * (half(1) * 0.955 - c), y1, zf - 0.025], 0.032, 0), bar([x * (half(0) * 0.965 - c), y0, h.tail + 0.045], [x * (half(1) * 0.965 - c), y1, zr + 0.045], 0.055, 0));
    for (const [a, b, r, dark] of pillars) o.push(bar(P(0, a, -0.012), P(1, b, -0.012), r, dark ? 8 : 0, 0x0c0d0f));
    o.push(part(tube([[x * half(0) * 0.985, h.belt - 0.012, h.tail + 0.12], [x * half(0) * 0.992, h.belt - 0.008, h.wind - 0.1]], [0.011, 0.011], 4), 8, 0x101113));
  }
  for (let i = first; i < o.length; i++) arched(o[i], h);
}
/** the roof line falls away towards windscreen and tail */
function arched(g: THREE.BufferGeometry, h: House) { if (h.narrow) return g; const p = g.attributes.position, m = (h.front + h.rear) / 2 + 0.12, l = (h.front - h.rear) / 2; for (let i = 0; i < p.count; i++) { const y = p.getY(i), u = Math.min(1.5, abs(p.getZ(i) - m) / l); if (y > h.belt) p.setY(i, y - 0.058 * u ** 2.2 * ((y - h.belt) / (h.roof - h.belt))) } g.computeVertexNormals(); return g }

interface CarSpec { L: number; W: number; belt: number; roof: number; hood: number; wind: number; rear: number; tail: number; clad?: boolean; rails?: boolean; floor?: number; trim: number; grille: number }
function car(s: CarSpec, d: Detail): Model {
  const f = s.L / 2, b = -f, w = s.W / 2, g = s.floor ?? 0.2, r = s.clad ? 0.345 : 0.31, ax = s.L * 0.31, R = r + (s.clad ? 0.075 : 0.05), sedan = s.tail - b > 0.5, B = s.belt, H = s.hood, D = sedan ? B - 0.02 : B - 0.01, o: THREE.BufferGeometry[] = [], fine = d === 0, cy = r + 0.012, arch: V3 = [ax, R, cy];
  const keys: Key[] = [[b, w * 0.85, g + 0.2, D - 0.17], [b + 0.02, w * 0.905, g + 0.12, D - 0.085], [b + 0.07, w * 0.948, g + 0.07, D - 0.03], ...(sedan ? ([[b + 0.17, w * 0.972, g + 0.04, D - 0.006], [b + 0.45, w * 0.99, g + 0.01, D]] as Key[]) : []), [s.tail + 0.05, w * (sedan ? 1 : 0.98), g + (sedan ? 0 : 0.03), B - 0.004], ...(sedan ? [] : ([[b + 0.5, w, g, B]] as Key[])), [-0.2, w, g, B], [s.wind - 0.04, w, g, B], [s.wind + 0.12, w * 0.998, g, B - 0.02], [s.wind + 0.32, w * 0.993, g, (B + H) / 2], [f - 0.42, w * 0.985, g, H], [f - 0.21, w * 0.966, g + 0.01, H - 0.032], [f - 0.095, w * 0.945, g + 0.03, H - 0.075], [f - 0.03, w * 0.92, g + 0.06, H - 0.125], [f, w * 0.885, g + 0.11, H - 0.19]];
  const cabin: Cut = (x, y, z) => y > B - 0.05 && abs(x) < w * 0.86 && z > s.tail + 0.04 && z < s.wind - 0.03, body = bow(hull(CARBODY, finer(keys, fine ? 2 : 1), fine ? cabin : undefined, fine ? 10 : 6), w, f, 0.17, sedan ? 0.1 : 0.07), S = new Press(body); o.push(part(body, 0, undefined, arch));
  const mid = (s.wind + s.tail) / 2 - 0.1 + (sedan ? 0.05 : 0), bz = max(s.rear - 0.02, s.tail + 0.4), H0: House = { w, belt: B, roof: s.roof, tail: s.tail, rear: s.rear, wind: s.wind, front: s.wind - 0.76 }; house(H0, d, o, [[mid, mid - 0.05, 0.032, true], [bz - 0.02, bz + 0.1, 0.045, false]]);
  const F: V3 = [0, 0, -1], K: V3 = [0, 0, 1], UP: V3 = [0, -1, 0], nu = fine ? 8 : 4, nv = fine ? 3 : 2, q = (v: number) => (fine ? v : Math.ceil(v / 2));
  /** a patch on nose or tail: lower and upper edge given at both ends, as shares of the half width and heights */
  const pad = (dir: V3, x0: number, x1: number, lo: [number, number], hi: [number, number], p: Part, c: number, off = 0.006, n = nu, m = nv) => o.push(part(S.patch((a, t) => { const x = x0 + (x1 - x0) * a, y0 = lo[0] + (lo[1] - lo[0]) * a, y1 = hi[0] + (hi[1] - hi[0]) * a; return [x * w, y0 + (y1 - y0) * t, dir === F ? f : b] }, dir, n, m, off), p, c));
  pad(F, -s.grille, s.grille, [H - 0.3, H - 0.3], [H - 0.215, H - 0.215], 9, 0x0b0c0d, 0.005, q(10)); pad(F, -s.grille - 0.02, s.grille + 0.02, [H - 0.216, H - 0.216], [H - 0.2, H - 0.2], 6, 0xc9ced2, 0.012, q(10), 1); pad(F, -0.6, 0.6, [g + 0.13, g + 0.13], [g + 0.26, g + 0.26], 9, 0x0b0c0d, 0.005, q(10)); pad(F, -0.8, 0.8, [g + 0.114, g + 0.114], [g + 0.132, g + 0.132], 1, TRIM, 0.008, q(12), 1);
  o.push(part(ball(0.05, 0.04, 0.014, 0, H - 0.245, f + 0.004, q(12)), 6, 0xdfe3e6), box(0.5, 0.11, 0.014, 0, g + 0.33, f + 0.012, 11, 0xe6e6e0));
  for (const x of [-1, 1]) {
    // headlamps: a dark glossy housing with a lens and a bright bar in it, then fog lamps
    pad(F, x * 0.5, x * 0.955, [H - 0.285, H - 0.225], [H - 0.2, H - 0.12], 8, 0x15171a, 0.006); pad(F, x * 0.6, x * 0.78, [H - 0.262, H - 0.242], [H - 0.198, H - 0.172], 2, 0xf4f6ff, 0.011, q(4), q(2)); pad(F, x * 0.8, x * 0.92, [H - 0.232, H - 0.212], [H - 0.172, H - 0.142], 6, 0xc4c9cd, 0.011, q(4), q(2)); pad(F, x * 0.52, x * 0.93, [H - 0.276, H - 0.218], [H - 0.266, H - 0.208], 6, 0xe8ecef, 0.012, q(6), 1);
    pad(F, x * 0.66, x * 0.88, [g + 0.15, g + 0.17], [g + 0.25, g + 0.27], 8, 0x141619); pad(F, x * 0.73, x * 0.81, [g + 0.18, g + 0.185], [g + 0.235, g + 0.24], 6, 0xd8dde0, 0.012, 2, 2);
    // tail lamps, upright on hatchbacks, lying on saloons
    if (sedan) { pad(K, x * 0.5, x * 0.925, [D - 0.2, D - 0.21], [D - 0.085, D - 0.075], 3, 0x5e0a08, 0.007); pad(K, x * 0.54, x * 0.72, [D - 0.16, D - 0.163], [D - 0.125, D - 0.123], 6, 0xd8dde0, 0.013, q(3), 1) } else { pad(K, x * 0.68, x * 0.925, [B - 0.36, B - 0.33], [B - 0.075, B - 0.06], 3, 0x5e0a08, 0.007, q(5), q(5)); pad(K, x * 0.72, x * 0.88, [B - 0.25, B - 0.245], [B - 0.2, B - 0.195], 6, 0xd8dde0, 0.013, q(3), 1) }
    const O: V3 = [-x, 0, 0], X = x * w, side = (pts: [number, number][], wd: number, p: Part, c: number, off = 0.006) => o.push(part(S.line(pts.map(([z, y]): V3 => [X, y, z]), O, wd, off, fine ? 6 : 2), p, c));
    // gaps round the doors, handles, sill, mirror
    const df = s.wind - 0.1, dy = g + 0.1, top = B - 0.035; side([[df + 0.02, top], [df + 0.05, B - 0.3], [df + 0.02, dy + 0.04], [df - 0.05, dy]], 0.011, 1, 0x0a0a0b); side([[mid - 0.02, top], [mid, B - 0.3], [mid, dy]], 0.011, 1, 0x0a0a0b); side([[bz - 0.03, top], [bz - 0.02, B - 0.25], [max(-ax + R + 0.02, bz + 0.02), B - 0.48], [max(-ax + R + 0.06, bz + 0.08), dy]], 0.011, 1, 0x0a0a0b); side([[df - 0.05, dy], [max(-ax + R + 0.06, bz + 0.08), dy]], 0.01, 1, 0x0a0a0b);
    if (s.clad) side([[ax - R - 0.02, g + 0.075], [-ax + R + 0.02, g + 0.075]], 0.15, 1, 0x1d1f21, 0.006); else side([[ax - R - 0.02, g + 0.03], [-ax + R + 0.02, g + 0.03]], 0.05, 1, 0x141517, 0.004);
    for (const z of [mid + 0.15, bz + 0.17]) { const h = S.hit([X, B - 0.135, z], O, 0)!; o.push(part(ball(0.012, 0.02, 0.05, h[0], h[1], h[2], q(8)), 1, 0x0c0c0d), part(tube([[h[0], h[1] + 0.004, z - 0.085], [h[0] + x * 0.022, h[1] + 0.006, z - 0.05], [h[0] + x * 0.022, h[1] + 0.006, z + 0.05], [h[0], h[1] + 0.004, z + 0.085]], [0.011, 0.013, 0.013, 0.011], q(8)), 0)) }
    const mz = s.wind - 0.27, mx = X + x * 0.085; o.push(part(shell([[mz - 0.05, 0.088, -0.052, 0.056], [mz - 0.02, 0.1, -0.06, 0.064], [mz + 0.05, 0.085, -0.05, 0.052], [mz + 0.085, 0.04, -0.03, 0.03]]).translate(mx, B + 0.075, 0), 0), part(new THREE.PlaneGeometry(0.16, 0.088).rotateY(PI).translate(mx, B + 0.077, mz - 0.053), 6, 0x9fb0b8), rod([X * 0.93, B + 0.012, mz + 0.01], [mx - x * 0.03, B + 0.03, mz + 0.02], 0.02, 1, BLACK, 5));
    // wheel arches: a lip on the body, a dark lining behind it
    for (const z of [ax, -ax]) {
      const N = fine ? 20 : 10, a0 = Math.asin(max(-0.9, (g + 0.03 - cy) / R)), pts = Array.from({ length: N + 1 }, (_, i): V3 => { const a = a0 + ((PI - 2 * a0) * i) / N, p: V3 = [X, cy + sin(a) * R, z + cos(a) * R]; return S.hit(p, O, 0.002) ?? [X * 0.96, p[1], p[2]] }); o.push(part(tube(pts, pts.map(() => (s.clad ? 0.026 : 0.011)), fine ? 6 : 4), s.clad ? 1 : 0, s.clad ? 0x1d1f21 : undefined));
      o.push(part(skin([0.96, 0.62].map((k) => Array.from({ length: N + 1 }, (_, i): V3 => { const a = a0 + ((PI - 2 * a0) * i) / N; return [X * k, cy + sin(a) * (R + 0.012), z + cos(a) * (R + 0.012)] })), false, false), 1, 0x050506), part(new THREE.CircleGeometry(R + 0.012, N, 0, PI).rotateY((x * PI) / 2).translate(X * 0.62, cy, z), 1, 0x050506), ...wheel(r, 0.2, x * (w - 0.112), z, x, 5, fine ? 26 : 12, s.clad ? 0x8b9094 : 0xb4b9bd));
    }
    if (s.rails) { const y = s.roof - 0.015, X1 = x * w * 0.7, z1 = s.wind - 0.72, z0 = s.rear; o.push(part(arched(tube([[X1, y, z1 - 0.14], [X1, y + 0.055, z1 - 0.28], [X1, y + 0.055, z0 + 0.32], [X1, y, z0 + 0.16]], [0.012, 0.016, 0.016, 0.012], q(8)), H0), 6, 0x9aa0a4)) }
  }
  // shut lines of bonnet and boot, wipers in their tray, bumper, plate, exhaust, aerial
  if (fine) for (const x of [-1, 1]) o.push(part(S.line([[x * w * 0.84, 2, s.wind + 0.05], [x * w * 0.83, 2, f - 0.45], [x * w * 0.72, 2, f - 0.2]], UP, 0.007), 1, 0x0a0a0b)); o.push(part(S.patch((a, t) => [(a * 2 - 1) * w * 0.83, 2, s.wind - 0.01 + t * 0.07 - 0.05 * (a * 2 - 1) ** 2], UP, q(8), 1, 0.004), 1, 0x0c0d0e));
  if (sedan) o.push(part(S.line([[-w * 0.8, 2, s.tail - 0.06], [-w * 0.8, 2, b + 0.15]], UP, 0.007), 1, 0x0a0a0b), part(S.line([[w * 0.8, 2, s.tail - 0.06], [w * 0.8, 2, b + 0.15]], UP, 0.007), 1, 0x0a0a0b));
  pad(K, -0.85, 0.85, [g + 0.13, g + 0.13], [g + 0.225, g + 0.225], 1, TRIM, 0.01, q(12), 2); const py = sedan ? D - 0.29 : B - 0.3; pad(K, -0.38, 0.38, [py - 0.08, py - 0.08], [py + 0.085, py + 0.085], 8, 0x141619, 0.005, 4, 1); o.push(box(0.5, 0.11, 0.012, 0, py, b - 0.012, 11, 0xe6e6e0), rod([-0.45, g + 0.05, b + 0.25], [-0.45, g + 0.05, b + 0.05], 0.028, 6, 0x777c80, q(10))); pad(K, -0.42, 0.42, [py + 0.09, py + 0.09], [py + 0.104, py + 0.104], 6, 0xc9ced2, 0.012, q(6), 1);
  for (const x of [-0.32, 0.2]) o.push(rod([x, B + 0.012, s.wind - 0.005], [x + 0.46, B + 0.07, s.wind - 0.115 - 0.02], 0.007, 1, BLACK, 4)); o.push(part(skin([[0.0, 0.03, 0.075], [0.03, 0.018, 0.045], [0.055, 0.004, 0.008]].map(([y, a, c]) => Array.from({ length: 6 }, (_, j): V3 => [sin((j / 6) * PI * 2) * a, s.roof - 0.008 + y, s.rear + 0.3 - y * 0.9 + cos((j / 6) * PI * 2) * c]))), 8, 0x101214));
  if (fine) {
    // inside: tub, dashboard, steering wheel on the right, seats
    const c = SEAT[s.trim], y = g + 0.29, z = mid + 0.32, zb = max(s.tail + 0.42, mid - 0.62); o.push(part(skin([plan(g + 0.1, w * 0.8, w * 0.8, s.tail + 0.05, s.wind + 0.2, 0.08), plan(B - 0.2, w * 0.85, w * 0.85, s.tail + 0.03, s.wind + 0.05, 0.08), plan(B - 0.012, w * 0.86, w * 0.86, s.tail + 0.02, s.wind, 0.08)].reverse().map((q1) => [...q1].reverse()), false), 7, 0x232427), part(new THREE.PlaneGeometry(w * 1.6, s.wind + 0.2 - s.tail).rotateX(-PI / 2).translate(0, g + 0.1, (s.wind + 0.2 + s.tail) / 2), 7, 0x161719));
    o.push(dash(w * 0.85, B - 0.015, s.wind - 0.01), ...steering(-w * 0.43, B - 0.03, s.wind - 0.47), box(0.19, 0.11, 0.02, 0, B + 0.04, s.wind - 0.36, 5, 0x243038), ...seat(-w * 0.43, y, z, 0.5, c), ...seat(w * 0.43, y, z, 0.5, c), ...seat(0, y + 0.02, zb, w * 1.55, c, [-w * 0.4, w * 0.4]), box(0.22, 0.055, 0.025, 0, s.roof - 0.2, s.wind - 0.62, 8, 0x101113), box(w * 1.6, 0.02, max(0.05, zb - 0.32 - s.tail), 0, B - 0.03, (zb - 0.32 + s.tail) / 2, 7, 0x1c1d20));
  }
  return model(o, fine);
}

/** gearless scooter */
function scooter(d: Detail) {
  const o: THREE.BufferGeometry[] = [...wheel(0.235, 0.095, 0, 0.63, 0, 5, d ? 12 : 22), ...wheel(0.235, 0.1, 0, -0.58, 0, 5, d ? 12 : 22)];
  // rear body, floor, apron, front mudguard
  o.push(part(shell([[-0.95, 0.07, 0.6, 0.74], [-0.86, 0.13, 0.5, 0.79], [-0.6, 0.175, 0.44, 0.8], [-0.3, 0.17, 0.36, 0.78], [-0.14, 0.13, 0.32, 0.7]]), 0), part(shell([[-0.2, 0.15, 0.27, 0.35], [0.3, 0.17, 0.26, 0.34], [0.42, 0.14, 0.28, 0.4]]), 1, GREY));
  o.push(part(skin([[0.34, 0.15, 0.46], [0.5, 0.19, 0.5], [0.72, 0.2, 0.47], [0.9, 0.17, 0.41], [0.99, 0.1, 0.37]].map(([y, w, z]) => [[-w, y, z - 0.07], [-w * 0.6, y, z + 0.03], [0, y, z + 0.06], [w * 0.6, y, z + 0.03], [w, y, z - 0.07], [0, y, z - 0.1]].map((p) => p as V3).reverse())), 0), part(skin(Array.from({ length: 7 }, (_, i) => { const a = -0.35 + i * 0.4, R = 0.275; return [[-0.06, 0], [0, 0.03], [0.06, 0], [0, -0.012]].map(([x, h]): V3 => [x, 0.235 + Math.sin(a + 0.4) * (R + h), 0.63 + Math.cos(a + 0.4) * (R + h)]) })), 0));
  o.push(part(shell([[-0.84, 0.1, 0.79, 0.86], [-0.6, 0.15, 0.78, 0.9], [-0.25, 0.14, 0.77, 0.87], [-0.12, 0.09, 0.75, 0.82]]), 1, 0x131313), rod([0, 0.35, 0.58], [0, 0.98, 0.38], 0.03, 1, GREY), part(ball(0.13, 0.085, 0.11, 0, 1.03, 0.36, 9), 0), part(ball(0.075, 0.055, 0.05, 0, 1.035, 0.43, 8), 2, 0xf4f6ff), part(ball(0.09, 0.04, 0.035, 0, 0.7, -0.93, 7), 3, 0x7a0d0b), box(0.18, 0.1, 0.015, 0, 0.54, -0.93, 11, 0xe6e6e0, 0.2), box(0.13, 0.07, 0.015, 0, 0.62, 0.545, 11, 0xe6e6e0, -0.1), rod([0.14, 0.3, -0.3], [0.15, 0.33, -0.86], 0.045, 1, GREY, 7), part(tube([[-0.13, 0.84, -0.72], [-0.12, 0.93, -0.9], [0.12, 0.93, -0.9], [0.13, 0.84, -0.72]], [0.012, 0.014, 0.014, 0.012], 5), 6, 0x8d9296));
  for (const x of [-1, 1]) o.push(rod([x * 0.08, 1.03, 0.36], [x * 0.33, 1.05, 0.29], 0.016, 1, BLACK), rod([x * 0.22, 1.06, 0.32], [x * 0.27, 1.22, 0.3], 0.007, 1, BLACK, 4), part(ball(0.05, 0.034, 0.012, x * 0.28, 1.235, 0.3, 7), 1, 0x25282b), part(ball(0.03, 0.022, 0.02, x * 0.17, 0.88, 0.45, 6), 1, 0xc9721a));
  return mergeGeometries(o)!;
}
/** commuter motorcycle, with or without a delivery box */
function motorcycle(d: Detail, carry = false) {
  const o: THREE.BufferGeometry[] = [...wheel(0.3, 0.075, 0, 0.68, 0, 8, d ? 12 : 26), ...wheel(0.3, 0.085, 0, -0.62, 0, 8, d ? 12 : 26)], r = (a: V3, b: V3, q: number, c = 0x1a1b1d, p: Part = 1) => o.push(rod(a, b, q, p, c));
  o.push(part(shell([[-0.12, 0.07, 0.74, 0.86], [0.0, 0.12, 0.72, 0.93], [0.2, 0.145, 0.72, 0.98], [0.36, 0.11, 0.76, 0.95], [0.42, 0.06, 0.8, 0.9]]), 0), part(shell([[-0.88, 0.07, 0.78, 0.86], [-0.6, 0.12, 0.76, 0.87], [-0.2, 0.12, 0.76, 0.85], [-0.06, 0.08, 0.77, 0.86]]), 1, 0x121212), part(shell([[-0.9, 0.05, 0.7, 0.78], [-0.7, 0.1, 0.62, 0.79], [-0.35, 0.115, 0.56, 0.78], [-0.15, 0.08, 0.6, 0.76]]), 0));
  o.push(box(0.2, 0.24, 0.3, 0, 0.42, 0.1, 6, 0x70757a), part(new THREE.CylinderGeometry(0.09, 0.1, 0.24, 8).rotateX(0.45).translate(0, 0.6, 0.18), 6, 0x5b6064)); for (let i = 0; i < 4; i++) o.push(part(new THREE.CylinderGeometry(0.115, 0.115, 0.012, 8).rotateX(0.45).translate(0, 0.54 + i * 0.045, 0.155 + i * 0.022), 6, 0x9aa0a4));
  r([0, 0.36, 0.28], [0, 0.93, 0.44], 0.026); r([0, 0.36, -0.12], [0, 0.78, -0.3], 0.026); r([0.1, 0.32, 0.05], [0.13, 0.34, -0.8], 0.04, 0xa9aeb2, 6); r([-0.1, 0.3, -0.62], [-0.08, 0.38, 0], 0.024); r([0.1, 0.3, -0.62], [0.08, 0.38, 0], 0.024);
  for (const x of [-1, 1]) { r([x * 0.085, 0.3, 0.68], [x * 0.085, 0.98, 0.42], 0.022, 0x9aa0a4, 6); r([x * 0.12, 0.33, -0.62], [x * 0.12, 0.76, -0.52], 0.028, 0x9aa0a4, 6); r([0, 1.0, 0.41], [x * 0.33, 1.05, 0.27], 0.015); r([x * 0.2, 1.04, 0.34], [x * 0.27, 1.2, 0.32], 0.007); o.push(part(ball(0.05, 0.034, 0.012, x * 0.28, 1.215, 0.32, 7), 1, 0x25282b), part(ball(0.026, 0.026, 0.03, x * 0.17, 0.87, 0.48, 6), 1, 0xc9721a)); r([x * 0.08, 0.32, 0.08], [x * 0.24, 0.32, 0.08], 0.013) }
  o.push(part(ball(0.095, 0.1, 0.08, 0, 0.93, 0.5, 9), 1, 0x17181a), part(ball(0.08, 0.085, 0.04, 0, 0.93, 0.555, 9), 2, 0xf4f6ff), part(ball(0.075, 0.035, 0.035, 0, 0.77, -0.9, 7), 3, 0x7a0d0b), box(0.18, 0.1, 0.015, 0, 0.6, -0.91, 11, 0xe6e6e0, 0.2), box(0.15, 0.07, 0.015, 0, 0.78, 0.6, 11, 0xe6e6e0, -0.1), part(skin(Array.from({ length: 6 }, (_, i) => { const a = 0.4 + i * 0.36, R = 0.335; return [[-0.05, 0], [0, 0.025], [0.05, 0], [0, -0.01]].map(([x, h]): V3 => [x, 0.3 + Math.sin(a) * (R + h), 0.68 + Math.cos(a) * (R + h)]) })), 0));
  if (carry) o.push(box(0.44, 0.42, 0.42, 0, 1.14, -0.72, 1, 0xb8431c), box(0.46, 0.05, 0.44, 0, 1.37, -0.72, 1, 0x7d2a10), box(0.445, 0.09, 0.425, 0, 1.16, -0.72, 1, 0xe8e2d6)); return mergeGeometries(o)!;
}
/** green and yellow auto-rickshaw */
function auto(d: Detail): Model {
  const G = 0x146b35, Y = 0xe0b010, o: THREE.BufferGeometry[] = [...wheel(0.225, 0.1, 0, 0.98, 0, 0, d ? 12 : 22, 0xd8d8d0)];
  // tub behind, floor, nose
  o.push(part(shell([[-1.32, 0.5, 0.42, 0.9], [-1.27, 0.6, 0.34, 0.99], [-0.95, 0.645, 0.3, 1.0], [-0.42, 0.65, 0.29, 0.98], [-0.36, 0.64, 0.29, 0.6], [-0.3, 0.64, 0.29, 0.44], [0.5, 0.6, 0.29, 0.42]]), 10, G), part(shell([[0.4, 0.58, 0.3, 0.46], [0.62, 0.55, 0.32, 0.98], [0.82, 0.47, 0.36, 1.06], [1.02, 0.36, 0.44, 1.0], [1.16, 0.25, 0.52, 0.88], [1.22, 0.14, 0.58, 0.78]]), 10, G));
  o.push(part(skin(Array.from({ length: 7 }, (_, i) => { const a = 0.1 + i * 0.42, R = 0.27; return [[-0.09, -0.02], [0, 0.03], [0.09, -0.02], [0, -0.03]].map(([x, h]): V3 => [x, 0.225 + Math.sin(a) * (R + h), 0.98 + Math.cos(a) * (R + h)]) })), 10, Y));
  // canopy: rounded hood closed at the back
  const arch = (z: number, w: number, y0: number, y1: number, out = 0): V3[] => Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), 0.42) * (w + out), y0 + (y1 - y0 + out) * Math.pow(s, 0.42), z] as V3 });
  const hood = [arch(0.68, 0.56, 1.6, 1.79), arch(0.5, 0.6, 1.6, 1.84), arch(0, 0.635, 1.6, 1.88), arch(-0.6, 0.64, 1.58, 1.88), arch(-0.95, 0.635, 1.4, 1.86), arch(-1.15, 0.625, 1.05, 1.82), arch(-1.28, 0.6, 0.98, 1.72), arch(-1.34, 0.55, 0.97, 1.55)]; const top = skin(hood, false, false), under = skin(hood.map((r) => r.map(([x, y, z]): V3 => [x * 0.975, y - 0.02, z])).reverse(), false, false); o.push(part(top, 10, Y), part(under, 1, 0x2a2618), part(skin([arch(-1.34, 0.55, 0.97, 1.5), arch(-1.345, 0.02, 1.1, 1.2)], false, false), 10, Y), box(0.62, 0.24, 0.02, 0, 1.3, -1.352, 4, 0x141b1e, 0.02));
  // windscreen in its frame, wiper, posts, side rail
  o.push(part(skin([[1.0, 0.45, 0.86], [1.61, 0.52, 0.7]].map(([y, w, z]): V3[] => [[-w, y, z - 0.08], [-w * 0.5, y, z], [w * 0.5, y, z], [w, y, z - 0.08]]).reverse(), false, false), 4, 0x141b1e), rod([-0.5, 1.62, 0.68], [0.5, 1.62, 0.68], 0.02, 1, BLACK), rod([0.05, 1.05, 0.88], [0.22, 1.38, 0.78], 0.007, 1, BLACK, 4));
  for (const x of [-1, 1]) {
    o.push(...wheel(0.225, 0.1, x * 0.56, -0.85, x, 0, d ? 12 : 22, 0xd8d8d0), part(ball(0.03, 0.14, 0.26, x * 0.635, 0.44, -0.85, 8), 1, 0x0b2f18), rod([x * 0.5, 0.98, 0.8], [x * 0.55, 1.67, 0.62], 0.022, 1, BLACK), rod([x * 0.62, 0.42, -0.36], [x * 0.625, 1.6, -0.36], 0.02, 1, BLACK), part(ball(0.075, 0.045, 0.03, x * 0.44, 0.76, -1.31, 7), 3, 0x7a0d0b), part(ball(0.05, 0.05, 0.03, x * 0.36, 0.84, 1.04, 7), 1, 0xc9721a), rod([x * 0.5, 1.2, 0.76], [x * 0.66, 1.2, 0.8], 0.01, 1, BLACK, 4), part(ball(0.055, 0.07, 0.014, x * 0.69, 1.2, 0.8, 7), 1, 0x25282b));
    o.push(box(0.012, 0.07, 1.1, x * 0.655, 0.86, -0.85, 1, Y));
  }
  o.push(part(ball(0.095, 0.095, 0.06, 0, 0.84, 1.17, 9), 2, 0xf4f6ff), part(new THREE.TorusGeometry(0.098, 0.014, 5, 12).translate(0, 0.84, 1.19), 6, 0xb9bec2), box(0.36, 0.09, 0.015, 0, 0.6, 1.232, 11, 0xf0c428), box(0.4, 0.1, 0.015, 0, 0.62, -1.335, 11, 0xf0c428), rod([-0.5, 0.36, -1.36], [0.5, 0.36, -1.36], 0.028, 1, BLACK));
  // seats, handlebar, meter
  o.push(part(shell([[-0.86, 0.52, 0.47, 0.67], [-0.78, 0.55, 0.44, 0.7], [-0.42, 0.55, 0.44, 0.69], [-0.36, 0.52, 0.47, 0.65]]), 1, 0x1b1b1b), part(shell([[-1.0, 0.52, 0.76, 1.3], [-0.88, 0.54, 0.74, 1.32], [-0.82, 0.52, 0.76, 1.28]]), 1, 0x1b1b1b), part(shell([[-0.08, 0.22, 0.43, 0.62], [0.0, 0.24, 0.41, 0.66], [0.24, 0.23, 0.41, 0.65], [0.3, 0.2, 0.44, 0.62]]), 1, 0x1b1b1b), rod([0, 0.45, 0.8], [0, 1.0, 0.6], 0.03, 1, GREY), rod([-0.3, 1.02, 0.55], [0.3, 1.02, 0.55], 0.016, 1, BLACK), box(0.13, 0.17, 0.09, -0.36, 1.08, 0.72, 1, 0xd8b21c));
  return model(o, d === 0);
}
/** city bus; the instance colour is the livery (blue ordinary, green, red air-conditioned). Doors are on the kerb side, which is the left in India. */
function bus(d: Detail): Model {
  const L = 11.8, W = 2.5, w = W / 2, f = L / 2, b = -f, o: THREE.BufferGeometry[] = [], fine = d === 0, y0 = 0.4, y1 = 3.08, at = (y: number) => (y - y0) / (y1 - y0), lo = 1.6, hi = 2.56, seg = fine ? 26 : 14;
  const SIDE: [number, number][] = [[0, 0], [0.93, 0], [0.99, 0.03], [1, 0.12], [1, 0.3], [1, at(lo)], [0.995, at(2.1)], [0.985, at(hi)], [0.965, 0.9], [0.93, 0.955], [0.85, 0.99], [0.6, 1.005], [0, 1.02]];
  const doors: [number, number][] = [[f - 2.25, f - 1.15], [-1.75, -0.65]], win0 = b + 0.55, win1 = f - 0.95, Z = [...new Set([win0, win1, ...doors.flat(), 2.2, 0.8, -3, -4.4])].sort((p, q) => p - q);
  const keys: Key[] = [[b, w * 0.9, 0.56, 2.93], [b + 0.05, w * 0.965, 0.47, 3.02], [b + 0.18, w * 0.995, 0.42, 3.07], ...Z.map((z): Key => [z, w, y0, y1]), [f - 0.4, w, y0, y1], [f - 0.16, w * 0.985, 0.42, 3.05], [f - 0.04, w * 0.95, 0.48, 2.97], [f, w * 0.91, 0.56, 2.86]];
  const cut: Cut = (x, y, z) => (y > lo && y < hi && ((abs(x) > w * 0.9 && z > win0 && z < win1) || (z > f - 0.01 && abs(x) < w * 0.95))) || (x > w * 0.9 && y > 0.45 && y < hi && doors.some(([p, q]) => z > p && z < q)), body = bow(hull(SIDE, keys, fine ? cut : undefined, 6), w, f, 0.14, 0.05); o.push(part(body, 0, undefined, [0, 0, 0])); const S = new Press(bow(hull(SIDE, keys, undefined, 6), w, f, 0.14, 0.05)), F: V3 = [0, 0, -1], K: V3 = [0, 0, 1];
  const pad = (dir: V3, x0: number, x1: number, a: number, c: number, p: Part, col: number, off = 0.008, n = 6, m = 1) => o.push(part(S.patch((s, t) => [(x0 + (x1 - x0) * s) * w, a + (c - a) * t, dir === F ? f : b], dir, n, m, off), p, col));
  pad(F, -0.9, 0.9, lo - 0.12, hi + 0.01, 4, 0x10171b, 0.012, 8, 2); o.push(rod([0, lo - 0.1, f + 0.02], [0, hi, f + 0.02], 0.014, 1, BLACK, 4)); pad(F, -0.9, 0.9, hi + 0.0, 2.84, 8, 0x0c0d0f, 0.008, 8); pad(F, -0.66, 0.66, hi + 0.05, hi + 0.24, 5, 0xffa020, 0.014, 6); pad(F, -0.9, 0.9, lo - 0.17, lo - 0.115, 8, 0x0c0d0f, 0.013, 8); pad(F, -0.6, 0.6, 0.98, 1.22, 9, 0x101214, 0.008, 6); pad(F, -0.88, 0.88, 0.58, 0.78, 1, 0x1a1c1e, 0.012, 8);
  pad(K, -0.7, 0.7, 1.78, 2.5, 4, 0x10171b); pad(K, -0.5, 0.5, 2.6, 2.8, 5, 0xffa020, 0.012); pad(K, -0.8, 0.8, 0.72, 1.2, 9, 0x1d2023); o.push(box(0.5, 0.11, 0.02, 0, 0.68, f + 0.02, 11, 0xf0c428), box(0.5, 0.11, 0.02, 0, 0.62, b - 0.012, 11, 0xf0c428));
  for (const z of [2.6, -2.2]) o.push(part(shell([[z - 0.75, 0.4, 3.04, 3.12], [z - 0.6, 0.55, 3.04, 3.22], [z + 0.6, 0.55, 3.04, 3.22], [z + 0.75, 0.4, 3.04, 3.12]]), 1, 0xd5d9da));
  for (const x of [-1, 1]) {
    const zs = Array.from({ length: 10 }, (_, i) => win1 - (i * (win1 - win0)) / 9), inDoor = (z: number) => x > 0 && doors.some(([p, q]) => z > p - 0.02 && z < q + 0.02), X = (y: number) => x * w * (y < 2.1 ? 1 - ((y - lo) / (2.1 - lo)) * 0.005 : 0.995 - ((y - 2.1) / (hi - 2.1)) * 0.01);
    const sheet = (z0: number, z1: number, a: number, c: number, p: Part, col: number, e = 0.004) => o.push(part(skin([a, (a + c) / 2, c].map((y): V3[] => { const q: V3[] = [[X(max(lo, y)) + x * e, y, z0], [X(max(lo, y)) + x * e, y, z1]]; return x > 0 ? q.reverse() : q }), false, false), p, col));
    // window band with its bars, stripes, sill, then the doors with their steps
    const runs = x > 0 ? [[win0, doors[1][0]], [doors[1][1], doors[0][0]], [doors[0][1], win1]] : [[win0, win1]]; for (const [p, q] of runs) sheet(p, q, lo, hi, 4, 0x121a1e, 0.002);
    for (const z of zs) if (!inDoor(z)) sheet(z - 0.035, z + 0.035, lo, hi, 8, 0x141618, 0.007); for (const [a, c, col] of [[1.53, 1.585, 0xe8eaea], [1.1, 1.3, 0xe8eaea], [0.41, 0.48, 0x1a1c1e]]) for (const [p, q] of x > 0 ? [[b + 0.3, doors[1][0]], [doors[1][1], doors[0][0]], [doors[0][1], f - 0.3]] : [[b + 0.3, f - 0.3]]) sheet(p, q, a, c, 10, col, 0.005);
    for (const [p, q] of runs) sheet(p, q, 2.06, 2.085, 6, 0x9aa0a4, 0.006);
    if (x > 0) for (const [p, q] of doors) { sheet(p, q, 0.5, hi, 4, 0x182024, -0.02); for (const z of [p + 0.025, (p + q) / 2, q - 0.025]) sheet(z - 0.03, z + 0.03, 0.48, hi, 8, 0x26292c, 0.0); sheet(p, q, 0.42, 0.5, 1, 0xf0c428, 0.004); sheet(p, q, 0.5, 0.95, 8, 0x26292c, -0.012) }
    pad(F, x * 0.56, x * 0.93, 0.84, 1.06, 8, 0x15171a, 0.01, 5, 2); pad(F, x * 0.72, x * 0.89, 0.87, 1.03, 2, 0xf4f6ff, 0.016, 3, 2); pad(F, x * 0.58, x * 0.69, 0.88, 1.02, 1, 0xc9721a, 0.016, 2, 1); pad(K, x * 0.8, x * 0.94, 0.78, 1.3, 3, 0x5e0a08, 0.01, 2, 3);
    o.push(part(tube([[x * 1.05, 2.72, f - 0.12], [x * 1.36, 2.7, f + 0.16], [x * 1.4, 2.52, f + 0.2]], [0.02, 0.02, 0.018], 6), 1, BLACK), part(ball(0.08, 0.19, 0.045, x * 1.41, 2.32, f + 0.2, fine ? 12 : 7), 8, 0x141618), part(ball(0.066, 0.17, 0.01, x * 1.405, 2.32, f + 0.158, fine ? 12 : 7), 6, 0x9fb0b8), rod([x * 0.12, lo - 0.08, f + 0.02], [x * 0.75, 2.0, f - 0.04], 0.01, 1, BLACK, 4));
    for (const z of [L * 0.29, -L * 0.26]) { const c = new THREE.CircleGeometry(0.61, 20).rotateY((x * PI) / 2).translate(x * (w + 0.003), 0.52, z), a = c.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, max(0.42, a.getY(i))); o.push(part(c, 1, 0x060607), ...wheel(0.5, 0.29, x * (w - 0.12), z, x, 8, seg, 0x9aa0a4)) }
  }
  if (fine) {
    // floor, lining, rows of seats with rails, poles, the driver's place
    o.push(box(W - 0.12, 0.04, L - 0.7, 0, 0.88, 0, 12, 0x3a3c3f), part(skin([plan(2.74, w * 0.9, w * 0.9, b + 0.3, f - 0.3, 0.1), plan(2.9, w * 0.6, w * 0.6, b + 0.3, f - 0.3, 0.1)]), 12, 0xc9cbc8), ...[-0.42, 0.42].map((x) => box(0.09, 0.02, L - 2, x, 2.74, 0, 5, 0xf6f2e6)));
    for (const x of [-1, 1]) { o.push(box(0.03, 0.75, L - 1.4, x * (w - 0.05), 1.22, 0, 12, 0x9aa3a8)); o.push(part(tube([[x * 0.36, 2.62, f - 1.4], [x * 0.36, 2.62, b + 0.7]], [0.017, 0.017], 6), 10, 0xe0b010)); for (let i = 0; i < 4; i++) o.push(rod([x * 0.36, 0.9, 2.6 - i * 2.2], [x * 0.36, 2.62, 2.6 - i * 2.2], 0.017, 10, 0xe0b010, 6)) }
    for (const [x, y, z] of BUS_SEATS) o.push(box(0.84, 0.07, 0.4, x, y - 0.035, z, 12, 0x27508a), part(new THREE.BoxGeometry(0.84, 0.62, 0.06).rotateX(-0.12).translate(x, y + 0.32, z - 0.22), 12, 0x27508a), part(tube([[x - 0.4, y + 0.6, z - 0.27], [x - 0.38, y + 0.7, z - 0.28], [x + 0.38, y + 0.7, z - 0.28], [x + 0.4, y + 0.6, z - 0.27]], [0.014, 0.014, 0.014, 0.014], 5), 6, 0xa9aeb2));
    o.push(...seat(-0.7, 1.32, f - 1.15, 0.5, 0x2a2b2e), ...steering(-0.7, 1.55, f - 0.62, 0.23, -0.95), box(W - 0.3, 0.5, 0.3, 0, 1.25, f - 0.3, 1, TRIM), box(0.03, 1.1, 1.1, -0.2, 1.5, f - 1.5, 12, 0x6a7076));
  }
  return model(o, fine);
}
/** pairs of seats: middle, height, length */
const BUS_SEATS: V3[] = [3.2, 2.4, 1.6, 0.8, 0, -0.8, -1.6, -2.4, -3.2, -4, -4.8].flatMap((z): V3[] => [[-0.72, 1.33, z], ...(z > -0.4 || z < -1.9 ? [[0.72, 1.33, z] as V3] : [])]);
/** small goods carrier with a boxed load bed */
function van(d: Detail): Model {
  const W = 1.62, w = W / 2, f = 2.28, fine = d === 0, o: THREE.BufferGeometry[] = [], B = 1.14, g = 0.34, keys: Key[] = [[0.7, w * 0.97, g + 0.02, B], [0.74, w, g, B], [1.3, w, g, B], [1.86, w * 0.995, g, B - 0.005], [1.98, w * 0.985, g + 0.01, B - 0.05], [2.14, w * 0.965, g + 0.03, B - 0.14], [2.24, w * 0.94, g + 0.07, B - 0.22], [f, w * 0.9, g + 0.12, B - 0.3]], r = 0.28, ax = 1.4, arch: V3 = [ax, r + 0.05, r + 0.01];
  const body = bow(hull(CARBODY, finer(keys, fine ? 2 : 1), fine ? (x, y, z) => y > B - 0.05 && abs(x) < w * 0.86 && z > 0.72 && z < 1.88 : undefined, 6), w, f, 0.13, 0), S = new Press(body), F: V3 = [0, 0, -1]; o.push(part(body, 0, undefined, arch)); house({ w, belt: B, roof: 1.9, tail: 0.72, rear: 0.72, wind: 1.9, front: 1.5, narrow: 0.09 }, d, o, []);
  const pad = (x0: number, x1: number, a: number, c: number, p: Part, col: number, off = 0.006, n = 4, m = 2) => o.push(part(S.patch((s, t) => [(x0 + (x1 - x0) * s) * w, a + (c - a) * t, f], F, n, m, off), p, col)); pad(-0.5, 0.5, 0.74, 0.82, 9, 0x101214); pad(-0.86, 0.86, 0.44, 0.56, 1, TRIM, 0.01, 6, 1); o.push(box(0.44, 0.1, 0.014, 0, 0.61, f + 0.012, 11, 0xf0c428));
  o.push(box(1.5, 0.12, 3.02, 0, 0.6, -0.77, 1, 0x2b2e31), box(W + 0.06, 1.42, 2.9, 0, 1.4, -0.78, 10, 0xd5d2c8), box(W + 0.1, 0.4, 1.9, 0, 1.6, -0.78, 0), box(W + 0.09, 0.06, 2.94, 0, 0.7, -0.78, 1, 0x4a4d50), box(W + 0.09, 0.06, 2.94, 0, 2.1, -0.78, 1, 0x4a4d50), box(0.03, 1.3, 0.02, 0, 1.4, -2.24, 1, 0x4a4d50), rod([0.1, 1.0, -2.26], [0.1, 1.8, -2.26], 0.014, 6, 0x9aa0a4), box(1.3, 0.1, 0.06, 0, 0.42, -2.24, 1, 0x1a1c1e), box(0.4, 0.1, 0.02, 0, 0.56, -2.28, 11, 0xf0c428));
  for (let i = 0; i < 5; i++) for (const x of [-1, 1]) o.push(box(0.02, 1.34, 0.05, x * (w + 0.035), 1.4, -2.05 + i * 0.63, 1, 0xb9b6ac));
  for (const x of [-1, 1]) {
    pad(x * 0.58, x * 0.93, 0.74, 0.88, 8, 0x15171a); pad(x * 0.66, x * 0.84, 0.765, 0.855, 2, 0xf4f6ff, 0.012, 3); const O: V3 = [-x, 0, 0]; for (const z of [0.84, 1.72]) o.push(part(S.line([[x * w, B - 0.04, z], [x * w, g + 0.1, z]], O, 0.008, 0.003, 4), 1, 0x0a0a0b));
    o.push(box(0.16, 0.13, 0.05, x * 0.7, 0.56, -2.25, 3, 0x5e0a08), rod([x * w * 0.96, 1.2, 1.66], [x * (w + 0.16), 1.36, 1.76], 0.013, 1, BLACK, 5), part(ball(0.06, 0.11, 0.03, x * (w + 0.18), 1.42, 1.76, 9), 8, 0x141618), part(ball(0.05, 0.095, 0.008, x * (w + 0.178), 1.42, 1.732, 9), 6, 0x9fb0b8), part(ball(0.018, 0.018, 0.06, x * w * 0.99, B - 0.14, 0.95, 7), 1, 0x101113)); for (const z of [ax, -ax + 0.05]) o.push(...wheel(r, 0.17, x * (w - 0.095), z, x, 0, fine ? 22 : 12, 0x9aa0a4)); o.push(part(new THREE.CircleGeometry(r + 0.06, 16).rotateY((x * PI) / 2).translate(x * w * 0.66, r + 0.01, ax), 1, 0x050506));
  }
  if (fine) o.push(part(skin([plan(B - 0.012, w * 0.86, w * 0.86, 0.73, 1.9, 0.08), plan(g + 0.1, w * 0.8, w * 0.8, 0.73, 2.0, 0.08)].map((q) => [...q].reverse()), false), 7, 0x232427), box(w * 1.6, 0.02, 1.3, 0, g + 0.1, 1.35, 7, 0x161719), box(w * 1.7, 0.74, 0.02, 0, 1.48, 0.76, 7, 0x55595c), dash(w * 0.85, B - 0.01, 1.9), ...steering(-0.34, B + 0.02, 1.42, 0.18, -0.8), ...seat(-0.34, 0.76, 1.08, 0.48, SEAT[0]), ...seat(0.34, 0.76, 1.08, 0.48, SEAT[0]));
  return model(o, fine);
}
/** far model: body block plus lamp faces, so night traffic still reads as light streams */
function block(L: number, W: number, H: number, c?: number) {
  const o = [box(W, H * 0.5, L, 0, H * 0.32 + 0.1, 0, c === undefined ? 0 : 1, c), box(W * 0.86, H * 0.42, L * 0.55, 0, H * 0.78, -L * 0.05, c === undefined ? 4 : 1, c === undefined ? 0x141a1e : 0xe0b010)];
  o.push(box(W * 0.9, 0.16, 0.05, 0, H * 0.4, L / 2, 2, 0xf4f6ff), box(W * 0.9, 0.16, 0.05, 0, H * 0.45, -L / 2, 3, 0x7a0d0b)); return mergeGeometries(o)!;
}
/** seen from a distance: a slim machine under an upright rider */
const farBike = (on: boolean) => mergeGeometries([box(0.16, 0.42, 1.7, 0, 0.5, 0, 0), box(0.1, 0.3, 0.3, 0, 0.9, 0.38, 1, GREY), box(0.09, 0.09, 0.05, 0, 0.95, 0.56, 2, 0xf4f6ff), box(0.12, 0.07, 0.05, 0, 0.75, -0.88, 3, 0x7a0d0b), ...(on ? [box(0.34, 0.56, 0.26, 0, 1.15, -0.2, 1, 0x6f7c8c), part(ball(0.13, 0.14, 0.14, 0, 1.58, -0.14, 6), 1, 0x15181c)] : [])])!;

const SPECS: CarSpec[] = [
  { L: 3.75, W: 1.66, belt: 0.95, roof: 1.51, hood: 0.92, wind: 1.02, rear: -1.3, tail: -1.74, trim: 1, grille: 0.44 },
  { L: 4.4, W: 1.72, belt: 0.95, roof: 1.47, hood: 0.9, wind: 1.02, rear: -0.86, tail: -1.42, trim: 1, grille: 0.46 },
  { L: 4.3, W: 1.8, belt: 1.09, roof: 1.68, hood: 1.06, wind: 1.06, rear: -1.74, tail: -2.0, clad: true, rails: true, floor: 0.26, trim: 0, grille: 0.5 },
];
const plain = (g: THREE.BufferGeometry): Model => ({ solid: g, glass: null });
const range = (d: Detail): Model[] => [...SPECS.map((s) => car(s, d)), auto(d), plain(scooter(d)), bus(d), van(d), plain(motorcycle(d))];
/** indexed by vehicle type, then the extra model: 7 is the motorcycle, chosen for some two-wheelers. First those one can look into, then those along the street. */
export const VEH_FINE = range(0);
export const VEH_NEAR = range(1).map((m) => m.solid);
export const VEH_FAR = [block(3.7, 1.62, 1.46), block(4.4, 1.7, 1.42), block(4.4, 1.8, 1.68), block(2.6, 1.3, 1.8, 0x146b35), farBike(true), mergeGeometries([box(2.5, 2.7, 11.8, 0, 1.75, 0, 0), box(2.54, 0.8, 10.6, 0, 2.05, 0, 5, 0x20221f), box(2.2, 0.25, 0.05, 0, 0.8, 5.92, 2, 0xf4f6ff), box(2.2, 0.3, 0.05, 0, 1, -5.92, 3, 0x7a0d0b)])!, block(4.6, 1.75, 2.2), farBike(true)];
export const MOTORCYCLE = 7;
/** the visitor's own vehicle */
export const ownModel = (id: string, type: number, load: boolean): Model => (id === 'bike' ? plain(motorcycle(0, load)) : { solid: VEH_FINE[type].solid.clone(), glass: VEH_FINE[type].glass?.clone() ?? null });
export const modelOf = (type: number, hue: number) => (type === 4 && (hue * 7.3) % 1 < 0.55 ? MOTORCYCLE : type);
/** what stands at the kerb: three cars, then an auto, a scooter and a motorcycle with nobody on them */
const KERB = [0, 1, 2, 3, 4, 7];
export const parkedFine = (): Model[] => KERB.map((k) => ({ solid: VEH_FINE[k].solid.clone(), glass: VEH_FINE[k].glass?.clone() ?? null }));
export const parkedModels = () => KERB.map((k) => VEH_NEAR[k].clone());
export const parkedFar = () => [...VEH_FAR.slice(0, 4).map((g) => g.clone()), farBike(false), farBike(false)];

// ------------------------------------------------------------------ people on board, drawn with the figures of people.ts
/** how someone sits: 1 on a scooter, 2 astride a motorcycle, 3 behind the rider, 4 at a steering wheel, 5 as a passenger, 6 and 7 the same in the low seat of a car */
export interface Sitter { at: V3; pose: number; kind: number; tone: number }
const fr = (v: number) => v - Math.floor(v), KHAKI = [0.0312, 0.1628, 0.2509, 0.4041, 0.6018, 0.7995].map((v) => { for (let i = 0; i < 400; i++) { const t = Math.round(fr(v + i * 0.00391) * 4096) / 4096, s = fr(t * 91.1); if (s > 0.39 && s < 0.47) return t } return v });
/** where the hips go on the four seats of each car made in Blender: front passenger, driver, behind the passenger, behind the driver */
export const SEATS: V3[][] = [];
/** who is in this vehicle: `all` also fills cars and buses, which only matters where one can see in */
export function aboard(t: number, hue: number, all: boolean, guest?: boolean): Sitter[] {
  const o: Sitter[] = [], r = (k: number) => fr(hue * (57.7 + k * 31.3) + k * 0.371), put = (at: V3, pose: number, kind: number, k: number, tone = r(k + 20)) => o.push({ at, pose, kind, tone }), any = (k: number) => (r(k) < 0.5 ? 0 : r(k) < 0.72 ? 3 : r(k) < 0.92 ? 1 : 2);
  if (t === 4) put([0, 0.87, -0.3], 1, r(1) < 0.55 ? 0 : 3, 1);
  else if (t === MOTORCYCLE) { put([0, 0.87, -0.2], 2, 0, 1); if (guest ?? r(2) < 0.5) put([0, 0.89, -0.58], 3, r(3) < 0.5 ? 0 : 3, 2) }
  else if (t === 3) { put([0, 0.655, 0.1], 4, 0, 1, KHAKI[Math.floor(r(4) * KHAKI.length)]); if (guest ?? r(2) < 0.6) { put([guest ? 0 : 0.28, 0.69, -0.6], 5, any(3), 2); if (!guest && r(5) < 0.5) put([-0.28, 0.69, -0.6], 5, any(6), 5) } }
  else if (all && SEATS[t]) { const q = SEATS[t], on = (i: number): V3 => [q[i][0], q[i][1] + 0.02, q[i][2]]; put(on(1), 6, r(1) < 0.75 ? 0 : 3, 1); if (r(2) < 0.45) put(on(0), 7, any(3), 2); if (r(4) < 0.3) put(on(3), 7, any(5), 3) }
  else if (all && t < 3) { const s = SPECS[t], w = s.W / 2, y = (s.floor ?? 0.2) + 0.29, m = (s.wind + s.tail) / 2 - 0.1 + (t === 1 ? 0.05 : 0), zb = max(s.tail + 0.42, m - 0.62); put([-w * 0.43, y, m + 0.28], 6, r(1) < 0.75 ? 0 : 3, 1); if (r(2) < 0.45) put([w * 0.43, y, m + 0.28], 7, any(3), 2); if (r(4) < 0.3) put([w * 0.4, y - 0.02, zb + 0.12], 7, any(5), 3) }
  else if (all && t === 6) put([-0.34, 0.76, 1.06], 4, 0, 1);
  else if (all && t === 5) { put([-0.7, 1.32, 4.72], 4, 0, 1, KHAKI[Math.floor(r(4) * KHAKI.length)]); BUS_SEATS.forEach(([x, y, z], i) => { if (r(i + 6) < 0.62) put([x + (r(i + 40) < 0.5 ? -0.2 : 0.2), y, z], 5, any(i + 70), i + 6) }) }
  return o;
}

const PAINT = [0xe9eaea, 0xdfe1e1, 0x9ea3a6, 0x5a5f63, 0x15171a, 0x7a1414, 0x1f3f73, 0xb8b2a4, 0x4a2a1c, 0xeeeeec, 0x2d5a50, 0xc4541c].map((c) => new THREE.Color(c));
const BUS = [0x1d5fa8, 0x1d5fa8, 0x2f7d46, 0xb3261e].map((c) => new THREE.Color(c));
const BIKE = [0x101214, 0x7a1414, 0x1f3f73, 0x2b2d30, 0x9ea3a6, 0x5a5f63, 0xd9dbdb, 0x3f6f86].map((c) => new THREE.Color(c));
export const paintOf = (type: number, hue: number) => { const p = type === 5 ? BUS : type === 4 || type === MOTORCYCLE ? BIKE : PAINT; return p[Math.floor(hue * p.length) % p.length] };
/** iState: brake 0..1, indicator -1/0/1, flash seed, lights on */
const LOOK = {
  vertexHead: 'attribute vec4 aCol; attribute float aOcc; attribute vec4 iState; varying float vO; varying vec4 vC; varying vec4 vS; varying vec3 vL;',
  vertexMain: 'vO = aOcc; vC = aCol; vS = iState; vL = position;',
  fragHead: `varying float vO; varying vec4 vC; varying vec4 vS; varying vec3 vL; vec3 vGlow; float vR, vM, vCoat;
    /** how much of the open sky a polished panel sees in direction r: below the roofs of the street there are walls and trees instead */
    float street(vec3 r){ float a = atan(r.x, r.z) * 5.5, k = .08 + .34 * vn(vec2(a * .8, 3.)); return mix(.36, 1., smoothstep(-.09, .09, r.y - k)); }`,
  color: `float p = floor(vC.a + .5); vec3 c = p < .5 ? diffuseColor.rgb : vC.rgb; vCoat = p < .5 || p == 10. ? 1. : 0.; vGlow = vec3(0.);
    if (p < .5 && length(vec2(abs(vL.z) - vC.r, vL.y - vC.b)) < vC.g && abs(vL.x) > .35) discard; // the wheels stand in real openings
    vR = vCoat > .5 ? .34 : p == 4. || p == 3. || p == 2. ? .06 : p == 5. ? .12 : p == 6. ? .22 : p == 8. ? .10 : p == 7. || p == 12. ? .92 : .62; vM = vCoat > .5 ? .22 : p == 6. ? .85 : 0.;
    float on = max(uNight, step(.5, uRain) * .8) * step(.5, vS.w);
    if (vCoat > .5) { float dirt = smoothstep(.55, .20, vL.y + .1 * vn(vL.zy * 7. + vS.z * 30.)) * .8 + .10 * vn(vL.xz * 9. + vS.z * 17.); c = mix(c, vec3(.17, .14, .11), dirt * .40 * (1. - uWet)); vCoat *= 1. - .8 * dirt * (1. - uWet); }
    if (p == 9.) c *= .35 + 1.5 * smoothstep(.55, .75, fract(vL.y * 38.));
    if (p == 11.) { vec2 g = vec2((vL.x * sign(vL.z) + .23) * 22., (vL.y + 9.) * 24.), e = fract(g); float n = floor(g.x), a = 1. - smoothstep(.02, .07, fwidth(g.x) * .5); if (n > .5 && n < 9.5 && n != 5.) { vec2 k = floor(e * vec2(4., 6.)); c = mix(c * .55, k.x < 3. ? c * (1. - .95 * step(.42, h21(vec2(n * 3. + k.x, k.y + floor(vS.z * 97.) * 7.)))) : c, a); } }
    if (p == 2.) vGlow = vec3(1., .93, .80) * on * 7.;
    if (p == 3.) { c *= .65 + .5 * smoothstep(.3, .6, fract(vL.y * 26.)); vGlow = vec3(1., .03, .015) * (on * .9 + vS.x * 5.); }
    if (p == 5.) { vGlow = vC.rgb * uNight * step(.5, vS.w) * (vC.r > .97 && vC.g < .5 ? 1.6 : vC.r > .8 ? 4. : .9); }
    if (p == 12.) vGlow = vC.rgb * vec3(1., .93, .80) * uNight * step(.5, vS.w) * .55;
    if ((p == 2. || p == 3.) && vS.y * vL.x > .01) vGlow += vec3(1., .42, .02) * step(.5, fract(uTime * 1.4 + vS.z)) * 3.;
    diffuseColor.rgb = c;`,
  rough: 'roughnessFactor = mix(vR, vR * .5, uWet);', emissive: 'metalnessFactor = vM; totalEmissiveRadiance += vGlow + diffuseColor.rgb * uNight * vec3(.075, .058, .036);',
};
export const vehicleMaterial = patchStandard(new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide }), 'vehicle', LOOK);
// Clear lacquer over the paint: a second, sharp reflection of sky, street and sun.
{
  const base = vehicleMaterial.onBeforeCompile, sun = directPlus('if (vCoat > .01) { vec3 hv = normalize(directLight.direction + geometryViewDir); float nh = saturate(dot(geometryNormal, hv)), q = nh * nh * (.0009 - 1.) + 1.; reflectedLight.directSpecular += irradiance * vCoat * min(.0009 / (3.14159 * q * q), 60.) * .011; }');
  vehicleMaterial.onBeforeCompile = (s, r) => {
    base.call(vehicleMaterial, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', sun).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #ifdef USE_ENVMAP
      if (vCoat > .01) { float nv = saturate(dot(normal, normalize(vViewPosition))), fr = .045 + .955 * pow(1. - nv, 5.); vec3 rw = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix); reflectedLight.indirectSpecular *= mix(1., street(rw), .8); reflectedLight.indirectSpecular += vCoat * fr * street(rw) * getIBLRadiance(normalize(vViewPosition), normal, .03); }
      #endif
      { float ao = 1. - vO; reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= mix(ao * ao, 1., .15); reflectedLight.directDiffuse *= mix(1., ao, .35); } // soft shade in gaps and corners, worked out in Blender`);
  };
}
/** Clear glass, drawn over the cabin: it takes away some light and adds what it reflects. */
export const glassMaterial = patchStandard(new THREE.MeshStandardMaterial({ roughness: 0.03, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), 'vehicle-glass', {
  vertexHead: LOOK.vertexHead, vertexMain: LOOK.vertexMain, fragHead: LOOK.fragHead,
  color: 'diffuseColor = vec4(.004, .006, .006, 1.);', rough: 'roughnessFactor = .04;', emissive: 'float gv = saturate(dot(normal, normalize(vViewPosition))), gf = .04 + .96 * pow(1. - gv, 5.); diffuseColor.a = 1. - (1. - gf) * .66;',
});
{
  const base = glassMaterial.onBeforeCompile;
  glassMaterial.onBeforeCompile = (s, r) => { base.call(glassMaterial, s, r); s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n { vec3 rw = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix); reflectedLight.indirectSpecular *= street(rw); }') };
}
