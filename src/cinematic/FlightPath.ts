import gsap from 'gsap';
import * as THREE from 'three';
import type { TimeOfDay, Traffic, Weather } from '../state/worldStore';
import { world } from '../world/WorldData';

export type MoveKind = 'orbit' | 'flyover' | 'reveal' | 'pushIn' | 'pullOut' | 'tracking' | 'topDown' | 'ascend' | 'custom';
export type Look = 'target' | 'path' | 'free';
export type Join = 'cut' | 'fade' | 'glide';
/** alt is metres above the ground under the waypoint; speed is relative to the rest of the shot */
export interface Waypoint { x: number; z: number; alt: number; speed: number; fov: number; heading: number; pitch: number }
export interface Focus { x: number; z: number; h: number }
export interface Shot {
  id: string; name: string; move: MoveKind; duration: number; ease: string; look: Look; focus: Focus; radius: number; waypoints: Waypoint[];
  /** degrees added to the view when looking along the path */
  tilt: number; dof: number; join: Join; time: TimeOfDay; weather: Weather; traffic: Traffic; label: string; sub: string;
  /** simulation clock at the first frame, used to meet a particular train */
  cue?: number;
}
export interface Film { version: 1; name: string; titles: boolean; music: boolean; shots: Shot[] }
export const EASES: [string, string][] = [['none', 'Constant speed'], ['sine.inOut', 'Gentle start and stop'], ['power2.inOut', 'Strong start and stop'], ['sine.out', 'Settle at the end'], ['sine.in', 'Build from rest'], ['power1.inOut', 'Light start and stop']];
export const wp = (x: number, z: number, alt: number, o: Partial<Waypoint> = {}): Waypoint => ({ x, z, alt, speed: 1, fov: 42, heading: 0, pitch: -10, ...o });

const N = 480;
export interface CamState { pos: THREE.Vector3; quat: THREE.Quaternion; fov: number; focus: number }
const UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);

