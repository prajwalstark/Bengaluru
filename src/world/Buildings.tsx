import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Chunk, Layer } from '../performance/WorldStreaming';
import { engine } from './engine';
import { toGeometry } from './geometry';
import { buildingMaterial } from './materials';

/** Extruded OSM/Open Buildings footprints: one merged mesh per chunk, swapped for a detailed one close up. */
export class BuildingLayer implements Layer {
  group = new THREE.Group();
  meshes = new Map<string, { far: THREE.Mesh; near: THREE.Mesh | null }>();
  add(c: Chunk) {
    const far = new THREE.Mesh(toGeometry(c.data.buildings), buildingMaterial(c.uid));
    far.castShadow = far.receiveShadow = true;
    far.userData.chunk = c;
    this.meshes.set(c.key, { far, near: null });
    this.group.add(far);
  }
  setDetail(c: Chunk, on: boolean) {
    const m = this.meshes.get(c.key);
    if (!m) return;
    if (on && c.detail) {
      m.near = new THREE.Mesh(toGeometry(c.detail.buildings), m.far.material);
      m.near.castShadow = m.near.receiveShadow = true;
      m.near.userData.chunk = c;
      this.group.add(m.near);
    } else if (m.near) { this.group.remove(m.near); m.near.geometry.dispose(); m.near = null }
    m.far.visible = !m.near;
  }
  drop(c: Chunk) {
    const m = this.meshes.get(c.key);
    if (!m) return;
    this.setDetail(c, false);
    this.group.remove(m.far); m.far.geometry.dispose(); (m.far.material as THREE.Material).dispose();
    this.meshes.delete(c.key);
  }
}
export const buildingLayer = new BuildingLayer();

export function Buildings() {
  const l = useMemo(() => buildingLayer, []);
  useEffect(() => engine.streaming.addLayer(l), [l]);
  return <primitive object={l.group} />;
}
