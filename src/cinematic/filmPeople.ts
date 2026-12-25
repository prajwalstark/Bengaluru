/** The people models of the Blender film. Its script translates this shader and repeats this walk, so they stay as they were when the film was lit; the app draws src/world/agents/people.ts. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchStandard } from '../world/materials';
import { ball, column, type Level, skin, thin, tube, type V3 } from '../world/agents/figure';

/** colour groups, chosen per person in the shader */
export const C = { Top: 0, Skin: 1, Legs: 2, Hair: 3, Saree: 4, Shoe: 5, Blouse: 6, Bag: 7, Phone: 8, Wrap: 9, Flower: 10, Eye: 11, Uniform: 12, Shorts: 13 } as const;
/** which joint chain moves a vertex */
const J = { Body: 0, Leg: 1, Arm: 2, Skirt: 3, Head: 4 } as const;
/** things only some people have; the shader folds them away for the rest */
const OPT = { None: 0, Moustache: 1, Bag: 2, Phone: 3, Bun: 4, Braid: 5, Cap: 6 } as const;

/** aLimb: colour group, joint chain, side (-1, 0, 1; doubled under a wrap), option */
function part(g: THREE.BufferGeometry, col: number, joint: number, side = 0, opt = 0) {
  g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([col, joint, side, opt], i * 4); g.setAttribute('aLimb', new THREE.BufferAttribute(a, 4)); return g;
}
const MAN: Level[] = [[0.83, 0.17, 0.12, 0, 0], [0.92, 0.165, 0.118, 0, 0], [1.04, 0.152, 0.108, 0, 0.004], [1.18, 0.156, 0.112, 0, 0.008], [1.3, 0.176, 0.117, 0, 0.008], [1.385, 0.178, 0.104, 0, 0], [1.44, 0.135, 0.084, 0, -0.006], [1.485, 0.07, 0.066, 0, -0.004]];
const WOMAN: Level[] = [[0.86, 0.168, 0.13, 0, -0.006], [0.94, 0.16, 0.122, 0, -0.004], [1.05, 0.126, 0.098, 0, 0], [1.16, 0.134, 0.104, 0, 0.006], [1.27, 0.15, 0.122, 0, 0.014], [1.36, 0.152, 0.1, 0, 0.002], [1.42, 0.116, 0.078, 0, -0.004], [1.465, 0.062, 0.058, 0, -0.004]];
/** half width, half depth and depth offset of a torso at one height */
function girth(T: Level[], y: number): V3 { let i = 0; while (i < T.length - 2 && y > T[i + 1][0]) i++; const [a, b] = [T[i], T[i + 1]], k = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0]))); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[4]! + (b[4]! - a[4]!) * k] }
/** cloth lying on the body: [angle, height, half width as angle, tilt of the edges] */
function drape(T: Level[], path: [number, number, number, number][], off = 0.014) {
  const rows = path.map(([a, y, w, tilt]) => [-1, -0.5, 0, 0.5, 1].map((k): V3 => { const q = a + w * k, h = y + tilt * k, [rx, rz, z] = girth(T, h), low = Math.max(0, 0.86 - h) * 0.12; return [Math.sin(q) * (rx + off + low), h, z + Math.cos(q) * (rz + off + low)] }));
  return skin(rows, false, false);
}
function person(kind: number, far: boolean) {
  const seg = far ? 6 : 12, s2 = far ? 5 : 9, o: THREE.BufferGeometry[] = [], woman = kind === 1 || kind === 3, T = woman ? WOMAN : MAN, dy = woman ? -0.02 : 0, L = (l: Level[]) => thin(l, far);
  const top = kind === 1 ? C.Blouse : kind === 4 ? C.Uniform : C.Top;
  // head: skull and face, nose, ears, eyes, hair
  o.push(part(column(L([[1.43, 0.052, 0.05, 0, -0.004], [1.5, 0.046, 0.046, 0, 0], [1.56, 0.046, 0.05, 0, 0.004]]), s2), C.Skin, J.Head));
  o.push(part(column(L([[1.515, 0.022, 0.024, 0, 0.05], [1.53, 0.044, 0.052, 0, 0.034], [1.562, 0.06, 0.077, 0, 0.022], [1.6, 0.068, 0.089, 0, 0.016], [1.645, 0.074, 0.096, 0, 0.008], [1.69, 0.071, 0.094, 0, 0.002], [1.725, 0.054, 0.074, 0, 0], [1.745, 0.022, 0.03, 0, 0]] as Level[]).map((l): Level => [l[0] + dy, l[1], l[2], l[3], l[4]]), seg), C.Skin, J.Head));
  o.push(part(column(L([[woman ? 1.545 : 1.585, 0.07, 0.06, 0, -0.045], [1.61, 0.079, 0.078, 0, -0.028], [1.655, 0.083, 0.094, 0, -0.012], [1.7, 0.08, 0.1, 0, -0.001], [1.74, 0.064, 0.083, 0, 0.001], [1.768, 0.028, 0.038, 0, 0]] as Level[]).map((l): Level => [l[0] + dy, l[1], l[2], l[3], l[4]]), seg), kind === 4 ? C.Eye : C.Hair, J.Head));
  if (!far) {
    o.push(part(tube([[0, 1.645 + dy, 0.1], [0, 1.612 + dy, 0.119], [0, 1.6 + dy, 0.104]], [0.007, 0.013, 0.008], 6), C.Skin, J.Head));
    for (const x of [-1, 1]) o.push(part(ball(0.011, 0.022, 0.014, x * 0.076, 1.625 + dy, 0.006, 6), C.Skin, J.Head), part(ball(0.012, 0.006, 0.005, x * 0.029, 1.641 + dy, 0.0975, 6), C.Eye, J.Head), part(new THREE.BoxGeometry(0.03, 0.005, 0.008).translate(x * 0.03, 1.659 + dy, 0.0965), C.Hair, J.Head));
    if (!woman && kind !== 4) o.push(part(new THREE.BoxGeometry(0.05, 0.011, 0.014).translate(0, 1.585, 0.101), C.Hair, J.Head, 0, OPT.Moustache));
  }
  if (woman) { o.push(part(ball(0.05, 0.047, 0.04, 0, 1.6, -0.115, far ? 5 : 8), C.Hair, J.Head, 0, OPT.Bun)); if (!far) o.push(part(new THREE.TorusGeometry(0.047, 0.012, 5, 10).translate(0, 1.6, -0.1), C.Flower, J.Head, 0, OPT.Bun)); o.push(part(tube([[0, 1.62, -0.09], [0, 1.5, -0.115], [0, 1.3, -0.135], [0, 1.08, -0.135]], [0.04, 0.026, 0.024, 0.01], far ? 4 : 7), C.Hair, J.Body, 0, OPT.Braid)) }
  else if (kind !== 4) o.push(part(column([[1.68, 0.087, 0.106, 0, 0], [1.735, 0.08, 0.098, 0, 0], [1.78, 0.045, 0.055, 0, 0]], seg), C.Bag, J.Head, 0, OPT.Cap), part(new THREE.BoxGeometry(0.13, 0.008, 0.09).translate(0, 1.688, 0.135), C.Bag, J.Head, 0, OPT.Cap));
  // body
  if (kind === 1) {
    o.push(part(column(L([[0.98, 0.14, 0.108, 0, 0], ...T.slice(2, 4)]), seg), C.Skin, J.Body), part(column(T.slice(3), seg), C.Blouse, J.Body));
    o.push(part(column(L([[0.035, 0.205, 0.19, 0, 0.005], [0.14, 0.2, 0.18, 0, 0.004], [0.32, 0.186, 0.162, 0, 0], [0.52, 0.176, 0.148, 0, 0], [0.72, 0.178, 0.142, 0, -0.004], [0.88, 0.176, 0.136, 0, -0.006], [0.98, 0.155, 0.12, 0, -0.002], [1.03, 0.138, 0.108, 0, 0]]), far ? 8 : 20, 0.028), C.Saree, J.Skirt));
    o.push(part(drape(T, [[1.75, 0.98, 0.3, 0.02], [1.0, 1.06, 0.42, 0.1], [0.35, 1.17, 0.5, 0.13], [-0.25, 1.29, 0.5, 0.09], [-0.85, 1.385, 0.42, 0.02], [-1.55, 1.425, 0.4, -0.01], [-2.3, 1.37, 0.36, -0.02], [-2.55, 1.2, 0.4, 0], [-2.6, 1.0, 0.46, 0], [-2.6, 0.82, 0.5, 0], [-2.6, 0.68, 0.5, 0]]), C.Saree, J.Body));
  } else if (kind === 3) {
    o.push(part(column(T.slice(1), seg), C.Top, J.Body), part(column(L([[0.5, 0.205, 0.165, 0, 0], [0.64, 0.192, 0.152, 0, 0], [0.8, 0.18, 0.14, 0, -0.004], [0.96, 0.163, 0.125, 0, -0.004]]), far ? 8 : 14, 0.015), C.Top, J.Skirt));
    o.push(part(drape(T, [[-2.7, 0.9, 0.2, 0], [-2.6, 1.15, 0.22, 0], [-2.35, 1.37, 0.26, 0], [-1.55, 1.43, 0.3, 0], [-0.8, 1.36, 0.26, 0.03], [0, 1.27, 0.2, 0], [0.8, 1.36, 0.26, -0.03], [1.55, 1.43, 0.3, 0], [2.35, 1.37, 0.26, 0], [2.6, 1.15, 0.22, 0], [2.7, 0.9, 0.2, 0]]), C.Saree, J.Body));
  } else {
    o.push(part(column(L(kind === 0 ? T : T.slice(1)), seg), top, J.Body)); // only trousers have the shirt hanging over them
    if (kind === 2) o.push(part(column(L([[0.13, 0.17, 0.155, 0, 0.004], [0.35, 0.165, 0.148, 0, 0.002], [0.6, 0.163, 0.136, 0, 0], [0.82, 0.172, 0.128, 0, 0], [0.94, 0.176, 0.128, 0, 0], [0.99, 0.166, 0.12, 0, 0]]), far ? 8 : 16, 0.02), C.Wrap, J.Skirt));
    else o.push(part(column(kind === 4 ? [[0.8, 0.12, 0.09, 0, 0], [0.88, 0.178, 0.13, 0, 0], [0.99, 0.168, 0.121, 0, 0]] : [[0.8, 0.11, 0.085, 0, 0], [0.88, 0.152, 0.112, 0, 0], [0.98, 0.145, 0.104, 0, 0]], seg), kind === 4 ? C.Shorts : C.Legs, J.Body));
    if (!far && kind !== 4) o.push(part(tube([[-0.06, 1.455, 0.052], [0, 1.44, 0.082], [0.06, 1.455, 0.052]], [0.014, 0.016, 0.014], 5), top, J.Body)); // collar
  }
  const x0 = woman ? 0.078 : 0.088;
  for (const s of [-1, 1]) {
    // side 2 marks legs under a wrap, which take the same step with a stiffer knee
    const sl2 = kind === 1 || kind === 2 ? s * 2 : s, x = x0 * s, leg: Level[] = [[0.07, 0.036, 0.04, x, -0.012], [0.18, 0.043, 0.05, x, -0.016], [0.32, 0.052, 0.062, x, -0.016], [0.44, 0.05, 0.057, x, 0], [0.5, 0.056, 0.06, x, 0.006], [0.58, 0.06, 0.066, x, 0.004], [0.72, 0.076, 0.084, x, 0], [0.86, 0.086, 0.1, x * 0.95, -0.004], [0.94, 0.08, 0.095, x * 0.9, -0.004]];
    const cloth = leg.map((l): Level => [l[0], l[1] + (woman ? 0.008 : 0.011), l[2] + (woman ? 0.008 : 0.011), l[3], l[4]]);
    if (kind === 0 || kind === 3) o.push(part(column(L(cloth), s2), C.Legs, J.Leg, sl2)); else { o.push(part(column(kind === 4 ? L(leg.slice(0, 5)) : leg.slice(0, far ? 2 : 4), s2), C.Skin, J.Leg, sl2)); if (kind === 4) o.push(part(column(cloth.slice(4).map((l): Level => [l[0], l[1] + 0.012, l[2] + 0.012, l[3], l[4]]), s2), C.Shorts, J.Leg, sl2)) }
    // shoes and sandals
    const f = ball(0.043, 0.046, 0.128, x, 0.04, 0.045, far ? 5 : 8), fp = f.attributes.position; for (let i = 0; i < fp.count; i++) fp.setY(i, Math.max(0.004, fp.getY(i))); f.computeVertexNormals(); o.push(part(f, woman || kind === 2 ? C.Skin : C.Shoe, J.Leg, sl2)); if (!far && (woman || kind === 2)) o.push(part(new THREE.BoxGeometry(0.092, 0.018, 0.262).translate(x, 0.009, 0.045), C.Shoe, J.Leg, sl2), part(tube([[x - 0.045, 0.03, 0.09], [x, 0.082, 0.08], [x + 0.045, 0.03, 0.09]], [0.01, 0.012, 0.01], 5), C.Shoe, J.Leg, sl2));
    // arms: sleeve, forearm, hand with thumb
    const w = woman ? 0.86 : 1, sh: V3 = [s * 0.12 * w, 1.408, -0.002], el: V3 = [s * 0.225 * w, 1.14, -0.006], wr: V3 = [s * 0.238 * w, 0.9, 0.012], mid = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], rr = woman ? 0.86 : 1;
    const out: V3 = [s * 0.186 * w, 1.368, -0.002], sl = kind === 3 ? 0.95 : 0.55;
    o.push(part(tube([sh, out, mid(out, el, 0.3), mid(out, el, sl)], [0.026 * rr, 0.05 * rr, 0.052 * rr, 0.05 * rr], s2), top, J.Arm, s));
    o.push(part(tube(thin([mid(out, el, 0.35), mid(out, el, 0.8), el, mid(el, wr, 0.3), mid(el, wr, 0.75), wr], far), thin([0.04, 0.037, 0.035, 0.036, 0.027, 0.024], far).map((r) => r * rr), far ? 5 : 8), C.Skin, J.Arm, s));
    o.push(part(ball(0.02, 0.05, 0.038, s * 0.241 * w, 0.845, 0.018, far ? 4 : 7), C.Skin, J.Arm, s)); if (!far) o.push(part(tube([[s * 0.236 * w, 0.865, 0.045], [s * 0.23 * w, 0.835, 0.062]], [0.011, 0.009], 5), C.Skin, J.Arm, s), part(ball(0.017, 0.032, 0.03, s * 0.238 * w, 0.795, 0.024, 6), C.Skin, J.Arm, s));
  }
  if (!far) o.push(part(new THREE.BoxGeometry(0.012, 0.145, 0.07).translate(0.222 * (woman ? 0.86 : 1), 0.83, 0.05), C.Phone, J.Arm, 1, OPT.Phone));
  if (kind === 4) { o.push(part(column([[1.0, 0.13, 0.07, 0, -0.17], [1.2, 0.135, 0.085, 0, -0.18], [1.38, 0.11, 0.06, 0, -0.16]], far ? 6 : 10), C.Bag, J.Body)); if (!far) for (const x of [-0.1, 0.1]) o.push(part(tube([[x, 1.36, -0.13], [x, 1.45, 0], [x, 1.32, 0.125], [x, 1.08, 0.112]], [0.014, 0.014, 0.014, 0.012], 5), C.Bag, J.Body)) }
  else { const h = woman ? 0.86 : 1; o.push(part(ball(0.05, 0.13, 0.15, -0.235 * h, 0.93, -0.02, far ? 5 : 8), C.Bag, J.Body, 0, OPT.Bag)); if (!far) o.push(part(tube([[-0.235 * h, 1.05, 0], [-0.06, 1.3, 0.142], [0.1, 1.45, 0.02], [0, 1.3, -0.128], [-0.235 * h, 1.05, -0.05]], [0.011, 0.011, 0.012, 0.011, 0.011], 5), C.Bag, J.Body, 0, OPT.Bag)) }
  return mergeGeometries(o)!;
}
/** shirt and trousers, saree, shirt and lungi, salwar kameez, schoolchild */
export const KINDS = 5;
export const PEOPLE = Array.from({ length: KINDS }, (_, k) => person(k, false));
export const PEOPLE_FAR = Array.from({ length: KINDS }, (_, k) => person(k, true));
/** share of each kind on the street, summing to one */
export const KIND_MIX = [0.42, 0.2, 0.1, 0.2, 0.08];
const KIND_SIZE = [1, 0.955, 0.98, 0.96, 0.74];
/** height of one person against the model */
export const personScale = (kind: number, tone: number) => (0.95 + tone * 0.1) * KIND_SIZE[kind];

