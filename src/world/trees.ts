import * as THREE from 'three';
import { mulberry } from '../utils/math';
import { patchStandard } from './materials';

/**
 * The street trees of west Bengaluru, all with unit height so that the measured size is just a scale.
 * Each kind is one skeleton: limbs that end in clumps of foliage with sky between them. The same clumps are
 * drawn as leafy sprays up close and as plain volumes far away, so a tree keeps its outline as you approach.
 */
interface Species { cell: number; r: number; y: number; sy: number; trunk: number; fork: number; limbs: number; clumps: number; size: number; card: number; droop: number; seed: number }
export const SPECIES: Species[] = [
  // rain tree: a very wide, shallow umbrella on limbs that leave the trunk low
  { cell: 0, r: 0.60, y: 0.70, sy: 0.25, trunk: 0.034, fork: 0.30, limbs: 6, clumps: 34, size: 0.155, card: 0.25, droop: -0.05, seed: 5 },
  // mango, honge, tabebuia: a dense round head
  { cell: 1, r: 0.38, y: 0.63, sy: 0.35, trunk: 0.026, fork: 0.30, limbs: 5, clumps: 32, size: 0.140, card: 0.21, droop: 0.05, seed: 2 },
  // coconut, built separately
  { cell: 3, r: 0.30, y: 0.92, sy: 0.12, trunk: 0.013, fork: 0, limbs: 0, clumps: 0, size: 0, card: 0, droop: 0, seed: 7 },
  // ashoka (mast tree): a narrow spire of hanging leaves almost from the ground
  { cell: 2, r: 0.135, y: 0.54, sy: 0.45, trunk: 0.016, fork: 0.10, limbs: 0, clumps: 30, size: 0.085, card: 0.155, droop: 1.5, seed: 4 },
  // gulmohar: a flat, layered, airy crown on spreading, crooked limbs
  { cell: 0, r: 0.56, y: 0.76, sy: 0.15, trunk: 0.027, fork: 0.36, limbs: 5, clumps: 25, size: 0.150, card: 0.25, droop: -0.12, seed: 9 },
];
export const PALM = 2;
/** The data has four growth habits; two in five of the spreading trees are drawn as gulmohar, always the same ones. */
export const speciesOf = (kind: number, x: number, z: number) => ((kind & 3) === 0 && Math.abs(Math.round(x * 7.3) * 31 + Math.round(z * 5.7) * 17) % 5 < 2 ? 4 : kind & 3);
/** metres, from the decimetres in the data */
export const treeHeight = (species: number, dm: number) => (dm / 10) * (species === PALM ? 1.15 : species === 3 ? 0.95 : 1);

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

