import * as THREE from 'three';
import { groups, G_PLAYER, G_STATIC, G_TRAFFIC, physics, RAPIER } from '../physics/PhysicsWorld';
import { roadNet } from '../navigation/RoadNet';
import { agentFocus } from '../world/Agents';
import { INTERIORS } from '../world/landmarks/models';
import { shelter } from '../world/Rain';
import { world } from '../world/WorldData';
import { type Controller, lookQuat, makePose, type Pose, yawPitch } from './CameraController';
import { axis, down, input } from './input';

const HALF = 0.5, RAD = 0.32, EYE = 1.62, FOOT = HALF + RAD;

/** ground point the camera is looking at, clamped to a sensible distance */
export function groundUnderView(p: Pose, max = 600): [number, number] {
  const d = new THREE.Vector3(0, 0, -1).applyQuaternion(p.quat); if (d.y > -0.05) d.y = -0.05; d.normalize();
  for (let t = 0; t < max; t += 5) { const x = p.pos.x + d.x * t, z = p.pos.z + d.z * t; if (p.pos.y + d.y * t < world.h(x, z)) return [x, z] }
  const h = Math.min(max, 150); return [p.pos.x + d.x * h, p.pos.z + d.z * h];
}

/** On-foot exploration with a Rapier character capsule. */
export class WalkController implements Controller {
  pose = makePose();
  pos = new THREE.Vector3(); // feet
  yaw = 0; pitch = 0; third = false;
  speed = 0; grounded = false; phase = 0; stride = 0; bodyYaw = 0;
  /** set before entering to choose where to appear */
  spawn: { x: number; z: number; yaw?: number } | null = null;
  auto: { path: [number, number][]; i: number } | null = null;
  private vy = 0; private body: RAPIER.RigidBody | null = null; private col!: RAPIER.Collider; private cc!: RAPIER.KinematicCharacterController; private dist = 3.4; private vel = new THREE.Vector2(); private settled = false; private acc = 0; private last = new THREE.Vector3();
  steps = 0; private blocked = 0;

