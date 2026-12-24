import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { roadNet } from '../navigation/RoadNet';
import { QUALITY } from '../performance/LODManager';
import type { Chunk, Layer } from '../performance/WorldStreaming';
import { useWorld } from '../state/worldStore';
import { trafficSim } from './Agents';
import { addSystem, clock, engine } from './engine';
import { patchStandard, U } from './materials';
import { world } from './WorldData';

export const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, rx = 0) => paint(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), c);
export const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, c: number, s = 6) => paint(new THREE.CylinderGeometry(r1, r0, h, s).translate(x, y + h / 2, z), c);
/** glow > 0 marks lamp glass */
export function paint(g: THREE.BufferGeometry, hex: number, glow = 0) {
  const n = g.attributes.position.count, c = new THREE.Color(hex), a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b, glow], i * 4);
  g.setAttribute('aCol', new THREE.BufferAttribute(a, 4)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g;
}
export const propMat = patchStandard(new THREE.MeshStandardMaterial({ roughness: 0.6 }), 'prop', {
  vertexHead: 'attribute vec4 aCol; varying vec4 vC;', vertexMain: 'vC = aCol;', fragHead: 'varying vec4 vC;',
  color: 'diffuseColor.rgb = vC.rgb * mix(1., .7, uWet);', emissive: 'totalEmissiveRadiance += vC.rgb * vC.a * uNight;',
});
const LAMP = mergeGeometries([cyl(0.11, 0.07, 8, 0, 0, 0, 0x6d7274), box(0.09, 0.09, 1.7, 0, 7.95, 0.8, 0x6d7274), box(0.28, 0.1, 0.6, 0, 7.95, 1.75, 0x44484a), paint(new THREE.BoxGeometry(0.22, 0.05, 0.5).translate(0, 7.88, 1.75), 0xffdfae, 9)])!;
const SHELTER = mergeGeometries([
  box(5.2, 0.12, 1.9, 0, 2.62, 0, 0x2d5f8b), box(5.2, 0.3, 0.06, 0, 2.5, 0.95, 0x17456e), ...[-2.4, 2.4].flatMap((x) => [box(0.09, 2.6, 0.09, x, 1.3, -0.75, 0x8b9296), box(0.09, 2.6, 0.09, x, 1.3, 0.75, 0x8b9296)]),
  box(4.8, 1.5, 0.05, 0, 1.45, -0.8, 0x9db4bd), box(3.6, 0.07, 0.45, 0, 0.5, -0.5, 0x9a9da0), box(0.06, 0.5, 0.4, -1.5, 0.25, -0.5, 0x666a6c), box(0.06, 0.5, 0.4, 1.5, 0.25, -0.5, 0x666a6c), paint(new THREE.BoxGeometry(4.6, 0.04, 0.1).translate(0, 2.53, 0), 0xffffff, 5), paint(new THREE.BoxGeometry(0.06, 1.7, 1.1).translate(2.5, 1.4, 0), 0xd8b34a, 1.2),
])!;
const POLE = mergeGeometries([cyl(0.09, 0.08, 3.9, 0, 0, 0, 0xc8b400, 8), box(0.34, 1.05, 0.24, 0, 3.55, 0, 0x101214), box(0.05, 0.9, 0.3, -0.2, 3.55, -0.05, 0x101214)])!;

export interface SignalHead { node: number; e: number; fwd: boolean; x: number; y: number; z: number; yaw: number }
export const signalHeads: SignalHead[] = [];

const poolMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, uniforms: { uNight: U.uNight, uWet: U.uWet },
  vertexShader: 'varying vec2 v; varying float d; void main(){ v = position.xz; vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); d = -p.z; gl_Position = projectionMatrix * p; }',
  fragmentShader: 'varying vec2 v; varying float d; uniform float uNight, uWet; void main(){ float r = length(v), a = pow(max(0., 1. - r), 1.9); gl_FragColor = vec4(vec3(1., .74, .42) * a * uNight * .42 * mix(1., .75, uWet) * (1. - smoothstep(900., 2600., d)), 1.); }',
});