/** A shot turned into a sampled curve: evenly timed, clear of roofs, ready to evaluate at any instant. */
export class CompiledPath {
  pts: THREE.Vector3[] = []; length = 0;
  private param = new Float32Array(N + 1); private time = new Float32Array(N + 1); private cum = new Float32Array(N + 1); private ease: (t: number) => number; private tgt: THREE.Vector3; private head: number[];
  constructor(public shot: Shot) {
    const w = shot.waypoints, p = w.map((q) => new THREE.Vector3(q.x, world.h(q.x, q.z) + q.alt, q.z)); while (p.length < 2) p.push((p[0] ?? new THREE.Vector3()).clone().add(new THREE.Vector3(0.01, 0, 0)));
    const curve = new THREE.CatmullRomCurve3(p, false, 'centripetal'), alt = w.length ? w.map((q) => q.alt) : [50]; this.ease = gsap.parseEase(shot.ease) ?? ((t: number) => t);
    for (let i = 0; i <= N; i++) { this.param[i] = i / N; this.pts.push(curve.getPoint(i / N)) }
    // fly over anything mapped in the way; street-level stretches stay in the street instead
    const lift = new Float32Array(N + 1); for (let i = 0; i <= N; i++) if (alt[Math.round((i / N) * (alt.length - 1))] >= 14) lift[i] = Math.max(0, world.clearance(this.pts[i].x, this.pts[i].z, 8) + 5 - this.pts[i].y);
    if (lift.some((v) => v > 0)) { const W = 34, wide = lift.map((_, i) => { let m = 0; for (let k = Math.max(0, i - W); k <= Math.min(N, i + W); k++) m = Math.max(m, lift[k]); return m }); for (let i = 0; i <= N; i++) { let s = 0, n = 0; for (let k = -W; k <= W; k++) { const j = THREE.MathUtils.clamp(i + k, 0, N), g = 1 + Math.cos((Math.PI * k) / W); s += wide[j] * g; n += g } this.pts[i].y += s / n } }
    for (const q of this.pts) q.y = Math.max(q.y, world.h(q.x, q.z) + 1.3);
    for (let i = 1; i <= N; i++) { const d = this.pts[i].distanceTo(this.pts[i - 1]); this.cum[i] = this.cum[i - 1] + d; this.time[i] = this.time[i - 1] + d / Math.max(0.05, this.mix(i / N, 'speed')) }
    this.length = this.cum[N]; const T = this.time[N] || 1; for (let i = 0; i <= N; i++) this.time[i] = this.time[N] ? this.time[i] / T : i / N;
    this.tgt = new THREE.Vector3(shot.focus.x, world.h(shot.focus.x, shot.focus.z) + shot.focus.h, shot.focus.z);
    let last = w[0]?.heading ?? 0; this.head = w.map((q) => { let h = q.heading; while (h - last > 180) h -= 360; while (h - last < -180) h += 360; return (last = h) });
  }
  private mix(u: number, k: 'speed' | 'fov' | 'pitch' | 'heading') { const w = this.shot.waypoints, f = THREE.MathUtils.clamp(u, 0, 1) * Math.max(0, w.length - 1), i = Math.min(Math.floor(f), Math.max(0, w.length - 2)), t = f - i, s = t * t * (3 - 2 * t), v = (j: number) => (k === 'heading' ? this.head[j] : w[j]?.[k]) ?? (k === 'fov' ? 42 : 1); return w.length < 2 ? v(0) : v(i) + (v(i + 1) - v(i)) * s }
  /** curve sample index (fractional) after a share of the shot's time */
  private find(p: number) { let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (this.time[m] <= p) a = m; else b = m } return a + THREE.MathUtils.clamp((p - this.time[a]) / (this.time[b] - this.time[a] || 1), 0, 1) }
  private at(f: number, out: THREE.Vector3) { const i = THREE.MathUtils.clamp(Math.floor(f), 0, N - 1); return out.lerpVectors(this.pts[i], this.pts[i + 1], THREE.MathUtils.clamp(f - i, 0, 1)) }
  private atArc(s: number, out: THREE.Vector3) { if (s >= this.length) { const e = this.pts[N], d = e.clone().sub(this.pts[N - 12]).normalize(); return out.copy(e).addScaledVector(d, s - this.length) } if (s <= 0) { const e = this.pts[0], d = e.clone().sub(this.pts[12]).normalize(); return out.copy(e).addScaledVector(d, -s) } let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (this.cum[m] <= s) a = m; else b = m } return this.at(a + (s - this.cum[a]) / (this.cum[b] - this.cum[a] || 1), out) }
  /** camera at a share of the shot, 0..1 */
  eval(p01: number, out: CamState): CamState {
    const s = this.shot, f = this.find(this.ease(THREE.MathUtils.clamp(p01, 0, 1))), i = Math.floor(f), u = f / N, arc = this.cum[i] + ((this.cum[Math.min(N, i + 1)] ?? 0) - this.cum[i]) * (f - i); this.at(f, out.pos); out.fov = this.mix(u, 'fov');
    const dir = new THREE.Vector3(); let roll = 0;
    if (s.look === 'target') { dir.subVectors(this.tgt, out.pos); out.focus = dir.length() }
    else if (s.look === 'free') { const h = (this.mix(u, 'heading') * Math.PI) / 180, q = (this.mix(u, 'pitch') * Math.PI) / 180; dir.set(Math.sin(h) * Math.cos(q), Math.sin(q), -Math.cos(h) * Math.cos(q)); out.focus = 60 }
    else {
      // aim at the average of the path ahead, which rounds off corners the way a gimbal operator would
      const L = THREE.MathUtils.clamp(this.length * 0.14, 8, 90), a = new THREE.Vector3(), q = new THREE.Vector3(); for (const k of [0.4, 0.7, 1]) a.add(this.atArc(arc + L * k, q)); a.multiplyScalar(1 / 3); dir.subVectors(a, out.pos); if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1);
      const flat = Math.hypot(dir.x, dir.z) || 1e-3, pitch = Math.atan2(dir.y, flat) * 0.6 + (s.tilt * Math.PI) / 180; dir.set(dir.x / flat * Math.cos(pitch), Math.sin(pitch), dir.z / flat * Math.cos(pitch)); out.focus = L;
      const b = this.atArc(arc + L * 0.5, a).sub(this.atArc(arc - L * 0.5, q)), c = this.atArc(arc + L * 1.5, new THREE.Vector3()).sub(this.atArc(arc + L * 0.5, q)); roll = THREE.MathUtils.clamp(-Math.atan2(b.x * c.z - b.z * c.x, b.x * c.x + b.z * c.z) * 0.12, -0.07, 0.07);
    }
    dir.normalize();
    // straight down has no horizon to level against, so blend towards "north is up"
    const up = UP.clone(); if (Math.abs(dir.y) > 0.985) { const h = (this.mix(u, 'heading') * Math.PI) / 180; up.set(Math.sin(h), 0, -Math.cos(h)) }
    out.quat.setFromRotationMatrix(M.lookAt(new THREE.Vector3(), dir, up)); if (roll) out.quat.multiply(Q.setFromAxisAngle(Z, roll)); return out;
  }
}
const cache = new WeakMap<Shot, CompiledPath>();
export const compiled = (s: Shot) => { let c = cache.get(s); if (!c) cache.set(s, (c = new CompiledPath(s))); return c };
export const filmLength = (f: Film) => f.shots.reduce((a, s) => a + s.duration, 0);
export const shotStart = (f: Film, i: number) => f.shots.slice(0, i).reduce((a, s) => a + s.duration, 0);
export function shotAt(f: Film, t: number) { let a = 0; for (let i = 0; i < f.shots.length; i++) { const d = f.shots[i].duration; if (t < a + d - 1e-6 || i === f.shots.length - 1) return { i, start: a, local: Math.min(t - a, d) }; a += d } return { i: 0, start: 0, local: 0 } }

