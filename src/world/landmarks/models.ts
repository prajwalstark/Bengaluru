import * as THREE from 'three';
import { world } from '../WorldData';
import { Kit } from './kit';

export const INTERIORS: { id: string; x: number; z: number; r: number }[] = [
  { id: 'orion', x: 1318, z: -2080, r: 110 },
  { id: 'gtworld', x: 943, z: 2068, r: 45 },
];

/** white Dravidian tower with gold finials */
export function gopuram(k: Kit, x: number, y: number, z: number, w: number, d: number, h: number, tiers: number, ry = 0) {
  for (let i = 0; i < tiers; i++) {
    const s = 1 - (i / tiers) * 0.66, y0 = y + (h * i) / tiers, th = h / tiers;
    k.box('marble', x, y0, z, w * s, th * 0.74, d * s, ry); k.box('marble', x, y0 + th * 0.74, z, w * s * 1.1, th * 0.14, d * s * 1.1, ry); k.box('gold', x, y0 + th * 0.88, z, w * s * 1.02, th * 0.05, d * s * 1.02, ry);
    if (i < tiers - 1) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const c = Math.cos(ry), n = Math.sin(ry), px = a * w * s * 0.46, pz = b * d * s * 0.46; k.dome('marble', x + px * c + pz * n, y0 + th * 0.9, z - px * n + pz * c, w * 0.055, 1.4, 8) }
  }
  k.vault('marble', x, y + h, z, d * 0.2, w * 0.4, ry, 1.25); for (const o of [-0.13, 0, 0.13]) k.cyl('gold', x + Math.cos(ry) * o * w, y + h + d * 0.24, z - Math.sin(ry) * o * w, w * 0.022, 0.02, w * 0.13, 8);
}

/** Kerala style: low walls, stacked tiled hip roofs, tall brass lamp */
export function guruvayur() {
  const k = new Kit(), x = 867.4, z = -2179, r = 0.326, Y = world.h(x, z) + 0.2;
  k.box('sandstone', x, Y - 1.2, z, 21, 1.8, 23, r); k.box('plaster', x, Y + 0.6, z, 18.5, 3.2, 20.5, r); k.box('wood', x, Y + 3.5, z, 19, 0.3, 21, r);
  const hip = (w: number, d: number, h: number, y: number, t: number) => { const g = new THREE.CylinderGeometry(t, 0.7071, 1, 4, 1); g.rotateY(Math.PI / 4); g.scale(w, h, d); k.add('tile', g, x, y + h / 2, z, r) };
  hip(22, 24, 3.4, Y + 3.8, 0.4); k.box('plaster', x, Y + 7, z, 8.5, 1.8, 9.5, r); hip(11, 12, 3, Y + 8.6, 0.06); k.cyl('gold', x, Y + 11.5, z, 0.25, 0.03, 1.5, 8);
  k.cyl('gold', x + 12.5, Y - 0.6, z + 3, 0.3, 0.12, 11, 10); for (let i = 1; i < 7; i++) k.cyl('gold', x + 12.5, Y + i * 1.4, z + 3, 0.62 - i * 0.05, 0.62 - i * 0.05, 0.08, 12);
  return k.build('guruvayur');
}

/** Hillock temple with the tall monolithic Anjaneya (mapped precinct; figure is stylised) */
export function veeranjaneya() {
  const k = new Kit(), x = 395.6, z = -1840.8, r = 0.24, ys = [[422, -1855], [378, -1866], [368, -1826], [412, -1815]].map(([a, b]) => world.h(a, b)), Y = Math.max(...ys) + 0.3, lo = Math.min(...ys);
  k.box('rock', x, lo - 1, z, 44, Y - lo + 1.8, 41, r); k.box('paving', x, Y + 0.6, z, 43, 0.25, 40, r); k.box('marble', x - 6, Y + 0.8, z, 20, 5.2, 18, r); k.box('white', x - 6, Y + 6, z, 21.5, 0.5, 19.5, r); gopuram(k, x - 6, Y + 6.5, z, 9, 9, 11, 5, r);
  gopuram(k, x + 17, Y + 5.4, z + 4, 5, 10, 9, 4, r); for (const o of [-3.7, 3.7]) k.box('marble', x + 17 - o * 0.24, Y + 0.8, z + 4 + o, 4.6, 4.8, 2.4, r);
  const X = x + 7, Zz = z - 12, b = Y + 0.8; k.cyl('sandstone', X, b, Zz, 2.4, 2, 1.8, 16); const s = b + 1.8; // 6.7 m figure
  for (const o of [-0.5, 0.5]) k.cyl('orange', X, s, Zz + o, 0.42, 0.38, 2.7, 10); k.cyl('gold', X, s + 2.3, Zz, 0.98, 0.85, 0.9, 14); k.cyl('orange', X, s + 3, Zz, 0.78, 1.05, 1.9, 14);
  k.add('orange', new THREE.SphereGeometry(0.62, 16, 12), X, s + 5.5, Zz); k.cyl('gold', X, s + 5.8, Zz, 0.6, 0.1, 1.1, 12); for (const o of [-1.2, 1.2]) { k.cyl('orange', X + 0.2, s + 3, Zz + o, 0.24, 0.3, 1.8, 8); k.add('orange', new THREE.SphereGeometry(0.3, 10, 8), X + 0.35, s + 3, Zz + o) }
  k.cyl('gold', X + 0.7, s, Zz + 1.35, 0.1, 0.1, 3, 8); k.add('gold', new THREE.SphereGeometry(0.5, 14, 10), X + 0.7, s + 3.2, Zz + 1.35);
  return k.build('veeranjaneya');
}
