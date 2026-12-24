import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { rig } from '../controllers/CameraController';
import { guest, installJobs, useGame } from '../game/Jobs';
import { PEOPLE, peopleMaterial, peopleShadow } from './agents/people';
import { addSystem, clock, engine } from './engine';
import { U } from './materials';

const glow = (frag: string, extra: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uC: { value: new THREE.Color(0xffb02e) }, uA: { value: 1 } }, vertexShader: 'varying vec2 v; varying vec3 p; void main(){ v = uv; p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 v; varying vec3 p; uniform float uTime, uA; uniform vec3 uC; ${frag}`, ...extra });
const ringMat = glow('void main(){ float r = length(p.xz), e = smoothstep(.86, .93, r) * (1. - smoothstep(.97, 1., r)), f = fract(r * 2. - uTime * .5); gl_FragColor = vec4(uC, uA * (e * .95 + .1 + .22 * smoothstep(.75, 1., f) * (1. - f) * 8. * r)); }', { polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 });
const beamMat = glow('void main(){ float k = pow(1. - v.y, 2.4); gl_FragColor = vec4(uC, uA * k * (.42 + .1 * sin(v.x * 50. + uTime * 2.))); }');
const gateMat = () => glow('void main(){ gl_FragColor = vec4(mix(uC, vec3(1.), .25 + .25 * sin(uTime * 4.)), uA); }');

/** the ring and beam at a stop, the gates of a timed course, and the person who is waiting there */
export function JobMarkers() {
  const o = useMemo(() => {
    const group = new THREE.Group(), ring = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), ringMat), beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0), beamMat), gates = [0, 1].map(() => { const g = new THREE.Group(), m = gateMat(); g.add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 8, 56, Math.PI), m), new THREE.Mesh(new THREE.TorusGeometry(1, 0.022, 8, 72), m)); return g });
    const people = PEOPLE.slice(0, 4).map((p) => { const g = p.clone(); g.setAttribute('iAnim', new THREE.InstancedBufferAttribute(new Float32Array(4), 4)); const m = new THREE.InstancedMesh(g, peopleMaterial, 1); m.setMatrixAt(0, new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = peopleShadow; return m });
    group.add(ring, beam, ...gates, ...people); group.traverse((m) => { m.frustumCulled = false; if (!(m instanceof THREE.InstancedMesh)) m.renderOrder = 9 }); group.visible = false; return { group, ring, beam, gates, people };
  }, []);
  useEffect(() => {
    const off = installJobs(), show = addSystem(90, () => {
      const { job: j } = useGame.getState(), out = !engine.filming && rig.mode !== 'drone'; o.group.visible = out && (!!j || guest.on); if (!o.group.visible) return;
      const s = j?.stop ?? null; o.ring.visible = o.beam.visible = !!s; if (s) { o.ring.position.set(s.x, s.y + 0.32, s.z); o.ring.scale.set(s.r, 1, s.r); o.beam.position.set(s.x, s.y, s.z); const d = Math.hypot(rig.pose.pos.x - s.x, rig.pose.pos.z - s.z), w = THREE.MathUtils.clamp(d * 0.012, 0.6, 9); o.beam.scale.set(w, 70, w); beamMat.uniforms.uA.value = THREE.MathUtils.smoothstep(d, 10, 45) }
      o.gates.forEach((g, i) => { const q = j?.gates[j.gate + i]; g.visible = !!q && j!.stage !== 'seek'; if (!q) return; const fly = j!.kind === 'flight'; g.children[0].visible = !fly; g.children[1].visible = fly; g.position.set(q.x, q.y + (fly ? 0 : 0.1), q.z); g.rotation.y = q.yaw; g.scale.setScalar(q.r); const u = (g.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.uniforms; u.uA.value = i ? 0.4 : 1; u.uC.value.set(i ? 0x4db3ff : j!.gate === j!.gates.length - 1 ? 0x57e389 : 0xffb02e) });
      o.people.forEach((m, k) => { m.visible = guest.on && guest.kind === k; if (!m.visible) return; m.position.set(guest.x, guest.y, guest.z); m.rotation.y = guest.yaw; const a = m.geometry.attributes.iAnim as THREE.BufferAttribute; a.setXYZW(0, guest.phase, guest.move, guest.tone, clock.t); a.needsUpdate = true });
    }); return () => { off(); show() };
  }, [o]);
  return <primitive object={o.group} />;
}
