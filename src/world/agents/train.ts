import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchStandard } from '../materials';
import { CAR } from '../../simulation/MetroSimulation';

/** one 2.9 m wide metro car; livery band comes from the instance colour, markings from the shader */
export function trainCar() {
  const s = new THREE.Shape(), w = 1.44, h = 3.6; s.moveTo(-w + 0.1, 0.75); s.lineTo(w - 0.1, 0.75); s.quadraticCurveTo(w, 0.8, w, 1); s.lineTo(w - 0.04, h - 0.6); s.quadraticCurveTo(w - 0.15, h, w - 0.75, h); s.lineTo(-w + 0.75, h); s.quadraticCurveTo(-w + 0.15, h, -w + 0.04, h - 0.6); s.lineTo(-w, 1); s.quadraticCurveTo(-w, 0.8, -w + 0.1, 0.75);
  const body = new THREE.ExtrudeGeometry(s, { depth: CAR - 0.7, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -(CAR - 0.7) / 2), parts: THREE.BufferGeometry[] = [body];
  for (const z of [-6.8, 6.8]) parts.push(new THREE.BoxGeometry(2.2, 0.6, 3.2).translate(0, 0.45, z).toNonIndexed()); parts.push(new THREE.BoxGeometry(1.7, 0.35, 6).translate(0, h + 0.12, 0).toNonIndexed());
  return mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); return g }))!;
}
export const trainMaterial = patchStandard(new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.35 }), 'train', {
  vertexHead: 'attribute float iEnd; varying vec3 vL; varying vec3 vN2; varying float vE;', vertexMain: 'vL = position; vN2 = normal; vE = iEnd;',
  fragHead: 'varying vec3 vL; varying vec3 vN2; varying float vE; float tR; vec3 tG;',
  color: `vec3 c = vec3(.58, .60, .61); tR = .3; tG = vec3(0.); vec3 band = diffuseColor.rgb; float y = vL.y, z = vL.z;
    if (abs(vN2.x) > .6) { if (y > 1. && y < 1.35) c = band; if (y > 3.0) c = band; float win = step(1.75, y) * step(y, 2.75), dz = abs(mod(z + 2.6, 5.2) - 2.6), door = step(dz, .72); float g = win * (1. - step(.68, dz) * step(dz, .8)) * step(abs(z), 9.8); g *= 1. - step(abs(dz), .03); if (door > .5) c = mix(c, band * 1.1, step(y, 1.7)); if (g > .5) { c = vec3(.02, .028, .034); tR = .08; tG = vec3(1., .93, .80) * (.12 + uNight * .95); } }
    else if (abs(vN2.z) > .6 && y > .8) { float front = step(.5, vE * sign(vN2.z)); c = band * .9; if (y > 1.7 && y < 3.1 && abs(vL.x) < 1.15) { c = vec3(.012, .016, .02); tR = .06; } if (front > .5 && y > 1.1 && y < 1.35 && abs(abs(vL.x) - .95) < .22) tG = vec3(1., .96, .88) * (1. + uNight * 5.); if (vE * vN2.z < -.5 && y > 1.1 && y < 1.3 && abs(abs(vL.x) - .95) < .2) tG = vec3(1., .05, .03) * 1.5; }
    if (y < .76) c = vec3(.05); diffuseColor.rgb = c;`,
  rough: 'roughnessFactor = tR;', emissive: 'totalEmissiveRadiance += tG;',
});
