import { Component, lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
import { BottomBar } from './components/Controls/BottomBar';
import { DriveHud, HINTS, Hud, Labels, MiniMap } from './components/Controls/Hud';
import { Touch } from './components/Controls/Touch';
import { InfoPanel } from './components/LandmarkInfo/InfoPanel';
import { JobCard, PlayPanel } from './components/Play/PlayPanel';
import { RoutePanel } from './components/Navigation/RoutePanel';
import { SearchPanel } from './components/Navigation/SearchPanel';
import { Settings } from './components/UI/Settings';
import { MODES, Toolbar } from './components/UI/Toolbar';
import { film } from './cinematic/DroneCamera';
import { useGame } from './game/Jobs';
import { useFilm } from './cinematic/filmStore';
import { DronePanel } from './components/DronePanel/DronePanel';
import { drive } from './controllers/DriveController';
import { pressHandlers } from './controllers/input';
import { setMode } from './controllers/modes';
import { CityScene } from './world/CityScene';
import { useWorld } from './state/worldStore';
import { loadPeople, loadVehicles } from './world/agents/models';
import { loadWorld } from './world/WorldData';
const MapView = lazy(() => import('./components/Navigation/MapView'));

/** a failed map download must not take the 3D world down with it */
class MapGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(e: unknown) { console.error('2D map', e); useWorld.getState().set({ map2d: false, hint: 'The 2D map did not load. Reload the page to try again.' }) }
  render() { return this.state.failed ? null : this.props.children }
}
function useShortcuts() {
  useEffect(() => {
    const h = (c: string, e: KeyboardEvent) => {
      const s = useWorld.getState(); if (s.mode === 'drone' && useFilm.getState().exporting.state !== 'running') { if (c === 'Space') film.toggle(); if (c === 'KeyE') useFilm.getState().set({ view: useFilm.getState().view === 'edit' ? 'camera' : 'edit', playing: false }) }
      const m = MODES.find((x) => c === `Digit${x.key}`); if (m) setMode(m.id);
      if (c === 'KeyV') { if (s.mode === 'walk') s.set({ third: !s.third }); if (s.mode === 'drive') s.set({ cockpit: !s.cockpit }) }
      if (c === 'KeyR' && s.mode === 'drive') drive.reset(); if (c === 'KeyL') s.set({ labels: !s.labels }); if (c === 'KeyG' && s.mode !== 'drone') s.set({ panel: s.panel === 'play' ? 'none' : 'play' }); if (c === 'KeyU') s.set({ hideUi: !s.hideUi }); if (c === 'Slash') { e.preventDefault(); s.set({ panel: 'search' }) } if (c === 'Escape') s.set({ panel: 'none' });
    }; pressHandlers.add(h); return () => { pressHandlers.delete(h) };
  }, []);
}
function Hint() {
  const { mode, hint, set } = useWorld(), [show, setShow] = useState(true); useEffect(() => { setShow(true); const t = setTimeout(() => setShow(false), 9000); return () => clearTimeout(t) }, [mode]);
  useEffect(() => { if (!hint) return; const t = setTimeout(() => set({ hint: '' }), 6000); return () => clearTimeout(t) }, [hint, set]);
  return hint || show ? <p className="hint" role="status">{hint || HINTS[mode]}</p> : null;
}
export function App() {
  const [loaded, setLoaded] = useState(false), [error, setError] = useState(''), { ready, loadLabel, loadProgress, panel, mode, map2d, hideUi } = useWorld(), busy = useFilm((s) => s.exporting.state === 'running'), tour = mode === 'drone', playing = useGame((s) => !!(s.job || s.result)); useShortcuts();
  useEffect(() => { void document.fonts?.load('500 16px "Anek Latin Variable"'); Promise.all([loadWorld((l, f) => useWorld.getState().set({ loadLabel: l, loadProgress: f })), loadVehicles().catch((e) => console.warn('simple cars in use:', e)), loadPeople()]).then(() => setLoaded(true), (e) => { console.error(e); setError('The city data did not load. Check your connection and reload the page.') }) }, []);
  return (
    <>
      {loaded && <CityScene />}
      {ready && !hideUi && <>
        <Labels />{map2d && <MapGuard><Suspense fallback={null}><MapView /></Suspense></MapGuard>}
        {!busy && <Toolbar />}{!tour && <Hud />}{busy ? null : panel === 'search' ? <SearchPanel /> : panel === 'settings' ? <Settings /> : panel === 'play' ? <PlayPanel /> : !tour && <RoutePanel />}{!tour && (playing ? <JobCard /> : <InfoPanel />)}{(mode === 'walk' || mode === 'drive') && <MiniMap />}{mode === 'drive' && <DriveHud />}<Touch /><Hint />{!tour && <BottomBar />}
        <a className="attr" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors, Overture Maps, Google, Microsoft, Copernicus</a>
      </>}
      {ready && tour && <DronePanel />}
      {!ready && <div className="boot"><div><p className="kn" lang="kn">ಬೆಂಗಳೂರು</p><h1>West Bengaluru, in three dimensions</h1><p>Orion Mall to GT World Mall, built from open map data</p>{error ? <p className="err">{error} <button className="btn" onClick={() => location.reload()}>Reload</button></p> : <div className="bar" role="progressbar" aria-valuenow={Math.round(loadProgress * 100)}><i style={{ width: `${loadProgress * 100}%` }} /><span>{loadLabel}</span></div>}</div></div>}
    </>
  );
}
