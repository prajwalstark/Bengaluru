import * as THREE from 'three';
import type { V3 } from './figure';

/**
 * Bodies are described as solids (skull, brow, nose, jaw, ribs, muscles, cloth with folds) that melt into each other,
 * and a tidy mesh is laid over them: rays go from outside towards a bone, and stop at the surface.
 * One description therefore serves every level of detail. x is the person's left, y up, z forward; metres, 1.76 m tall.
 */
export type Solid = (x: number, y: number, z: number) => number;
const { abs, sqrt, sin, cos, min, max, PI } = Math;
const smin = (a: number, b: number, k: number) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25 };
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const egg = (x: number, y: number, z: number, cx: number, cy: number, cz: number, a: number, b: number, c: number) => { const X = x - cx, Y = y - cy, Z = z - cz, k = sqrt((X * X) / (a * a) + (Y * Y) / (b * b) + (Z * Z) / (c * c)), q = sqrt((X * X) / a ** 4 + (Y * Y) / b ** 4 + (Z * Z) / c ** 4); return q < 1e-6 ? -min(a, b, c) : (k * (k - 1)) / q };
const bone = (x: number, y: number, z: number, a: V3, b: V3, ra: number, rb: number) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], h = min(1, max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz))), X = px - bx * h, Y = py - by * h, Z = pz - bz * h; return sqrt(X * X + Y * Y + Z * Z) - (ra + (rb - ra) * h) };

// ------------------------------------------------------------------ anatomy; w is 0 for men, 1 for women
const mix = (a: number, b: number, w: number) => a + (b - a) * w;
export const SHOULDER = (w: number): V3 => [mix(0.156, 0.138, w), 1.402, -0.008], ELBOW = (w: number): V3 => [mix(0.198, 0.178, w), 1.14, -0.012], WRIST = (w: number): V3 => [mix(0.216, 0.197, w), 0.9, 0.014];

export function head(w: number): Solid {
  const jaw = mix(0.0, 0.006, w), nose = mix(1, 0.86, w), brow = mix(0.012, 0.009, w);
  return (X, y, z) => {
    const x = abs(X); let d = egg(x, y, z, 0, 1.668, -0.01, 0.0745, 0.086, 0.094);
    d = smin(d, egg(x, y, z, 0, 1.612, 0.026, 0.0575 - jaw * 0.75, 0.074, 0.062), 0.035); // face
    d = smin(d, egg(x, y, z, 0.035, 1.57, 0.022, 0.026 - jaw * 1.3, 0.026, 0.04), 0.03); // jaw
    d = smin(d, egg(x, y, z, 0, 1.546, 0.071, 0.019 - jaw * 0.4, 0.016, 0.017), 0.028); // chin
    d = smin(d, egg(x, y, z, 0.036, 1.604, 0.057, 0.024, 0.021, 0.026), 0.025); // cheeks
    d = smin(d, bone(x, y, z, [0.008, 1.653, 0.081], [0.045, 1.655, 0.066], brow, brow * 0.8), 0.018);
    d = smax(d, -egg(x, y, z, 0.031, 1.6345, 0.101, 0.0185, 0.0115, 0.0135), 0.02); // eye sockets
    d = smin(d, egg(x, y, z, 0.031, 1.634, 0.0725, 0.0145, 0.0125, 0.0135), 0.006); // lids over the eyeball
    d = smin(d, bone(x, y, z, [0, 1.644, 0.084], [0, 1.6045, 0.1045 * (0.985 + 0.015 * nose)], 0.0068 * nose, 0.0105 * nose), 0.012);
    d = smin(d, egg(x, y, z, 0.0105 * nose, 1.6, 0.0945, 0.0075, 0.0065, 0.0095), 0.007); // nostrils
    d = smin(d, egg(x, y, z, 0, 1.579, 0.0855, 0.0225, 0.0062, 0.0095), 0.009); d = smin(d, egg(x, y, z, 0, 1.5685, 0.0845, 0.018, 0.0068, 0.0095), 0.008); // lips
    return smax(d, -egg(x, y, z, 0, 1.5738, 0.099, 0.023, 0.0016, 0.007), 0.004);
  };
}
export const neck = (w: number): Solid => (x, y, z) => bone(x, y, z, [0, 1.42, -0.018], [0, 1.575, 0.0], mix(0.056, 0.046, w), mix(0.053, 0.044, w));
export function torso(w: number): Solid {
  const s = SHOULDER(w), nk = neck(w);
  return (X, y, z) => {
    const x = abs(X); let d = egg(x, y, z, 0, 1.255, -0.008, mix(0.143, 0.122, w), 0.2, mix(0.098, 0.088, w));
    d = smin(d, egg(x, y, z, 0, 1.08, 0.002, mix(0.124, 0.104, w), 0.15, mix(0.086, 0.078, w)), 0.06);
    d = smin(d, egg(x, y, z, 0, 0.94, -0.006, mix(0.143, 0.157, w), 0.115, mix(0.102, 0.112, w)), 0.07);
    d = smin(d, bone(x, y, z, [0, 1.41, -0.018], [s[0], s[1] - 0.004, s[2]], 0.05, mix(0.054, 0.044, w)), 0.06);
    d = smin(d, bone(x, y, z, [0, 1.495, -0.024], [s[0] * 0.86, 1.425, -0.014], 0.044, 0.026), 0.05);
    d = smin(d, w > 0.5 ? egg(x, y, z, 0.06, 1.275, 0.062, 0.058, 0.055, 0.05) : egg(x, y, z, 0.07, 1.31, 0.055, 0.08, 0.055, 0.04), 0.04);
    return smin(d, nk(x, y, z), 0.045);
  };
}
export const arm = (w: number): Solid => { const s = SHOULDER(w), e = ELBOW(w), h = WRIST(w), k = mix(1, 0.84, w), f: V3 = [(e[0] * 2 + h[0]) / 3, (e[1] * 2 + h[1]) / 3, (e[2] * 2 + h[2]) / 3]; return (x, y, z) => smin(smin(bone(x, y, z, s, e, 0.05 * k, 0.037 * k), bone(x, y, z, e, h, 0.036 * k, 0.0235 * k), 0.02), egg(x, y, z, f[0], f[1], f[2], 0.038 * k, 0.075, 0.039 * k), 0.03) };
export const leg = (w: number): Solid => (x, y, z) => { const k = mix(1, 0.97, w), a = mix(0.088, 0.082, w); return smin(smin(bone(x, y, z, [a, 0.9, -0.002], [a, 0.5, 0.004], 0.081 * k, 0.054 * k), bone(x, y, z, [a, 0.5, 0.002], [a, 0.08, -0.016], 0.05 * k, 0.034 * k), 0.03), egg(x, y, z, a, 0.35, -0.026, 0.05 * k, 0.11, 0.052 * k), 0.04) };
export const foot = (w: number, shoe: boolean): Solid => (x, y, z) => { const a = mix(0.09, 0.084, w), g = shoe ? 0.005 : 0; return smin(smin(egg(x, y, z, a, 0.036, -0.03, 0.031 + g, 0.04 + g, 0.044 + g), egg(x, y, z, a + 0.003, 0.026, 0.105, 0.041 + g, 0.026 + g * 1.6, 0.07 + g * 2), 0.07), bone(x, y, z, [a, 0.1, -0.016], [a, 0.052, 0.045], 0.036 + g, 0.032 + g), 0.05) };

