#!/usr/bin/env node
// npm test [name ...]: runs the suites in a headless browser and checks their results. Two run at a time.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const dir = import.meta.dirname, flat = (o, p = '') => Object.entries(o ?? {}).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flat(v, p + k + '.') : [[p + k, v]]));
/** every value that is a plain false is a failure; `check` adds the numeric limits */
const SUITES = {
  geo: { node: true }, score: { node: true },
  sim: { query: 'quality=low', check: (r) => [[r.vehicles?.wrongWay ?? 0, 0, 'wrong-way vehicles'], [r.vehicles?.redPasses ?? 0, 0, 'red lights passed']] },
  streets: { query: 'quality=low' }, people: { query: 'quality=low' }, move: { query: 'quality=low' }, ui: { query: 'quality=low', size: [1280, 800] }, film: { query: 'quality=low', check: (r) => [[r.total, 62, 'film length'], ...r.out.map((l) => [+/through (\d+)/.exec(l)[1], 0, 'passes through: ' + l.split(':')[0]]), ...r.out.map((l) => [+/turns (\d+)/.exec(l)[1] <= 45, true, 'turns no faster than 45°/s: ' + l.split(':')[0]])] },
  jobs: { query: 'quality=low' }, filmui: { query: 'quality=low', size: [1280, 800] }, audio: { query: 'quality=low' }, transitions: { query: 'quality=low' }, gpu: { query: 'quality=low', strict: true, size: [480, 270] }, corridor: { query: 'quality=low&go=drive', slow: true },
};
/** Real GPUs may return NaN for pow, sqrt and log of a negative number; the software renderer used here does not. This makes every shader behave like the strict ones. */
const strictMaths = () => {
  const P = WebGL2RenderingContext.prototype, plain = P.shaderSource, parts = { float: ['x'], vec2: ['x.x', 'x.y'], vec3: ['x.x', 'x.y', 'x.z'], vec4: ['x.x', 'x.y', 'x.z', 'x.w'] }, nan = 'uintBitsToFloat(0x7fc00000u)';
  const all = (t, f) => `${t}(${parts[t].map(f).join(', ')})`, defs = Object.keys(parts).map((t) => `${t} sPow(${t} x, ${t} y){ return ${all(t, (v) => `${v} < 0. ? ${nan} : pow(${v}, ${v.replace('x', 'y')})`)}; }\n` + ['sqrt', 'log', 'log2'].map((f) => `${t} s_${f}(${t} x){ return ${all(t, (v) => `${v} < 0. ? ${nan} : ${f}(${v})`)}; }`).join('\n')).join('\n');
  P.shaderSource = function (s, src) {
    if (!src.startsWith('#version 300 es')) return plain.call(this, s, src);
    const body = src.slice(src.indexOf('\n') + 1), at = body.search(/^\s*precision highp int;.*$/m), cut = at < 0 ? 0 : body.indexOf('\n', body.indexOf('precision highp int;')) + 1;
    window.strictShaders = (window.strictShaders ?? 0) + 1; plain.call(this, s, `#version 300 es\n${body.slice(0, cut)}${at < 0 ? 'precision highp float;\nprecision highp int;\n' : ''}${defs}\n${body.slice(cut).replace(/\bpow\s*\(/g, 'sPow(').replace(/\b(sqrt|log|log2)\s*\(/g, 's_$1(')}`);
  };
};
const want = process.argv.slice(2), names = want.length ? want : Object.keys(SUITES); for (const n of names) if (!SUITES[n]) { console.error(`No suite called ${n}. Choose from ${Object.keys(SUITES).join(', ')}.`); process.exit(2) }
const base = process.env.TEST_URL, server = base ? null : await createServer({ root: resolve(dir, '..'), logLevel: 'error', server: { port: 5199, strictPort: false, hmr: false, watch: null } }); if (server) await server.listen(); const url = base ?? server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] }), queue = [...names]; let failed = 0;
async function run(name) {
  const s = SUITES[name], t0 = Date.now(), problems = []; let result;
  if (s.node) result = await new Promise((r) => execFile(process.execPath, ['--experimental-strip-types', '--no-warnings', resolve(dir, `${name}.mjs`)], (e, a, b) => { if (e) problems.push('exit code ' + e.code); r((a + b).trim()) }));
  else {
    const p = await browser.newPage({ viewport: { width: s.size?.[0] ?? 320, height: s.size?.[1] ?? 180 } }); p.on('pageerror', (e) => problems.push('page error: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text().slice(0, 200)) });
    if (s.strict) await p.addInitScript(strictMaths);
    try { await p.goto(`${url}?${s.query}`); await p.waitForFunction(() => window.twin?.store.getState().ready, null, { timeout: 120000 }); result = await p.evaluate(readFileSync(resolve(dir, `${name}.browser.js`), 'utf8')); for (const [k, v] of flat(result)) if (v === false) problems.push(`${k} is false`); for (const [got, exp, what] of s.check?.(result) ?? []) if (got !== exp) problems.push(`${what}: ${got}, expected ${exp}`) } catch (e) { problems.push(e.message.split('\n')[0]) }
    await p.close();
  }
  if (problems.length) failed++; console.log(`${problems.length ? 'FAIL' : 'ok  '} ${name} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); if (problems.length) console.log(problems.map((x) => '     ' + x).join('\n')); if (problems.length || process.env.VERBOSE) console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 1));
}
const lane = async () => { for (let n = queue.shift(); n; n = queue.shift()) await run(n) }; await Promise.all([lane(), lane()]); await browser.close(); await server?.close(); console.log(failed ? `${failed} of ${names.length} suites failed` : `All ${names.length} suites passed`); process.exit(failed ? 1 : 0);
