#!/usr/bin/env node
// Renders the film to MP4, frame by frame, in a headless browser with FFmpeg.
//   npm run render -- [--size 1080p|4k|WxH] [--quality medium|high|ultra] [--from s] [--to s] [--film film.json]
//                     [--out name.mp4] [--workers n] [--fps 30] [--gpu] [--silent] [--fresh]
// Finished pieces are kept in output/parts, so an interrupted render continues where it stopped.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({ options: { size: { type: 'string', default: '1080p' }, quality: { type: 'string', default: 'high' }, from: { type: 'string' }, to: { type: 'string' }, film: { type: 'string' }, out: { type: 'string' }, workers: { type: 'string', default: '1' }, fps: { type: 'string', default: '30' }, gpu: { type: 'boolean' }, fresh: { type: 'boolean' }, build: { type: 'string' }, silent: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
if (o.help) { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 6).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0) }
const die = (m) => { console.error(m); process.exit(1) }, [w, h] = { '1080p': [1920, 1080], '4k': [3840, 2160] }[o.size.toLowerCase()] ?? o.size.split('x').map(Number), fps = +o.fps;
if (!(w >= 64 && h >= 64) || w % 2 || h % 2) die('--size must be 1080p, 4k or an even WIDTHxHEIGHT'); if (!['low', 'medium', 'high', 'ultra'].includes(o.quality)) die('--quality must be low, medium, high or ultra');
if (spawnSync('ffmpeg', ['-version']).status !== 0) die('FFmpeg was not found. Install it and try again.');
const root = resolve(import.meta.dirname, '..'), out = resolve(root, 'output'), parts = resolve(out, 'parts'), build = o.build ? resolve(o.build) : resolve(out, 'app'); mkdirSync(parts, { recursive: true }); process.env.EXPORT_DIR = parts; process.chdir(root);
const probe = (f) => { const r = spawnSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', f]); return r.status === 0 ? parseInt(r.stdout.toString()) : -1 };
const time = (s) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const { addSound } = await import('./export-plugin.mjs'), vite = await import('vite'), { chromium } = await import('playwright');
if (!o.build) { console.log('Building the app'); await vite.build({ logLevel: 'error', build: { outDir: build, emptyOutDir: true } }) } else if (!existsSync(resolve(build, 'index.html'))) die(`${build} holds no built app`);
const stamp = createHash('sha1').update(readdirSync(resolve(build, 'assets')).sort().join()).digest('hex');
const server = await vite.preview({ logLevel: 'error', build: { outDir: build }, preview: { host: '127.0.0.1', port: 5190, strictPort: false } }), url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: o.gpu ? ['--ignore-gpu-blocklist', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
async function open() {
  const p = await browser.newPage({ viewport: { width: 640, height: 360 } }); p.on('pageerror', (e) => console.error('\npage error:', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.error('\npage:', m.text().slice(0, 400)) });
  await p.goto(`${url}?noui&quality=low`); await p.waitForFunction(() => window.twin?.store.getState().ready, null, { timeout: 180000 }); return p;
}
let code = 0;
try {
  const first = await open(), film = await first.evaluate((t) => { const T = window.twin; if (t) T.useFilm.getState().load(t); else T.useFilm.getState().change(T.defaultFilm()); T.modes.setMode('drone'); return T.useFilm.getState().film }, o.film ? readFileSync(o.film, 'utf8') : null);
  const total = Math.round(film.shots.reduce((a, s) => a + s.duration, 0) * fps), A = Math.max(0, Math.round((o.from ?? 0) * fps)), B = Math.min(total, o.to ? Math.round(o.to * fps) : total), jobs = []; let t = 0; if (B <= A) die('--to must be after --from');
  film.shots.forEach((s, i) => { const a = Math.max(A, Math.round(t * fps)), b = Math.min(B, Math.round((t + s.duration) * fps)); t += s.duration;
    // two-second pieces: little is lost when a long render is interrupted, and several workers can share one shot
    for (let p = a, k = 0; p < b; k++) { const e = b - p < fps * 3 ? b : p + fps * 2, id = createHash('sha1').update(JSON.stringify([stamp, { ...film, shots: film.shots.map(({ id, ...s }) => s) }, i, p, e, w, h, fps, o.quality])).digest('hex').slice(0, 10), file = resolve(parts, `shot-${String(i + 1).padStart(2, '0')}-${w}-${String(p).padStart(5, '0')}-${id}.mp4`); jobs.push({ i, a: p, b: e, name: s.name, file, done: !o.fresh && existsSync(file) && probe(file) === e - p, at: 0 }); p = e }
  });
  const frames = B - A, kept = jobs.filter((j) => j.done).reduce((n, j) => n + j.b - j.a, 0), t0 = Date.now(); console.log(`${w}x${h}, ${fps} fps, ${o.quality} quality, ${frames} frames (${(frames / fps).toFixed(1)} s) in ${jobs.length} pieces${kept ? `, ${kept} frames already rendered` : ''}`);
  const report = (end) => { const n = jobs.reduce((x, j) => x + (j.done ? j.b - j.a : j.at), 0), el = (Date.now() - t0) / 1000, now = n - kept, per = now ? el / now : 0, line = `${((n / frames) * 100).toFixed(1).padStart(5)}%  frame ${n}/${frames}  ${per.toFixed(2)} s/frame  elapsed ${time(el)}  left ${now ? time(per * (frames - n)) : 'unknown'}`; writeFileSync(resolve(out, 'render-status.json'), JSON.stringify({ frame: n, frames, perFrame: per, elapsed: el, eta: per * (frames - n), size: `${w}x${h}` })); if (process.stdout.isTTY) process.stdout.write(`\r${line}${end ? '\n' : ''}`); else console.log(line) };
  const queue = jobs.filter((j) => !j.done), tick = setInterval(report, process.stdout.isTTY ? 1000 : 60000);
  const work = async (page) => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      const poll = setInterval(() => page.evaluate(() => window.twin.useFilm.getState().exporting.frame).then((n) => (j.at = n), () => {}), 2000), tmp = `tmp-${j.a}-${process.pid}`;
      try { const r = await page.evaluate(async ([film, a, b, w, h, fps, quality, name]) => { const T = window.twin, f = T.useFilm.getState(); f.change(film); if (T.rig.mode !== 'drone') T.modes.setMode('drone'); const r = await T.exportFilm(film, { from: a, to: b, width: w, height: h, fps, quality, via: 'ffmpeg', name, silent: true }); return r ?? { error: T.useFilm.getState().exporting.error || 'cancelled' } }, [film, j.a, j.b, w, h, fps, o.quality, tmp]); if (r.error) throw new Error(`${j.name}: ${r.error}`); if (probe(resolve(parts, r.file)) !== j.b - j.a) throw new Error(`${j.name}: the part has the wrong number of frames`); renameSync(resolve(parts, r.file), j.file); j.done = true }
      finally { clearInterval(poll) }
    }
  };
  const extra = Math.min(+o.workers, queue.length) - 1; await Promise.all([work(first), ...Array.from({ length: Math.max(0, extra) }, async () => work(await open()))]); clearInterval(tick); report(true);
  const list = resolve(parts, `list-${process.pid}.txt`), final = resolve(out, o.out ?? `bengaluru-${h === 2160 ? '4k' : `${h}p`}.mp4`); writeFileSync(list, jobs.map((j) => `file '${j.file}'`).join('\n'));
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', final]); rmSync(list); if (r.status) throw new Error(r.stderr.toString());
  if (film.music && !o.silent) { console.log('Adding the soundtrack'); const b64 = await first.evaluate(async ([f, a, b]) => { const w = window.twin.scoreWav(f, a, b); return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(new Blob([w])) }) }, [film, A / fps, B / fps]), wavFile = final + '.wav'; writeFileSync(wavFile, Buffer.from(b64, 'base64')); const s = await addSound(final, wavFile); rmSync(wavFile); if (s.code) throw new Error(s.err) }
   const n = probe(final); if (n !== frames) throw new Error(`the film has ${n} frames, expected ${frames}`);
  console.log(`Wrote ${final} (${(statSync(final).size / 1e6).toFixed(1)} MB, ${n} frames)`);
} catch (e) { console.error(`\nRender failed: ${e.message}`); code = 1 }
await browser.close(); await new Promise((r) => server.httpServer.close(r)); process.exit(code);
