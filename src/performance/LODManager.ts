import type { Quality } from '../state/worldStore';

/** Everything that scales with the quality selector lives in one table. */
export interface QualityProfile {
  chunkRadius: number; // metres of streamed city at street level
  aerialRadius: number; // the same from high altitude
  detailRadius: number; // procedural architecture (balconies, tanks, kerbs)
  fronts: number; // modelled window frames, doors, air conditioners and plants on the walls within this many metres
  clutter: number; // pipes, dishes, washing lines and upper-floor boards within this many metres
  treeFar: number; treeRound: number; treeNear: number; treeDensity: number; // single shape, rounded clumps, real leaves; share of trees kept
  treeFine: number; treeShade: number; // full leaves, and shadows of single leaves instead of whole crowns
  lampRadius: number;
  propRadius: number; // parked vehicles, carts and planters on the pavements
  shadow: number; // shadow map size, 0 = off
  pixelRatio: number;
  post: boolean; ao: boolean; reflections: boolean;
  vehicleFine: number; // clear glass and cabins within this many metres
  landmarkFine: number; // carving, railings and glazing bars of the landmarks within this many metres
  vehicles: number; pedestrians: number; // multipliers on simulated agents
  workers: number;
}
export const QUALITY: Record<Quality, QualityProfile> = {
  low: { chunkRadius: 900, aerialRadius: 2200, detailRadius: 0, fronts: 0, clutter: 0, treeFar: 900, treeRound: 110, treeNear: 28, treeFine: 0, treeShade: 0, treeDensity: 0.35, lampRadius: 200, propRadius: 70, shadow: 0, pixelRatio: 0.75, post: false, ao: false, reflections: false, vehicleFine: 12, landmarkFine: 70, vehicles: 0.4, pedestrians: 0.35, workers: 2 },
  medium: { chunkRadius: 1500, aerialRadius: 4000, detailRadius: 260, fronts: 40, clutter: 110, treeFar: 1800, treeRound: 420, treeNear: 90, treeFine: 22, treeShade: 22, treeDensity: 0.6, lampRadius: 300, propRadius: 150, shadow: 2048, pixelRatio: 1, post: true, ao: false, reflections: false, vehicleFine: 26, landmarkFine: 160, vehicles: 0.7, pedestrians: 0.7, workers: 2 },
  high: { chunkRadius: 2400, aerialRadius: 7000, detailRadius: 420, fronts: 75, clutter: 240, treeFar: 3200, treeRound: 600, treeNear: 150, treeFine: 36, treeShade: 60, treeDensity: 0.85, lampRadius: 450, propRadius: 240, shadow: 4096, pixelRatio: 1.25, post: true, ao: true, reflections: true, vehicleFine: 45, landmarkFine: 320, vehicles: 1, pedestrians: 1, workers: 3 },
  ultra: { chunkRadius: 4000, aerialRadius: 12000, detailRadius: 700, fronts: 130, clutter: 450, treeFar: 6000, treeRound: 900, treeNear: 230, treeFine: 50, treeShade: 100, treeDensity: 1, lampRadius: 700, propRadius: 360, shadow: 4096, pixelRatio: 2, post: true, ao: true, reflections: true, vehicleFine: 70, landmarkFine: 600, vehicles: 1.3, pedestrians: 1.4, workers: 4 },
};
