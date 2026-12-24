// pavement items: clear of exact building outlines, roads, flyovers with their ramps, and walkers, solid to the player; shop signs drawn with the Kannada font
(async () => {
  const t = window.twin, out = {}, nap = (ms) => new Promise((r) => setTimeout(r, ms)), S = 400; t.clock.fixed = true;
  const until = async (f, n = 400) => { for (let i = 0; i < n; i++) { if (f()) return true; await nap(50) } return false };
  const inRing = (r, x, z) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c };
  const P = t.pedSim(), net = t.roadNet(); let items = 0, inside = 0, onRoad = 0, overlap = 0, samples = 0, hit = 0; const kinds = new Set(), where = [];
  for (const id of ['rajajinagar', 'vijayanagar-market', 'orion', 'gtworld', 'flyover']) {
    const l = id === 'flyover' ? { x: 700, z: 670 } : t.modes.landmarkRef(id); const eye = t.engine.camera.position.clone().set(l.x, t.world().h(l.x, l.z) + 20, l.z); const near = () => [...t.engine.streaming.chunks.values()].filter((c) => Math.abs(c.x - l.x) < 420 && Math.abs(c.z - l.z) < 420);
    out[id + ' loaded'] = await until(() => { t.engine.streaming.update(eye, performance.now() / 1000, true); return near().length >= 4 && t.engine.streaming.chunks.has(`${Math.floor(l.x / S)}_${Math.floor(l.z / S)}`) && near().every((c) => c.data) && t.engine.streaming.idle });
    const rings = near().flatMap((c) => { const m = c.data.meta, x0 = c.x - S / 2, z0 = c.z - S / 2; return Array.from(m.type, (_, i) => { const r = []; for (let k = m.ringV[m.ring[i]]; k < m.ringV[m.ring[i] + 1]; k++) r.push([x0 + m.pos[k * 2] / 50, z0 + m.pos[k * 2 + 1] / 50]); return { r, x0: Math.min(...r.map((q) => q[0])), x1: Math.max(...r.map((q) => q[0])), z0: Math.min(...r.map((q) => q[1])), z1: Math.max(...r.map((q) => q[1])) } }) });
    const all = near().flatMap((c) => t.propsOf(c)), grid = new Map(); let here = 0;
    for (const p of all) {
      items++; here++; kinds.add(p.kind); const [a, d] = t.PROP_SOLID[p.kind], c = Math.cos(p.yaw), s = Math.sin(p.yaw), pts = [[0, 0], [a, d], [-a, d], [a, -d], [-a, -d]].map(([i, j]) => [p.x + i * c + j * s, p.z - i * s + j * c]);
      if (pts.some(([x, z]) => rings.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && inRing(b.r, x, z)))) { inside++; if (where.length < 5) where.push([Math.round(p.x), Math.round(p.z), p.kind]) } if (pts.some(([x, z]) => net.kerbDistance(x, z, 99) < 0)) onRoad++;
      const k = Math.floor(p.x / 6) * 10000 + Math.floor(p.z / 6); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get(k + i * 10000 + j) ?? []) if (Math.hypot(q.x - p.x, q.z - p.z) < 0.5) overlap++; (grid.get(k) ?? grid.set(k, []).get(k)).push(p);
    }
    out[id + ' items'] = here;
    P.reset(11); for (let i = 0; i < 900; i++) { P.update(1 / 20, l.x, l.z, 260, 240, null); if (i < 200 || i % 60) continue; for (const q of P.peds) { samples++; const k = Math.floor(q.x / 6) * 10000 + Math.floor(q.z / 6); let in1 = false; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of grid.get(k + a * 10000 + b) ?? []) { const c = Math.cos(p.yaw), s = Math.sin(p.yaw), x = q.x - p.x, z = q.z - p.z, [w, d] = t.PROP_SOLID[p.kind]; if (Math.abs(x * c - z * s) < w && Math.abs(x * s + z * c) < d) in1 = true } if (in1) hit++ } }
  }
  Object.assign(out, { items, kinds: kinds.size, inside, where, onRoad, overlap, walkers: samples, throughItems: hit });
  out['every kind is used'] = kinds.size === 9; out['none in a building'] = inside === 0; out['none on a road'] = onRoad === 0; out['none on top of another'] = overlap === 0; out['people walk round them'] = hit / samples < 0.004;
  // solid: a ray at knee height towards a planter or car stops at it
  await t.physics.init(); const l = t.modes.landmarkRef('gtworld'); await until(() => t.physics.prepare(l.x, l.z)); t.physics.w.step(); const c = t.engine.streaming.chunks.get(`${Math.floor(l.x / S)}_${Math.floor(l.z / S)}`), V = t.engine.camera.position.constructor, p = t.propsOf(c).find((q) => q.kind === 1 || q.kind === 8);
  if (p) { const d = t.physics.ray(new V(p.x, p.y + 6, p.z), new V(0, -1, 0), 10); out['items are solid'] = d > 4 && d < 5.7 } else out['items are solid'] = false;
  // lettering: the sheet has been drawn and is not one flat colour
  const k = t.shopCanvas(), px = k.getContext('2d').getImageData(130, 10, 350, 60).data, seen = new Set(); for (let i = 0; i < px.length; i += 4) seen.add((px[i] >> 5) * 64 + (px[i + 1] >> 5) * 8 + (px[i + 2] >> 5)); out['signs are drawn'] = seen.size > 4; out['Kannada font loaded'] = document.fonts.check('700 40px "Anek Kannada Variable"', 'ಬೆಂಗಳೂರು');
  return out;
})()
