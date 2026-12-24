#!/usr/bin/env node
// Writes the film's scene for Blender: geometry, materials and every moving part, one folder per shot.
//   node scripts/blender/export.mjs [--out output/blender] [--shots 1,4] [--titles 1920x1080|none] [--film film.json] [--build dir]
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({ options: { out: { type: 'string', default: 'output/blender' }, shots: { type: 'string' }, titles: { type: 'string', default: '1920x1080' }, film: { type: 'string' }, build: { type: 'string' }, sky: { type: 'string', default: '4096' } } });
const root = resolve(import.meta.dirname, '../..'), out = resolve(root, o.out), build = resolve(root, o.build ?? 'output/app-blender'); process.chdir(root); mkdirSync(out, { recursive: true });
const vite = await import('vite'), { chromium } = await import('playwright'); if (!o.build) { console.log('Building the app'); await vite.build({ logLevel: 'error', build: { outDir: build, emptyOutDir: true } }) }
const app = await vite.preview({ logLevel: 'error', build: { outDir: build }, preview: { host: '127.0.0.1', port: 5290, strictPort: false } }), url = app.resolvedUrls.local[0], origin = new URL(url).origin;
// takes finished files from the page, and nothing outside the output folder
const sink = createServer(async (q, r) => {
  r.setHeader('Access-Control-Allow-Origin', origin); r.setHeader('Access-Control-Allow-Headers', '*'); if (q.method === 'OPTIONS') return r.end();
  const f = resolve(out, decodeURIComponent(q.url.slice(1))); if (q.method !== 'POST' || !f.startsWith(out + sep) || q.headers.origin !== origin) { r.statusCode = 403; return r.end() }
  try { mkdirSync(dirname(f), { recursive: true }); await pipeline(q, createWriteStream(f)); r.end('ok') } catch (e) { r.statusCode = 500; r.end(String(e)) }
}); await new Promise((r) => sink.listen(0, '127.0.0.1', r)); const to = `http://127.0.0.1:${sink.address().port}/`;
const mac = process.platform === 'darwin', args = mac ? [] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args, ...(mac && !existsSync(chromium.executablePath()) ? { channel: 'chrome' } : {}) }); let code = 0;
try {
  const p = await browser.newPage({ viewport: { width: 640, height: 360 } }); p.on('pageerror', (e) => console.error('page error:', e.message)); await p.goto(`${url}?noui&quality=low`); await p.waitForFunction(() => window.twin?.store.getState().ready, null, { timeout: 180000 });
  const film = await p.evaluate((t) => { const T = window.twin; if (t) T.useFilm.getState().load(t); else T.useFilm.getState().change(T.defaultFilm()); T.modes.setMode('drone'); return T.useFilm.getState().film }, o.film ? readFileSync(o.film, 'utf8') : null);
  const want = o.shots ? o.shots.split(',').map(Number) : film.shots.map((_, i) => i + 1), titles = o.titles === 'none' ? undefined : o.titles.split('x').map(Number);
  for (const s of want) { const t0 = Date.now(), r = await p.evaluate(([f, i, to, titles, sky]) => window.twin.exportScene(f, i, async (n, b) => { const q = await fetch(to + n, { method: 'POST', body: b }); if (!q.ok) throw new Error(`${n}: ${await q.text()}`) }, { titles, sky }), [film, s - 1, to, titles, +o.sky]); console.log(JSON.stringify(r), `${((Date.now() - t0) / 1000).toFixed(0)} s`) }
  const secs = film.shots.reduce((a, s) => a + s.duration, 0);
  if (film.music) { const b64 = await p.evaluate(async ([f, s]) => { const w = window.twin.scoreWav(f, 0, s); return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(new Blob([w])) }) }, [film, secs]); writeFileSync(resolve(out, 'soundtrack.wav'), Buffer.from(b64, 'base64')) }
  writeFileSync(resolve(out, 'film.json'), JSON.stringify(film));
} catch (e) { console.error('Export failed:', e.message); code = 1 }
await browser.close(); sink.close(); await new Promise((r) => app.httpServer.close(r)); process.exit(code);
