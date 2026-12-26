import * as THREE from 'three';
import { dressPeople, KINDS } from './people';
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

/** start of a file written by the model scripts: length of the table, the table, then the arrays */
export async function open<T>(url: string) { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); const buf = await r.arrayBuffer(), len = new DataView(buf).getUint32(0, true); return { buf, at: 4 + len, head: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as T } }

/** Puts the cars made in Blender in place of the ones drawn in code, which stay if the file cannot be read. Runs before anything is built from them. */
export async function loadVehicles() {
  const { buf, at, head } = await open<Record<string, Entry>>('/data/vehicles.bin');
  ORDER.forEach((name, t) => { const e = head[name]; if (!e) return; VEH_FINE[t] = { solid: shape(buf, at, e.solid0), glass: shape(buf, at, e.glass0) }; VEH_NEAR[t] = shape(buf, at, e.solid1); SEATS[t] = e.seats });
  // the auto, two-wheelers, bus and van are drawn in code and only take their contact shade from Blender
  const S = await open<{ kind: number; level: number; points: number; at: number }[]>('/data/shade.bin');
  for (const e of S.head) { const g = e.level ? VEH_NEAR[e.kind] : VEH_FINE[e.kind].solid; if (g.attributes.position.count === e.points) g.setAttribute('aOcc', new THREE.BufferAttribute(new Uint8Array(S.buf, S.at + e.at, e.points), 1, true)); else console.warn(`shade.bin does not fit vehicle ${e.kind}`) }
}

/** Bodies and clothes from scripts/models/people.py, by kind, near and mid. If the file cannot be read, the simpler figures drawn in code walk the streets. */
export async function loadPeople() {
  let made: THREE.BufferGeometry[][] | null = null;
  try {
    const { buf, at, head } = await open<{ kind: number; level: number; points: number; corners: number; at: number }[]>('/data/people.bin'), up4 = (n: number) => Math.ceil(n / 4) * 4, out: THREE.BufferGeometry[][] = Array.from({ length: KINDS }, () => []);
    for (const e of head) {
      const n = e.points, start = at + e.at, P = new Int16Array(buf, start, n * 3), b = start + up4(n * 6), N = new Int8Array(buf, b, n * 3), J = new Uint8Array(buf, b + n * 3, n * 2), S = new Int8Array(buf, b + n * 5, n), O = new Uint8Array(buf, b + n * 6, n * 2), woman = e.kind === 1 || e.kind === 3 ? 2 : 0;
      const p = new Float32Array(n * 3), m = new Float32Array(n * 3), l = new Float32Array(n * 4), o = new Float32Array(n);
      // aLimb: colour group, joint with how little it moves behind the point, side, option (hair is taken off under a helmet)
      for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { p[i * 3 + k] = P[i * 3 + k] / 12000; m[i * 3 + k] = N[i * 3 + k] / 127 } l.set([J[i * 2], J[i * 2 + 1] + O[i * 2] / 255, S[i], J[i * 2] === 3 ? 8 : 0], i * 4); o[i] = O[i * 2 + 1] / 255 + woman }
      const g = new THREE.BufferGeometry(); for (const [k, a, q] of [['position', p, 3], ['normal', m, 3], ['aLimb', l, 4], ['aShade', o, 1]] as const) g.setAttribute(k, new THREE.BufferAttribute(a, q));
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(new Uint16Array(buf, b + up4(n * 8), e.corners)), 1)); out[e.kind][e.level] = g;
    }
    made = out;
  } catch (e) { console.warn('simple people in use:', e) }
  dressPeople(made);
}
