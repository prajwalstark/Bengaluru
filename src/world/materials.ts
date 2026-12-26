import * as THREE from 'three';
import { PHOTO, PHOTO_GLSL } from './photo';
import { shopSheet } from './shopSheet';

/** Uniforms every city material shares; lighting and weather write to these once per frame. */
export const U = {
  uTime: { value: 0 },
  uNight: { value: 0 }, // 0 day .. 1 night, drives windows, signs and lamps
  uWet: { value: 0 }, // surface wetness
  uFronts: { value: 0 }, // modelled window frames and doors stand on the street walls within this many metres
  uRain: { value: 0 }, // ripple strength while it rains
  uSat: { value: null as THREE.Texture | null },
  uSatRect: { value: new THREE.Vector4() }, // x0, z0, 1/width, 1/depth
  uNoise: { value: null as THREE.Texture | null },
  uShop: { value: null as THREE.Texture | null }, // shop signs and interiors, see shopSheet.ts
  uDrape: { value: 0 }, // 1 = Sentinel-2 imagery draped over ground and roofs
  uRefl: { value: null as THREE.Texture | null },
  uReflOn: { value: 0 },
  uReflSize: { value: new THREE.Vector2(1, 1) },
  uPick: { value: new THREE.Vector2(-1, -1) }, // chunk uid, building index
};

