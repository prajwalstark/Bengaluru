import { useEffect, useState } from 'react';
import { filmLength, shotStart } from '../../cinematic/FlightPath';
import { useFilm } from '../../cinematic/filmStore';
import { browserCanEncode, cancelExport, exportFilm, ffmpegReady, SIZES } from '../../cinematic/VideoExporter';
import type { Quality } from '../../state/worldStore';

const span = (s: number) => (s < 60 ? `${Math.max(1, Math.round(s))} s` : s < 3600 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
export function ExportPanel() {
  const { film, shot, exporting: x, change } = useFilm(), [size, setSize] = useState<keyof typeof SIZES>('1080p'), [quality, setQuality] = useState<Quality>('high'), [range, setRange] = useState<'film' | 'shot'>('film'), [via, setVia] = useState<'ffmpeg' | 'browser' | 'none' | ''>('');
  useEffect(() => { let on = true; void (async () => { const v = (await ffmpegReady()) ? 'ffmpeg' : (await browserCanEncode(SIZES[size][0], SIZES[size][1])) ? 'browser' : 'none'; if (on) setVia(v) })(); return () => { on = false } }, [size]);
  useEffect(() => { if (x.state !== 'running') return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f) }, [x.state]);
  if (!film) return null; const [w, h] = SIZES[size], secs = range === 'film' ? filmLength(film) : film.shots[shot].duration;
  const start = () => { const a = Math.round(shotStart(film, shot) * 30); void exportFilm(film, { width: w, height: h, quality, via: via === 'browser' ? 'browser' : 'ffmpeg', ...(range === 'shot' ? { from: a, to: a + Math.round(secs * 30), name: film.shots[shot].name } : { name: `${film.name} ${size}` }) }) };
  if (x.state === 'running') return <div aria-live="polite"><p>Drawing each frame in full, so the city runs in slow motion until it finishes. Keep this tab visible.</p><div className="bar wide" role="progressbar" aria-label="Render progress" aria-valuenow={Math.round((x.frame / x.frames) * 100)}><i style={{ width: `${(x.frame / x.frames) * 100}%` }} /><span>{Math.floor((x.frame / x.frames) * 100)}%</span></div><dl><div><dt>Frame</dt><dd>{x.frame} of {x.frames}</dd></div><div><dt>Time left</dt><dd>{x.frame > 2 ? span(x.eta) : 'Measuring'}</dd></div><div><dt>Speed</dt><dd>{x.perFrame ? `${x.perFrame.toFixed(2)} s per frame` : 'Measuring'}</dd></div><div><dt>Encoder</dt><dd>{x.label}</dd></div></dl><div className="btns"><button className="btn" onClick={cancelExport}>Cancel export</button></div></div>;
  return (
    <>
      {x.state === 'done' && <div className="done" role="status"><b>Your video is ready</b><a className="btn hot" href={x.url} download={x.file}>Download MP4</a></div>}
      {x.state === 'failed' && <p className="err" role="alert">The export stopped. {x.error}</p>}{x.state === 'cancelled' && <p role="status">Export cancelled.</p>}
      <h4>Resolution</h4><div className="seg">{(Object.keys(SIZES) as (keyof typeof SIZES)[]).map((k) => <button key={k} className={k === size ? 'on' : ''} aria-pressed={k === size} onClick={() => setSize(k)}>{k === '4K' ? '4K, 3840 × 2160' : '1920 × 1080'}</button>)}</div>
      <h4>Render quality</h4><div className="seg">{(['medium', 'high', 'ultra'] as Quality[]).map((q) => <button key={q} className={q === quality ? 'on' : ''} aria-pressed={q === quality} onClick={() => setQuality(q)}>{q[0].toUpperCase() + q.slice(1)}</button>)}</div>
      <h4>Range</h4><div className="seg"><button className={range === 'film' ? 'on' : ''} aria-pressed={range === 'film'} onClick={() => setRange('film')}>Whole film</button><button className={range === 'shot' ? 'on' : ''} aria-pressed={range === 'shot'} onClick={() => setRange('shot')}>Shot {shot + 1}</button></div>
      <label className="check"><input type="checkbox" checked={film.titles} onChange={(e) => change({ ...film, titles: e.target.checked })} />Opening and closing titles</label>
      <label className="check"><input type="checkbox" checked={film.music} onChange={(e) => change({ ...film, music: e.target.checked })} />Original soundtrack</label>
      <dl><div><dt>Length</dt><dd>{secs.toFixed(1)} s, {Math.round(secs * 30)} frames</dd></div><div><dt>Format</dt><dd>MP4, H.264, 30 fps</dd></div><div><dt>Encoder</dt><dd>{via === 'ffmpeg' ? 'FFmpeg on this computer' : via === 'browser' ? 'This browser' : via === 'none' ? 'None found' : 'Checking'}</dd></div></dl>
      {via === 'none' && <p className="err">This browser has no H.264 encoder. Open the app in Chrome or Edge, or install FFmpeg and start the app with npm run dev.</p>}
      <div className="btns"><button className="btn hot" disabled={!via || via === 'none'} onClick={start}>Render video</button></div>
    </>
  );
}
