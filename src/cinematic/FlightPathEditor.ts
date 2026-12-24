import * as THREE from 'three';
import { useWorld } from '../state/worldStore';
import { addSystem, engine } from '../world/engine';
import { world } from '../world/WorldData';
import { compiled, type Shot } from './FlightPath';
import { useFilm } from './filmStore';

const INK = 0xe9b44c, P = new THREE.Vector3();
/** The flight path drawn in the world, with waypoints and the focus point that can be dragged. */
class PathGizmos {
  group = new THREE.Group(); private line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: INK, depthTest: false, transparent: true, opacity: 0.95 })); private stems = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthTest: false })); private views = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x4db3ff, transparent: true, opacity: 0.6, depthTest: false }));
  private balls: THREE.Mesh[] = []; private focus = new THREE.Mesh(new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ color: 0x4db3ff, depthTest: false, transparent: true })); private cam = new THREE.Mesh(new THREE.ConeGeometry(0.8, 2, 4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff6a4d, depthTest: false, transparent: true })); private shown: Shot | null = null;
  drag: { kind: 'point' | 'focus'; j: number; y: number; off: THREE.Vector3 } | null = null;
  constructor() { this.group.add(this.line, this.stems, this.views, this.focus, this.cam); this.group.traverse((o) => { o.renderOrder = 40; o.frustumCulled = false }); this.group.visible = false }
  update() {
    const f = useFilm.getState(), on = useWorld.getState().mode === 'drone' && f.view === 'edit' && !engine.filming && !!f.film; this.group.visible = on; if (!on) return; const s = f.film!.shots[f.shot], c = compiled(s);
    if (s !== this.shown) {
      this.shown = s; this.line.geometry.dispose(); this.line.geometry = new THREE.BufferGeometry().setFromPoints(c.pts); const st: THREE.Vector3[] = [], vw: THREE.Vector3[] = [], cs = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 40, focus: 0 }, len = Math.max(8, c.length * 0.06);
      while (this.balls.length < s.waypoints.length) { const b = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: INK, depthTest: false, transparent: true })); b.renderOrder = 41; b.frustumCulled = false; this.balls.push(b); this.group.add(b) }
      this.balls.forEach((b, i) => { b.visible = i < s.waypoints.length; const w = s.waypoints[i]; if (!w) return; const g = world.h(w.x, w.z); b.position.set(w.x, g + w.alt, w.z); st.push(b.position.clone(), new THREE.Vector3(w.x, g, w.z)) });
      for (let i = 0; i <= 12; i++) { c.eval(i / 12, cs); vw.push(cs.pos.clone(), cs.pos.clone().add(new THREE.Vector3(0, 0, -len).applyQuaternion(cs.quat))) }
      this.stems.geometry.dispose(); this.stems.geometry = new THREE.BufferGeometry().setFromPoints(st); this.views.geometry.dispose(); this.views.geometry = new THREE.BufferGeometry().setFromPoints(vw); this.focus.visible = s.look === 'target'; this.focus.position.set(s.focus.x, world.h(s.focus.x, s.focus.z) + s.focus.h, s.focus.z);
    }
    const e = engine.camera.position, size = (o: THREE.Object3D, k: number) => o.scale.setScalar(Math.max(0.2, o.position.distanceTo(e) * k)); this.balls.forEach((b, i) => { size(b, i === f.point ? 0.013 : 0.009); (b.material as THREE.MeshBasicMaterial).color.set(i === f.point ? 0xffffff : INK) }); size(this.focus, 0.013);
    let a = 0; for (let i = 0; i < f.shot; i++) a += f.film!.shots[i].duration; const st = c.eval((f.t - a) / s.duration, { pos: this.cam.position, quat: this.cam.quaternion, fov: 0, focus: 0 }); void st; size(this.cam, 0.012);
  }
  private screen(p: THREE.Vector3, r: DOMRect) { P.copy(p).project(engine.camera); return P.z > 1 ? null : [((P.x + 1) / 2) * r.width, ((1 - P.y) / 2) * r.height] }
  private hit(e: PointerEvent, r: DOMRect) {
    let best: { kind: 'point' | 'focus'; j: number; o: THREE.Object3D } | null = null, bd = 20; const s = useFilm.getState().film!.shots[useFilm.getState().shot], x = e.clientX - r.left, y = e.clientY - r.top;
    const t = (o: THREE.Object3D, kind: 'point' | 'focus', j: number) => { const q = this.screen(o.position, r), d = q ? Math.hypot(q[0] - x, q[1] - y) : 99; if (d < bd) { bd = d; best = { kind, j, o } } };
    s.waypoints.forEach((_, j) => t(this.balls[j], 'point', j)); if (this.focus.visible) t(this.focus, 'focus', 0); return best as { kind: 'point' | 'focus'; j: number; o: THREE.Object3D } | null;
  }
  private onPlane(e: PointerEvent, r: DOMRect, y: number) { const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), engine.camera); return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3()) }
  /** pointer handling runs before the camera controls see the event */
  bind(el: HTMLElement) {
    const pd = (e: PointerEvent) => {
      if (!this.group.visible || e.button !== 0) return; const r = el.getBoundingClientRect(), h = this.hit(e, r), f = useFilm.getState();
      if (!h) { if (e.altKey) { const g = this.ground(e, r); if (g) { const w = f.film!.shots[f.shot].waypoints; f.addPoint(f.shot, w.length - 1, { x: g.x, z: g.z, alt: w[w.length - 1].alt }) } e.stopImmediatePropagation() } return }
      e.stopImmediatePropagation(); e.preventDefault(); const y = h.o.position.y, p = this.onPlane(e, r, y); this.drag = { kind: h.kind, j: h.j, y, off: p ? h.o.position.clone().sub(p) : new THREE.Vector3() }; if (h.kind === 'point') f.set({ point: h.j, playing: false }); try { el.setPointerCapture(e.pointerId) } catch { /* synthetic event */ }
    };
    const pm = (e: PointerEvent) => {
      const d = this.drag; if (!d) return; e.stopImmediatePropagation(); const f = useFilm.getState(), s = f.film!.shots[f.shot], r = el.getBoundingClientRect();
      if (e.shiftKey) { const o = d.kind === 'point' ? this.balls[d.j] : this.focus, k = (2 * o.position.distanceTo(engine.camera.position) * Math.tan((engine.camera.fov * Math.PI) / 360)) / r.height, dy = -e.movementY * k; if (d.kind === 'point') f.editPoint(f.shot, d.j, { alt: Math.max(1.5, s.waypoints[d.j].alt + dy) }); else f.editShot(f.shot, { focus: { ...s.focus, h: Math.max(0, s.focus.h + dy) } }); d.y += dy; return }
      const p = this.onPlane(e, r, d.y); if (!p) return; p.add(d.off); const [a, b, c, g] = world.meta.bounds; if (p.distanceTo(engine.camera.position) > 8000) return; p.x = THREE.MathUtils.clamp(p.x, a, c); p.z = THREE.MathUtils.clamp(p.z, b, g);
      if (d.kind === 'point') f.editPoint(f.shot, d.j, { x: p.x, z: p.z }); else f.editShot(f.shot, { focus: { ...s.focus, x: p.x, z: p.z } });
    };
    const pu = (e: PointerEvent) => { if (this.drag) { this.drag = null; e.stopImmediatePropagation() } }, o = { capture: true } as const;
    el.addEventListener('pointerdown', pd, o); el.addEventListener('pointermove', pm, o); el.addEventListener('pointerup', pu, o); el.addEventListener('pointercancel', pu, o); return () => { el.removeEventListener('pointerdown', pd, o); el.removeEventListener('pointermove', pm, o); el.removeEventListener('pointerup', pu, o); el.removeEventListener('pointercancel', pu, o) };
  }
  private ground(e: PointerEvent, r: DOMRect) { let y = world.h(engine.camera.position.x, engine.camera.position.z), p: THREE.Vector3 | null = null; for (let i = 0; i < 6; i++) { p = this.onPlane(e, r, y); if (!p) return null; y = world.h(p.x, p.z) } return p }
}
export const gizmos = new PathGizmos();
export const installEditor = (el: HTMLElement) => { const a = gizmos.bind(el), b = addSystem(90, () => gizmos.update()); return () => { a(); b() } };