/** collects triangles; `leaf` is 0 for wood and .5 to 1 for foliage, higher where more sky reaches it */
class Mesh {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; leaf: number[] = [];
  tri(p: THREE.Vector3[], n: THREE.Vector3[], uv: number[][], leaf: number[]) { for (let i = 0; i < 3; i++) { this.pos.push(p[i].x, p[i].y, p[i].z); this.nor.push(n[i].x, n[i].y, n[i].z); this.uv.push(uv[i][0], uv[i][1]); this.leaf.push(leaf[i]) } }
  quad(p: THREE.Vector3[], n: THREE.Vector3[], uv: number[][], leaf: number[]) { for (const t of [[0, 1, 2], [0, 2, 3]]) this.tri(t.map((i) => p[i]), t.map((i) => n[i]), t.map((i) => uv[i]), t.map((i) => leaf[i])) }
  /** a tapering limb through the points, with bark running along it */
  limb(pts: THREE.Vector3[], r0: number, r1: number, seg: number) {
    const ring = (i: number) => { const d = pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize(), a = V(1, 0, 0.3).cross(d).normalize(), b = d.clone().cross(a), r = r0 + (r1 - r0) * (i / (pts.length - 1)); return Array.from({ length: seg + 1 }, (_, k) => { const t = (k / seg) * Math.PI * 2, n = a.clone().multiplyScalar(Math.cos(t)).addScaledVector(b, Math.sin(t)); return { p: pts[i].clone().addScaledVector(n, r), n } }) };
    let A = ring(0); for (let i = 1; i < pts.length; i++) { const B = ring(i); for (let k = 0; k < seg; k++) this.quad([A[k].p, B[k].p, B[k + 1].p, A[k + 1].p], [A[k].n, B[k].n, B[k + 1].n, A[k + 1].n], [[k / seg, 0], [k / seg, 1], [(k + 1) / seg, 1], [(k + 1) / seg, 0]], [0, 0, 0, 0]); A = B }
  }
  /** one spray: a sheet of leaves from its stem outwards, lit as part of the round clump it belongs to */
  spray(o: THREE.Vector3, dir: THREE.Vector3, face: THREE.Vector3, w: number, l: number, cell: number, normal: (p: THREE.Vector3) => THREE.Vector3, light: (p: THREE.Vector3) => number) {
    const x = dir.clone().cross(face).normalize().multiplyScalar(w / 2), t = o.clone().addScaledVector(dir, l), p = [o.clone().sub(x), o.clone().add(x), t.clone().add(x), t.clone().sub(x)], u = (cell % 2) * 0.5, v = cell < 2 ? 0.5 : 0, e = 0.004;
    this.quad(p, p.map(normal), [[u + e, v + e], [u + 0.5 - e, v + e], [u + 0.5 - e, v + 0.5 - e], [u + e, v + 0.5 - e]], p.map(light));
  }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.leaf, 1)); return g;
  }
}

interface Clump { c: THREE.Vector3; r: number }
/** where the foliage of a broad-leaved tree or an ashoka sits */
function clumpsOf(s: Species, rnd: () => number): Clump[] {
  const out: Clump[] = [];
  for (let i = 0; i < s.clumps; i++) {
    const a = i * 2.39996 + rnd() * 0.5;
    if (s.droop > 1) { const t = i / (s.clumps - 1), y = 0.24 + t * 0.71, r = s.r * 0.62 * Math.min(1, (1 - t) * 2.6 + 0.12) * Math.min(1, 0.55 + t * 3); out.push({ c: V(Math.cos(a) * r, y, Math.sin(a) * r), r: s.size * (1.1 - 0.55 * t) }); continue }
    // most of it on the upper shell; a few clumps lower at the rim, none in the middle underneath
    const u = (i + 0.5) / s.clumps, y = 1 - u * 1.28, k = Math.sqrt(Math.max(0, 1 - y * y)), d = 0.76 + rnd() * 0.24, lump = 1 + 0.16 * Math.sin(a * 2 + s.seed) + 0.10 * Math.sin(a * 3 + s.seed * 2);
    out.push({ c: V(Math.cos(a) * k * s.r * d * lump, s.y + y * s.sy * (0.8 + rnd() * 0.25), Math.sin(a) * k * s.r * d * lump), r: s.size * (0.8 + rnd() * 0.45) });
  }
  return out;
}

/** how open to the sky a point of the crown is, 0 deep inside to 1 on top */
const openness = (s: Species, p: THREE.Vector3) => { const h = Math.hypot(p.x, p.z) / s.r, y = (p.y - s.y) / s.sy; return s.droop > 1 ? THREE.MathUtils.clamp(0.25 + h * 0.7, 0, 1) : THREE.MathUtils.clamp(0.42 + y * 0.42 + h * 0.22, 0.06, 1) };

