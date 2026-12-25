import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { QUALITY } from '../performance/LODManager';
import type { Chunk, Layer } from '../performance/WorldStreaming';
import { useWorld } from '../state/worldStore';
import { addSystem, engine } from './engine';
import { crownMaterial, leafShade, leafyMaterial, leafyTree, loadLeaves, plainTree, shadeOnly, SPECIES, speciesOf, treeHeight } from './trees';
import { world } from './WorldData';

/** leafy models, nearest first: full, then with fewer sprays, then the same with a plain crown for a shadow; `cap` limits how many of one species are drawn */
const NEAR = [{ sprays: 7, cap: 40, shade: true }, { sprays: 3, cap: 90, shade: true }, { sprays: 3, cap: 220, shade: false }];

/** Mapped trees plus trees placed where Sentinel-2 sees canopy (NDVI). Chunk instances, with leafy models near the camera. */
export class VegetationLayer implements Layer {
  group = new THREE.Group();
  private byChunk = new Map<string, THREE.InstancedMesh[]>();
  geoFar = SPECIES.map((_, k) => plainTree(k, 1));
  geoMid = SPECIES.map((_, k) => plainTree(k, 7));
  private crown = SPECIES.map((_, k) => crownMaterial(k));
  /** near[tier][species] */
  near: THREE.InstancedMesh[][];
  /** plain crowns that shade the ground for the last tier */
  private ghost: THREE.InstancedMesh[];
  private last = new THREE.Vector3(1e9, 0, 0);
  constructor() {
    void loadLeaves(); const leafy = SPECIES.map((_, k) => leafyMaterial(k));
    const inst = (g: THREE.BufferGeometry, mat: THREE.Material, cap: number) => { const m = new THREE.InstancedMesh(g, mat, cap); m.count = 0; m.frustumCulled = false; m.castShadow = true; this.group.add(m); return m }, models = new Map<string, THREE.BufferGeometry>();
    const model = (k: number, t: (typeof NEAR)[number]) => { const id = `${k}/${t.sprays}`; if (!models.has(id)) models.set(id, leafyTree(k, t.sprays, t === NEAR[0])); return models.get(id)! };
    // the nearest trees are drawn before anything else: what they hide then costs nothing
    this.near = NEAR.map((t, i) => SPECIES.map((_, k) => { const m = inst(model(k, t), leafy[k], t.cap); m.customDepthMaterial = leafShade; m.castShadow = t.shade; m.receiveShadow = true; m.renderOrder = i - 3; return m }));
    this.ghost = SPECIES.map((_, k) => inst(this.geoMid[k], shadeOnly, NEAR[2].cap));
  }
  add(c: Chunk) {
    const list: THREE.InstancedMesh[] = [], q = QUALITY[useWorld.getState().quality], m = new THREE.Matrix4(), r = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    const { pos, h, kind } = c.data.trees, x0 = c.x - world.meta.chunk / 2, z0 = c.z - world.meta.chunk / 2, by = SPECIES.map(() => [] as number[]);
    for (let i = 0; i < kind.length; i++) if (kind[i] >= 4 || ((i * 7919) % 100) / 100 <= q.treeDensity) by[speciesOf(kind[i], x0 + pos[i * 2] / 50, z0 + pos[i * 2 + 1] / 50)].push(i);
    by.forEach((ids, k) => {
      if (!ids.length) return;
      const im = new THREE.InstancedMesh(this.geoFar[k], this.crown[k], ids.length);
      ids.forEach((id, w) => { const x = x0 + pos[id * 2] / 50, z = z0 + pos[id * 2 + 1] / 50, e = treeHeight(k, h[id]), f = e * (0.85 + ((id * 37) % 30) / 100); m.compose(p.set(x, world.h(x, z) - 0.1, z), r.setFromAxisAngle(Y, id * 2.4), s.set(f, e, f)); im.setMatrixAt(w, m) });
      im.castShadow = im.receiveShadow = true; im.userData.habit = k; im.computeBoundingSphere(); list.push(im); this.group.add(im);
    });
    this.byChunk.set(c.key, list); this.last.x = 1e9;
  }
  drop(c: Chunk) { for (const m of this.byChunk.get(c.key) ?? []) { this.group.remove(m); m.dispose() } this.byChunk.delete(c.key) }

  update() {
    const cam = engine.camera.position, q = QUALITY[useWorld.getState().quality]; if (cam.distanceToSquared(this.last) < 25) return; this.last.copy(cam);
    for (const c of engine.streaming.chunks.values()) for (const m of this.byChunk.get(c.key) ?? []) { m.visible = c.dist < q.treeFar; const k = m.userData.habit; m.geometry = c.dist < q.treeRound ? this.geoMid[k] : this.geoFar[k]; m.castShadow = c.dist < 700 }
    const R = q.treeNear, reach = [q.treeFine, q.treeShade, R], mat = new THREE.Matrix4(), hits: { d: number; m: THREE.InstancedMesh; i: number }[] = [];
    // restore what was swapped out last time, then swap in the nearest
    for (const [m, i, e] of this.swapped) { m.instanceMatrix.array[i * 16 + 13] = e; m.instanceMatrix.needsUpdate = true } this.swapped = [];
    const cnt = NEAR.map(() => SPECIES.map(() => 0));
    if (R && cam.y - world.h(cam.x, cam.z) < R) for (const c of engine.streaming.chunks.values()) { if (c.dist > R) continue; for (const m of this.byChunk.get(c.key) ?? []) { const a = m.instanceMatrix.array; for (let i = 0; i < m.count; i++) { const d = Math.hypot(a[i * 16 + 12] - cam.x, a[i * 16 + 13] - cam.y, a[i * 16 + 14] - cam.z); if (d < R) hits.push({ d, m, i }) } } }
    hits.sort((a, b) => a.d - b.d);
    for (const { d, m, i } of hits) {
      const k = m.userData.habit, t = NEAR.findIndex((n, j) => d < reach[j] && cnt[j][k] < n.cap); if (t < 0) continue;
      m.getMatrixAt(i, mat); this.near[t][k].setMatrixAt(cnt[t][k]++, mat); this.swapped.push([m, i, mat.elements[13]]); m.instanceMatrix.array[i * 16 + 13] = -5000; m.instanceMatrix.needsUpdate = true;
    }
    this.ghost.forEach((g, k) => { const from = this.near[2][k]; g.count = cnt[2][k]; g.instanceMatrix.array.set(from.instanceMatrix.array.subarray(0, g.count * 16)); g.instanceMatrix.needsUpdate = true });
    this.near.forEach((l, t) => l.forEach((m, k) => { m.count = cnt[t][k]; m.instanceMatrix.needsUpdate = true }));
  }
  private swapped: [THREE.InstancedMesh, number, number][] = [];
  refresh() { this.swapped = []; for (const c of engine.streaming.chunks.values()) { this.drop(c); this.add(c) } }
}
export let vegetation: VegetationLayer;
export function Vegetation() {
  const l = useMemo(() => (vegetation ??= new VegetationLayer()), []), quality = useWorld((s) => s.quality);
  useEffect(() => { const a = engine.streaming.addLayer(l), b = addSystem(60, () => l.update()); return () => { a(); b() } }, [l]);
  useEffect(() => { l.refresh() }, [l, quality]);
  return <primitive object={l.group} />;
}
