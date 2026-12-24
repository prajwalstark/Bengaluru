import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Chunk, Layer } from '../performance/WorldStreaming';
import { engine } from './engine';
import { marksGeometry, toGeometry } from './geometry';
import { groundMaterial, kerbMaterial, markMaterial } from './materials';

/** Ground partition (roads, footpaths, parks, water), flyover decks, kerbs and painted markings. */
export class RoadLayer implements Layer {
  group = new THREE.Group();
  meshes = new Map<string, { ground: THREE.Mesh; marks: THREE.Mesh | null; kerb: THREE.Mesh | null }>();
  add(c: Chunk) {
    const ground = new THREE.Mesh(toGeometry(c.data.ground), groundMaterial);
    ground.receiveShadow = ground.castShadow = true; // flyovers shade the road beneath
    let marks: THREE.Mesh | null = null;
    if (c.data.marks.index.length) {
      marks = new THREE.Mesh(marksGeometry(c.data.marks), markMaterial);
      marks.receiveShadow = true; marks.renderOrder = 2;
      this.group.add(marks);
    }
    this.group.add(ground);
    this.meshes.set(c.key, { ground, marks, kerb: null });
  }
  setDetail(c: Chunk, on: boolean) {
    const m = this.meshes.get(c.key);
    if (!m) return;
    if (on && c.detail) { m.kerb = new THREE.Mesh(toGeometry(c.detail.kerbs), kerbMaterial); m.kerb.receiveShadow = true; this.group.add(m.kerb) }
    else if (m.kerb) { this.group.remove(m.kerb); m.kerb.geometry.dispose(); m.kerb = null }
  }
  drop(c: Chunk) {
    const m = this.meshes.get(c.key);
    if (!m) return;
    this.setDetail(c, false);
    for (const x of [m.ground, m.marks]) if (x) { this.group.remove(x); x.geometry.dispose() }
    this.meshes.delete(c.key);
  }
}
export const roadLayer = new RoadLayer();

export function Roads() {
  const l = useMemo(() => roadLayer, []);
  useEffect(() => engine.streaming.addLayer(l), [l]);
  return <primitive object={l.group} />;
}
