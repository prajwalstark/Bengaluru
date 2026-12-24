#!/usr/bin/env node
// Renders the film with Blender: exports the scene from the app, renders every frame, then adds titles and sound.
//   npm run blender -- [--size 1080p|4k|WxH] [--engine cycles|eevee] [--samples n] [--shots 1,4] [--film film.json]
//                      [--device GPU|CPU] [--out name.mp4] [--blender path] [--reuse] [--assemble]
// Finished frames are kept, so the same command carries on after an interruption. --reuse skips the export, --assemble only joins frames.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({ options: { size: { type: 'string', default: '1080p' }, engine: { type: 'string', default: 'cycles' }, samples: { type: 'string' }, shots: { type: 'string' }, film: { type: 'string' }, device: { type: 'string', default: 'GPU' }, out: { type: 'string' }, blender: { type: 'string' }, data: { type: 'string', default: 'output/blender' }, reuse: { type: 'boolean' }, assemble: { type: 'boolean' }, help: { type: 'boolean' } } });
if (o.help) { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 5).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0) }
const die = (m) => { console.error(m); process.exit(1) }, root = resolve(import.meta.dirname, '../..'), data = resolve(root, o.data); process.chdir(root);
const [w, h] = { '1080p': [1920, 1080], '4k': [3840, 2160] }[o.size.toLowerCase()] ?? o.size.split('x').map(Number); if (!(w >= 64 && h >= 64) || w % 2 || h % 2) die('--size must be 1080p, 4k or an even WIDTHxHEIGHT');
const samples = o.samples ?? (o.engine === 'cycles' ? '24' : '32'), titles = resolve(data, 'titles');
const blender = o.blender ?? process.env.BLENDER ?? ['/Applications/Blender.app/Contents/MacOS/Blender', 'blender'].find((b) => spawnSync(b, ['--version']).status === 0); if (!o.assemble && !blender) die('Blender was not found. Install it or give its path with --blender.');
if (spawnSync('ffmpeg', ['-version']).status !== 0) die('FFmpeg was not found. Install it and try again.');
const run = (cmd, args) => new Promise((ok, no) => { const p = spawn(cmd, args, { stdio: 'inherit' }); for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => p.kill(s)); p.on('exit', (c) => (c === 0 ? ok() : no(new Error(`${cmd.split('/').pop()} stopped with code ${c}`)))); p.on('error', no) });

// a changed film or renderer gets a new folder, so old frames never end up in a new film
const folder = () => { const f = JSON.parse(readFileSync(resolve(data, 'film.json'), 'utf8')), k = createHash('sha1').update(JSON.stringify({ ...f, shots: f.shots.map(({ id, ...s }) => s) })); for (const s of ['glsl.py', 'render_film.py']) k.update(readFileSync(resolve('scripts/blender', s))); const d = resolve(data, `frames-${h}p-${o.engine}-${samples}-${k.digest('hex').slice(0, 8)}`); mkdirSync(d, { recursive: true }); return d };
try {
  if (!o.assemble) {
    if (!o.reuse) await run(process.execPath, ['scripts/blender/export.mjs', '--out', data, '--titles', `${w}x${h}`, ...(o.shots ? ['--shots', o.shots] : []), ...(o.film ? ['--film', o.film] : [])]);
    // a Mac left alone would fall asleep half way through; closing the lid still puts it to sleep
    const awake = process.platform === 'darwin' ? ['caffeinate', '-i'] : [], [cmd, ...pre] = [...awake, blender];
    await run(cmd, [...pre, '-b', '--factory-startup', '--python-exit-code', '1', '-P', 'scripts/blender/render_film.py', '--', '--data', data, '--out', folder(), '--size', `${w}x${h}`, '--engine', o.engine, '--samples', samples, '--device', o.device, ...(o.shots ? ['--shots', o.shots] : [])]);
  }
  const film = JSON.parse(readFileSync(resolve(data, 'film.json'), 'utf8')), fps = 30, frames = folder(); let t = 0; const span = film.shots.map((s) => { const a = Math.round(t * fps); t += s.duration; return [a, Math.round(t * fps)] });
  const want = (o.shots ? o.shots.split(',').map((n) => span[n - 1]) : span).flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i)), name = (n) => String(n).padStart(5, '0') + '.png';
  const have = new Set(readdirSync(frames)), missing = want.filter((n) => !have.has(name(n))); if (missing.length) throw new Error(`${missing.length} frames are not rendered yet, the first is ${missing[0]}`);
  // frames without a title get an empty overlay, so both streams stay in step
  const blank = resolve(data, `blank-${w}x${h}.png`); spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=black@0:s=${w}x${h},format=rgba`, '-frames:v', '1', blank]);
  const drawn = new Set(existsSync(titles) ? readdirSync(titles) : []), list = (f, pick) => { const p = resolve(data, f); writeFileSync(p, 'ffconcat version 1.0\n' + want.map((n) => `file '${pick(n)}'\nduration ${1 / fps}`).join('\n') + '\n'); return p };
  const A = list('list-frames.txt', (n) => resolve(frames, name(n))), B = list('list-titles.txt', (n) => (drawn.has(name(n)) ? resolve(titles, name(n)) : blank)), sound = !o.shots && existsSync(resolve(data, 'soundtrack.wav')), out = resolve(root, 'output', o.out ?? `bengaluru-blender-${h === 2160 ? '4k' : `${h}p`}.mp4`);
  await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-r', `${fps}`, '-f', 'concat', '-safe', '0', '-i', A, '-r', `${fps}`, '-f', 'concat', '-safe', '0', '-i', B, ...(sound ? ['-i', resolve(data, 'soundtrack.wav')] : []), '-filter_complex', `[1:v]scale=${w}:${h},format=rgba[t];[0:v][t]overlay=format=auto,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]`, '-map', '[v]', ...(sound ? ['-map', '2:a', '-c:a', 'aac', '-b:a', '256k'] : []), '-r', `${fps}`, '-frames:v', `${want.length}`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-profile:v', 'high', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', out]);
  for (const f of [A, B, blank]) rmSync(f);
  const n = parseInt(spawnSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', out]).stdout.toString()); if (n !== want.length) throw new Error(`the film has ${n} frames, expected ${want.length}`);
  console.log(`Wrote ${out} (${(statSync(out).size / 1e6).toFixed(1)} MB, ${n} frames${sound ? ', with sound' : ''})`);
} catch (e) { console.error(`Blender render failed: ${e.message}`); process.exit(1) }
