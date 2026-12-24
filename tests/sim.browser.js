// runs inside the page: drives the simulations directly for several minutes of simulated time
(async () => {
  const { trafficSim, pedSim, metroSim, world } = window.twin, w = world(), T = trafficSim(), net = T.net, r = net.r, out = {};
  const focus = { x: 1230, z: -1700 }, never = () => true; window.twin.clock.fixed = true;
  let overlap = 0, pairs = 0, red = 0, passes = 0, offroad = 0, right = 0, lat = 0, turns = 0, speed = 0, samples = 0, wrongWay = 0, jump = 0; const prev = new Map();
  for (let i = 0; i < 30 * 150; i++) {
    const before = T.vehicles.map((v) => [v, v.e, v.fwd, v.turn, v.x, v.z, v.id]);
    T.update(1 / 30, focus, 'high', 1, 600, never);
    for (const [v, e, fwd, turn, x, z] of before) {
      if (!v.dead && Math.hypot(v.x - x, v.z - z) > 1.6) jump++;
      if (!turn && v.turn) { turns++; const n = fwd ? r.eB[e] : r.eA[e]; if (net.signal[n] && net.len(e) > 22) { passes++; if (T.signals.state(n, e, fwd, T.time) === 2) red++ } }
    }
    if (i % 60 === 0 && i > 900) for (const v of T.vehicles) {
      samples++; speed += v.v; if (!v.turn) { if (!net.allows(v.e, v.fwd)) wrongWay++; if (!net.oneway(v.e) && net.width(v.e) > 5) { const c = net.at(v.e, v.s, v.fwd, 0, {}); lat++; if ((v.x - c.x) * -c.dz + (v.z - c.z) * c.dx > 0.4) right++ } const c = net.at(v.e, v.s, v.fwd, 0, {}); if (Math.hypot(v.x - c.x, v.z - c.z) > net.width(v.e) / 2 + 0.3) offroad++ }
      for (const o of T.vehicles) if (o.id > v.id && o.e === v.e && o.fwd === v.fwd && o.lane === v.lane && !o.turn && !v.turn && o.type !== 4 && v.type !== 4) { pairs++; if (Math.abs(o.s - v.s) < 3) overlap++ }
    }
  }
  const moving = T.vehicles.filter((v) => v.v > 0.5).length;
  out.traffic = { vehicles: T.vehicles.length, moving, turns, redPasses: red, signalPasses: passes, wrongWay, rightSide: +(right / lat).toFixed(3), offroad, overlapRate: +(overlap / Math.max(1, pairs)).toFixed(4), meanKmh: +((speed / samples) * 3.6).toFixed(1), jump, samples };
  const P = pedSim(); let onRoad = 0, crossing = 0, n = 0, inside = 0, pj = 0;
  for (let i = 0; i < 30 * 60; i++) {
    const b = P.peds.map((p) => [p, p.x, p.z]); P.update(1 / 30, 1268, -2060, 300, 210, null); for (const [p, x, z] of b) if (Math.hypot(p.x - x, p.z - z) > 0.6) pj++;
    if (i % 60 === 0 && i > 300) for (const p of P.peds) { n++; if (p.cross) crossing++; if (w.obstacle(p.x, p.z) > 6 && p.hub < 0) inside++; if (p.e >= 0 && !p.cross) { const c = net.at(p.e, p.s, p.fwd, 0, {}); if (net.r.eCls[p.e] < 8 && Math.hypot(p.x - c.x, p.z - c.z) < net.width(p.e) / 2 - 0.4) onRoad++ } }
  }
  out.people = { count: P.peds.length, crossingShare: +(crossing / n).toFixed(3), onCarriageway: +(onRoad / n).toFixed(3), inBuildings: +(inside / n).toFixed(3), jumps: pj };
  const M = metroSim(); out.metro = M.lines.map((l) => { let still = 0, at = 0; for (let t = 0; t < 600; t += 5) for (const s of M.trains(l, t)) { const s2 = M.trains(l, t + 0.5).find((q) => Math.abs(q - s) < 15); if (s2 !== undefined && Math.abs(s2 - s) < 0.01) { still++; if (l.stops.some((q) => Math.abs(q.s - s) < 2)) at++ } } return { id: l.id, km: +(l.L / 1000).toFixed(2), dir: l.dir, stops: l.stops.map((s) => s.st.name.slice(0, 14)), stopsAtStations: at + '/' + still } });
  window.twin.clock.fixed = false; return out;
})()