/** Street lamps (procedural, at kerbs of mapped roads), signals at mapped nodes, shelters at mapped stops. */
class Furniture implements Layer {
  group = new THREE.Group();
  lamps = new Map<string, { posts: THREE.InstancedMesh; pools: THREE.InstancedMesh; glow: THREE.Points }>();
  private poolGeo = (() => { const n = 5, p: number[] = [], ix: number[] = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) p.push((i / n) * 2 - 1, 0, (j / n) * 2 - 1); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; ix.push(a, a + n + 1, a + n + 2, a, a + n + 2, a + 1) } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g })();
  private glowMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: U.uNight, uH: { value: 800 } },
    vertexShader: 'uniform float uNight, uH; varying float a; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; float s = uH * 1.5 / -p.z; gl_PointSize = clamp(s, 1.6, 40.); a = uNight * min(1., s / 1.6) * (1. - smoothstep(1500., 5000., -p.z)); if (uNight < .02) gl_Position.z = 9.; }',
    fragmentShader: 'varying float a; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1., .72, .40) * a * pow(max(0., 1. - r), 2.) * 1.6, 1.); }',
  });
  add(c: Chunk) {
    const L = c.data.lamps, n = L.length / 5; if (!n) return;
    const x0 = c.x - 200, z0 = c.z - 200, posts = new THREE.InstancedMesh(LAMP, propMat, n), pools = new THREE.InstancedMesh(this.poolGeo, poolMat, n), gp = new Float32Array(n * 3), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), tilt = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const x = x0 + L[i * 5], z = z0 + L[i * 5 + 1], off = L[i * 5 + 3], main = L[i * 5 + 4], k = main ? 1 : 0.72, y = world.h(x, z) + off;
      // the arm reaches out over the carriageway
      const dir = L[i * 5 + 2] + Math.PI / 2; q.setFromAxisAngle(Y, dir); posts.setMatrixAt(i, m.compose(p.set(x, y + 0.1, z), q, s.setScalar(k)));
      const hx = x + Math.sin(dir) * 1.75 * k, hz = z + Math.cos(dir) * 1.75 * k, R = main ? 13 : 9; gp.set([hx, y + 7.9 * k, hz], i * 3);
      nrm.set(world.h(hx - 4, hz) - world.h(hx + 4, hz), 8, world.h(hx, hz - 4) - world.h(hx, hz + 4)).normalize(); tilt.setFromUnitVectors(Y, off > 1 ? Y : nrm); pools.setMatrixAt(i, m.compose(p.set(hx, world.h(hx, hz) + off + 0.22, hz), tilt, s.set(R, 1, R)));
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(gp, 3)); const glow = new THREE.Points(g, this.glowMat);
    posts.computeBoundingSphere(); pools.computeBoundingSphere(); pools.renderOrder = 4; glow.renderOrder = 6; this.group.add(posts, pools, glow); this.lamps.set(c.key, { posts, pools, glow });
  }
  drop(c: Chunk) { const l = this.lamps.get(c.key); if (!l) return; for (const m of [l.posts, l.pools, l.glow]) this.group.remove(m); l.posts.dispose(); l.pools.dispose(); l.glow.geometry.dispose(); this.lamps.delete(c.key) }

  poles: THREE.InstancedMesh; bulbs: THREE.InstancedMesh; stops: THREE.InstancedMesh;
  constructor() {
    const net = roadNet(), r = net.r, m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    for (const node of r.signals) for (const e of net.adj[node]) {
      const fwd = r.eB[e] === node; if (!net.drivable(e) || !net.allows(e, fwd) || net.len(e) < 12 || r.eCls[e] > 5) continue;
      const at = net.at(e, net.len(e) - Math.min(net.trim[node], net.len(e) * 0.4) - 0.5, fwd, -net.width(e) / 2 - 0.5); signalHeads.push({ node, e, fwd, x: at.x, y: at.y + 0.1, z: at.z, yaw: Math.atan2(-at.dx, -at.dz) });
    }
    const n = signalHeads.length; this.poles = new THREE.InstancedMesh(POLE, propMat, n); this.bulbs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.125, 10), new THREE.MeshBasicMaterial({ toneMapped: false }), n * 3);
    signalHeads.forEach((h, i) => { q.setFromAxisAngle(Y, h.yaw); this.poles.setMatrixAt(i, m.compose(p.set(h.x, h.y, h.z), q, s)); for (let k = 0; k < 3; k++) { this.bulbs.setMatrixAt(i * 3 + k, m.compose(p.set(h.x + Math.sin(h.yaw) * 0.13, h.y + 3.88 - k * 0.33, h.z + Math.cos(h.yaw) * 0.13), q, s)); this.bulbs.setColorAt(i * 3 + k, new THREE.Color(0)) } });
    const bs = busStops(); this.stops = new THREE.InstancedMesh(SHELTER, propMat, bs.length); bs.forEach((b, i) => this.stops.setMatrixAt(i, m.compose(p.set(b.x, b.y, b.z), q.setFromAxisAngle(Y, b.yaw), s)));
    for (const o of [this.poles, this.bulbs, this.stops]) { o.frustumCulled = false; this.group.add(o) } this.stops.castShadow = this.poles.castShadow = true; this.stops.receiveShadow = true;
  }
  private col = new THREE.Color(); private lastT = -1;
  update() {
    const q = QUALITY[useWorld.getState().quality], agl = engine.agl, low = agl < 260;
    for (const c of engine.streaming.chunks.values()) { const l = this.lamps.get(c.key); if (!l) continue; l.posts.visible = c.dist < q.lampRadius * 1.6 && low; l.pools.visible = U.uNight.value > 0.02 && c.dist < Math.max(1200, q.lampRadius * 3); l.posts.castShadow = c.dist < 120 }
    this.stops.visible = this.poles.visible = low; this.glowMat.uniforms.uH.value = engine.renderer.domElement.height;
    const T = Math.floor(clock.t * 4); if (T === this.lastT) return; this.lastT = T; const sig = trafficSim().signals, ON = [[4, 0.1, 0.05], [4, 1.9, 0.1], [0.1, 3.4, 0.9]];
    signalHeads.forEach((h, i) => { const st = sig.state(h.node, h.e, h.fwd, trafficSim().time), on = st === 0 ? 2 : st === 1 ? 1 : 0; for (let k = 0; k < 3; k++) this.bulbs.setColorAt(i * 3 + k, k === on ? this.col.setRGB(ON[k][0], ON[k][1], ON[k][2]) : this.col.setRGB(ON[k][0] * 0.012, ON[k][1] * 0.012, ON[k][2] * 0.012)) }); this.bulbs.instanceColor!.needsUpdate = true;
  }
}
export interface BusStop { name: string; x: number; y: number; z: number; yaw: number }
let stopsCache: BusStop[] | undefined;
/** mapped stops, nudged off the carriageway and turned to face it */
export function busStops(): BusStop[] {
  if (stopsCache) return stopsCache; const net = roadNet(); stopsCache = [];
  for (const [name, kind, x, z] of world.pois.osm) {
    if (kind !== 'bus_stop') continue; const h = net.nearest(x, z, (e) => net.drivable(e) && !(net.r.eFlags[e] & 64), 40); if (!h || h.d > 30) continue;
    let dx = x - h.x, dz = z - h.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; const want = net.width(h.e) / 2 + 1.6, X = h.x + dx * want, Z = h.z + dz * want; if (world.obstacle(X, Z) > 14) continue;
    stopsCache.push({ name: name || 'Bus stop', x: X, y: world.h(X, Z) + 0.14, z: Z, yaw: Math.atan2(-dx, -dz) });
  }
  return stopsCache;
}
let inst: Furniture | undefined;
export const furniture = () => (inst ??= new Furniture());
export function StreetFurniture() {
  const l = useMemo(furniture, []);
  useEffect(() => { const a = engine.streaming.addLayer(l), b = addSystem(61, () => l.update()); return () => { a(); b() } }, [l]);
  return <primitive object={l.group} />;
}
