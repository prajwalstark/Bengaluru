import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Chunk, Layer } from '../performance/WorldStreaming';
import { QUALITY } from '../performance/LODManager';
import { useWorld } from '../state/worldStore';
import { addSystem, engine } from './engine';
import { toGeometry } from './geometry';
import { buildingMaterial } from './materials';

/** Extruded OSM/Open Buildings footprints: one merged mesh per chunk, swapped for a detailed one close up. */
export class BuildingLayer implements Layer {
  group = new THREE.Group();
  meshes = new Map<string, { far: THREE.Mesh; near: THREE.Mesh | null; extra: THREE.Mesh[] }>();
  add(c: Chunk) {
    const far = new THREE.Mesh(toGeometry(c.data.buildings), buildingMaterial(c.uid));
    far.castShadow = far.receiveShadow = true;
    far.userData.chunk = c;
    this.meshes.set(c.key, { far, near: null, extra: [] });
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
      const E = c.detail.extra; if (E.index.length) {
        const all = toGeometry(E), v = new THREE.Vector3(); all.boundingBox = null;
        for (let i = 0; i < E.cells.length; i += 2) {
          const g = new THREE.BufferGeometry(), box = new THREE.Box3(); for (const k of Object.keys(all.attributes)) g.setAttribute(k, all.attributes[k]); g.setIndex(all.index); g.setDrawRange(E.cells[i], E.cells[i + 1]);
          for (let q = E.cells[i], n = q + E.cells[i + 1]; q < n; q++) box.expandByPoint(v.fromArray(E.position, E.index[q] * 3)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
          const o = new THREE.Mesh(g, m.far.material); o.receiveShadow = true; o.visible = false; o.raycast = () => undefined; m.extra.push(o); this.group.add(o);
        }
      }
    } else if (m.near) { for (const o of [m.near, ...m.extra]) { this.group.remove(o); o.geometry.dispose() } m.near = null; m.extra = [] }
    m.far.visible = !m.near;
  }
  /** pipes, dishes and washing lines are left out sooner than balconies, and only cast shadows close by */
  update() { const r = QUALITY[useWorld.getState().quality].clutter, p = engine.camera.position; for (const m of this.meshes.values()) for (const o of m.extra) { const d = o.geometry.boundingBox!.distanceToPoint(p); o.visible = d < r; o.castShadow = d < r * 0.25 } }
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
  useEffect(() => { const a = engine.streaming.addLayer(l), b = addSystem(64, () => l.update()); return () => { a(); b() } }, [l]);
  return <primitive object={l.group} />;
}
