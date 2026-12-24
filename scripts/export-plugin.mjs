// Dev-server endpoint that pipes raw frames from the page into FFmpeg. Only reachable from this computer.
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const OUT = resolve(process.env.EXPORT_DIR ?? 'output'), jobs = new Map();
export const codecArgs = (w, crf = 17, preset = 'medium') => ['-c:v', 'libx264', '-profile:v', 'high', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p', '-g', '60', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-movflags', '+faststart'];
const body = (req) => new Promise((ok, no) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); req.on('error', no) });
let has; const ffmpeg = () => (has ??= spawnSync('ffmpeg', ['-version']).status === 0);

/** puts a sound track beside finished video without touching the pictures */
export async function addSound(video, wav) {
  const tmp = video.replace(/\.mp4$/, '.sound.mp4'), p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', video, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', tmp]); let err = ''; p.stderr.on('data', (d) => (err += d));
  const code = await new Promise((r) => p.on('close', r)); if (code === 0) renameSync(tmp, video); else rmSync(tmp, { force: true }); return { code, err };
}

export function exportPlugin() {
  const handler = async (req, res) => {
    const u = new URL(req.url, 'http://x'), send = (code, j) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(j)) };
    try {
      if (u.pathname === '/status') return send(200, { ffmpeg: ffmpeg() });
      if (u.pathname.startsWith('/file/')) { const f = resolve(OUT, basename(decodeURIComponent(u.pathname))); const s = statSync(f); res.setHeader('content-type', 'video/mp4'); res.setHeader('content-length', s.size); return createReadStream(f).pipe(res) }
      if (req.method !== 'POST') return send(405, { error: 'POST only' });
      // another website must not be able to start jobs through the visitor's browser
      const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host) return send(403, { error: 'cross-origin request refused' });
      if (u.pathname === '/start') {
        const { w, h, fps, name } = JSON.parse(await body(req)), n = (v, a, b) => Number.isInteger(v) && v >= a && v <= b; if (!n(w, 64, 7680) || !n(h, 64, 4320) || w % 2 || h % 2 || !n(fps, 1, 120)) return send(400, { error: 'bad frame size or rate' });
        if (!ffmpeg()) return send(503, { error: 'FFmpeg is not installed' }); mkdirSync(OUT, { recursive: true }); const file = `${String(name).replace(/[^\w-]/g, '').slice(0, 80) || 'film'}.mp4`, path = resolve(OUT, file), id = crypto.randomUUID();
        const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', String(fps), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', ...codecArgs(w), path], { stdio: ['pipe', 'ignore', 'pipe'] }), j = { p, path, file, size: w * h * 4, err: '', done: null };
        p.stderr.on('data', (d) => (j.err += d)); p.stdin.on('error', () => {}); j.done = new Promise((r) => p.on('close', r)); jobs.set(id, j); return send(200, { id });
      }
      const j = jobs.get(u.searchParams.get('id')); if (!j) return send(404, { error: 'unknown export job' });
      if (u.pathname === '/frame') { const b = await body(req); if (b.length !== j.size) return send(400, { error: `frame is ${b.length} bytes, expected ${j.size}` }); if (j.p.exitCode !== null) return send(500, { error: j.err || 'FFmpeg stopped' }); if (!j.p.stdin.write(b)) await Promise.race([new Promise((r) => j.p.stdin.once('drain', r)), j.done]); return send(200, {}) }
      if (u.pathname === '/audio') { j.wav = j.path + '.wav'; writeFileSync(j.wav, await body(req)); return send(200, {}) }
      if (u.pathname === '/end') { j.p.stdin.end(); let c = await j.done; jobs.delete(u.searchParams.get('id')); if (c === 0 && j.wav) { const r = await addSound(j.path, j.wav); c = r.code; j.err += r.err } if (j.wav) rmSync(j.wav, { force: true }); return c === 0 ? send(200, { url: `/__export/file/${encodeURIComponent(j.file)}`, file: j.file }) : send(500, { error: j.err || `FFmpeg exited with ${c}` }) }
      if (u.pathname === '/abort') { j.p.stdin.destroy(); j.p.kill('SIGKILL'); await j.done; jobs.delete(u.searchParams.get('id')); rmSync(j.path, { force: true }); if (j.wav) rmSync(j.wav, { force: true }); return send(200, {}) }
      send(404, { error: 'not found' });
    } catch (e) { send(500, { error: e.message }) }
  };
  const use = (s) => { s.middlewares.use('/__export', handler) }; return { name: 'film-export', configureServer: use, configurePreviewServer: use };
}
