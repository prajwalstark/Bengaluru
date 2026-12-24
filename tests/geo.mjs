// Geographical checks on the built data. No browser needed: node tests/geo.mjs
import { readFileSync } from 'node:fs';
import { LANDMARKS } from '../src/data/landmarks.ts';
import { readTwin } from './twin-reader.mjs';

const D = new URL('../public/data/', import.meta.url).pathname, J = (f) => JSON.parse(readFileSync(D + f));
const world = J('world.json'), pois = J('pois.json'), metro = J('metro.json'), roads = readTwin(D + 'roads.twin'), R = roads.a;
const { lon, lat, mPerLon, mPerLat } = world.origin, L = (lo, la) => [(lo - lon) * mPerLon, -(la - lat) * mPerLat];
let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fail++ };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// building centres by OSM id
const byOsm = new Map();
for (const [cx, cz] of world.chunks) {
  const { a } = readTwin(`${D}chunks/${cx}_${cz}.twin`);
  for (let i = 0; i < a.bType.length; i++) {
    const s = a.bRingV[a.bRing[i]], e = a.bRingV[a.bRing[i] + 1]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let k = s; k < e; k++) { const x = cx * 400 + a.bPos[k * 2] / 50, z = cz * 400 + a.bPos[k * 2 + 1] / 50; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
    if (a.bOsm[i]) byOsm.set(a.bOsm[i], [x0, x1, z0, z1]);
  }
}
const roadDist = (name, p) => {
  let d = 1e9; const ids = new Set(roads.meta.names.map((n, i) => (n.toLowerCase().replace(/[^a-z]/g, '').includes(name.toLowerCase().replace(/[^a-z]/g, '')) ? i : -1)).filter((i) => i >= 0));
  for (let e = 0; e < R.eA.length; e++) if (ids.has(R.eName[e])) for (let k = R.eStart[e]; k < R.eStart[e + 1]; k++) d = Math.min(d, dist(p, [R.pPos[k * 2], R.pPos[k * 2 + 1]]));
  return d;
};
for (const l of LANDMARKS) {
  const p = L(l.lon, l.lat); let d = NaN;
  if (l.src.startsWith('road:')) d = roadDist(l.src.slice(5), p);
  else if (l.src.startsWith('place:')) d = Math.min(...pois.places.filter((q) => q[0] === l.src.slice(6)).map((q) => dist(p, [q[2], q[3]])));
  else {
    const id = +l.src.slice(1), b = byOsm.get(id), s = metro.stations.find((x) => x.osm === id), o = pois.osm.find((x) => x[4] === id);
    d = b ? Math.max(0, b[0] - p[0], p[0] - b[1], b[2] - p[1], p[1] - b[3]) : s ? dist(p, [s.x, s.z]) : o ? dist(p, [o[2], o[3]]) : NaN;
  }
  ok(d < 25, `${l.name}: ${d.toFixed(1)} m from its source feature ${l.src}`);
}
// against coordinates published outside OSM extracts (Wikipedia infoboxes)
for (const [id, la, lo, tol] of [['iskcon', 13 + 0 / 60 + 35 / 3600, 77 + 33 / 60 + 4 / 3600, 60], ['vijayanagar-metro', 12.9709, 77.5374, 60]]) {
  const l = LANDMARKS.find((x) => x.id === id); ok(dist(L(l.lon, l.lat), L(lo, la)) < tol, `${l.name}: ${dist(L(l.lon, l.lat), L(lo, la)).toFixed(0)} m from published coordinate`);
}
// real distances and bearings survive the local projection (haversine reference)
const hav = (a, b) => { const r = Math.PI / 180, s = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2; return 2 * 6371008.8 * Math.asin(Math.sqrt(s)) };
const A = LANDMARKS[0], Z = LANDMARKS.find((l) => l.id === 'gtworld'), dl = dist(L(A.lon, A.lat), L(Z.lon, Z.lat));
ok(Math.abs(dl - hav(A, Z)) / dl < 0.006, `Orion to GT World: ${dl.toFixed(0)} m local, ${hav(A, Z).toFixed(0)} m great circle`);
ok(L(A.lon, A.lat)[1] < L(Z.lon, Z.lat)[1], 'north is -z');
ok(world.stats.connected > 0.98, `road graph ${(world.stats.connected * 100).toFixed(1)}% connected`);
const s = world.stats; ok((s.heightOsm + s.heightLevels + s.heightMeasured) / s.buildings > 0.9, `${(((s.buildings - s.heightProcedural) / s.buildings) * 100).toFixed(1)}% of ${s.buildings} buildings have a sourced height`);
let jump = 0; for (let e = 0; e < R.eA.length; e++) for (const [n, k] of [[R.eA[e], R.eStart[e]], [R.eB[e], R.eStart[e + 1] - 1]]) jump = Math.max(jump, dist([R.nPos[n * 2], R.nPos[n * 2 + 1]], [R.pPos[k * 2], R.pPos[k * 2 + 1]]));
ok(jump < 0.5, `edge ends meet their junction within ${jump.toFixed(2)} m`);
process.exit(fail ? 1 : 0);
