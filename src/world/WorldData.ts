import { cachedFetch, setCacheVersion } from '../performance/AssetCache';
import { setOrigin } from '../navigation/CoordinateConverter';
import { inflate, readTwin } from '../utils/twin';
import { sampleTerrain, type TerrainGrid } from './heightField';

export interface WorldMeta {
  origin: { lon: number; lat: number; mPerLon: number; mPerLat: number };
  bounds: [number, number, number, number];
  bbox: [number, number, number, number];
  chunk: number;
  pad: number;
  chunks: [number, number, number, number][];
  buildingNames: string[];
  landmarkFootprints: string[];
  version: string;
  stats: Record<string, number>;
  sources: { name: string; license: string; text: string; url: string; via?: string }[];
}

export const enum RF { Fwd = 1, Back = 2, Walk = 4, Bridge = 8, Tunnel = 16, Link = 32, Elevated = 64 }

export interface RoadData {
  nPos: Float32Array; eA: Uint32Array; eB: Uint32Array; eCls: Uint8Array; eFlags: Uint8Array; eName: Uint32Array;
  eWidth: Uint8Array; eSpeed: Uint8Array; eLen: Float32Array; eStart: Uint32Array; eOsm: Float64Array;
  pPos: Float32Array; pOff: Float32Array; pClr: Uint8Array; signals: Uint32Array; crossings: Float32Array; restrictions: Uint32Array;
  names: string[]; classes: string[];
}
export interface Track { kind: 'metro' | 'rail'; name: string; osm: number; pts: [number, number][]; tunnel: number[] }
export interface Station { name: string; kind: string; x: number; z: number; osm: number }
export interface MetroData { tracks: Track[]; stations: Station[] }
export interface PoiData { places: [string, string, number, number][]; osm: [string, string, number, number, number][]; areas: [string, string, number, number, number][] }

export class World {
  constructor(
    readonly meta: WorldMeta,
    readonly terrain: TerrainGrid,
    readonly roads: RoadData,
    readonly metro: MetroData,
    readonly pois: PoiData,
    readonly roof: { h: Uint8Array; nx: number; nz: number; x0: number; z0: number; cell: number },
  ) {}
  /** height of the tallest obstacle in the 8 m cell, metres above ground */
  obstacle(x: number, z: number) {
    const r = this.roof, i = Math.floor((x - r.x0) / r.cell), j = Math.floor((z - r.z0) / r.cell);
    return i < 0 || j < 0 || i >= r.nx || j >= r.nz ? 0 : r.h[j * r.nx + i];
  }
  /** scene height needed to clear everything within `r` metres */
  clearance(x: number, z: number, r = 8) {
    let o = 0;
    for (let a = -r; a <= r; a += 8) for (let b = -r; b <= r; b += 8) o = Math.max(o, this.obstacle(x + a, z + b));
    return this.h(x, z) + o;
  }
  /** ground elevation in scene metres (scene y=0 is terrain.base above sea level) */
  h = (x: number, z: number) => sampleTerrain(this.terrain, x, z);
  inside(x: number, z: number, m = 0) {
    const [a, b, c, d] = this.meta.bounds;
    return x > a + m && x < c - m && z > b + m && z < d - m;
  }
}

export let world: World;

const json = async <T,>(url: string): Promise<T> => JSON.parse(new TextDecoder().decode(await inflate(await cachedFetch(url))));

export async function loadWorld(progress: (label: string, f: number) => void): Promise<World> {
  progress('Reading world index', 0.05);
  const meta: WorldMeta = await (await fetch('/data/world.json', { cache: 'no-cache' })).json();
  await setCacheVersion(meta.version);
  setOrigin(meta.origin);
  progress('Terrain and road network', 0.2);
  const [t, r, metro, pois, roof] = await Promise.all([
    cachedFetch('/data/terrain.twin').then((b) => readTwin<Omit<TerrainGrid, 'h'>>(b)),
    cachedFetch('/data/roads.twin').then((b) => readTwin<{ names: string[]; classes: string[] }>(b)),
    json<MetroData>('/data/metro.json'),
    json<PoiData>('/data/pois.json'),
    cachedFetch('/data/roof.twin').then((b) => readTwin<{ nx: number; nz: number; x0: number; z0: number; cell: number }>(b)),
  ]);
  progress('Assembling city', 0.6);
  world = new World(
    meta,
    { ...t.meta, h: t.arrays.h as Float32Array },
    { ...(r.arrays as unknown as RoadData), names: r.meta.names, classes: r.meta.classes },
    metro,
    pois,
    { ...roof.meta, h: roof.arrays.h as Uint8Array },
  );
  return world;
}
