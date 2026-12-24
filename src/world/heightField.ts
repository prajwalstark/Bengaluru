/** Terrain height field shared by the main thread and workers. Same triangle split as the data pipeline. */
export interface TerrainGrid { h: Float32Array; nx: number; nz: number; x0: number; z0: number; cell: number; base: number }

export function sampleTerrain(t: TerrainGrid, x: number, z: number): number {
  const u = (x - t.x0) / t.cell, v = (z - t.z0) / t.cell;
  const i = Math.min(Math.max(Math.floor(u), 0), t.nx - 2), j = Math.min(Math.max(Math.floor(v), 0), t.nz - 2);
  const fx = u - i, fz = v - j, k = j * t.nx + i;
  const a = t.h[k], b = t.h[k + 1], c = t.h[k + t.nx], d = t.h[k + t.nx + 1];
  return fx > fz ? a + fx * (b - a) + fz * (d - b) : a + fz * (c - a) + fx * (d - c);
}
