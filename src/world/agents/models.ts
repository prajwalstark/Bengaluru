import * as THREE from 'three';
import { SEATS, VEH_FINE, VEH_NEAR } from './vehicles';

/** one shape in vehicles.bin: offsets of its arrays, written by scripts/models/cars.py */
interface Shape { n: number; i: number; pos: number; nrm: number; look: number; col: number; ix: number }
type Entry = { [k in 'solid0' | 'glass0' | 'solid1']: Shape } & { seats: [number, number, number][]; wheel: [number, number, number] };
/** hatchback, saloon and SUV: vehicle types 0, 1 and 2 */
const ORDER = ['hatch', 'sedan', 'suv'];

function shape(buf: ArrayBuffer, at: number, s: Shape) {
  const g = new THREE.BufferGeometry(), P = new Int16Array(buf, at + s.pos, s.n * 3), N = new Int8Array(buf, at + s.nrm, s.n * 4), L = new Uint8Array(buf, at + s.look, s.n), K = new Uint8Array(buf, at + s.col, s.n * 4), c = new THREE.Color();
  const p = new Float32Array(s.n * 3), n = new Float32Array(s.n * 3), a = new Float32Array(s.n * 4), o = new Float32Array(s.n);
  for (let i = 0; i < s.n; i++) {
    for (let k = 0; k < 3; k++) { p[i * 3 + k] = P[i * 3 + k] / 12000; n[i * 3 + k] = N[i * 4 + k] / 127 }
    // painted panels take the car's own colour and need no wheel openings cut out: this body has real ones
    if (L[i]) { c.setRGB(K[i * 4] / 255, K[i * 4 + 1] / 255, K[i * 4 + 2] / 255, THREE.SRGBColorSpace); a.set([c.r, c.g, c.b], i * 4) } a[i * 4 + 3] = L[i]; o[i] = K[i * 4 + 3] / 255;
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(a, 4)); g.setAttribute('aOcc', new THREE.BufferAttribute(o, 1));
  g.setIndex(new THREE.BufferAttribute(s.n < 65536 ? new Uint16Array(buf, at + s.ix, s.i) : new Uint32Array(buf, at + s.ix, s.i), 1)); return g;
}

/** Puts the cars made in Blender in place of the ones drawn in code, which stay if the file cannot be read. Runs before anything is built from them. */
export async function loadVehicles() {
  const r = await fetch('/data/vehicles.bin'); if (!r.ok) throw new Error(`vehicles.bin: ${r.status}`);
  const buf = await r.arrayBuffer(), len = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as Record<string, Entry>;
  ORDER.forEach((name, t) => { const e = head[name]; if (!e) return; VEH_FINE[t] = { solid: shape(buf, 4 + len, e.solid0), glass: shape(buf, 4 + len, e.glass0) }; VEH_NEAR[t] = shape(buf, 4 + len, e.solid1); SEATS[t] = e.seats });
}
