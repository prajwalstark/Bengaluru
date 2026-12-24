import { type ReactNode, useEffect, useRef, useState } from 'react';
import { earth } from '../../controllers/EarthController';
import { ALTITUDES, flight } from '../../controllers/FlightController';
import { CARS, drive } from '../../controllers/DriveController';
import { TIME_LABELS, WEATHER_LABELS } from '../../simulation/WeatherSimulation';
import { type Quality, type TimeOfDay, type Traffic, useWorld, type Weather } from '../../state/worldStore';
import { Icon } from '../UI/Icon';

function Menu<T extends string>({ icon, label, value, items, onPick }: { icon: string; label: string; value: string; items: [T, string][]; onPick: (v: T) => void }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const f = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }, k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false); addEventListener('pointerdown', f); addEventListener('keydown', k); return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', k) } }, [open]);
  return <div className="menu" ref={ref}><button aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}><Icon n={icon} s={18} /><span><small>{label}</small>{items.find((i) => i[0] === value)?.[1]}</span></button>
    {open && <ul className="glass" role="listbox" aria-label={label}>{items.map(([v, t]) => <li key={v}><button role="option" aria-selected={v === value} className={v === value ? 'on' : ''} onClick={() => { onPick(v); setOpen(false) }}>{t}</button></li>)}</ul>}</div>;
}
const Btn = ({ icon, t, on, act, children }: { icon: string; t: string; on?: boolean; act: () => void; children?: ReactNode }) => <button className={on ? 'on' : ''} aria-pressed={on} title={t} aria-label={t} onClick={act}><Icon n={icon} s={18} />{children && <span>{children}</span>}</button>;

export function BottomBar() {
  const s = useWorld(), { set, mode } = s, [speed, setSpeed] = useState(flight.speed);
  return (
    <div className="glass bottom" role="toolbar" aria-label="View and world controls">
      {mode === 'fly' && <><Menu icon="up" label="Altitude" value="" items={ALTITUDES.map((a) => [String(a.m), `${a.label}, ${a.m} m`])} onPick={(v) => flight.setAltitude(+v)} />
        <label className="slider"><small>Speed</small><input type="range" min="0" max="1" step="0.01" value={Math.log(speed / 4) / Math.log(100)} onChange={(e) => { flight.speed = 4 * Math.pow(100, +e.target.value); setSpeed(flight.speed) }} /><output>{Math.round(speed * 3.6)} km/h</output></label></>}
      {mode === 'earth' && <><Btn icon="plus" t="Zoom in" act={() => earth.zoom(0.6)} /><Btn icon="minus" t="Zoom out" act={() => earth.zoom(1.7)} />{!s.map2d && <Menu icon="eye" label="View" value="" items={[['top', 'Straight down'], ['tilt', 'Tilted'], ['street', 'Street level']]} onPick={(v) => earth.view(v)} />}<Btn icon="sat" t="Satellite imagery (Sentinel-2, 10 m)" on={s.satellite} act={() => set({ satellite: !s.satellite })}>Satellite</Btn><Btn icon="map" t="Switch between 2D map and 3D world" on={s.map2d} act={() => set({ map2d: !s.map2d })}>{s.map2d ? '3D world' : '2D map'}</Btn></>}
      {mode === 'walk' && <Btn icon="eye" t="First or third person (V)" on={s.third} act={() => set({ third: !s.third })}>{s.third ? 'Third person' : 'First person'}</Btn>}
      {mode === 'drive' && <><Menu icon="drive" label="Vehicle" value={s.car} items={CARS.map((c) => [c.id, c.label])} onPick={(v) => { set({ car: v }); drive.setCar(v) }} /><Btn icon="cockpit" t="Cockpit or chase camera (V)" on={s.cockpit} act={() => set({ cockpit: !s.cockpit })}>{s.cockpit ? 'Cockpit' : 'Chase'}</Btn><Btn icon="restart" t="Put the vehicle back on the road (R)" act={() => drive.reset()} /></>}
      <i className="sep" />
      <Menu<TimeOfDay> icon="sun" label="Time" value={s.time} items={Object.entries(TIME_LABELS) as [TimeOfDay, string][]} onPick={(v) => set({ time: v })} />
      <Menu<Weather> icon="cloud" label="Weather" value={s.weather} items={Object.entries(WEATHER_LABELS) as [Weather, string][]} onPick={(v) => set({ weather: v })} />
      <Menu<Traffic> icon="traffic" label="Traffic" value={s.traffic} items={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['rush', 'Rush hour']]} onPick={(v) => set({ traffic: v })} />
      <Menu<Quality> icon="quality" label="Quality" value={s.quality} items={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]} onPick={(v) => set({ quality: v, adaptive: false })} />
    </div>
  );
}
