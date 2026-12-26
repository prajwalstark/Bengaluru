import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { FRONT, STRIDE } from '../workers/fronts';
import { QUALITY } from '../performance/LODManager';
import type { Chunk } from '../performance/WorldStreaming';
import { useWorld } from '../state/worldStore';
import { open } from './agents/models';
import { addSystem, engine } from './engine';
import { patchStandard, U } from './materials';

const CAP = [500, 900, 500, 900, 160, 60, 320, 240, 160, 160, 90, 140], NAMES = Object.keys(FRONT);
const hex = (l: number[]) => l.map((v) => new THREE.Color(v));
/** paint for window frames, doors, shutters, chairs and crates; the picture under it only holds light and dark */
const WOOD = hex([0x8a5a36, 0xe9e4d8, 0x6b4226, 0xd9d4c6, 0x3f5f4c, 0xc4c8c8, 0x9a6a40, 0x4d6e86, 0xefe9da, 0x7a4c2c]), DOOR = hex([0x7a4626, 0x5e341c, 0x94602f, 0x3d5a66, 0x6d3b20, 0x4d6b50, 0xa8703c, 0xcfc8b6]), SHUT = hex([0xb9bec0, 0x7f98a8, 0xa8adae, 0x8b6f56, 0x5d8290, 0xc9c5b8]), CHAIR = hex([0xf4f2ea, 0xb52a22, 0x2456a4, 0xf4f2ea, 0x2e7d4a, 0x8a5a36]), CRATE = hex([0x2a5fae, 0xc03a24, 0xd9a21c, 0x2f8a4c, 0x3a3f45]), PLAIN = hex([0xffffff]);
/** air conditioners stand out from the wall, so they are kept twice as far away */
const reach = (k: number, r: number) => (k === FRONT.ac || k === FRONT.acold ? r * 2 : r);
const PAINT = [WOOD, WOOD, WOOD, WOOD, DOOR, SHUT, PLAIN, PLAIN, PLAIN, PLAIN, CHAIR, CRATE];

