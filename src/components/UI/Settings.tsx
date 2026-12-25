import { useState } from 'react';
import { cacheStats } from '../../performance/AssetCache';
import { useWorld } from '../../state/worldStore';
import { world } from '../../world/WorldData';
import { frameStats } from '../../performance/AdaptiveQuality';
import { Icon } from './Icon';
import { useTick } from './hud';

const VOL: [string, string][] = [['master', 'Master'], ['traffic', 'Traffic'], ['engine', 'My vehicle'], ['people', 'People'], ['birds', 'Birds'], ['wind', 'Wind'], ['rain', 'Rain'], ['temple', 'Temple'], ['metro', 'Metro']];
export function Settings() {
  useTick(2); const { set, labels, audio, volumes, adaptive } = useWorld(), [tab, setTab] = useState<'world' | 'sound' | 'about'>('world'), st = world.meta.stats, c = cacheStats;
  const check = (label: string, on: boolean, act: () => void) => <label className="check"><input type="checkbox" checked={on} onChange={act} />{label}</label>;
  return (
    <section className="glass panel left settings" aria-label="Settings">
      <header><h2>Settings</h2><button className="ic" aria-label="Close settings" onClick={() => set({ panel: 'none' })}><Icon n="close" s={18} /></button></header>
      <div className="seg" role="tablist">{([['world', 'World'], ['sound', 'Sound'], ['about', 'Data sources']] as const).map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}</div>
      {tab === 'world' && <>{check('Landmark labels', labels, () => set({ labels: !labels }))}{check('Lower quality automatically when frames drop', adaptive, () => set({ adaptive: !adaptive }))}
        <dl><div><dt>Frame rate</dt><dd>{frameStats.fps.toFixed(0)} fps at {Math.round(frameStats.scale * 100)}% resolution</dd></div><div><dt>Drawn per frame</dt><dd>{(frameStats.tris / 1e6).toFixed(2)} M triangles, {frameStats.calls} calls</dd></div><div><dt>City data</dt><dd>{(c.netBytes / 1e6).toFixed(1)} MB downloaded, {(c.hitBytes / 1e6).toFixed(1)} MB from this browser’s cache</dd></div></dl></>}
      {tab === 'sound' && <>{check('Sound', audio, () => set({ audio: !audio }))}{VOL.map(([k, t]) => <label key={k} className="slider wide"><small>{t}</small><input type="range" min="0" max="1" step="0.01" disabled={!audio} value={volumes[k]} onChange={(e) => set({ volumes: { ...volumes, [k]: +e.target.value } })} /></label>)}<p>Every sound is synthesised in the browser and follows its source in the scene.</p></>}
      {tab === 'about' && <><p>{st.buildings.toLocaleString()} buildings on real footprints. {(100 * (1 - st.heightProcedural / st.buildings)).toFixed(0)}% have a sourced height. The rest are estimated. Windows, colours, balconies, street lamps, traffic and people are procedural. The grain and stains on roads, walls and bark are photographs from Poly Haven (CC0).</p>
        <ul className="src">{world.meta.sources.map((s) => <li key={s.name}><a href={s.url} target="_blank" rel="noreferrer">{s.name}</a><small>{s.text}{s.via ? `, via ${s.via}` : ''}. {s.license}</small></li>)}</ul></>}
    </section>
  );
}
