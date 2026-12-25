import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchStandard } from '../materials';
import { LAYER } from '../photo';

const WORLD_VARYINGS = { vertexHead: 'varying vec3 vW; varying vec3 vWN;', vertexMain: 'vW = (modelMatrix * vec4(position, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * normal);' };
const WF = 'varying vec3 vW; varying vec3 vWN; float kR, kM; vec3 kG; float br(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }';
/** world-space facade coordinates: metres along the wall and height */
const WALL_UV = 'vec3 an = abs(vWN); float wu = abs(vWN.y) > .7 ? vW.x : dot(vW.xz, normalize(vec2(-vWN.z, vWN.x) + 1e-5)), wv = abs(vWN.y) > .7 ? vW.z : vW.y; float dist = length(vW - cameraPosition), aw = max(fwidth(wu), .01), av = max(fwidth(wv), .01); kR = .8; kM = 0.; kG = vec3(0.);';
/** photograph, repeat in metres, strength and relief for the landmark surfaces that are stone, plaster or concrete */
const STONE: Record<string, [number, number, number, number]> = { sandstone: [LAYER.concrete, 2.2, 0.55, 0.45], plaster: [LAYER.plaster, 3, 0.9, 0.4], marble: [LAYER.plaster, 2, 0.5, 0.25], concrete: [LAYER.board, 2.4, 1, 0.6], roofDeck: [LAYER.concrete, 2.6, 0.8, 0.5], rock: [LAYER.earth, 2.4, 0.8, 1], paving: [LAYER.concrete, 2.3, 0.6, 0.4], hotel: [LAYER.plaster, 3, 0.7, 0.3], tile: [LAYER.concrete, 1.4, 0.5, 0.4], helipad: [LAYER.asphalt, 3, 0.8, 0.4], redRoof: [LAYER.concrete, 2.6, 0.5, 0.4], green: [LAYER.grass, 1.6, 0.9, 0.8] };
const photoOf = (key: string) => { const s = STONE[key]; return s && `float near = 1. - smoothstep(60., 180., dist); if (near > .01) { bool lie = abs(vWN.y) > .7; vec3 T = lie ? vec3(1., 0., 0.) : normalize(vec3(-vWN.z, 0., vWN.x) + 1e-5), B = lie ? vec3(0., 0., 1.) : vec3(0., 1., 0.); diffuseColor.rgb *= photo(vec2(wu, wv) / ${s[1].toFixed(2)}, ${s[0].toFixed(1)}, near * ${s[2].toFixed(2)} * smoothstep(.2, .5, kR), ${s[3].toFixed(2)}, T, B); }` };
const surf = (key: string, color: string, p: THREE.MeshStandardMaterialParameters = {}) =>
  patchStandard(new THREE.MeshStandardMaterial(p), `lm-${key}`, { ...WORLD_VARYINGS, fragHead: WF, color: `${WALL_UV}\n vec3 c;\n${color}\n c *= mix(1., .7, uWet * .6); diffuseColor.rgb = c;`, rough: 'roughnessFactor = kR;', emissive: 'metalnessFactor = kM; totalEmissiveRadiance += kG;', photo: photoOf(key) });

const curtain = (tint: string, mull: string, floorH: number, bay: number) => `
  float bi = floor(wu / ${bay.toFixed(2)}), fi = floor(wv / ${floorH.toFixed(2)}), fu = fract(wu / ${bay.toFixed(2)}) * ${bay.toFixed(2)}, fv = fract(wv / ${floorH.toFixed(2)}) * ${floorH.toFixed(2)};
  float m = 1. - br(fu, .05, ${(bay - 0.05).toFixed(2)}, aw), s = 1. - br(fv, .5, ${(floorH - 0.08).toFixed(2)}, av); float fade = 1. - smoothstep(.4, 1.4, aw);
  float r = h21(vec2(bi, fi)); c = mix(${tint} * (.8 + .5 * r), ${mull}, max(m * fade * .8, s * .75)); kR = mix(.06, .5, max(m * fade, s)); kM = .5 * (1. - s);
  float lit = step(1. - uNight * .4, h21(vec2(floor(bi / 3.), fi) + 5.)) * uNight; kG = mix(vec3(1., .78, .5), vec3(.8, .9, 1.), step(.5, r)) * lit * (1. - s) * (1. - m * .7) * .6;`;

