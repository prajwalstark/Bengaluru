import * as THREE from 'three';
import { world } from '../world/WorldData';
import { engine } from '../world/engine';
import { type Controller, lookAtQuat, makePose, type Pose, yawPitch } from './CameraController';
import { axis, input } from './input';
import { groundUnderView } from './WalkController';

/** Map-style camera: drag to pan, wheel to zoom at the cursor, right drag to turn and tilt, from orbit height down to the street. */
export class EarthController implements Controller {
  pose = makePose();
  x = 0; z = 0; dist = 1500; heading = 0; tilt = 0.05; // tilt 0 = straight down
  private go: { x: number; z: number; dist: number; heading: number; tilt: number } = { x: 0, z: 0, dist: 1500, heading: 0, tilt: 0.05 };

  enter(from: Pose) {
    const [x, z] = groundUnderView(from, 3000), agl = from.pos.y - world.h(from.pos.x, from.pos.z); [this.heading] = yawPitch(from.quat);
    this.go = { x, z, dist: THREE.MathUtils.clamp(agl * 2.2, 700, 6000), heading: this.heading, tilt: 0.02 }; Object.assign(this, this.go); this.pose.fov = 45; this.place();
  }
  flyTo(x: number, z: number, dist = 700, tilt = this.go.tilt) { Object.assign(this.go, { x, z, dist, tilt }) }
  view(kind: 'top' | 'tilt' | 'street') { if (kind === 'top') this.go.tilt = 0.02; else if (kind === 'tilt') { this.go.tilt = 0.95; this.go.dist = Math.min(this.go.dist, 1400) } else { this.go.tilt = 1.42; this.go.dist = 60 } }
  /** set by the 2D map while it is open, so the same buttons drive whichever view is showing */
  map: { zoom(k: number): void; north(): void; look(x: number, z: number): void } | null = null;
  north() { this.go.heading = 0; this.map?.north() }
  zoom(k: number) { if (this.map) { this.map.zoom(k); return } this.go.dist = THREE.MathUtils.clamp(this.go.dist * k, 25, 9000) }
  private place() {
    const y = world.h(this.x, this.z) + Math.min(6, this.dist * 0.02), s = Math.sin(this.tilt), c = Math.cos(this.tilt), t = new THREE.Vector3(this.x, y, this.z);
    this.pose.pos.set(this.x + Math.sin(this.heading) * s * this.dist, y + c * this.dist, this.z + Math.cos(this.heading) * s * this.dist);
    if (this.tilt > 0.6) this.pose.pos.y = Math.max(this.pose.pos.y, world.h(this.pose.pos.x, this.pose.pos.z) + 1.7);
    if (this.tilt < 0.03) this.pose.quat.setFromEuler(new THREE.Euler(-Math.PI / 2 + this.tilt, this.heading, 0, 'YXZ')); else lookAtQuat(this.pose.pos, t, this.pose.quat);
  }
  update(dt: number) {
    const g = this.go, m = (2 * this.dist * Math.tan(THREE.MathUtils.degToRad(this.pose.fov / 2))) / engine.renderer.domElement.clientHeight, s = Math.sin(g.heading), c = Math.cos(g.heading), pan = (dx: number, dy: number) => { g.x += dx * c + dy * s; g.z += -dx * s + dy * c };
    if (input.dx || input.dy) { if (input.button === 2 || input.keys.has('ShiftLeft')) { g.heading -= input.dx * 0.005; g.tilt = THREE.MathUtils.clamp(g.tilt - input.dy * 0.005, 0.02, 1.45) } else pan(-input.dx * m, (-input.dy * m) / Math.max(0.35, Math.cos(this.tilt))) }
    pan((axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) + input.stick.x) * this.dist * 0.7 * dt, (-axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) + input.stick.y) * this.dist * 0.7 * dt);
    const e = axis(['KeyE'], ['KeyQ']) - input.stick.up; if (e) this.zoom(1 + e * dt); g.heading += axis(['KeyX'], ['KeyZ']) * dt;
    if (input.wheel) {
      const k = Math.pow(1.13, input.wheel), nd = THREE.MathUtils.clamp(g.dist * k, 25, 9000), f = 1 - nd / g.dist, H = g.dist * Math.tan(THREE.MathUtils.degToRad(this.pose.fov / 2)), a = engine.camera.aspect;
      if (g.tilt < 1.1) pan(input.mx * H * a * f, -input.my * H * f); g.dist = nd;
    }
    const [X0, Z0, X1, Z1] = world.meta.bounds; g.x = THREE.MathUtils.clamp(g.x, X0, X1); g.z = THREE.MathUtils.clamp(g.z, Z0, Z1);
    const k = 1 - Math.exp(-dt * 7); this.x += (g.x - this.x) * k; this.z += (g.z - this.z) * k; this.dist *= Math.pow(g.dist / this.dist, k); this.tilt += (g.tilt - this.tilt) * k; let d = g.heading - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); this.heading += d * k;
    this.place();
  }
}
export const earth = new EarthController();
