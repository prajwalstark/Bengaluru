import * as THREE from 'three';
import type { ChunkResult, DetailResult, RoadLite, WorkerInit } from '../workers/chunk.worker';
import { useWorld } from '../state/worldStore';
import { roadNet } from '../navigation/RoadNet';
import { world } from '../world/WorldData';
import { QUALITY, type QualityProfile } from './LODManager';

export interface Chunk {
  key: string; uid: number; cx: number; cz: number; x: number; z: number; // centre
  data: ChunkResult; detail: DetailResult | null; detailState: 0 | 1 | 2; dist: number;
}
/** A visual system that turns streamed chunk data into scene objects. */
export interface Layer {
  add(c: Chunk): void;
  setDetail?(c: Chunk, on: boolean): void;
  drop(c: Chunk): void;
}

/** road widths are estimates, so a few generated lamps and mapped trees land inside a carriageway: leave those out */
function clearRoads(c: { x: number; z: number }, data: ChunkResult) {
  const net = roadNet(), S = world.meta.chunk, x0 = c.x - S / 2, z0 = c.z - S / 2, inside = (x: number, z: number) => net.kerbDistance(x, z, 6) < -0.3, t = data.trees, L = data.lamps;
  const keep: number[] = []; for (let i = 0; i < t.kind.length; i++) if (!inside(x0 + t.pos[i * 2] / 50, z0 + t.pos[i * 2 + 1] / 50)) keep.push(i);
  if (keep.length < t.kind.length) data.trees = { pos: Int16Array.from(keep.flatMap((i) => [t.pos[i * 2], t.pos[i * 2 + 1]])), h: Uint8Array.from(keep, (i) => t.h[i]), kind: Uint8Array.from(keep, (i) => t.kind[i]) };
  const lamps: number[] = []; for (let i = 0; i < L.length; i += 5) if (L[i + 3] >= 1 || !inside(x0 + L[i], z0 + L[i + 1])) for (let q = 0; q < 5; q++) lamps.push(L[i + q]);
  if (lamps.length < L.length) data.lamps = Float32Array.from(lamps);
}

/** Loads the city around the camera nearest-first, on a small worker pool, and frees what falls behind. */
export class WorldStreaming {
  chunks = new Map<string, Chunk>();
  private layers: Layer[] = [];
  private pool: { w: Worker; busy: number }[] = [];
  private jobs = new Map<number, (r: unknown, e?: string) => void>();
  private pending = new Set<string>();
  private index: { key: string; cx: number; cz: number; x: number; z: number; uid: number }[];
  private nextId = 1;
  private last = new THREE.Vector3(1e9, 0, 0);
  private lastRun = 0;
  private wanted = 0;
  q: QualityProfile;

