import { B } from '../world/materialsIds';
import { BuildingMesh } from './meshBuilder';

/** items of fronts.bin in the order used here; made by scripts/models/fronts.py */
export const FRONT = { win2: 0, grill2: 1, win3: 2, grill3: 3, door: 4, shutter: 5, ac: 6, acold: 7, plant: 8, plant2: 9, chair: 10, crate: 11 } as const;
/** numbers per item: kind, x, y, z, direction it faces, size across, up and out, tint 0..1 */
export const STRIDE = 9;

// the same sums as h11 and h21 in the wall shader, in single precision, so that a frame lands where the wall shows a window
const f = Math.fround, fract = (x: number) => f(x - Math.floor(x));
export const h11 = (v: number) => { let p = fract(f(f(v) * f(0.1031))); p = f(p * f(p + f(33.33))); p = f(p * f(p + p)); return fract(p) };
export const h21 = (x: number, y: number) => { const a = fract(f(f(x) * f(0.1031))), b = fract(f(f(y) * f(0.1031))), k = f(33.33), d = f(f(a * f(b + k)) + f(f(b * f(a + k)) + f(a * f(a + k)))), X = f(a + d), Y = f(b + d), Z = f(a + d); return fract(f(f(X + Y) * Z)) };

export interface Wall { ax: number; az: number; ux: number; uz: number; L: number; floor: number; h: number; type: number; seed: number; shop: boolean }
export class Fronts {
  out: number[] = [];
  /** air conditioners of the building in hand: wall, floor, place along it */
  units: number[] = []; boxes = new BuildingMesh();
  put(kind: number, w: Wall, s: number, y: number, d: number, sx: number, sy: number, sz: number, tint: number, turn = 0) { const nx = w.uz, nz = -w.ux; this.out.push(kind, w.ax + w.ux * s + nx * d, y, w.az + w.uz * s + nz * d, Math.atan2(nx, nz) + turn, sx, sy, sz, tint) }
  /** frames, doors and closed shutters of one street wall, laid out by the rules of the wall shader */
  wall(w: Wall) {
    const { L, type, seed, floor } = w, H = Math.round(w.h * 10) / 10, fh = H / Math.max(1, Math.floor(H / 3.15 + 0.5));
    if (type > 9 || type === B.Temple || type === B.Industrial || (type === 7 && H >= 9) || (type === 2 && H > 14 && h11(seed * 7.7) > 0.45)) return;
    const home = type < 2, nb = Math.max(1, Math.floor(L / (home ? 2.7 + h11(seed) * 1.1 : 3.1))), wb = L / nb, ww = type === 5 ? 0.36 : 0.27 + 0.09 * h11(seed * 4), wide = wb * ww * 2, three = wide > 1.5, floors = Math.min(9, Math.round(H / fh)), shops = w.shop && type >= 1 && L >= 2.4, tint = h11(seed * 6.7);
    if (shops) { const n = Math.max(1, Math.floor(L / 3.6)), sw = L / n, bb = fh > 2.7 ? Math.min(3.7, fh) - 0.95 : fh; for (let i = 0; i < n; i++) { const k = h21(i + seed, seed * 2); if (h11(k * 77 + 0.3) < 0.14) this.put(FRONT.shutter, w, (i + 0.5) * sw, floor, 0.03, (sw - 0.24) / 1.6, bb / 1.56, 1.1, h11(k * 13)) } }
    else if (home && wb > 1.3 && fh > 2.35) this.put(FRONT.door, w, wb / 2, floor, 0, 1, 1, 1, h11(seed * 6));
    if (wb < 1.6 || fh < 2.2) return;
    for (let i = shops ? 1 : 0; i < floors; i++) for (let b = 0; b < nb; b++) {
      if (!i && home && !b) continue; const y0 = i * fh + 0.95, y1 = Math.min((i + 1) * fh - 0.77, H - 0.75); if (y1 - y0 < 0.7) continue;
      this.put((three ? FRONT.win3 : FRONT.win2) + (home ? 1 : 0), w, (b + 0.5) * wb, floor + y0, 0, wide / 1.9, (y1 - y0) / 1.5, 1, tint);
    }
  }
}
