import * as THREE from 'three';
import { type Controller, copyPose, makePose, type Pose, rig } from '../controllers/CameraController';
import { FlightController } from '../controllers/FlightController';
import { type TimeOfDay, type Traffic, useWorld, type Weather } from '../state/worldStore';
import { pedSim, trafficSim } from '../world/Agents';
import { clock, engine } from '../world/engine';
import { environment } from '../world/Environment';
import { lens } from '../world/render';
import { type CamState, compiled, type Film, filmLength, shotAt, shotStart } from './FlightPath';
import { useFilm } from './filmStore';

const smooth = (t: number) => t * t * (3 - 2 * t);
/** Plays the film: owns the playhead, sets each shot's light and traffic, and hands the pose to the camera rig. */
export class DroneCamera implements Controller {
  pose = makePose(); private free = new FlightController(); private a: CamState = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 42, focus: 100 }; private b: CamState = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 42, focus: 100 };
  private cur = ''; private saved: { time: TimeOfDay; weather: Weather; traffic: Traffic } | null = null; private view: 'camera' | 'edit' = 'camera';

  enter(from: Pose) { const s = useWorld.getState(), f = useFilm.getState(); f.ensure(); this.saved = { time: s.time, weather: s.weather, traffic: s.traffic }; this.cur = ''; this.view = f.view; this.free.enter(from); this.apply(f.ensure(), f.t, false); if (f.view === 'edit') copyPose(this.pose, this.free.pose) }
  exit() { useFilm.getState().set({ playing: false }); lens.dof = lens.shutter = 0; if (this.saved) useWorld.getState().set(this.saved); this.saved = null }

  /** sets pose, light and lens for one instant of the film */
  apply(film: Film, t: number, preroll = true) {
    const { i, local } = shotAt(film, t), s = film.shots[i], c = compiled(s).eval(local / s.duration, this.a);
    if (s.join === 'glide' && i && local < 1.2) { const p = film.shots[i - 1], e = compiled(p).eval(1, this.b), k = smooth(local / 1.2); c.pos.lerpVectors(e.pos, c.pos.clone(), k); c.quat.slerpQuaternions(e.quat, c.quat.clone(), k); c.fov = e.fov + (c.fov - e.fov) * k }
    this.pose.pos.copy(c.pos); this.pose.quat.copy(c.quat); this.pose.fov = c.fov; lens.dof = s.dof; lens.focus = c.focus; lens.shutter = 0.5;
    const id = `${i}:${s.id}:${s.time}:${s.weather}:${s.traffic}`; if (id !== this.cur) { this.cur = id; this.dress(film, i, preroll) } return i;
  }
  private dress(film: Film, i: number, preroll: boolean) {
    const s = film.shots[i], w = useWorld.getState(), light = w.time !== s.time || w.weather !== s.weather; if (light || w.traffic !== s.traffic) w.set({ time: s.time, weather: s.weather, traffic: s.traffic });
    if (light && (preroll || clock.fixed)) environment.snap(); if (preroll && s.cue !== undefined && !clock.fixed) clock.t = s.cue; if (preroll) { trafficSim().reset(1000 + i * 37); pedSim().reset(500 + i * 31) }
  }
  /** let vehicles and people spread out before the first frame of a shot is seen */
  settle(seconds: number) { const agents = engine.systems.filter((s) => s.order === 30); for (let k = Math.round(seconds * 30); k > 0; k--) for (const s of agents) s.update(1 / 30) }

  update(dt: number) {
    const f = useFilm.getState(), film = f.ensure(); if (f.exporting.state === 'running') return; let t = f.t;
    if (f.playing) { t += dt * f.rate; const a = f.soloShot ? shotStart(film, f.shot) : 0, e = f.soloShot ? a + film.shots[f.shot].duration : filmLength(film); if (t >= e) { t = f.soloShot ? a : e - 0.001; f.set({ t, playing: f.soloShot }) } else f.set({ t }) }
    const was = this.cur, i = this.apply(film, t, f.playing); if (f.playing && was !== this.cur) { if (engine.camera) { rig.pose.pos.copy(this.pose.pos); rig.pose.quat.copy(this.pose.quat); rig.apply() } this.settle(1.5) }
    if (f.playing && !f.soloShot && i !== f.shot) f.set({ shot: i, point: -1 });
    if (f.view !== this.view) { this.view = f.view; if (f.view === 'edit') { this.free.enter(rig.pose); const s = film.shots[f.shot], c = compiled(s), box = new THREE.Box3().setFromPoints(c.pts), m = box.getCenter(new THREE.Vector3()), r = Math.max(60, box.getSize(new THREE.Vector3()).length() * 0.5); this.free.orbitAround(m.x, m.z, r * 2.1, r * 1.5); this.free.orbit!.w = 0 /* hold still: waypoints are dragged in this view */ } rig.bridge(1.6) }
    if (f.view === 'edit') { this.free.update(dt); copyPose(this.pose, this.free.pose); lens.dof = lens.shutter = 0 }
  }
}
export const drone = new DroneCamera();
export const film = {
  play() { const f = useFilm.getState(), s = f.ensure(), L = filmLength(s), a = f.soloShot ? shotStart(s, f.shot) : 0, e = f.soloShot ? a + s.shots[f.shot].duration : L; f.set({ playing: true, view: 'camera', t: f.t >= e - 0.05 || f.t < a ? a : f.t }) },
  pause() { useFilm.getState().set({ playing: false }) }, toggle() { if (useFilm.getState().playing) film.pause(); else film.play() },
  stop() { useFilm.getState().set({ playing: false, t: 0, shot: 0, point: -1 }) }, restart() { useFilm.getState().set({ t: 0, shot: 0, point: -1, soloShot: false }); film.play() },
  seek(t: number) { const f = useFilm.getState(), s = f.ensure(), x = Math.min(Math.max(0, t), filmLength(s) - 0.001); f.set({ t: x, shot: shotAt(s, x).i }) },
};
