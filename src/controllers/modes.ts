import { LANDMARKS, landmarkById } from '../data/landmarks';
import { toLocal } from '../navigation/CoordinateConverter';
import { planRoute, progressOn } from '../navigation/RoutePlanner';
import type { Profile } from '../navigation/Pathfinding';
import { type Mode, type PlaceRef, useWorld } from '../state/worldStore';
import { addSystem } from '../world/engine';
import { U } from '../world/materials';
import { rig } from './CameraController';
import { drone } from '../cinematic/DroneCamera';
import { useFilm } from '../cinematic/filmStore';
import { drive } from './DriveController';
import { earth } from './EarthController';
import { flight } from './FlightController';
import { groundUnderView, walk, WalkController } from './WalkController';

const S = () => useWorld.getState();
export const landmarkRef = (id: string): PlaceRef => { const l = landmarkById(id)!, [x, z] = toLocal(l.lon, l.lat); return { name: l.name, kind: l.kind, x, z, landmark: id } };
export const landmarkRefs = () => LANDMARKS.map((l) => landmarkRef(l.id));

/** a job watches its own stops: `own` keeps the route on screen at arrival, `fixed` also stops it being planned again */
export const journey = { own: false, fixed: false };
/** where the visitor currently is, for routing and "nearby" */
export function here(): { x: number; z: number } {
  const m = rig.mode; if (m === 'walk') return { x: walk.pos.x, z: walk.pos.z }; if (m === 'drive') return { x: drive.pos.x, z: drive.pos.z }; if (m === 'earth') return { x: earth.x, z: earth.z };
  const [x, z] = groundUnderView(rig.pose, 1500); return { x, z };
}
export function setMode(m: Mode) {
  if (rig.mode === m) return; const s = S(); if (useFilm.getState().exporting.state === 'running') { s.set({ hint: 'The film is rendering. Cancel the export to leave Drone Tour.' }); return } if (m === 'drive') drive.setCar(s.car);
  rig.switchTo(m); s.set({ mode: m, map2d: m === 'earth' ? s.map2d : false, satellite: m === 'earth' ? s.satellite : false });
  const r = S().route; if (r && !journey.fixed && ((m === 'drive' && r.profile !== 'drive') || (m === 'walk' && r.profile !== 'walk'))) routeTo(r.to, m);
}
/** travel to a place in whatever way suits the current mode */
export function goTo(p: PlaceRef) {
  const lm = p.landmark ? landmarkById(p.landmark) : undefined; S().set({ place: p, building: null }); if (rig.mode === 'drone') setMode('fly');
  if (rig.mode === 'walk') { const f = WalkController.footpath(p.x, p.z); walk.teleport(f.x, f.z, Math.atan2(-(p.x - f.x), -(p.z - f.z))); walk.update(0); rig.bridge() }
  else if (rig.mode === 'drive') { drive.teleport(p.x, p.z); rig.bridge() }
  else if (rig.mode === 'earth') earth.flyTo(p.x, p.z, (lm?.r ?? 160) * 3);
  else { flight.orbitAround(p.x, p.z, lm?.r ?? 130, lm?.h ?? 60); rig.bridge() }
}
export function routeTo(p: PlaceRef, mode?: Mode, profile?: Profile) {
  const s = S(), pr: Profile = profile ?? ((mode ?? s.mode) === 'walk' ? 'walk' : 'drive'), r = planRoute(here(), p, pr, s.traffic);
  drive.route = r && pr === 'drive' ? { pts: r.pts, i: 0, on: false } : null; walk.auto = null;
  s.set({ route: r, progress: r ? progressOn(r, r.pts[0][0], r.pts[0][2]) : null, routeError: r ? '' : `No ${pr === 'drive' ? 'driving' : 'walking'} route to ${p.name} on the mapped roads.`, ...(r ? { place: null, building: null } : {}) }); return r;
}
export function clearRoute() { drive.route = null; walk.auto = null; S().set({ route: null, progress: null, routeError: '' }) }
/** hand the wheel (or the feet) to the route follower */
export function follow(on: boolean) {
  const r = S().route; if (!r) return;
  if (rig.mode === 'drive') { drive.route = { pts: r.pts, i: S().progress?.idx ?? 0, on } } else if (rig.mode === 'walk') walk.auto = on ? { path: r.pts.filter((_, i) => i % 2 === 0).map((p) => [p[0], p[2]]), i: Math.floor((S().progress?.idx ?? 0) / 2) } : null;
}
export const following = () => (rig.mode === 'drive' ? !!drive.route?.on : rig.mode === 'walk' ? !!walk.auto : false);

let acc = 0, offFor = 0;
export function installModes() {
  rig.register('fly', flight); rig.register('walk', walk); rig.register('drive', drive); rig.register('earth', earth); rig.register('drone', drone);
  return addSystem(80, (dt) => {
    const s = S(); walk.third = s.third; drive.cockpit = s.cockpit; U.uDrape.value += ((s.satellite ? 1 : 0) - U.uDrape.value) * Math.min(1, dt * 4);
    acc += dt; if (acc < 0.2 || !s.route || (s.mode !== 'walk' && s.mode !== 'drive')) return; const step = acc; acc = 0;
    const p = here(), pr = progressOn(s.route, p.x, p.z, s.progress?.idx);
    if (!journey.own && pr.left < 14 && pr.off < 25) { s.set({ hint: `You have arrived at ${s.route.to.name}` }); clearRoute(); return }
    // leaving the route for a few seconds plans a new one from the current position
    offFor = !journey.fixed && pr.off > (s.mode === 'drive' ? 28 : 40) ? offFor + step : 0; if (offFor > 3) { offFor = 0; const auto = following(); routeTo(s.route.to, s.mode); if (auto) follow(true); return }
    s.set({ progress: pr });
  });
}
