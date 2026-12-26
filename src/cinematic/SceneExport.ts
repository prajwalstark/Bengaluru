import { filmTrees } from './filmTrees';
import { KINDS, PEOPLE as FILM_PEOPLE, peopleMaterial as filmSkin } from './filmPeople';
import { PARKED_KINDS, parkedModels as filmParked, VEH_NEAR as FILM_VEHICLES, vehicleMaterial as filmPaint } from './filmVehicles';
import { PROP_MODELS, streetProps } from '../world/StreetProps';
import { shopCanvas } from '../world/shopSheet';
import * as THREE from 'three';
import { rig, copyPose } from '../controllers/CameraController';
import type { Chunk } from '../performance/WorldStreaming';
import { useWorld } from '../state/worldStore';
import type { DetailResult } from '../workers/chunk.worker';
import { agentLayer } from '../world/Agents';
import { clock, engine, stepSystems } from '../world/engine';
import { environment } from '../world/Environment';
import { landmarkGroup } from '../world/Landmarks';
import { filmLandmarks } from './filmLandmarks';
import { U } from '../world/materials';
import { lens } from '../world/render';
import { furniture } from '../world/StreetFurniture';
import { world } from '../world/WorldData';
import { drone } from './DroneCamera';
import { type Film, shotStart } from './FlightPath';
import { drawTitles, loadTitleFonts } from './Titles';

