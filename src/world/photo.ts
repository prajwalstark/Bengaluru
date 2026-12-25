import * as THREE from 'three';

/**
 * Photo textures (Poly Haven, CC0) laid over the drawn surfaces. They carry grain, stains and relief only;
 * the colour stays the one the city was given, so 60,000 buildings can share eleven photographs.
 * Packed by scripts/data/surfaces.py.
 */
export const LAYER = { asphalt: 0, gravel: 1, concrete: 2, pavers: 3, earth: 4, grass: 5, plaster: 6, peeling: 7, board: 8, brick: 9, bark: 10 } as const;
const COUNT = 11;

function flat(r: number, g: number, b: number) {
  const d = new Uint8Array(COUNT * 4); for (let i = 0; i < COUNT; i++) d.set([r, g, b, 255], i * 4);
  const t = new THREE.DataArrayTexture(d, 1, 1, COUNT); t.needsUpdate = true; return t;
}
/** neutral until the pictures have arrived */
export const PHOTO = {
  uPhC: { value: flat(180, 180, 180) as THREE.DataArrayTexture },
  uPhN: { value: flat(128, 128, 128) as THREE.DataArrayTexture },
  uPhoto: { value: 0 }, // 1 once loaded
  uPhBump: { value: 0 }, // relief, off on Low
};

async function load(url: string) {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), n = bmp.width, c = document.createElement('canvas'); c.width = n; c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true })!, d = new Uint8Array(n * n * 4 * COUNT);
  for (let i = 0; i < COUNT; i++) { g.drawImage(bmp, 0, -i * n); d.set(g.getImageData(0, 0, n, n).data, i * n * n * 4) }
  bmp.close();
  const t = new THREE.DataArrayTexture(d, n, n, COUNT); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  t.onUpdate = () => { (t.image as { data: Uint8Array | null }).data = null; t.onUpdate = null }; // the graphics card has its copy now
  return t;
}
let colour: Promise<void> | null = null, relief: Promise<void> | null = null, waiting = 0;
const once = (p: Promise<void>) => { waiting++; return p.catch((e) => console.warn('Surface photos unavailable, using plain surfaces.', e)).finally(() => waiting--) };
/** Low skips the relief picture altogether */
export function loadPhotos(withRelief: boolean) {
  colour ??= once(load('/data/surfaces-colour.webp').then((t) => { PHOTO.uPhC.value = t; PHOTO.uPhoto.value = 1 }));
  if (withRelief) relief ??= once(load('/data/surfaces-relief.webp').then((t) => { PHOTO.uPhN.value = t }));
  PHOTO.uPhBump.value = withRelief ? 1 : 0;
}
export const photosReady = () => waiting === 0;

export const PHOTO_GLSL = /* glsl */ `
uniform mediump sampler2DArray uPhC, uPhN; uniform float uPhoto, uPhBump;
vec3 phW = vec3(0.); float phR = 0.;
/** lays photograph l over the current colour: p in repeats, k strength, and t and b the two directions of p in the world */
vec3 photo(vec2 p, float l, float k, float bump, vec3 t, vec3 b){
  if (uPhoto < .5 || k < .01) return vec3(1.);
  vec3 c = texture(uPhC, vec3(p, l)).rgb;
  if (uPhBump > .5 && k * bump > .12) { vec3 n = texture(uPhN, vec3(p, l)).rgb - .5; phW += (t * n.x + b * n.y) * 2. * bump * k; phR += n.z * .7 * k; }
  return mix(vec3(1.), c * c * 2., k);
}
`;
