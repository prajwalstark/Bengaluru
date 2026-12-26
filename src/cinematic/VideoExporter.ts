import { frontLayer } from '../world/Fronts';
import { copyPose, rig } from '../controllers/CameraController';
import { type Quality, useWorld } from '../state/worldStore';
import { clock, engine, stepSystems } from '../world/engine';
import { environment } from '../world/Environment';
import { postReady, renderFrame } from '../world/render';
import { scenesOf } from '../audio/CityAudio';
import { composeScore, wav } from '../audio/Score';
import { drone } from './DroneCamera';
import { type Film, filmLength, shotAt } from './FlightPath';
import { IDLE, useFilm } from './filmStore';
import { drawTitles, loadTitleFonts } from './Titles';

const SR = 48000;
export const SIZES = { '1080p': [1920, 1080], '4K': [3840, 2160] } as const;
/** where finished frames go: this browser's own H.264 encoder, or FFmpeg behind the local server */
interface Sink { sound(s: [Float32Array, Float32Array]): Promise<void>; add(c: HTMLCanvasElement, ctx: CanvasRenderingContext2D, i: number): Promise<void>; end(): Promise<{ url: string; file: string }>; abort(): Promise<void>; label: string }
export interface ExportOptions { width: number; height: number; fps?: number; quality?: Quality; from?: number; to?: number; via?: 'auto' | 'browser' | 'ffmpeg'; name?: string; /** leave the soundtrack out, for parts that are joined later */ silent?: boolean }

const LEVEL = (w: number) => (w > 1920 ? 'avc1.640033' : 'avc1.640028');
export async function browserCanEncode(w: number, h: number) { if (!('VideoEncoder' in window)) return false; try { return !!(await VideoEncoder.isConfigSupported({ codec: LEVEL(w), width: w, height: h, bitrate: w > 1920 ? 60e6 : 20e6, framerate: 30 })).supported } catch { return false } }
export async function ffmpegReady() { try { const r = await fetch('/__export/status'); return r.ok && ((await r.json()) as { ffmpeg: boolean }).ffmpeg } catch { return false } }

async function browserSink(o: { w: number; h: number; fps: number; name: string; music: boolean }): Promise<Sink> {
  const M = await import('mediabunny'), target = new M.BufferTarget(), out = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target }); const cv = document.createElement('canvas'); cv.width = o.w; cv.height = o.h; const cx = cv.getContext('2d', { alpha: false })!;
  const src = new M.CanvasSource(cv, { codec: 'avc', bitrate: o.w > 1920 ? 60e6 : 20e6, keyFrameInterval: 2 }); out.addVideoTrack(src, { frameRate: o.fps }); let snd: InstanceType<typeof M.AudioBufferSource> | null = null; if (o.music) { const codec = (await M.canEncodeAudio('aac')) ? 'aac' : (await M.canEncodeAudio('opus')) ? 'opus' : null; if (codec) { snd = new M.AudioBufferSource({ codec, bitrate: 192e3 }); out.addAudioTrack(snd) } } await out.start();
  return { label: 'this browser’s H.264 encoder', async sound([l, r]) { if (!snd) return; const b = new AudioBuffer({ numberOfChannels: 2, length: l.length, sampleRate: SR }); b.copyToChannel(l as Float32Array<ArrayBuffer>, 0); b.copyToChannel(r as Float32Array<ArrayBuffer>, 1); await snd.add(b) }, async add(c, _x, i) { cx.drawImage(c, 0, 0); await src.add(i / o.fps, 1 / o.fps) }, async end() { await out.finalize(); return { url: URL.createObjectURL(new Blob([target.buffer!], { type: 'video/mp4' })), file: `${o.name}.mp4` } }, async abort() { await out.cancel() } };
}
async function ffmpegSink(o: { w: number; h: number; fps: number; name: string }): Promise<Sink> {
  const post = async (p: string, body?: BodyInit) => { const r = await fetch('/__export/' + p, { method: 'POST', body }), j = (await r.json()) as { error?: string; url?: string; file?: string; id?: string }; if (!r.ok) throw new Error(j.error ?? `export server: ${r.status}`); return j }, { id } = await post('start', JSON.stringify(o)); let last: Promise<unknown> = Promise.resolve();
  // one frame may be in flight while the next is drawn
  return { label: 'FFmpeg on this computer', async sound(s) { await post(`audio?id=${id}`, wav(s, SR)) }, async add(_c, x) { await last; const d = x.getImageData(0, 0, o.w, o.h).data; last = post(`frame?id=${id}`, d as unknown as BodyInit); last.catch(() => {}) }, async end() { await last; const r = await post(`end?id=${id}`); return { url: r.url!, file: r.file! } }, async abort() { await post(`abort?id=${id}`).catch(() => {}) } };
}
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));

