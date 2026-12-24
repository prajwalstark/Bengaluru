/**
 * WGS84 <-> local metres. +x east, +z south, matching scripts/data/config.py.
 * The local frame scales degrees at the corridor's centre latitude; across the 8 km
 * extent the error against a true transverse projection stays under one metre.
 */
let lon0 = 77.543, lat0 = 12.99225, mLon = 108488.038, mLat = 110630.415;

export function setOrigin(o: { lon: number; lat: number; mPerLon: number; mPerLat: number }) {
  lon0 = o.lon; lat0 = o.lat; mLon = o.mPerLon; mLat = o.mPerLat;
}
export const toLocal = (lon: number, lat: number): [number, number] => [(lon - lon0) * mLon, -(lat - lat0) * mLat];
export const toLonLat = (x: number, z: number): [number, number] => [lon0 + x / mLon, lat0 - z / mLat];

export function formatLatLon(lat: number, lon: number, digits = 5) {
  return `${Math.abs(lat).toFixed(digits)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(digits)}° ${lon >= 0 ? 'E' : 'W'}`;
}
