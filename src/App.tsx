import { useEffect, useState } from 'react';
import { CityScene } from './world/CityScene';
import { useWorld } from './state/worldStore';
import { loadWorld } from './world/WorldData';

export function App() {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const { ready, loadLabel, loadProgress } = useWorld();
  useEffect(() => {
    loadWorld((l, f) => useWorld.getState().set({ loadLabel: l, loadProgress: f })).then(() => setLoaded(true), (e) => { console.error(e); setError(String(e)) });
  }, []);
  return (
    <>
      {loaded && <CityScene />}
      {!ready && <div className="boot">{error || `${loadLabel} ${Math.round(loadProgress * 100)}%`}</div>}
    </>
  );
}