let cancelled = false;
/** Takes the renderer over for frame-exact drawing and gives everything back afterwards. */
export class FilmStage {
  canvas = document.createElement('canvas'); ctx: CanvasRenderingContext2D; private shot = -1; private old;
  constructor(private film: Film, public w: number, public h: number, private fps: number, quality: Quality, readback: boolean) {
    const W = useWorld.getState(), gl = engine.renderer, el = gl.domElement; this.old = { quality: W.quality, adaptive: W.adaptive, time: W.time, weather: W.weather, traffic: W.traffic, pr: gl.getPixelRatio(), w: el.clientWidth, h: el.clientHeight, aspect: engine.camera.aspect };
    this.canvas.width = w; this.canvas.height = h; this.ctx = this.canvas.getContext('2d', { alpha: false, willReadFrequently: readback })!; clock.fixed = true; engine.filming = true; W.set({ quality, adaptive: false });
  }
  async open() { await Promise.all([loadTitleFonts(), frontLayer().load()]); await nap(150); const gl = engine.renderer; gl.setPixelRatio(1); gl.setSize(this.w, this.h, false); engine.camera.aspect = this.w / this.h; engine.camera.updateProjectionMatrix() }
  private pose(t: number) { drone.apply(this.film, t); copyPose(rig.pose, drone.pose); rig.apply() }
  private async load() { for (let k = 0; k < 2400; k++) { if (cancelled) throw new Error('cancelled'); engine.streaming.update(engine.camera.position, k, true); if (engine.streaming.idle) return; await nap(25) } throw new Error('the city did not finish loading') }
  /** draw the frame for time t, titles included, into `canvas` */
  async frame(t: number) {
    const { i, start } = shotAt(this.film, t), dt = 1 / this.fps;
    if (i !== this.shot) {
      // each shot starts from its own seed, clock and settled traffic, so shots can be rendered separately
      this.shot = i; this.pose(start); environment.snap(); await this.load(); await nap(0); if (cancelled) throw new Error('cancelled'); clock.t = (this.film.shots[i].cue ?? 46 + start * 3) - 6; stepSystems(0); drone.settle(6); clock.t = this.film.shots[i].cue ?? 46 + start * 3; stepSystems(0); renderFrame();
      for (let k = 0; k < 400 && !postReady(); k++) await nap(25);
      // starting part-way: run up to the moment, drawing the frame before so motion blur and reflections continue from it
      for (let q = 0, n = Math.round((t - start) * this.fps); q < n; q++) { this.pose(start + q * dt); if (q === n - 1) await this.load(); stepSystems(dt); if (q === n - 1) renderFrame() }
    }
    this.pose(t); await this.load(); stepSystems(dt); renderFrame(); this.ctx.drawImage(engine.renderer.domElement, 0, 0, this.w, this.h); drawTitles(this.ctx, this.w, this.h, this.film, t);
  }
  close() { const { old } = this, gl = engine.renderer; clock.fixed = false; engine.filming = false; useWorld.getState().set({ quality: old.quality, adaptive: old.adaptive, time: old.time, weather: old.weather, traffic: old.traffic }); gl.setPixelRatio(old.pr); gl.setSize(old.w, old.h, false); engine.camera.aspect = old.aspect; engine.camera.updateProjectionMatrix() }
}
export const cancelExport = () => { cancelled = true };

/**
 * Renders the film one frame at a time. The clock only advances by 1/fps per drawn frame, so the result
 * is the same whether a frame takes 5 milliseconds or 50 seconds.
 */
export async function exportFilm(film: Film, o: ExportOptions) {
  const F = useFilm.getState(), fps = o.fps ?? 30, total = Math.round(filmLength(film) * fps), a = o.from ?? 0, b = Math.min(total, o.to ?? total), { width: w, height: h } = o, name = (o.name ?? film.name).replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'film';
  if (F.exporting.state === 'running') throw new Error('an export is already running'); cancelled = false; const st = (p: Partial<typeof IDLE>) => useFilm.getState().set({ exporting: { ...useFilm.getState().exporting, ...p } });
  useFilm.getState().set({ playing: false, exporting: { ...IDLE, state: 'running', frames: b - a, label: 'Preparing' } }); let sink: Sink | null = null, stage: FilmStage | null = null, avg = 0; const music = film.music && !o.silent;
  try {
    const useBrowser = o.via === 'browser' || (o.via !== 'ffmpeg' && !(await ffmpegReady())); if (useBrowser && !(await browserCanEncode(w, h))) throw new Error('This browser cannot encode H.264 and no local FFmpeg was found. Run the app with “npm run dev” on a computer with FFmpeg, or use Chrome or Edge.');
    sink = await (useBrowser ? browserSink : ffmpegSink)({ w, h, fps, name, music }); st({ label: sink.label }); if (music) { await nap(30); const [l, r] = composeScore(total / fps, scenesOf(film), SR), p = Math.round((a / fps) * SR), q = Math.round((b / fps) * SR); await sink.sound([l.subarray(p, q), r.subarray(p, q)]) } stage = new FilmStage(film, w, h, fps, o.quality ?? 'high', !useBrowser); await stage.open();
    for (let i = a; i < b; i++) {
      if (cancelled) { await sink.abort(); st({ state: 'cancelled', label: '' }); return null } const t0 = performance.now(); await stage.frame(i / fps); await sink.add(stage.canvas, stage.ctx, i - a);
      const d = (performance.now() - t0) / 1000; avg = avg ? avg + (d - avg) * 0.06 : d; st({ frame: i - a + 1, perFrame: avg, eta: avg * (b - i - 1) }); await nap(0);
    }
    st({ label: 'Finishing the file' }); const r = await sink.end(); st({ state: 'done', eta: 0, label: '', ...r }); return r;
  } catch (e) { await sink?.abort().catch(() => {}); if (cancelled) { st({ state: 'cancelled', label: '' }); return null } console.error('export', e); st({ state: 'failed', label: '', error: e instanceof Error ? e.message : String(e) }); return null }
  finally { stage?.close() }
}
