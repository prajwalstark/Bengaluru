import { landmarkRef } from '../controllers/modes';
import { metroSim } from '../world/Landmarks';
import { world } from '../world/WorldData';
import { makeShot as S, roadWaypoints, streetWaypoints } from './CameraAnimations';
import { type Film, type Focus, type Waypoint, wp } from './FlightPath';

const at = (id: string, h: number, dx = 0, dz = 0): Focus => { const p = landmarkRef(id); return { x: p.x + dx, z: p.z + dz, h } };

/** a flight beside a Green Line train as it runs along Chord Road, timed to the metro simulation */
function besideTrain(seconds: number) {
  const M = metroSim(), l = M.lines.find((q) => q.id === 'green')!, c = landmarkRef('chord-road'); let s0 = 0, bd = 1e9; for (let s = 0; s < l.L; s += 5) { const p = M.at(l, s), d = Math.hypot(p.x - c.x, p.z - c.z); if (d < bd) { bd = d; s0 = s } }
  // first moment a moving train's nose is just past the camera's starting point
  let cue = 60, run = 85; const from = s0 - l.dir * 40; find: for (let t = 60; t < 1200; t += 0.25) for (const h of M.trains(l, t)) if (Math.abs(h - from) < 5) { const n = M.trains(l, t + seconds).filter((q) => (q - h) * l.dir > 40 && (q - h) * l.dir < 160); if (n.length) { cue = t; run = Math.abs(n[0] - h); break find } }
  const waypoints = Array.from({ length: 6 }, (_, i) => { const p = M.at(l, from + l.dir * ((run * i) / 5 - 95)), q = M.at(l, from + l.dir * ((run * i) / 5 - 85)), k = Math.hypot(q.x - p.x, q.z - p.z) || 1, dx = (q.x - p.x) / k, dz = (q.z - p.z) / k, off = 17 - i * 0.6, x = p.x + dz * off, z = p.z - dx * off; return wp(x, z, p.y - world.h(x, z) + 9 + i * 0.7, { fov: 50 }) });
  return { cue, waypoints };
}
/** The 62 second film, storyboarded over real positions. Cut points match the brief to the second. */
export function defaultFilm(): Film {
  const gate = at('gateway', 46), orion = at('orion', 9), wtc = at('wtc', 52), isk = at('iskcon', 14), hill = at('iskcon', 14), gt = at('gtworld', 9), vjm = at('vijayanagar-metro', 4), mk = at('vijayanagar-market', 0), raj = at('rajajinagar', 0), rkr = at('rajkumar-road', 0), maha = at('mahalakshmi', 0);
  return { version: 1, name: 'West Bengaluru, Orion Mall to Vijayanagar', titles: true, music: true, shots: [
    // 0 to 7: over Rajajinagar towards the towers of Brigade Gateway
    S('reveal', gate, { name: 'Rajajinagar to Brigade Gateway', duration: 7, ease: 'sine.out', waypoints: [wp(900, -1230, 205, { fov: 48 }), wp(1030, -1440, 185, { fov: 46 }), wp(1150, -1610, 165, { fov: 45 }), wp(1235, -1725, 150, { fov: 44 })], time: 'golden', traffic: 'high' }),
    // 7 to 15: the lake, the towers and the mall
    S('pushIn', wtc, { name: 'Brigade Gateway Lake', duration: 4.5, ease: 'sine.inOut', waypoints: [wp(1396, -2040, 7, { fov: 54 }), wp(1400, -2064, 8, { fov: 55 }), wp(1406, -2092, 11, { fov: 57 })], time: 'golden', label: 'Brigade Gateway Lake', sub: 'World Trade Center and Sheraton Grand' }),
    S('orbit', orion, { name: 'Orion Mall', duration: 3.5, ease: 'none', waypoints: [wp(1208, -2186, 34), wp(1188, -2130, 32), wp(1180, -2078, 31)], time: 'golden', traffic: 'high', label: 'Orion Mall', sub: 'Dr. Rajkumar Road' }),
    // 15 to 24: up over the rooftops of Chord Road to the temple, then round the hill
    S('ascend', isk, { name: 'ISKCON reveal', duration: 5, ease: 'sine.inOut', waypoints: [wp(728, -1962, 9, { fov: 44 }), wp(738, -1952, 26, { fov: 44 }), wp(752, -1936, 46, { fov: 44 }), wp(768, -1916, 60, { fov: 44 })], time: 'sunset', label: 'ISKCON Sri Radha Krishna Temple', sub: 'Hare Krishna Hill' }),
    S('orbit', hill, { name: 'Hare Krishna Hill', duration: 4, ease: 'none', waypoints: [wp(940, -1745, 78), wp(880, -1738, 82), wp(815, -1752, 86), wp(760, -1785, 90)], time: 'sunset' }),
    // 24 to 34: two streets at eye level
    S('tracking', rkr, { name: 'Rajajinagar at street level', duration: 5, ease: 'none', tilt: 2, look: 'path', waypoints: streetWaypoints(1048, -700, 0, 62, 3.1, -0.8, { fov: 56 }), time: 'sunset', traffic: 'high', dof: 0.12, label: 'Rajajinagar', sub: 'Dr. Rajkumar Road' }),
    S('tracking', maha, { name: 'Mahalakshmi Layout', duration: 5, ease: 'none', tilt: 2, look: 'path', waypoints: streetWaypoints(64, -2126, 180, 58, 3.4, 0, { fov: 56 }), time: 'sunset', traffic: 'medium', dof: 0.12, label: 'Mahalakshmi Layout', sub: '8th Main Road' }),
    // 34 to 44: the lines that tie the neighbourhoods together
    S('tracking', at('chord-road', 6), { name: 'Chord Road and the Green Line', duration: 5, ease: 'none', tilt: -7, look: 'path', ...besideTrain(5), time: 'blue', traffic: 'rush', label: 'Chord Road', sub: 'Namma Metro, Green Line' }),
    S('topDown', raj, { name: 'Street grid from above', duration: 5, ease: 'sine.inOut', look: 'free', waypoints: [wp(600, -205, 330, { heading: 0, pitch: -90, fov: 44 }), wp(632, -135, 305, { heading: 9, pitch: -90, fov: 44 }), wp(655, -60, 285, { heading: 18, pitch: -90, fov: 44 })], time: 'blue', traffic: 'rush' }),
    // 44 to 54: the southern end of the corridor
    S('reveal', gt, { name: 'GT World Mall', duration: 5, ease: 'sine.inOut', waypoints: [wp(818, 1996, 27, { fov: 46 }), wp(836, 2000, 33, { fov: 45 }), wp(858, 2004, 41, { fov: 44 })], time: 'blue', traffic: 'high', label: 'GT World Mall', sub: 'Magadi Road' }),
    S('tracking', mk, { name: 'Vijayanagar commercial streets', duration: 5, ease: 'none', tilt: -3, look: 'path', waypoints: streetWaypoints(-599, 2272, 180, 60, 5.5, 0, { fov: 54 }), time: 'blue', traffic: 'rush', label: 'Vijayanagar', sub: 'Market streets by the metro' }),
    // 54 to 62: climb away over Vijayanagar
    S('pullOut', vjm, { name: 'Vijayanagar from above', duration: 8, ease: 'sine.inOut', waypoints: [wp(-528, 2535, 62, { fov: 46 }), wp(-490, 2720, 160, { fov: 46 }), wp(-440, 2960, 320, { fov: 47 }), wp(-400, 3170, 480, { fov: 48 })], time: 'blue', traffic: 'rush' }),
  ] };
}

