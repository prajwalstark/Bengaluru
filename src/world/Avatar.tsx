import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { rig } from '../controllers/CameraController';
import { walk } from '../controllers/WalkController';
import { PEOPLE, peopleMaterial, peopleShadow } from './agents/people';
import { addSystem, clock } from './engine';

/** the visitor's own figure, shown in third person */
export function Avatar() {
  const m = useMemo(() => { const g = PEOPLE[0].clone(); g.setAttribute('iAnim', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0.31, 0]), 4)); const i = new THREE.InstancedMesh(g, peopleMaterial, 1); i.setMatrixAt(0, new THREE.Matrix4()); i.castShadow = i.receiveShadow = true; i.customDepthMaterial = peopleShadow; i.frustumCulled = false; i.visible = false; return i }, []);
  useEffect(() => addSystem(85, () => {
    m.visible = rig.mode === 'walk' && walk.third && rig.pose.pos.distanceTo(walk.pos) > 1.1; if (!m.visible) return; m.position.copy(walk.pos); m.rotation.y = walk.bodyYaw; const a = m.geometry.attributes.iAnim as THREE.BufferAttribute; a.setXYZW(0, walk.phase, walk.stride, 0.31, clock.t); a.needsUpdate = true;
  }), [m]);
  return <primitive object={m} />;
}
