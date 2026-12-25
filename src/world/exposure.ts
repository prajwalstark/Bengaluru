import { BlendFunction, Effect } from 'postprocessing';
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U } from './materials';

const half = (n: number, mips: boolean) => new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter, magFilter: THREE.NearestFilter });
const quad = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader }));

/**
 * Exposure that settles the way an eye does: under trees it opens up a little, on a sunlit road it closes a little.
 * Everything stays on the graphics chip, so nothing waits for a read-back.
 */
export class Exposure extends Effect {
  private small = half(64, true); private now = half(1, false); private before = half(1, false); private fresh = true; private at = new THREE.Vector3(1e9, 0, 0);
  private measure = quad(`varying vec2 vUv; uniform sampler2D tIn; void main(){ vec3 c = clamp(texture2D(tIn, vUv).rgb, 0., 12.); float w = 1. - .35 * smoothstep(.55, 1., vUv.y);
      gl_FragColor = vec4(log2(max(dot(c, vec3(.3, .59, .11)), .004)) * w, w, 0., 1.); }`, { tIn: { value: null } });
  private settle = quad('uniform sampler2D tIn, tOld; uniform float uK; void main(){ vec2 m = textureLod(tIn, vec2(.5), 6.).rg; gl_FragColor = vec4(mix(texture2D(tOld, vec2(.5)).r, m.r / max(m.g, .01), uK), 0., 0., 1.); }', { tIn: { value: null }, tOld: { value: null }, uK: { value: 1 } });
  constructor() {
    super('Exposure', `uniform sampler2D uLum; uniform float uKey, uGain; void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
        float e = clamp((log2(uKey) - texture2D(uLum, vec2(.5)).r) * .55, -.6, .7) * uGain; outputColor = vec4(inputColor.rgb * exp2(e), inputColor.a); }`,
      { blendFunction: BlendFunction.NORMAL, uniforms: new Map<string, THREE.Uniform>([['uLum', new THREE.Uniform(null)], ['uKey', new THREE.Uniform(0.2)], ['uGain', new THREE.Uniform(1)]]) });
  }
  /** a cut to another place starts from the right exposure instead of drifting towards it */
  follow(p: THREE.Vector3) { if (p.distanceToSquared(this.at) > 1600) this.fresh = true; this.at.copy(p) }
  override update(gl: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget, dt = 0.016) {
    const m = (this.measure.material as THREE.ShaderMaterial).uniforms, s = (this.settle.material as THREE.ShaderMaterial).uniforms, was = gl.getRenderTarget();
    m.tIn.value = input.texture; gl.setRenderTarget(this.small); this.measure.render(gl);
    [this.now, this.before] = [this.before, this.now];
    s.tIn.value = this.small.texture; s.tOld.value = this.before.texture; s.uK.value = this.fresh ? 1 : 1 - Math.exp(-Math.min(dt, 0.1) * 1.6); this.fresh = false;
    gl.setRenderTarget(this.now); this.settle.render(gl); gl.setRenderTarget(was);
    this.uniforms.get('uLum')!.value = this.now.texture; this.uniforms.get('uGain')!.value = 1 - 0.4 * U.uNight.value;
  }
  override dispose() { super.dispose(); for (const t of [this.small, this.now, this.before]) t.dispose(); this.measure.dispose(); this.settle.dispose() }
}