/** rounds a street route into something an aircraft would fly: hairpins cut, bends widened, evenly spaced */
function sweep(w: Waypoint[]): Waypoint[] {
  for (let k = 0; k < 14; k++) w = w.map((p, i) => (i && i < w.length - 1 ? { ...p, x: (w[i - 1].x + p.x * 2 + w[i + 1].x) / 4, z: (w[i - 1].z + p.z * 2 + w[i + 1].z) / 4 } : p));
  const out = [w[0]]; for (const p of w) { const q = out[out.length - 1]; if (Math.hypot(p.x - q.x, p.z - q.z) > 190) out.push(p) } return out;
}
/** Orion Mall to GT World Mall in one unbroken flight above the driving route */
function corridorFilm(): Film {
  const a = landmarkRef('orion'), b = landmarkRef('gtworld'), all = sweep(roadWaypoints([a.x - 60, a.z], [b.x - 40, b.z - 40], 75, 0, 60, { fov: 52 })), n = 3, per = Math.ceil(all.length / n);
  // captions name the mapped neighbourhood under the middle of each stretch
  const names = Array.from({ length: n }, (_, i) => { const w = all.slice(i * per, (i + 1) * per + 1), m = w[w.length >> 1]; return world.pois.areas.filter((q) => q[1] === 'neighborhood' || q[1] === 'macrohood').reduce((a, q) => (Math.hypot(q[2] - m.x, q[3] - m.z) < Math.hypot(a[2] - m.x, a[3] - m.z) ? q : a))[0] });
  return { version: 1, name: 'Corridor flight', titles: false, music: true, shots: names.map((label, i) => S('tracking', { x: b.x, z: b.z, h: 10 }, { name: label, move: 'custom', look: 'path', tilt: -16, duration: 22, ease: 'none', join: i ? 'glide' : 'cut', waypoints: all.slice(i * per, (i + 1) * per + 1), time: 'golden', traffic: 'high', label })) };
}
function landmarkFilm(): Film {
  const L: [string, number, number, number][] = [['orion', 230, 85, 250], ['wtc', 260, 120, 170], ['iskcon', 230, 95, 20], ['rajajinagar', 260, 110, 200], ['gtworld', 200, 75, 300], ['vijayanagar-metro', 240, 80, 160]];
  return { version: 1, name: 'Landmark circuit', titles: false, music: true, shots: L.map(([id, radius, alt, heading]) => S('orbit', at(id, 14), { name: landmarkRef(id).name, label: landmarkRef(id).name, radius, duration: 8, ease: 'none', time: 'golden', traffic: 'high' }, alt, heading)) };
}
export const TOURS: [string, string, () => Film][] = [['film', 'West Bengaluru film, 62 s', defaultFilm], ['corridor', 'Corridor flight, 66 s', corridorFilm], ['landmarks', 'Landmark circuit, 48 s', landmarkFilm]];
