import { BlendFunction, BloomEffect, DepthOfFieldEffect, Effect, EffectAttribute, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import * as THREE from 'three';
import { frameStats } from '../performance/AdaptiveQuality';
import { QUALITY } from '../performance/LODManager';
import { useWorld } from '../state/worldStore';
import { clock, engine } from './engine';
import { Exposure } from './exposure';
import { U } from './materials';
import { photosReady } from './photo';
import { leavesReady } from './trees';
import { roadLayer } from './Roads';
import { world } from './WorldData';

/** Camera motion blur by depth reprojection; shutter is the open fraction of a frame at 30 fps. */
class MotionBlur extends Effect {
  prev = new THREE.Matrix4(); private inv = new THREE.Matrix4(); private vp = new THREE.Matrix4();
  constructor() {
    super('MotionBlur', `uniform mat4 uInv, uPrev; uniform float uAmt;
      void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor){
        vec4 w = uInv * vec4(uv * 2. - 1., depth * 2. - 1., 1.); w /= w.w; vec4 p = uPrev * w; vec2 d = uv - (p.xy / p.w * .5 + .5); d *= uAmt; float l = length(d); if (l > .035) d *= .035 / l;
        if (l < .0004) { outputColor = inputColor; return; }
        float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5; vec3 c = vec3(0.);
        for (int i = 0; i < 9; i++) c += texture2D(inputBuffer, clamp(uv + d * ((float(i) + j) / 8. - .5), 0., 1.)).rgb; outputColor = vec4(c / 9., inputColor.a); }`,
      { attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION, blendFunction: BlendFunction.NORMAL, uniforms: new Map<string, THREE.Uniform>([['uInv', new THREE.Uniform(new THREE.Matrix4())], ['uPrev', new THREE.Uniform(new THREE.Matrix4())], ['uAmt', new THREE.Uniform(0)]]) });
  }
  track(cam: THREE.Camera, amount: number) {
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.inv.copy(this.vp).invert();
    (this.uniforms.get('uInv')!.value as THREE.Matrix4).copy(this.inv); (this.uniforms.get('uPrev')!.value as THREE.Matrix4).copy(this.prev); this.uniforms.get('uAmt')!.value = amount; this.prev.copy(this.vp);
  }
}

/** depth of field and motion blur requests from the cinematic camera */
export const lens = { dof: 0, focus: 100, shutter: 0 };

let expo: Exposure;
let composer: EffectComposer | null = null, rp: RenderPass, ao: { enabled: boolean; configuration: Record<string, unknown> } | null = null, bloom: BloomEffect, dof: DepthOfFieldEffect, dofPass: EffectPass, mb: MotionBlur, mbPass: EffectPass, smaa: SMAAEffect | null = null, built = '';
/** the anti-aliasing lookup images load in the background; a film must not start without them */
export const postReady = () => { if (!photosReady() || !leavesReady()) return false; const u = smaa?.weightsMaterial.uniforms; return !composer || !u || !!(u.searchTexture.value && u.areaTexture.value) };
/** the live contact-shading settings, for the tests */
export const contact = () => ao;
const size = new THREE.Vector2();
function build(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, withAO: boolean) {
  composer?.dispose(); gl.getSize(size);
  composer = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
  composer.addPass((rp = new RenderPass(scene, cam)));
  if (withAO) {
    const p = new N8AOPostPass(scene, cam, size.x, size.y); Object.assign(p.configuration, { aoRadius: 5, distanceFalloff: 1, intensity: 2.2, halfRes: true, gammaCorrection: false, color: new THREE.Color(0x0a0806) });
    (p as unknown as { autoDetectTransparency: boolean }).autoDetectTransparency = false; p.configuration.transparencyAware = false; // it would take road paint seen edge-on for glass and leave a speckled line at eye level
    p.setQualityMode('Medium'); composer.addPass(p); ao = p;
  } else ao = null;
  mb = new MotionBlur(); mbPass = new EffectPass(cam, mb); composer.addPass(mbPass);
  dof = new DepthOfFieldEffect(cam, { worldFocusDistance: 100, worldFocusRange: 60, bokehScale: 3, resolutionScale: 0.5 }); dofPass = new EffectPass(cam, dof); composer.addPass(dofPass);
  bloom = new BloomEffect({ intensity: 0.55, luminanceThreshold: 1, luminanceSmoothing: 0.35, mipmapBlur: true, radius: 0.72 });
  composer.addPass(new EffectPass(cam, bloom, (expo = new Exposure()), new VignetteEffect({ darkness: 0.36, offset: 0.24 }), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), (smaa = new SMAAEffect())));
  composer.setSize(size.x, size.y);
}

