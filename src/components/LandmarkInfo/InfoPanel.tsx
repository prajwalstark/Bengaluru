import { useMemo } from 'react';
import { landmarkById } from '../../data/landmarks';
import { goTo, here, routeTo, setMode } from '../../controllers/modes';
import { flight } from '../../controllers/FlightController';
import { formatLatLon, toLonLat } from '../../navigation/CoordinateConverter';
import { fmtDist, planRoute } from '../../navigation/RoutePlanner';
import { nearby } from '../../navigation/Search';
import { type PlaceRef, useWorld } from '../../state/worldStore';
import { clock } from '../../world/engine';
import { metroSim } from '../../world/Landmarks';
import { clearPick } from '../../world/picking';
import { world } from '../../world/WorldData';
import { Icon } from '../UI/Icon';
import { useTick } from '../UI/hud';

const MODEL = { custom: 'Hand-built model on the mapped footprint. Facade and interior are an artist’s reconstruction.', mapped: 'Mapped geometry with procedural surfaces.', area: 'Neighbourhood built from mapped footprints and streets.' };
const osmUrl = (src: string) => { const m = src.match(/^([nwr])(\d+)$/); return m ? `https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[m[1] as 'n']}/${m[2]}` : '' };

function Board({ name }: { name: string }) {
  useTick(1); const a = metroSim().arrivals(name, clock.t); if (!a.length) return null;
  return <div className="board"><h4>Next trains (simulated)</h4>{a.map((r, i) => <p key={i}><i className={r.line.id} />{r.line.id === 'purple' ? 'Purple' : 'Green'} Line to {r.towards}<b>{r.eta < 25 ? 'at platform' : `${Math.floor(r.eta / 60)}:${String(Math.floor(r.eta % 60)).padStart(2, '0')}`}</b></p>)}</div>;
}
export function InfoPanel() {
  const { place, building: b, mode, traffic } = useWorld(), at: PlaceRef | null = place ?? (b ? { name: b.name || b.type, kind: b.type, x: b.x, z: b.z } : null);
  const near = useMemo(() => (at ? nearby(at.x, at.z, 450, 8) : []), [at?.x, at?.z]), road = useMemo(() => (at ? planRoute(here(), at, mode === 'walk' ? 'walk' : 'drive', traffic) : null), [at?.x, at?.z, mode, traffic]);
  if (!at) return null; const lm = place?.landmark ? landmarkById(place.landmark) : undefined, [lon, lat] = toLonLat(at.x, at.z), link = lm ? osmUrl(lm.src) : b && b.footprint === 'OpenStreetMap' && b.osm ? `https://www.openstreetmap.org/${b.osmType}/${b.osm}` : '';
  const station = world.metro.stations.find((s) => s.kind === 'subway_station' && Math.hypot(s.x - at.x, s.z - at.z) < 60);
  return (
    <aside className="glass panel right" aria-label="Selected place">
      <header><div><h2>{at.name}</h2><small>{at.kind}</small></div><button className="ic" aria-label="Close" onClick={clearPick}><Icon n="close" s={18} /></button></header>
      {lm && <p>{lm.blurb}</p>}
      <div className="btns"><button className="btn hot" onClick={() => routeTo(at)}><Icon n="route" s={16} />Route</button><button className="btn" onClick={() => goTo(at)}><Icon n="go" s={16} />Go there</button><button className="btn" onClick={() => { setMode('fly'); flight.orbitAround(at.x, at.z, lm?.r ?? Math.max(60, (b?.height ?? 10) * 3), lm?.h ?? Math.max(30, (b?.height ?? 10) * 1.6)) }}><Icon n="orbit" s={16} />Orbit</button></div>
      <dl><div><dt>Coordinates</dt><dd><button className="copy" title="Copy" onClick={() => void navigator.clipboard?.writeText(`${lat.toFixed(6)}, ${lon.toFixed(6)}`)}>{formatLatLon(lat, lon)}</button></dd></div>
        <div><dt>Ground elevation</dt><dd>{Math.round(world.h(at.x, at.z) + (world.terrain as unknown as { base: number }).base)} m above sea level</dd></div>
        {road && <div><dt>{mode === 'walk' ? 'On foot' : 'By road'}</dt><dd>{fmtDist(road.metres)}</dd></div>}
        {b && <><div><dt>Height</dt><dd>{b.height.toFixed(1)} m</dd></div>{b.levels > 0 && <div><dt>Floors</dt><dd>{b.levels} (tagged)</dd></div>}<div><dt>Height source</dt><dd>{b.heightSource}</dd></div><div><dt>Footprint</dt><dd>{b.footprint}</dd></div><div><dt>Surface</dt><dd>Procedural</dd></div></>}
        {lm && <div><dt>Model</dt><dd>{MODEL[lm.model]}</dd></div>}{link && <div><dt>Source</dt><dd><a href={link} target="_blank" rel="noreferrer">OpenStreetMap feature</a></dd></div>}</dl>
      {station && <Board name={station.name} />}
      {near.length > 0 && <><h4>Nearby</h4><ul>{near.map((p) => <li key={p.name + p.x}><button className="row" onClick={() => goTo(p)}><b>{p.name}</b><small>{p.kind} · {fmtDist(p.d)}</small></button></li>)}</ul></>}
    </aside>
  );
}
