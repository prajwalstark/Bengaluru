import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useWorld } from '../state/worldStore';
import { engine } from './engine';
import { U } from './materials';

const mat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -10, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uC: { value: new THREE.Color(0x3fa7ff) } },
  vertexShader: 'attribute vec2 aR; varying vec2 v; void main(){ v = aR; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying vec2 v; uniform float uTime; uniform vec3 uC; void main(){ float ch = fract((v.y - abs(v.x) * 1.4) / 7. - uTime * .7), k = smoothstep(.0, .05, ch) * smoothstep(.34, .3, ch); float e = smoothstep(1., .86, abs(v.x)); gl_FragColor = vec4(mix(uC, vec3(1.), k * .65), (.55 + .3 * k) * e); }',
});
/** the active route as a ribbon lying on the road */
export function RouteLine() {
  const route = useWorld((s) => s.route), mesh = useMemo(() => { const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.frustumCulled = false; m.renderOrder = 8; return m }, []);
  useEffect(() => {
    mesh.geometry.dispose(); mesh.visible = !!route; if (!route) return; const p = route.pts, w = route.profile === 'drive' ? 0.9 : 0.5, pos: number[] = [], a: number[] = [], ix: number[] = [];
    p.forEach((q, i) => { const n = p[Math.min(p.length - 1, i + 1)], o = p[Math.max(0, i - 1)]; let dx = n[0] - o[0], dz = n[2] - o[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; for (const s of [-1, 1]) { pos.push(q[0] - dz * w * s, q[1] + 0.3, q[2] + dx * w * s); a.push(s, route.cum[i]) } if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k) } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(a, 2)); g.setIndex(ix); mesh.geometry = g; mat.uniforms.uC.value.set(route.profile === 'drive' ? 0x2f9bff : 0x35d0a0);
  }, [route, mesh]);
  useEffect(() => { mesh.onBeforeRender = () => { mat.visible = !engine.filming } }, [mesh]);
  return <primitive object={mesh} />;
}
