import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { QUALITY } from '../performance/LODManager';
import type { Chunk } from '../performance/WorldStreaming';
import { useWorld } from '../state/worldStore';
import { crowdSpots } from './Agents';
import { glassMaterial, paintOf, parkedFar, parkedFine, parkedModels, vehicleMaterial } from './agents/vehicles';
import { addSystem, engine } from './engine';
import { metroGround } from './landmarks/metro';
import { box, busStops, cyl, paint, propMat } from './StreetFurniture';
import { world } from './WorldData';

/** Half width, half depth and height of what each kind occupies, for collisions. The order matches PROP in chunk.worker.ts. */
export const PROP_SOLID: [number, number, number][] = [[0.3, 0.9, 1.05], [0.85, 2.05, 1.45], [0.95, 0.5, 1.2], [0.95, 0.72, 2.3], [0.95, 0.3, 0.85], [0.48, 0.26, 1.35], [0.42, 0.3, 1], [0.66, 1.3, 1.75], [0.65, 0.45, 0.7]];
export interface Prop { x: number; y: number; z: number; yaw: number; kind: number; tint: number }

const ball = (r: number, x: number, y: number, z: number, c: number) => paint(new THREE.SphereGeometry(r, 7, 5).translate(x, y, z), c);
const wheel = (r: number, x: number, z: number) => paint(new THREE.TorusGeometry(r, 0.03, 4, 12).rotateY(Math.PI / 2).translate(x, r, z), 0x1a1a1a);
/** z points towards the street */
function pushcart() {
  const o = [box(1.8, 0.07, 1, 0, 0.8, 0, 0x7a5230), box(1.84, 0.13, 0.04, 0, 0.88, 0.5, 0x2f6fae), box(1.84, 0.13, 0.04, 0, 0.88, -0.5, 0x2f6fae), box(0.04, 0.13, 1, 0.9, 0.88, 0, 0x2f6fae), box(0.04, 0.13, 1, -0.9, 0.88, 0, 0x2f6fae), wheel(0.33, -0.95, 0.32), wheel(0.33, 0.95, 0.32), wheel(0.33, -0.95, -0.32), wheel(0.33, 0.95, -0.32), box(1.9, 0.04, 0.04, 0, 0.33, 0.32, 0x333333), box(1.9, 0.04, 0.04, 0, 0.33, -0.32, 0x333333)];
  for (const x of [-0.7, 0.7]) for (const z of [-0.4, 0.4]) o.push(box(0.06, 0.45, 0.06, x, 0.56, z, 0x5c3d22));
  const fruit = [0xe07a1a, 0xd0302a, 0xe9c94a, 0x6fa63a]; for (let i = 0; i < 44; i++) { const q = Math.floor(i / 11), k = i % 11, a = k * 2.4, r = 0.055 * Math.sqrt(k); o.push(ball(0.068, -0.66 + q * 0.44 + Math.cos(a) * r, 0.9 + (0.12 - r * 0.55), Math.sin(a) * r * 1.8, fruit[q])) }
  // eight-panel umbrella on a pole
  o.push(cyl(0.02, 0.02, 1.55, 0.1, 0.8, -0.15, 0x8b9296)); const u = new THREE.ConeGeometry(1.15, 0.42, 8, 1, true).toNonIndexed().translate(0.1, 2.5, -0.15), n = u.attributes.position.count, c = new Float32Array(n * 4), A = new THREE.Color(0xc9312b), B = new THREE.Color(0xf0c02a); u.computeVertexNormals();
  const p = u.attributes.position; for (let i = 0; i < n; i++) { const t = i - (i % 3), a = Math.atan2((p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3 - 0.1, (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3 + 0.15), q = Math.floor(((a + Math.PI) / (2 * Math.PI)) * 8 + 0.01) % 2 ? A : B; c.set([q.r, q.g, q.b, 0.05], i * 4) }
  u.setAttribute('aCol', new THREE.BufferAttribute(c, 4)); u.deleteAttribute('uv'); const v = u.clone(), w = v.attributes.position.array as Float32Array, nn = v.attributes.normal.array as Float32Array; for (let i = 0; i < n; i += 3) for (let k = 0; k < 3; k++) { const s = w[i * 3 + 3 + k]; w[i * 3 + 3 + k] = w[i * 3 + 6 + k]; w[i * 3 + 6 + k] = s } for (let i = 0; i < nn.length; i++) nn[i] *= -1; o.push(u, v);
  return mergeGeometries(o)!;
}
/** the small roadside shop that sells tea, snacks and newspapers */
function pettyShop() {
  const o = [box(1.8, 0.95, 1.3, 0, 0.47, 0, 0x2f7f86), box(1.86, 0.06, 1.42, 0, 0.98, 0.05, 0xb9bec2), box(1.8, 1.15, 0.05, 0, 1.58, -0.62, 0x2f7f86), box(0.05, 1.15, 1.25, -0.88, 1.58, 0, 0x2a7077), box(0.05, 1.15, 1.25, 0.88, 1.58, 0, 0x2a7077), box(2.05, 0.06, 1.9, 0, 2.2, 0.16, 0x9a9da0, 0.09), box(1.8, 0.34, 0.05, 0, 2.02, 0.68, 0xf0b21a), box(1.2, 0.12, 0.02, 0, 2.03, 0.715, 0x7a1a1a), paint(new THREE.BoxGeometry(0.9, 0.04, 0.05).translate(0, 1.94, 0.2), 0xffffff, 7)], pack = [0xd8262c, 0xf0b21a, 0x1c5fb0, 0x1f8a3c, 0xe8792a, 0xf4f1e6];
  for (let s = 0; s < 2; s++) { o.push(box(1.7, 0.03, 0.24, 0, 1.3 + s * 0.36, -0.48, 0x8a5a34)); for (let i = 0; i < 9; i++) o.push(box(0.14, 0.2, 0.12, -0.72 + i * 0.18, 1.42 + s * 0.36, -0.48, pack[(i + s * 2) % 6])) }
  for (let i = 0; i < 5; i++) { o.push(cyl(0.07, 0.07, 0.2, -0.7 + i * 0.2, 1.01, 0.45, [0xe8c89a, 0xc98a3a, 0xf4e7c0, 0xd8486a, 0x8a4a20][i], 8), cyl(0.075, 0.075, 0.03, -0.7 + i * 0.2, 1.21, 0.45, 0xc21f1f, 8)); o.push(box(0.1, 0.42, 0.02, -0.78 + i * 0.13, 1.88, 0.55, pack[i])) }
  o.push(cyl(0.16, 0.14, 0.24, 0.6, 1.01, 0.3, 0xaeb4b8, 10), cyl(0.18, 0.18, 0.4, 0.55, 0, 1.0, 0x1c5fb0, 8)); return mergeGeometries(o)!;
}
function bench() {
  const o = [box(1.8, 0.06, 0.42, 0, 0.46, 0, 0x8c8a84), box(1.8, 0.34, 0.06, 0, 0.74, -0.2, 0x8c8a84, -0.12)]; for (const x of [-0.7, 0.7]) o.push(box(0.12, 0.46, 0.4, x, 0.23, 0, 0x77756f)); return mergeGeometries(o)!;
}
const electric = () => mergeGeometries([box(1, 0.16, 0.55, 0, 0.08, 0, 0x8c8a84), box(0.94, 1.18, 0.46, 0, 0.75, 0, 0x8f9a94), box(1, 0.05, 0.54, 0, 1.36, 0, 0x7f8984), box(0.015, 1.05, 0.01, 0, 0.75, 0.235, 0x3b423e), box(0.05, 0.12, 0.03, 0.09, 0.8, 0.24, 0x222222), box(0.2, 0.2, 0.01, -0.24, 1.02, 0.236, 0xe9c22a), box(0.05, 0.12, 0.012, -0.24, 1.02, 0.238, 0xb3141c)])!;
const bins = () => mergeGeometries([-0.23, 0.23].flatMap((x, i) => [cyl(0.17, 0.2, 0.82, x, 0.06, 0, i ? 0x1c5fb0 : 0x1f7a3c, 9), cyl(0.21, 0.21, 0.05, x, 0.88, 0, i ? 0x174c8c : 0x196331, 9)]))!;
/** concrete planter with a clipped shrub */
function planter() {
  const o = [box(1.3, 0.42, 0.78, 0, 0.21, 0, 0xa8a49a), box(1.38, 0.07, 0.86, 0, 0.44, 0, 0xb9b5aa), box(1.18, 0.03, 0.66, 0, 0.48, 0, 0x3a2a1c)], g = [0x3b6a26, 0x4c7f30, 0x2f5a20, 0x5c8f3a];
  for (let i = 0; i < 9; i++) { const a = i * 2.4; o.push(paint(new THREE.IcosahedronGeometry(0.2 + (i % 3) * 0.05, 1).scale(1, 0.85, 1).translate(-0.45 + (i % 5) * 0.225, 0.64 + (i % 2) * 0.13, Math.sin(a) * 0.14), g[i % 4])) } for (let i = 0; i < 6; i++) o.push(ball(0.04, -0.5 + i * 0.2, 0.86, Math.sin(i * 3) * 0.16, i % 2 ? 0xd8486a : 0xf0c02a)); return mergeGeometries(o)!;
}
/** which model a kind uses: parked vehicles come from vehicles.ts, the rest are fixed models */
const CAR_KINDS = 3;
export const PROP_MODELS = { cart: pushcart(), kiosk: pettyShop(), bench: bench(), electric: electric(), bins: bins(), planter: planter() };
const KIND_MODEL: Record<number, keyof typeof PROP_MODELS> = { 2: 'cart', 3: 'kiosk', 4: 'bench', 5: 'electric', 6: 'bins', 8: 'planter' }, NAMES = Object.keys(PROP_MODELS) as (keyof typeof PROP_MODELS)[];

const cache = new WeakMap<Chunk, Prop[]>();
/** what stands on the pavements of one block, less anything that would block a bus stop, a crowd spot or the metro */
export function propsOf(c: Chunk): Prop[] {
  let out = cache.get(c); if (out) return out; out = []; const P = c.data.props, S = world.meta.chunk, x0 = c.x - S / 2, z0 = c.z - S / 2;
  const near = [...busStops().map((b) => ({ x: b.x, z: b.z, r: 4.5 })), ...crowdSpots().map((h) => ({ x: h.x, z: h.z, r: h.r + 1 })), ...metroGround].filter((k) => Math.abs(k.x - c.x) < S / 2 + 30 && Math.abs(k.z - c.z) < S / 2 + 30);
  for (let i = 0; i < P.length; i += 5) {
    const x = x0 + P[i], z = z0 + P[i + 1], kind = P[i + 3], r = Math.max(PROP_SOLID[kind][0], PROP_SOLID[kind][1]); if (near.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + r)) continue;
    // a neighbouring block's building can reach over the edge, and only the height grid knows about it here
    if (Math.min(P[i], P[i + 1], S - P[i], S - P[i + 1]) < 40 && [[0, 0], [r, r], [-r, r], [r, -r], [-r, -r]].some(([a, b]) => world.obstacle(x + a, z + b) > 2)) continue;
    out.push({ x, y: world.h(x, z) + 0.15, z, yaw: P[i + 2], kind, tint: P[i + 4] });
  }
  cache.set(c, out); return out;
}

const CAP = 700;
class StreetProps {
  group = new THREE.Group(); fine: THREE.InstancedMesh[]; glass: (THREE.InstancedMesh | null)[]; near: THREE.InstancedMesh[]; far: THREE.InstancedMesh[]; fixed: Record<string, THREE.InstancedMesh> = {};
  constructor() {
    const car = (g: THREE.BufferGeometry) => { const m = new THREE.InstancedMesh(g, vehicleMaterial, CAP); g.setAttribute('iState', new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4)); m.setColorAt(0, new THREE.Color()); return m };
    const F = parkedFine(); this.fine = F.map((v) => car(v.solid)); this.glass = F.map((v, k) => { if (!v.glass) return null; const m = new THREE.InstancedMesh(v.glass, glassMaterial, 1); m.instanceMatrix = this.fine[k].instanceMatrix; m.count = 0; m.frustumCulled = false; this.group.add(m); return m });
    this.near = parkedModels().map(car); this.far = parkedFar().map(car); for (const n of NAMES) this.fixed[n] = new THREE.InstancedMesh(PROP_MODELS[n], propMat, CAP);
    for (const m of [...this.fine, ...this.near, ...this.far, ...Object.values(this.fixed)]) { m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; this.group.add(m) } for (const m of this.far) m.castShadow = false;
  }
  /** every fixed item of these blocks as plain matrices, for the Blender export */
  matrices(chunks: Chunk[]) {
    const out = Object.fromEntries(NAMES.map((n) => [n, [] as number[]])) as Record<keyof typeof PROP_MODELS, number[]>; for (const c of chunks) for (const p of propsOf(c)) { const n = KIND_MODEL[p.kind]; if (n) out[n].push(...this.M.compose(this.P.set(p.x, p.y, p.z), this.Q.setFromEuler(this.E.set(0, p.yaw, 0)), this.S.setScalar(1)).elements) }
    return Object.fromEntries(NAMES.map((n) => [n, new Float32Array(out[n])])) as Record<keyof typeof PROP_MODELS, Float32Array>;
  }
  private at = { x: 1e9, z: 1e9, n: -1, r: 0 }; private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private P = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1);
  update() {
    const q = QUALITY[useWorld.getState().quality], cam = engine.camera.position, R = q.propRadius, show = engine.agl < 260 && R > 0; this.group.visible = show; if (!show) return;
    // the lists only change when the view has moved a little or another block has arrived
    const n = engine.streaming.chunks.size; if (n === this.at.n && R === this.at.r && Math.hypot(cam.x - this.at.x, cam.z - this.at.z) < 9) return; this.at = { x: cam.x, z: cam.z, n, r: R };
    const count = new Map<THREE.InstancedMesh, number>(), S = world.meta.chunk / 2;
    for (const c of engine.streaming.chunks.values()) {
      if (Math.max(Math.abs(cam.x - c.x), Math.abs(cam.z - c.z)) - S > R) continue;
      for (const p of propsOf(c)) {
        const d = Math.hypot(p.x - cam.x, p.z - cam.z); if (d > R) continue; const v = p.kind === 0 ? ((p.tint * 7.3) % 1 < 0.55 ? 5 : 4) : p.kind === 7 ? 3 : p.kind === 1 ? Math.floor(p.tint * 8.99) % CAR_KINDS : -1, m = v < 0 ? this.fixed[KIND_MODEL[p.kind]] : d < q.vehicleFine ? this.fine[v] : d < Math.max(30, R * 0.3) ? this.near[v] : this.far[v], i = count.get(m) ?? 0; if (i >= CAP) continue; count.set(m, i + 1);
        // two-wheelers rest on the side stand
        m.setMatrixAt(i, this.M.compose(this.P.set(p.x, p.y, p.z), this.Q.setFromEuler(this.E.set(0, p.yaw, p.kind === 0 ? 0.14 : 0)), this.S.setScalar(1))); if (v >= 0) m.setColorAt(i, paintOf(Math.min(v, 4), (p.tint * 13.7) % 1));
      }
    }
    this.glass.forEach((g, k) => { if (g) { g.count = count.get(this.fine[k]) ?? 0; g.visible = g.count > 0 } });
    for (const m of [...this.fine, ...this.near, ...this.far, ...Object.values(this.fixed)]) { m.count = count.get(m) ?? 0; m.visible = m.count > 0; if (!m.count) continue; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true }
  }
}
let inst: StreetProps | undefined;
export const streetProps = () => (inst ??= new StreetProps());
export function PavementProps() {
  const l = useMemo(streetProps, []);
  useEffect(() => addSystem(62, () => l.update()), [l]);
  return <primitive object={l.group} />;
}
