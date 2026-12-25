import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { VSPEC } from '../simulation/TrafficSimulation';
import { trafficSim } from '../world/Agents';
import { engine } from '../world/engine';
import { landmarkGroup } from '../world/Landmarks';
import { roadNet } from '../navigation/RoadNet';
import { PROP_SOLID, propsOf } from '../world/StreetProps';
import { SPECIES, speciesOf, treeHeight } from '../world/trees';
import { RF, world } from '../world/WorldData';

export const G_STATIC = 0x0001, G_PLAYER = 0x0002, G_TRAFFIC = 0x0004;
export const groups = (member: number, filter: number) => (member << 16) | filter;

/** Rapier world that keeps static colliders only for the blocks around the player. */
export class Physics {
  w!: RAPIER.World;
  private chunks = new Map<string, RAPIER.Collider[]>();
  private landmarks: { box: THREE.Box3; geo: THREE.BufferGeometry; col: RAPIER.Collider | null }[] = [];
  private movers: RAPIER.RigidBody[] = [];
  private loading: Promise<void> | null = null;
  ok = false;

  init() {
    return (this.loading ??= RAPIER.init().then(() => {
      this.w = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); this.w.timestep = 1 / 60;
      landmarkGroup.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.solid) { m.geometry.computeBoundingBox(); this.landmarks.push({ box: m.geometry.boundingBox!.clone(), geo: m.geometry, col: null }) } });
      for (let i = 0; i < 28; i++) {
        const b = this.w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500 - i * 8, 0));
        this.w.createCollider(RAPIER.ColliderDesc.cuboid(0.85, 0.7, 2.1).setCollisionGroups(groups(G_TRAFFIC, G_PLAYER)), b); this.movers.push(b); this.free.push(b);
      }
      this.ok = true;
    }));
  }
  private mesh(pos: Float32Array, index: ArrayLike<number> | null) {
    const ix = index ? Uint32Array.from(index) : Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
    return this.w.createCollider(RAPIER.ColliderDesc.trimesh(pos, ix, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(1).setCollisionGroups(groups(G_STATIC, G_PLAYER)));
  }
  private decks = { x: 1e9, z: 1e9, keys: [] as string[] };
  /** a flyover belongs, whole, to the block under its middle, which can be far from the ramp the player is on */
  private deckBlocks(x: number, z: number) {
    const D = this.decks; if (Math.hypot(x - D.x, z - D.z) < 12) return D.keys;
    const net = roadNet(), r = net.r, S = world.meta.chunk, out = new Set<string>();
    for (const e of net.edgesNear(x, z, 60)) if (r.eFlags[e] & RF.Elevated) { const mid = (r.eStart[e] + r.eStart[e + 1]) >> 1; out.add(`${Math.floor(r.pPos[mid * 2] / S)}_${Math.floor(r.pPos[mid * 2 + 1] / S)}`) }
    this.decks = { x, z, keys: [...out] }; return this.decks.keys;
  }
  /** make sure everything within reach of (x, z) is solid; false while the block is still streaming in */
  prepare(x: number, z: number) {
    if (!this.ok) return false;
    const S = world.meta.chunk, near = 45; let ready = true; const want = new Set<string>();
    for (const [a, b] of [[0, 0], [near, 0], [-near, 0], [0, near], [0, -near]]) want.add(`${Math.floor((x + a) / S)}_${Math.floor((z + b) / S)}`);
    for (const k of this.deckBlocks(x, z)) want.add(k);
    let built = 0;
    for (const k of want) {
      if (this.chunks.has(k)) continue;
      const c = engine.streaming.chunks.get(k), here = k === `${Math.floor(x / S)}_${Math.floor(z / S)}`;
      if (!c || (built && !here)) { if (here && world.inside(x, z)) ready = false; continue }
      built++; const list = [this.mesh(c.data.ground.position, c.data.ground.index)];
      if (c.data.buildings.index.length) list.push(this.mesh(c.data.buildings.position, c.data.buildings.index));
      const t = c.data.trees, L = c.data.lamps, x0 = c.x - S / 2, z0 = c.z - S / 2;
      const post = (px: number, pz: number, r: number) => list.push(this.w.createCollider(RAPIER.ColliderDesc.cylinder(1.5, r).setTranslation(px, world.h(px, pz) + 1.5, pz).setCollisionGroups(groups(G_STATIC, G_PLAYER))));
      for (let i = 0; i < t.kind.length; i++) { const px = x0 + t.pos[i * 2] / 50, pz = z0 + t.pos[i * 2 + 1] / 50, k = speciesOf(t.kind[i], px, pz); post(px, pz, THREE.MathUtils.clamp(treeHeight(k, t.h[i]) * SPECIES[k].trunk, 0.14, 0.4)) }
      for (let i = 0; i < L.length; i += 5) if (L[i + 3] < 1) post(x0 + L[i], z0 + L[i + 1], 0.12);
      for (const p of propsOf(c)) { const [a, d, h] = PROP_SOLID[p.kind]; list.push(this.w.createCollider(RAPIER.ColliderDesc.cuboid(a, h / 2, d).setTranslation(p.x, p.y + h / 2, p.z).setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }).setCollisionGroups(groups(G_STATIC, G_PLAYER)))) }
      this.chunks.set(k, list);
    }
    for (const [k, list] of this.chunks) { if (want.has(k)) continue; const [a, b] = k.split('_').map(Number); if (Math.hypot((a + 0.5) * S - x, (b + 0.5) * S - z) > S * 1.7) { for (const c of list) this.w.removeCollider(c, false); this.chunks.delete(k) } }
    for (const l of this.landmarks) {
      const d = Math.max(l.box.min.x - x, x - l.box.max.x, l.box.min.z - z, z - l.box.max.z);
      if (d < 60 && !l.col) l.col = this.mesh(l.geo.attributes.position.array as Float32Array, null); else if (d > 160 && l.col) { this.w.removeCollider(l.col, false); l.col = null }
    }
    return ready;
  }
  /** nearest simulated vehicles become solid to the player */
  syncTraffic(x: number, z: number) {
    const near = trafficSim().vehicles.map((v) => [Math.hypot(v.x - x, v.z - z), v] as const).filter((e) => e[0] < 45).sort((a, b) => a[0] - b[0]).slice(0, this.movers.length), keep = new Map(near.map((e) => [e[1].id, e[1]]));
    // a body stays with its vehicle for as long as that vehicle is near
    for (const [id, b] of this.owner) if (!keep.has(id)) { b.setTranslation({ x: 0, y: -500, z: 0 }, false); this.owner.delete(id); this.free.push(b) }
    for (const [, v] of near) {
      const s = VSPEC[v.type], p = { x: v.x, y: v.y + (v.type === 5 ? 1.6 : 0.85), z: v.z }, q = { x: 0, y: Math.sin(v.yaw / 2), z: 0, w: Math.cos(v.yaw / 2) }; let b = this.owner.get(v.id);
      if (!b) { b = this.free.pop(); if (!b) continue; b.collider(0).setHalfExtents({ x: s[1] / 2, y: v.type === 5 ? 1.4 : 0.7, z: s[0] / 2 }); b.setTranslation(p, false); b.setRotation(q, false); this.owner.set(v.id, b) } else { b.setNextKinematicTranslation(p); b.setNextKinematicRotation(q) }
    }
  }
  private owner = new Map<number, RAPIER.RigidBody>(); private free: RAPIER.RigidBody[] = [];
  private R = new Map<string, RAPIER.Ray>();
  /** distance to the first solid thing along a unit direction */
  ray(o: THREE.Vector3, d: THREE.Vector3, max: number, group = groups(G_PLAYER, G_STATIC)) {
    let r = this.R.get('r'); if (!r) this.R.set('r', (r = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }))); r.origin = o; r.dir = d;
    const h = this.w.castRay(r, max, true, undefined, group); return h ? h.timeOfImpact : max;
  }
  private balls = new Map<number, RAPIER.Ball>();
  /** the same for a ball, so a camera keeps clear of what a thin line would slip past; what it already touches at the start does not count */
  sweep(o: THREE.Vector3, d: THREE.Vector3, max: number, radius: number, group = groups(G_PLAYER, G_STATIC)) {
    let b = this.balls.get(radius); if (!b) this.balls.set(radius, (b = new RAPIER.Ball(radius)));
    const h = this.w.castShape(o, { x: 0, y: 0, z: 0, w: 1 }, d, b, 0, max, false, undefined, group); return h ? h.time_of_impact : max;
  }
}
export const physics = new Physics();
export { RAPIER };
