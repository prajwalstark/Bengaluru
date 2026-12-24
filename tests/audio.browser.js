// listens to the actual mix: each channel alone, beside its source and away from it
(async () => {
  const t = window.twin, S = () => t.store.getState(), wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {}, A = t.cityAudio, keys = ['traffic', 'engine', 'people', 'birds', 'wind', 'rain', 'temple', 'metro'], L = (id) => t.modes.landmarkRef(id), w = t.world();
  const only = (k) => S().set({ volumes: { master: 1, ...Object.fromEntries(keys.map((q) => [q, q === k ? 1 : 0])) } }), at = (x, z, h) => { const p = t.flight.pose.pos; t.flight.enter(t.rig.pose); p.set(x, w.h(x, z) + h, z); t.rig.pose.pos.copy(p); t.rig.apply() };
  const peak = async (ms = 1500) => { let m = 0; for (const e = performance.now() + ms; performance.now() < e; ) { m = Math.max(m, A.level()); await wait(30) } return +m.toFixed(4) };
  const pair = async (k, near, far, ms) => { only(k); await near(); await wait(1500); const a = await peak(ms); await far(); await wait(1700); const b = await peak(1000); out[k] = { near: a, far: b, audible: a > 0.004, louderNear: a > b * 1.5 } };
  t.modes.setMode('fly'); S().set({ audio: true, time: 'morning', weather: 'clear', traffic: 'high' }); await wait(1200); out.running = A.ctx?.state === 'running'; if (!out.running) return out;
  const g = L('gtworld'), hi = async () => at(-2500, 3500, 900); await pair('wind', hi, async () => at(g.x, g.z + 60, 2), 1500);
  await pair('traffic', async () => { at(1048, -760, 3); await wait(2500); const v = t.trafficSim().vehicles.reduce((a, b) => (Math.hypot(a.x - 1048, a.z + 760) < Math.hypot(b.x - 1048, b.z + 760) ? a : b)); at(v.x + 3, v.z, 2) }, hi);
  await pair('people', async () => { at(L('orion').x, L('orion').z, 30); await wait(2000); const c = t.rig.pose.pos, v = t.pedSim().peds.reduce((a, b) => (Math.hypot(a.x - c.x, a.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? a : b)); at(v.x + 2, v.z, 2) }, hi, 2500);
  await pair('temple', async () => at(L('iskcon').x - 60, L('iskcon').z, 25), hi, 6500); await pair('birds', async () => at(t.modes.landmarkRef('rajajinagar').x, L('rajajinagar').z, 4), hi, 9000);
  await pair('metro', async () => { const M = t.metroSim(), l = M.lines[1], q = M.trains(l, t.clock.t + 1).map((h) => M.at(l, h + l.dir * 20)).find((p) => !p.tunnel && Math.abs(p.x) < 3000 && Math.abs(p.z) < 3800) ?? M.at(l, M.trains(l, t.clock.t)[0]); at(q.x + 8, q.z, q.y - w.h(q.x, q.z) + 3) }, hi, 2000);
  only('rain'); at(g.x, g.z + 60, 2); S().set({ weather: 'heavyRain' }); await wait(4500); const wet = await peak(); S().set({ weather: 'clear' }); await wait(6000); out.rain = { wet, dry: await peak(800), stops: (await peak(600)) < wet * 0.5 };
  only('engine'); t.modes.setMode('drive'); await wait(2500); const idle = await peak(); t.input.keys.add('KeyW'); await wait(1500); const full = await peak(); t.input.keys.add('KeyH'); await wait(300); const horn = await peak(600); t.input.keys.clear(); out.engine = { idle, full, horn, audible: idle > 0.004, revs: full > idle };
  S().set({ audio: false }); await wait(1500); out['silent when off'] = A.ctx.state === 'suspended' || A.level() < 0.001; return out;
})()