/** Modelled parts of the street walls close to the viewer: whatever is in view is copied into one instanced mesh per kind. */
class FrontLayer {
  group = new THREE.Group(); meshes: THREE.InstancedMesh[] = []; items: { m: THREE.Matrix4; c: THREE.Color; x: number; y: number; z: number; k: number }[] = [];
  private cache = new WeakMap<Chunk, FrontLayer['items']>(); private at = { x: 1e9, z: 1e9, n: -1, r: 0 }; private view = new THREE.Matrix4(); private F = new THREE.Frustum(); private S = new THREE.Sphere(); private V = new THREE.Matrix4(); loading: Promise<void> | null = null;
  load() {
    return (this.loading ??= Promise.all([open<{ name: string; points: number; corners: number; at: number }[]>('/data/fronts.bin'), new THREE.TextureLoader().loadAsync('/data/fronts.webp')]).then(([{ buf, at, head }, map]) => {
      map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const mat = patchStandard(new THREE.MeshStandardMaterial({ map, roughness: 0.62, metalness: 0 }), 'fronts', { vertexHead: 'attribute float aOcc; varying float vOcc;', vertexMain: 'vOcc = aOcc;', fragHead: 'varying float vOcc;', color: 'diffuseColor.rgb *= vOcc * mix(1., .8, uWet);', rough: 'roughnessFactor *= mix(1., .55, uWet);' }), up4 = (n: number) => Math.ceil(n / 4) * 4;
      this.meshes = NAMES.map((name, k) => {
        const e = head.find((h) => h.name === name); if (!e) throw new Error(`fronts.bin has no ${name}`); const n = e.points, a = at + e.at, b = a + up4(n * 6), c = b + up4(n * 4), P = new Int16Array(buf, a, n * 3), N = new Int8Array(buf, c, n * 3), p = new Float32Array(n * 3), m = new Float32Array(n * 3);
        for (let i = 0; i < n * 3; i++) { p[i] = P[i] / 8000; m[i] = N[i] / 127 } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, b, n * 2), 2, true)); g.setAttribute('aOcc', new THREE.BufferAttribute(new Uint8Array(buf, c + n * 3, n), 1, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, c + up4(n * 4), e.corners), 1));
        const o = new THREE.InstancedMesh(g, mat, CAP[k]); o.setColorAt(0, PLAIN[0]); o.count = 0; o.frustumCulled = false; o.receiveShadow = true; o.castShadow = k >= FRONT.ac; o.raycast = () => undefined; o.visible = false; this.group.add(o); return o;
      });
    }).catch((e) => console.warn('Plain windows and doors in use:', e)));
  }
  private of(c: Chunk) {
    let l = this.cache.get(c); if (l) return l; l = []; const D = c.detail!.fronts, Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
    for (let i = 0; i < D.length; i += STRIDE) { const k = D[i], T = PAINT[k]; l.push({ k, x: D[i + 1], y: D[i + 2], z: D[i + 3], m: new THREE.Matrix4().compose(P.set(D[i + 1], D[i + 2], D[i + 3]), Q.setFromAxisAngle(Y, D[i + 4]), S.set(D[i + 5], D[i + 6], D[i + 7])), c: T[Math.floor(D[i + 8] * T.length * 0.9999) % T.length] }) } this.cache.set(c, l); return l;
  }
  update() {
    const q = QUALITY[useWorld.getState().quality], cam = engine.camera, p = cam.position, R = q.fronts, show = R > 0 && engine.agl < R * 2; U.uFronts.value = show && this.meshes.length ? R : 0; this.group.visible = show; if (!show) return; if (!this.meshes.length) { void this.load(); return }
    let n = 0; for (const c of engine.streaming.chunks.values()) if (c.detail) n++;
    const moved = n !== this.at.n || R !== this.at.r || Math.hypot(p.x - this.at.x, p.z - this.at.z) > 6;
    if (moved) { this.at = { x: p.x, z: p.z, n, r: R }; this.items = []; const h = 200; for (const c of engine.streaming.chunks.values()) if (c.detail?.fronts && Math.max(Math.abs(p.x - c.x), Math.abs(p.z - c.z)) - h < R * 2 + 6) for (const i of this.of(c)) if ((i.x - p.x) ** 2 + (i.z - p.z) ** 2 < (reach(i.k, R) + 6) ** 2) this.items.push(i); this.items.sort((a, b) => (a.x - p.x) ** 2 + (a.z - p.z) ** 2 - (b.x - p.x) ** 2 - (b.z - p.z) ** 2) }
    this.V.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (!moved && this.V.equals(this.view)) return; this.view.copy(this.V); this.F.setFromProjectionMatrix(this.V);
    const count = new Array(NAMES.length).fill(0); this.S.radius = 1.8;
    for (const i of this.items) {
      const d = Math.hypot(i.x - p.x, i.y - p.y, i.z - p.z); if (d > reach(i.k, R) || count[i.k] >= CAP[i.k]) continue; this.S.center.set(i.x, i.y + 0.8, i.z); if (d > 12 && i.k < FRONT.ac && !this.F.intersectsSphere(this.S)) continue;
      const m = this.meshes[i.k], j = count[i.k]++, E = m.instanceMatrix.array as Float32Array; i.m.toArray(E, j * 16); i.c.toArray(m.instanceColor!.array as Float32Array, j * 3);
      // frames grow out of the wall over the last metres, so nothing pops
      if (i.k < FRONT.ac) { const s = Math.min(1, (R - d) / 10); for (let a = 8; a < 11; a++) E[j * 16 + a] *= s }
    }
    this.meshes.forEach((m, k) => { m.count = count[k]; m.visible = m.count > 0; if (m.count) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true } });
  }
}
let inst: FrontLayer | undefined;
export const frontLayer = () => (inst ??= new FrontLayer());
export function Fronts() {
  const l = useMemo(frontLayer, []);
  useEffect(() => addSystem(65, () => l.update()), [l]);
  return <primitive object={l.group} />;
}