/** checks a loaded file field by field, so a damaged one is refused with a reason */
export function parseFilm(text: string): Film {
  const j = JSON.parse(text) as Film, bad = (m: string): never => { throw new Error(m) }, num = (v: unknown, n: string) => (typeof v === 'number' && Number.isFinite(v) ? v : bad(`${n} is not a number`));
  if (j?.version !== 1 || !Array.isArray(j.shots) || !j.shots.length) bad('this is not a flight path file from this app');
  return { version: 1, name: String(j.name || 'Untitled film').slice(0, 80), titles: j.titles !== false, music: j.music !== false, shots: j.shots.map((s, i) => {
    const n = `shot ${i + 1}`; if (!Array.isArray(s.waypoints) || !s.waypoints.length) bad(`${n} has no waypoints`);
    const W = s.waypoints.map((w, k) => ({ x: num(w.x, `${n} waypoint ${k + 1} x`), z: num(w.z, `${n} waypoint ${k + 1} z`), alt: num(w.alt, `${n} waypoint ${k + 1} altitude`), speed: w.speed > 0 ? w.speed : 1, fov: w.fov >= 10 && w.fov <= 110 ? w.fov : 42, heading: +w.heading || 0, pitch: +w.pitch || 0 }));
    const one = <T extends string>(v: T, list: readonly T[], d: T) => (list.includes(v) ? v : d);
    return { id: crypto.randomUUID(), name: String(s.name || n).slice(0, 60), move: s.move ?? 'custom', duration: Math.min(120, Math.max(0.5, num(s.duration, `${n} duration`))), ease: EASES.some((e) => e[0] === s.ease) ? s.ease : 'sine.inOut', look: one(s.look, ['target', 'path', 'free'] as const, 'path'), focus: { x: num(s.focus?.x, `${n} focus x`), z: num(s.focus?.z, `${n} focus z`), h: +s.focus.h || 0 }, radius: +s.radius || 150, waypoints: W, tilt: +s.tilt || 0, dof: Math.min(1, Math.max(0, +s.dof || 0)), join: one(s.join, ['cut', 'fade', 'glide'] as const, 'cut'),
      time: one(s.time, ['dawn', 'morning', 'afternoon', 'golden', 'sunset', 'blue', 'night'] as const, 'golden'), weather: one(s.weather, ['clear', 'cloudy', 'overcast', 'lightRain', 'heavyRain', 'fog'] as const, 'clear'), traffic: one(s.traffic, ['low', 'medium', 'high', 'rush'] as const, 'medium'), label: String(s.label ?? '').slice(0, 60), sub: String(s.sub ?? '').slice(0, 80), ...(Number.isFinite(s.cue) ? { cue: s.cue } : {}) };
  }) };
}
