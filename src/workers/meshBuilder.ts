/** Growable buffers for merged geometry. */
class Grow<T extends Float32Array | Int8Array | Uint8Array | Uint16Array | Uint32Array> {
  n = 0;
  constructor(public a: T) {}
  need(k: number) {
    if (this.n + k <= this.a.length) return;
    const b = new (this.a.constructor as new (n: number) => T)(Math.max(this.a.length * 2, this.n + k));
    b.set(this.a as never);
    this.a = b;
  }
  done(): T { return this.a.slice(0, this.n) as T }
}

export interface BuiltMesh {
  position: Float32Array; normal: Int8Array; index: Uint32Array;
  /** buildings: metres along wall, metres above floor level, wall length */
  aUv?: Float32Array;
  /** buildings: type, seed, wall flags, spare */
  aData?: Uint8Array;
  /** buildings: index in chunk, height in decimetres */
  aInfo?: Uint16Array;
  /** ground and decks: material id */
  aMat?: Uint8Array;
}

export class BuildingMesh {
  p = new Grow(new Float32Array(1 << 16)); nr = new Grow(new Int8Array(1 << 16)); u = new Grow(new Float32Array(1 << 16));
  d = new Grow(new Uint8Array(1 << 16)); f = new Grow(new Uint16Array(1 << 15)); ix = new Grow(new Uint32Array(1 << 16));
  type = 0; seed = 0; flags = 0; bld = 0; hdm = 0;
  get count() { return this.p.n / 3 }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, s = 0, t = 0, len = 0) {
    this.p.need(3); this.nr.need(4); this.u.need(3); this.d.need(4); this.f.need(2);
    const { p, nr, u, d, f } = this;
    p.a[p.n++] = x; p.a[p.n++] = y; p.a[p.n++] = z;
    nr.a[nr.n++] = nx * 127; nr.a[nr.n++] = ny * 127; nr.a[nr.n++] = nz * 127; nr.a[nr.n++] = 0;
    u.a[u.n++] = s; u.a[u.n++] = t; u.a[u.n++] = len;
    d.a[d.n++] = this.type; d.a[d.n++] = this.seed; d.a[d.n++] = this.flags; d.a[d.n++] = 0;
    f.a[f.n++] = this.bld; f.a[f.n++] = this.hdm;
  }
  tri(a: number, b: number, c: number) { this.ix.need(3); const x = this.ix; x.a[x.n++] = a; x.a[x.n++] = b; x.a[x.n++] = c }
  /** vertical quad from A to B; the visible side is to the left-hand normal (dz,-dx) */
  wall(ax: number, az: number, bx: number, bz: number, y0: number, y1: number, floor: number) {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    if (L < 1e-3) return;
    const nx = dz / L, nz = -dx / L, k = this.count;
    this.v(ax, y0, az, nx, 0, nz, 0, y0 - floor, L); this.v(bx, y0, bz, nx, 0, nz, L, y0 - floor, L);
    this.v(bx, y1, bz, nx, 0, nz, L, y1 - floor, L); this.v(ax, y1, az, nx, 0, nz, 0, y1 - floor, L);
    this.tri(k, k + 2, k + 1); this.tri(k, k + 3, k + 2);
  }
  /** oriented box: centre, half extents along (ux,uz) and its perpendicular */
  box(cx: number, cz: number, ux: number, uz: number, hu: number, hv: number, y0: number, y1: number, floor = y0, bottom = false) {
    const px = -uz, pz = ux;
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [cx + ux * hu * a + px * hv * b, cz + uz * hu * a + pz * hv * b]);
    for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; this.wall(a[0], a[1], b[0], b[1], y0, y1, floor) }
    let k = this.count;
    for (const q of c) this.v(q[0], y1, q[1], 0, 1, 0, q[0], y1 - floor, 0);
    this.tri(k, k + 2, k + 1); this.tri(k, k + 3, k + 2);
    if (bottom) {
      k = this.count;
      for (const q of c) this.v(q[0], y0, q[1], 0, -1, 0, q[0], 0, 0);
      this.tri(k, k + 1, k + 2); this.tri(k, k + 2, k + 3);
    }
  }
  cyl(cx: number, cz: number, r: number, y0: number, y1: number, n = 8, top = r) {
    const k = this.count;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      this.v(cx + c * r, y0, cz + s * r, c, 0, s); this.v(cx + c * top, y1, cz + s * top, c, 0.2, s);
      if (i) { const j = k + i * 2; this.tri(j - 2, j - 1, j + 1); this.tri(j - 2, j + 1, j) }
    }
    if (top > 0.05) {
      const m = this.count;
      this.v(cx, y1 + top * 0.12, cz, 0, 1, 0);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        this.v(cx + Math.cos(a) * top, y1, cz + Math.sin(a) * top, 0, 1, 0);
        if (i) this.tri(m, m + i + 1, m + i);
      }
    }
  }
  dome(cx: number, cz: number, r: number, y: number, squash = 1, n = 12, m = 6) {
    const k = this.count;
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      const t = (j / m) * Math.PI * 0.5, a = (i / n) * Math.PI * 2;
      const c = Math.cos(t), s = Math.sin(t);
      this.v(cx + Math.cos(a) * c * r, y + s * r * squash, cz + Math.sin(a) * c * r, Math.cos(a) * c, s, Math.sin(a) * c);
      if (i && j) { const q = k + j * (n + 1) + i; this.tri(q - n - 2, q - 1, q); this.tri(q - n - 2, q, q - n - 1) }
    }
  }
  done(): BuiltMesh {
    return { position: this.p.done(), normal: this.nr.done(), index: this.ix.done(), aUv: this.u.done(), aData: this.d.done(), aInfo: this.f.done() };
  }
}

