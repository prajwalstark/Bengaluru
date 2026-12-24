import { useEffect, useMemo, useRef, useState } from 'react';
import { goTo, here, landmarkRefs, routeTo } from '../../controllers/modes';
import { fmtDist } from '../../navigation/RoutePlanner';
import { search } from '../../navigation/Search';
import { type PlaceRef, useWorld } from '../../state/worldStore';
import { Icon } from '../UI/Icon';

export function SearchPanel() {
  const [q, setQ] = useState(''), [sel, setSel] = useState(0), set = useWorld((s) => s.set), ref = useRef<HTMLInputElement>(null), at = useMemo(() => here(), []);
  const list = useMemo<PlaceRef[]>(() => (q.trim() ? search(q, at) : landmarkRefs()), [q, at]);
  useEffect(() => { ref.current?.focus() }, []);
  const open = (p?: PlaceRef) => { if (!p) return; goTo(p); set({ panel: 'none' }) };
  return (
    <section className="glass panel left search" aria-label="Search">
      <label className="field"><Icon n="search" s={18} /><input ref={ref} value={q} placeholder="Landmark, street, bus stop, lat, lon" aria-label="Search places" onChange={(e) => { setQ(e.target.value); setSel(0) }}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(list.length - 1, s + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)) } else if (e.key === 'Enter') open(list[sel]); else if (e.key === 'Escape') set({ panel: 'none' }) }} /></label>
      <ul>{list.map((p, i) => (
        <li key={p.name + p.x} className={i === sel ? 'sel' : ''}>
          <button className="row" onClick={() => open(p)}><b>{p.name}</b><small>{p.kind} · {fmtDist(Math.hypot(p.x - at.x, p.z - at.z))} direct</small></button>
          <button className="ic" title={`Route to ${p.name}`} aria-label={`Route to ${p.name}`} onClick={() => { routeTo(p); set({ panel: 'none' }) }}><Icon n="route" s={18} /></button>
        </li>))}
        {!list.length && <li className="none">Nothing in this area matches “{q}”. Try part of the name, or a street.</li>}
      </ul>
    </section>
  );
}
