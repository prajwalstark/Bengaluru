// switches between modes at awkward moments and looks for camera jumps or trips through buildings
(async () => {
  const t = window.twin, { rig, clock, engine, modes, physics, walk, drive } = t, w = t.world(), wait = (ms) => new Promise((r) => setTimeout(r, ms)); clock.fixed = true; await physics.init();
  const stream = async () => { for (let i = 0; i < 300; i++) { engine.streaming.update(rig.pose.pos, clock.t += 0.02, true); if (engine.streaming.idle) break; await wait(15) } }; walk.spawn = { x: 1262, z: -2000, yaw: 0 }; await stream();
  const res = [], seq = [['walk', 200], ['fly', 200], ['drive', 260], ['walk', 40], ['earth', 260], ['walk', 260], ['drive', 20], ['fly', 30], ['earth', 200], ['drive', 260], ['earth', 15], ['fly', 200]];
  for (const [m, frames] of seq) {
    const from = rig.mode; modes.setMode(m); let step = 0, prev = rig.pose.pos.clone(), pq = rig.pose.quat.clone(), acc = 0, pv = null, turn = 0, inside = 0, under = 9;
    for (let i = 0; i < frames; i++) {
      rig.update(1 / 60); clock.t += 1 / 60; if (i === 5) { await stream(); await wait(5) } const p = rig.pose.pos, v = p.clone().sub(prev); step = Math.max(step, v.length()); if (pv) acc = Math.max(acc, v.distanceTo(pv)); pv = v; prev = p.clone(); turn = Math.max(turn, (rig.pose.quat.angleTo(pq) * 180) / Math.PI); pq = rig.pose.quat.clone();
      under = Math.min(under, p.y - w.h(p.x, p.z)); if (i % 3 === 0 && physics.ok) { const up = physics.ray(p.clone(), new (p.constructor)(0, 1, 0), 80), h = w.obstacle(p.x, p.z); if (h > 6 && p.y - w.h(p.x, p.z) < h - 2 && up < 80) inside++ }
    }
    res.push(`${from}→${m} ${frames}f: fastest ${step.toFixed(1)} m/frame, change ${acc.toFixed(2)} m, turn ${turn.toFixed(1)}°, lowest ${under.toFixed(1)} m, frames in a building ${inside}`);
  }
  clock.fixed = false; return res;
})()