/**
 * The walk. iAnim: phase, stride (0 standing, 1 walking, more when running), tone seed, clock.
 * One full phase covers 1.43 m, which is what the hip angle and leg length reach, so a planted foot stays put.
 * scripts/blender/render_film.py repeats these lines for the rendered film.
 */
const POSE = /* glsl */ `
  float jc = aLimb.y, sd = aLimb.z, mv = iAnim.y, wk = min(mv, 1.), run = clamp((mv - 1.) * 3., 0., 1.), seed = iAnim.z, tm = iAnim.w; vec3 q = position, m = normal;
  float ph = iAnim.x + (sd < 0. ? 3.14159265 : 0.), still = 1. - wk, amp = .428 * mv;
  float opt = aLimb.w, has = opt < .5 ? 1. : opt < 1.5 ? step(fract(seed * 37.7), .5) : opt < 2.5 ? step(fract(seed * 23.3), .3) : opt < 3.5 ? step(fract(seed * 29.7), .16) : opt < 4.5 ? step(fract(seed * 41.9), .5) : opt < 5.5 ? 1. - step(fract(seed * 41.9), .5) : step(fract(seed * 61.3), .1);
  if (jc == 1.) {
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
  if (jc != 1.) { float up = smoothstep(.95, 1.42, position.y); if (jc != 3.) { q.z -= q.x * .16 * wk * sin(iAnim.x) * up * (jc == 4. ? .3 : 1.); q.z += (.035 * wk + .16 * run) * max(0., position.y - .92); } }
  q.x += still * .022 * sin(tm * .53 + seed * 40.) * smoothstep(.1, .95, position.y) + .014 * wk * cos(iAnim.x) * smoothstep(0., .9, position.y);
  q.y -= .83 * (1. - cos(amp * sin(iAnim.x)));
  if (has < .5) q = vec3(0., 1.2, 0.);`;
