import * as THREE from 'three';
import { U } from './materials';

/** a pool of headlight on the road, one unit wide and long, starting at the bumper */
export const beamShape = () => new THREE.PlaneGeometry(1, 1, 1, 4).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
export const beamMaterial = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { uNight: U.uNight }, vertexShader: '#ifdef USE_INSTANCING\n#define BEAM instanceMatrix\n#else\n#define BEAM mat4(1.)\n#endif\nvarying vec2 v; void main(){ v = vec2(position.x * 2., position.z); gl_Position = projectionMatrix * modelViewMatrix * BEAM * vec4(position, 1.); }', fragmentShader: 'varying vec2 v; uniform float uNight; void main(){ float w = mix(.35, 1., v.y), a = smoothstep(w, 0., abs(v.x)) * smoothstep(0., .12, v.y) * pow(max(1. - v.y, 0.), 1.5); gl_FragColor = vec4(vec3(1., .9, .72) * a * uNight * .5, 1.); }' });
