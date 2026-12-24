import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { addSystem, engine } from './engine';
import { U } from './materials';

/** set by the walk controller while under a roof */
export const shelter = { inside: false };

/** GPU rain: streaks wrap in a box around the camera. Ripples on puddles live in the ground shader. */
export function Rain() {
  const { group, mat } = useMemo(() => {
    const N = 9000, a = new Float32Array(N * 4 * 3), s = new Float32Array(N * 4 * 2), ix: number[] = [];
    let k = 1; const r = () => ((k = (k * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) { const x = r(), y = r(), z = r(); for (let j = 0; j < 4; j++) { a.set([x, y, z], (i * 4 + j) * 3); s.set([j & 1 ? 1 : -1, j >> 1], (i * 4 + j) * 2) } ix.push(i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 2)); g.setIndex(ix);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uRain: { value: 0 }, uNight: U.uNight, uC: { value: new THREE.Vector3() }, uTint: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `attribute vec2 aS; uniform float uTime, uRain; uniform vec3 uC; varying float vA; varying float vV; const vec3 B = vec3(44., 26., 44.);
        void main(){ vec3 w = position * B; w.y -= uTime * (17. + 5. * fract(position.x * 91.)); w.x += uTime * 1.6; w = mod(w - uC + B * .5, B) - B * .5 + uC; vec3 fall = normalize(vec3(.09, -1., 0.)), side = normalize(cross(fall, w - cameraPosition));
          float d = length(w - cameraPosition); vA = step(fract(position.z * 57.3), uRain) * smoothstep(.6, 2., d) * (1. - smoothstep(14., 22., d)); vV = aS.y; w += side * aS.x * (.0032 + d * .0005) - fall * aS.y * (.38 + .3 * uRain); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: 'varying float vA, vV; uniform vec3 uTint; void main(){ gl_FragColor = vec4(uTint, vA * .34 * (1. - vV)); }',
    });
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 20;
    return { group: m, mat };
  }, []);
  useEffect(() => addSystem(70, () => { const w = U.uRain.value; group.visible = w > 0.02 && !shelter.inside; mat.uniforms.uRain.value = w; mat.uniforms.uC.value.copy(engine.camera.position); const n = U.uNight.value; (mat.uniforms.uTint.value as THREE.Color).setRGB(0.62 - n * 0.4, 0.66 - n * 0.42, 0.72 - n * 0.42) }), [group, mat]);
  return <primitive object={group} />;
}
