import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry } from '../utils/math';
import { patchStandard } from '../world/materials';

/** The tree models of the Blender film. Its script translates these exact shaders, so they stay as they were when the film was lit; the app draws src/world/trees.ts. */

/** four growth habits, unit height: broad rain tree, round mango/neem, coconut palm, slim ashoka */
const HABIT = [{ r: 0.52, y: 0.7, sy: 0.27, trunk: 0.032 }, { r: 0.36, y: 0.64, sy: 0.33, trunk: 0.026 }, { r: 0.3, y: 0.92, sy: 0.12, trunk: 0.014 }, { r: 0.17, y: 0.56, sy: 0.42, trunk: 0.016 }];

function tag(g: THREE.BufferGeometry, leaf: number) {
  const n = g.attributes.position.count; g.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(n).fill(leaf), 1));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g.index ? g.toNonIndexed() : g;
}
function blob(h: (typeof HABIT)[0], detail: number, seed: number) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), nrm = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const w = 0.82 + 0.3 * Math.sin(v.x * 5.1 + seed) * Math.sin(v.y * 4.3 + seed * 2) * Math.sin(v.z * 4.7);
    v.toArray(nrm, i * 3); p.setXYZ(i, v.x * w * h.r, h.y + v.y * w * h.sy, v.z * w * h.r);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return tag(g, 0.5);
}
function trunk(h: (typeof HABIT)[0], seg: number) { const t = new THREE.CylinderGeometry(h.trunk * 0.6, h.trunk, h.y, seg, 1, true); t.translate(0, h.y / 2, 0); return tag(t, 0) }

function nearTree(k: number) {
  const h = HABIT[k], rnd = mulberry(k * 91 + 5), parts = [trunk(h, 7)], up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), e = new THREE.Euler();
  if (k === 2) {
    // palm: drooping fronds, two bent quads each
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * 6.283 + rnd() * 0.3, lift = rnd() * 0.12 - 0.02, L = 0.34, w = 0.055, c = Math.cos(a), s = Math.sin(a), P = [[0, 0.93], [L * 0.55, 0.97 + lift], [L, 0.84 + lift]], pos: number[] = [], uv: number[] = [];
      for (let j = 0; j < 2; j++) { const [r0, y0] = P[j], [r1, y1] = P[j + 1], v = (r: number, y: number, o: number) => [c * r - s * o, y, s * r + c * o]; pos.push(...v(r0, y0, -w), ...v(r1, y1, -w), ...v(r1, y1, w), ...v(r0, y0, -w), ...v(r1, y1, w), ...v(r0, y0, w)); uv.push(j / 2, 0, (j + 1) / 2, 0, (j + 1) / 2, 1, j / 2, 0, (j + 1) / 2, 1, j / 2, 1) }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); parts.push(tag(g, 2));
    }
    return mergeGeometries(parts)!;
  }
  for (let i = 0; i < 4; i++) { const a = i * 1.7 + rnd(), b = new THREE.CylinderGeometry(h.trunk * 0.18, h.trunk * 0.5, h.r * 1.1, 5, 1, true); b.translate(0, h.r * 0.55, 0); b.applyQuaternion(q.setFromEuler(e.set(0.75 + rnd() * 0.3, a, 0, 'YXZ'))); b.translate(0, h.y * 0.62, 0); parts.push(tag(b, 0)) }
  const n = k === 0 ? 78 : 62, c = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    // leaf sprays spread over the crown surface with a few inside
    const y = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996, r = Math.sqrt(1 - y * y), d = 0.72 + rnd() * 0.32; c.set(Math.cos(a) * r, y, Math.sin(a) * r);
    const size = (k === 3 ? 0.15 : 0.24) * (0.8 + rnd() * 0.5), g = new THREE.PlaneGeometry(size, size); g.applyQuaternion(q.setFromUnitVectors(up, c.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)).normalize())); g.applyQuaternion(q.setFromAxisAngle(c, rnd() * 6));
    g.translate(c.x * h.r * d, h.y + c.y * h.sy * d, c.z * h.r * d);
    const nn = g.attributes.normal as THREE.BufferAttribute; for (let j = 0; j < nn.count; j++) nn.setXYZ(j, c.x, c.y * 0.8 + 0.35, c.z);
    parts.push(tag(g, 1));
  }
  return mergeGeometries(parts)!;
}
function leafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!, r = mulberry(9);
  for (let i = 0; i < 330; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 112; g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(r() * 6.28); const v = 150 + r() * 105; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(0, 0, 11, 4.6, 0, 0, 7); g.fill(); g.restore() }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