/** arms, legs and feet are described for the left side; this gives either one, or both at once */
export const side = (f: Solid, s: number): Solid => (x, y, z) => f(s ? x * s : abs(x), y, z);

// ------------------------------------------------------------------ cloth
/** creases: long soft waves that run across the body where it bends, `k` metres deep */
export const crease = (s: Solid, off: number, k: number, pull: (y: number) => number = () => 1): Solid => (x, y, z) => {
  const q = y * 46 + sin(x * 17 + 1.3) * 1.7 + sin(z * 21 + y * 9) * 1.6 + (x > 0 ? 1.1 : 0), v = sin(q) * 0.6 + sin(q * 0.53 + x * 24 + z * 13) * 0.6;
  return s(x, y, z) - off - k * pull(y) * v;
};
export const both = (a: Solid, b: Solid, k = 0.03): Solid => (x, y, z) => smin(a(x, y, z), b(x, y, z), k);
/** a hanging tube of cloth: [y, half width, half depth, z] from the bottom up, with upright folds */
export function hang(levels: V3[] | [number, number, number, number][], folds = 0, deep = 0): Solid {
  const L = levels as [number, number, number, number][];
  return (x, y, z) => { let i = 0; while (i < L.length - 2 && y > L[i + 1][0]) i++; const a = L[i], b = L[i + 1], t = min(1, max(0, (y - a[0]) / (b[0] - a[0]))), s = t * t * (3 - 2 * t), rx = mix(a[1], b[1], s), rz = mix(a[2], b[2], s), Z = z - mix(a[3] ?? 0, b[3] ?? 0, s), r = sqrt((x * x) / (rx * rx) + (Z * Z) / (rz * rz)), an = Math.atan2(x, Z), fall = min(1, max(0, (L[L.length - 1][0] - y) / 0.5)); return (r - 1) * min(rx, rz) - deep * fall * (sin(an * folds) * 0.65 + sin(an * folds * 0.61 + y * 5 + 1) * 0.6) };
}

