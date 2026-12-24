/**
 * An original score, synthesised sample by sample so it needs no recordings and is identical on every run.
 * The melody uses the five notes of raga Hamsadhwani (Sa Ri Ga Pa Ni) over a tanpura-style drone.
 */
export interface Scene { start: number; duration: number; alt: number; temple: boolean; train: boolean }
const SA = 146.832, STEP = [0, 2, 4, 7, 11], TAU = Math.PI * 2, BEAT = 60 / 76;
const hz = (deg: number) => { const o = Math.floor(deg / 5); return SA * 2 ** (o + STEP[deg - o * 5] / 12) };
export const rng = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
/** [beat, scale degree, loudness]; an eight-bar phrase, degree 0 is Sa and 5 is Sa an octave up */
const TUNE: [number, number, number][] = [[0, 5, 0.8], [1.5, 6, 0.55], [2, 7, 0.75], [4, 8, 0.8], [5.5, 7, 0.5], [6, 6, 0.6], [8, 7, 0.75], [9.5, 6, 0.5], [10, 5, 0.65], [12, 4, 0.7], [14, 5, 0.6], [16, 7, 0.8], [17.5, 8, 0.6], [18, 9, 0.8], [20, 10, 0.9], [22, 9, 0.6], [23, 8, 0.6], [24, 7, 0.75], [25.5, 6, 0.55], [26, 7, 0.6], [27, 6, 0.55], [28, 5, 0.8]];
/** root and upper voices of each two-bar pad */
const PADS = [[0, 3, 7], [-1, 3, 6], [-3, 2, 5], [-2, 3, 6]];

/** plucked string: a burst of noise circulating in a tuned, slightly damped delay line */
export const pluckWith = (R: () => number, sr: number) => (f: number, dur: number, bright: number, buzz = 0) => { const N = sr / f, L = Math.floor(N - 0.5), frac = N - 0.5 - L, d = new Float32Array(L + 1), o = new Float32Array(Math.ceil(dur * sr)); let lp = 0; for (let i = 0; i < d.length; i++) { lp += (R() * 2 - 1 - lp) * bright; d[i] = lp } let p = 0, prev = 0; const damp = 0.5 ** (1 / (f * dur * 0.24)); for (let i = 0; i < o.length; i++) { const a = d[p], q = (p + 1) % d.length, b = d[q], y = a + (b - a) * (1 - frac); const v = (y + prev) * 0.5 * damp; prev = y; d[p] = v; p = q; o[i] = (buzz ? y + buzz * Math.max(0, y) * Math.abs(y) * 2.2 : y) * Math.min(1, i / 60) * Math.min(1, (o.length - i) / 2000) } return o };