  constructor(landmarkModels: boolean) {
    const m = world.meta, S = m.chunk;
    this.q = QUALITY[useWorld.getState().quality];
    this.index = m.chunks.map(([cx, cz], uid) => ({ key: `${cx}_${cz}`, cx, cz, x: (cx + 0.5) * S, z: (cz + 0.5) * S, uid }));
    const r = world.roads;
    const lite: RoadLite = { eA: r.eA, eB: r.eB, eCls: r.eCls, eFlags: r.eFlags, eWidth: r.eWidth, eStart: r.eStart, eLen: r.eLen, pPos: r.pPos, pOff: r.pOff, nPos: r.nPos, signals: r.signals, crossings: r.crossings };
    const n = Math.min(this.q.workers, Math.max(1, (navigator.hardwareConcurrency || 4) - 1));
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('../workers/chunk.worker.ts', import.meta.url), { type: 'module' });
      const slot = { w, busy: 0 };
      w.onmessage = (e) => {
        slot.busy--;
        const cb = this.jobs.get(e.data.id);
        this.jobs.delete(e.data.id);
        cb?.(e.data.result, e.data.error);
      };
      w.postMessage({ type: 'init', terrain: world.terrain, roads: lite, version: m.version, chunk: S, landmarkModels } satisfies WorkerInit);
      this.pool.push(slot);
    }
  }

  addLayer(l: Layer) {
    this.layers.push(l);
    for (const c of this.chunks.values()) { l.add(c); if (c.detailState === 2) l.setDetail?.(c, true) }
    return () => { this.layers = this.layers.filter((x) => x !== l); for (const c of this.chunks.values()) l.drop(c) };
  }

  setQuality(q: QualityProfile) { this.q = q; this.last.x = 1e9 }

  private run<T>(type: 'chunk' | 'detail', cx: number, cz: number) {
    return new Promise<T>((res, rej) => {
      const s = this.pool.reduce((a, b) => (b.busy < a.busy ? b : a));
      s.busy++;
      const id = this.nextId++;
      this.jobs.set(id, (r, e) => (e ? rej(new Error(e)) : res(r as T)));
      s.w.postMessage({ type, id, cx, cz });
    });
  }

  /** nothing left to fetch, including the detailed version of nearby blocks */
  get idle() { return this.pending.size === 0 && this.chunks.size >= this.wanted && !this.waiting }
  private waiting = 0;

  radius(cam: THREE.Vector3) {
    const agl = cam.y - world.h(cam.x, cam.z);
    return THREE.MathUtils.lerp(this.q.chunkRadius, this.q.aerialRadius, THREE.MathUtils.smoothstep(agl, 60, 420));
  }

  update(cam: THREE.Vector3, now: number, force = false) {
    if (!force && this.idle && cam.distanceToSquared(this.last) < 900) return;
    if (!force && now - this.lastRun < 0.12) return;
    this.lastRun = now;
    this.last.copy(cam);
    const R = this.radius(cam), half = world.meta.chunk / 2;
    const near = (c: { x: number; z: number }) => Math.hypot(Math.max(0, Math.abs(cam.x - c.x) - half), Math.max(0, Math.abs(cam.z - c.z) - half), Math.max(0, cam.y - 150) * 0.5);
    const want = this.index.map((c) => ({ c, d: near(c) })).filter((e) => e.d < R).sort((a, b) => a.d - b.d);
    this.wanted = want.length;
    const slots = this.pool.length * 2; this.waiting = 0;
    for (const { c, d } of want) {
      const have = this.chunks.get(c.key);
      // nearest first, so the street around you gets its detail before blocks on the horizon arrive
      if (have) { have.dist = d; if (have.detailState === 0 && d < this.q.detailRadius) { if (this.pending.size < slots) this.detail(have); else this.waiting++ } continue }
      if (this.pending.size >= slots) continue;
      if (this.pending.has(c.key)) continue;
      this.pending.add(c.key);
      this.run<ChunkResult>('chunk', c.cx, c.cz).then(
        (data) => {
          clearRoads(c, data);
          const k: Chunk = { ...c, data, detail: null, detailState: 0, dist: d };
          this.chunks.set(c.key, k);
          for (const l of this.layers) l.add(k);
          this.pending.delete(c.key);
          this.report();
        },
        (e) => { console.error('chunk', c.key, e); this.pending.delete(c.key) },
      );
    }
    for (const c of [...this.chunks.values()]) {
      c.dist = near(c);
      if (c.dist > R + 500) { this.chunks.delete(c.key); for (const l of this.layers) l.drop(c); continue }
      if (c.detailState === 2 && c.dist > this.q.detailRadius + 120) {
        c.detailState = 0; c.detail = null;
        for (const l of this.layers) l.setDetail?.(c, false);
      }
    }
    this.report();
  }

  private detail(c: Chunk) {
    c.detailState = 1; this.pending.add(c.key + 'd');
    this.run<DetailResult>('detail', c.cx, c.cz).then((r) => {
      this.pending.delete(c.key + 'd');
      if (!this.chunks.has(c.key)) return;
      c.detail = r; c.detailState = 2;
      for (const l of this.layers) l.setDetail?.(c, true);
    }, (e) => { console.error('detail', c.key, e); this.pending.delete(c.key + 'd') });
  }
  private report() {
    const s = useWorld.getState();
    if (s.chunksLoaded !== this.chunks.size || s.chunksWanted !== this.wanted) s.set({ chunksLoaded: this.chunks.size, chunksWanted: this.wanted });
  }
  dispose() { for (const p of this.pool) p.w.terminate() }
}