const treeMat = (near: boolean) => patchStandard(new THREE.MeshStandardMaterial({ roughness: 0.95, side: near ? THREE.DoubleSide : THREE.FrontSide }), near ? 'treeN' : 'treeF', {
  vertexHead: 'uniform float uTime, uRain; attribute float aLeaf; varying float vLeaf, vTint, vH; varying vec2 vUvT; varying vec3 vW; varying vec3 vN3;',
  vertexMain: `vLeaf = aLeaf; vUvT = uv; vH = position.y; vN3 = mat3(modelMatrix) * mat3(instanceMatrix) * normal; vec3 org = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xyz; vTint = fract(sin(dot(org.xz, vec2(12.9, 78.2))) * 43758.5);
    float sw = sin(uTime * 1.3 + org.x * .05 + position.x * 9.) * .5 + sin(uTime * 2.9 + org.z * .09 + position.z * 13.) * .3; transformed.xz += sw * .012 * (1. + uRain) * position.y * step(.25, aLeaf); vW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;`,
  fragHead: `varying float vLeaf, vTint, vH; varying vec2 vUvT; varying vec3 vW; varying vec3 vN3; ${near ? 'uniform sampler2D uLeafT;' : ''}`,
  color: `vec3 c; if (vLeaf < .25) c = vec3(.10, .075, .052) * (.7 + .6 * vn(vW.xz * 9. + vW.y * 3.)); else {
      vec3 g0 = mix(vec3(.030, .062, .016), vec3(.075, .105, .026), vTint), g1 = mix(vec3(.085, .135, .035), vec3(.15, .165, .05), fract(vTint * 7.));
      float k = vn(vW.xz * 1.9 + vW.y * 2.3) * .6 + vn(vW.xz * 6. - vW.y * 5.) * .4; c = mix(g0, g1, k);
      ${near ? 'if (vLeaf < 1.5) { vec4 t = texture2D(uLeafT, vUvT); if (t.a < .42) discard; c *= .55 + .8 * t.r; } else if (abs(vUvT.y - .5) > .06 && abs(fract(vUvT.x * 16. + abs(vUvT.y - .5) * 2.) - .5) > .34) discard;' : 'c *= .62 + .5 * k;'} }
    c *= mix(1., .7, uWet); diffuseColor.rgb = c;`,
  photo: near ? 'if (vLeaf < .25) { vec3 T = normalize(vec3(vN3.z, 0., -vN3.x) + 1e-5); float d = length(vW - cameraPosition); diffuseColor.rgb *= 1.7 * photo(vec2(vUvT.x * 2., vW.y / 1.1), 10., 1. - smoothstep(60., 160., d), 1.1, T, vec3(0., 1., 0.)); }' : undefined,
  rough: 'roughnessFactor = mix(.95, .8, uWet);',
  emissive: 'if (vLeaf > .25) totalEmissiveRadiance += diffuseColor.rgb * uNight * vec3(.30, .20, .09) * (1. - vH * .5);',
}, near ? { uLeafT: { value: null } } : {});

export function filmTrees() {
  const leafy = treeMat(true), leaf = leafTexture().image as HTMLCanvasElement;
  return { leaf, leafy, plain: treeMat(false), near: HABIT.map((_, k) => nearTree(k)), mid: HABIT.map((h, k) => mergeGeometries([trunk(h, 5), blob(h, 2, k + 3)])!), far: HABIT.map((h, k) => mergeGeometries([trunk(h, 3), blob(h, 0, k)])!) };
}