function skeleton(m: Mesh, s: Species, clumps: Clump[], rnd: () => number, seg: number, twigs: boolean) {
  const top = V((rnd() - 0.5) * 0.04, s.fork, (rnd() - 0.5) * 0.04);
  if (s.droop > 1) { m.limb([V(), V(0, 0.45, 0), V(0, 0.96, 0)], s.trunk, s.trunk * 0.2, seg); return }
  // buttressed foot, then a slightly crooked stem up to the fork
  m.limb([V(0, -0.02, 0), V(top.x * 0.2, 0.035, top.z * 0.2), V(top.x * 0.7 + 0.008, s.fork * 0.55, top.z * 0.7), top], s.trunk * 1.35, s.trunk * 0.78, seg);
  for (let i = 0; i < s.limbs; i++) {
    const a = (i / s.limbs) * Math.PI * 2 + rnd() * 0.5, own = clumps.filter((c) => { const d = Math.atan2(c.c.z, c.c.x) - a, w = Math.atan2(Math.sin(d), Math.cos(d)); return Math.abs(w) <= Math.PI / s.limbs + 0.05 }), reach = s.r * (0.5 + rnd() * 0.14), e = V(Math.cos(a) * reach, s.y + s.sy * (0.18 + rnd() * 0.3), Math.sin(a) * reach), k = top.clone().lerp(e, 0.45); k.y += (e.y - top.y) * 0.12; k.x += (rnd() - 0.5) * 0.05; k.z += (rnd() - 0.5) * 0.05;
    m.limb([top.clone().setY(top.y - 0.01), k, e], s.trunk * 0.55, s.trunk * 0.16, Math.max(4, seg - 3));
    if (twigs) for (const c of own) { const from = k.clone().lerp(e, 0.2 + rnd() * 0.7), b = from.clone().lerp(c.c, 0.55); b.y += 0.012; m.limb([from, b, c.c], s.trunk * 0.17, s.trunk * 0.05, 3) }
  }
}

