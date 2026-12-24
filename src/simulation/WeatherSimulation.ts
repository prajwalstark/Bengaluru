import * as THREE from 'three';
import type { TimeOfDay, Weather } from '../state/worldStore';

/** IST clock hours for the presets; sun positions follow from real solar geometry for 13°N on 23 November. */
export const TIME_HOURS: Record<TimeOfDay, number> = { dawn: 6.55, morning: 8.6, afternoon: 13.2, golden: 16.75, sunset: 17.62, blue: 18.15, night: 21.5 };
export const TIME_LABELS: Record<TimeOfDay, string> = { dawn: 'Early morning', morning: 'Morning', afternoon: 'Afternoon', golden: 'Golden hour', sunset: 'Sunset', blue: 'Blue hour', night: 'Night' };
export const WEATHER_LABELS: Record<Weather, string> = { clear: 'Clear', cloudy: 'Cloudy', overcast: 'Overcast', lightRain: 'Light rain', heavyRain: 'Heavy rain', fog: 'Fog' };

export interface WeatherState { cover: number; sun: number; grey: number; haze: number; wet: number; rain: number }
export const WEATHER: Record<Weather, WeatherState> = {
  clear: { cover: 0.32, sun: 1, grey: 0, haze: 1 / 9500, wet: 0, rain: 0 },
  cloudy: { cover: 0.58, sun: 0.72, grey: 0.25, haze: 1 / 7000, wet: 0, rain: 0 },
  overcast: { cover: 0.97, sun: 0.1, grey: 0.85, haze: 1 / 4500, wet: 0, rain: 0 },
  lightRain: { cover: 0.97, sun: 0.08, grey: 0.9, haze: 1 / 2300, wet: 0.75, rain: 0.35 },
  heavyRain: { cover: 1, sun: 0.03, grey: 1, haze: 1 / 850, wet: 1, rain: 1 },
  fog: { cover: 0.85, sun: 0.2, grey: 0.85, haze: 1 / 300, wet: 0.15, rain: 0 },
};

const LAT = THREE.MathUtils.degToRad(12.99), DECL = THREE.MathUtils.degToRad(-20.3);
const EOT = 13.4 / 60, LON_OFFSET = (77.54 - 82.5) / 15; // IST meridian is 82.5°E

/** direction to the sun in scene axes (+x east, +y up, +z south) */
export function sunDirection(hourIST: number, out = new THREE.Vector3()) {
  const ha = (hourIST + LON_OFFSET + EOT - 12) * 15 * THREE.MathUtils.DEG2RAD;
  const sinEl = Math.sin(LAT) * Math.sin(DECL) + Math.cos(LAT) * Math.cos(DECL) * Math.cos(ha);
  const e = -Math.cos(DECL) * Math.sin(ha), n = Math.cos(LAT) * Math.sin(DECL) - Math.sin(LAT) * Math.cos(DECL) * Math.cos(ha);
  return out.set(e, sinEl, -n).normalize();
}

type Key = { el: number; zen: number[]; hor: number[]; sun: number[]; amb: number };
const KEYS: Key[] = [
  { el: -18, zen: [0.0025, 0.004, 0.011], hor: [0.02, 0.019, 0.026], sun: [0, 0, 0], amb: 0.5 },
  { el: -8, zen: [0.012, 0.028, 0.085], hor: [0.1, 0.1, 0.17], sun: [0, 0, 0], amb: 0.7 },
  { el: -3, zen: [0.045, 0.085, 0.21], hor: [0.42, 0.26, 0.24], sun: [0, 0, 0], amb: 0.85 },
  { el: 1, zen: [0.1, 0.17, 0.35], hor: [0.86, 0.46, 0.24], sun: [2.0, 0.72, 0.24], amb: 0.95 },
  { el: 8, zen: [0.14, 0.26, 0.52], hor: [0.86, 0.63, 0.43], sun: [3.4, 2.05, 1.05], amb: 1 },
  { el: 25, zen: [0.12, 0.29, 0.64], hor: [0.6, 0.71, 0.82], sun: [3.9, 3.35, 2.6], amb: 1 },
  { el: 60, zen: [0.09, 0.25, 0.62], hor: [0.54, 0.68, 0.84], sun: [4.2, 3.9, 3.4], amb: 1 },
];
export interface SkyState { zenith: THREE.Color; horizon: THREE.Color; sun: THREE.Color; ambient: number; night: number }
const grey = new THREE.Color();
export function skyFor(elevationDeg: number, w: WeatherState, out: SkyState) {
  let i = 0;
  while (i < KEYS.length - 2 && elevationDeg > KEYS[i + 1].el) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = THREE.MathUtils.clamp((elevationDeg - a.el) / (b.el - a.el), 0, 1);
  const mix = (k: 'zen' | 'hor' | 'sun', c: THREE.Color) => c.setRGB(...([0, 1, 2].map((n) => a[k][n] + (b[k][n] - a[k][n]) * t) as [number, number, number]));
  mix('zen', out.zenith); mix('hor', out.horizon); mix('sun', out.sun).multiplyScalar(w.sun);
  out.ambient = a.amb + (b.amb - a.amb) * t;
  // rain cloud flattens the sky to a dim, slightly blue grey
  const lum = (c: THREE.Color) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
  const base = lum(out.horizon) * 0.62 + lum(out.zenith) * 0.4;
  out.horizon.lerp(grey.setRGB(base * 0.95, base, base * 1.05), w.grey);
  out.zenith.lerp(grey.setRGB(base * 0.62, base * 0.68, base * 0.76), w.grey);
  out.night = 1 - THREE.MathUtils.smoothstep(elevationDeg + (w.grey > 0.8 ? -2 : 0), -5, 3);
  return out;
}
