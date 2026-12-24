import * as THREE from 'three';
import { create } from 'zustand';
import { cityAudio } from '../audio/CityAudio';
import { rig } from '../controllers/CameraController';
import { drive } from '../controllers/DriveController';
import { flight } from '../controllers/FlightController';
import { clearRoute, following, here, journey, landmarkRef, landmarkRefs, setMode } from '../controllers/modes';
import { CLUES, DRIVES, FLIGHTS } from '../data/play';
import { landmarkById, LANDMARKS } from '../data/landmarks';
import { roadNet } from '../navigation/RoadNet';
import { fmtDist, planRoute, progressOn, type Route } from '../navigation/RoutePlanner';
import { placesBetween } from '../navigation/Search';
import { type PlaceRef, useWorld } from '../state/worldStore';
import { addSystem, engine } from '../world/engine';
import { world } from '../world/WorldData';
import { loadScores, type Medal, medalFor, meter, noScores, raceText, saveScores, type Scores } from './scores';

export type Kind = 'ride' | 'delivery' | 'drive' | 'flight' | 'hunt';
export interface Gate { x: number; y: number; z: number; yaw: number; r: number }
export interface Result { kind: Kind; title: string; lines: [string, string][]; medal?: Medal; note?: string; course?: string }
/** Everything that changes while a job runs. The panels and markers read it a few times a second. */
export interface Job {
  kind: Kind; title: string; stage: 'pickup' | 'wait' | 'carry' | 'count' | 'race' | 'seek' | 'found';
  /** seconds on the clock of this job, and the time allowed for the current leg */
  t: number; limit: number;
  stop: (Gate & { name: string }) | null; gates: Gate[]; gate: number; course: string; metres: number;
  auto: boolean; bumps: number; dwell: number; drops: number; pay: number; onTime: number; odo: number;
  clue: string; pointed: boolean; hits0: number; origin: { x: number; z: number };
}
interface G { scores: Scores; job: Job | null; result: Result | null; set: (p: Partial<G>) => void }
export const useGame = create<G>((set) => ({ scores: loadScores(), job: null, result: null, set: (p) => set(p) }));
const S = () => useWorld.getState(), game = () => useGame.getState();
const change = (p: Partial<Scores>) => { const scores = { ...game().scores, ...p }; saveScores(scores); useGame.setState({ scores }) };
export const clearScores = () => { const scores = noScores(); saveScores(scores); useGame.setState({ scores }) };

export const STOP_R = 11, DROPS = 3;
const PEOPLE_AT = /mall|metro|railway|temple|religious|hospital|school|college|park$|garden|cinema|theat|market|hotel|bank|library|stadium/i, FOOD = /restaurant|cafe|bakery|fast food|food court|sweet|pizza|juice/i, HOMES = /hospital|school|college|hotel|bank|office|gym|salon|clinic|library|apartment|hostel|pharmacy|temple/i;
/** the person waiting, getting in or walking off; drawn by JobMarkers */
export const guest = { on: false, x: 0, y: 0, z: 0, yaw: 0, tx: 0, tz: 0, move: 0, phase: 0, kind: 0, tone: 0.4, left: 0 };
const blank = (kind: Kind, title: string, stage: Job['stage']): Job => ({ kind, title, stage, t: 0, limit: 0, stop: null, gates: [], gate: 0, course: '', metres: 0, auto: false, bumps: 0, dwell: 0, drops: 0, pay: 0, onTime: 0, odo: 0, clue: '', pointed: false, hits0: drive.hits, origin: here() });
let labels = true, rnd = Math.random;
/** the tests replace the dice */
export const setDice = (f: () => number) => { rnd = f };

