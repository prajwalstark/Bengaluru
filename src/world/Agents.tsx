import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { QUALITY } from '../performance/LODManager';
import { CAR, CARS } from '../simulation/MetroSimulation';
import { PED_DENSITY, PedestrianSimulation } from '../simulation/PedestrianSimulation';
import { TrafficSimulation } from '../simulation/TrafficSimulation';
import { landmarkById } from '../data/landmarks';
import { toLocal } from '../navigation/CoordinateConverter';
import { useWorld } from '../state/worldStore';
import { KINDS, PEOPLE, PEOPLE_FAR, PEOPLE_MID, peopleMaterial, peopleShadow, personGirth, personScale, SEAT_HEIGHT } from './agents/people';
import { trainCar, trainMaterial } from './agents/train';
import { aboard, glassMaterial, modelOf, paintOf, type Sitter, VEH_FAR, VEH_FINE, VEH_NEAR, vehicleMaterial } from './agents/vehicles';
import { addSystem, clock, engine } from './engine';
import { metroSim } from './Landmarks';
import { U } from './materials';
import { busStops } from './StreetFurniture';
import { world } from './WorldData';
import { beamMaterial, beamShape } from './beams';

let traffic: TrafficSimulation | undefined, peds: PedestrianSimulation | undefined;
export const trafficSim = () => (traffic ??= new TrafficSimulation(busStops().map((b) => [b.x, b.z])));
/** crowd spots: open ground beside malls, temple, metro and markets */
let spots: { x: number; z: number; r: number; n: number }[] | undefined;
export function crowdSpots() {
  if (spots) return spots;
  const at = (id: string, dx: number, dz: number, r: number, n: number) => { const l = landmarkById(id)!, p = toLocal(l.lon, l.lat); return { x: p[0] + dx, z: p[1] + dz, r, n } };
  return (spots = [
    { x: 1372, z: -2100, r: 13, n: 34 }, { x: 1262, z: -2080, r: 12, n: 26 }, { x: 1318, z: -2080, r: 8, n: 12 }, at('iskcon', 58, 60, 18, 26), { x: 905, z: 2038, r: 13, n: 26 }, { x: 938, z: 2070, r: 10, n: 10 }, at('vijayanagar-market', 0, 0, 26, 44), at('vijayanagar-metro', 24, 0, 16, 26), at('mahalakshmi-metro', 16, 10, 10, 14), at('soap-metro', 16, 0, 10, 14), at('veeranjaneya', 0, 16, 12, 12), at('rajajinagar', 0, 0, 20, 18),
  ]);
}
export const pedSim = () => (peds ??= new PedestrianSimulation(trafficSim(), crowdSpots()));
/** where the traffic bubble is centred; the drive controller moves it ahead of the player */
export const agentFocus = { override: null as null | { x: number; z: number }, playerPed: null as null | { x: number; z: number }, radius: 0 };
const CAP = 1300, FINE = 60;

