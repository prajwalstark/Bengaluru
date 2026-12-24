// travels the corridor on the route follower at a fixed step. ?go=drive or ?go=walk
(async () => {
  const t = window.twin, { walk, drive, rig, clock, engine, modes, physics, store } = t, wait = (ms) => new Promise((r) => setTimeout(r, ms)), mode = new URLSearchParams(location.search).get('go') ?? 'drive', me = mode === 'drive' ? drive : walk, o = modes.landmarkRef('orion');
  clock.fixed = true; const sim = t.trafficSim(), t0 = performance.now(); let n = 0;
  const step = (k) => { for (let i = 0; i < k; i++) { rig.update(1 / 60); clock.t += 1 / 60; if (n++ % 2 === 0) sim.update(1 / 30, { x: me.pos.x, z: me.pos.z }, 'low', mode === 'drive' ? 0.6 : 0.25, mode === 'drive' ? 400 : 200, () => true) } };
  const stream = async () => { for (let i = 0; i < 300; i++) { engine.streaming.update(engine.camera.position, clock.t += 0.02, true); if (engine.streaming.idle) break; await wait(15) } };
  await physics.init(); if (mode === 'drive') drive.spawn = { x: o.x, z: o.z }; else walk.spawn = { x: 1262, z: -2000, yaw: 0 }; modes.setMode(mode); step(300); await stream(); await wait(30); step(60);
  store.getState().set({ traffic: 'low' }); const r = modes.routeTo(modes.landmarkRef('gtworld')); modes.follow(true); if (mode === 'walk') t.input.keys.add('ShiftLeft'); let resets = 0; if (mode === 'drive') { const f = drive.reset.bind(drive); drive.reset = () => { resets++; f() } }
  const off = () => Math.min(...r.pts.map((q) => Math.hypot(q[0] - me.pos.x, q[2] - me.pos.z))), on = () => (mode === 'drive' ? drive.route?.on : !!walk.auto); let sec = 0, maxOff = 0, dist = 0, last = me.pos.clone(), minFloor = 9, camGap = 0;
  while (on() && performance.now() - t0 < 80000) { step(60); sec++; dist += me.pos.distanceTo(last); last = me.pos.clone(); if (sec % 3 === 0) { maxOff = Math.max(maxOff, off()); minFloor = Math.min(minFloor, me.pos.y - t.world().h(me.pos.x, me.pos.z)); camGap = Math.max(camGap, rig.pose.pos.distanceTo(me.pos)) } if (sec % (mode === 'drive' ? 6 : 25) === 0) await stream() }
  const e = r.pts.at(-1); clock.fixed = false;
  return { mode, routeKm: +(r.metres / 1000).toFixed(2), travelledKm: +(dist / 1000).toFixed(2), simMinutes: +(sec / 60).toFixed(1), eta: +(r.seconds / 60).toFixed(1), arrived: !on(), metresFromEnd: Math.round(Math.hypot(me.pos.x - e[0], me.pos.z - e[2])), maxOffRoute: +maxOff.toFixed(1), lowestBelowGround: +minFloor.toFixed(2), cameraMaxGap: +camGap.toFixed(1), hits: drive.hits, resets };
})()