function noiseTexture(size = 256) {
  let s = 1234567;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const d = new Uint8Array(size * size * 4);
  for (let i = 0; i < d.length; i++) d[i] = r() * 256;
  const t = new THREE.DataTexture(d, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
export function initMaterials(satUrl: string, rect: [number, number, number, number]) {
  U.uNoise.value = noiseTexture();
  U.uShop.value = shopSheet();
  const t = new THREE.TextureLoader().load(satUrl);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  U.uSat.value = t;
  U.uSatRect.value.set(rect[0], rect[1], 1 / rect[2], 1 / rect[3]);
}

const COMMON = /* glsl */ `
uniform float uTime, uNight, uWet, uRain, uReflOn, uDrape, uFronts;
uniform sampler2D uSat, uNoise, uRefl, uShop;
uniform vec4 uSatRect; uniform vec2 uReflSize;
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ return texture2D(uNoise, p / 256.).r; }
float fbm(vec2 p){ return vn(p) * .5 + vn(p * 2.03 + 17.) * .3 + vn(p * 4.1 + 43.) * .2; }
vec3 satAt(vec2 xz){ return texture2D(uSat, vec2((xz.x - uSatRect.x) * uSatRect.z, 1. - (xz.y - uSatRect.y) * uSatRect.w)).rgb; }
`;

type Patch = { vertexHead: string; vertexMain: string; fragHead: string; color: string; rough?: string; normal?: string; emissive?: string; /** photo detail over the finished colour, only in the app: the Blender film does not read it */ photo?: string };
/** opposite normals can cancel out on a sliver triangle; normalising zero gives NaN, which bloom would spread over the whole picture */
const SAFE_NORMAL = 'if (!(dot(normal, normal) > .25)) normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);';
// the same protection for every stock material, whatever the cause
THREE.ShaderChunk.opaque_fragment = 'if (!(dot(abs(outgoingLight), vec3(1.)) < 1e5)) outgoingLight = vec3(0.);\n' + THREE.ShaderChunk.opaque_fragment;
// Haze: thinner for things that rise above it, and glowing towards the sun. Lit materials know the sun already, the rest keep the plain colour.
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogV; varying float vFogUp;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = -mvPosition.z; vFogV = mvPosition.xyz; vFogUp = dot(mvPosition.xyz, viewMatrix[1].xyz);\n#endif';
THREE.ShaderChunk.fog_pars_fragment = THREE.ShaderChunk.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth; varying vec3 vFogV; varying float vFogUp;');
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  float fogK = clamp(vFogUp / 260., -.5, 4.), fogThin = abs(fogK) < .02 ? 1. : (1. - exp(-fogK)) / fogK, fogPath = length(vFogV) * fogThin;
  float fogFactor = 1. - exp(-fogDensity * fogDensity * fogPath * fogPath); vec3 fogTint = fogColor;
  #if defined(STANDARD) && NUM_DIR_LIGHTS > 0
    float fogSun = max(dot(normalize(vFogV), directionalLights[0].direction), 0.); fogTint += directionalLights[0].color * (.05 * fogSun * fogSun + .10 * pow(fogSun, 10.));
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint, fogFactor);
#endif`;
/** Inject surface code into the stock PBR material so shadows, fog and image-based light keep working. */
/** three's direct light with more diffuse light added by `code`, which sees dotNL, geometryNormal, geometryViewDir, directLight and material. The gloss stays as it is: it divides by the angle to the light and would explode. */
export const directPlus = (code: string) => {
  const out = (THREE.ShaderChunk.lights_physical_pars_fragment as string).replace(/(void RE_Direct_Physical\([^{]*\{\s*float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);\s*vec3 irradiance = dotNL \* directLight\.color;)/, `$1\n${code}`);
  if (!out.includes(code)) console.warn('Extra light not applied: the renderer changed.'); return out;
};
export function patchStandard(mat: THREE.MeshStandardMaterial, key: string, p: Patch, extra: Record<string, THREE.IUniform> = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, p.photo ? PHOTO : null, extra);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${p.vertexHead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${p.vertexMain}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${p.photo ? PHOTO_GLSL : ''}\n${p.fragHead}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${p.color}\n${p.photo ? `{ ${p.photo} }` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${p.rough ?? ''}\n${p.photo ? 'roughnessFactor = clamp(roughnessFactor + phR, .04, 1.);' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SAFE_NORMAL}\n${p.photo ? 'normal = normalize(normal + (viewMatrix * vec4(phW, 0.)).xyz);' : ''}\n${p.normal ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${p.emissive ?? ''}`);
  };
  mat.customProgramCacheKey = () => key;
  mat.userData.patch = { key, ...p }; // read by the Blender export
  return mat;
}

// ------------------------------------------------------------------ ground
export const groundMaterial = patchStandard(
  new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }),
  'ground',
  {
    vertexHead: 'attribute float aMat; varying float vMat; varying vec3 vW;',
    vertexMain: 'vMat = aMat; vW = (modelMatrix * vec4(position, 1.)).xyz;',
    fragHead: 'varying float vMat; varying vec3 vW; float gRough; float gPuddle; float gGlow;',
    color: /* glsl */ `
      vec2 P = vW.xz; float dist = length(vW - cameraPosition);
      float n1 = fbm(P * 1.7), n2 = fbm(P * .13 + 9.), n3 = vn(P * 12.);
      vec3 sat = satAt(P); float satL = dot(sat, vec3(.3, .59, .11));
      float far = smoothstep(250., 1400., dist);
      vec3 c; gRough = .95; gPuddle = 0.; gGlow = 0.; float m = floor(vMat + .5);
      if (m == 1.) {
        c = mix(vec3(.082, .083, .088), vec3(.125, .122, .118), n2) * (.82 + .36 * n1);
        float patchy = smoothstep(.60, .63, vn(floor(P / 3.1) * 7.3)) * step(.45, n2);
        c = mix(c, c * .66, patchy * .7); c += (n3 - .5) * .018;
        // hairline cracks sealed with tar
        c *= 1. - .38 * (1. - smoothstep(.0, .022, abs(vn(P * .55 + n1 * .5 + 20.) - .5))) * step(.5, n2) * (1. - smoothstep(18., 70., dist));
        gRough = .88;
        gPuddle = smoothstep(.50, .62, fbm(P * .35 + 3.));
      } else if (m == 2.) {
        vec2 t = P / .6; vec2 f = abs(fract(t) - .5); float j = smoothstep(.44, .49, max(f.x, f.y)) * (1. - smoothstep(12., 45., dist));
        c = mix(vec3(.30, .28, .26), vec3(.38, .345, .31), h21(floor(t))) * (.75 + .4 * n1); c = mix(c, c * .5, j);
        c = mix(c, vec3(.33, .24, .19), smoothstep(.55, .75, n2) * .5); c *= 1. - .30 * smoothstep(.60, .72, vn(P * .9 + 51.)) - .5 * smoothstep(.80, .84, vn(P * 3.7 + 13.)) * (1. - smoothstep(20., 60., dist)); gRough = .9; gPuddle = smoothstep(.6, .7, fbm(P * .5)) * .5;
      } else if (m == 3. || m == 4.) {
        c = mix(vec3(.055, .105, .03), vec3(.13, .165, .055), n1); c = mix(c, vec3(.25, .17, .10), smoothstep(.58, .74, n2) * (m == 3. ? .6 : .3));
        if (m == 4.) c *= .7; c = mix(c, sat * .55, .25 + .4 * far);
      } else if (m == 5.) {
        float w = vn(P * .8 + uTime * vec2(.35, .2)) - vn(P * .7 - uTime * vec2(.22, .3));
        c = mix(vec3(.012, .035, .032), vec3(.03, .055, .042), .5 + w); gRough = .06; gPuddle = 1.;
      } else if (m == 6.) { c = mix(vec3(.33, .20, .115), vec3(.42, .28, .17), n1); c = mix(c, vec3(.13, .15, .05), smoothstep(.5, .7, n2) * .7);
      } else if (m == 7.) { c = mix(vec3(.17, .145, .12), vec3(.27, .23, .19), vn(P * 9.)) * (.8 + .3 * n2);
      } else if (m == 8.) { vec2 t = P / 1.2; vec2 f = abs(fract(t) - .5); c = mix(vec3(.27, .26, .245), vec3(.34, .32, .29), h21(floor(t))) * (.8 + .3 * n1);
        c *= 1. - .35 * smoothstep(.46, .49, max(f.x, f.y)) * (1. - smoothstep(15., 60., dist)); gRough = .8;
      } else if (m == 9.) { c = mix(vec3(.30, .20, .13), vec3(.40, .30, .21), n1) * (.75 + .4 * n2);
      } else if (m == 10.) { c = vec3(.36, .35, .335) * (.75 + .4 * n1) * (.9 + .15 * vn(vec2(vW.x + vW.z, vW.y * .2) * 3.)); gRough = .85;
      } else if (m == 11.) { float s = step(.5, fract((P.x + P.y) * .7)); c = mix(vec3(.035), vec3(.62, .5, .08), s) * (.65 + .5 * n1); c = mix(c, vec3(.3, .28, .25), smoothstep(.45, .6, n2));
      } else if (m == 12.) { c = vec3(.40, .39, .37) * (.7 + .45 * fbm(vec2(P.x + P.y, vW.y) * 2.)); gRough = .85;
      } else { c = mix(vec3(.25, .20, .155), vec3(.33, .285, .235), n1) * (.72 + .5 * n2); // trodden earth, broken concrete and damp stains, instead of one even colour
        float slab = smoothstep(.40, .50, vn(P * .23 + 31.)); vec2 sf = abs(fract(P / 2.4) - .5); vec3 con = vec3(.27, .262, .245) * (.76 + .42 * n1) * (1. - .4 * smoothstep(.475, .492, max(sf.x, sf.y)) * (1. - smoothstep(15., 60., dist))); c = mix(c, con, slab);
        c *= 1. - .34 * smoothstep(.56, .74, vn(P * .7 + 77.)); c = mix(c, vec3(.15, .155, .075), smoothstep(.55, .9, fbm(P * 2.6 + 5.)) * (1. - slab) * .55); c += (n3 - .5) * .03 * (1. - smoothstep(10., 40., dist)); c = mix(c, sat * .7, .25 + .35 * far); }
      if (m != 5.) c = mix(c, c * mix(.75, 1.3, clamp(satL * 1.6, 0., 1.)), .35 * far);
      float wet = uWet * (m == 5. ? 0. : 1.);
      c *= mix(1., (m == 1. || m == 2. || m == 8.) ? .52 : .7, wet);
      float pud = gPuddle * smoothstep(.25, .9, uWet);
      if (m != 5.) { gRough = mix(gRough, .32, wet * ((m == 1. || m == 2. || m == 8.) ? .9 : .3)); gRough = mix(gRough, .04, pud); c *= 1. - .45 * pud; }
      gPuddle = m == 5. ? 1. : max(pud, wet * ((m == 1. || m == 2. || m == 8.) ? .38 : 0.));
      c = mix(c, sat * .9, uDrape); gPuddle *= 1. - uDrape;
      diffuseColor.rgb = c;`,
    photo: /* glsl */ `
      float near = (1. - smoothstep(60., 170., dist)) * (1. - uDrape), dry = 1. - .7 * gPuddle; const vec3 X = vec3(1., 0., 0.), Z = vec3(0., 0., 1.);
      if (near > .01 && m != 5.) {
        float grain = near * (1. - smoothstep(12., 38., dist)); vec3 q = vec3(1.); vec2 side = vec2(P.x + P.y, vW.y);
        if (m == 1.) q = photo(P / 4.3, 0., near, .5 * dry, X, Z) * photo(P / 1.1, 1., grain * .8, .55 * dry, X, Z);
        else if (m == 2. || m == 8.) {
          // some streets have cement tiles, others the interlocking blocks the city lays now
          float blocks = m == 2. ? smoothstep(.50, .52, vn(floor(P / 46.) * 5.3 + 11.)) : 0.;
          q = photo(P / 2.3, 2., near * .75 * (1. - blocks), .55 * dry, X, Z);
          if (blocks > .01) { vec3 b = vec3(.30, .235, .20) * (.8 + .35 * n1) * mix(1., .55, uWet); diffuseColor.rgb = mix(diffuseColor.rgb, b, blocks * uPhoto * near); q *= photo(P / 1.9, 3., blocks * near, .9 * dry, X, Z); }
        }
        else if (m == 3. || m == 4.) q = photo(P / 1.7, 5., near, .8, X, Z);
        else if (m == 7.) q = photo(P / .8, 1., near, 1., X, Z);
        else if (m == 10. || m == 12.) q = photo(side / 2.1, 8., near, .5, vec3(.7, 0., .7), vec3(0., 1., 0.));
        else if (m == 11.) q = photo(side / 1.6, 2., near * .6, .4, vec3(.7, 0., .7), vec3(0., 1., 0.));
        else q = photo(P / 1.5, 4., near * .6, .55 * dry, X, Z) * photo(P / 2.6, 2., near * .35, .3 * dry, X, Z);
        diffuseColor.rgb *= q;
      }`,
    rough: 'roughnessFactor = gRough;',
    normal: /* glsl */ `
      if (gPuddle > .01 && dist < 160.) {
        float a = uTime * 1.5; vec2 q = P * (m == 5. ? 1.1 : 5.);
        vec2 rip = vec2(vn(q + a) - vn(q - a * .8 + 7.), vn(q.yx - a + 3.) - vn(q.yx + a * .9)) * (m == 5. ? .10 : .16 * uRain) * gPuddle;
        normal = normalize(normal + (viewMatrix * vec4(rip.x, 0., rip.y, 0.)).xyz);
      }`,
    emissive: /* glsl */ `
      if (uReflOn > .5 && gPuddle > .02 && dist < 260.) {
        vec2 suv = gl_FragCoord.xy / uReflSize; suv.x = 1. - suv.x; vec3 V = normalize(cameraPosition - vW);
        suv += (normal.xy - normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz).xy) * .25;
        float fr = .03 + .97 * pow(1. - clamp(V.y, 0., 1.), 4.);
        float blur = (1. - smoothstep(.3, 1., gPuddle)) * 4.;
        vec3 r = textureLod(uRefl, suv, blur).rgb;
        totalEmissiveRadiance += r * fr * smoothstep(0., .5, gPuddle) * (1. - smoothstep(160., 260., dist));
      }`,
  },
);
groundMaterial.side = THREE.FrontSide;
export const kerbMaterial = groundMaterial.clone();
kerbMaterial.onBeforeCompile = groundMaterial.onBeforeCompile;
kerbMaterial.customProgramCacheKey = () => 'kerb';
kerbMaterial.side = THREE.DoubleSide;

/** wide-area backdrop beyond the detailed chunks: Sentinel-2 over the Copernicus height field */
export const terrainMaterial = patchStandard(
  new THREE.MeshStandardMaterial({ roughness: 1 }),
  'terrain',
  {
    vertexHead: 'varying vec3 vW;',
    vertexMain: 'vW = (modelMatrix * vec4(position, 1.)).xyz;',
    fragHead: 'varying vec3 vW;',
    color: 'diffuseColor.rgb = satAt(vW.xz) * .72 * mix(1., .6, uWet) * (.85 + .3 * fbm(vW.xz * .2));',
  },
);

// ------------------------------------------------------------------ buildings
const FACADE = /* glsl */ `
varying vec3 vUv3; varying vec4 vD; varying vec2 vInfo; varying vec3 vW; varying vec3 vWN;
uniform vec2 uPick; uniform float uUid;
float bRough, bMetal; vec3 bGlow;
vec3 wallPaint(float s){
  float i = floor(h11(s * 1.37 + .5) * 16.);
  if (i < 1.) return vec3(0.49, 0.43, 0.30); if (i < 2.) return vec3(0.54, 0.51, 0.44); if (i < 3.) return vec3(0.46, 0.32, 0.19);
  if (i < 4.) return vec3(0.40, 0.43, 0.36); if (i < 5.) return vec3(0.53, 0.48, 0.32); if (i < 6.) return vec3(0.54, 0.54, 0.51);
  if (i < 7.) return vec3(0.44, 0.26, 0.18); if (i < 8.) return vec3(0.34, 0.40, 0.45); if (i < 9.) return vec3(0.48, 0.35, 0.32);
  if (i < 10.) return vec3(0.52, 0.46, 0.38); if (i < 11.) return vec3(0.24, 0.33, 0.25); if (i < 12.) return vec3(0.57, 0.55, 0.49);
  if (i < 13.) return vec3(0.40, 0.36, 0.30); if (i < 14.) return vec3(0.46, 0.40, 0.20); if (i < 15.) return vec3(0.35, 0.30, 0.38); return vec3(0.51, 0.49, 0.44);
}
vec3 signPaint(float s){
  float i = floor(h11(s * 3.1 + 2.) * 8.);
  if (i < 1.) return vec3(.55, .03, .03); if (i < 2.) return vec3(.02, .12, .42); if (i < 3.) return vec3(.70, .42, .02); if (i < 4.) return vec3(.02, .26, .12);
  if (i < 5.) return vec3(.65, .62, .58); if (i < 6.) return vec3(.04, .04, .05); if (i < 7.) return vec3(.45, .05, .30); return vec3(.75, .20, .02);
}
float bar(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }
// the sheet is read with explicit gradients, because its cells jump at every shop and would otherwise show seams
vec3 signAt(float id, vec2 p, vec2 gx, vec2 gy){ vec2 o = vec2(mod(id, 4.), 7. - floor(id * .25)); return textureGrad(uShop, (o + clamp(p, .006, .994)) * vec2(.25, .0625) + vec2(0., .5), gx * vec2(.25, .0625), gy * vec2(.25, .0625)).rgb; }
vec3 goodsAt(float id, vec2 p, vec2 gx, vec2 gy){ vec2 o = vec2(mod(id, 4.), 3. - floor(id * .25)); return textureGrad(uShop, (o + clamp(p, .006, .994)) * vec2(.25, .125), gx * vec2(.25, .125), gy * vec2(.25, .125)).rgb; }
`;
export const buildingMaterial = (uid: number) =>
  patchStandard(
    new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 }),
    'building',
    {
      vertexHead: 'attribute vec3 aUv; attribute vec4 aData; attribute vec2 aInfo; varying vec3 vUv3; varying vec4 vD; varying vec2 vInfo; varying vec3 vW; varying vec3 vWN;',
      vertexMain: 'vUv3 = aUv; vD = aData; vInfo = aInfo; vW = (modelMatrix * vec4(position, 1.)).xyz; vWN = normal;',
      fragHead: FACADE,
      color: /* glsl */ `
      float type = floor(vD.x + .5), seed = floor(vD.y + .5), fl = floor(vD.z + .5), H = floor(vInfo.y + .5) * .1;
      float street = mod(fl, 2.), shopw = step(2., mod(fl, 4.)), mainR = step(4., fl);
      float dist = length(vW - cameraPosition), u = vUv3.x, v = vUv3.y, L = vUv3.z;
      vec2 gx = vec2(dFdx(u), dFdx(v)), gy = vec2(dFdy(u), dFdy(v));
      vec3 c; bRough = .88; bMetal = 0.; bGlow = vec3(0.);
      vec3 paint = wallPaint(seed); if (H > 26.) paint = h11(seed * 3.3) < .5 ? vec3(.54, .43, .34) : vec3(.55, .51, .43); // apartment towers are cream or pale pink
      float g1 = fbm(vec2(u * 1.3 + seed, v * .8) * 1.5);
      if (type >= 20.) {
        if (type < 20.5) { c = mix(paint, vec3(.46, .44, .41), .55) * (.72 + .4 * fbm((vW.xz + vW.y) * 2.)); }
        else if (type < 21.5) { c = vec3(.028); bRough = .5; } else if (type < 22.5) { c = vec3(.72, .72, .70) * (.8 + .3 * g1); bRough = .5; }
        else if (type < 23.5) { c = vec3(.015, .03, .07); bRough = .12; } else if (type < 24.5) { float b = step(.72, fract((u) * 7.)); c = mix(vec3(.05), vec3(.32), b); bRough = .5; }
        else if (type < 25.5) { float t = fract(v * 1.7), k = floor(u * 1.6) + floor(v * 1.7) * 7.; c = mix(vec3(.78, .70, .52), mix(vec3(.70, .22, .16), mix(vec3(.10, .38, .50), vec3(.82, .62, .12), step(.6, h11(k + seed))), step(.35, h11(k * 1.7))), bar(fract(u * 1.6), .18, .82, .05) * bar(t, .2, .8, .06) * (1. - smoothstep(70., 260., dist))); c *= .8 + .3 * g1; bGlow = c * uNight * .12; }
        else if (type < 26.5) { c = vec3(.83, .56, .16); bRough = .25; bMetal = .9; }
        else if (type < 27.5) { c = mix(signPaint(seed + 3.), vec3(.78, .76, .70), step(.5, fract(u * 1.6)) * step(.45, h11(seed * 1.9))) * (.75 + .25 * g1); bRough = .9; }
        else if (type > 28.5 && type < 29.5) {
          // projecting board: the trade picture and a strip of its colour
          float id = floor(h11(seed * 5.3) * 31.99); vec2 sz = vec2(max(L, .05), .8);
          c = L < .3 ? vec3(.25) : signAt(id, vec2((1. - u / sz.x) * .235, v / sz.y), gx * vec2(.235, 1.) / sz, gy * vec2(.235, 1.) / sz); bGlow = c * uNight * .55; bRough = .45;
        } else if (type > 29.5 && type < 30.5) {
          // sign board standing proud of the wall, one name per shop bay
          float sw = L / max(1., floor(L / 3.6)), si = floor(u / sw), k = h21(vec2(si + seed, seed * 2.)); vec2 sz = vec2(sw, .95);
          c = signAt(floor(k * 31.99), vec2(1. - fract(u / sw), v / .95), gx / sz, gy / sz); bGlow = c * uNight * step(.12, h11(k * 91.)) * .75; bRough = .42;
        } else if (type > 30.5 && type < 31.5) {
          // crates of goods on the pavement; vUv3.z is zero on the top face
          vec2 q = L > .01 ? vec2(u, v) : vW.xz; vec2 g = floor(q * 11.); vec3 good = mix(signPaint(floor(seed * .5) + floor(q.x * 1.6)), vec3(.62, .30, .04), .35);
          vec2 f = fract(q * 11.) - .5; float blob = 1. - smoothstep(.12, .3, dot(f, f)); c = L > .01 ? mix(vec3(.24, .16, .09), vec3(.36, .25, .14), step(.22, fract(v * 7.))) * (.8 + .4 * g1) : mix(vec3(.05, .04, .03), good * (.7 + .6 * h21(g + seed)), blob); bRough = .7;
        }
        else if (type > 31.5 && type < 32.5 && L > .5) {
          // hoarding: goods above, the name of the shop below, a pale border
          float id = floor(h11(seed * 7.7) * 31.99), rim = bar(u, .012, .988, .004) * bar(v, .024, .976, .008); vec2 a = vec2(1., .42), b = vec2(1., .58 / .62);
          c = v < .42 ? signAt(id, vec2(u, v / .42), gx / a, gy / a) : goodsAt(mod(id, 16.), vec2(u, .16 + (v - .42) / .58 * .62), gx / b, gy / b); c = mix(vec3(.55), c, rim); bGlow = c * uNight * step(.3, h11(seed * 3.9)) * .6; bRough = .5;
        }
        else if (type > 32.5 && type < 33.5) { c = mix(vec3(.17, .075, .04), vec3(.30, .13, .07), vn(vW.xz * 9. + vW.y * 5.)); bRough = .85; }
        else if (type > 33.5 && type < 34.5) { float k = h11(seed * 1.7); c = k < .4 ? wallPaint(seed) : signPaint(seed); c *= .75 + .25 * sin(u * 26. + seed) ; c = mix(c, c * .5 + .3, step(.6, h11(seed * 6.1)) * step(.5, fract(v * 6.))); bRough = .95; }
        else if (type > 34.5 && type < 35.5) { float k = h11(seed * 2.9), w = abs(fract(u * 4.) - .5) * 2.; c = k < .34 ? vec3(.06, .18, .34) : k < .5 ? vec3(.10, .27, .16) : k < .62 ? vec3(.38, .09, .06) : vec3(.36, .385, .40); c = mix(c, vec3(.24, .13, .08), smoothstep(.55, .8, g1) * .7); c *= .78 + .3 * w * (1. - smoothstep(20., 70., dist)); bRough = .5; bMetal = .25; }
        else if (type > 35.5) { c = mix(vec3(.03, .075, .02), vec3(.09, .17, .045), vn(vW.xz * 14. + vW.y * 11.)); bRough = .9; }
        else { c = vec3(.42, .45, .47) * (.8 + .3 * vn(vW.xz * 8.)); bRough = .45; bMetal = .5; }
      } else if (abs(vWN.y) > .5) {
        float s2 = h11(seed * 2.3), n = fbm(vW.xz * .9 + seed);
        vec3 sat = satAt(vW.xz);
        // bare concrete, clay tile, white and pale waterproof paint, then the turquoise, green and red sheets and coats seen from the air
        c = s2 < .33 ? vec3(.27, .255, .235) : s2 < .47 ? vec3(.30, .125, .08) : s2 < .64 ? vec3(.46, .45, .43) : s2 < .72 ? vec3(.60, .60, .58) : s2 < .775 ? vec3(.13, .31, .35) : s2 < .81 ? vec3(.14, .27, .19) : s2 < .85 ? vec3(.36, .085, .065) : vec3(.20, .20, .185);
        if (H > 24. && s2 > .64) c = vec3(.34, .33, .31);
        if (type == 3.) { float k = h11(seed * 5.1); c = k < .5 ? vec3(.34, .365, .38) : k < .8 ? vec3(.09, .19, .33) : vec3(.27, .18, .13); c *= .86 + .2 * smoothstep(.2, .8, abs(fract(u * 1.1) - .5) * 2.) * (1. - smoothstep(60., 200., dist)); bRough = .5; bMetal = .35; }
        else c *= .68 + .55 * n;
        c = mix(c, c * mix(.7, 1.35, clamp(dot(sat, vec3(.4)), 0., 1.)), .5);
        c *= mix(1., .62, uWet); bRough = mix(bRough, .22, uWet * smoothstep(.42, .6, n)); c = mix(c, sat * .9, uDrape);
      } else {
        float fh = H / max(1., floor(H / 3.15 + .5)), top = H - v, fi = floor(v / fh), fy = fract(v / fh) * fh;
        float glassy = type == 7. ? step(9., H) : (type == 2. && H > 14. && h11(seed * 7.7) > .45) ? 1. : 0.;
        float bw = type == 0. || type == 1. ? 2.7 + h11(seed) * 1.1 : type == 3. ? 5. : 3.1;
        float nb = max(1., floor(L / bw)); float bx = u / max(L, .01) * nb, bi = floor(bx), fx = fract(bx) * L / nb, wb = L / nb;
        float aw = max(fwidth(u), .012), av = max(fwidth(v), .012), r = h21(vec2(bi + seed * 13., fi * 3.1 + seed));
        float party = street < .5 ? step(.42, h21(vec2(bi * 3.7 + seed, seed * 1.9))) : 1.;
        c = paint * (type == 2. || type == 7. ? 1.05 : 1.);
        if (H > 30. && type < 3.) c = mix(c, vec3(.50, .20, .09), step(abs(mod(bi, 7.) - 3.), .1) * .7);
        if (type == 5. || type == 6. || type == 9.) c = mix(paint, vec3(.78, .74, .64), .6);
        if (type == 3.) c = mix(vec3(.50, .49, .46), paint, .25);
        if (type == 4.) c = mix(vec3(.80, .74, .60), vec3(.74, .36, .2), step(.6, fract(u * .9)) * .5);
        // weathering: rain streaks under the parapet and splash-back at the plinth
        c *= .80 + .28 * g1; c = mix(c, c * .52, smoothstep(2.4, 0., top) * smoothstep(.42, .72, vn(vec2(u * 2.4 + seed, v * .12 + 5.))));
        c = mix(c, vec3(.27, .22, .18), smoothstep(.9, 0., v) * .45);
        float lit = step(1. - uNight * (type == 0. || type == 1. ? .46 : type == 7. ? .5 : .28), h21(vec2(bi * 7.1 + seed * 3., fi + seed * .7))) * uNight;
        vec3 lamp = mix(vec3(1., .62, .28), vec3(.85, .92, 1.), step(.62, h11(r * 91.)));
        vec3 glass = mix(vec3(.018, .024, .030), vec3(.05, .065, .08), h11(r * 37.));
        if (glassy > .5 && v > 3.2 && top > .8) {
          float mu = 1. - bar(fract(u / 1.5) * 1.5, .06, 1.44, aw), sp = 1. - bar(fy, .55, fh - .12, av);
          vec3 tint = h11(seed * 9.1) < .5 ? vec3(.035, .075, .11) : vec3(.05, .07, .075);
          float fade = 1. - smoothstep(.5, 1.6, aw);
          c = mix(tint, paint * .5, max(mu * .5 * fade, sp * .8)); bRough = mix(.08, .5, sp); bMetal = .55 * (1. - sp);
          bGlow = lamp * lit * (1. - sp) * .55;
        } else {
          float ww = type == 3. ? .34 : type == 5. ? .36 : .27 + .09 * h11(seed * 4.), y0 = type == 3. ? fh * .55 : .95, y1 = type == 3. ? fh * .85 : fh - .77;
          float ground = 1. - step(fh, v), win = bar(fx, wb * (.5 - ww), wb * (.5 + ww), aw) * bar(fy, y0, y1, av);
          win *= party * step(.4, v) * step(.75, top) * step(1.6, wb) * step(2.2, fh);
          win *= type == 4. ? 0. : 1.;
          float shop = shopw * mainR * step(.5, type) * ground * step(2.4, L); win *= 1. - shop;
          // one ground-floor bay is the front door
          float door = street * ground * (1. - shop) * step(bi, .5) * (type < 2. ? 1. : 0.);
          float dmask = bar(fx, wb * .5 - .5, wb * .5 + .5, aw) * bar(v, 0., 2.15, av) * door; win *= 1. - door;
          // the glass sits 13 cm back in the wall: move the picture against the view and show the sides of the opening
          vec3 vd = normalize(vW - cameraPosition); float dn = max(-dot(vd, vWN), .12), du = vWN.x * vd.z - vWN.z * vd.x, deep = .13 * (1. - smoothstep(45., 110., dist)) / dn, wx = fx + clamp(du, -1., 1.) * deep, wy = fy + vd.y * deep;
          float lip = win * (1. - bar(wx, wb * (.5 - ww), wb * (.5 + ww), aw) * bar(wy, y0, y1, av)), real = street * step(dist, uFronts - 7.);
          float frame = (win - bar(wx, wb * (.5 - ww) + .07, wb * (.5 + ww) - .07, aw) * bar(wy, y0 + .07, y1 - .07, av) * win) * (1. - real);
          float grill = (type < 1.5 ? 1. - real : 0.) * smoothstep(.62, .8, abs(fract(fx * 5.) - .5) * 2.) * (1. - smoothstep(14., 40., dist));
          // two or three sashes, and a curtain or blind drawn part of the way across in about half of the windows
          float sx = (wx - wb * (.5 - ww)) / max(wb * ww * 2., .1), ns = wb * ww * 2. > 1.5 ? 3. : 2., mul = smoothstep(.045 + aw, .02, abs(fract(sx * ns + .5) - .5) * wb * ww * 2. / ns) * step(.12, sx) * step(sx, .88) * (1. - smoothstep(40., 110., dist)); frame = max(frame, mul * win * (1. - real));
          float cur = step(.5, h11(r * 53.)) * step(h11(r * 17.) < .5 ? sx : 1. - sx, .25 + .45 * h11(r * 29.)); vec3 cloth = mix(vec3(.36, .33, .28), wallPaint(floor(r * 97.)) * .8, step(.5, h11(r * 71.))) * (.72 + .28 * sin(sx * 70.) * (1. - smoothstep(8., 30., dist)));
          vec3 wc = mix(mix(glass, cloth * .42, cur), vec3(.42, .40, .37), max(frame * .8, grill * .35));
          wc = mix(wc, paint * (wy > y1 ? .30 : wy < y0 ? .72 : .5), lip); c = mix(c, wc, win); bRough = mix(bRough, .12, win * (1. - frame) * (1. - lip)); bGlow = lamp * lit * win * (1. - frame) * (1. - lip) * (.5 + .35 * h11(r * 5.));
          c = mix(c, mix(vec3(.16, .07, .03), vec3(.22, .20, .17), h11(seed * 6.)), dmask);
          float band = (1. - smoothstep(.10, .16, abs(fy - .06))) * step(.5, fi) * (1. - smoothstep(60., 220., dist)); c = mix(c, c * .72, band * .6);
          if (shop > .5) {
            float sw = L / max(1., floor(L / 3.6)), si = floor(u / sw), su = fract(u / sw) * sw, k = h21(vec2(si + seed, seed * 2.)), id = floor(k * 31.99);
            float open = step(.14, h11(k * 77. + .3)), bt = min(3.7, fh), bb = fh > 2.7 ? bt - .95 : bt, board = bar(v, bb, bt, av), pil = 1. - bar(su, .14, sw - .14, aw);
            // look through the opening into a room 2.4 m deep: back wall, side shelves, tiled floor and a lit ceiling
            vec3 vd = normalize(vW - cameraPosition); float dn = max(-dot(vd, vWN), .03), du = vWN.x * vd.z - vWN.z * vd.x, dv = vd.y, rw = sw - .28, px = clamp(su - .14, 0., rw), rh = bb - .03, py = clamp(v, 0., rh);
            float tz = 2.4 / dn, tx = (du > 0. ? rw - px : px) / max(abs(du), .001), ty = (dv > 0. ? rh - py : py) / max(abs(dv), .001), th = min(tz, min(tx, ty));
            float hx = px + du * th, hy = py + dv * th, hz = dn * th / 2.4; vec2 rs = vec2(rw, rh);
            vec3 back = goodsAt(mod(id, 16.), vec2(tz <= min(tx, ty) ? hx / rw : hz * .6 + .2, hy / rh), gx / rs, gy / rs);
            vec3 tile = vec3(.30, .28, .25) * (.75 + .25 * step(.5, fract((floor(hx * 2.) + floor(hz * 5.)) * .5))), roof = mix(vec3(.52), vec3(1.), bar(hx, rw * .5 - .5, rw * .5 + .5, .05) * bar(hz, .35, .47, .03));
            vec3 inside = ty < min(tx, tz) ? (dv > 0. ? roof : tile) : back * (tx < tz ? .72 : 1.); inside *= mix(1., .62, hz);
            vec3 shutter = vec3(.33, .36, .38) * (.75 + .25 * sin(v * 42.) * (1. - smoothstep(10., 30., dist))) * mix(1., .72, smoothstep(.5, .75, g1)); vec3 fr = mix(shutter, inside * .72, open);
            vec2 bs = vec2(sw, .95); vec3 sg = signAt(id, vec2(1. - fract(u / sw), (v - bb) / .95), gx / bs, gy / bs);
            c = mix(fr, paint * .8, pil); c = mix(c, sg, board);
            bGlow = mix(inside * open * (1. - pil) * mix(.10, 1.05, uNight) * mix(vec3(1.), vec3(1., .86, .66), uNight), sg * uNight * step(.12, h11(k * 91.)) * .75, board); bRough = .55;
          }
        }
        c *= mix(1., .72, uWet * smoothstep(.3, .7, g1)); bRough = mix(bRough, bRough * .6, uWet);
      }
      if (abs(uPick.x - uUid) < .5 && abs(vInfo.x - uPick.y) < .5) { float p = .5 + .5 * sin(uTime * 3.); bGlow += vec3(.95, .55, .12) * (.10 + .10 * p); c = mix(c, vec3(.95, .62, .22), .35); }
      diffuseColor.rgb = c;`,
      photo: /* glsl */ `
      float near = 1. - smoothstep(50., 150., dist), rock = smoothstep(.5, .8, bRough / mix(1., .6, uWet)) * (1. - uDrape * step(.5, abs(vWN.y)));
      if (near > .01 && rock > .01) {
        if (abs(vWN.y) > .5) diffuseColor.rgb *= photo(vW.xz / 2.6, 2., near * rock * .8, .5, vec3(1., 0., 0.), vec3(0., 0., 1.));
        else {
          vec3 T = normalize(vec3(vWN.z, 0., -vWN.x) + 1e-5), B = vec3(0., 1., 0.); vec2 p = vec2(dot(vW, T), vW.y);
          // unplastered brick on some side walls, peeling paint low down and in damp patches, stained plaster everywhere else
          float bare = type < 2.5 && street < .5 ? step(h11(seed * 8.7 + L * .13), .2) * step(H, 16.) : 0.;
          float peel = (1. - bare) * step(.66, h11(seed * 4.9)) * smoothstep(.70, .76, vn(p * .42 + seed) + .5 * (vn(p * 1.9 + 7.) - .5) + .22 * (vn(p * 7.3) - .5) + .12 * smoothstep(2.2, 0., v)) * step(H, 22.);
          if (bare > .5) { vec3 b = vec3(.36, .17, .11) * (.78 + .35 * g1) * mix(1., .72, uWet); diffuseColor.rgb = mix(diffuseColor.rgb, b, rock * near * uPhoto); diffuseColor.rgb *= photo(p / 1.5, 9., near * rock, .9, T, B); }
          else {
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36, .335, .30) * mix(1., .72, uWet), peel * rock * near * uPhoto * .45);
            diffuseColor.rgb *= photo(p / 3.1 + seed * .37, 6., near * rock, .5, T, B) * photo(p / 1.5 + seed * .11, 7., near * rock * peel * .9, .9, T, B);
          }
        }
      }`,
      rough: 'roughnessFactor = bRough;',
      emissive: 'totalEmissiveRadiance += bGlow * 1.6; metalnessFactor = bMetal;',
    },
    { uUid: { value: uid } },
  );

// ------------------------------------------------------------------ road paint
export const markMaterial = patchStandard(
  new THREE.MeshStandardMaterial({ roughness: 0.7, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  'marks',
  {
    vertexHead: 'attribute vec4 aR; attribute float aK; varying vec4 vR; varying float vK; varying vec3 vW;',
    vertexMain: 'vR = aR; vK = aK; vW = (modelMatrix * vec4(position, 1.)).xyz; transformed.y += .0;',
    fragHead: `varying vec4 vR; varying float vK; varying vec3 vW;
      float ln(float x, float c, float hw){ float w = max(fwidth(x), .004); return (1. - smoothstep(hw - w * .5, hw + w, abs(x - c))) * min(1., hw * 2.5 / w); }`,
    color: /* glsl */ `
      float a = 0.; vec3 c = vec3(.72); float k = floor(vK + .5), lat = vR.x, al = vR.y, w = vR.w, d = length(vW - cameraPosition);
      float dash = step(fract(al / 6.), .5), edge = ln(abs(lat), w * .5 - .22, .06);
      if (k == 0.) { a = max(edge, max(ln(lat, -.12, .055), ln(lat, .12, .055))); if (abs(lat) < .3) c = vec3(.75, .52, .08); if (w > 11.) a = max(a, ln(abs(lat), w * .25, .05) * dash); }
      else if (k == 1.) { a = edge; float n = max(1., floor(w / 3.2 + .3)); for (float i = 1.; i < 4.; i++) if (i < n) a = max(a, ln(lat, -w * .5 + w * i / n, .055) * dash);
        float lw = w / n, q = fract((lat + w * .5) / lw) * lw - lw * .5, t = vR.z - 14.; if (t > 0. && t < 3.4) a = max(a, max(step(abs(q), .07) * step(1.1, 3.4 - t + .0) , step(abs(q), (t - 0.) * .28) * step(t, 1.2)) * (1. - smoothstep(40., 120., d))); }
      else if (k == 2.) a = ln(lat, 0., .055) * dash;
      else if (k == 3.) a = step(.5, fract(lat / 1.05 + .25)) * (1. - smoothstep(250., 700., d));
      else a = 1.;
      float dark = 0.; if (k < 2.5) { float one = k == 1. ? max(1., floor(w / 3.2 + .3)) : 2. * max(1., floor(w * .5 / 3. + .25)), lw = w / one, q = abs(fract((lat + w * .5) / lw) - .5) * lw, wear = fbm(vec2(lat * 3., al * .35));
        dark = (1. - smoothstep(.05, .42, q)) * smoothstep(.40, .70, fbm(vec2(lat * 2., al * .9) + 40.)) * .34 + (1. - smoothstep(.12, .45, abs(q - .78))) * .15 * (.5 + wear); dark *= (1. - smoothstep(120., 380., d)) * (1. - uDrape); }
      a *= .35 + .65 * smoothstep(.34, .56, fbm(vW.xz * 2.3)); a *= (1. - smoothstep(500., 1100., d)) * (1. - uDrape);
      a *= .85; float all = a + dark * (1. - a); if (all < .015) discard;
      diffuseColor = vec4(c * mix(1., .65, uWet) * (a / all) + vec3(.022, .021, .021) * (1. - a / all), all);`,
    rough: 'roughnessFactor = mix(.7, .3, uWet);',
  },
);