  /** closest footpath spot to a point, away from the traffic lanes */
  static footpath(x: number, z: number) {
    const net = roadNet(), h = net.nearest(x, z, (e) => (net.r.eFlags[e] & 4) !== 0 && !(net.r.eFlags[e] & (16 | 64)), 400); if (!h) return { x, z, yaw: 0 };
    let best = { x: h.x, z: h.z, yaw: 0, d: 1e9 }; const w = net.r.eCls[h.e] >= 8 ? 0 : net.width(h.e) / 2 + 1;
    for (const s of [-1, 1]) for (const extra of [0, 1.2, -1.6]) { const p = net.at(h.e, h.s, true, s * Math.max(0, w + extra)), d = Math.hypot(p.x - x, p.z - z) + world.obstacle(p.x, p.z) * 4 + Math.abs(extra); if (d < best.d) best = { x: p.x, z: p.z, yaw: Math.atan2(-p.dx, -p.dz), d } }
    return best;
  }
  enter(from: Pose) {
    const at = this.spawn ?? (() => { const agl = from.pos.y - world.h(from.pos.x, from.pos.z), [x, z] = agl < 4 ? [from.pos.x, from.pos.z] : groundUnderView(from); return WalkController.footpath(x, z) })();
    const [y] = yawPitch(from.quat); this.yaw = this.spawn?.yaw ?? y; this.pitch = 0; this.spawn = null; this.vel.set(0, 0); this.vy = 0; this.settled = false; this.auto = null;
    this.pos.set(at.x, world.h(at.x, at.z) + 0.15, at.z); this.bodyYaw = this.yaw + Math.PI; this.last.copy(this.pos); this.pose.fov = 68;
    void physics.init().then(() => { if (!this.body) this.create(); this.body!.setTranslation({ x: at.x, y: this.pos.y + FOOT, z: at.z }, true) });
    this.place(0);
  }
  private create() {
    this.body = physics.w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()); this.col = physics.w.createCollider(RAPIER.ColliderDesc.capsule(HALF, RAD).setCollisionGroups(groups(G_PLAYER, G_STATIC | G_TRAFFIC)), this.body);
    const c = (this.cc = physics.w.createCharacterController(0.03)); c.enableAutostep(0.42, 0.12, false); c.enableSnapToGround(0.4); c.setMaxSlopeClimbAngle(0.95); c.setMinSlopeSlideAngle(1.1); c.setApplyImpulsesToDynamicBodies(false);
  }
  exit() { shelter.inside = false; agentFocus.override = agentFocus.playerPed = null; this.auto = null; this.body?.setTranslation({ x: 0, y: -900, z: 0 }, false) }
  teleport(x: number, z: number, yaw?: number) { this.pos.set(x, world.h(x, z) + 0.15, z); this.settled = false; this.vy = 0; if (yaw !== undefined) this.yaw = yaw; this.body?.setTranslation({ x, y: this.pos.y + FOOT, z }, true) }

  update(dt: number) {
    this.yaw -= input.dx * 0.0024; this.pitch = THREE.MathUtils.clamp(this.pitch - input.dy * 0.0024, -1.35, 1.3);
    if (input.wheel) { this.dist = THREE.MathUtils.clamp(this.dist * (1 + input.wheel * 0.08), 1.6, 9); }
    let f = axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) - input.stick.y, s = axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) + input.stick.x;
    if (this.auto) {
      if (f || s) this.auto = null;
      else { const a = this.auto; let t = a.path[a.i]; while (t && Math.hypot(t[0] - this.pos.x, t[1] - this.pos.z) < 2.2) t = a.path[++a.i]; if (!t) this.auto = null; else { const want = Math.atan2(-(t[0] - this.pos.x), -(t[1] - this.pos.z)); let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * 3); f = Math.abs(d) < 1.2 ? 1 : 0.2;
        // blocked by a vehicle or a post: step round it, trying the other side if that does not help
        this.blocked = this.speed < 0.5 && f === 1 ? this.blocked + dt : Math.max(0, this.blocked - dt * 0.35); if (this.blocked > 0.7) { s = Math.floor(this.blocked / 3) % 2 ? -1 : 1; f = 0.25; this.blocked += dt } if (this.blocked > 14) { this.blocked = 0; a.i = Math.min(a.path.length - 1, a.i + 1) } } }
    }
    const run = down('ShiftLeft', 'ShiftRight'), v = run ? 7 : 2.6, l = Math.hypot(f, s) || 1, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), k = Math.min(1, l);
    const wx = ((-sy * f + cy * s) / l) * v * k, wz = ((-cy * f - sy * s) / l) * v * k; this.vel.lerp(new THREE.Vector2(f || s ? wx : 0, f || s ? wz : 0), 1 - Math.exp(-dt * 11));
    const ready = physics.prepare(this.pos.x, this.pos.z) && !!this.body;
    if (!ready) { this.pos.y = world.h(this.pos.x, this.pos.z) + 0.15; this.place(dt); return }
    if (!this.settled) { physics.w.step(); this.settled = true; const up = new THREE.Vector3(this.pos.x, this.pos.y + 1.2, this.pos.z), d = physics.ray(up, new THREE.Vector3(0, -1, 0), 4); if (d < 4) this.pos.y = up.y - d + 0.03; this.body!.setTranslation({ x: this.pos.x, y: this.pos.y + FOOT, z: this.pos.z }, true); physics.w.step() }
    if (this.grounded && down('Space')) { this.vy = 4.7; this.grounded = false }
    physics.syncTraffic(this.pos.x, this.pos.z); this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= 1 / 60) {
      const h = 1 / 60; this.acc -= h; this.vy = Math.max(-40, this.vy - 9.81 * h); this.cc.computeColliderMovement(this.col, { x: this.vel.x * h, y: this.vy * h, z: this.vel.y * h }, undefined, groups(G_PLAYER, G_STATIC | G_TRAFFIC));
      let m = this.cc.computedMovement(); const t = this.body!.translation(), want = Math.hypot(this.vel.x, this.vel.y) * h;
      // flat ground can still catch the capsule on a triangle edge: retry the step a finger's width higher
      if (this.vy < 0 && want > 0.01 && Math.hypot(m.x, m.z) < want * 0.25) { this.col.setTranslation({ x: t.x, y: t.y + 0.08, z: t.z }); this.cc.computeColliderMovement(this.col, { x: this.vel.x * h, y: 0, z: this.vel.y * h }, undefined, groups(G_PLAYER, G_STATIC | G_TRAFFIC)); const u = this.cc.computedMovement(); if (Math.hypot(u.x, u.z) > want * 0.5) m = { x: u.x, y: u.y + 0.08, z: u.z } }
       this.grounded = this.cc.computedGrounded(); if (this.grounded && this.vy < 0) this.vy = -0.5; else if (this.vy > 0 && m.y < this.vy * h * 0.3) this.vy = 0;
      this.body!.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z }); physics.w.step(); const n = this.body!.translation(); this.pos.set(n.x, n.y - FOOT, n.z);
    }
    // fell through a seam while streaming: put the walker back on the pavement
    if (this.pos.y < world.h(this.pos.x, this.pos.z) - 4) this.teleport(this.pos.x, this.pos.z);
    this.place(dt);
  }
  private place(dt: number) {
    const v = dt > 0 ? Math.hypot(this.pos.x - this.last.x, this.pos.z - this.last.z) / dt : 0; this.last.copy(this.pos); this.speed += (Math.min(v, 9) - this.speed) * Math.min(1, dt * 10);
    this.stride = Math.min(1.35, this.speed / 2.6); const p0 = this.phase; this.phase += this.speed * dt * (this.speed > 4 ? 1.75 : 2.6); if (this.grounded && Math.floor(p0 / Math.PI) !== Math.floor(this.phase / Math.PI) && this.speed > 0.6) this.steps++;
    if (this.vel.lengthSq() > 0.2) { const w = Math.atan2(this.vel.x, this.vel.y); let d = w - this.bodyYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.bodyYaw += d * Math.min(1, dt * 10) }
    lookQuat(this.yaw, this.pitch, this.pose.quat);
    const bob = this.third ? 0 : Math.abs(Math.sin(this.phase)) * 0.035 * Math.min(1, this.stride), eye = new THREE.Vector3(this.pos.x, this.pos.y + EYE + bob, this.pos.z);
    if (this.third) { const back = new THREE.Vector3(0.12, 0.05, 1).applyQuaternion(this.pose.quat).normalize(); const d = physics.ok ? Math.max(0.5, physics.ray(eye, back, this.dist + 0.25) - 0.25) : this.dist; eye.addScaledVector(back, Math.min(d, this.dist)); eye.y = Math.max(eye.y, world.h(eye.x, eye.z) + 0.3) }
    this.pose.pos.copy(eye);
    const inside = INTERIORS.some((i) => Math.hypot(this.pos.x - i.x, this.pos.z - i.z) < i.r) && physics.ok && physics.ray(eye, new THREE.Vector3(0, 1, 0), 40) < 40; shelter.inside = inside;
    agentFocus.override = { x: this.pos.x, z: this.pos.z }; agentFocus.playerPed = { x: this.pos.x, z: this.pos.z };
  }
}
export const walk = new WalkController();
