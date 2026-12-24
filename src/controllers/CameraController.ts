import * as THREE from 'three';
import type { Mode } from '../state/worldStore';
import { world } from '../world/WorldData';
import { engine } from '../world/engine';

export interface Pose { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number }
export const makePose = (): Pose => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 55 });
export const copyPose = (a: Pose, b: Pose) => { a.pos.copy(b.pos); a.quat.copy(b.quat); a.fov = b.fov; return a };

/** One exploration mode. It owns a pose; the rig owns the actual camera. */
export interface Controller {
  pose: Pose;
  /** take over from wherever the camera is; may set its own pose far away, the rig bridges the gap */
  enter(from: Pose): void;
  update(dt: number): void;
  exit?(): void;
}

const E = new THREE.Euler(0, 0, 0, 'YXZ');
export const lookQuat = (yaw: number, pitch: number, out: THREE.Quaternion) => out.setFromEuler(E.set(pitch, yaw, 0));
export const yawPitch = (q: THREE.Quaternion): [number, number] => { E.setFromQuaternion(q, 'YXZ'); return [E.y, E.x] };
const M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
export const lookAtQuat = (from: THREE.Vector3, to: THREE.Vector3, out: THREE.Quaternion) => out.setFromRotationMatrix(M.lookAt(from, to, UP));
const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * Blends between modes so the view never cuts. Short hops interpolate directly; long ones rise
 * over the rooftops, look where they are going and settle into the new mode's own pose, which keeps
 * updating underneath the blend.
 */
export class CameraRig {
  controllers = new Map<Mode, Controller>();
  active: Controller | null = null;
  mode: Mode | null = null;
  pose = makePose();
  private from = makePose();
  private t = 1; private dur = 1; private apex = 0;
  private tmpQ = new THREE.Quaternion(); private tmpV = new THREE.Vector3(); private a = new THREE.Vector3();

  register(m: Mode, c: Controller) { this.controllers.set(m, c) }
  get transitioning() { return this.t < 1 }

  switchTo(m: Mode, seconds?: number) {
    const next = this.controllers.get(m);
    if (!next) return;
    this.active?.exit?.();
    copyPose(this.from, this.pose);
    next.enter(this.pose);
    this.active = next; this.mode = m;
    this.begin(seconds);
  }
  /** re-blend inside the same mode, e.g. after the controller teleported to a landmark */
  bridge(seconds?: number) { copyPose(this.from, this.pose); this.begin(seconds) }

  private begin(seconds?: number) {
    const to = this.active!.pose, d = this.from.pos.distanceTo(to.pos);
    if (seconds === 0) { this.t = 1; return }
    this.dur = seconds ?? THREE.MathUtils.clamp(1.1 + Math.sqrt(d) * 0.085, 1.1, 7);
    this.t = 0; this.apex = 0;
    if (d > 60) {
      // find how high the straight path must rise to clear every roof, then add cinematic headroom
      const n = Math.min(80, Math.ceil(d / 25));
      for (let i = 0; i <= n; i++) {
        const u = i / n, x = this.from.pos.x + (to.pos.x - this.from.pos.x) * u, z = this.from.pos.z + (to.pos.z - this.from.pos.z) * u;
        const line = this.from.pos.y + (to.pos.y - this.from.pos.y) * u, need = world.clearance(x, z, 16) + 14 - line, w = Math.sin(Math.PI * u);
        if (w > 0.25) this.apex = Math.max(this.apex, need / w);
      }
      this.apex = Math.max(this.apex, Math.min(d * 0.1, 160));
    }
  }

  update(dt: number) {
    const c = this.active;
    if (!c) return;
    c.update(dt);
    if (this.t >= 1) copyPose(this.pose, c.pose);
    else {
      this.t = Math.min(1, this.t + dt / this.dur);
      const s = smoother(this.t), p = this.pose.pos, d = this.from.pos.distanceTo(c.pose.pos);
      p.lerpVectors(this.from.pos, c.pose.pos, s);
      p.y += this.apex * Math.sin(Math.PI * s);
      // up out of a street before sideways, and the reverse on the way down
      if (this.apex > 0) { const lift = Math.min(1, s * 6), land = Math.min(1, (1 - s) * 6); const floor = world.clearance(p.x, p.z, 8) + 6; const safe = Math.max(p.y, floor); p.y = THREE.MathUtils.lerp(p.y, safe, Math.min(lift, land)) }
      this.pose.fov = this.from.fov + (c.pose.fov - this.from.fov) * s;
      this.pose.quat.slerpQuaternions(this.from.quat, c.pose.quat, s);
      if (d > 220) {
        // mid-flight, look down along the direction of travel
        this.tmpV.subVectors(c.pose.pos, this.from.pos).setY(0).normalize();
        this.a.copy(p).addScaledVector(this.tmpV, 200); this.a.y = p.y - 110;
        lookAtQuat(p, this.a, this.tmpQ);
        const mid = THREE.MathUtils.smoothstep(s, 0.04, 0.4) * (1 - THREE.MathUtils.smoothstep(s, 0.6, 0.97));
        this.pose.quat.slerp(this.tmpQ, mid * 0.85);
      }
    }
    this.apply();
  }

  apply() {
    const cam = engine.camera, { pos, quat, fov } = this.pose;
    cam.position.copy(pos); cam.quaternion.copy(quat);
    const agl = Math.max(0.4, pos.y - world.h(pos.x, pos.z));
    engine.agl = agl;
    // near plane tracks altitude: depth precision goes where the scene is
    const near = THREE.MathUtils.clamp(agl * 0.06, 0.12, 12), far = 14000;
    if (cam.fov !== fov || Math.abs(cam.near - near) > near * 0.1 || cam.far !== far) { cam.fov = fov; cam.near = near; cam.far = far; cam.updateProjectionMatrix() }
    cam.updateMatrixWorld();
  }
}
export const rig = new CameraRig();