class AgentLayer {
  group = new THREE.Group();
  /** `fine` has cabins to look into, with `glass` over them */
  fine: THREE.InstancedMesh[]; glass: (THREE.InstancedMesh | null)[]; near: THREE.InstancedMesh[]; far: THREE.InstancedMesh[]; people: THREE.InstancedMesh[]; trains: THREE.InstancedMesh; beams: THREE.InstancedMesh;
  /** people nearer than this many metres have faces and hands; those within `portrait` have fingers and fine folds */
  detail = 34; portrait = 10;
  private fr = new THREE.Frustum(); private pv = new THREE.Matrix4(); private sph = new THREE.Sphere(); private acc = 0;
  constructor() {
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, cap: number, attr: [string, number][], color = true) => {
      const i = new THREE.InstancedMesh(g, m, cap); i.count = 0; i.frustumCulled = false; i.castShadow = true; i.receiveShadow = true; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (const [n, s] of attr) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(cap * s), s).setUsage(THREE.DynamicDrawUsage)); if (color) i.setColorAt(0, new THREE.Color()); this.group.add(i); return i;
    };
    this.fine = VEH_FINE.map((v) => mk(v.solid, vehicleMaterial, FINE, [['iState', 4]])); this.glass = VEH_FINE.map((v, k) => { if (!v.glass) return null; const m = mk(v.glass, glassMaterial, FINE, [], false), f = this.fine[k]; m.instanceMatrix = f.instanceMatrix; v.glass.setAttribute('iState', f.geometry.attributes.iState); m.castShadow = m.receiveShadow = false; return m });
    this.near = VEH_NEAR.map((g) => mk(g, vehicleMaterial, 220, [['iState', 4]])); this.far = VEH_FAR.map((g) => mk(g, vehicleMaterial, CAP, [['iState', 4]])); this.people = [...PEOPLE, ...PEOPLE_MID, ...PEOPLE_FAR].map((g, k) => { const m = mk(g, peopleMaterial, k < KINDS * 2 ? 160 : 700, [['iAnim', 4]], false); m.customDepthMaterial = peopleShadow; return m }); this.trains = mk(trainCar(), trainMaterial, 40 * CARS, [['iEnd', 1]]);
    this.beams = mk(beamShape(), beamMaterial, 500, [], false); this.beams.castShadow = this.beams.receiveShadow = false; this.beams.renderOrder = 5;
  }
  private vis(x: number, y: number, z: number, r: number) { this.sph.center.set(x, y, z); this.sph.radius = r; return this.fr.intersectsSphere(this.sph) }

  update(dt: number) {
    const s = useWorld.getState(), q = QUALITY[s.quality], cam = engine.camera, T = trafficSim(), agl = engine.agl;
    const dir = cam.getWorldDirection(new THREE.Vector3()), reach = THREE.MathUtils.clamp(agl * 1.1, 0, 520), f = agentFocus.override ?? { x: cam.position.x + dir.x * reach, z: cam.position.z + dir.z * reach };
    const R = THREE.MathUtils.clamp(330 + agl * 1.5, 380, 1100); agentFocus.radius = R;
    this.fr.setFromProjectionMatrix(this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    // fixed simulation step keeps behaviour identical at any frame rate
    this.acc = Math.min(this.acc + dt, 0.12);
    if (agl < 1300) for (const h = 1 / 30; this.acc >= h - 1e-6; this.acc -= h) {
      T.update(h, f, s.traffic, q.vehicles, R, (x, z) => !this.vis(x, world.h(x, z) + 1, z, 5));
      const pr = agl < 160 ? 210 : 0; if (pr) pedSim().update(h, cam.position.x + dir.x * Math.min(90, reach), cam.position.z + dir.z * Math.min(90, reach), PED_DENSITY[s.traffic] * q.pedestrians, pr, agentFocus.playerPed); else { pedSim().peds.length = 0; T.crossing.clear() }
    }
    this.detail = s.quality === 'low' ? 16 : s.quality === 'medium' ? 32 : 48; this.portrait = s.quality === 'low' ? 5 : s.quality === 'medium' ? 8 : 12; this.draw(T, cam, agl); this.drawTrains();
  }
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private P = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1);
  private draw(T: TrafficSimulation, cam: THREE.Camera, agl: number) {
    const nc = this.fine.map(() => 0), nn = this.near.map(() => 0), nf = this.far.map(() => 0), np = this.people.map(() => 0), see = QUALITY[useWorld.getState().quality].vehicleFine; let nb = 0; const night = U.uNight.value > 0.15, hide = useWorld.getState().mode === 'drone';
    if (agl < 1300) for (const v of T.vehicles) {
      const d = Math.hypot(v.x - cam.position.x, v.y - cam.position.y, v.z - cam.position.z); if (hide && d < 6) continue; // the drone never flies through a vehicle
      const t = modelOf(v.type, v.hue), look = d < see && nc[t] < FINE, close = d < 110 && nn[t] < 220, m = look ? this.fine[t] : close ? this.near[t] : this.far[t], c = look ? nc : close ? nn : nf; if (c[t] >= CAP) continue;
      const i = c[t]++; this.E.set(-v.pitch, v.yaw, v.type === 4 ? 0 : 0); this.M.compose(this.P.set(v.x, v.y + 0.02, v.z), this.Q.setFromEuler(this.E), this.S.setScalar(1)); m.setMatrixAt(i, this.M); m.setColorAt(i, paintOf(v.type, v.hue));
      const a = m.geometry.attributes.iState as THREE.BufferAttribute; a.setXYZW(i, v.brake, v.signal ? -v.signal : 0, v.hue, 1); if (look || close) for (const s of this.crew(v, t, look)) { const k = personScale(s.kind, s.tone); this.figure(np, s.kind, d, this.W.set(s.at[0], s.at[1] - SEAT_HEIGHT * k, s.at[2]).applyQuaternion(this.Q).add(this.P), k, 1, 0, -s.pose, s.tone) }
      if (night && d < 420 && nb < 500) { const w = v.type === 4 ? 2.2 : v.type === 5 ? 4.5 : 3.6; this.M.compose(this.P.set(v.x + Math.sin(v.yaw) * 1.6, v.y + 0.12, v.z + Math.cos(v.yaw) * 1.6), this.Q, this.S.set(w, 1, 15)); this.beams.setMatrixAt(nb++, this.M) }
    }
    this.fine.forEach((m, k) => { flush(m, nc[k]); const g = this.glass[k]; if (g) { g.count = nc[k]; g.visible = nc[k] > 0 } }); this.near.forEach((m, k) => flush(m, nn[k])); this.far.forEach((m, k) => flush(m, nf[k])); flush(this.beams, nb);
    for (const p of agl < 160 ? pedSim().peds : []) {
      const d = Math.hypot(p.x - cam.position.x, p.y - cam.position.y, p.z - cam.position.z); if (hide && d < 3) continue; this.figure(np, p.kind, d, this.P.set(p.x, p.y, p.z), personScale(p.kind, p.tone), personGirth(p.tone), p.phase, p.move, p.tone, this.Q.setFromEuler(this.E.set(0, p.yaw, 0)));
    }
    this.people.forEach((m, k) => flush(m, np[k]));
  }
  private W = new THREE.Vector3(); private riders = new WeakMap<object, { hue: number; t: number; some?: Sitter[]; full?: Sitter[] }>();
  /** who is on board; asked for every frame, worked out once */
  private crew(v: { hue: number }, t: number, all: boolean) { let c = this.riders.get(v); if (!c || c.hue !== v.hue || c.t !== t) this.riders.set(v, (c = { hue: v.hue, t })); return all ? (c.full ??= aboard(t, v.hue, true)) : (c.some ??= aboard(t, v.hue, false)) }
  /** one person at the level of detail that suits the distance */
  private figure(np: number[], kind: number, d: number, at: THREE.Vector3, k: number, girth: number, phase: number, move: number, tone: number, turn = this.Q) {
    const j = kind + KINDS * (d < this.portrait && np[kind] < 160 ? 0 : d < this.detail && np[kind + KINDS] < 160 ? 1 : 2); if (np[j] >= 700) return;
    const m = this.people[j], i = np[j]++; this.M.compose(at, turn, this.S.set(k * girth, k, k * girth)); m.setMatrixAt(i, this.M); (m.geometry.attributes.iAnim as THREE.BufferAttribute).setXYZW(i, phase, move, tone, clock.t);
  }
  private G = new THREE.Color(0x2a9a4a); private Pu = new THREE.Color(0x6b2f9e);
  private drawTrains() {
    const sim = metroSim(); let n = 0;
    for (const l of sim.lines) for (const head of sim.trains(l, clock.t)) for (let c = 0; c < CARS; c++) {
      // centre the train on its stopping point
      const s = head + l.dir * (CARS / 2 - 0.5 - c) * CAR; if (s < 10 || s > l.L - 10) continue; const a = sim.at(l, s - CAR * 0.33), b = sim.at(l, s + CAR * 0.33); if (a.tunnel || b.tunnel) continue;
      const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, y = (a.y + b.y) / 2 - 0.85, D = Math.hypot(b.x - a.x, b.z - a.z); if (n >= 40 * CARS) break;
      this.E.set(-Math.atan2(b.y - a.y, D), Math.atan2(b.x - a.x, b.z - a.z), 0); this.M.compose(this.P.set(x, y, z), this.Q.setFromEuler(this.E), this.S.setScalar(1)); this.trains.setMatrixAt(n, this.M); this.trains.setColorAt(n, l.id === 'purple' ? this.Pu : this.G);
      // +1: leading end faces +z, -1: trailing end marker; 0: middle car
      (this.trains.geometry.attributes.iEnd as THREE.BufferAttribute).setX(n, c === 0 ? l.dir : c === CARS - 1 ? l.dir : 0); n++;
    }
    flush(this.trains, n); this.trains.geometry.attributes.iEnd.needsUpdate = true;
  }
}
function flush(m: THREE.InstancedMesh, n: number) {
  m.count = n; m.visible = n > 0; if (!n) return; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
  for (const k of ['iState', 'iAnim']) if (m.geometry.attributes[k]) m.geometry.attributes[k].needsUpdate = true;
}
let layer: AgentLayer | undefined;
export const agentLayer = () => (layer ??= new AgentLayer());
export function Agents() {
  const l = useMemo(agentLayer, []);
  useEffect(() => addSystem(30, (dt) => l.update(dt)), [l]);
  return <primitive object={l.group} />;
}