export function composeScore(seconds: number, scenes: Scene[], sr = 48000): [Float32Array, Float32Array] {
  const n = Math.ceil(seconds * sr), dry = [new Float32Array(n), new Float32Array(n)], wet = new Float32Array(n), R = rng(20), body = seconds - 7;
  const grow = (t: number) => 0.35 + 0.65 * Math.min(1, Math.max(0, t / Math.max(8, seconds * 0.7)));
  const put = (buf: Float32Array, t: number, pan: number, g: number, send: number) => { const s = Math.round(t * sr), l = Math.cos(((pan + 1) * Math.PI) / 4) * g, r = Math.sin(((pan + 1) * Math.PI) / 4) * g; for (let i = 0; i < buf.length && s + i < n; i++) { if (s + i < 0) continue; dry[0][s + i] += buf[i] * l; dry[1][s + i] += buf[i] * r; wet[s + i] += buf[i] * g * send } };
  const pluck = pluckWith(R, sr);
  // drone, one string at a time, each round slightly uneven
  for (let t = 0.4, k = 0; t < seconds - 5; k++) { const f = [hz(-2), hz(0), hz(0) * 1.0015, hz(-5)][k % 4]; put(pluck(f, 5, 0.32, 1), t, [-0.35, 0.1, 0.3, 0][k % 4], 0.2 * (0.7 + 0.3 * grow(t)), 0.5); t += BEAT * (k % 4 === 3 ? 1.5 : 1) + (R() - 0.5) * 0.02 }
  // melody, first alone and then doubled an octave above
  for (let bar = 0, t0 = 3.2; t0 < body; bar++, t0 += 32 * BEAT) for (const [b, d, v] of TUNE) { const t = t0 + b * BEAT + (R() - 0.5) * 0.014; if (t > body - 0.4) break; put(pluck(hz(d), 3.2, 0.62), t, -0.12, 0.42 * v, 0.55); if (t > seconds * 0.38 && v > 0.6) put(pluck(hz(d + 5), 2.2, 0.5), t + 0.012, 0.34, 0.16 * v, 0.7) }
  // pads swell under the second half
  const len = 8 * BEAT; for (let k = 0, t = 7; t < body; k++, t += len) for (const [j, d] of PADS[k % 4].entries()) { const f = hz(d), m = Math.ceil((len + 2) * sr), o = new Float32Array(m), g = 0.05 * grow(t) * (j ? 1 : 1.4); let p1 = R(), p2 = R(); for (let i = 0; i < m; i++) { const x = i / sr; p1 += (f * 1.0022) / sr; p2 += (f * 0.9978) / sr; const e = Math.min(1, x / 2.4) * Math.min(1, (m / sr - x) / 2.6); o[i] = e * (Math.sin(TAU * p1) + Math.sin(TAU * p2) + 0.32 * Math.sin(TAU * 2 * p1) + 0.12 * Math.sin(TAU * 3 * p2)) } put(o, t, (j - 1) * 0.5, g, 0.6) }
  // low hand drum from the street-level section on
  const drum = (f: number, dur: number) => { const o = new Float32Array(Math.ceil(dur * sr)); let p = 0; for (let i = 0; i < o.length; i++) { const x = i / sr; p += (f * (1 + 0.9 * Math.exp(-x * 34))) / sr; o[i] = Math.sin(TAU * p) * Math.exp(-x * (4.5 / dur)) + (R() * 2 - 1) * Math.exp(-x * 190) * 0.16 } return o };
  for (let b = 0, t = 24; t < body - 0.5; b++, t = 24 + b * BEAT * 0.5) { const h = [1, 0, 0, 0.45, 0, 0.6, 0, 0, 0.85, 0, 0.4, 0, 0, 0.6, 0.3, 0.35][b % 16]; if (h) put(drum(b % 8 === 0 ? 62 : b % 3 ? 128 : 96, b % 8 === 0 ? 0.5 : 0.22), t + (R() - 0.5) * 0.008, b % 8 === 0 ? 0 : 0.25, 0.34 * h * Math.min(1, (t - 22) / 14), 0.18) }
  // closing cadence rings out under the last title
  for (const [k, d] of [-5, 0, 3, 5, 7, 10].entries()) put(pluck(hz(d), 6.5, 0.5), body + k * 0.09, (k - 2.5) * 0.18, 0.36, 0.8);
  // city ambience follows the shots: air up high, traffic at street level, the temple bell, the train
  const level = (f: (s: Scene) => number, t: number) => { let v = 0; for (const s of scenes) { const e = Math.min((t - s.start) / 0.5 + 0.5, (s.start + s.duration - t) / 0.5 + 0.5, 1); if (e > 0) v += f(s) * e } return v };
  let a = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0, wind = 0, road = 0, rail = 0; for (let i = 0; i < n; i++) {
    const t = i / sr; if (i % 256 === 0) { wind = level((s) => Math.min(1, s.alt / 160), t); road = level((s) => Math.max(0, 1 - s.alt / 45), t); rail = level((s) => +s.train, t) }
    const w = R() * 2 - 1, w2 = R() * 2 - 1; a += (w - a) * 0.02; b1 += (w - b1) * 0.05; b2 += (b1 - b2) * 0.05; c1 += (w2 - c1) * 0.09; c2 += (c1 - c2) * 0.02; const e = Math.min(1, t / 1.5, (seconds - t) / 3), gust = 0.75 + 0.25 * Math.sin(t * 0.9) * Math.sin(t * 0.37), hum = rail * 0.012 * (Math.sin(TAU * 118 * t) + 0.6 * Math.sin(TAU * 177 * t));
    dry[0][i] += e * (a * wind * 0.16 * gust + b2 * road * 0.5 + (c1 - c2) * rail * 0.13 + hum); dry[1][i] += e * (c2 * wind * 0.2 * gust + b2 * road * 0.42 + (c1 - c2) * rail * 0.16 + hum);
  }
  for (const s of scenes) if (s.temple && s.start > 0.5) for (const q of [0.5, 2.9]) { if (q > s.duration) continue; const o = new Float32Array(sr * 4); for (const [r, g, d] of [[1, 1, 1.5], [2.01, 0.6, 1.1], [2.98, 0.42, 0.8], [4.16, 0.28, 0.5], [5.43, 0.2, 0.35]]) for (let i = 0; i < o.length; i++) o[i] += g * Math.sin((TAU * 587.3 * r * i) / sr) * Math.exp(-i / sr / d); put(o, s.start + q, 0.3, 0.055, 0.8) }
  // room: four combs and two all-passes a side
  for (const side of [0, 1]) {
    const combs = [1557, 1617, 1491, 1422].map((d) => ({ b: new Float32Array(Math.round(((d + side * 23) * sr) / 24000)), p: 0, l: 0 })), alls = [225, 556].map((d) => ({ b: new Float32Array(Math.round(((d + side * 23) * sr) / 44100)), p: 0 }));
    for (let i = 0; i < n; i++) { let y = 0; for (const c of combs) { const v = c.b[c.p]; c.l += (v - c.l) * 0.62; c.b[c.p] = wet[i] + c.l * 0.84; c.p = (c.p + 1) % c.b.length; y += v } y *= 0.25; for (const c of alls) { const v = c.b[c.p], x = y - v * 0.5; c.b[c.p] = x; y = v + x * 0.5; c.p = (c.p + 1) % c.b.length } dry[side][i] += y * 0.5 }
  }
  let peak = 1e-6; for (const d of dry) for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i])); const g = 1.25 / peak; for (const d of dry) for (let i = 0; i < n; i++) { const t = i / sr; d[i] = Math.tanh(d[i] * g) * 0.82 * Math.min(1, t / 0.3) * Math.min(1, (seconds - t) / 2.2) }
  return [dry[0], dry[1]];
}
export function wav([l, r]: [Float32Array, Float32Array], sr = 48000): ArrayBuffer {
  const b = new ArrayBuffer(44 + l.length * 4), v = new DataView(b), s = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); v.setUint32(4, 36 + l.length * 4, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, l.length * 4, true);
  for (let i = 0; i < l.length; i++) { v.setInt16(44 + i * 4, l[i] * 32767, true); v.setInt16(46 + i * 4, r[i] * 32767, true) } return b;
}