export const K = {
  sandstone: surf('sandstone', 'vec2 t = vec2(wu / 1.2, wv / .8); float j = 1. - br(fract(t.x), .015, .985, aw / 1.2) * br(fract(t.y), .02, .98, av / .8); c = mix(vec3(.46, .36, .245), vec3(.55, .45, .325), h21(floor(t))) * (.85 + .25 * fbm(vec2(wu, wv) * .6)); c *= 1. - .25 * j * (1. - smoothstep(20., 90., dist)); kG = c * vec3(1., .78, .5) * uNight * .16;'),
  plaster: surf('plaster', 'c = vec3(.66, .64, .59) * (.82 + .25 * fbm(vec2(wu, wv) * .5)); kG = c * vec3(1., .84, .6) * uNight * .10;'),
  marble: surf('marble', 'float t = fract(wv / 1.1); c = vec3(.70, .67, .60) * (.86 + .2 * fbm(vec2(wu, wv) * 1.2)); c *= 1. - .28 * smoothstep(.86, .95, t) * (1. - smoothstep(80., 260., dist)); float n = br(fract(wu / .9), .22, .78, aw) * br(t, .15, .7, av); c = mix(c, c * .72, n * .5 * (1. - smoothstep(50., 160., dist)) * step(an.y, .5)); kG = vec3(1., .78, .45) * c * uNight * .5;'),
  glass: surf('glass', curtain('vec3(.045, .085, .12)', 'vec3(.40, .41, .42)', 4, 1.5)),
  glassGreen: surf('glassGreen', curtain('mix(vec3(.010, .055, .038), vec3(.022, .115, .078), h21(vec2(floor(bi / 5.), fi) + 3.))', 'vec3(.10, .17, .135)', 3.9, 1.35)),
  glassStation: surf('glassStation', curtain('vec3(.05, .10, .10)', 'vec3(.5, .49, .46)', 3.9, 1.35)),
  redRoof: surf('redRoof', 'c = vec3(.40, .07, .055) * (.75 + .4 * fbm(vW.xz * .7)); kR = mix(.8, .3, uWet);'),
  hotel: surf('hotel', 'float bi = floor(wu / 3.9), fi = floor(wv / 3.3), fu = fract(wu / 3.9) * 3.9, fv = fract(wv / 3.3) * 3.3, w = br(fu, .7, 3.2, aw) * br(fv, .7, 2.75, av); c = mix(vec3(.60, .54, .45) * (.88 + .2 * fbm(vec2(wu, wv) * .4)), vec3(.03, .045, .06), w); kR = mix(.8, .1, w); kG = vec3(1., .72, .42) * w * step(1. - uNight * .5, h21(vec2(bi, fi))) * uNight * .55;'),
  concrete: surf('concrete', 'c = vec3(.36, .355, .34) * (.75 + .4 * fbm(vec2(wu, wv) * .7)); float st = smoothstep(.5, .75, vn(vec2(wu * 2., wv * .15))); c *= 1. - .25 * st;'),
  steel: surf('steel', 'c = vec3(.42, .44, .46); kR = .38; kM = .7;'),
  roofMetal: surf('roofMetal', 'float f = abs(fract((vW.x + vW.z) * 1.3) - .5) * 2.; c = vec3(.50, .53, .55) * (.8 + .2 * f * (1. - smoothstep(30., 120., dist))); kR = .42; kM = .45;'),
  roofDeck: surf('roofDeck', 'c = vec3(.30, .295, .28) * (.7 + .5 * fbm(vW.xz * .5)); kR = mix(.9, .35, uWet);'),
  gold: surf('gold', 'c = vec3(.85, .56, .15); kR = .24; kM = .92; kG = vec3(.9, .5, .1) * uNight * .22;'),
  tile: surf('tile', 'float r = fract(wv * 3.2 + vW.y * 4.); c = mix(vec3(.33, .125, .07), vec3(.42, .18, .10), h11(floor(wu * 4.))) * (.7 + .4 * r); kR = .75;'),
  rock: surf('rock', 'c = mix(vec3(.20, .165, .135), vec3(.36, .31, .26), fbm(vec2(wu, wv) * .5)) * (.6 + .7 * fbm(vec2(wu, vW.y) * 2.3)); kR = .95;'),
  paving: surf('paving', 'vec2 t = vW.xz / 1.5; float j = 1. - br(fract(t.x), .02, .98, .03) * br(fract(t.y), .02, .98, .03); c = mix(vec3(.38, .33, .27), vec3(.46, .41, .35), h21(floor(t))) * (.8 + .25 * fbm(vW.xz)); c *= 1. - .35 * j * (1. - smoothstep(15., 60., dist)); kR = mix(.75, .18, uWet);'),
  mallFloor: surf('mallFloor', 'vec2 t = vW.xz / 1.2; float ck = mod(floor(t.x) + floor(t.y), 2.); c = mix(vec3(.40, .36, .30), vec3(.33, .285, .23), ck); kR = .14; kG = c * .16;'),
  mallWall: surf('mallWall', 'c = vec3(.50, .47, .43); kG = c * .16;'),
  shop: surf('shop', `float sw = 6., si = floor(wu / sw), su = fract(wu / sw) * sw, fy = fract((wv - 0.) / 6.) * 6., r = h11(si * 3.7 + floor(wv / 6.) * 1.9);
    float gl = br(su, .2, 5.8, aw) * br(fy, .1, 3.3, av), dep = clamp(fy / 3.3, 0., 1.); vec3 room = mix(vec3(.34, .27, .19), vec3(.30, .31, .33), step(.55, r)) * (.35 + .75 * dep);
    vec2 sh = vec2(floor(su * 2.6), floor(fy * 2.2)); float it = h21(sh + si * 7.), shelf = br(fract(fy * 2.2), .12, .8, av * 2.2) * br(fract(su * 2.6), .1, .9, aw * 2.6) * step(fy, 2.3) * step(.35, it) * step(.5, abs(su - 3.));
    vec3 good = mix(vec3(.5, .45, .38), mix(vec3(.32, .10, .09), vec3(.10, .17, .28), step(.7, it)), step(.55, it)); room = mix(room, good * (.5 + .5 * dep), shelf * .8);
    vec3 sg = r < .3 ? vec3(.02) : r < .55 ? vec3(.30, .27, .22) : r < .75 ? vec3(.25, .03, .03) : vec3(.03, .09, .16); float bd = br(su, .2, 5.8, aw) * br(fy, 3.5, 4.4, av), gy = br(su, 1.6, 4.4, aw) * br(fy, 3.78, 4.12, av) * step(.3, h11(floor(wu * 4.5) + si));
    c = mix(vec3(.46, .44, .41), room, gl); c = mix(c, mix(sg, vec3(.85, .82, .74), gy), bd); kR = mix(.6, .08, gl); kG = c * mix(.12, .5, max(gl, bd));`),
  red: surf('red', 'c = vec3(.46, .035, .03) * (.9 + .15 * fbm(vec2(wu, wv))); kR = .35; kG = c * uNight * .35;'),
  white: surf('white', 'c = vec3(.70, .70, .69) * (.9 + .12 * fbm(vec2(wu, wv) * .5)); kR = .45; kG = c * uNight * .05;'),
  yellow: surf('yellow', 'c = vec3(.72, .56, .16) * (.85 + .2 * fbm(vW.xz)); kR = .6;'),
  helipad: surf('helipad', 'c = vec3(.07, .27, .16) * (.7 + .5 * fbm(vW.xz * .6)); kR = mix(.75, .3, uWet);'),
  orange: surf('orange', 'c = mix(vec3(.62, .22, .05), vec3(.70, .30, .09), fbm(vec2(wu, wv) * 1.4)); kR = .6; kG = c * uNight * .25;'),
  skin: surf('skin', 'c = vec3(.05, .06, .065); kR = .3;'),
  wood: surf('wood', 'c = mix(vec3(.22, .12, .06), vec3(.30, .17, .09), vn(vec2(wu * 8., wv))); kR = .7;'),
  green: surf('green', 'c = mix(vec3(.04, .09, .02), vec3(.10, .17, .05), fbm(vW.xz * 2. + vW.y)); kR = .95;'),
  glassClear: new THREE.MeshStandardMaterial({ color: 0x9fc4cf, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide }),
  lightPanel: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d8, emissiveIntensity: 1.5 }),
} satisfies Record<string, THREE.Material>;
export type Mat = keyof typeof K;