/** a stop the vehicle can reach: the road end of a planned route, never on a flyover */
function legTo(from: { x: number; z: number }, near: { x: number; z: number }, kinds: RegExp, r0: number, r1: number, m0: number, m1: number): { place: PlaceRef; route: Route } | null {
  const all = placesBetween(near.x, near.z, r0, r1, kinds);
  for (let n = 0; n < 24 && all.length; n++) {
    const [p] = all.splice(Math.floor(rnd() * all.length), 1), r = planRoute(from, p, 'drive', S().traffic); if (!r || r.metres < m0 || r.metres > m1) continue;
    const e = r.pts[r.pts.length - 1]; if (Math.hypot(e[0] - p.x, e[2] - p.z) > 90 || e[1] - world.h(e[0], e[2]) > 1.5 || !world.inside(e[0], e[2])) continue; return { place: p, route: r };
  }
  return null;
}
function aim(j: Job, leg: { place: PlaceRef; route: Route }) {
  const p = leg.route.pts, e = p[p.length - 1], b = p[Math.max(0, p.length - 3)], stop = { x: e[0], y: e[1], z: e[2], yaw: Math.atan2(e[0] - b[0], e[2] - b[2]), r: STOP_R, name: leg.place.name };
  j.stop = stop; j.metres = leg.route.metres; show({ ...leg.route, to: { ...leg.place, x: e[0], z: e[2] } }); return stop;
}
function show(r: Route) { drive.route = { pts: r.pts, i: 0, on: false }; S().set({ route: r, progress: progressOn(r, r.pts[0][0], r.pts[0][2]), routeError: '', place: null, building: null }) }
/** somebody stands on the kerb beside the stop, facing the road */
function waitAt(s: Gate, inside = false) {
  const net = roadNet(), h = net.nearest(s.x, s.z, (e) => net.drivable(e), 30), w = h ? net.width(h.e) / 2 - Math.abs(net.laneOffset(h.e, 0)) + 1.3 : 3, lx = Math.cos(s.yaw), lz = -Math.sin(s.yaw), x = s.x + lx * w, z = s.z + lz * w;
  Object.assign(guest, { on: true, move: 0, phase: 0, left: 0, yaw: Math.atan2(-lx, -lz), kind: Math.floor(rnd() * 4), tone: 0.05 + rnd() * 0.9 }, inside ? { x: s.x + lx * 1.1, z: s.z + lz * 1.1, tx: x, tz: z, left: 6 } : { x, z, tx: x, tz: z }); guest.y = world.h(guest.x, guest.z) + 0.1;
}
function begin(j: Job, own: boolean, fixed: boolean) { end(); journey.own = own; journey.fixed = fixed; useGame.setState({ job: j, result: null }); S().set({ panel: 'none', map2d: false }) }
function vehicle(car: 'auto' | 'bike') { if (S().car !== car) S().set({ car }); drive.setCar(car); if (rig.mode !== 'drive') setMode('drive'); return rig.mode === 'drive' }
const fail = (hint: string) => { S().set({ hint }); return false };

/** stop whatever is running and hand the controls back */
export function end() {
  const j = game().job; drive.hold = flight.hold = false; flight.cap = Infinity; drive.setLoad(false); guest.on = false; if (j && j.kind !== 'hunt') clearRoute(); if (j?.kind === 'hunt') S().set({ labels }); journey.own = journey.fixed = false; useGame.setState({ job: null });
}
function finish(r: Result) { end(); useGame.setState({ result: r }); cityAudio.chime(r.medal === '' ? 1 : 3) }

