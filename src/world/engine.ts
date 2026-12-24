import * as THREE from 'three';
import type { WorldStreaming } from '../performance/WorldStreaming';

/**
 * Simulation clock. Every system reads time from here instead of the wall clock, which is
 * what makes the film render frame-exact no matter how long a frame takes to draw.
 */
export const clock = { t: 0, dt: 0, frame: 0, fixed: false };

export const engine = {
  camera: null as unknown as THREE.PerspectiveCamera,
  renderer: null as unknown as THREE.WebGLRenderer,
  scene: null as unknown as THREE.Scene,
  streaming: null as unknown as WorldStreaming,
  /** hides labels, gizmos and highlights while a film frame is rendered */
  filming: false,
  /** metres above local ground of the active camera */
  agl: 100,
  systems: [] as { order: number; update(dt: number): void }[],
};

export function addSystem(order: number, update: (dt: number) => void) {
  const s = { order, update };
  engine.systems.push(s);
  engine.systems.sort((a, b) => a.order - b.order);
  return () => { engine.systems = engine.systems.filter((x) => x !== s) };
}
export function stepSystems(dt: number) {
  clock.dt = dt; clock.t += dt; clock.frame++;
  for (const s of engine.systems) s.update(dt);
}
