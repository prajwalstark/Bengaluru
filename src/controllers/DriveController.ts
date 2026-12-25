import * as THREE from 'three';
import type { DynamicRayCastVehicleController } from '@dimforge/rapier3d-compat';
import { groups, G_PLAYER, G_STATIC, G_TRAFFIC, physics, RAPIER } from '../physics/PhysicsWorld';
import { roadNet } from '../navigation/RoadNet';
import { VSPEC } from '../simulation/TrafficSimulation';
import { agentFocus, trafficSim } from '../world/Agents';
import { personScale, SEAT_HEIGHT, sitting } from '../world/agents/people';
import { aboard, glassMaterial, MOTORCYCLE, ownModel, vehicleMaterial } from '../world/agents/vehicles';
import { U } from '../world/materials';
import { world } from '../world/WorldData';
import { type Controller, lookAtQuat, makePose, type Pose } from './CameraController';
import { axis, down, input } from './input';
import { groundUnderView } from './WalkController';
import { beamMaterial, beamShape } from '../world/beams';

export interface CarSpec { id: string; label: string; type: number; hue: number; mass: number; hx: number; hy: number; hz: number; wx: number; wzF: number; wzR: number; r: number; power: number; vmax: number; seat: [number, number, number]; gears: number[] }
export const CARS: CarSpec[] = [
  { id: 'hatch', label: 'Hatchback', type: 0, hue: 0.45, mass: 950, hx: 0.8, hy: 0.38, hz: 1.8, wx: 0.72, wzF: 1.15, wzR: -1.15, r: 0.31, power: 5200, vmax: 38, seat: [-0.36, 1.2, 0.05], gears: [0, 5.5, 11, 17, 25, 40] },
  { id: 'suv', label: 'SUV', type: 2, hue: 0.1, mass: 1500, hx: 0.88, hy: 0.45, hz: 2.15, wx: 0.8, wzF: 1.36, wzR: -1.36, r: 0.31, power: 8800, vmax: 42, seat: [-0.4, 1.42, 0.1], gears: [0, 5, 10.5, 17, 25, 43] },
  { id: 'auto', label: 'Auto-rickshaw', type: 3, hue: 0.5, mass: 480, hx: 0.62, hy: 0.42, hz: 1.25, wx: 0.55, wzF: 0.98, wzR: -0.85, r: 0.23, power: 1500, vmax: 15.5, seat: [0, 1.32, 0.12], gears: [0, 3.5, 7.5, 11.5, 16] },
  { id: 'bike', label: 'Motorcycle', type: 4, hue: 0.2, mass: 230, hx: 0.3, hy: 0.35, hz: 0.9, wx: 0.32, wzF: 0.62, wzR: -0.6, r: 0.29, power: 1500, vmax: 32, seat: [0, 1.58, 0.0], gears: [0, 6, 12, 19, 27, 34] },
];

