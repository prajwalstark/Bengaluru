import * as THREE from 'three';
import { LANDMARKS } from '../data/landmarks';
import { goTo, landmarkRef } from '../controllers/modes';
import { useWorld } from '../state/worldStore';
import { engine } from './engine';
import { world } from './WorldData';

interface L { el: HTMLButtonElement; x: number; y: number; z: number; id: string; a: number }
let items: L[] | null = null; const v = new THREE.Vector3();
/** something taller stands between the camera and the point */
export function occluded(x: number, y: number, z: number) {
  const c = engine.camera.position, d = Math.hypot(x - c.x, z - c.z), n = Math.min(60, Math.ceil(d / 14));
  for (let i = 1; i < n - 2; i++) { const t = i / n, X = c.x + (x - c.x) * t, Z = c.z + (z - c.z) * t; if (world.obstacle(X, Z) > 4 && world.h(X, Z) + world.obstacle(X, Z) > c.y + (y - c.y) * t + 1) return true } return false;
}
let n = 0;
export function updateLabels(root: HTMLElement) {
  const s = useWorld.getState(); if (!items || items[0].el.parentElement !== root) {
    root.textContent = ''; items = LANDMARKS.map((l) => { const p = landmarkRef(l.id), el = document.createElement('button'); el.tabIndex = -1; el.innerHTML = '<b></b><i></i>'; el.querySelector('b')!.textContent = l.name; el.onclick = () => (s.mode === 'fly' || s.mode === 'earth' ? goTo(p) : useWorld.getState().set({ place: p, building: null })); root.append(el); let top = 0; for (let a = -24; a <= 24; a += 8) for (let b = -24; b <= 24; b += 8) top = Math.max(top, world.obstacle(p.x + a, p.z + b)); return { el, x: p.x, y: world.h(p.x, p.z) + top + 8, z: p.z, id: l.id, a: 0 } });
  }
  const on = s.labels && !engine.filming && s.mode !== 'drone' && !s.map2d, cam = engine.camera; if (!cam) return; const w = innerWidth, h = innerHeight; n++; const taken: [number, number][] = [];
  const sorted = [...items].sort((a, b) => v.set(a.x, a.y, a.z).distanceToSquared(cam.position) - v.set(b.x, b.y, b.z).distanceToSquared(cam.position));
  sorted.forEach((l, i) => {
    v.set(l.x, l.y, l.z); const d = v.distanceTo(cam.position); v.project(cam); const x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h; let show = on && v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1 && d < 3500 && d > 45 && !taken.some(([a, b]) => Math.abs(a - x) < 150 && Math.abs(b - y) < 34);
    if (show && (n + i) % 6 === 0) l.a = occluded(l.x, l.y, l.z) ? 0 : 1; show &&= l.a > 0; if (show) taken.push([x, y]); l.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`; l.el.style.opacity = show ? String(Math.min(1, 1.3 - d / 3500)) : '0'; l.el.style.pointerEvents = show ? 'auto' : 'none';
  });
}
