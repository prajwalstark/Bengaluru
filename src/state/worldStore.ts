import { create } from 'zustand';
import type { Progress, Route } from '../navigation/RoutePlanner';

export type Mode = 'walk' | 'drive' | 'fly' | 'drone' | 'earth';
export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export type TimeOfDay = 'dawn' | 'morning' | 'afternoon' | 'golden' | 'sunset' | 'blue' | 'night';
export type Weather = 'clear' | 'cloudy' | 'overcast' | 'lightRain' | 'heavyRain' | 'fog';
export type Traffic = 'low' | 'medium' | 'high' | 'rush';

export interface PlaceRef { name: string; kind: string; x: number; z: number; landmark?: string; osm?: number }
export interface BuildingRef { chunk: string; uid: number; index: number; name: string; type: string; height: number; heightSource: string; levels: number; footprint: string; osm: number; osmType: string; x: number; z: number }

interface S {
  ready: boolean;
  loadLabel: string;
  loadProgress: number;
  chunksLoaded: number;
  chunksWanted: number;
  mode: Mode;
  quality: Quality;
  time: TimeOfDay;
  weather: Weather;
  traffic: Traffic;
  place: PlaceRef | null;
  building: BuildingRef | null;
  labels: boolean;
  /** true while the 2D reference map covers the world */
  map2d: boolean;
  satellite: boolean;
  route: Route | null; progress: Progress | null; routeError: string;
  third: boolean; cockpit: boolean; car: string;
  panel: 'none' | 'search' | 'settings' | 'route' | 'film' | 'play';
  audio: boolean; volumes: Record<string, number>;
  adaptive: boolean; hint: string; hideUi: boolean;
  set: (p: Partial<S>) => void;
}

const q = new URLSearchParams(location.search);
export const params = q;
const pick = <T extends string>(k: string, all: readonly T[], d: T): T => (all.includes(q.get(k) as T) ? (q.get(k) as T) : d);

/** phones and tablets start lighter: less to download and to hold in memory. The quality menu can still raise it. */
const touch = matchMedia('(pointer: coarse)').matches, memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;

export const useWorld = create<S>((set) => ({
  ready: false, loadLabel: 'Starting', loadProgress: 0, chunksLoaded: 0, chunksWanted: 0,
  mode: 'fly',
  quality: pick('quality', ['low', 'medium', 'high', 'ultra'] as const, touch ? (memory <= 4 ? 'low' : 'medium') : 'high'),
  time: pick('time', ['dawn', 'morning', 'afternoon', 'golden', 'sunset', 'blue', 'night'] as const, 'golden'),
  weather: pick('weather', ['clear', 'cloudy', 'overcast', 'lightRain', 'heavyRain', 'fog'] as const, 'clear'),
  traffic: pick('traffic', ['low', 'medium', 'high', 'rush'] as const, 'medium'),
  place: null, building: null, labels: true,
  map2d: false, satellite: false, route: null, progress: null, routeError: '',
  third: true, cockpit: false, car: 'hatch', panel: 'none',
  audio: false, volumes: { master: 0.7, traffic: 0.8, engine: 0.7, people: 0.6, birds: 0.5, wind: 0.5, rain: 0.8, temple: 0.6, metro: 0.7 },
  adaptive: !q.has('quality'), hint: '', hideUi: q.has('noui'),
  set: (p) => set(p),
}));