export function startRide() {
  if (!vehicle('auto')) return false; const j = blank('ride', 'Auto ride', 'pickup'), leg = legTo(here(), here(), PEOPLE_AT, 60, 900, 120, 1500) ?? legTo(here(), here(), PEOPLE_AT, 60, 2500, 120, 4000); if (!leg) return fail('Nobody is waiting near here. Move to a busier road and try again.');
  begin(j, true, false); waitAt(aim(j, leg)); return true;
}
export function startDelivery() {
  if (!vehicle('bike')) return false; const j = blank('delivery', 'Food delivery', 'pickup'), leg = legTo(here(), here(), FOOD, 40, 900, 100, 1500) ?? legTo(here(), here(), FOOD, 40, 2500, 100, 4000); if (!leg) return fail('No kitchen near here has an order. Move to a busier road and try again.');
  begin(j, true, false); aim(j, leg); return true;
}
/** gates every 400 m or so on the planned road, the last one at the finish */
export function courseOf(id: string): { route: Route; gates: Gate[] } | null {
  const c = DRIVES.find((d) => d.id === id)!, a = landmarkRef(c.from), r = planRoute(a, landmarkRef(c.to), 'drive', 'medium'); if (!r) return null;
  const n = Math.max(3, Math.round(r.metres / 400)), gates: Gate[] = []; let k = 0;
  for (let i = 1; i <= n; i++) { const at = (r.metres * i) / n - (i === n ? 6 : 0); while (k < r.pts.length - 2 && r.cum[k + 1] < at) k++; const p = r.pts[k], q = r.pts[k + 1]; gates.push({ x: q[0], y: q[1], z: q[2], yaw: Math.atan2(q[0] - p[0], q[2] - p[2]), r: 9 }) }
  return { route: r, gates };
}
export function flightOf(id: string): { start: Gate; gates: Gate[]; metres: number } {
  const f = FLIGHTS.find((d) => d.id === id)!, [px, pz] = f.pad, roof = world.h(px, pz) + 126.4, start = { x: px, y: roof + 2.2, z: pz, yaw: 0, r: 16 };
  const gates: Gate[] = f.rings.map(([l, up]) => { const { x, z } = landmarkRef(l); return { x, y: world.clearance(x, z, 24) + up, z, yaw: 0, r: 17 } }); gates.push({ x: px, y: roof + 7, z: pz, yaw: 0, r: 14 });
  let metres = 0, a: Gate = start; gates.forEach((g, i) => { metres += Math.hypot(g.x - a.x, g.y - a.y, g.z - a.z); const b = gates[i + 1] ?? g; g.yaw = Math.atan2(b.x - a.x, b.z - a.z); a = g }); start.yaw = Math.atan2(gates[0].x - px, gates[0].z - pz); return { start, gates, metres };
}
export function startCourse(id: string) {
  if (DRIVES.some((d) => d.id === id)) {
    const c = courseOf(id), d = DRIVES.find((q) => q.id === id)!; if (!c) return fail('The road for this drive could not be planned.'); const p = c.route.pts, at = { x: p[0][0], y: p[0][1], z: p[0][2], yaw: Math.atan2(p[1][0] - p[0][0], p[1][2] - p[0][2]) };
    if (S().car === 'auto') S().set({ car: 'hatch' }); if (rig.mode !== 'drive') { drive.spawn = at; setMode('drive') } if (rig.mode !== 'drive') return false; drive.setCar(S().car); const j = blank('drive', d.name, 'count'); begin(j, true, true);
    drive.putAt(at); rig.bridge(); show(c.route); Object.assign(j, { course: id, gates: c.gates, metres: c.route.metres, limit: 3, hits0: drive.hits }); drive.hold = true; return true;
  }
  const f = FLIGHTS.find((d) => d.id === id); if (!f) return false; const c = flightOf(id), j = blank('flight', f.name, 'count'); if (rig.mode !== 'fly') setMode('fly'); if (rig.mode !== 'fly') return false; begin(j, false, false); clearRoute();
  Object.assign(j, { course: id, gates: c.gates, metres: c.metres, limit: 3 }); flight.orbit = null; flight.targetAgl = null; flight.vel.set(0, 0, 0); flight.pose.pos.set(c.start.x, c.start.y, c.start.z); flight.yaw = c.start.yaw + Math.PI; flight.pitch = -0.12; flight.speed = 55; flight.cap = 143; flight.hold = true; rig.bridge(); return true;
}
/** the nearest unfound places come first, but not in a fixed order */
export function nextClue(j = game().job) {
  if (!j || j.kind !== 'hunt') return; const p = here(), f = game().scores.found, left = landmarkRefs().filter((l) => !f[l.landmark!] && l.landmark !== j.clue).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  if (!left.length) { if (LANDMARKS.every((l) => f[l.id])) finish({ kind: 'hunt', title: 'All landmarks found', lines: [['Found', `${LANDMARKS.length} of ${LANDMARKS.length}`]] }); return }
  j.clue = left[Math.floor(rnd() * Math.min(4, left.length))].landmark!; j.stage = 'seek'; j.pointed = false; j.t = 0; useGame.setState({ job: { ...j } });
}
export function startHunt() {
  if (LANDMARKS.every((l) => game().scores.found[l.id])) return fail('You have found every landmark.'); if (rig.mode === 'earth' || rig.mode === 'drone') setMode('fly'); if (rig.mode === 'earth' || rig.mode === 'drone') return false;
  const j = blank('hunt', 'Landmark hunt', 'seek'); begin(j, false, false); labels = S().labels; S().set({ labels: false, place: null }); nextClue(j); return true;
}
export const clueText = (id: string) => CLUES[id];
export function pointTheWay() { const j = game().job; if (j?.kind === 'hunt') { j.pointed = true; useGame.setState({ job: { ...j } }) } }
/** how close counts as finding it: neighbourhoods are wide, buildings are not */
export const findRadius = (id: string) => { const l = landmarkById(id)!; return l.model === 'area' ? 260 : l.kind === 'Road' ? 70 : Math.min(110, Math.max(55, l.r * 0.5)) };
export const again = (r: Result) => (r.kind === 'ride' ? startRide() : r.kind === 'delivery' ? startDelivery() : r.course ? startCourse(r.course) : startHunt());