export class GroundMesh {
  p = new Grow(new Float32Array(1 << 16)); nr = new Grow(new Int8Array(1 << 16)); m = new Grow(new Uint8Array(1 << 14)); ix = new Grow(new Uint32Array(1 << 16));
  get count() { return this.p.n / 3 }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, mat: number) {
    this.p.need(3); this.nr.need(4); this.m.need(1);
    const { p, nr, m } = this;
    p.a[p.n++] = x; p.a[p.n++] = y; p.a[p.n++] = z;
    nr.a[nr.n++] = nx * 127; nr.a[nr.n++] = ny * 127; nr.a[nr.n++] = nz * 127; nr.a[nr.n++] = 0;
    m.a[m.n++] = mat;
  }
  tri(a: number, b: number, c: number) { this.ix.need(3); const x = this.ix; x.a[x.n++] = a; x.a[x.n++] = b; x.a[x.n++] = c }
  /** quad with corners a,b,c,d counter-clockwise when seen from the visible side */
  quad(a: number[], b: number[], c: number[], d: number[], mat: number) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const k = this.count;
    for (const q of [a, b, c, d]) this.v(q[0], q[1], q[2], nx, ny, nz, mat);
    this.tri(k, k + 1, k + 2); this.tri(k, k + 2, k + 3);
  }
  done(): BuiltMesh { return { position: this.p.done(), normal: this.nr.done(), index: this.ix.done(), aMat: this.m.done() } }
}

/** Painted markings: aR = lateral offset from centre, distance along, distance to end, carriageway width; aK = pattern */
export class MarkMesh {
  p = new Grow(new Float32Array(1 << 14)); r = new Grow(new Float32Array(1 << 14)); k = new Grow(new Uint8Array(1 << 12)); ix = new Grow(new Uint32Array(1 << 14));
  get count() { return this.p.n / 3 }
  v(x: number, y: number, z: number, lat: number, along: number, rest: number, w: number, kind: number) {
    this.p.need(3); this.r.need(4); this.k.need(1);
    const { p, r, k } = this;
    p.a[p.n++] = x; p.a[p.n++] = y; p.a[p.n++] = z;
    r.a[r.n++] = lat; r.a[r.n++] = along; r.a[r.n++] = rest; r.a[r.n++] = w; k.a[k.n++] = kind;
  }
  tri(a: number, b: number, c: number) { this.ix.need(3); const x = this.ix; x.a[x.n++] = a; x.a[x.n++] = b; x.a[x.n++] = c }
  done() { return { position: this.p.done(), index: this.ix.done(), aR: this.r.done(), aK: this.k.done() } }
}
export type MarksBuilt = ReturnType<MarkMesh['done']>;
