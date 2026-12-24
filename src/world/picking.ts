import * as THREE from 'three';
import { LANDMARKS } from '../data/landmarks';
import { landmarkRef } from '../controllers/modes';
import { type BuildingRef, useWorld } from '../state/worldStore';
import { buildingLayer } from './Buildings';
import { engine } from './engine';
import { landmarkGroup } from './Landmarks';
import { U } from './materials';
import { BUILDING_TYPE_NAMES, FOOTPRINT_SOURCE, HEIGHT_SOURCE } from './materialsIds';
import { world } from './WorldData';
import type { Chunk } from '../performance/WorldStreaming';

const ray = new THREE.Raycaster();
const OT = ['', 'node', 'way', 'relation'];

export function describe(c: Chunk, i: number): BuildingRef {
  const m = c.data.meta, lm = m.lm[i], name = world.meta.buildingNames[m.name[i]] || '', src = m.src[i];
  return { chunk: c.key, uid: c.uid, index: i, name, type: BUILDING_TYPE_NAMES[m.type[i]] ?? 'Building', height: m.h[i] / 10, heightSource: HEIGHT_SOURCE[m.hs[i]] ?? HEIGHT_SOURCE[3], levels: m.lev[i], footprint: FOOTPRINT_SOURCE[src >> 2] ?? FOOTPRINT_SOURCE[3], osm: m.osm[i], osmType: OT[src & 3], x: m.centre[i * 2], z: m.centre[i * 2 + 1], ...(lm ? { type: 'Landmark' } : {}) };
}
/** pick a building or a hand-built landmark under normalised device coordinates */
export function pick(nx: number, ny: number) {
  ray.setFromCamera(new THREE.Vector2(nx, ny), engine.camera); ray.far = 6000; const s = useWorld.getState();
  const meshes = [...buildingLayer.meshes.values()].map((m) => m.near ?? m.far), hit = ray.intersectObjects(meshes, false)[0], lm = ray.intersectObject(landmarkGroup, true)[0];
  if (lm && (!hit || lm.distance < hit.distance)) {
    const id = lm.object.userData.landmark as string, byName = LANDMARKS.find((l) => l.id === id); U.uPick.value.set(-1, -1);
    if (byName) { s.set({ place: landmarkRef(id), building: null }); return }
    const st = LANDMARKS.filter((l) => /Metro Station/.test(l.name)).map((l) => landmarkRef(l.id)).find((p) => Math.hypot(p.x - lm.point.x, p.z - lm.point.z) < 90); if (st) { s.set({ place: st, building: null }); return }
    const near = world.metro.stations.find((p) => Math.hypot(p.x - lm.point.x, p.z - lm.point.z) < 90); s.set(near ? { place: { name: near.name + ' Metro', kind: 'Metro station', x: near.x, z: near.z, osm: near.osm }, building: null } : { building: null }); return;
  }
  if (!hit) { U.uPick.value.set(-1, -1); s.set({ building: null }); return }
  const c = hit.object.userData.chunk as Chunk, i = Math.round((hit.object as THREE.Mesh).geometry.attributes.aInfo.getX(hit.face!.a)); U.uPick.value.set(c.uid, i); s.set({ building: describe(c, i), place: null });
}
export const clearPick = () => { U.uPick.value.set(-1, -1); useWorld.getState().set({ building: null, place: null }) };
