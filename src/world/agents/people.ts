import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchStandard } from '../materials';

/** aLimb: x = part (0 torso, 1 skin, 2 legs, 3 hair, 4 accent), y = swing sign, z = pivot height */
function limb(g: THREE.BufferGeometry, part: number, swing = 0, pivot = 0) {
  const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([part, swing, pivot], i * 3);
  q.setAttribute('aLimb', new THREE.BufferAttribute(a, 3)); q.deleteAttribute('uv'); return q;
}
const cap = (r: number, h: number, x: number, y: number, z: number, sx = 1, seg = 7) => new THREE.CapsuleGeometry(r, h, 2, seg).scale(sx, 1, 1).translate(x, y, z);
function body(female: boolean) {
  const o = [limb(cap(0.13, 0.36, 0, 1.2, 0, 1.35), 0), limb(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 6).translate(0, 1.5, 0), 1), limb(new THREE.SphereGeometry(0.11, 9, 7).scale(0.92, 1.15, 1).translate(0, 1.62, 0.01), 1), limb(new THREE.SphereGeometry(0.118, 9, 6, 0, 6.3, 0, 1.75).scale(0.96, 1.1, 1.02).rotateX(-0.35).translate(0, 1.645, -0.015), 3)];
  for (const x of [-1, 1]) {
    o.push(limb(cap(0.045, 0.24, x * 0.215, 1.27, 0), 0, x, 1.42), limb(cap(0.036, 0.24, x * 0.225, 1.0, 0.03), 1, x, 1.42));
    if (!female) o.push(limb(cap(0.072, 0.32, x * 0.09, 0.72, 0), 2, -x, 0.92), limb(cap(0.055, 0.32, x * 0.09, 0.32, 0), 2, -x * 1.35, 0.92)); else o.push(limb(cap(0.045, 0.1, x * 0.08, 0.14, 0), 1, -x * 0.7, 0.92));
    o.push(limb(new THREE.BoxGeometry(0.09, 0.07, 0.24).translate(x * 0.09, 0.05, 0.05), 3, -x * (female ? 0.7 : 1.35), 0.92));
  }
  // saree drape or long kurta falls from the waist, with the pallu over the shoulder
  if (female) o.push(limb(new THREE.CylinderGeometry(0.17, 0.25, 0.86, 10, 3, true).scale(1, 1, 0.82).translate(0, 0.6, 0), 4), limb(new THREE.BoxGeometry(0.16, 0.75, 0.04).rotateZ(0.42).translate(0.02, 1.2, 0.15), 4), limb(new THREE.BoxGeometry(0.17, 0.8, 0.03).translate(-0.13, 1.05, -0.17), 4), limb(new THREE.SphereGeometry(0.07, 7, 6).translate(0, 1.6, -0.12), 3));
  return mergeGeometries(o)!;
}
export const PEOPLE = [body(false), body(true)];
/** iAnim: phase, stride 0..1, tone seed */
export const peopleMaterial = patchStandard(new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), 'people', {
  vertexHead: 'attribute vec3 aLimb; attribute vec3 iAnim; varying float vP, vSeed; varying float vY;',
  vertexMain: `vP = aLimb.x; vSeed = iAnim.z; vY = position.y; float an = sin(iAnim.x) * .52 * iAnim.y * aLimb.y, cs = cos(an), sn = sin(an); vec2 q = vec2(transformed.y - aLimb.z, transformed.z);
    if (abs(aLimb.y) > .01) { transformed.y = aLimb.z + q.x * cs - q.y * sn; transformed.z = q.x * sn + q.y * cs; } else if (aLimb.x == 4. && position.y < 1.) transformed.z += sin(iAnim.x) * .06 * iAnim.y * (1. - position.y);
    transformed.y += abs(cos(iAnim.x)) * .03 * iAnim.y;`,
  fragHead: 'varying float vP, vSeed, vY; vec3 hue(float h){ return clamp(abs(mod(h * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.); }',
  color: `float P1 = floor(vP + .5), sd = floor(vSeed * 4096. + .5) / 4096.; float s1 = fract(sd * 17.3), s2 = fract(sd * 53.7), s3 = fract(sd * 91.1); vec3 c;
    if (P1 == 1.) c = mix(vec3(.10, .05, .030), vec3(.32, .185, .115), s1); else if (P1 == 3.) c = vY < .3 ? vec3(.06, .045, .035) : vec3(.012, .010, .010);
    else if (P1 == 2.) c = s2 < .5 ? vec3(.03, .045, .09) : s2 < .75 ? vec3(.05) : vec3(.22, .19, .14); else if (P1 == 4.) c = mix(hue(s2), vec3(.5), .15) * mix(.22, .5, s3); else c = s3 < .3 ? vec3(.62, .62, .60) : mix(hue(s1), vec3(.5), .35) * mix(.15, .5, s3);
    if (P1 == 4. && vY < .26) c = mix(c, vec3(.55, .38, .08), .8); diffuseColor.rgb = c * mix(1., .75, uWet);`,
  emissive: 'totalEmissiveRadiance += diffuseColor.rgb * uNight * vec3(.10, .075, .045);',
});
