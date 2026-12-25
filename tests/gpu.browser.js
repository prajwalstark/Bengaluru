// draws the city with strict GPU maths and looks for black: one NaN in the sky's light blackens every wall
(async () => {
  const t = window.twin, S = t.store.getState(), { rig, clock, engine, flight, modes } = t, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {}, gl = engine.renderer.getContext();
  const black = () => { t.film_.renderFrame(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] < 6) n++; return n / (w * h) };
  clock.fixed = true; out['strict shaders in use'] = window.strictShaders > 10;
  const look = [['golden', 'clear'], ['morning', 'clear'], ['blue', 'cloudy'], ['night', 'clear'], ['afternoon', 'heavyRain']], share = {};
  for (const quality of ['low', 'high']) for (const [time, weather] of quality === 'low' ? look : [look[0], look[3], look[4]]) {
    S.set({ quality, time, weather, adaptive: false }); t.environment.snap(); for (let i = 0; i < 3; i++) { clock.t += 0.3; t.film_.stepSystems(0.05) } await wait(50);
    const b = black(); share[`${quality} ${time} ${weather}`] = +(b * 100).toFixed(1); out[`${quality} ${time} ${weather} is not black`] = b < (time === 'night' ? 0.2 : 0.02);
  }
  // on foot under street trees, where single leaves are drawn: sunlight through them once ran into the gloss and flared into white discs
  S.set({ quality: 'high', time: 'afternoon', weather: 'clear', adaptive: false }); await t.physics.init(); t.walk.spawn = { x: 1032, z: -1469, yaw: 1.2 }; modes.setMode('walk');
  for (let k = 0; k < 2; k++) { for (let i = 0; i < 130; i++) { rig.update(1 / 60); clock.t += 1 / 60 } for (let i = 0; i < 250; i++) { engine.streaming.update(rig.pose.pos, clock.t += 0.02, true); if (engine.streaming.idle) break; await wait(10) } }
  t.environment.snap(); for (let i = 0; i < 400 && !t.film_.photosReady(); i++) await wait(25); for (let i = 0; i < 3; i++) { clock.t += 0.3; t.film_.stepSystems(0.05) }
  share.street = +(black() * 100).toFixed(1); { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); let n = 0; for (let i = 0; i < px.length; i += 4) if (Math.min(px[i], px[i + 1], px[i + 2]) > 250) n++; share.glare = +((n / (w * h)) * 100).toFixed(2) }
  // a car, a bus and a scooter right in front of the camera: lacquer, clear glass, cabins and faces with strict maths
  { const L = t.agentLayer(), T = t.trafficSim(), cam = engine.camera, keep = T.vehicles, o = cam.position, f = cam.getWorldDirection(o.clone()), base = { pitch: 0, brake: 1, signal: 1, hue: 0.31, y: o.y - 1.6 }; T.vehicles = [[1, 7, 0, 0.6], [5, 16, -5, 2.2], [4, 5, 2.2, 0.4]].map(([type, a, b, yaw]) => ({ ...base, type, yaw, x: o.x + f.x * a - f.z * b, z: o.z + f.z * a + f.x * b })); L.draw(T, cam, 2); share.vehicles = +(black() * 100).toFixed(1); out['cars seen close are clear and not black'] = share.vehicles < 2 && L.glass[1].count === 1 && L.glass[5].count === 1; T.vehicles = keep; L.draw(T, cam, 2) }
  let near = 0, leaf = null; engine.scene.traverse((o) => { if (o.material?.userData?.patch?.key === 'leafy' && o.count) { near += o.count; leaf ??= engine.renderer.properties.get(o.material).uniforms?.uLeafT } });
  out['leafy trees near the walker, with their leaf picture'] = near > 10 && leaf?.value.image.width === 1024; out['the street is not black'] = share.street < 2; out['trees do not flare in the sun'] = share.glare < 0.2;
  // the photo surfaces arrived, and contact shading does not mistake road paint for glass (it left a speckled line at eye level)
  for (let i = 0; i < 400 && !t.film_.photosReady(); i++) await wait(25); const photo = []; engine.scene.traverse((o) => { if (o.material?.userData?.patch?.photo) photo.push(o.material) }); const P = photo.length && engine.renderer.properties.get(photo[0]).uniforms;
  out['photo surfaces loaded'] = !!P && P.uPhoto.value === 1 && P.uPhC.value.image.width === 512 && P.uPhN.value.image.width === 512; out['no see-through detection in contact shading'] = t.film_.contact().configuration.transparencyAware === false;
  modes.setMode('fly'); clock.fixed = false; out['black and glaring pixels, %'] = JSON.stringify(share); return out;
})()
