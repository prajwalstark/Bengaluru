// walks and drives with real key state against the physics world, at a fixed step
(async () => {
  const t = window.twin, { walk, drive, rig, input, clock, engine, modes, store, physics } = t, w = t.world(), out = {}, K = input.keys, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  clock.fixed = true; const sim = t.trafficSim(), step = (n, f) => { for (let i = 0; i < n; i++) { rig.update(1 / 60); input.dx = input.dy = input.wheel = 0; clock.t += 1 / 60; f?.(i) } };
  const stream = async () => { for (let i = 0; i < 300; i++) { engine.streaming.update(engine.camera.position, clock.t += 0.2, true); if (engine.streaming.idle) break; await wait(50) } };
  await physics.init();
  // ---- walking: along the road, into a wall, jump, through the mall
  walk.spawn = { x: 1262, z: -2000, yaw: 0 }; modes.setMode('walk'); step(300); await stream(); step(60);
  const p0 = walk.pos.clone(); K.add('KeyW'); step(240); const a = walk.pos.clone(); K.add('ShiftLeft'); step(240); const b = walk.pos.clone(); K.clear(); step(30);
  out.walk = { walkSpeed: +(a.distanceTo(p0) / 4).toFixed(2), runSpeed: +(b.distanceTo(a) / 4).toFixed(2), grounded: walk.grounded, footAboveGround: +(walk.pos.y - w.h(walk.pos.x, walk.pos.z)).toFixed(2) };
  let top = 0; const y0 = walk.pos.y; K.add('Space'); step(8); K.clear(); step(70, () => (top = Math.max(top, walk.pos.y - y0))); out.walk.jump = +top.toFixed(2); out.walk.landed = walk.grounded;
  walk.teleport(1262, -2040, -Math.PI / 2); step(20); K.add('KeyW'); K.add('ShiftLeft'); step(600); K.clear(); out.walk.wallStop = +(walk.pos.x).toFixed(1) + ' (mall west wall is x=1272)';
  walk.teleport(1266, -2080.4, -Math.PI / 2); step(20); K.add('KeyW'); step(60 * 24); K.clear(); out.walk.insideMall = walk.pos.toArray().map((v) => +v.toFixed(1)); out.walk.sheltered = physics.ray(walk.pos.clone().add({ x: 0, y: 1.6, z: 0 }), new (walk.pos.constructor)(0, 1, 0), 60) < 60;
  walk.teleport(900, 2040, 0); step(5); await stream(); { const dx = 917.8 - 900, dz = 2049.4 - 2040; void dx; void dz } const e = { x: 917.8, z: 2049.4 }, n = { x: 0.78, z: 0.626 }; walk.teleport(e.x - n.x * 9, e.z - n.z * 9, Math.atan2(-n.x, -n.z)); step(20); K.add('KeyW'); step(60 * 9); K.clear(); out.walk.insideGT = walk.pos.toArray().map((v) => +v.toFixed(1)); out.walk.gtFloor = +(walk.pos.y - w.h(walk.pos.x, walk.pos.z)).toFixed(2);
  // ---- driving
  drive.spawn = { x: 1230, z: -1700 }; modes.setMode('drive'); step(400); await stream(); await wait(50); step(120);
  const d0 = drive.pos.clone(); out.drive = { rest: +(drive.pos.y - w.h(drive.pos.x, drive.pos.z)).toFixed(2), start: d0.toArray().map(Math.round) }; let vmax = 0; sim.vehicles.length = 0;
  K.add('KeyW'); step(300, () => (vmax = Math.max(vmax, drive.speed))); K.clear(); out.drive.fiveSecKmh = +(vmax * 3.6).toFixed(0); out.drive.moved = +drive.pos.distanceTo(d0).toFixed(0);
  let n0 = 0; K.add('KeyS'); while (drive.speed > 0.3 && n0 < 600) { step(1); n0++ } K.clear(); out.drive.brakeSec = +(n0 / 60).toFixed(1); K.add('KeyS'); step(120); out.drive.reverseKmh = +(drive.speed * 3.6).toFixed(0); K.clear(); step(120);
  const yaw0 = drive.yaw; K.add('KeyW'); step(60); K.add('KeyD'); step(60); K.clear(); out.drive.rightTurn = +((drive.yaw - yaw0) * 57.3).toFixed(0) + ' deg (negative = clockwise seen from above)'; drive.reset(); step(60);
  // autopilot over a real route, with traffic
  const r = modes.routeTo(modes.landmarkRef('iskcon')); out.route = { km: +(r.metres / 1000).toFixed(2), min: +(r.seconds / 60).toFixed(1), steps: r.steps.map((s) => s.text) }; modes.follow(true); let sec = 0, maxOff = 0; const near = (p) => Math.min(...r.pts.map((q) => Math.hypot(q[0] - p.x, q[2] - p.z)));
  while (drive.route?.on && sec < 420) { step(60, (i) => { if (i % 2 === 0) sim.update(1 / 30, { x: drive.pos.x, z: drive.pos.z }, 'low', 0.6, 400, () => true) }); sec++; maxOff = Math.max(maxOff, near(drive.pos)); if (sec % 8 === 0) await stream() }
  out.auto = { finished: !drive.route?.on, sec, km: +(drive.odo / 1000).toFixed(2), maxOff: +maxOff.toFixed(1), end: +Math.hypot(drive.pos.x - r.pts.at(-1)[0], drive.pos.z - r.pts.at(-1)[2]).toFixed(0), hits: drive.hits, at: drive.pos.toArray().map(Math.round) };
  clock.fixed = false; return out;
})()
