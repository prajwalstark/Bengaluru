// the score's strings must be in tune and must die away, and the mix must be free of clipping and gaps
import { composeScore, pluckWith, rng } from '../src/audio/Score.ts';
const sr = 48000, bad = []; let worst = 0;
for (const f of [73.4, 110, 146.8, 220, 293.7, 440, 587.3, 880]) {
  const x = pluckWith(rng(3), sr)(f, 3, 0.5), a = 12000, N = 16384, pow = (q) => { let c = 0, s = 0; for (let i = 0; i < N; i++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N), p = (2 * Math.PI * q * i) / sr; c += x[a + i] * w * Math.cos(p); s += x[a + i] * w * Math.sin(p) } return c * c + s * s };
  let best = 0, at = 0; for (let ct = -60; ct <= 60; ct += 1) { const v = pow(f * 2 ** (ct / 1200)); if (v > best) { best = v; at = ct } } worst = Math.max(worst, Math.abs(at)); if (Math.abs(at) > 8) bad.push(`${f} Hz string is ${at} cents out`);
  const e = (s) => { let v = 0; for (let i = 0; i < 4800; i++) v += x[s + i] ** 2; return v }; if (e(100000) > e(4800) * 0.5) bad.push(`${f} Hz string does not decay`);
}
const [l, r] = composeScore(20, [{ start: 0, duration: 20, alt: 100, temple: true, train: false }]); let peak = 0, nan = 0, gap = 0, run = 0; for (let i = 0; i < l.length; i++) { const v = Math.max(Math.abs(l[i]), Math.abs(r[i])); if (!(v >= 0)) nan++; peak = Math.max(peak, v); run = v < 1e-4 && i > sr && i < l.length - sr * 2 ? run + 1 : 0; gap = Math.max(gap, run) }
if (nan) bad.push(`${nan} invalid samples`); if (peak > 0.99) bad.push(`peak ${peak}`); if (gap > sr / 2) bad.push(`silent for ${gap / sr} s`);
console.log(`strings within ${worst} cents, peak ${peak.toFixed(2)}, longest silence ${(gap / sr).toFixed(3)} s`); if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
