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
  clock.fixed = false; out['black pixels, %'] = JSON.stringify(share); return out;
})()
