import { LANDMARKS } from '../data/landmarks';
import type { PlaceRef } from '../state/worldStore';
import { world } from '../world/WorldData';
import { toLocal } from './CoordinateConverter';

interface Entry extends PlaceRef { key: string; w: number }
let index: Entry[] | null = null;
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const pretty = (k: string) => { const s = k.replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1) };

function build() {
  const out: Entry[] = [], add = (p: PlaceRef, w: number) => { if (p.name) out.push({ ...p, key: norm(p.name), w }) };
  for (const l of LANDMARKS) { const [x, z] = toLocal(l.lon, l.lat); add({ name: l.name, kind: l.kind, x, z, landmark: l.id }, 6) }
  for (const s of world.metro.stations) add({ name: s.name + (s.kind === 'subway_station' && !/station/i.test(s.name) ? ' Metro' : ''), kind: s.kind === 'subway_station' ? 'Metro station' : 'Railway station', x: s.x, z: s.z, osm: s.osm }, 4);
  for (const [n, k, x, z, osm] of world.pois.areas) add({ name: n, kind: pretty(k), x, z, osm }, 3.5);
  for (const [n, k, x, z, osm] of world.pois.osm) add({ name: n, kind: pretty(k), x, z, osm }, k === 'bus_stop' ? 1.5 : 2.5);
  // one entry per street, at the middle of its longest mapped piece
  const r = world.roads, best = new Map<number, number>(); for (let e = 0; e < r.eA.length; e++) { const n = r.eName[e]; if (r.names[n] && r.eLen[e] > (best.has(n) ? r.eLen[best.get(n)!] : 0)) best.set(n, e) }
  for (const [n, e] of best) { const k = (r.eStart[e] + r.eStart[e + 1]) >> 1; add({ name: r.names[n], kind: 'Street', x: r.pPos[k * 2], z: r.pPos[k * 2 + 1] }, 2) }
  for (const [n, k, x, z] of world.pois.places) add({ name: n, kind: pretty(k) || 'Place', x, z }, 1);
  return out;
}
export function search(text: string, near?: { x: number; z: number }, limit = 12): PlaceRef[] {
  index ??= build(); const q = norm(text); if (!q) return [];
  const m = text.match(/(-?\d{1,2}\.\d+)[^\d-]+(-?\d{1,3}\.\d+)/); if (m) { const [x, z] = toLocal(+m[2], +m[1]); if (world.inside(x, z)) return [{ name: `${m[1]}, ${m[2]}`, kind: 'Coordinates', x, z }] }
  const words = q.split(' '), hits: [number, Entry][] = [];
  for (const e of index) {
    if (!words.every((w) => e.key.includes(w))) continue;
    let s = e.w + (e.key === q ? 8 : e.key.startsWith(q) ? 5 : words.every((w) => (' ' + e.key).includes(' ' + w)) ? 3 : 0) - e.key.length * 0.03; if (near) s -= Math.min(2, Math.hypot(e.x - near.x, e.z - near.z) / 2500); hits.push([s, e]);
  }
  hits.sort((a, b) => b[0] - a[0]); const seen = new Set<string>(), out: PlaceRef[] = [];
  for (const [, e] of hits) { const k = e.key + Math.round(e.x / 60) + '_' + Math.round(e.z / 60); if (seen.has(k)) continue; seen.add(k); out.push({ name: e.name, kind: e.kind, x: e.x, z: e.z, landmark: e.landmark, osm: e.osm }); if (out.length >= limit) break }
  return out;
}
const USEFUL = /metro|railway|bus stop|hospital|school|college|park|mall|temple|religious|restaurant|bank|cinema|theat|market|shopping|hotel|pharmacy|cafe|police|supermarket/i;
export function nearby(x: number, z: number, r = 450, limit = 10): (PlaceRef & { d: number })[] {
  index ??= build(); const out: (PlaceRef & { d: number; w: number })[] = [], seen = new Set<string>();
  for (const e of index) { const d = Math.hypot(e.x - x, e.z - z); if (d < 12 || d > r || e.kind === 'Street' || !(e.w > 1 || USEFUL.test(e.kind))) continue; out.push({ ...e, d }) }
  out.sort((a, b) => a.d - a.w * 60 - (b.d - b.w * 60)); return out.filter((e) => !seen.has(e.name) && seen.add(e.name)).slice(0, limit);
}
/** mapped places between two distances, for passengers and deliveries */
export function placesBetween(x: number, z: number, r0: number, r1: number, kind: RegExp): PlaceRef[] {
  index ??= build(); return index.filter((e) => { const d = Math.hypot(e.x - x, e.z - z); return d > r0 && d < r1 && e.kind !== 'Street' && kind.test(e.kind) && e.name.length < 44 }).map(({ name, kind: k, x: a, z: b, landmark, osm }) => ({ name, kind: k, x: a, z: b, landmark, osm }));
}
