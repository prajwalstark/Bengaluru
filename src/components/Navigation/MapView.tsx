import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibre from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useRef } from 'react';
import { earth } from '../../controllers/EarthController';
import { goTo, landmarkRefs } from '../../controllers/modes';
import { toLocal, toLonLat } from '../../navigation/CoordinateConverter';
import { cachedFetch } from '../../performance/AssetCache';
import { useWorld } from '../../state/worldStore';
import { readTwin, type TwinArray } from '../../utils/twin';
import { M } from '../../world/materialsIds';
import { world } from '../../world/WorldData';

type F = { type: 'Feature'; properties: Record<string, unknown>; geometry: unknown };
const fc = (features: F[]) => ({ type: 'FeatureCollection' as const, features }) as unknown as string;
let roadsCache: F[] | null = null;
function roads() {
  if (roadsCache) return roadsCache; const r = world.roads, out: F[] = [];
  for (let e = 0; e < r.eA.length; e++) { const c: number[][] = []; for (let k = r.eStart[e]; k < r.eStart[e + 1]; k++) c.push(toLonLat(r.pPos[k * 2], r.pPos[k * 2 + 1])); out.push({ type: 'Feature', properties: { c: r.eCls[e], w: r.eWidth[e] / 10, n: r.names[r.eName[e]], t: r.eFlags[e] & 16 ? 1 : 0 }, geometry: { type: 'LineString', coordinates: c } }) }
  return (roadsCache = out);
}
/** 2D reference map drawn by MapLibre from the same local dataset as the 3D world, so no tile server is involved. */
export default function MapView() {
  const ref = useRef<HTMLDivElement>(null), map = useRef<maplibre.Map | null>(null), satellite = useWorld((s) => s.satellite), route = useWorld((s) => s.route), place = useWorld((s) => s.place);
  useEffect(() => {
    maplibre.setWorkerUrl(workerUrl); const t = world.terrain, W = (t.nx - 1) * t.cell, H = (t.nz - 1) * t.cell, [cx, cy] = toLonLat(earth.x, earth.z);
    const wd = (k: number) => ['interpolate', ['exponential', 2], ['zoom'], 11, ['max', 0.35, ['*', ['get', 'w'], 0.02 * k]], 18, ['*', ['get', 'w'], 1.72 * k]] as unknown as number;
    const m = new maplibre.Map({
      container: ref.current!, center: [cx, cy], zoom: Math.log2((40075016 * Math.cos((cy * Math.PI) / 180) * innerHeight) / (512 * 2 * earth.dist * Math.tan(0.3927))), bearing: (-earth.heading * 180) / Math.PI, attributionControl: false, minZoom: 11.5, maxZoom: 19.5, maxPitch: 60,
      style: {
        version: 8, sources: {
          sat: { type: 'image', url: '/data/satellite.jpg', coordinates: [toLonLat(t.x0, t.z0), toLonLat(t.x0 + W, t.z0), toLonLat(t.x0 + W, t.z0 + H), toLonLat(t.x0, t.z0 + H)] as [[number, number], [number, number], [number, number], [number, number]] },
          roads: { type: 'geojson', data: fc(roads()) }, buildings: { type: 'geojson', data: fc([]) }, green: { type: 'geojson', data: fc([]) }, route: { type: 'geojson', data: fc([]) }, marks: { type: 'geojson', data: fc(landmarkRefs().map((l) => ({ type: 'Feature', properties: { n: l.name, id: l.landmark }, geometry: { type: 'Point', coordinates: toLonLat(l.x, l.z) } }))) },
          metro: { type: 'geojson', data: fc(world.metro.tracks.map((k) => ({ type: 'Feature', properties: { k: k.kind }, geometry: { type: 'LineString', coordinates: k.pts.map((p) => toLonLat(p[0], p[1])) } }))) },
          stations: { type: 'geojson', data: fc(world.metro.stations.map((s) => ({ type: 'Feature', properties: { n: s.name }, geometry: { type: 'Point', coordinates: toLonLat(s.x, s.z) } }))) },
          areas: { type: 'geojson', data: fc(world.pois.areas.map((a) => ({ type: 'Feature', properties: { n: a[0] }, geometry: { type: 'Point', coordinates: toLonLat(a[2], a[3]) } }))) },
        },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#141a21' } }, { id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 0 } },
          { id: 'gr', type: 'fill', source: 'green', minzoom: 14.3, paint: { 'fill-antialias': false, 'fill-color': ['match', ['get', 'k'], 'water', '#1d4a66', '#1c3328'] } },
          { id: 'b', type: 'fill', source: 'buildings', minzoom: 14.5, paint: { 'fill-color': ['interpolate', ['linear'], ['get', 'h'], 3, '#28323d', 15, '#3a4857', 60, '#6b7f94'], 'fill-outline-color': '#1a2129' } },
          { id: 'rf', type: 'line', source: 'roads', minzoom: 15.5, filter: ['>=', ['get', 'c'], 8], paint: { 'line-color': '#5a6470', 'line-width': 1, 'line-dasharray': [2, 2] } },
          { id: 'r2', type: 'line', source: 'roads', filter: ['all', ['>=', ['get', 'c'], 5], ['<=', ['get', 'c'], 7]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#4a5663', 'line-width': wd(0.9) } },
          { id: 'r1', type: 'line', source: 'roads', filter: ['<=', ['get', 'c'], 4], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['step', ['get', 'c'], '#d9a441', 3, '#93a1b0'], 'line-width': wd(1) } },
          { id: 'mt', type: 'line', source: 'metro', filter: ['==', ['get', 'k'], 'metro'], paint: { 'line-color': '#b070e0', 'line-width': 2.4 } }, { id: 'rl', type: 'line', source: 'metro', filter: ['==', ['get', 'k'], 'rail'], paint: { 'line-color': '#77818c', 'line-width': 1, 'line-dasharray': [4, 3] } },
          { id: 'rt', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#4db3ff', 'line-width': 6 } },
          { id: 'rn', type: 'symbol', source: 'roads', minzoom: 14, filter: ['!=', ['get', 'n'], ''], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-size': 12, 'text-font': ['Anek Latin Variable'] }, paint: { 'text-color': '#dfe6ec', 'text-halo-color': '#141a21', 'text-halo-width': 1.4 } },
          { id: 'ar', type: 'symbol', source: 'areas', maxzoom: 15.5, layout: { 'text-field': ['get', 'n'], 'text-size': 13, 'text-font': ['Anek Latin Variable'], 'text-letter-spacing': 0.06 }, paint: { 'text-color': '#9fb0c0', 'text-halo-color': '#141a21', 'text-halo-width': 1.2 } },
          { id: 'st', type: 'circle', source: 'stations', paint: { 'circle-radius': 4.5, 'circle-color': '#fff', 'circle-stroke-color': '#8b46c2', 'circle-stroke-width': 2.5 } }, { id: 'lm', type: 'circle', source: 'marks', paint: { 'circle-radius': 5, 'circle-color': '#e9b44c', 'circle-stroke-color': '#141a21', 'circle-stroke-width': 1.5 } },
          { id: 'ln', type: 'symbol', source: 'marks', layout: { 'text-field': ['get', 'n'], 'text-size': 13.5, 'text-font': ['Anek Latin Variable'], 'text-offset': [0, 0.9], 'text-anchor': 'top' }, paint: { 'text-color': '#ffd98a', 'text-halo-color': '#10151b', 'text-halo-width': 1.6 } },
        ],
      } as unknown as maplibre.StyleSpecification,
    });
    map.current = m; (window as unknown as { twinMap: unknown }).twinMap = m; m.on('error', (e) => console.error('map', e.error?.message ?? e));
    earth.map = { zoom: (k) => m.easeTo({ zoom: m.getZoom() - Math.log2(k) }), north: () => m.easeTo({ bearing: 0 }), look: (x, z) => m.easeTo({ center: toLonLat(x, z) }) };
    const have = new Map<string, F[]>(), green = new Map<string, F>(); let busy = false;
    const load = async () => {
      if (busy || m.getZoom() < 14.3) return; busy = true; const b = m.getBounds(), [x0, z0] = toLocal(b.getWest(), b.getNorth()), [x1, z1] = toLocal(b.getEast(), b.getSouth()), S = world.meta.chunk; let fresh = false;
      const list = world.meta.chunks.filter(([a, c]) => (a + 1) * S > x0 && a * S < x1 && (c + 1) * S > z0 && c * S < z1 && !have.has(`${a}_${c}`)).slice(0, 80);
      await Promise.all(list.map(async ([a, c]) => {
        const t = await readTwin(await cachedFetch(`/data/chunks/${a}_${c}.twin`)), A = t.arrays as Record<string, TwinArray>, f: F[] = [];
        for (let i = 0; i < A.bH.length; i++) { const rings = []; for (let q = A.bRing[i]; q < A.bRing[i + 1]; q++) { const pts = []; for (let v = A.bRingV[q]; v < A.bRingV[q + 1]; v++) pts.push(toLonLat(a * S + A.bPos[v * 2] / 50, c * S + A.bPos[v * 2 + 1] / 50)); pts.push(pts[0]); rings.push(pts) } f.push({ type: 'Feature', properties: { h: A.bH[i] / 10 }, geometry: { type: 'Polygon', coordinates: rings } }) }
        // parks, woods and lakes: the ground triangles of those materials, one multipolygon per kind
        const kinds: Record<string, number[][][][]> = { water: [], park: [] }, P = (v: number) => toLonLat(a * S + A.gPos[v * 2] / 80, c * S + A.gPos[v * 2 + 1] / 80);
        for (let i = 0; i < A.gIdx.length; i += 3) { const q = A.gMat[A.gIdx[i]], k = q === M.Water ? 'water' : q === M.Grass || q === M.Wood || q === M.Pitch ? 'park' : ''; if (k) kinds[k].push([[P(A.gIdx[i]), P(A.gIdx[i + 1]), P(A.gIdx[i + 2]), P(A.gIdx[i])]]) }
        for (const k in kinds) if (kinds[k].length) green.set(`${a}_${c}_${k}`, { type: 'Feature', properties: { k }, geometry: { type: 'MultiPolygon', coordinates: kinds[k] } });
        have.set(`${a}_${c}`, f); fresh = true;
      })).catch((e) => console.error('map buildings', e));
      busy = false; if (fresh && map.current === m) { (m.getSource('buildings') as maplibre.GeoJSONSource).setData(fc([...have.values()].flat())); (m.getSource('green') as maplibre.GeoJSONSource).setData(fc([...green.values()])) }
    };
    // the 3D camera follows the map, so switching back lands in the same place
    const sync = () => { const c = m.getCenter(), [x, z] = toLocal(c.lng, c.lat), mpp = (40075016 * Math.cos((c.lat * Math.PI) / 180)) / (512 * 2 ** m.getZoom()); earth.flyTo(x, z, Math.max(40, (innerHeight * mpp) / (2 * Math.tan(0.3927))), (m.getPitch() * Math.PI) / 180 + 0.02) };
    m.on('load', () => { void load(); m.on('moveend', () => { sync(); void load() }) }); m.on('click', 'lm', (e) => { const l = landmarkRefs().find((q) => q.landmark === e.features?.[0]?.properties.id); if (l) { goTo(l); m.easeTo({ center: toLonLat(l.x, l.z), zoom: Math.max(16, m.getZoom()) }) } });
    m.on('mouseenter', 'lm', () => (m.getCanvas().style.cursor = 'pointer')); m.on('mouseleave', 'lm', () => (m.getCanvas().style.cursor = '')); return () => { map.current = null; earth.map = null; m.remove() };
  }, []);
  useEffect(() => { const m = map.current; if (!m) return; const f = () => { m.setLayoutProperty('sat', 'visibility', satellite ? 'visible' : 'none'); m.setPaintProperty('b', 'fill-opacity', satellite ? 0.35 : 1); m.setLayoutProperty('gr', 'visibility', satellite ? 'none' : 'visible'); (m.getSource('route') as maplibre.GeoJSONSource)?.setData(fc(route ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.pts.map((p) => toLonLat(p[0], p[2])) } }] : [])) }; if (m.isStyleLoaded()) f(); else m.once('load', f) }, [satellite, route]);
  useEffect(() => { if (place && map.current) map.current.easeTo({ center: toLonLat(place.x, place.z), zoom: Math.max(15.5, map.current.getZoom()) }) }, [place]);
  return <div ref={ref} className="map2d" />;
}