/** `per` sprays to a clump: seven a few steps away, three down the street */
export function leafyTree(k: number, per: number, close: boolean) {
  const s = SPECIES[k], rnd = mulberry(s.seed * 97 + 3), m = new Mesh(); if (k === PALM) return palm(m, close ? 19 : 15, close ? 4 : 2, close ? 9 : 6, true).build();
  const clumps = clumpsOf(s, rnd), wood = mulberry(s.seed * 31); skeleton(m, s, clumps, wood, close ? 9 : 6, close);
  const mid = V(0, s.y - s.sy * 0.5, 0), wide = s.card * (per > 5 ? 1 : 1.42);
  for (const { c, r } of clumps) {
    const out = s.droop > 1 ? V(c.x, 0.02, c.z).normalize() : c.clone().sub(mid).setY(Math.max(0.04, c.y - mid.y)).normalize();
    for (let i = 0; i < per; i++) {
      const y = 1 - (1.7 * (i + 0.5)) / per, a = i * 2.39996 + rnd() * 1.2, q = Math.sqrt(Math.max(0, 1 - y * y)), side = V(Math.cos(a) * q, y, Math.sin(a) * q), n = side.clone().multiplyScalar(0.75).add(out).normalize();
      // the spray lies over its clump like a shingle, tip outwards and drooping as the kind demands
      const t = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(n).normalize(), dir = s.droop > 1 ? V(n.x * 0.55, -1, n.z * 0.55).add(V((rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.4)).normalize() : t.multiplyScalar(0.8).addScaledVector(out, 0.55).addScaledVector(side, 0.35).addScaledVector(UP, -s.droop - 0.08).normalize();
      const size = wide * (0.82 + rnd() * 0.36), o = c.clone().addScaledVector(side, r * 0.55).addScaledVector(dir, -size * 0.42);
      m.spray(o, dir, n, size, size, s.cell, (p) => p.clone().sub(c).normalize().multiplyScalar(0.55).addScaledVector(out, 0.75).addScaledVector(UP, 0.18).normalize(), (p) => 0.5 + 0.5 * openness(s, p) * (0.8 + 0.2 * y));
    }
  }
  return m.build();
}

/** `sheet`: fronds take the leaf picture; otherwise they are plain tapering blades for the distance */
function palm(m: Mesh, fronds: number, steps: number, seg: number, sheet: boolean) {
  const rnd = mulberry(77), lean = V(0.075, 0, 0.03), at = (t: number) => V(lean.x * t * t, 0.86 * t, lean.z * t * t), head = at(1);
  m.limb(sheet ? [at(0).setY(-0.02), at(0.06), at(0.3), at(0.6), at(0.85), head] : [at(0), head], SPECIES[PALM].trunk * (sheet ? 1.25 : 1.1), SPECIES[PALM].trunk * 0.62, seg);
  for (let i = 0; i < fronds; i++) {
    const a = i * 2.39996 + rnd() * 0.3, age = i / fronds, lift = 1.05 - 1.45 * age, L = 0.33 * (0.86 + rnd() * 0.24), w = 0.088, d = V(Math.cos(a), 0, Math.sin(a)), x = V(-d.z, 0, d.x);
    // each frond leaves the head at its own angle and bends under its own weight; the two halves fold down from the rib
    const P = (t: number) => head.clone().addScaledVector(d, L * t * (1 - 0.16 * t * Math.abs(lift - 0.3))).addScaledVector(UP, 0.02 + L * (Math.sin(lift) * t - (0.62 + 0.25 * age) * t * t)), n = (t: number, s: number) => UP.clone().addScaledVector(d, 0.25 * t).addScaledVector(x, s * 0.45).normalize();
    for (let j = 0; j < steps; j++) {
      const t0 = j / steps, t1 = (j + 1) / steps, wide = (t: number) => (sheet ? w : w * 0.62 * Math.sin(Math.PI * (0.12 + 0.84 * t)));
      for (const s of [-1, 1]) {
        const e = (t: number) => P(t).addScaledVector(x, s * wide(t) * 0.94).addScaledVector(UP, -wide(t) * 0.42), lf = [0.62 + 0.36 * t0, 0.72 + 0.28 * t1].map((q) => (sheet ? q : 0.4)), U = 0.75 + s * 0.245, Q = (t: number) => 0.004 + t * 0.49;
        m.quad([P(t0), e(t0), e(t1), P(t1)], [n(t0, s), n(t0, s), n(t1, s), n(t1, s)], [[0.75, Q(t0)], [U, Q(t0)], [U, Q(t1)], [0.75, Q(t1)]], [lf[0], lf[0], lf[1], lf[1]]);
      }
    }
  }
  if (seg > 8) for (let i = 0; i < 7; i++) { const a = i * 0.9, g = new THREE.OctahedronGeometry(0.0155, 1), p = g.attributes.position, c = head.clone().add(V(Math.cos(a) * 0.026, -0.018 - (i % 2) * 0.014, Math.sin(a) * 0.026)); for (let j = 0; j < p.count; j += 3) { const q = [0, 1, 2].map((o) => V(p.getX(j + o), p.getY(j + o) * 1.2, p.getZ(j + o))); m.tri(q.map((v) => v.clone().add(c)), q.map((v) => v.clone().normalize()), [[0, 0], [0, 0], [0, 0]], [0.2, 0.2, 0.2]) } }
  return m;
}

/** the same crown as a few round volumes; `lobes` of them, or one plain shape far out where a tree is a few pixels */
export function plainTree(k: number, lobes: number) {
  const s = SPECIES[k], m = new Mesh(); if (k === PALM) return palm(m, lobes > 2 ? 13 : 7, lobes > 2 ? 2 : 1, 3, false).build();
  const clumps = clumpsOf(s, mulberry(s.seed * 97 + 3)), few: Clump[] = [];
  if (lobes < 2) few.push({ c: V(0, s.droop > 1 ? 0.55 : s.y, 0), r: 1 });
  else for (let i = 0; i < lobes; i++) { const part = clumps.filter((_, j) => (s.droop > 1 ? Math.floor((j / clumps.length) * lobes) === i : j % lobes === i || (j + 5) % lobes === i)), c = part.reduce((q, p) => q.add(p.c), V()).divideScalar(part.length); few.push({ c: s.droop > 1 ? c : c.lerp(clumps[i * 2 % clumps.length].c, 0.62), r: s.size * (s.droop > 1 ? 1.25 : 1.75) }) }
  if (s.droop > 1) m.limb([V(), V(0, 0.3, 0)], s.trunk * 1.2, s.trunk, 3); else if (lobes < 2) m.limb([V(), V(0, s.y, 0)], s.trunk * 1.2, s.trunk * 0.7, 3); else skeleton(m, { ...s, limbs: 4 }, clumps, mulberry(s.seed * 31), 5, false);
  few.forEach(({ c, r }, i) => {
    const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position, sy = lobes < 2 ? s.sy * (s.droop > 1 ? 0.95 : 1.05) : r * (s.droop > 1 ? 1.35 : 0.72), sr = lobes < 2 ? s.r * 0.94 : r, turn = i * 1.3 + s.seed;
    for (let j = 0; j < p.count; j += 3) {
      const q = [0, 1, 2].map((o) => V(p.getX(j + o), p.getY(j + o), p.getZ(j + o)).applyAxisAngle(UP, turn)), at = q.map((v) => { const b = 0.9 + 0.18 * Math.sin(v.x * 7 + i) * Math.sin(v.z * 6 + v.y * 5); return V(c.x + v.x * sr * b, c.y + v.y * sy * b, c.z + v.z * sr * b) });
      m.tri(at, q.map((v, o) => v.clone().multiplyScalar(0.6).add(at[o].clone().sub(V(0, s.y - s.sy, 0)).normalize().multiplyScalar(0.6)).normalize()), [[0, 0], [0, 0], [0, 0]], at.map((v) => 0.5 + 0.5 * openness(s, v)));
    }
  });
  return m.build();
}

// ------------------------------------------------------------------ the leaf picture
const blank = new THREE.DataTexture(new Uint8Array([120, 140, 90, 255]), 1, 1); blank.needsUpdate = true;
export const LEAVES = { uLeafT: { value: blank as THREE.Texture } };
let asked = false, arrived = false;
export const leavesReady = () => !asked || arrived;
/**
 * Shrinking a cut-out makes it thinner and thinner until distant crowns fall apart. Each smaller copy is therefore
 * given back the share of covered pixels the full picture has.
 */
export async function loadLeaves() {
  if (asked) return; asked = true;
  try {
    const r = await fetch('/data/leaves.webp'); if (!r.ok) throw new Error(String(r.status)); const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), n = bmp.width;
    const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bmp, 0, 0); bmp.close();
    const up = g.getImageData(0, 0, n, n).data, row = n * 4; let px = new Uint8Array(row * n), w = n; for (let y = 0; y < n; y++) px.set(up.subarray(y * row, (y + 1) * row), (n - 1 - y) * row);
    const mips: { data: Uint8Array; width: number; height: number }[] = [{ data: px, width: n, height: n }], share = (d: Uint8Array, s: number, q: number, k: number) => { const h = s >> 1; let on = 0; for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) if (d[((y + (q >> 1) * h) * s + x + (q & 1) * h) * 4 + 3] * k > 107) on++; return on / (h * h) }, full = [0, 1, 2, 3].map((q) => share(px, n, q, 1));
    while (w > 1) {
      const s = w >> 1, d = new Uint8Array(s * s * 4); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) for (let k = 0; k < 4; k++) { const i = (y * 2 * w + x * 2) * 4 + k; d[(y * s + x) * 4 + k] = (px[i] + px[i + 4] + px[i + w * 4] + px[i + w * 4 + 4] + 2) >> 2 }
      const out = d.slice(); if (s >= 8) for (let q = 0; q < 4; q++) { let lo = 1, hi = 6; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if (share(d, s, q, m) < full[q]) lo = m; else hi = m } const h = s >> 1; for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) { const i = ((y + (q >> 1) * h) * s + x + (q & 1) * h) * 4 + 3; out[i] = Math.min(255, d[i] * lo) } }
      mips.push({ data: out, width: s, height: s }); px = d; w = s;
    }
    const t = new THREE.DataTexture(mips[0].data, n, n); t.mipmaps = mips as unknown as THREE.DataTexture['mipmaps']; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; LEAVES.uLeafT.value = t;
  } catch (e) { console.warn('Leaf picture unavailable, trees keep plain leaves.', e) } finally { arrived = true }
}

