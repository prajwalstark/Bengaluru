import * as THREE from 'three';

/** Small modelling helpers shared by people, riders and vehicles: smooth surfaces stretched over rings. */
export type V3 = [number, number, number];

/** a closed smooth surface over rings of equal length, with pointed or flat ends */
export function skin(rings: V3[][], caps = true, wrap = true): THREE.BufferGeometry {
  const n = rings[0].length, pos: number[] = [], ix: number[] = []; for (const r of rings) for (const p of r) pos.push(...p);
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < (wrap ? n : n - 1); j++) { const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n; ix.push(a, b, d, a, d, c) }
  if (caps) for (const [r, flip] of [[0, true], [rings.length - 1, false]] as const) {
    // the end ring is repeated so that the rim stays crisp
    const base = pos.length / 3, c = rings[r].reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n] as V3, [0, 0, 0] as V3); for (const p of rings[r]) pos.push(...p); pos.push(...c);
    for (let j = 0; j < n; j++) { const a = base + j, b = base + ((j + 1) % n); ix.push(...(flip ? [a, base + n, b] : [a, b, base + n])) }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
/** elliptical ring lying flat at height y; angle 0 faces +z and angles grow towards +x */
export const ring = (y: number, rx: number, rz: number, x = 0, z = 0, seg = 10, wave = 0): V3[] => Array.from({ length: seg }, (_, j) => { const a = (j / seg) * Math.PI * 2, k = 1 + (j % 2 ? wave : -wave); return [x + Math.sin(a) * rx * k, y, z + Math.cos(a) * rz * k] });
/** [y, rx, rz, x, z] from the bottom up */
export type Level = [number, number, number, number?, number?];
export const column = (levels: Level[], seg = 10, wave = 0) => skin(levels.map(([y, rx, rz, x, z], i) => ring(y, rx, rz, x, z, seg, wave * (1 - i / levels.length))));
/** a round limb along a path, one radius per point */
export function tube(path: V3[], radii: number[], seg = 8, flat = 1): THREE.BufferGeometry {
  const P = path.map((p) => new THREE.Vector3(...p)), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  return skin(P.map((p, i) => {
    t.subVectors(P[Math.min(i + 1, P.length - 1)], P[Math.max(i - 1, 0)]).normalize(); a.set(Math.abs(t.x) > 0.85 ? 0 : 1, 0, Math.abs(t.x) > 0.85 ? 1 : 0).addScaledVector(t, -(Math.abs(t.x) > 0.85 ? t.z : t.x)).normalize(); b.crossVectors(t, a);
    return Array.from({ length: seg }, (_, j) => { const w = (-j / seg) * Math.PI * 2, c = Math.cos(w) * radii[i], s = Math.sin(w) * radii[i] * flat; return [p.x + a.x * c + b.x * s, p.y + a.y * c + b.y * s, p.z + a.z * c + b.z * s] as V3 }).reverse();
  }));
}
export const ball = (rx: number, ry: number, rz: number, x: number, y: number, z: number, seg = 8) => new THREE.SphereGeometry(1, seg, Math.max(4, Math.round(seg * 0.7))).scale(rx, ry, rz).translate(x, y, z);
/** keep every other ring, for the distant version */
export const thin = <T,>(l: T[], far: boolean) => (far && l.length > 4 ? l.filter((_, i) => i % 2 === 0 || i === l.length - 1) : l);