const HEAD = `attribute vec4 aLimb; attribute vec4 iAnim;
void bend(inout vec3 p, inout vec3 n, float y, float a){ float c = cos(a), s = sin(a); vec2 q = vec2(p.y - y, p.z); p.y = y + q.x * c + q.y * s; p.z = q.y * c - q.x * s; n.yz = vec2(n.y * c + n.z * s, n.z * c - n.y * s); }`;
export const peopleMaterial = patchStandard(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), 'people', {
  vertexHead: `${HEAD} varying float vP, vSeed; varying vec3 vQ;`,
  vertexMain: `${POSE} transformed = q; vP = aLimb.x; vSeed = iAnim.z; vQ = position; vNormal = normalize(normalMatrix * mat3(instanceMatrix) * m);`,
  fragHead: 'varying float vP, vSeed; varying vec3 vQ; vec3 hue(float h){ return clamp(abs(mod(h * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.); }',
  color: `float P1 = floor(vP + .5), sd = floor(vSeed * 4096. + .5) / 4096.; float s1 = fract(sd * 17.3), s2 = fract(sd * 53.7), s3 = fract(sd * 91.1), s4 = fract(sd * 131.9); vec3 c = vec3(.5);
    float fw = max(fwidth(vQ.y), .0004), fine = 1. - smoothstep(.006, .02, fw), wv = vn(vec2(vQ.x * 9. + vQ.z * 7., vQ.y * 5.) + sd * 50.), fold = .86 + .22 * wv;
    vec3 shirt = s3 < .24 ? vec3(.60, .60, .58) : s3 < .38 ? vec3(.30, .42, .56) : s3 < .48 ? vec3(.52, .46, .34) : s3 < .56 ? vec3(.05, .07, .13) : s3 < .64 ? vec3(.36, .05, .05) : s3 < .72 ? vec3(.09, .22, .14) : s3 < .80 ? vec3(.045) : mix(hue(s1), vec3(.5), .45) * .55;
    vec3 rich = mix(hue(s2), vec3(.5), .12) * mix(.20, .48, s3);
    if (P1 == 0.) { c = shirt; if (s4 < .4) { float k = 26. + 20. * s1, a = step(.72, fract(vQ.x * k)), b = step(.72, fract(vQ.y * k)); c = mix(c, c * .5, fine * max(a, b * step(s4, .22)) * .7); } if (abs(vQ.x) < .006 && vQ.z > .05) c *= .8; }
    else if (P1 == 1.) c = mix(vec3(.105, .052, .030), vec3(.33, .19, .115), s1) * (vQ.y > 1.55 && vQ.y < 1.6 && vQ.z > .085 && abs(vQ.x) < .02 ? vec3(.8, .55, .55) : vec3(1.));
    else if (P1 == 2.) c = s2 < .42 ? vec3(.035, .055, .115) : s2 < .66 ? vec3(.045) : s2 < .84 ? vec3(.24, .20, .14) : vec3(.13, .135, .14);
    else if (P1 == 3.) c = s4 > .86 ? vec3(.22, .21, .20) : vec3(.014, .011, .010);
    else if (P1 == 4.) { c = rich; float m = step(.93, fract(vQ.y * 13. + .5 * step(.5, fract(vQ.x * 6.5)))) * step(.8, fract(vQ.x * 13.)); c = mix(c, vec3(.62, .46, .14), max(m * fine * .8, step(vQ.y, .11))); if (vQ.y > .66 && vQ.y < .74 && vQ.z < -.1) c = vec3(.62, .46, .14); }
    else if (P1 == 5.) c = s1 < .5 ? vec3(.03) : s1 < .8 ? vec3(.10, .05, .025) : vec3(.55);
    else if (P1 == 6.) c = mix(rich.brg, vec3(.05), .25); else if (P1 == 7.) c = s4 < .4 ? vec3(.04) : s4 < .7 ? vec3(.16, .08, .04) : vec3(.05, .10, .22);
    else if (P1 == 8.) c = vec3(.02); else if (P1 == 9.) { c = s2 < .5 ? vec3(.64, .63, .60) : mix(hue(s1), vec3(.4), .4) * .35; float k = step(.86, fract(vQ.x * 11.)) + step(.9, fract(vQ.y * 9.)); c = mix(c, s2 < .5 ? c : c * 1.9, fine * min(k, 1.)); if (s2 < .5 && vQ.y < .16) c = vec3(.45, .30, .08); }
    else if (P1 == 10.) c = vec3(.72, .70, .60); else if (P1 == 11.) c = vec3(.02, .016, .014); else if (P1 == 12.) c = s1 < .5 ? vec3(.62, .62, .60) : vec3(.34, .46, .60); else c = s1 < .5 ? vec3(.03, .05, .13) : vec3(.24, .06, .05);
    if (P1 != 1. && P1 != 11.) c *= fold; diffuseColor.rgb = c * mix(1., .75, uWet);`,
  rough: 'roughnessFactor = vP > .5 && vP < 1.5 ? .55 : vP > 7.5 && vP < 8.5 ? .15 : .88;',
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * uNight * vec3(.10, .075, .045) + (vP > 7.5 && vP < 8.5 ? vec3(.5, .7, 1.) * uNight * .5 : vec3(0.));',
});
/** shadows walk too */
export const peopleShadow = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
peopleShadow.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n vec3 bn = vec3(0., 1., 0.);\n${POSE.replace('m = normal', 'm = bn')} transformed = q;`) };
peopleShadow.customProgramCacheKey = () => 'people-shadow';