// ------------------------------------------------------------------ planar reflection
let rt: THREE.WebGLRenderTarget | null = null;
const mir = new THREE.PerspectiveCamera(), T3 = new THREE.Vector3(), UP3 = new THREE.Vector3(), DIR = new THREE.Vector3(), PL = new THREE.Plane(), CP = new THREE.Vector4(), Qv = new THREE.Vector4();
function reflect(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, y: number) {
  gl.getDrawingBufferSize(size); const w = Math.max(2, size.x >> 1), h = Math.max(2, size.y >> 1);
  if (!rt) { rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) } else if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
  mir.position.copy(cam.position); mir.position.y = 2 * y - cam.position.y;
  cam.getWorldDirection(DIR); DIR.y *= -1; UP3.set(0, 1, 0).applyQuaternion(cam.quaternion); UP3.y *= -1;
  mir.up.copy(UP3); mir.lookAt(T3.copy(mir.position).add(DIR)); mir.near = cam.near; mir.far = 3500; mir.updateMatrixWorld(); mir.projectionMatrix.copy(cam.projectionMatrix); mir.matrixWorldInverse.copy(mir.matrixWorld).invert();
  // clip everything under the water plane
  PL.set(T3.set(0, 1, 0), -y + 0.05).applyMatrix4(mir.matrixWorldInverse); CP.set(PL.normal.x, PL.normal.y, PL.normal.z, PL.constant); const e = mir.projectionMatrix.elements;
  Qv.set((Math.sign(CP.x) + e[8]) / e[0], (Math.sign(CP.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); CP.multiplyScalar(2 / CP.dot(Qv)); e[2] = CP.x; e[6] = CP.y; e[10] = CP.z + 1; e[14] = CP.w; mir.projectionMatrixInverse.copy(mir.projectionMatrix).invert();
  const on = U.uReflOn.value, tm = gl.toneMapping, au = gl.shadowMap.autoUpdate; U.uReflOn.value = 0; U.uRefl.value = null; gl.toneMapping = THREE.NoToneMapping; gl.shadowMap.autoUpdate = false; roadLayer.group.visible = false;
  gl.setRenderTarget(rt); gl.clear(); gl.render(scene, mir); gl.setRenderTarget(null);
  roadLayer.group.visible = true; gl.shadowMap.autoUpdate = au; gl.toneMapping = tm; U.uReflOn.value = on; U.uRefl.value = rt.texture; U.uReflSize.value.copy(size);
}
const LAKE = { x: 1420, z: -2125, r: 330 };

/** draws one frame through whatever the quality profile allows */
export function renderFrame() {
  engine.renderer.info.autoReset = false; engine.renderer.info.reset(); draw(); frameStats.tris = engine.renderer.info.render.triangles; frameStats.calls = engine.renderer.info.render.calls;
}
function draw() {
  const gl = engine.renderer, { scene, camera: cam } = engine, q = QUALITY[useWorld.getState().quality], agl = engine.agl;
  const byLake = Math.hypot(cam.position.x - LAKE.x, cam.position.z - LAKE.z) < LAKE.r, want = q.reflections && (byLake ? agl < 160 : U.uWet.value > 0.3 && agl < 45);
  U.uReflOn.value = want ? 1 : 0;
  if (want) reflect(gl, scene, cam, byLake && U.uWet.value < 0.3 ? world.h(1410, -2130) : world.h(cam.position.x, cam.position.z) + 0.02);
  if (!q.post) { gl.toneMapping = THREE.ACESFilmicToneMapping; gl.render(scene, cam); return }
  gl.getSize(size); const id = `${size.x}x${size.y}@${gl.getPixelRatio()}:${q.ao}`; if (id !== built) { built = id; build(gl, scene, cam, q.ao) }
  gl.toneMapping = THREE.NoToneMapping; rp.mainCamera = cam;
  if (ao) { ao.enabled = agl < 500; ao.configuration.aoRadius = THREE.MathUtils.clamp(agl * 0.08, 2.5, 14) }
  bloom.intensity = 0.4 + U.uNight.value * 0.55; mb.track(cam, lens.shutter * (clock.dt ? Math.min(1, 1 / 30 / clock.dt) : 0)); mbPass.enabled = lens.shutter > 0;
  dofPass.enabled = lens.dof > 0.02; if (dofPass.enabled) { dof.bokehScale = lens.dof * 4; dof.cocMaterial.focusDistance = Math.min(1, lens.focus / cam.far); dof.cocMaterial.worldFocusDistance = lens.focus; dof.cocMaterial.worldFocusRange = lens.focus * 0.9 }
  expo.follow(cam.position); composer!.render(clock.dt || 0.016);
}