export type P2 = [number, number];
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();

/** Small modelling kit: primitives are merged per material, so a landmark costs a handful of draw calls. */
export class Kit {
  parts = new Map<Mat, THREE.BufferGeometry[]>();
  signs: THREE.Mesh[] = [];
  /** meshes that people and vehicles bump into; decoration opts out */
  soft = new Set<Mat>(['glassClear', 'lightPanel', 'green']);

  add(m: Mat, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    let n = g.index ? g.toNonIndexed() : g;
    n.applyMatrix4(m4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
    if (!n.attributes.normal) n.computeVertexNormals();
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
    (this.parts.get(m) ?? this.parts.set(m, []).get(m)!).push(n);
    return this;
  }
  /** box standing on y */
  box(m: Mat, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0) { return this.add(m, new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, ry) }
  cyl(m: Mat, x: number, y: number, z: number, r0: number, r1: number, h: number, seg = 16) { return this.add(m, new THREE.CylinderGeometry(r1, r0, h, seg), x, y + h / 2, z) }
  dome(m: Mat, x: number, y: number, z: number, r: number, squash = 1, seg = 20) { const g = new THREE.SphereGeometry(r, seg, seg >> 1, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1, squash, 1); return this.add(m, g, x, y, z) }
  /** vertical walls around a footprint ring, skipping door gaps given as [edge, from, to, height] */
  walls(m: Mat, ring: P2[], y0: number, y1: number, doors: [number, number, number, number][] = [], twoSided = false, inward = false) {
    const pos: number[] = [], sgn = signed(ring) > 0 !== inward ? 1 : -1;
    const quad = (a: P2, b: P2, lo: number, hi: number) => {
      const [p, s] = sgn > 0 ? [a, b] : [b, a];
      const f = [p[0], lo, p[1], s[0], hi, s[1], s[0], lo, s[1], p[0], lo, p[1], p[0], hi, p[1], s[0], hi, s[1]];
      pos.push(...f);
      if (twoSided) for (let i = 15; i >= 0; i -= 3) pos.push(f[i], f[i + 1], f[i + 2]);
    };
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), at = (d: number): P2 => [a[0] + ((b[0] - a[0]) * d) / L, a[1] + ((b[1] - a[1]) * d) / L];
      let d = 0;
      for (const [, f, t, h] of doors.filter((x) => x[0] === i).sort((x, y) => x[1] - y[1])) { if (f > d) quad(at(d), at(f), y0, y1); quad(at(f), at(t), y0 + h, y1); d = t }
      if (d < L) quad(at(d), b, y0, y1);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    return this.add(m, g);
  }
  wallsIn(m: Mat, ring: P2[], y0: number, y1: number, doors: [number, number, number, number][] = []) { return this.walls(m, ring, y0, y1, doors, false, true) }
  slab(m: Mat, ring: P2[], y: number, holes: P2[][] = [], down = false) {
    const c = ring.map((p) => new THREE.Vector2(p[0], p[1])), h = holes.map((r) => r.map((p) => new THREE.Vector2(p[0], p[1])));
    const t = THREE.ShapeUtils.triangulateShape(c, h), all = [c, ...h].flat(), pos: number[] = [];
    for (const f of t) {
      const [a, b, d] = f.map((i) => all[i]), cr = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
      for (const v of cr < 0 !== down ? [a, b, d] : [a, d, b]) pos.push(v.x, y, v.y);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    return this.add(m, g);
  }
  extrude(m: Mat, ring: P2[], y0: number, y1: number, roof: Mat = 'roofDeck') { this.walls(m, ring, y0, y1); return this.slab(roof, ring, y1) }
  /** half-cylinder vault along x or z */
  vault(m: Mat, x: number, y: number, z: number, r: number, len: number, ry: number, squash = 1) {
    const g = new THREE.CylinderGeometry(r, r, len, 20, 1, false, 0, Math.PI); g.rotateZ(Math.PI / 2); g.scale(1, squash, 1);
    return this.add(m, g, x, y, z, ry);
  }
  /** thin arched rib with the same radius convention as vault */
  arch(m: Mat, x: number, y: number, z: number, r: number, t: number, ry: number, squash = 1) { const g = new THREE.TorusGeometry(r, t, 5, 24, Math.PI); g.scale(1, squash, 1); return this.add(m, g, x, y, z, ry + Math.PI / 2) }
  sign(text: string, x: number, y: number, z: number, h: number, ry: number, color = '#ffffff', bg: string | null = null, font = '700 100px Georgia, serif') {
    const c = document.createElement('canvas'), g = c.getContext('2d')!; g.font = font;
    const w = Math.ceil(g.measureText(text).width) + 50; c.width = w; c.height = 140; g.font = font;
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, 140) }
    g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 25, 74);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map: t, transparent: !bg, alphaTest: bg ? 0 : 0.3, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25, roughness: 0.6 });
    const s = new THREE.Mesh(new THREE.PlaneGeometry((h * w) / 140, h), mat); s.position.set(x, y, z); s.rotation.y = ry; s.userData.sign = true;
    this.signs.push(s); return this;
  }
  /** lettering set one character at a time along a curved wall, centred on it */
  signAlong(text: string, line: number[][], out: number, y: number, h: number, color: string, font: string, north = false) {
    const L = line[line.length - 1][0] >= line[0][0] !== north ? line : [...line].reverse(), seg = L.slice(1).map((p, i) => Math.hypot(p[0] - L[i][0], p[1] - L[i][1])), total = seg.reduce((a, b) => a + b, 0), g = document.createElement('canvas').getContext('2d')!; g.font = font;
    const w = [...text].map((c) => ((g.measureText(c).width + 9) * h) / 140); let s = (total - w.reduce((a, b) => a + b, 0)) / 2;
    [...text].forEach((c, n) => { let q = s + w[n] / 2, i = 0; s += w[n]; while (i < seg.length - 1 && q > seg[i]) q -= seg[i++]; if (c === ' ') return; const dx = (L[i + 1][0] - L[i][0]) / seg[i], dz = (L[i + 1][1] - L[i][1]) / seg[i]; this.sign(c, L[i][0] + dx * q - dz * out, y, L[i][1] + dz * q + dx * out, h, Math.atan2(-dz, dx), color, null, font) });
    return this;
  }
  build(name: string) {
    const g = new THREE.Group(); g.name = name;
    for (const [m, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list, false)!, K[m]);
      mesh.castShadow = m !== 'glassClear'; mesh.receiveShadow = true; mesh.userData = { landmark: name, solid: !this.soft.has(m) };
      if (m === 'glassClear') mesh.renderOrder = 3;
      g.add(mesh);
    }
    for (const s of this.signs) { s.userData.landmark = name; g.add(s) }
    return g;
  }
}
const signed = (r: P2[]) => r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]; return s + a[0] * b[1] - b[0] * a[1] }, 0);
/** shrink a ring towards its centroid by roughly d metres */
export function inset(r: P2[], d: number): P2[] {
  const s = Math.sign(signed(r)), n = r.length;
  return r.map((p, i) => {
    const a = r[(i + n - 1) % n], b = r[(i + 1) % n];
    const e0 = norm(p[0] - a[0], p[1] - a[1]), e1 = norm(b[0] - p[0], b[1] - p[1]);
    const nx = -(e0[1] + e1[1]) * s, nz = (e0[0] + e1[0]) * s, l = nx * nx + nz * nz || 1, k = Math.min((2 * d) / l, d * 1.6);
    return [p[0] + nx * k, p[1] + nz * k];
  });
}
const norm = (x: number, z: number): P2 => { const l = Math.hypot(x, z) || 1; return [x / l, z / l] };