export const driveGroup = new THREE.Group();
const headlight = new THREE.Mesh(beamShape(), beamMaterial); headlight.renderOrder = 5;
const windscreen = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uRain: U.uRain },
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec2 v; uniform float uTime, uRain; float h(vec2 p){ return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); }
    float drops(vec2 p, float s, float fall){ p *= s; p.y += uTime * fall * (.4 + h(vec2(floor(p.x), 3.))); vec2 g = floor(p), f = fract(p) - .5; float r = h(g), k = fract(r * 13. + uTime * .35); f += (vec2(h(g + 1.), h(g + 2.)) - .5) * .6; float d = length(f * vec2(1., .75)); return step(r, uRain * .75) * smoothstep(.2, .1, d) * smoothstep(1., .5, k) * (.35 + .65 * smoothstep(.0, .14, f.y + .05)); }
    void main(){ vec2 p = v * vec2(2.2, 1.); float a = drops(p, 26., 0.) + drops(p + 3., 15., .7) * .9; float w = sin(uTime * 3.4) * 1.05, sw = 1.; for (int i = 0; i < 2; i++) { vec2 o = v - vec2(.28 + float(i) * .42, -.12); float an = atan(o.x * 2.2, o.y), rr = length(o * vec2(2.2, 1.)); if (rr < 1.05) { float since = abs(an - w); sw = min(sw, smoothstep(0., .9, since)); if (since < .014) { gl_FragColor = vec4(.01, .01, .012, .95 * step(.02, uRain)); return; } } }
      gl_FragColor = vec4(vec3(.72, .78, .84), clamp(a * mix(.25, 1., sw), 0., 1.) * .5 * step(.02, uRain)); }`,
});

/** Player vehicle on Rapier's ray-cast suspension, with chase and cockpit cameras and an optional route autopilot. */
export class DriveController implements Controller {
  pose = makePose();
  spec = CARS[0];
  cockpit = false;
  pos = new THREE.Vector3(); quat = new THREE.Quaternion(); yaw = 0;
  speed = 0; odo = 0; gear = 1; reverse = false; rpm = 0; throttle = 0; braking = 0; steer = 0; horn = false; hits = 0;
  spawn: { x: number; z: number } | null = null;
  /** passenger or delivery box on board */
  private glass: THREE.InstancedMesh | null = null;
  load = false; setLoad(on: boolean) { if (on === this.load) return; this.load = on; if (this.mesh) this.dress() }
  /** keeps the brakes on: the countdown of a timed drive, or a passenger getting in */
  hold = false;
  /** follow this polyline automatically while no driving key is pressed */
  route: { pts: [number, number, number][]; i: number; on: boolean } | null = null;
  private body: RAPIER.RigidBody | null = null; private ctl: DynamicRayCastVehicleController | null = null;
  private mesh: THREE.InstancedMesh | null = null; private cab = new THREE.Group(); private wheelMesh: THREE.Object3D;
  private camYaw = 0; private orbit = new THREE.Vector2(); private look = new THREE.Vector2(); private idle = 0; private acc = 0; private ready = false; private dist = 7.2; private boom = 7.2; private cam = new THREE.Vector3(); private stuck = 0; private jam = 0; private back = 0; private tries = 0; private heldAt = 0; private lean = 0;

  constructor() {
    const dark = new THREE.MeshStandardMaterial({ color: 0x16181b, roughness: 0.85 }), trim = new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.6 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); this.cab.add(o); return o };
    // coordinates relative to the driver's eye: +z forward, -x right
    add(new THREE.BoxGeometry(1.5, 0.2, 0.5), dark, 0.36, -0.44, 0.82, -0.12); add(new THREE.BoxGeometry(1.5, 0.3, 0.1), trim, 0.36, -0.62, 0.62); add(new THREE.BoxGeometry(0.36, 0.09, 0.16), dark, 0, -0.32, 0.7);
    for (const x of [-0.42, 1.14]) add(new THREE.BoxGeometry(0.055, 0.95, 0.07), dark, x, 0.06, 0.62, -0.62, x < 0 ? -0.08 : 0.08); add(new THREE.BoxGeometry(1.6, 0.06, 0.12), dark, 0.36, 0.42, 0.34); add(new THREE.BoxGeometry(0.24, 0.07, 0.03), trim, 0.36, 0.27, 0.5);
    const w = new THREE.Group(); w.add(new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.016, 8, 28), dark)); const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.035, 0.02), trim), s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 14), trim); s2.rotation.x = Math.PI / 2; w.add(s1, s2); const tilt = new THREE.Group(); tilt.position.set(0, -0.36, 0.5); tilt.rotation.x = 0.42; tilt.add(w); this.cab.add(tilt); this.wheelMesh = w;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 0.8), windscreen); glass.position.set(0.36, 0.02, 0.62); glass.rotation.set(0.6, Math.PI, 0, 'YXZ'); glass.renderOrder = 30; this.cab.add(glass);
    this.cab.visible = false; driveGroup.add(this.cab); driveGroup.visible = false;
  }
  setCar(id: string) { const s = CARS.find((c) => c.id === id); if (!s || s === this.spec) return; this.spec = s; this.dress(); if (this.body) this.rebuild() }
  private dress() {
    if (this.mesh) { driveGroup.remove(this.mesh); this.mesh.geometry.dispose(); if (this.glass) this.glass.geometry.dispose(); this.mesh.clear(); this.glass = null }
    const { solid: g, glass } = ownModel(this.spec.id, this.spec.type, this.load); g.setAttribute('iState', new THREE.InstancedBufferAttribute(new Float32Array(4), 4)); const m = new THREE.InstancedMesh(g, vehicleMaterial, 1);
    m.setMatrixAt(0, new THREE.Matrix4()); m.setColorAt(0, new THREE.Color(0xc4741c)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.mesh = m; driveGroup.add(m);
    if (glass) { glass.setAttribute('iState', g.attributes.iState); const q = new THREE.InstancedMesh(glass, glassMaterial, 1); q.setMatrixAt(0, new THREE.Matrix4()); q.frustumCulled = false; this.glass = q; m.add(q) }
    aboard(this.spec.id === 'bike' ? MOTORCYCLE : this.spec.type, 0.31, true, this.spec.id === 'auto' && this.load).slice(0, this.spec.id === 'auto' ? 2 : 1).forEach((q, i) => { const p = sitting(i, q.kind, q.pose, q.tone); p.position.set(q.at[0], q.at[1] - SEAT_HEIGHT * personScale(q.kind, q.tone), q.at[2]); m.add(p) });
    headlight.scale.set(this.spec.id === 'bike' ? 2.6 : 4.2, 1, 19); headlight.position.set(0, 0.12, this.spec.hz); m.add(headlight);
  }
  /** nearest lane, facing the legal way; prefers the way the camera is looking */
  static lane(x: number, z: number, yaw = 0) {
    const net = roadNet(), h = net.nearest(x, z, (e) => net.drivable(e) && net.r.eCls[e] <= 7 && net.width(e) >= 4.5 && net.len(e) > 14, 500); if (!h) return { x, y: world.h(x, z), z, yaw };
    const d = net.at(h.e, h.s), along = d.dx * -Math.sin(yaw) + d.dz * -Math.cos(yaw), fwd = net.allows(h.e, true) && (along >= 0 || !net.allows(h.e, false)), L = net.len(h.e), s = Math.min(L - 5, Math.max(5, fwd ? h.s : L - h.s)), p = net.at(h.e, s, fwd, net.laneOffset(h.e, 0));
    return { x: p.x, y: p.y, z: p.z, yaw: Math.atan2(p.dx, p.dz) };
  }
  enter(from: Pose) {
    const agl = from.pos.y - world.h(from.pos.x, from.pos.z), [x, z] = this.spawn ? [this.spawn.x, this.spawn.z] : agl < 6 ? [from.pos.x, from.pos.z] : groundUnderView(from); this.spawn = null;
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(from.quat); this.place(DriveController.lane(x, z, Math.atan2(-f.x, -f.z)));
    if (!this.mesh) this.dress(); driveGroup.visible = true; this.odo = 0; this.hits = 0; this.pose.fov = 62;
    void physics.init().then(() => this.rebuild());
  }
  private place(p: { x: number; y: number; z: number; yaw: number }) {
    this.pos.set(p.x, p.y + 0.55, p.z); this.yaw = p.yaw; this.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw); this.ready = false; this.speed = 0; this.steer = 0; this.camYaw = p.yaw; this.orbit.set(0, 0); this.stuck = 0; this.camera(0);
  }
  private rebuild() {
    const s = this.spec, W = physics.w; if (this.ctl) { W.removeVehicleController(this.ctl); this.ctl = null } if (this.body) W.removeRigidBody(this.body);
    const b = (this.body = W.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(this.pos.x, this.pos.y, this.pos.z).setRotation(this.quat).setAngularDamping(1.6).setLinearDamping(0.02).setCcdEnabled(true).setCanSleep(false)));
    // body origin sits at the wheel contact plane; mass is kept low so it corners without tipping
    W.createCollider(RAPIER.ColliderDesc.cuboid(s.hx, s.hy, s.hz).setTranslation(0, s.hy + 0.3, 0).setMass(0).setFriction(0.25).setRestitution(0.1).setCollisionGroups(groups(G_PLAYER, G_STATIC | G_TRAFFIC)), b);
    b.setAdditionalMassProperties(s.mass, { x: 0, y: 0.32, z: 0 }, { x: s.mass * 0.9, y: s.mass * 1.0, z: s.mass * (s.id === 'bike' ? 2 : 0.45) }, { x: 0, y: 0, z: 0, w: 1 }, true);
    const c = (this.ctl = W.createVehicleController(b)); c.indexUpAxis = 1; c.setIndexForwardAxis = 2;
    [[s.wx, s.wzF], [-s.wx, s.wzF], [s.wx, s.wzR], [-s.wx, s.wzR]].forEach(([x, z], i) => { c.addWheel({ x, y: s.r + 0.25, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, 0.27, s.r); c.setWheelSuspensionStiffness(i, 34); c.setWheelMaxSuspensionTravel(i, 0.16); c.setWheelSuspensionCompression(i, 3.6); c.setWheelSuspensionRelaxation(i, 4.4); c.setWheelMaxSuspensionForce(i, s.mass * 40); c.setWheelFrictionSlip(i, 2.4); c.setWheelSideFrictionStiffness(i, 1) });
    this.ready = false;
  }
  exit() { driveGroup.visible = false; this.hold = false; agentFocus.override = null; trafficSim().player = null; if (this.ctl) { physics.w.removeVehicleController(this.ctl); this.ctl = null } if (this.body) { physics.w.removeRigidBody(this.body); this.body = null } }
  /** put the car back on the nearest lane, wheels down */
  reset() {
    const T = trafficSim(); T.vehicles = T.vehicles.filter((v) => Math.hypot(v.x - this.pos.x, v.z - this.pos.z) > 12);
    this.place(DriveController.lane(this.pos.x, this.pos.z, this.yaw + Math.PI)); if (this.body) { this.body.setTranslation(this.pos, true); this.body.setRotation(this.quat, true); this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true) }
  }
  /** put the car on the route a little further on, at the height of the road it follows, flyovers included */
  private rejoin(p: number[][], i: number) {
    let d = 0; while (i < p.length - 3 && d < 9) { d += Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][2] - p[i][2]); i++ }
    this.reset(); this.place({ x: p[i][0], y: p[i][1], z: p[i][2], yaw: Math.atan2(p[i + 1][0] - p[i][0], p[i + 1][2] - p[i][2]) }); this.body?.setTranslation(this.pos, true); this.body?.setRotation(this.quat, true);
    const T = trafficSim(); T.vehicles = T.vehicles.filter((v) => Math.hypot(v.x - this.pos.x, v.z - this.pos.z) > 12); this.jam = this.tries = 0; this.rejoins++;
  }
  /** how often the route follower had to be put back on the road */
  rejoins = 0;
  /** stand at an exact point, for the start of a timed drive */
  putAt(p: { x: number; y: number; z: number; yaw: number }) { this.pos.set(p.x, p.y, p.z); this.reset(); this.place(p); this.body?.setTranslation(this.pos, true); this.body?.setRotation(this.quat, true) }
  teleport(x: number, z: number) { this.pos.set(x, 0, z); this.reset() }

  private pilot(): { th: number; br: number; st: number } | null {
    const r = this.route; if (!r?.on) return null; const p = r.pts; let bd = 1e9, bi = r.i;
    for (let i = Math.max(0, r.i - 3); i < Math.min(p.length, r.i + 30); i++) { const d = Math.hypot(p[i][0] - this.pos.x, p[i][2] - this.pos.z); if (d < bd) { bd = d; bi = i } } r.i = bi;
    if (bi >= p.length - 2) { r.on = false; return { th: 0, br: 1, st: 0 } }
    const ahead = (m: number) => { let i = bi, d = 0; while (i < p.length - 1 && d < m) { d += Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][2] - p[i][2]); i++ } return p[i] }, err = (q: number[]) => { const a = Math.atan2(q[0] - this.pos.x, q[2] - this.pos.z) - this.yaw; return Math.atan2(Math.sin(a), Math.cos(a)) };
    const e = err(ahead(4.5 + Math.abs(this.speed) * 0.55)), bend = Math.max(Math.abs(e), Math.abs(err(ahead(9 + Math.abs(this.speed) * 1.7)))), left = (p.length - bi) * 6;
    let want = Math.min(13.5, this.spec.vmax * 0.8) / (1 + bend * 3.6); if (left < 40) want = Math.min(want, 2 + left * 0.18);
    // hold behind traffic and at red lights
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    for (const v of trafficSim().vehicles) {
      const dx = v.x - this.pos.x, dz = v.z - this.pos.z, f = dx * sin + dz * cos; if (f < 0 || Math.hypot(dx, dz) > 32) continue;
      // measure against the path ahead, not the bonnet, so bends and turns are covered
      let along = f, lat = Math.abs(dx * cos - dz * sin); for (let i = bi, d = 0; i < Math.min(p.length - 1, bi + 7); i++) { const sx = p[i + 1][0] - p[i][0], sz = p[i + 1][2] - p[i][2], l = Math.hypot(sx, sz) || 1, t = THREE.MathUtils.clamp(((v.x - p[i][0]) * sx + (v.z - p[i][2]) * sz) / l, 0, l), q = Math.hypot(v.x - p[i][0] - (sx / l) * t, v.z - p[i][2] - (sz / l) * t); if (q < lat) { lat = q; along = Math.max(d + t, 0) } d += l }
      const sp = VSPEC[v.type], c = Math.abs(Math.cos(v.yaw - this.yaw)), half = (sp[1] / 2) * c + (sp[0] / 2) * (1 - c), long = (sp[0] / 2) * c + (sp[1] / 2) * (1 - c);
      // an oncoming vehicle passes with less room than one being followed
      if (lat < half + this.spec.hx + (Math.cos(v.yaw - this.yaw) < -0.5 ? -0.25 : 0.35)) want = Math.min(want, Math.max(0, Math.max(0, v.v * Math.cos(v.yaw - this.yaw)) + (along - long - this.spec.hz - 2.2) * 0.5));
    }
    const net = roadNet(), h = net.nearest(this.pos.x, this.pos.z, (q) => net.drivable(q), 40); if (h) { const o = net.at(h.e, h.s), fwd = o.dx * sin + o.dz * cos > 0, node = fwd ? net.r.eB[h.e] : net.r.eA[h.e], rem = (fwd ? net.len(h.e) - h.s : h.s) - net.trim[node]; if (net.signal[node] && net.len(h.e) > 22 && rem > -2 && rem < 32 && trafficSim().signals.state(node, h.e, fwd, trafficSim().time) === 2) want = Math.min(want, Math.max(0, (rem - 3.5) * 0.45)) }
    for (const [e2, list] of trafficSim().crossing) if (h && e2 === h.e) for (const s of list) { const q = net.at(e2, s), f = (q.x - this.pos.x) * sin + (q.z - this.pos.z) * cos; if (f > 0 && f < 20) want = Math.min(want, Math.max(0, (f - 6) * 0.5)) }
    // held by something solid: back off and steer around it, and only then rejoin the route past it.
    // boxed in by traffic for longer than any red light lasts: rejoin as well, or the trip would never end
    if (this.back > 0) { this.back -= 1 / 60; return { th: -0.8, br: 0, st: this.tries % 2 ? 0.7 : -0.7 } }
    if (this.speed < 0.3 && want > 2) this.stuck += 1 / 60; else this.stuck = 0; if (bi > this.heldAt + 4 || bi < this.heldAt - 8) this.tries = 0; this.jam = this.speed < 0.5 ? this.jam + 1 / 60 : 0;
    if (this.stuck > 1.5 && this.tries < 2) { this.tries++; this.heldAt = bi; this.stuck = 0; this.back = 1.6 } else if (this.stuck > 1.5 || this.jam > 90) { this.rejoin(p, bi); return { th: 0, br: 1, st: 0 } }
    const dv = want - this.speed;
    return { th: dv > 0 ? Math.min(1, dv * 0.45) : 0, br: dv < -0.8 ? Math.min(1, -dv * 0.3) : 0, st: THREE.MathUtils.clamp(e * 1.5, -1, 1) };
  }

  update(dt: number) {
    let f = axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) - input.stick.y, s = axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) - input.stick.x; const hand = down('Space'); this.horn = down('KeyH');
    if (this.route?.on && (f || s || hand)) this.route.on = false;
    if (input.dx || input.dy) { if (this.cockpit) { this.look.x = THREE.MathUtils.clamp(this.look.x - input.dx * 0.003, -2, 2); this.look.y = THREE.MathUtils.clamp(this.look.y - input.dy * 0.003, -0.7, 0.6) } else { this.orbit.x -= input.dx * 0.004; this.orbit.y = THREE.MathUtils.clamp(this.orbit.y + input.dy * 0.003, -0.15, 1.1) } this.idle = 0 } else this.idle += dt;
    if (this.idle > 1.6 && this.speed > 2) { const k = Math.exp(-dt * 1.6); this.orbit.multiplyScalar(k); this.look.multiplyScalar(k) } if (input.wheel) this.dist = THREE.MathUtils.clamp(this.dist * (1 + input.wheel * 0.07), 4, 22);
    const b = this.body, c = this.ctl;
    if (b && c && physics.prepare(this.pos.x, this.pos.z)) {
      if (!this.ready) { physics.w.step(); this.ready = true; const g = physics.ray(new THREE.Vector3(this.pos.x, this.pos.y + 1, this.pos.z), new THREE.Vector3(0, -1, 0), 5); if (g < 5) { this.pos.y += 1 - g + 0.08; b.setTranslation(this.pos, true) } }
      physics.syncTraffic(this.pos.x, this.pos.z); this.acc = Math.min(this.acc + dt, 0.1);
      while (this.acc >= 1 / 60) {
        const h = 1 / 60; this.acc -= h; let brake = 0, drive = 0; const auto = this.hold ? { th: 0, br: 1, st: 0 } : this.pilot(); if (auto) { f = auto.th; s = auto.st; brake = auto.br }
        const v = this.speed, sp = this.spec, wet = 1 - U.uWet.value * 0.22;
        if (!auto && f < 0 && v > 0.6) { brake = -f; f = 0 } else if (!auto && f > 0 && v < -0.6) { brake = f; f = 0 }
        this.reverse = v < -0.4 || (f < 0 && v < 0.6); drive = f >= 0 ? f * sp.power * Math.max(0, 1 - Math.pow(Math.max(0, v) / sp.vmax, 2)) : f * sp.power * 0.6 * Math.max(0, 1 - Math.abs(v) / 7);
        this.throttle = Math.abs(f); this.braking = brake || (hand ? 1 : 0);
        // steering eases off with speed
        const lim = 0.6 / (1 + Math.abs(v) * 0.075), goal = THREE.MathUtils.clamp(s, -1, 1) * lim; this.steer += THREE.MathUtils.clamp(goal - this.steer, -h * 2.4, h * 2.4);
        const roll = f === 0 && !brake ? sp.mass * 0.0006 : 0; for (let i = 0; i < 4; i++) { c.setWheelEngineForce(i, i > 1 ? drive / 2 : 0); c.setWheelBrake(i, brake * sp.mass * 0.075 * wet + roll + (hand && i > 1 ? sp.mass * 0.09 : 0)); c.setWheelFrictionSlip(i, 2.4 * wet * (hand && i > 1 ? 0.45 : 1)) } c.setWheelSteering(0, this.steer); c.setWheelSteering(1, this.steer);
        const v0 = b.linvel(); c.updateVehicle(h, undefined, groups(G_PLAYER, G_STATIC)); physics.w.step(); const v1 = b.linvel(); if (Math.hypot(v1.x - v0.x, v1.z - v0.z) > 2.2) this.hits++;
        // aerodynamic drag plus an upright assist so a clipped kerb never ends the trip
        const q = b.rotation(), up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat.set(q.x, q.y, q.z, q.w)); if (up.y < 0.85) b.applyTorqueImpulse({ x: up.z * sp.mass * 0.12, y: 0, z: -up.x * sp.mass * 0.12 }, true);
        const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(this.quat); this.speed = v1.x * fw.x + v1.y * fw.y + v1.z * fw.z; this.yaw = Math.atan2(fw.x, fw.z); this.odo += Math.abs(this.speed) * h; const t = b.translation(); this.pos.set(t.x, t.y, t.z);
        if (up.y < 0.2) { this.stuck += h; if (this.stuck > 2) this.reset() }
      }
      if (this.pos.y < world.h(this.pos.x, this.pos.z) - 5) this.reset();
    }
    const g = this.spec.gears, a = Math.abs(this.speed); let k = 1; while (k < g.length - 1 && a > g[k]) k++; this.gear = k; this.rpm = 900 + 4300 * THREE.MathUtils.clamp((a - g[k - 1] * 0.55) / (g[k] - g[k - 1] * 0.55), 0, 1) * (a > 0.3 ? 1 : 0) + this.throttle * 500;
    this.camera(dt);
    agentFocus.override = { x: this.pos.x + Math.sin(this.yaw) * 90, z: this.pos.z + Math.cos(this.yaw) * 90 }; agentFocus.playerPed = { x: this.pos.x, z: this.pos.z }; trafficSim().player = { x: this.pos.x, z: this.pos.z, v: Math.max(0, this.speed), yaw: this.yaw };
  }
  private camera(dt: number) {
    const m = this.mesh, lean = this.spec.id === 'bike' ? THREE.MathUtils.clamp(-this.steer * Math.abs(this.speed) * 0.16, -0.5, 0.5) : 0; this.lean += (lean - this.lean) * Math.min(1, dt * 6);
    if (m) { m.position.copy(this.pos); m.quaternion.copy(this.quat).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.lean)); m.visible = !(this.cockpit && this.spec.id !== 'bike'); (m.geometry.attributes.iState as THREE.BufferAttribute).setXYZW(0, this.braking > 0.05 ? 1 : 0, 0, 0, 1); m.geometry.attributes.iState.needsUpdate = true }
    const [sx, sy, sz] = this.spec.seat; this.cab.visible = this.cockpit && this.spec.id !== 'bike'; this.wheelMesh.rotation.z = this.steer * 5;
    if (this.cockpit) {
      const e = new THREE.Vector3(sx, sy, sz).applyQuaternion(this.quat).add(this.pos); this.cab.position.copy(e); this.cab.quaternion.copy(this.quat); this.pose.pos.copy(e);
      this.pose.quat.copy(this.quat).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.look.y - 0.05, Math.PI + this.look.x, 0, 'YXZ'))); this.pose.fov = 70; return;
    }
    this.pose.fov = 58 + Math.min(12, Math.abs(this.speed) * 0.4); let d = this.yaw - this.camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.camYaw += d * (dt ? 1 - Math.exp(-dt * 4.2) : 1);
    const y = this.camYaw + this.orbit.x, el = 0.24 + this.orbit.y, tgt = new THREE.Vector3(this.pos.x, this.pos.y + 1.25, this.pos.z), dir = new THREE.Vector3(-Math.sin(y) * Math.cos(el), Math.sin(el), -Math.cos(y) * Math.cos(el)); let r = this.dist + Math.abs(this.speed) * 0.06;
    if (physics.ok && this.ready) r = Math.max(1.8, Math.min(r, physics.ray(tgt, dir, r + 0.4) - 0.4, physics.sweep(tgt, dir, r, 0.4)));
    this.boom = !dt || r < this.boom ? r : this.boom + (r - this.boom) * (1 - Math.exp(-dt * 3)); r = this.boom; // in at once, back out gently
    const want = tgt.clone().addScaledVector(dir, r); want.y = Math.max(want.y, world.h(want.x, want.z) + 0.5);
    this.cam.copy(want); this.pose.pos.copy(this.cam); lookAtQuat(this.cam, tgt.add(new THREE.Vector3(Math.sin(this.yaw) * 2, 0, Math.cos(this.yaw) * 2)), this.pose.quat);
  }
}
export const drive = new DriveController();