/** Receives one finished file. */
export type Put = (name: string, body: Blob) => Promise<void>;
type Arr = Float32Array | Uint32Array | Uint16Array | Uint8Array | Int8Array;
const TYPE = (a: Arr) => (a instanceof Float32Array ? 'f4' : a instanceof Uint32Array ? 'u4' : a instanceof Uint16Array ? 'u2' : a instanceof Int8Array ? 'i1' : 'u1');
/** Arrays packed one after another, with a table saying where each one starts. */
class Pack {
  table: Record<string, [string, number, number]> = {}; private parts: Arr[] = []; private at = 0;
  add(name: string, a: Arr) { const pad = (4 - (this.at % 4)) % 4; if (pad) { this.parts.push(new Uint8Array(pad)); this.at += pad } this.table[name] = [TYPE(a), this.at, a.length]; this.parts.push(a.slice() as Arr); this.at += a.byteLength }
  blob() { return new Blob(this.parts as unknown as BlobPart[]) }
}
const concat = <T extends Arr>(C: new (n: number) => T, l: T[]) => { const o = new C(l.reduce((n, a) => n + a.length, 0)); let k = 0; for (const a of l) { o.set(a as never, k); k += a.length } return o };
/** merges indexed meshes, shifting each index past the vertices before it */
function merge(pack: Pack, name: string, list: Record<string, Arr | undefined>[], attrs: string[]) {
  if (!list.length) return; let base = 0; const ix = list.map((m) => { const i = (m.index as Uint32Array).slice(); for (let k = 0; k < i.length; k++) i[k] += base; base += m.position!.length / 3; return i });
  pack.add(`${name}/index`, concat(Uint32Array, ix)); for (const a of attrs) { const l = list.map((m) => m[a]!); pack.add(`${name}/${a}`, concat(l[0].constructor as new (n: number) => Arr, l as never)) }
}
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** the sky shader drawn once as a full panorama, in linear light */
function skyMap(w: number) {
  const m = environment.skyMat, fs = m.fragmentShader.replace('varying vec3 vD;', 'varying vec2 vQ;').replace('normalize(vD)', 'vec3(cos((vQ.y - .5) * 3.14159265) * cos(vQ.x * 6.2831853), sin((vQ.y - .5) * 3.14159265), cos((vQ.y - .5) * 3.14159265) * sin(vQ.x * 6.2831853))');
  const mat = new THREE.ShaderMaterial({ uniforms: m.uniforms, depthTest: false, toneMapped: false, vertexShader: 'varying vec2 vQ; void main(){ vQ = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: fs });
  const rt = new THREE.WebGLRenderTarget(w, w / 2, { type: THREE.FloatType, depthBuffer: false }), scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), gl = engine.renderer; quad.frustumCulled = false; scene.add(quad);
  const tm = gl.toneMapping; gl.toneMapping = THREE.NoToneMapping; gl.setRenderTarget(rt); gl.render(scene, new THREE.Camera()); const px = new Float32Array(w * (w / 2) * 4); gl.readRenderTargetPixels(rt, 0, 0, w, w / 2, px); gl.setRenderTarget(null); gl.toneMapping = tm; rt.dispose(); mat.dispose(); return px;
}
function material(m: THREE.Material, textures: Map<string, string>) {
  const s = m as THREE.MeshStandardMaterial, img = s.map?.image as HTMLCanvasElement | undefined; let map: string | undefined;
  if (img?.toDataURL) { map = `tex-${s.map!.id}`; textures.set(map, img.toDataURL('image/png')) }
  return { key: (m.userData.patch?.key as string) ?? `std-${m.id}`, patch: m.userData.patch, color: s.color?.toArray(), emissive: s.emissive?.toArray(), emissiveIntensity: s.emissiveIntensity, roughness: s.roughness, metalness: s.metalness, opacity: m.opacity, transparent: m.transparent, alphaTest: m.alphaTest, map };
}

/** Writes one shot of the film as plain arrays: everything the camera passes, then the moving parts for every frame. */
export async function exportScene(film: Film, i: number, put: Put, o: { fps?: number; titles?: [number, number]; sky?: number; from?: number; to?: number } = {}) {
  const fps = o.fps ?? 30, dt = 1 / fps, shot = film.shots[i], start = shotStart(film, i), n = Math.round((start + shot.duration) * fps) - Math.round(start * fps), W = useWorld.getState(), cam = engine.camera, id = String(i + 1).padStart(2, '0');
  clock.fixed = true; engine.filming = true; W.set({ quality: 'ultra', adaptive: false }); cam.aspect = 16 / 9; cam.updateProjectionMatrix(); await loadTitleFonts(); await nap(200);
  const pose = (t: number) => { drone.apply(film, t); copyPose(rig.pose, drone.pose); rig.apply() };
  const load = async () => { for (let k = 0; k < 4800; k++) { engine.streaming.update(cam.position, k, true); if (engine.streaming.idle) return; await nap(25) } throw new Error('the city did not finish loading') };
  const used = new Map<string, Chunk>(), detail = new Map<string, DetailResult>(), posts = new Map<string, Float32Array>(), pools = new Map<string, Float32Array>(), textures = new Map<string, string>(), mats: Record<string, ReturnType<typeof material>> = {};
  const gather = () => { for (const c of engine.streaming.chunks.values()) { used.set(c.key, c); if (c.detail) detail.set(c.key, c.detail) } for (const [k, l] of furniture().lamps) if (!posts.has(k)) { posts.set(k, (l.posts.instanceMatrix.array as Float32Array).slice()); pools.set(k, (l.pools.instanceMatrix.array as Float32Array).slice()) } };

  // the same start as the film renderer, so both versions show the same traffic
  pose(start); environment.snap(); await load(); clock.t = (shot.cue ?? 46 + start * 3) - 6; stepSystems(0); drone.settle(6); clock.t = shot.cue ?? 46 + start * 3; stepSystems(0);
  const A = agentLayer(), F = furniture(), PR = streetProps(), frames: Record<string, unknown>[] = [], dyn = new Pack();
  const group = (f: number, name: string, list: [THREE.InstancedMesh, number][], attr?: string) => {
    const m: number[] = [], c: number[] = [], a: number[] = [], k: number[] = [];
    for (const [im, kind] of list) for (let q = 0; q < (im.visible ? im.count : 0); q++) { if (name === 'ped' && im.geometry.attributes.iAnim.getY(q) < 0) continue; /* the film's vehicles have their riders built in */ const e = im.instanceMatrix.array, b = q * 16; for (const z of [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13, 14]) m.push(e[b + z]); if (im.instanceColor) for (let z = 0; z < 3; z++) c.push(im.instanceColor.array[q * 3 + z]); if (attr) { const t = im.geometry.attributes[attr]; for (let z = 0; z < t.itemSize; z++) a.push(t.array[q * t.itemSize + z]) } k.push(kind) }
    dyn.add(`${f}/${name}/m`, new Float32Array(m)); dyn.add(`${f}/${name}/k`, new Uint8Array(k)); if (c.length) dyn.add(`${f}/${name}/c`, new Float32Array(c)); if (attr) dyn.add(`${f}/${name}/a`, new Float32Array(a));
  };
  const tc = o.titles ? Object.assign(document.createElement('canvas'), { width: o.titles[0], height: o.titles[1] }) : null, tx = tc?.getContext('2d', { willReadFrequently: true });
  for (let f = 0; f < n; f++) {
    const t = start + f * dt; pose(t); if (f % 10 === 0 || f === n - 1) { await load(); gather() } stepSystems(dt); if (f < (o.from ?? 0) || f >= (o.to ?? n)) continue;
    const fog = engine.scene.fog as THREE.FogExp2;
    frames.push({ f, t, pos: cam.position.toArray(), quat: cam.quaternion.toArray(), fov: cam.fov, focus: lens.focus, dof: lens.dof, shutter: lens.shutter, time: clock.t, fog: fog.density, flash: environment.flash });
    group(f, 'veh', [...[...A.fine, ...A.near, ...A.far].map((m, k): [THREE.InstancedMesh, number] => [m, k % A.near.length]), ...[...PR.fine, ...PR.near, ...PR.far].map((m, k): [THREE.InstancedMesh, number] => [m, PARKED_KINDS[k % PARKED_KINDS.length]])], 'iState'); group(f, 'ped', A.people.map((m, k) => [m, k % KINDS]), 'iAnim'); group(f, 'train', [[A.trains, 0]], 'iEnd'); group(f, 'beam', [[A.beams, 0]]);
    dyn.add(`${f}/bulb`, Float32Array.from(F.bulbs.instanceColor!.array));
    if (tc && tx) { tx.clearRect(0, 0, tc.width, tc.height); drawTitles(tx, tc.width, tc.height, film, t); const d = tx.getImageData(0, 0, tc.width, tc.height).data; let any = false; for (let q = 3; q < d.length; q += 4 * 97) if (d[q]) { any = true; break } if (any) await put(`titles/${String(Math.round(t * fps)).padStart(5, '0')}.png`, await new Promise<Blob>((r) => tc.toBlob((b) => r(b!), 'image/png'))) }
  }

  const S = new Pack(), chunks = [...used.values()], reg = (m: THREE.Material) => { const d = material(m, textures); mats[d.key] = d; return d.key };
  merge(S, 'ground', chunks.map((c) => c.data.ground as never), ['position', 'aMat']);
  merge(S, 'kerb', [...detail.values()].filter((d) => d.kerbs.index.length).map((d) => d.kerbs as never), ['position', 'aMat']);
  merge(S, 'building', [...chunks.map((c) => detail.get(c.key)?.buildings ?? c.data.buildings), ...[...detail.values()].map((d) => d.units).filter((u) => u.index.length)] as never[], ['position', 'aUv', 'aData', 'aInfo']);
  merge(S, 'marks', chunks.filter((c) => c.data.marks.index.length).map((c) => c.data.marks as never), ['position', 'aR', 'aK']);
  engine.scene.traverse((q) => { const m = q as THREE.Mesh, k = (m.material as THREE.Material)?.userData?.patch?.key; if (!m.isMesh || !k) return; if (k === 'terrain') { S.add('terrain/position', m.geometry.attributes.position.array as Float32Array); S.add('terrain/index', m.geometry.index!.array as Uint32Array) } if (['ground', 'building', 'marks', 'terrain'].includes(k)) reg(m.material as THREE.Material) });
  // landmarks, already in world space once their matrix is applied
  const lms: { mat: string; index: boolean; uv: boolean }[] = []; landmarkGroup.updateMatrixWorld(true);
  const old = filmLandmarks(), swap = new Set([...old.map((g) => g.name), 'boats']);
  for (const top of [...old, ...landmarkGroup.children.filter((g) => !swap.has(g.name))]) top.traverse((q) => { const m = q as THREE.Mesh; if (!m.isMesh || !m.visible) return; const g = m.geometry.clone().applyMatrix4(m.matrixWorld), k = lms.length; if ((m as THREE.InstancedMesh).isInstancedMesh) throw new Error('instanced landmark part'); lms.push({ mat: reg(m.material as THREE.Material), index: !!g.index, uv: !!g.attributes.uv }); S.add(`lm${k}/position`, new Float32Array(g.attributes.position.array)); S.add(`lm${k}/normal`, new Float32Array(g.attributes.normal.array)); if (g.index) S.add(`lm${k}/index`, Uint32Array.from(g.index.array)); if (g.attributes.uv) S.add(`lm${k}/uv`, new Float32Array(g.attributes.uv.array)) });
  // one model per kind; the copies are listed separately
  const model = (name: string, g: THREE.BufferGeometry, m: THREE.Material, attrs: string[]) => { reg(m); S.add(`${name}/position`, Float32Array.from(g.attributes.position.array)); S.add(`${name}/normal`, Float32Array.from(g.attributes.normal.array)); if (g.index) S.add(`${name}/index`, Uint32Array.from(g.index.array)); for (const a of attrs) S.add(`${name}/${a}`, Float32Array.from(g.attributes[a].array)) };
  const T = filmTrees(); T.near.forEach((g, k) => model(`tree${k}`, g, T.leafy, ['aLeaf', 'uv'])); T.mid.forEach((g, k) => model(`treeM${k}`, g, T.plain, ['aLeaf'])); T.far.forEach((g, k) => model(`treeF${k}`, g, T.plain, ['aLeaf'])); textures.set('leaf', T.leaf.toDataURL('image/png'));
  FILM_VEHICLES.forEach((g, k) => model(`veh${k}`, g, filmPaint, ['aCol'])); FILM_PEOPLE.forEach((g, k) => model(`ped${k}`, g, filmSkin, ['aLimb'])); model('train', A.trains.geometry, A.trains.material as THREE.Material, []);
  model('lamp', F.lamps.values().next().value!.posts.geometry, F.poles.material as THREE.Material, ['aCol']); model('pole', F.poles.geometry, F.poles.material as THREE.Material, ['aCol']); model('stop', F.stops.geometry, F.stops.material as THREE.Material, ['aCol']);
  filmParked().slice(3).forEach((g, k) => model(`veh${8 + k}`, g, filmPaint, ['aCol'])); textures.set('shop', shopCanvas().toDataURL('image/png'));
  const placed = PR.matrices(chunks); for (const [k, g] of Object.entries(PROP_MODELS)) { model(k, g, F.poles.material as THREE.Material, ['aCol']); S.add(`${k}/m`, placed[k as keyof typeof PROP_MODELS]) }
  S.add('lamp/m', concat(Float32Array, [...posts.values()])); S.add('pool/m', concat(Float32Array, [...pools.values()])); for (const [k, m] of [['pole', F.poles], ['stop', F.stops], ['bulb', F.bulbs]] as const) S.add(`${k}/m`, m.instanceMatrix.array.slice(0, m.count * 16) as Float32Array);
  // x, y, z, turn, width, height, kind, tint
  const trees: number[] = [], fr = (v: number) => v - Math.floor(v);
  for (const c of chunks) { const { pos, h, kind } = c.data.trees, x0 = c.x - world.meta.chunk / 2, z0 = c.z - world.meta.chunk / 2; for (let q = 0; q < kind.length; q++) { const k = kind[q] & 3, x = x0 + pos[q * 2] / 50, z = z0 + pos[q * 2 + 1] / 50, s = (h[q] / 10) * (k === 2 ? 1.15 : k === 3 ? 0.95 : 1), w = 0.85 + ((q * 37) % 30) / 100; trees.push(x, world.h(x, z) - 0.1, z, q * 2.4, s * w, s, k, fr(Math.sin(x * 12.9 + z * 78.2) * 43758.5)) } }
  S.add('trees', new Float32Array(trees)); const noise = (U.uNoise.value as THREE.DataTexture).image; S.add('noise', noise.data as Uint8Array); const sw = o.sky ?? 4096; S.add('sky', skyMap(sw));
  const e = environment, { hemi, sun } = e.lights;
  const meta = { shot: i + 1, name: shot.name, first: Math.round(start * fps), frames, fps, time: shot.time, weather: shot.weather, skyWidth: sw, noiseWidth: noise.width, satRect: U.uSatRect.value.toArray(), uniforms: { uNight: U.uNight.value, uWet: U.uWet.value, uRain: U.uRain.value }, sunDir: e.sunDir.toArray(), elevation: e.elevation, sunColor: e.sky.sun.toArray(), sun: { dir: sun.position.clone().sub(sun.target.position).normalize().toArray(), color: sun.color.toArray(), intensity: sun.intensity }, hemi: { sky: hemi.color.toArray(), ground: hemi.groundColor.toArray(), intensity: hemi.intensity }, envIntensity: engine.scene.environmentIntensity, fogColor: (engine.scene.fog as THREE.FogExp2).color.toArray(), materials: mats, landmarks: lms, static: S.table, dynamic: dyn.table };
  await put(`shot-${id}/static.bin`, S.blob()); await put(`shot-${id}/frames.bin`, dyn.blob()); for (const [k, url] of textures) await put(`shot-${id}/${k}.png`, await (await fetch(url)).blob()); await put(`shot-${id}/scene.json`, new Blob([JSON.stringify(meta)]));
  return { shot: i + 1, frames: frames.length, chunks: chunks.length, detailed: detail.size, buildingTriangles: S.table['building/index'][2] / 3, trees: trees.length / 8, lamps: S.table['lamp/m'][2] / 16 };
}
