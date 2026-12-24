import { useEffect, useRef, useState } from 'react';
import { film as play } from '../../cinematic/DroneCamera';
import { filmLength, shotAt, shotStart } from '../../cinematic/FlightPath';
import { useFilm } from '../../cinematic/filmStore';
import { drawTitles, loadTitleFonts } from '../../cinematic/Titles';
import { useWorld } from '../../state/worldStore';
import { Icon } from '../UI/Icon';
import { FlightEditor } from '../FlightEditor/FlightEditor';

const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
/** the film's titles over the live view, drawn by the code that draws them into the video */
function Titles({ lift }: { lift: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    void loadTitleFonts(); let id = 0; const draw = () => { id = requestAnimationFrame(draw); const c = ref.current, s = useFilm.getState(); if (!c || !s.film) return; const r = Math.min(devicePixelRatio, 2), w = Math.round(innerWidth * r), h = Math.round((innerHeight - lift) * r); if (c.width !== w || c.height !== h) { c.width = w; c.height = h } const x = c.getContext('2d')!; x.clearRect(0, 0, w, h); if (s.view === 'camera' && s.exporting.state !== 'running') drawTitles(x, w, h, s.film, s.t, s.playing) }; draw(); return () => cancelAnimationFrame(id);
  }, [lift]);
  return <canvas ref={ref} className={"titles" + (lift ? " up" : "")} style={{ height: `calc(100% - ${lift}px)` }} aria-hidden="true" />;
}
function Timeline() {
  const { film, t, shot, set } = useFilm(), ref = useRef<HTMLDivElement>(null), drag = useRef<{ i: number; x: number; d: number; L: number } | null>(null); if (!film) return null;
  const L = filmLength(film), seek = (x: number) => { const r = ref.current!.getBoundingClientRect(); play.seek(((x - r.left) / r.width) * L) };
  return (
    <div className="timeline" ref={ref}>
      <div className="ruler" role="slider" tabIndex={0} aria-label="Playhead" aria-valuemin={0} aria-valuemax={Math.round(L)} aria-valuenow={Math.round(t)} aria-valuetext={clock(t)} onKeyDown={(e) => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { e.stopPropagation(); play.seek(t + k * (e.shiftKey ? 5 : 0.5)) } }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seek(e.clientX) }} onPointerMove={(e) => { if (e.buttons & 1) seek(e.clientX) }}>{Array.from({ length: Math.floor(L / 10) + 1 }, (_, i) => <i key={i} style={{ left: `${((i * 10) / L) * 100}%` }}>{i * 10}s</i>)}</div>
      <div className="shots">{film.shots.map((s, i) => <div key={s.id} className={'clip' + (i === shot ? ' on' : '')} style={{ width: `${(s.duration / L) * 100}%` }}>
        <button aria-pressed={i === shot} title={`${s.name}, ${s.duration.toFixed(1)} s`} onClick={() => { set({ shot: i, point: -1 }); play.seek(shotStart(film, i)) }}><b>{i + 1}</b><span>{s.label || s.name}</span></button>
        <i className="grip" title="Drag to change the length" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { i, x: e.clientX, d: s.duration, L }; set({ shot: i }) }} onPointerMove={(e) => { const g = drag.current; if (g && g.i === i) useFilm.getState().editShot(i, { duration: Math.round(Math.min(60, Math.max(1, g.d + ((e.clientX - g.x) / ref.current!.clientWidth) * g.L)) * 10) / 10 }) }} onPointerUp={() => (drag.current = null)} /></div>)}</div>
      <i className="playhead" style={{ left: `${(t / L) * 100}%` }} />
    </div>
  );
}
export function DronePanel() {
  const { film, t, playing, rate, view, soloShot, exporting, set } = useFilm(), hideUi = useWorld((s) => s.hideUi), [idle, setIdle] = useState(false), busy = exporting.state === 'running';
  // the controls step aside while the film plays and come back with the pointer
  useEffect(() => { if (!playing) { setIdle(false); return } let id = window.setTimeout(() => setIdle(true), 2600); const wake = () => { setIdle(false); clearTimeout(id); id = window.setTimeout(() => setIdle(true), 2600) }; addEventListener('pointermove', wake); addEventListener('keydown', wake); addEventListener('focusin', wake); return () => { clearTimeout(id); removeEventListener('pointermove', wake); removeEventListener('keydown', wake); removeEventListener('focusin', wake) } }, [playing]);
  useEffect(() => { document.body.classList.toggle('cinema', idle); return () => document.body.classList.remove('cinema') }, [idle]);
  if (!film) return null; const L = filmLength(film), now = shotAt(film, t), away = idle || hideUi;
  return (
    <>
      <Titles lift={away ? 0 : 158} />
      {!hideUi && <div className={'film-ui' + (idle ? ' away' : '')} inert={idle}>
        <section className="glass dock" aria-label="Film">
          <div className="transport">
            <button className="ic" aria-label="Restart" title="Restart" disabled={busy} onClick={play.restart}><Icon n="restart" s={18} /></button>
            <button className="ic big" aria-label={playing ? 'Pause' : 'Play'} title={(playing ? 'Pause' : 'Play') + ' (Space)'} disabled={busy} onClick={play.toggle}><Icon n={playing ? 'pause' : 'play'} s={20} /></button>
            <button className="ic" aria-label="Stop" title="Stop" disabled={busy} onClick={play.stop}><Icon n="stop" s={18} /></button>
            <output>{clock(t)} <small>/ {clock(L)}</small></output><span className="now">{film.shots[now.i].name}</span>
            <label className="pick"><small>Speed</small><select value={rate} disabled={busy} onChange={(e) => set({ rate: +e.target.value })}>{[0.25, 0.5, 1, 2].map((r) => <option key={r} value={r}>{r}×</option>)}</select></label>
            <button className={'btn' + (soloShot ? ' on' : '')} aria-pressed={soloShot} disabled={busy} title="Repeat the selected shot" onClick={() => set({ soloShot: !soloShot })}>Loop shot</button>
            <div className="seg" role="group" aria-label="View"><button className={view === 'camera' ? 'on' : ''} aria-pressed={view === 'camera'} disabled={busy} onClick={() => set({ view: 'camera' })}>Camera</button><button className={view === 'edit' ? 'on' : ''} aria-pressed={view === 'edit'} disabled={busy} onClick={() => set({ view: 'edit', playing: false })}>Edit path</button></div>
          </div>
          <Timeline />
        </section>
        <FlightEditor />
      </div>}
    </>
  );
}
