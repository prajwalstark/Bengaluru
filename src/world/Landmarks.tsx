import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { MetroSimulation } from '../simulation/MetroSimulation';
import { gtworld, guruvayur, iskcon, orion, sheraton, veeranjaneya, wtc } from './landmarks/models';
import { metroStructures } from './landmarks/metro';

let sim: MetroSimulation | undefined;
export const metroSim = () => (sim ??= new MetroSimulation());
export const landmarkGroup = new THREE.Group();

export function buildLandmarks() {
  if (landmarkGroup.children.length) return landmarkGroup;
  for (const f of [orion, wtc, sheraton, iskcon, gtworld, guruvayur, veeranjaneya]) landmarkGroup.add(f());
  landmarkGroup.add(metroStructures(metroSim()));
  return landmarkGroup;
}
export function Landmarks() {
  const g = useMemo(buildLandmarks, []);
  useEffect(() => { g.updateMatrixWorld(true) }, [g]);
  return <primitive object={g} />;
}
