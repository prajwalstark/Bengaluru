// flies every shot through the solid city and reports speed, clearance and anything the camera would pass through
(async () => {
  const t = window.twin, { compiled, useFilm, physics, engine, clock } = t, wait = (ms) => new Promise((r) => setTimeout(r, ms)), films = t.TOURS.map((q) => q[2]()), out = []; clock.fixed = true; await physics.init(); const V = engine.camera.position.constructor, w = t.world(); let total = 0, k = 0;
  const dirs = []; for (let i = 0; i < 12; i++) for (const y of [-0.5, 0, 0.5]) dirs.push(new V(Math.sin((i * Math.PI) / 6), y, Math.cos((i * Math.PI) / 6)).normalize()); dirs.push(new V(0, 1, 0), new V(0, -1, 0));
  for (const film of films) for (const s of film.shots) {
    const c = compiled(s), st = { pos: new V(), quat: engine.camera.quaternion.clone(), fov: 0, focus: 0 }, n = Math.round(s.duration * 5); let min = 99, at = 0, vmax = 0, prev = null, thru = 0, turn = 0, pq = null, lo = 1e9, hi = 0; total += film === films[0] ? s.duration : 0;
    for (let i = 0; i <= n; i++) {
      c.eval(i / n, st); const p = st.pos; for (let q = 0; q < 400; q++) { engine.streaming.update(p, k += 0.2, true); if (engine.streaming.idle) break; await wait(15) } for (let q = 0; q < 6; q++) physics.prepare(p.x, p.z); if (i === 0) await wait(5); physics.w.step(); for (const d of dirs) { const r = physics.ray(p, d, 60); if (r < min) { min = r; at = (i / n) * s.duration } }
      if (prev) { const d = p.distanceTo(prev), dir = p.clone().sub(prev).normalize(); vmax = Math.max(vmax, (d * n) / s.duration); if (d > 0.01 && physics.ray(prev, dir, d) < d) thru++; turn = Math.max(turn, (st.quat.angleTo(pq) * 57.3 * n) / s.duration) } prev = p.clone(); pq = st.quat.clone(); const a = p.y - w.h(p.x, p.z); lo = Math.min(lo, a); hi = Math.max(hi, a);
    }
    out.push(`${s.name}: ${s.duration} s, ${Math.round(c.length)} m, up to ${Math.round(vmax)} m/s, turns ${Math.round(turn)}°/s, ${lo.toFixed(0)} to ${hi.toFixed(0)} m up, nearest solid ${min.toFixed(1)} m at ${at.toFixed(1)} s, passes through ${thru}`);
  }
  clock.fixed = false; return { total, out };
})()
