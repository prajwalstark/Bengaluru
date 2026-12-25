import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';
import { QUALITY } from '../performance/LODManager';
import { skyFor, sunDirection, TIME_HOURS, WEATHER, type SkyState, type WeatherState } from '../simulation/WeatherSimulation';
import { useWorld } from '../state/worldStore';
import { addSystem, clock, engine } from './engine';
import { U } from './materials';
import { world } from './WorldData';

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
  uniforms: {
    uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) },
    uCover: { value: 0.3 }, uGrey: { value: 0 }, uNightS: { value: 0 }, uTime: U.uTime, uNoise: U.uNoise, uFlash: { value: 0 },
    uBounce: { value: new THREE.Color() }, uAsLight: { value: 0 }, // set while the sky is baked into the light that falls on everything
  },
  vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`,
  fragmentShader: /* glsl */ `
    varying vec3 vD; uniform vec3 uZen, uHor, uSunC, uSun; uniform float uCover, uGrey, uNightS, uTime, uFlash, uAsLight; uniform vec3 uBounce; uniform sampler2D uNoise;
    float n(vec2 p){ return texture2D(uNoise, p / 256.).r; }
    float f(vec2 p){ float a = 0., w = .5; for (int i = 0; i < 5; i++) { a += w * n(p); p = p * 2.03 + 11.7; w *= .5; } return a; }
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
    void main(){
      vec3 d = normalize(vD); float up = max(d.y, 0.), mu = max(dot(d, uSun), 0.);
      vec3 c = mix(uHor, uZen, pow(clamp(up * 1.15, 0., 1.), .48));
      float sunUp = smoothstep(-.12, .05, uSun.y);
      c += uSunC * (.10 * pow(mu, 8.) * (1. - up * .6) + .22 * pow(mu, 64.)) * (1. - uGrey);
      // twilight belt away from the sun
      // the base must not go below zero (it would, looking straight down): many GPUs then return NaN, which blackens everything lit by the sky
      c += vec3(.16, .07, .10) * pow(max(1. - abs(d.y - .12), 0.), 12.) * smoothstep(-.14, -.01, uSun.y) * smoothstep(.12, 0., uSun.y) * (1. - uGrey) * .6;
      float disc = smoothstep(.99985, .99993, dot(d, uSun)); c += uSunC * disc * 14. * (1. - uGrey);
      if (uNightS > .01) { vec2 q = d.xz / (d.y + .25) * 190.; vec2 g = floor(q); float s = h(g); c += step(.9965, s) * smoothstep(.45, .0, length(fract(q) - .5)) * (h(g + 3.) * .8 + .1) * smoothstep(.02, .3, d.y) * uNightS * (1. - uCover) * 1.2;
        vec3 md = normalize(vec3(-.45, .55, -.5)); float m = dot(d, md); c += vec3(.9, .92, 1.) * smoothstep(.99992, .99996, m) * uNightS * (1. - uGrey) * 1.4 + vec3(.10, .12, .17) * pow(max(m, 0.), 260.) * uNightS * (1. - uGrey); }
      if (d.y > .005) {
        vec2 p = d.xz / (d.y + .09) * 2.1 + uTime * vec2(.006, .0025);
        float den = f(p * 1.6), cl = smoothstep(1. - uCover * .72 - .12, 1. - uCover * .72 + .16, den + .12);
        float lit = clamp(.55 + (den - f(p * 1.6 + uSun.xz * .22)) * 3.2, 0., 1.);
        vec3 cc = mix(uHor * .55 + uZen * .35, uHor * .75 + uSunC * .17 * (1. + 2. * pow(mu, 6.)) + .02 * sunUp, lit); cc = mix(cc, mix(uZen, uHor, .45) * (.7 + .5 * lit), uGrey);
        c = mix(c, cc, cl * smoothstep(.0, .16, d.y) * .92);
      }
      c = mix(c, uHor, smoothstep(.05, -.01, d.y)); c += uFlash * vec3(.55, .6, .75) * (.4 + .6 * up);
      // as a light: the lower half is sunlit ground, not sky, and the blue is toned down the way a camera's white balance does
      if (uAsLight > .5) { c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, .62) * vec3(1.04, 1., .95); c = mix(c, uBounce, smoothstep(.03, -.16, d.y)); }
      gl_FragColor = vec4(max(c, vec3(0.)), 1.);
    }`,
});

const HEMI = new THREE.HemisphereLight(0xffffff, 0x554433, 1);
const SUN = new THREE.DirectionalLight(0xffffff, 1);
export const environment = {
  hour: TIME_HOURS[useWorld.getState().time],
  weather: { ...WEATHER[useWorld.getState().weather] } as WeatherState,
  sunDir: new THREE.Vector3(0, 1, 0), elevation: 45, flash: 0, skyMat, lights: { hemi: HEMI, sun: SUN },
  sky: { zenith: new THREE.Color(), horizon: new THREE.Color(), sun: new THREE.Color(), ambient: 1, night: 0 } as SkyState,
  /** jump straight to the selected presets, used on load and by the film renderer */
  snap() { const s = useWorld.getState(); this.hour = TIME_HOURS[s.time]; Object.assign(this.weather, WEATHER[s.weather]) },
};

export function Environment() {
  const { scene, gl } = useThree();
  useEffect(() => {
    const e = environment;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), skyMat);
    dome.frustumCulled = false; dome.renderOrder = -1000;
    const skyScene = new THREE.Scene(), dome2 = dome.clone(); skyScene.add(dome2);
    const pmrem = new THREE.PMREMGenerator(gl);
    let env: THREE.WebGLRenderTarget | null = null, stamp = '', lastEnv = -1e9;
    const fog = new THREE.FogExp2(0xffffff, 1e-4);
    scene.fog = fog;
    scene.add(dome, HEMI, SUN, SUN.target);
    SUN.castShadow = true; SUN.shadow.bias = -0.0004; SUN.shadow.normalBias = 0.35;
    const dir = new THREE.Vector3(), centre = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), fwd = new THREE.Vector3();
    const off = addSystem(50, (dt) => {
      const s = useWorld.getState(), w = WEATHER[s.weather], q = QUALITY[s.quality];
      // glide to the chosen hour the short way round the clock
      let dh = TIME_HOURS[s.time] - e.hour; if (dh > 12) dh -= 24; if (dh < -12) dh += 24;
      e.hour = (e.hour + dh * (1 - Math.exp(-dt * 1.6)) + 24) % 24;
      const k = 1 - Math.exp(-dt * 1.1);
      for (const key of Object.keys(w) as (keyof WeatherState)[]) e.weather[key] += (w[key] - e.weather[key]) * k;
      sunDirection(e.hour, e.sunDir); e.elevation = Math.asin(e.sunDir.y) * THREE.MathUtils.RAD2DEG;
      skyFor(e.elevation, e.weather, e.sky);
      if (e.weather.rain > 0.85 && s.weather === 'heavyRain') { const c = clock.t % 11; e.flash = c < 0.09 || (c > 0.16 && c < 0.24) ? 0.9 : 0 } else e.flash = 0;
      const m = skyMat.uniforms;
      m.uZen.value.copy(e.sky.zenith); m.uHor.value.copy(e.sky.horizon); m.uSunC.value.copy(e.sky.sun); m.uSun.value.copy(e.sunDir);
      m.uCover.value = e.weather.cover; m.uGrey.value = e.weather.grey; m.uNightS.value = THREE.MathUtils.smoothstep(-e.elevation, 4, 14); m.uFlash.value = e.flash;
      U.uTime.value = clock.t; U.uNight.value = e.sky.night; U.uWet.value = e.weather.wet; U.uRain.value = e.weather.rain;
      fog.color.copy(e.sky.horizon).lerp(e.sky.zenith, 0.18); fog.color.r += e.flash * 0.2; fog.color.g += e.flash * 0.2; fog.color.b += e.flash * 0.25;
      // thin haze from altitude so high shots keep their depth without whiting out
      const agl = engine.agl; fog.density = e.weather.haze * THREE.MathUtils.lerp(1.25, 0.7, THREE.MathUtils.smoothstep(agl, 20, 900));
      const night = e.elevation < -3;
      dir.copy(e.sunDir); if (night) dir.set(-0.45, 0.55, -0.5).normalize();
      if (night) SUN.color.setRGB(0.10, 0.13, 0.22).multiplyScalar((1 - e.weather.grey * 0.8) * 1.3); else SUN.color.copy(e.sky.sun);
      SUN.intensity = 1.15 + e.flash * 2; if (!night) dir.y = Math.max(dir.y, 0.035);
      HEMI.color.copy(e.sky.zenith).lerp(e.sky.horizon, 0.45); HEMI.groundColor.copy(e.sky.horizon).multiplyScalar(0.32).lerp(e.sky.sun, 0.03);
      // sunlight and skylight thrown back up by roads and roofs, warm because dust and concrete are
      const sunk = (Math.max(e.sunDir.y, 0) * SUN.intensity * 0.62) / Math.PI, bounce = m.uBounce.value as THREE.Color;
      bounce.copy(e.sky.sun).multiplyScalar(sunk); bounce.r += e.sky.horizon.r * 0.55; bounce.g += e.sky.horizon.g * 0.55; bounce.b += e.sky.horizon.b * 0.55; bounce.r *= 0.34; bounce.g *= 0.29; bounce.b *= 0.235; bounce.lerp(e.sky.horizon, e.sky.night);
      if (!night) { const l = HEMI.color.r * 0.3 + HEMI.color.g * 0.59 + HEMI.color.b * 0.11; HEMI.color.lerp(new THREE.Color(l * 1.05, l, l * 0.94), 0.45); HEMI.groundColor.copy(bounce) }
      HEMI.intensity = 0.55 * e.sky.ambient * (1 + 2.4 * e.sky.night); // at night the glow of the city itself
      if (night || e.sky.night > 0.5) { const n = e.sky.night; HEMI.color.r += 0.2 * n; HEMI.color.g += 0.175 * n; HEMI.color.b += 0.18 * n; HEMI.groundColor.r += 0.3 * n; HEMI.groundColor.g += 0.2 * n; HEMI.groundColor.b += 0.11 * n }
      // one stabilised shadow map that widens with altitude
      if (SUN.castShadow !== q.shadow > 0) SUN.castShadow = q.shadow > 0;
      if (q.shadow) {
        const cam = engine.camera, half = THREE.MathUtils.clamp(agl * 1.25 + 110, 130, 1500), sh = SUN.shadow;
        if (sh.mapSize.x !== q.shadow) { sh.mapSize.set(q.shadow, q.shadow); sh.map?.dispose(); sh.map = null }
        cam.getWorldDirection(fwd); const reach = half * 0.62; centre.copy(cam.position).addScaledVector(fwd.setY(0).lengthSq() > 0.01 ? fwd.normalize() : fwd, reach);
        centre.y = world.h(centre.x, centre.z);
        const step = Math.pow(2, Math.round(Math.log2(half) * 4) / 4), texel = (2 * step) / q.shadow;
        right.crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize(); up.crossVectors(dir, right);
        const a = Math.round(centre.dot(right) / texel) * texel, b = Math.round(centre.dot(up) / texel) * texel, c = centre.dot(dir);
        centre.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(dir, c);
        const oc = sh.camera; if (oc.right !== step) { oc.left = oc.bottom = -step; oc.right = oc.top = step; oc.near = 1; oc.far = step * 4 + 700; oc.updateProjectionMatrix(); sh.normalBias = Math.max(0.12, texel * 1.6) }
        SUN.position.copy(centre).addScaledVector(dir, step * 2 + 350); SUN.target.position.copy(centre); SUN.target.updateMatrixWorld();
      } else { SUN.position.copy(engine.camera.position).addScaledVector(dir, 100); SUN.target.position.copy(engine.camera.position); SUN.target.updateMatrixWorld() }
      // refresh image-based light only when the sky has visibly moved
      const id = [e.hour.toFixed(1), e.weather.cover.toFixed(1), e.weather.grey.toFixed(1), (e.weather.sun * 5).toFixed(0)].join();
      if (id !== stamp && (clock.fixed || clock.t - lastEnv > 0.25)) {
        stamp = id; lastEnv = clock.t; const old = env; m.uAsLight.value = 1; env = pmrem.fromScene(skyScene, 0, 0.1, 50); m.uAsLight.value = 0; scene.environment = env.texture; old?.dispose();
      }
      scene.environmentIntensity = THREE.MathUtils.lerp(0.78, 1.5, e.sky.night) * e.sky.ambient;
    });
    return () => { off(); scene.remove(dome, HEMI, SUN, SUN.target); env?.dispose(); pmrem.dispose() };
  }, [scene, gl]);
  return null;
}
