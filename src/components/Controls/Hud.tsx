import { useEffect, useRef } from 'react';
import { rig, yawPitch } from '../../controllers/CameraController';
import { drive } from '../../controllers/DriveController';
import { flight } from '../../controllers/FlightController';
import { earth } from '../../controllers/EarthController';
import { here } from '../../controllers/modes';
import { walk } from '../../controllers/WalkController';
import { formatLatLon, toLonLat } from '../../navigation/CoordinateConverter';
import { roadNet } from '../../navigation/RoadNet';
import { useWorld } from '../../state/worldStore';
import { engine } from '../../world/engine';
import { world } from '../../world/WorldData';
import { useTick } from '../UI/hud';

const CARD = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const headingDeg = () => (((-yawPitch(rig.pose.quat)[0] * 180) / Math.PI) % 360 + 360) % 360;

function Compass() {
  const h = headingDeg(), marks = []; for (let d = Math.ceil((h - 60) / 15) * 15; d <= h + 60; d += 15) { const k = ((d % 360) + 360) % 360; marks.push(<i key={d} className={k % 45 ? '' : 'c'} style={{ left: `${50 + ((d - h) / 120) * 100}%` }}>{k % 45 ? '' : CARD[k / 45]}</i>) }
  return <button className="compass" title="Face north" aria-label={`Heading ${Math.round(h)} degrees`} onClick={() => { if (rig.mode === 'earth') earth.north(); else if (rig.mode === 'fly') { flight.yaw = 0; rig.bridge(0.8) } }}>{marks}</button>;
}
function streetName() { const p = here(), n = roadNet(), h = n.nearest(p.x, p.z, (e) => !!n.name(e), 60); return h && h.d < 45 ? n.name(h.e) : '' }

export function Hud() {
  useTick(8); const { mode, chunksLoaded, chunksWanted } = useWorld(), p = mode === 'fly' || mode === 'drone' ? { x: rig.pose.pos.x, z: rig.pose.pos.z } : here(), [lon, lat] = toLonLat(p.x, p.z), street = engine.agl < 60 || mode === 'earth' ? streetName() : '';
  return <div className="hud">
    <div className="glass strip"><Compass /><div className="where"><b>{street || (engine.agl > 60 ? 'West Bengaluru' : ' ')}</b><small>{formatLatLon(lat, lon)}</small></div>
      <div className="alt"><b>{Math.round(engine.agl)} m</b><small>above ground, {Math.round(world.h(p.x, p.z) + engine.agl + (world.terrain as unknown as { base: number }).base)} m elevation</small></div></div>
    {chunksWanted > chunksLoaded && <div className="load" role="status"><i style={{ width: `${(chunksLoaded / Math.max(1, chunksWanted)) * 100}%` }} /><span>Loading city {Math.round((chunksLoaded / Math.max(1, chunksWanted)) * 100)}%</span></div>}
  </div>;
}
export function DriveHud() {
  useTick(15); const v = Math.abs(drive.speed) * 3.6, a = 135 + Math.min(1, v / 140) * 270, r = 62, pt = (d: number) => `${80 + r * Math.cos((d * Math.PI) / 180)},${80 + r * Math.sin((d * Math.PI) / 180)}`;
  return <div className="glass dash" aria-label="Instruments"><svg viewBox="0 0 160 138" width="160" height="138"><path className="tr" d={`M${pt(135)} A${r} ${r} 0 1 1 ${pt(405)}`} /><path className="va" d={`M${pt(135)} A${r} ${r} 0 ${a - 135 > 180 ? 1 : 0} 1 ${pt(a)}`} /><text x="80" y="86" className="n">{Math.round(v)}</text><text x="80" y="104" className="u">km/h</text></svg>
    <dl><div><dt>Gear</dt><dd>{drive.reverse ? 'R' : v < 1 ? 'N' : drive.gear}</dd></div><div><dt>RPM</dt><dd>{Math.round(drive.rpm / 50) * 50}</dd></div><div><dt>Trip</dt><dd>{(drive.odo / 1000).toFixed(2)} km</dd></div></dl></div>;
}
export function MiniMap() {
  const ref = useRef<HTMLCanvasElement>(null), mode = useWorld((s) => s.mode);
  useEffect(() => {
    const c = ref.current!, g = c.getContext('2d')!, net = roadNet(), S = 340, draw = () => {
      const car = rig.mode === 'drive', p = car ? drive.pos : walk.pos, R = car ? 260 : 130, k = S / 2 / R, yaw = car ? drive.yaw + Math.PI : walk.yaw; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S); g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, 7); g.clip(); g.fillStyle = 'rgba(12,16,22,.78)'; g.fillRect(0, 0, S, S); g.translate(S / 2, S * 0.6); g.rotate(yaw); g.scale(k, k); g.translate(-p.x, -p.z); g.lineCap = g.lineJoin = 'round'; const r = net.r;
      for (const e of net.edgesNear(p.x, p.z, R * 1.5)) { if (r.eFlags[e] & 16) continue; const cl = r.eCls[e]; g.strokeStyle = cl <= 3 ? '#8d98a6' : cl <= 7 ? '#56606c' : '#3a424c'; g.lineWidth = Math.max(1.2 / k, net.width(e)); g.beginPath(); for (let i = r.eStart[e]; i < r.eStart[e + 1]; i++) g[i === r.eStart[e] ? 'moveTo' : 'lineTo'](r.pPos[i * 2], r.pPos[i * 2 + 1]); g.stroke() }
      const rt = useWorld.getState().route; if (rt) { g.strokeStyle = '#4db3ff'; g.lineWidth = 5 / k; g.beginPath(); rt.pts.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](q[0], q[2])); g.stroke() } g.restore(); g.fillStyle = '#e9b44c'; g.beginPath(); g.moveTo(S / 2, S * 0.6 - 16); g.lineTo(S / 2 + 11, S * 0.6 + 12); g.lineTo(S / 2, S * 0.6 + 6); g.lineTo(S / 2 - 11, S * 0.6 + 12); g.fill();
    }; draw(); const i = setInterval(draw, 120); return () => clearInterval(i);
  }, [mode]);
  return <canvas ref={ref} className="mini" width="340" height="340" aria-label="Minimap" />;
}
/** landmark names pinned to the world; hidden behind buildings and while filming */
export function Labels() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { let id = 0; const el = ref.current!; void import('../../world/labels').then((m) => { const run = () => { m.updateLabels(el); id = requestAnimationFrame(run) }; run() }); return () => cancelAnimationFrame(id) }, []);
  return <div ref={ref} className="labels" aria-hidden="true" />;
}
export const HINTS: Record<string, string> = { walk: 'WASD to walk, Shift to run, Space to jump, drag to look, V for view', drive: 'WASD or arrows to drive, Space handbrake, H horn, V camera, R reset', fly: 'WASD to fly, drag to look, E/Q up and down, Shift faster, wheel sets speed', earth: 'Drag to move, wheel to zoom, right-drag to tilt and turn', drone: 'Space plays or pauses. Drag markers in the scene to reshape a path.' };
