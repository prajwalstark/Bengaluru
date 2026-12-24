import { create } from 'zustand';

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
  set: (p: Partial<S>) => void;
}

const q = new URLSearchParams(location.search);
export const params = q;
const pick = <T extends string>(k: string, all: readonly T[], d: T): T => (all.includes(q.get(k) as T) ? (q.get(k) as T) : d);

export const useWorld = create<S>((set) => ({
  ready: false, loadLabel: 'Starting', loadProgress: 0, chunksLoaded: 0, chunksWanted: 0,
  mode: 'fly',
  quality: pick('quality', ['low', 'medium', 'high', 'ultra'] as const, 'high'),
  time: pick('time', ['dawn', 'morning', 'afternoon', 'golden', 'sunset', 'blue', 'night'] as const, 'golden'),
  weather: pick('weather', ['clear', 'cloudy', 'overcast', 'lightRain', 'heavyRain', 'fog'] as const, 'clear'),
  traffic: pick('traffic', ['low', 'medium', 'high', 'rush'] as const, 'medium'),
  place: null, building: null, labels: true,
  set: (p) => set(p),
}));
