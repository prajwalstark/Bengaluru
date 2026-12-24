import { type ReactNode, useRef, useState } from 'react';
import { buildMove, makeShot, MOVES } from '../../cinematic/CameraAnimations';
import { EASES, type Focus, type Join, type Look, type MoveKind, type Shot } from '../../cinematic/FlightPath';
import { TOURS } from '../../cinematic/Storyboard';
import { useFilm } from '../../cinematic/filmStore';
import { rig } from '../../controllers/CameraController';
import { landmarkRefs } from '../../controllers/modes';
import { TIME_LABELS, WEATHER_LABELS } from '../../simulation/WeatherSimulation';
import { useWorld } from '../../state/worldStore';
import { world } from '../../world/WorldData';
import * as THREE from 'three';
import { Icon } from '../UI/Icon';
import { ExportPanel } from './ExportPanel';

const Range = ({ label, v, min, max, step = 1, unit = '', on }: { label: string; v: number; min: number; max: number; step?: number; unit?: string; on: (n: number) => void }) => <label className="slider wide"><small>{label}</small><input type="range" min={min} max={max} step={step} value={v} onChange={(e) => on(+e.target.value)} /><output>{step < 1 ? v.toFixed(1) : Math.round(v)}{unit}</output></label>;
const Pick = ({ label, v, items, on }: { label: string; v: string; items: [string, string][]; on: (v: string) => void }) => <label className="pick line"><small>{label}</small><select value={v} onChange={(e) => on(e.target.value)}>{items.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>;
const Ic = ({ n, t, act, off }: { n: string; t: string; act: () => void; off?: boolean }) => <button className="ic" aria-label={t} title={t} disabled={off} onClick={act}><Icon n={n} s={17} /></button>;
const Group = ({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) => <details open={open}><summary>{title}</summary>{children}</details>;
const middle = (s: Shot) => { const w = s.waypoints, alt = w.reduce((a, p) => a + p.alt, 0) / w.length, d = w.reduce((a, p) => a + Math.hypot(p.x - s.focus.x, p.z - s.focus.z), 0) / w.length, heading = (Math.atan2(w[0].x - s.focus.x, s.focus.z - w[0].z) * 180) / Math.PI; return { alt, d, heading: (heading + 360) % 360 } };

function ShotEditor() {
  const f = useFilm(), { film, shot: i, point, editShot } = f, [adding, setAdding] = useState(false); if (!film) return null; const s = film.shots[i], places = landmarkRefs(), put = (p: Partial<Shot>) => editShot(i, p), m = middle(s);
  const near = places.find((l) => Math.hypot(l.x - s.focus.x, l.z - s.focus.z) < 45), w = point >= 0 ? s.waypoints[point] : null;
  const remake = (kind: MoveKind, o: { focus?: Focus; radius?: number; alt?: number; heading?: number } = {}) => { const focus = o.focus ?? s.focus, radius = o.radius ?? s.radius; put({ move: kind, focus, radius, cue: undefined, ...buildMove(kind, focus, radius, o.alt ?? THREE.MathUtils.clamp(m.alt, 12, 400), o.heading ?? m.heading) }); f.set({ point: -1 }) };
  const refocus = (id: string) => { const l = places.find((q) => q.landmark === id); if (!l) return; const focus = { x: l.x, z: l.z, h: 15 }; if (s.move !== 'custom') remake(s.move, { focus }); else put({ focus, look: 'target' }) };
  const add = (kind: MoveKind) => { const c = rig.pose.pos, l = places.reduce((a, b) => (Math.hypot(a.x - c.x, a.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? a : b)); f.addShot(kind, makeShot(kind, near ? s.focus : { x: l.x, z: l.z, h: 15 }, { time: s.time, weather: s.weather, traffic: s.traffic })); setAdding(false) };
  /** put the selected waypoint where the viewer is now */
  const here = () => { const p = rig.pose.pos, d = new THREE.Vector3(0, 0, -1).applyQuaternion(rig.pose.quat); const v = { x: p.x, z: p.z, alt: Math.max(1.5, p.y - world.h(p.x, p.z)), heading: (Math.atan2(d.x, -d.z) * 180) / Math.PI, pitch: (Math.asin(d.y) * 180) / Math.PI }; if (w) f.editPoint(i, point, v); else f.addPoint(i, s.waypoints.length - 1, v) };
  return (
    <>
      <div className="tools"><Ic n="undo" t="Undo" off={!f.past.length} act={f.undo} /><Ic n="left" t="Move shot earlier" off={i === 0} act={() => f.moveShot(i, -1)} /><Ic n="go" t="Move shot later" off={i === film.shots.length - 1} act={() => f.moveShot(i, 1)} /><Ic n="copy" t="Duplicate shot" act={() => f.copyShot(i)} /><Ic n="trash" t="Delete shot" off={film.shots.length < 2} act={() => f.removeShot(i)} /><button className="btn" aria-expanded={adding} onClick={() => setAdding(!adding)}><Icon n="plus" s={16} />Add shot</button></div>
      {adding && <ul className="moves">{MOVES.map(([k, t, d]) => <li key={k}><button className="row" onClick={() => add(k)}><b>{t}</b><small>{d}</small></button></li>)}</ul>}
      <label className="field"><input value={s.name} maxLength={60} aria-label="Shot name" onChange={(e) => put({ name: e.target.value })} /></label>
      <Group title="Move" open>
        <Pick label="Camera move" v={s.move} items={[...MOVES.map(([k, t]) => [k, t] as [string, string]), ...(s.move === 'custom' ? [['custom', 'Custom path'] as [string, string]] : [])]} on={(v) => v !== 'custom' && remake(v as MoveKind)} />
        <Pick label="Subject" v={near?.landmark ?? ''} items={[...(near ? [] : [['', 'Point on the map'] as [string, string]]), ...places.map((l) => [l.landmark!, l.name] as [string, string])]} on={refocus} />
        <Range label="Length" v={s.duration} min={1} max={30} step={0.5} unit=" s" on={(duration) => put({ duration })} />
        {s.move !== 'custom' && <><Range label={s.move === 'orbit' ? 'Orbit radius' : 'Distance'} v={s.radius} min={40} max={900} step={10} unit=" m" on={(radius) => remake(s.move, { radius })} /><Range label="Start side" v={Math.round(m.heading)} min={0} max={359} unit="°" on={(heading) => remake(s.move, { heading })} /></>}
        <Range label="Altitude" v={Math.round(m.alt)} min={2} max={600} unit=" m" on={(a) => put({ waypoints: s.waypoints.map((p) => ({ ...p, alt: Math.max(1.5, p.alt * (a / Math.max(1, m.alt))) })) })} />
        <Pick label="Easing" v={s.ease} items={EASES} on={(ease) => put({ ease })} />
      </Group>
      <Group title={`Waypoints, ${s.waypoints.length}`} open={f.view === 'edit'}>
        <div className="points" role="group" aria-label="Waypoints">{s.waypoints.map((_, j) => <button key={j} className={j === point ? 'on' : ''} aria-pressed={j === point} aria-label={`Waypoint ${j + 1}`} onClick={() => f.set({ point: j === point ? -1 : j })}>{j + 1}</button>)}</div>
        {w && <><Range label="Altitude" v={w.alt} min={1.5} max={800} step={0.5} unit=" m" on={(alt) => f.editPoint(i, point, { alt })} /><Range label="Speed here" v={w.speed} min={0.2} max={4} step={0.1} unit="×" on={(speed) => f.editPoint(i, point, { speed })} /><Range label="Field of view" v={w.fov} min={14} max={100} unit="°" on={(fov) => f.editPoint(i, point, { fov })} />
          {s.look === 'free' && <><Range label="Direction" v={((w.heading % 360) + 360) % 360} min={0} max={359} unit="°" on={(heading) => f.editPoint(i, point, { heading })} /><Range label="Angle" v={w.pitch} min={-90} max={60} unit="°" on={(pitch) => f.editPoint(i, point, { pitch })} /></>}</>}
        <div className="btns"><button className="btn" onClick={() => f.addPoint(i, w ? point : s.waypoints.length - 1)}>Add after {w ? point + 1 : 'last'}</button><button className="btn" disabled={!w || s.waypoints.length < 3} onClick={() => f.removePoint(i, point)}>Delete</button>{f.view === 'edit' && <button className="btn" onClick={here}>{w ? 'Move to my view' : 'Add at my view'}</button>}</div>
        <small>{f.view === 'edit' ? 'Drag a marker to move it, with Shift for height. Alt-click the ground to add one.' : 'Choose Edit path to drag the markers in the city.'}</small>
      </Group>
      <Group title="Camera">
        <Pick label="Look" v={s.look} items={[['target', 'At the subject'], ['path', 'Along the path'], ['free', 'Set at each waypoint']]} on={(v) => put({ look: v as Look })} />
        {s.look === 'target' && <Range label="Aim height" v={s.focus.h} min={0} max={160} unit=" m" on={(h) => put({ focus: { ...s.focus, h } })} />}{s.look === 'path' && <Range label="Tilt" v={s.tilt} min={-60} max={30} unit="°" on={(tilt) => put({ tilt })} />}
        <Range label="Blur beyond focus" v={s.dof} min={0} max={1} step={0.1} on={(dof) => put({ dof })} /><Pick label="Starts with" v={s.join} items={[['cut', 'A cut'], ['fade', 'A fade'], ['glide', 'A glide from the last shot']]} on={(v) => put({ join: v as Join })} />
      </Group>
      <Group title="Scene and caption">
        <Pick label="Time" v={s.time} items={Object.entries(TIME_LABELS)} on={(v) => put({ time: v as Shot['time'] })} /><Pick label="Weather" v={s.weather} items={Object.entries(WEATHER_LABELS)} on={(v) => put({ weather: v as Shot['weather'] })} /><Pick label="Traffic" v={s.traffic} items={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['rush', 'Rush hour']]} on={(v) => put({ traffic: v as Shot['traffic'] })} />
        <label className="field"><input value={s.label} maxLength={60} placeholder="Caption" aria-label="Caption" onChange={(e) => put({ label: e.target.value })} /></label><label className="field"><input value={s.sub} maxLength={80} placeholder="Second line" aria-label="Second caption line" onChange={(e) => put({ sub: e.target.value })} /></label>
      </Group>
    </>
  );
}
export function FlightEditor() {
  const { film, panel, exporting, set, load, reset } = useFilm(), file = useRef<HTMLInputElement>(null), [shut, setShut] = useState(innerWidth < 900); if (!film) return null; const busy = exporting.state === 'running';
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(film, null, 1)], { type: 'application/json' })); a.download = `${film.name.replace(/[^\w-]+/g, '-').toLowerCase()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000) };
  const open = async (f?: File) => { if (!f) return; try { load(await f.text()); useWorld.getState().set({ hint: `Loaded ${f.name}` }) } catch (e) { useWorld.getState().set({ hint: `That file did not load: ${e instanceof SyntaxError ? 'it is not valid JSON' : (e as Error).message}.` }) } };
  if (shut && !busy) return <button className="glass reopen" onClick={() => setShut(false)}><Icon n="settings" s={18} />Edit film</button>;
  return (
    <section className="glass panel right editor" aria-label="Flight editor">
      <header><div className="seg tabs" role="tablist"><button role="tab" aria-selected={panel === 'shot'} disabled={busy} className={panel === 'shot' ? 'on' : ''} onClick={() => set({ panel: 'shot' })}>Shot</button><button role="tab" aria-selected={panel === 'export'} className={panel === 'export' ? 'on' : ''} onClick={() => set({ panel: 'export' })}>Export</button></div>{!busy && <Ic n="close" t="Close editor" act={() => setShut(true)} />}</header>
      {panel === 'export' || busy ? <ExportPanel /> : <><ShotEditor /><div className="btns files"><button className="btn" onClick={save}><Icon n="save" s={16} />Save path</button><button className="btn" onClick={() => file.current?.click()}><Icon n="upload" s={16} />Load path</button><label className="pick line"><small>Start from</small><select value="" onChange={(e) => { const t = TOURS.find((q) => q[0] === e.target.value); if (t) reset(t[2]()) }}><option value="">Choose a route</option>{TOURS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label><input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} /></div></>}
    </section>
  );
}