const near = (g: Gate, p: THREE.Vector3, up: number) => Math.hypot(p.x - g.x, p.z - g.z) < g.r && Math.abs(p.y - g.y) < up;
const last = new THREE.Vector3();
/** closest approach to a gate since the last step, so a fast car cannot skip one between frames */
function through(g: Gate, p: THREE.Vector3, up: number) { const d = p.clone().sub(last), l = d.lengthSq(), t = l > 0 && l < 3600 ? THREE.MathUtils.clamp(((g.x - last.x) * d.x + (g.y - last.y) * d.y + (g.z - last.z) * d.z) / l, 0, 1) : 1; return near(g, last.clone().addScaledVector(d, t), up) }

export function update(dt: number) {
  if (guest.on) { const dx = guest.tx - guest.x, dz = guest.tz - guest.z, d = Math.hypot(dx, dz); if (d > 0.12) { const v = Math.min(d, 1.35 * dt); guest.x += (dx / d) * v; guest.z += (dz / d) * v; guest.yaw = Math.atan2(dx, dz); guest.move = 1; guest.phase += (v / 1.43) * Math.PI * 2; guest.y = world.h(guest.x, guest.z) + 0.1 } else guest.move = 0; if (guest.left && (guest.left -= dt) <= 0) guest.on = false }
  const j = game().job; if (!j || engine.filming) return; j.t += dt; const driving = rig.mode === 'drive', p = driving ? drive.pos : rig.mode === 'fly' ? flight.pose.pos : rig.pose.pos;
  if (j.kind === 'ride' || j.kind === 'delivery') {
    if (!driving || drive.spec.id !== (j.kind === 'ride' ? 'auto' : 'bike') || !j.stop) { drive.hold = false; return } if (following()) j.auto = j.stage === 'carry' || j.auto; j.bumps = j.stage === 'carry' ? drive.hits - j.hits0 : j.bumps;
    if (j.stage === 'carry') j.odo += Math.abs(drive.speed) * dt;
    const there = near(j.stop, drive.pos, 4) && Math.abs(drive.speed) < 3; drive.hold = there; if (!there) { j.dwell = 0; return }
    if (!j.dwell && j.kind === 'ride' && j.stage === 'pickup' && guest.on) { guest.tx = drive.pos.x + Math.cos(drive.yaw) * 0.9; guest.tz = drive.pos.z - Math.sin(drive.yaw) * 0.9 }
    j.dwell += dt; if (j.dwell < (j.stage === 'pickup' && j.kind === 'ride' ? 2.6 : 1.3)) return; j.dwell = 0; drive.hold = false; if (j.kind === 'ride') ride(j); else drop(j); return;
  }
  if (j.kind === 'drive' || j.kind === 'flight') {
    if (rig.mode !== (j.kind === 'drive' ? 'drive' : 'fly')) return; if (j.stage === 'count') { if (rig.transitioning) j.t = 0; /* the count starts once the camera has arrived */ if (j.t >= j.limit) { j.stage = 'race'; j.t = 0; drive.hold = flight.hold = false; last.copy(p); cityAudio.chime(1) } return }
    if (j.kind === 'drive' && drive.route?.on) j.auto = true; const g = j.gates[j.gate]; if (through(g, p, j.kind === 'drive' ? 6 : g.r)) { j.gate++; cityAudio.chime(1); if (j.gate >= j.gates.length) { last.copy(p); done(j); return } } last.copy(p); return;
  }
  if (j.stage !== 'seek' || (rig.mode !== 'fly' && rig.mode !== 'walk' && rig.mode !== 'drive')) return; const l = landmarkRef(j.clue), q = here(), at = rig.mode === 'fly' ? p : q;
  if (Math.hypot(at.x - l.x, at.z - l.z) < findRadius(j.clue) && engine.agl < 220) { j.stage = 'found'; const pts = j.pointed ? 50 : 100; j.pay = pts; change({ found: { ...game().scores.found, [j.clue]: pts } }); cityAudio.chime(3); useGame.setState({ job: { ...j } }) }
}
function ride(j: Job) {
  if (j.stage === 'pickup') {
    const from = here(), leg = legTo(from, from, PEOPLE_AT, 500, 2600, 900, 5200) ?? legTo(from, from, PEOPLE_AT, 200, 5000, 400, 9000); if (!leg) { S().set({ hint: 'The passenger changed their mind.' }); end(); return }
    guest.on = false; drive.setLoad(true); j.stage = 'carry'; j.t = 0; j.auto = following(); j.hits0 = drive.hits; j.odo = 0; aim(j, leg); j.limit = leg.route.seconds * 1.15 + 45; cityAudio.chime(2); return;
  }
  // the meter runs on the distance driven, but nobody pays for a detour
  const fare = meter(Math.min(j.odo, j.metres * 1.15)), late = j.t > j.limit, stars = Math.max(1, 5 - (late ? 1 : 0) - Math.min(3, j.bumps)), tip = j.auto || late || j.bumps > 1 ? 0 : Math.round(fare * 0.2), s = game().scores, name = j.stop!.name, stop = j.stop!;
  change({ money: s.money + fare + tip, rides: s.rides + 1, stars: s.stars + stars });
  finish({ kind: 'ride', title: `Dropped at ${name}`, lines: [['Meter', `₹${fare}`], ['Tip', tip ? `₹${tip}` : 'None'], ['Rating', `${stars} of 5`], ['Time', raceText(j.t)]], note: j.auto ? 'No tip when the car follows the route by itself.' : j.bumps ? `Bumped ${j.bumps} ${j.bumps === 1 ? 'time' : 'times'} on the way.` : late ? 'The passenger was late.' : '' }); waitAt(stop, true);
}
function drop(j: Job) {
  if (j.stage === 'pickup') { drive.setLoad(true); j.stage = 'carry'; j.auto = following() } else { j.drops++; const ok = j.t <= j.limit; j.onTime += ok ? 1 : 0; j.pay += Math.round(25 + (j.metres / 1000) * 8) + (ok ? 15 : 0); waitAt(j.stop!) ; guest.left = 5 }
  const from = here(), leg = j.drops < DROPS ? legTo(from, from, HOMES, 150, 1200, 250, 2200) ?? legTo(from, from, HOMES, 100, 3000, 150, 5000) : null;
  if (leg) { aim(j, leg); j.t = 0; j.limit = leg.route.seconds * 1.1 + 30; cityAudio.chime(2); return }
  const s = game().scores, g = { ...guest }; change({ money: s.money + j.pay, drops: s.drops + j.drops }); finish({ kind: 'delivery', title: 'Orders delivered', lines: [['Drops', String(j.drops)], ['On time', `${j.onTime} of ${j.drops}`], ['Earned', `₹${j.pay}`]] }); Object.assign(guest, g);
}
function done(j: Job) {
  const kind = j.kind as 'drive' | 'flight', medal = j.auto ? '' : medalFor(kind, j.metres, j.t), old = game().scores.best[j.course], best = !j.auto && (!old || j.t < old); if (best) change({ best: { ...game().scores.best, [j.course]: Math.round(j.t * 10) / 10 } });
  finish({ kind, course: j.course, medal, title: j.title, lines: [['Time', raceText(j.t)], ['Best', best || old ? raceText(best ? j.t : old) : 'None yet'], ['Distance', fmtDist(j.metres)]], note: j.auto ? 'The car followed the route by itself, so this time does not count.' : best && old ? `${raceText(old - j.t)} faster than before.` : '' });
}
/** put the car or the camera back at the last gate passed */
export function backToGate() {
  const j = game().job; if (!j || j.stage !== 'race') return; const g = j.gates[j.gate - 1];
  if (j.kind === 'drive') { const p = drive.route?.pts ?? S().route?.pts; if (g) drive.putAt(g); else if (p) drive.putAt({ x: p[0][0], y: p[0][1], z: p[0][2], yaw: Math.atan2(p[1][0] - p[0][0], p[1][2] - p[0][2]) }); rig.bridge() }
  else { const a = g ?? flightOf(j.course).start; flight.pose.pos.set(a.x, a.y, a.z); flight.vel.set(0, 0, 0); flight.yaw = a.yaw + Math.PI; rig.bridge() } last.copy(j.kind === 'drive' ? drive.pos : flight.pose.pos);
}
/** where the arrow on the card points: distance and bearing from the camera's heading, radians, clockwise */
export function pointer(): { d: number; a: number } | null {
  const j = game().job; if (!j) return null; const t = j.kind === 'hunt' ? (j.pointed && j.stage === 'seek' ? landmarkRef(j.clue) : null) : j.stop ?? j.gates[j.gate]; if (!t) return null; const p = here(), at = rig.mode === 'fly' ? rig.pose.pos : p, f = new THREE.Vector3(0, 0, -1).applyQuaternion(rig.pose.quat), dx = t.x - at.x, dz = t.z - at.z;
  const a = Math.atan2(f.x * dz - f.z * dx, f.x * dx + f.z * dz); return { d: Math.hypot(dx, dz), a };
}
export const readScores = loadScores;
export const installJobs = () => addSystem(81, update);
