import * as THREE from 'three';
import { world } from '../world/WorldData';
import { axis, down, input } from './input';
import { type Controller, lookAtQuat, lookQuat, makePose, type Pose, yawPitch } from './CameraController';

export const ALTITUDES = [
  { id: 'street', label: 'Street', m: 3 }, { id: 'roof', label: 'Rooftop', m: 28 }, { id: 'low', label: 'Low', m: 90 }, { id: 'medium', label: 'Medium', m: 260 }, { id: 'high', label: 'High', m: 900 },
] as const;

/** Free flight with inertia, altitude hold, obstacle clearance and a landmark orbit. */
export class FlightController implements Controller {
  pose = makePose();
  vel = new THREE.Vector3();
  yaw = 0; pitch = -0.35;
  speed = 55; // metres per second at full stick, wheel or slider adjusts
  targetAgl: number | null = null;
  orbit: { c: THREE.Vector3; r: number; h: number; a: number; w: number } | null = null;
  /** a timed flight limits the speed and keeps the camera at the start until the countdown ends */
  cap = Infinity; hold = false;
  private wish = new THREE.Vector3();

  enter(from: Pose) {
    this.orbit = null; this.vel.set(0, 0, 0);
    this.pose.pos.copy(from.pos); this.pose.fov = 58;
    [this.yaw, this.pitch] = yawPitch(from.quat);
    const { x, z } = from.pos, ground = world.clearance(x, z, 24);
    // leaving the street: rise clear of the neighbouring roofs, then hand over
    if (from.pos.y < ground + 12) { this.pose.pos.y = ground + 35; this.pitch = -0.32 }
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.45, 1.2);
    lookQuat(this.yaw, this.pitch, this.pose.quat);
  }
  setAltitude(m: number) { this.targetAgl = m }
  /** stand off from a point and circle it */
  orbitAround(x: number, z: number, radius: number, height: number) {
    const c = new THREE.Vector3(x, world.h(x, z) + height * 0.35, z), p = this.pose.pos;
    this.orbit = { c, r: radius, h: height, a: Math.atan2(p.z - z, p.x - x), w: 0.09 };
    this.placeOrbit();
  }
  private placeOrbit() {
    const o = this.orbit!, x = o.c.x + Math.cos(o.a) * o.r, z = o.c.z + Math.sin(o.a) * o.r;
    this.pose.pos.set(x, Math.max(world.h(o.c.x, o.c.z) + o.h, world.clearance(x, z, 16) + 10), z);
    lookAtQuat(this.pose.pos, o.c, this.pose.quat);
    [this.yaw, this.pitch] = yawPitch(this.pose.quat);
  }

  update(dt: number) {
    const p = this.pose.pos, f = axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) - input.stick.y, s = axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) + input.stick.x;
    const u = axis(['KeyQ', 'KeyC'], ['KeyE', 'Space']) + input.stick.up;
    if (this.orbit) {
      if (f || s || u) this.orbit = null;
      else {
        const o = this.orbit;
        o.a += o.w * dt - input.dx * 0.004; o.h = Math.max(4, o.h + input.dy * 0.35); o.r = THREE.MathUtils.clamp(o.r * (1 + input.wheel * 0.05), 15, 3000);
        this.placeOrbit(); return;
      }
    }
    this.yaw -= input.dx * 0.0026; this.pitch = THREE.MathUtils.clamp(this.pitch - input.dy * 0.0026, -1.5, 1.35);
    if (input.wheel) this.speed = THREE.MathUtils.clamp(this.speed * (1 - input.wheel * 0.08), 4, 400);
    const v = this.hold ? 0 : Math.min(this.cap, this.speed * (down('ShiftLeft', 'ShiftRight') ? 2.6 : 1)), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    this.wish.set((-sy * f + cy * s) * v, u * v * 0.6, (-cy * f - sy * s) * v);
    // forward follows the nose a little, like a tilting drone
    if (f > 0) this.wish.y += Math.sin(this.pitch) * v * 0.55 * f;
    if (u || (f > 0 && Math.abs(this.pitch) > 0.5)) this.targetAgl = null;
    if (this.targetAgl !== null) {
      const goal = world.h(p.x, p.z) + this.targetAgl, e = goal - p.y;
      this.wish.y = THREE.MathUtils.clamp(e * 1.4, -160, 160);
      if (Math.abs(e) < 0.5 && !f && !s) this.targetAgl = null;
    }
    this.vel.lerp(this.wish, 1 - Math.exp(-dt * 2.8));
    const nx = p.x + this.vel.x * dt, nz = p.z + this.vel.z * dt, [X0, Z0, X1, Z1] = world.meta.bounds;
    // roofs push back: slide along a wall you cannot clear, climb one you nearly can
    const roof = world.h(nx, nz) + world.obstacle(nx, nz);
    if (p.y > roof + 1.5 || world.obstacle(nx, nz) <= world.obstacle(p.x, p.z)) { p.x = nx; p.z = nz }
    else if (roof - p.y < 12) { p.y += 30 * dt; this.vel.x *= 0.9; this.vel.z *= 0.9 }
    else { this.vel.x *= 0.5; this.vel.z *= 0.5 }
    p.x = THREE.MathUtils.clamp(p.x, X0 - 600, X1 + 600); p.z = THREE.MathUtils.clamp(p.z, Z0 - 600, Z1 + 600);
    p.y = THREE.MathUtils.clamp(p.y + this.vel.y * dt, world.h(p.x, p.z) + 1.7, 4000);
    lookQuat(this.yaw, this.pitch, this.pose.quat);
  }
}
export const flight = new FlightController();
