import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchStandard } from '../materials';

/** aPart: 0 instance paint, 1 fixed colour, 2 headlamp, 3 tail lamp, 4 glass, 5 interior light */
type Part = 0 | 1 | 2 | 3 | 4 | 5;
function part(g: THREE.BufferGeometry, p: Part, hex = 0xffffff) {
  const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new THREE.Color(hex), a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b, p], i * 4);
  q.setAttribute('aCol', new THREE.BufferAttribute(a, 4)); q.deleteAttribute('uv'); if (!q.attributes.normal) q.computeVertexNormals(); return q;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, p: Part, c?: number, rx = 0) => part(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), p, c);
const wheel = (r: number, w: number, x: number, z: number, seg = 12) => [part(new THREE.CylinderGeometry(r, r, w, seg).rotateZ(Math.PI / 2).translate(x, r, z), 1, 0x0b0b0c), part(new THREE.CylinderGeometry(r * 0.58, r * 0.58, w + 0.02, 8).rotateZ(Math.PI / 2).translate(x, r, z), 1, 0x8d9194)];
/** side profile (z forward, y up) extruded across the width, pinched towards the roof */
function hull(profile: [number, number][], w: number, p: Part, c: number | undefined, taper = 0, yT = 0, yR = 1) {
  const s = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(z, y))), g = new THREE.ExtrudeGeometry(s, { depth: w - 0.12, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1, steps: 1 });
  g.translate(0, 0, -(w - 0.12) / 2); g.rotateY(-Math.PI / 2);
  if (taper) { const a = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < a.count; i++) { const k = Math.max(0, Math.min(1, (a.getY(i) - yT) / (yR - yT))); a.setX(i, a.getX(i) * (1 - taper * k)) } g.computeVertexNormals() }
  return part(g, p, c);
}
interface CarSpec { L: number; W: number; belt: number; roof: number; hood: number; wind: number; rear: number; tail: number; boot: number }
function car(s: CarSpec) {
  const f = s.L / 2, b = -s.L / 2, g = 0.2, w = s.W;
  const lower: [number, number][] = [[b + 0.05, g + 0.08], [f - 0.08, g], [f, g + 0.3], [f - 0.06, s.hood - 0.12], [f - 0.3, s.hood], [s.wind, s.belt], [s.boot, s.belt], [b + 0.12, s.belt - 0.05], [b, s.belt - 0.3]];
  const cabin: [number, number][] = [[s.wind, s.belt - 0.02], [s.wind - 0.72, s.roof - 0.05], [s.wind - 0.95, s.roof], [s.rear, s.roof - 0.02], [s.tail, s.belt - 0.02]];
  const r = 0.31, ax = s.L * 0.31, out = [hull(lower, w, 0, undefined), hull(cabin, w * 0.93, 4, 0x0c1216, 0.16, s.belt, s.roof)];
  // roof skin and pillars over the glasshouse
  out.push(part(new THREE.BoxGeometry(w * 0.79, 0.05, s.wind - 0.95 - s.rear + 0.2).translate(0, s.roof + 0.05, (s.wind - 0.95 + s.rear) / 2), 0));
  for (const x of [-1, 1]) { out.push(box(0.05, s.roof - s.belt, 0.1, x * w * 0.435, (s.roof + s.belt) / 2, (s.wind + s.rear) / 2 - 0.25, 0)); out.push(box(0.34, 0.14, 0.1, x * w * 0.36, s.hood - 0.13, f - 0.02, 2, 0xf4f6ff)); out.push(box(0.3, 0.16, 0.08, x * w * 0.38, s.belt - 0.2, b + 0.02, 3, 0x7a0d0b)); out.push(box(0.16, 0.11, 0.08, x * (w / 2 + 0.07), s.belt + 0.06, s.wind - 0.25, 0)); for (const z of [ax, -ax]) out.push(...wheel(r, 0.2, x * (w / 2 - 0.1), z)) }
  out.push(box(w * 0.5, 0.1, 0.06, 0, g + 0.3, f + 0.03, 1, 0x111214), box(0.5, 0.11, 0.03, 0, g + 0.2, f + 0.06, 1, 0xd8d8d0), box(0.5, 0.11, 0.03, 0, s.belt - 0.42, b - 0.03, 1, 0xd8d8d0));
  return mergeGeometries(out)!;
}
function rider(z: number, y: number, shirt: Part, c: number, helmet: number | null) {
  const out = [box(0.36, 0.56, 0.24, 0, y + 0.32, z, shirt, c, 0.14), part(new THREE.SphereGeometry(helmet === null ? 0.12 : 0.15, 8, 6).translate(0, y + 0.76, z + 0.05), 1, helmet ?? 0x2a1a12)];
  for (const x of [-0.17, 0.17]) { out.push(box(0.13, 0.13, 0.46, x, y + 0.05, z + 0.22, 1, 0x23262e)); out.push(box(0.11, 0.46, 0.12, x, y - 0.22, z + 0.42, 1, 0x23262e)); out.push(box(0.09, 0.09, 0.5, x * 1.35, y + 0.4, z + 0.28, shirt, c, 0.25)) } return out;
}
function bike(ridden = true) {
  const o = [...wheel(0.29, 0.1, 0, 0.62, 12), ...wheel(0.29, 0.12, 0, -0.6, 12), box(0.26, 0.3, 0.95, 0, 0.62, -0.32, 0), box(0.3, 0.12, 0.8, 0, 0.8, -0.35, 1, 0x141414), box(0.34, 0.55, 0.1, 0, 0.66, 0.42, 0, undefined, -0.25), box(0.62, 0.05, 0.06, 0, 1.02, 0.38, 1, 0x222222), box(0.17, 0.15, 0.08, 0, 0.93, 0.5, 2, 0xf4f6ff), box(0.16, 0.09, 0.06, 0, 0.72, -0.84, 3, 0x7a0d0b), box(0.3, 0.06, 0.5, 0, 0.36, 0.1, 1, 0x222222)];
  return mergeGeometries(ridden ? [...o, ...rider(-0.18, 0.86, 1, 0x7f8fa3, 0x15181c)] : o)!;
}
function auto(driven = true) {
  // green lower body, yellow top, the livery of Bengaluru auto-rickshaws
  const lo: [number, number][] = [[-1.28, 0.28], [0.9, 0.28], [1.25, 0.55], [1.12, 0.98], [0.86, 1.02], [0.8, 0.5], [0.05, 0.5], [0.05, 0.95], [-1.3, 0.95]];
  const o = [hull(lo, 1.28, 1, 0x146b35), hull([[-1.3, 1.58], [0.62, 1.58], [0.5, 1.8], [-1.15, 1.8]], 1.26, 1, 0xe0b010, 0.08, 1.58, 1.8), box(1.1, 0.56, 0.04, 0, 1.3, 0.78, 4, 0x141b1e, -0.3), box(1.2, 0.62, 0.05, 0, 1.27, -1.27, 1, 0xe0b010), box(1.05, 0.12, 0.5, 0, 0.68, -0.55, 1, 0x1b1b1b), box(1.05, 0.5, 0.1, 0, 0.95, -0.82, 1, 0x1b1b1b), box(0.2, 0.18, 0.08, 0, 0.8, 1.22, 2, 0xf4f6ff), ...wheel(0.23, 0.12, 0, 0.98, 10)];
  for (const x of [-0.56, 0.56]) { o.push(...wheel(0.23, 0.12, x, -0.85, 10)); o.push(box(0.05, 0.68, 0.05, x * 1.05, 1.28, 0.1, 1, 0x222222), box(0.05, 0.68, 0.05, x * 1.05, 1.28, -1.1, 1, 0xe0b010), box(0.16, 0.12, 0.06, x * 0.85, 0.7, -1.34, 3, 0x7a0d0b)) }
  return mergeGeometries(driven ? [...o, ...rider(0.18, 0.72, 1, 0x6e6235, null)] : o)!;
}
function bus() {
  // BMTC proportions; the instance colour carries the livery (blue ordinary, green, red Vajra)
  const L = 11.8, W = 2.5, o = [hull([[-L / 2, 0.42], [L / 2 - 0.15, 0.42], [L / 2, 1.1], [L / 2 - 0.12, 3.02], [-L / 2 + 0.05, 3.02]], W, 0, undefined), box(W * 0.94, 0.1, L * 0.9, 0, 3.12, 0, 1, 0xd9dcdc), box(W * 0.9, 1.15, 0.05, 0, 2.05, L / 2 + 0.02, 4, 0x10171b, -0.03), box(W * 0.8, 0.75, 0.05, 0, 2.15, -L / 2 - 0.06, 4, 0x10171b), box(W * 0.72, 0.3, 0.05, 0, 2.82, L / 2 + 0.01, 5, 0xffa020), box(W + 0.03, 0.22, L * 0.98, 0, 1.18, 0, 1, 0xe8eaea)];
  for (const x of [-1, 1]) { for (let i = 0; i < 8; i++) if (!(x < 0 && (i === 0 || i === 6))) o.push(box(0.03, 0.82, 1.12, x * (W / 2 + 0.015), 2.05, L / 2 - 1.4 - i * 1.32, i % 2 ? 4 : 5, i % 2 ? 0x131a1e : 0x2a2a24)); if (x < 0) for (const z of [L / 2 - 1.4, L / 2 - 1.4 - 6 * 1.32]) o.push(box(0.03, 1.95, 1.05, x * (W / 2 + 0.02), 1.55, z, 4, 0x182024)); o.push(box(0.36, 0.22, 0.06, x * 0.92, 0.78, L / 2 + 0.02, 2, 0xf4f6ff), box(0.24, 0.42, 0.06, x * 1.02, 1.0, -L / 2 - 0.06, 3, 0x7a0d0b)); for (const z of [L * 0.29, -L * 0.26]) o.push(...wheel(0.5, 0.3, x * (W / 2 - 0.13), z, 14)) }
  return mergeGeometries(o)!;
}
function van() {
  const W = 1.72, o = [hull([[0.75, 0.35], [2.1, 0.35], [2.28, 0.7], [2.05, 1.2], [1.7, 1.86], [0.75, 1.86]], W, 0, undefined), box(W * 0.86, 0.6, 0.05, 0, 1.5, 1.95, 4, 0x10171b, -0.5), box(W + 0.02, 0.45, 0.7, 0, 1.45, 1.25, 4, 0x10171b), box(W, 0.12, 3, 0, 0.62, -0.75, 1, 0x3a3d40), box(W + 0.06, 1.55, 2.95, 0, 1.45, -0.78, 1, 0xd5d2c8), box(W + 0.09, 0.42, 1.8, 0, 1.6, -0.78, 0)];
  for (const x of [-1, 1]) { o.push(box(0.26, 0.18, 0.06, x * 0.62, 0.82, 2.26, 2, 0xf4f6ff), box(0.2, 0.14, 0.06, x * 0.72, 0.62, -2.26, 3, 0x7a0d0b)); for (const z of [1.45, -1.35]) o.push(...wheel(0.3, 0.2, x * (W / 2 - 0.1), z, 10)) }
  return mergeGeometries(o)!;
}
/** what stands at the kerb: three cars, an auto and a two-wheeler with nobody on them */
export const parkedModels = () => [...VEH_NEAR.slice(0, 3).map((g) => g.clone()), auto(false), bike(false)];
/** far model: body block plus lamp faces, so night traffic still reads as light streams */
function block(L: number, W: number, H: number, c?: number) {
  const o = [box(W, H * 0.5, L, 0, H * 0.32 + 0.1, 0, c === undefined ? 0 : 1, c), box(W * 0.86, H * 0.42, L * 0.55, 0, H * 0.78, -L * 0.05, c === undefined ? 4 : 1, c === undefined ? 0x141a1e : 0xe0b010)];
  o.push(box(W * 0.9, 0.16, 0.05, 0, H * 0.4, L / 2, 2, 0xf4f6ff), box(W * 0.9, 0.16, 0.05, 0, H * 0.45, -L / 2, 3, 0x7a0d0b)); return mergeGeometries(o)!;
}
export const VEH_NEAR = [
  car({ L: 3.7, W: 1.62, belt: 0.95, roof: 1.46, hood: 0.88, wind: 0.95, rear: -1.35, tail: -1.72, boot: -1.7 }),
  car({ L: 4.4, W: 1.7, belt: 0.95, roof: 1.42, hood: 0.88, wind: 0.95, rear: -0.75, tail: -1.45, boot: -1.4 }),
  car({ L: 4.4, W: 1.8, belt: 1.1, roof: 1.68, hood: 1.04, wind: 1.05, rear: -1.75, tail: -2.05, boot: -2.05 }),
  auto(), bike(), bus(), van(),
];
export const VEH_FAR = [block(3.7, 1.62, 1.46), block(4.4, 1.7, 1.42), block(4.4, 1.8, 1.68), block(2.6, 1.3, 1.8, 0x146b35), block(1.9, 0.6, 1.5), mergeGeometries([box(2.5, 2.7, 11.8, 0, 1.75, 0, 0), box(2.54, 0.8, 10.6, 0, 2.05, 0, 5, 0x20221f), box(2.2, 0.25, 0.05, 0, 0.8, 5.92, 2, 0xf4f6ff), box(2.2, 0.3, 0.05, 0, 1, -5.92, 3, 0x7a0d0b)])!, block(4.6, 1.75, 2.2)];

