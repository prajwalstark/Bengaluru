import * as THREE from 'three';
import type { BuiltMesh, MarksBuilt } from '../workers/meshBuilder';

export function toGeometry(m: BuiltMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 4, true));
  if (m.aUv) g.setAttribute('aUv', new THREE.BufferAttribute(m.aUv, 3));
  if (m.aData) g.setAttribute('aData', new THREE.BufferAttribute(m.aData, 4));
  if (m.aInfo) g.setAttribute('aInfo', new THREE.BufferAttribute(m.aInfo, 2));
  if (m.aMat) g.setAttribute('aMat', new THREE.BufferAttribute(m.aMat, 1));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}
export function marksGeometry(m: MarksBuilt) {
  const g = new THREE.BufferGeometry(), n = new Float32Array(m.position.length);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.setAttribute('aR', new THREE.BufferAttribute(m.aR, 4));
  g.setAttribute('aK', new THREE.BufferAttribute(m.aK, 1));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}
