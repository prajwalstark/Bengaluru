import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { MetroSimulation } from '../simulation/MetroSimulation';
import { QUALITY } from '../performance/LODManager';
import { useWorld } from '../state/worldStore';
import { addSystem, engine } from './engine';
import { gtworld } from './landmarks/gtworld';
import { K } from './landmarks/kit';
import { iskcon } from './landmarks/iskcon';
import { guruvayur, veeranjaneya } from './landmarks/models';
import { boats, orion } from './landmarks/orion';
import { sheraton, wtc } from './landmarks/wtc';
import { world } from './WorldData';
import { metroStructures } from './landmarks/metro';

let sim: MetroSimulation | undefined;
export const metroSim = () => (sim ??= new MetroSimulation());
export const landmarkGroup = new THREE.Group();

const parts: THREE.Mesh[] = [];
/** carving, railings and glazing bars are drawn only near the camera, and cast shadows only right next to it */
export function updateLandmarks() {
  const Q = QUALITY[useWorld.getState().quality], p = engine.camera.position;
  for (const g of landmarkGroup.children) if (g.userData.box) g.userData.near = (g.userData.box as THREE.Box3).distanceToPoint(p);
  for (const m of parts) { const d = m.parent!.userData.near as number; m.visible = d < Q.landmarkFine; if (m.material !== K.glassClear && m.material !== K.glassFront) m.castShadow = d < Q.landmarkFine * 0.3 }
}

export function buildLandmarks() {
  if (landmarkGroup.children.length) return landmarkGroup;
  for (const f of [orion, wtc, sheraton, iskcon, gtworld, guruvayur, veeranjaneya]) landmarkGroup.add(f());
  landmarkGroup.add(metroStructures(metroSim())); const b = boats((x, z) => world.h(x, z)); if (b) landmarkGroup.add(b);
  for (const g of landmarkGroup.children) { const box = new THREE.Box3(); g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || !m.userData.fine) return; m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox!); parts.push(m) }); if (!box.isEmpty()) g.userData.box = box }
  return landmarkGroup;
}
export function Landmarks() {
  const g = useMemo(buildLandmarks, []);
  useEffect(() => { g.updateMatrixWorld(true); return addSystem(60, updateLandmarks) }, [g]);
  return <primitive object={g} />;
}