const PAINT = [0xe9eaea, 0xdfe1e1, 0x9ea3a6, 0x5a5f63, 0x15171a, 0x7a1414, 0x1f3f73, 0xb8b2a4, 0x4a2a1c, 0xeeeeec, 0x2d5a50, 0xc4541c].map((c) => new THREE.Color(c));
const BUS = [0x1d5fa8, 0x1d5fa8, 0x2f7d46, 0xb3261e].map((c) => new THREE.Color(c));
const BIKE = [0x101214, 0x7a1414, 0x1f3f73, 0x2b2d30, 0x9ea3a6, 0x5a5f63].map((c) => new THREE.Color(c));
export const paintOf = (type: number, hue: number) => { const p = type === 5 ? BUS : type === 4 ? BIKE : PAINT; return p[Math.floor(hue * p.length) % p.length] };

/** iState: brake 0..1, indicator -1/0/1, flash seed, lights on */
export const vehicleMaterial = patchStandard(new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.1 }), 'vehicle', {
  vertexHead: 'attribute vec4 aCol; attribute vec4 iState; varying vec4 vC; varying vec4 vS; varying vec3 vL;',
  vertexMain: 'vC = aCol; vS = iState; vL = position;',
  fragHead: 'varying vec4 vC; varying vec4 vS; varying vec3 vL; vec3 vGlow; float vR, vM;',
  color: `float p = floor(vC.a + .5); vec3 c = p < .5 ? diffuseColor.rgb : vC.rgb; vR = p < .5 ? .28 : p == 4. ? .06 : .6; vM = p < .5 ? .25 : 0.; vGlow = vec3(0.);
    float on = max(uNight, step(.5, uRain) * .8) * step(.5, vS.w);
    if (p < .5) c *= .82 + .18 * smoothstep(.2, .9, vL.y);
    if (p == 2.) vGlow = vec3(1., .93, .80) * on * 7.;
    if (p == 3.) { vGlow = vec3(1., .03, .015) * (on * .9 + vS.x * 5.); }
    if (p == 5.) { vGlow = vC.rgb * uNight * step(.5, vS.w) * (vC.r > .9 ? 1.6 : 9.); vR = .1; }
    if ((p == 2. || p == 3.) && vS.y * vL.x > .01) vGlow += vec3(1., .42, .02) * step(.5, fract(uTime * 1.4 + vS.z)) * 3.;
    diffuseColor.rgb = c;`,
  rough: 'roughnessFactor = mix(vR, vR * .5, uWet);', emissive: 'metalnessFactor = vM; totalEmissiveRadiance += vGlow;',
});