// ------------------------------------------------------------------ surfaces
const SWAY = `float sw = sin(uTime * 1.3 + org.x * .05 + position.x * 9.) * .5 + sin(uTime * 2.9 + org.z * .09 + position.z * 13.) * .3; transformed.xz += sw * .010 * (1. + uRain) * position.y * step(.25, aLeaf);`;
/** leaves are thin: they take light from both sides and glow yellow-green with the sun behind them. Shadows still count, because the light arrives here already shaded. */
const THIN = (THREE.ShaderChunk.lights_physical_pars_fragment as string).replace(/(void RE_Direct_Physical\([^{]*\{\s*float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);\s*vec3 irradiance = dotNL \* directLight\.color;)/, `$1
  // only the leaf colour gets this extra light: the gloss divides by the angle to the sun and would explode
  if (vLeaf > .25) { float wrap = saturate(dot(geometryNormal, directLight.direction) * .62 + .30), back = saturate(dot(-geometryViewDir, directLight.direction)); vec3 thin = vec3(wrap) + vec3(1.05, 1., .30) * (.15 + .55 * back * back * back) * (1. - wrap * .6); reflectedLight.directDiffuse += directLight.color * max(thin - dotNL, vec3(0.)) * BRDF_Lambert(material.diffuseColor); }`);
if (!THIN.includes('float wrap')) console.warn('Leaf light not applied: the renderer changed.');

const material = (near: boolean) => {
  const mat = patchStandard(new THREE.MeshStandardMaterial({ roughness: 0.95, side: near ? THREE.DoubleSide : THREE.FrontSide }), near ? 'leafy' : 'crown', {
    vertexHead: 'uniform float uTime, uRain; attribute float aLeaf; varying float vLeaf, vTint, vH; varying vec2 vUvT; varying vec3 vW; varying vec3 vN3;',
    vertexMain: `vLeaf = aLeaf; vUvT = uv; vH = position.y; vN3 = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); vec3 org = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz; vTint = fract(sin(dot(org.xz, vec2(12.9, 78.2))) * 43758.5);
      ${SWAY} vW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;`,
    fragHead: `varying float vLeaf, vTint, vH; varying vec2 vUvT; varying vec3 vW; varying vec3 vN3; uniform sampler2D uLeafT; uniform float uKind;`,
    color: `${near ? 'vec4 t = texture2D(uLeafT, vUvT); if (vLeaf > .25 && t.a < .42) discard;' : ''}
      vec3 c; float dist = length(vW - cameraPosition), t2 = fract(vTint * 7.), t3 = fract(vTint * 31.);
      // every tree has its own green: older and bluer, or young and yellow
      vec3 hue = mix(vec3(.80, .92, 1.02), vec3(1.24, 1.06, .72), t2) * mix(.78, 1.16, t3);
      // about one round tree in fourteen is a pink tabebuia, in patchy flower through the dry months
      float pink = uKind == 1. && vTint > .93 ? 1. : 0.;
      if (vLeaf < .25) c = vLeaf > .1 ? mix(vec3(.10, .15, .035), vec3(.24, .16, .04), t2) : uKind == 2. ? vec3(.20, .175, .145) * (.90 + .12 * smoothstep(.55, .95, abs(fract(vW.y * 5.5) - .5) * 2.)) : vec3(.135, .105, .078) * (.75 + .5 * vn(vW.xz * 9. + vW.y * 3.));
      else {
        float open = clamp(vLeaf * 2. - 1., 0., 1.), lumps = vn(vW.xz * 1.9 + vW.y * 1.7);
        ${near ? `c = t.rgb * t.rgb * .345; float flower = pink * smoothstep(.42, .62, lumps + open * .25 - .1); c = mix(c * hue, vec3(.50, .16, .27) * (.35 + 2.2 * dot(t.rgb, vec3(.333))), flower);`
    : `float fine = vn(vW.xz * 11. + vW.y * 9.); vec3 g = uKind == 2. ? vec3(.085, .135, .042) : uKind == 3. ? vec3(.046, .100, .030) : uKind == 1. ? vec3(.064, .118, .032) : vec3(.074, .126, .036);
        // a leafy, broken edge instead of a clean one
        if (vLeaf > .45 && dist < 700.) { float rim = abs(dot(vN3, normalize(cameraPosition - vW))); if (rim < (fine * .75 + lumps * .35 - .22) * .62) discard; }
        c = g * hue * (.55 + .55 * lumps + .45 * fine); c = mix(c, vec3(.46, .17, .27) * (.6 + .7 * fine), pink * smoothstep(.42, .62, lumps + open * .25 - .1)); if (vLeaf < .45) open = .85;`}
        c *= mix(.30, 1.12, open); }
      c *= mix(1., .7, uWet); diffuseColor.rgb = c;`,
    photo: near ? 'if (vLeaf < .1) { vec3 T = normalize(vec3(vN3.z, 0., -vN3.x) + 1e-5); diffuseColor.rgb *= 1.25 * photo(vec2(vUvT.x * 2., vW.y / 1.1), 10., (1. - smoothstep(60., 160., dist)) * (uKind == 2. ? .35 : 1.), 1.1, T, vec3(0., 1., 0.)); }' : undefined,
    rough: 'roughnessFactor = vLeaf > .25 ? mix(.92, .74, uWet) : mix(.95, .7, uWet);',
    // both faces of a spray are lit as the crown they belong to
    normal: near ? 'if (vLeaf > .25) normal = normalize(vNormal);' : undefined,
    emissive: 'if (vLeaf > .25) totalEmissiveRadiance += diffuseColor.rgb * uNight * vec3(.30, .20, .09) * (1. - vH * .5);',
  });
  const base = mat.onBeforeCompile;
  return (k: number) => {
    const m = mat.clone(), kind = { value: k === 4 ? 0 : k }; m.userData = { patch: mat.userData.patch };
    m.onBeforeCompile = (s, r) => { base.call(m, s, r); Object.assign(s.uniforms, LEAVES, { uKind: kind }); s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', THIN) };
    m.customProgramCacheKey = mat.customProgramCacheKey; return m;
  };
};
export const leafyMaterial = material(true), crownMaterial = material(false);

/** Draws nothing, yet casts a shadow: stands in for trees whose single leaves no longer show in their shade. */
export const shadeOnly = new THREE.ShaderMaterial({ vertexShader: 'void main() { gl_Position = vec4(2., 2., 2., 1.); }', fragmentShader: 'void main() { discard; }' });

/** shadows of the leaves, not of the square cards they are painted on */
export const leafShade = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
leafShade.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, LEAVES);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLeaf; varying float vLeaf; varying vec2 vUvT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeaf = aLeaf; vUvT = uv;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uLeafT; varying float vLeaf; varying vec2 vUvT;').replace('#include <map_fragment>', '#include <map_fragment>\nif (vLeaf > .25 && texture2D(uLeafT, vUvT).a < .42) discard;');
};
leafShade.customProgramCacheKey = () => 'leafShade2';

