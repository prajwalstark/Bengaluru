import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Chunk, Layer } from '../performance/WorldStreaming';
import { addSystem, engine } from './engine';
import { U } from './materials';
import { box, cyl, paint, propMat } from './StreetFurniture';

const CON = 0x8f8b82, STEEL = 0x5c6164, POT = 0x5a2a1c;
const pin = (x: number, y: number) => cyl(0.045, 0.03, 0.14, x, y, 0, POT, 6);
// x runs along the crossarm; the instance turns it to stand across the street
const arm = (w: number, y: number) => box(w, 0.09, 0.07, 0, y, 0, STEEL);
const coil = (y: number) => paint(new THREE.TorusGeometry(0.17, 0.035, 4, 10).translate(0, y, 0.12), 0x101113);
const low = (h: number) => [paint(new THREE.CylinderGeometry(0.085, 0.15, h, 4).rotateY(Math.PI / 4).translate(0, h / 2 - 0.2, 0), CON), arm(1.4, 7.5), pin(-0.6, 7.52), pin(-0.22, 7.52), pin(0.22, 7.52), pin(0.6, 7.52), box(0.22, 0.3, 0.14, 0, 2.6, 0.17, 0x7d8284), coil(5.7)];
const high = () => [...low(9.7), arm(1.7, 9.2), pin(-0.75, 9.22), pin(0.75, 9.22), pin(0, 9.6)];
/** transformer between the legs of a double pole, with its fuse box and danger plate */
const station = () => [...high(), paint(new THREE.CylinderGeometry(0.085, 0.15, 9.6, 4).rotateY(Math.PI / 4).translate(1.9, 4.6, 0), CON), box(2.3, 0.12, 0.12, 0.95, 3.3, 0.22, STEEL), box(2.3, 0.12, 0.12, 0.95, 3.3, -0.22, STEEL), box(1, 0.95, 0.62, 0.95, 3.85, 0, 0x5d6a63), ...[-0.32, -0.16, 0, 0.16, 0.32].map((x) => box(0.05, 0.75, 0.86, 0.95 + x, 3.8, 0, 0x4d5953)), cyl(0.07, 0.05, 0.3, 0.7, 4.3, 0, POT), cyl(0.07, 0.05, 0.3, 0.95, 4.3, 0, POT), cyl(0.07, 0.05, 0.3, 1.2, 4.3, 0, POT), box(2.1, 0.08, 0.08, 0.95, 6.2, 0, STEEL), box(0.6, 0.8, 0.3, 0.95, 1.7, 0.1, 0x7f8587), box(0.24, 0.3, 0.02, 0.95, 2.9, 0.3, 0xc8b400)];
const POLES = [low(8.1), high(), station()].map((l) => mergeGeometries(l)!);

/** A wire is one strip that always faces the camera and never gets thinner than a pixel; beyond that it fades instead, so it does not flicker. */
const wireMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uH: { value: 800 } },
  vertexShader: `attribute vec3 aA, aB; attribute vec2 aS; uniform float uTime, uH; varying float vA;
    void main(){ float t = position.x, k = 4. * t * (1. - t), sway = sin(uTime * 1.3 + aA.x * .7 + aA.z) * .05 * k; vec3 p = mix(aA, aB, t); p.y -= aS.x * k; p.xz += sway * aS.x;
      vec3 d = aB - aA; d.y -= aS.x * 4. * (1. - 2. * t); vec4 mv = viewMatrix * vec4(p, 1.); vec3 T = (viewMatrix * vec4(d, 0.)).xyz, s = cross(T, mv.xyz); float px = 2. * max(-mv.z, .1) / (projectionMatrix[1][1] * uH), w = max(aS.y * .5, px * .65);
      mv.xyz += s / max(length(s), 1e-4) * w * position.y; vA = min(1., aS.y * .5 / w * 1.5) * (1. - smoothstep(260., 420., -mv.z)); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: 'varying float vA; void main(){ if (vA < .01) discard; gl_FragColor = vec4(.014, .014, .016, vA); }',
});
const SEG = 8, strip = (() => { const p: number[] = [], ix: number[] = []; for (let i = 0; i <= SEG; i++) { p.push(i / SEG, -1, 0, i / SEG, 1, 0); if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k, k - 1, k + 1) } } return { p: new THREE.Float32BufferAttribute(p, 3), ix } })();

/** Electricity poles and the wires between them, on the blocks around the camera. */
class OverheadLines implements Layer {
  group = new THREE.Group(); private has = new Map<string, { poles: THREE.InstancedMesh[]; lines: THREE.Mesh | null }>();
  add() { /* only the detailed version of a block has wires */ }
  setDetail(c: Chunk, on: boolean) {
    const old = this.has.get(c.key); if (old) { for (const m of old.poles) { this.group.remove(m); m.dispose() } if (old.lines) { this.group.remove(old.lines); old.lines.geometry.dispose() } this.has.delete(c.key) } if (!on || !c.detail) return;
    const { poles: P, lines: L } = c.detail.wires, poles: THREE.InstancedMesh[] = [], M = new THREE.Matrix4(); let lines: THREE.Mesh | null = null;
    POLES.forEach((g, k) => { const at: number[] = []; for (let i = 0; i < P.length; i += 5) if (P[i + 4] === k) at.push(i); if (!at.length) return; const m = new THREE.InstancedMesh(g, propMat, at.length); at.forEach((i, n) => m.setMatrixAt(n, M.makeRotationY(P[i + 3] - Math.PI / 2).setPosition(P[i], P[i + 1], P[i + 2]))); m.computeBoundingSphere(); m.castShadow = m.receiveShadow = true; poles.push(m); this.group.add(m) });
    if (L.length) {
      const g = new THREE.InstancedBufferGeometry(), b = new THREE.InstancedInterleavedBuffer(L, 8), box = new THREE.Box3(), v = new THREE.Vector3(); g.setAttribute('position', strip.p); g.setIndex(strip.ix); g.setAttribute('aA', new THREE.InterleavedBufferAttribute(b, 3, 0)); g.setAttribute('aB', new THREE.InterleavedBufferAttribute(b, 3, 3)); g.setAttribute('aS', new THREE.InterleavedBufferAttribute(b, 2, 6)); g.instanceCount = L.length / 8;
      for (let i = 0; i < L.length; i += 8) { box.expandByPoint(v.set(L[i], L[i + 1], L[i + 2])); box.expandByPoint(v.set(L[i + 3], L[i + 4] - 2, L[i + 5])) } g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); lines = new THREE.Mesh(g, wireMat); lines.renderOrder = 3; lines.raycast = () => undefined; this.group.add(lines);
    }
    this.has.set(c.key, { poles, lines });
  }
  drop(c: Chunk) { this.setDetail(c, false) }
  update() { for (const [k, h] of this.has) { const c = engine.streaming.chunks.get(k), near = !!c && c.dist < 60; for (const m of h.poles) m.castShadow = near } this.group.visible = engine.agl < 260; wireMat.uniforms.uH.value = engine.renderer.domElement.height }
}
let inst: OverheadLines | undefined;
export const overheadLines = () => (inst ??= new OverheadLines());
export function Overhead() {
  const l = useMemo(overheadLines, []);
  useEffect(() => { const a = engine.streaming.addLayer(l), b = addSystem(63, () => l.update()); return () => { a(); b() } }, [l]);
  return <primitive object={l.group} />;
}