// ------------------------------------------------------------------ laying the mesh over a solid
export interface Sheet { pos: number[]; nor: number[]; ix: number[] }
const N: V3 = [0, 0, 0];
function slope(f: Solid, x: number, y: number, z: number): V3 { const e = 0.0016, a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e), X = a - b - c + d, Y = -a - b + c + d, Z = -a + b - c + d, l = sqrt(X * X + Y * Y + Z * Z) || 1; N[0] = X / l; N[1] = Y / l; N[2] = Z / l; return N }
/** `rows` of points outside the solid, each aimed at the bone point of its row; closed round unless `open` */
export function wrap(f: Solid, rows: V3[][], aim: (p: V3, i: number) => V3, open = false, floor = -1): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], ix: number[] = [], n = rows[0].length;
  rows.forEach((r, i) => r.forEach((o) => {
    const c = aim(o, i); let dx = c[0] - o[0], dy = c[1] - o[1], dz = c[2] - o[2]; const L = sqrt(dx * dx + dy * dy + dz * dz) || 1; dx /= L; dy /= L; dz /= L;
    let t = 0; for (let k = 0; k < 28; k++) { const d = f(o[0] + dx * t, o[1] + dy * t, o[2] + dz * t); if (d < 0.0004) break; t += d * 0.92; if (t > L) { t = L; break } }
    const x = o[0] + dx * t, y = max(floor, o[1] + dy * t), z = o[2] + dz * t; pos.push(x, y, z); const q = slope(f, x, y, z); nor.push(q[0], q[1], q[2]);
  }));
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < (open ? n - 1 : n); j++) { const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n; ix.push(a, b, d, a, d, c) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(ix); return g;
}
/** level rings round an upright axis; `ys` from the bottom up, angle 0 faces +z and grows towards +x */
export const round = (f: Solid, ys: number[], seg: number, x = 0, z = 0, R = 0.34, floor = -1) => wrap(f, ys.map((y) => Array.from({ length: seg }, (_, j): V3 => { const a = (j / seg) * PI * 2; return [x + sin(a) * R, y, z + cos(a) * R] })), (o) => [x, o[1], z], false, floor);
/** the top of a trunk: rings that rise over the shoulders to the neck, `to` giving the angle where the cloth ends by direction (0 in front) */
export const yoke = (f: Solid, from: (a: number) => number, to: (a: number) => number, rows: number, seg: number) => { const C: V3 = [0, 1.29, -0.012]; return wrap(f, Array.from({ length: rows }, (_, i) => Array.from({ length: seg }, (_, j): V3 => { const a = (j / seg) * PI * 2, q = a > PI ? a - PI * 2 : a, e0 = from(q), e = e0 + (to(q) - e0) * (i / (rows - 1)), r = 0.36 / max(0.75, cos(e)); return [C[0] + sin(a) * cos(e) * r, C[1] + sin(e) * r, C[2] + cos(a) * cos(e) * r] })), () => C) };
/** rings round a limb that runs along `path` */
export function along(f: Solid, path: V3[], seg: number, R = 0.1): THREE.BufferGeometry {
  const P = path.map((p) => new THREE.Vector3(...p)), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  return wrap(f, P.map((p, i) => { t.subVectors(P[min(i + 1, P.length - 1)], P[max(i - 1, 0)]).normalize(); a.set(0, abs(t.z) > 0.8 ? 1 : 0, abs(t.z) > 0.8 ? 0 : 1); a.addScaledVector(t, -a.dot(t)).normalize(); b.crossVectors(a, t); return Array.from({ length: seg }, (_, j): V3 => { const w = (j / seg) * PI * 2, c = cos(w) * R, s = sin(w) * R; return [p.x + a.x * c - b.x * s, p.y + a.y * c - b.y * s, p.z + a.z * c - b.z * s] }) }), (_, i) => path[i]);
}
/** a strip of cloth lying on a body: centre line and half-width vectors, both pressed onto the solid at `off` metres; `pleat` folds it lengthwise */
export function lay(f: Solid, path: { c: V3; w: V3; free?: number }[], across: number, off: number, pleat = 0): THREE.BufferGeometry {
  const pos: number[] = [], ix: number[] = [], n = across + 1;
  for (const { c, w, free = 0 } of path) for (let j = 0; j <= across; j++) { const k = (j / across) * 2 - 1, up = off + (j % 2 ? pleat : 0); let p: V3 = [c[0] + w[0] * k, c[1] + w[1] * k, c[2] + w[2] * k]; for (let i = 0; i < 7; i++) { const d = f(...p) - up, q = slope(f, ...p), m = d > 0 ? d * (1 - free) : d; p = [p[0] - q[0] * m, p[1] - q[1] * m, p[2] - q[2] * m] } pos.push(...p) }
  for (let i = 0; i + 1 < path.length; i++) for (let j = 0; j < across; j++) { const a = i * n + j; ix.push(a, a + 1, a + n + 1, a, a + n + 1, a + n) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
/** how much open sky a point sees past the body itself, 0 to 1 */
export function shade(f: Solid, g: THREE.BufferGeometry): Float32Array { const p = g.attributes.position, n = g.attributes.normal, o = new Float32Array(p.count); for (let i = 0; i < p.count; i++) { let s = 0; for (const h of [0.025, 0.07]) s += min(1, max(0, (f(p.getX(i) + n.getX(i) * h, p.getY(i) + n.getY(i) * h + h * 0.3, p.getZ(i) + n.getZ(i) * h) + 0.012) / h)); o[i] = min(1, s * 0.55) } return o }
