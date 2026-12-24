import { useEffect, useRef, useState } from 'react';
import { input } from '../../controllers/input';
import { useWorld } from '../../state/worldStore';
import { Icon } from '../UI/Icon';

const coarse = () => matchMedia('(pointer: coarse)').matches;
/** thumb stick and height buttons, shown on touch screens in every mode that moves */
export function Touch() {
  const mode = useWorld((s) => s.mode), map2d = useWorld((s) => s.map2d), [on, setOn] = useState(coarse), [at, setAt] = useState({ x: 0, y: 0 }), start = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => { const m = matchMedia('(pointer: coarse)'), f = () => setOn(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, []);
  useEffect(() => () => { input.stick.x = input.stick.y = input.stick.up = 0; input.keys.delete('Space') }, [mode]);
  if (!on || mode === 'drone' || map2d) return null; const R = 46, end = () => { start.current = null; input.stick.x = input.stick.y = 0; setAt({ x: 0, y: 0 }) };
  const hold = (down: () => void, up: () => void) => ({ onPointerDown: (e: React.PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); down() }, onPointerUp: up, onPointerCancel: up });
  return (
    <div className="touch">
      <div className="glass stick" role="application" aria-label="Move" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = { x: e.clientX, y: e.clientY } }} onPointerMove={(e) => { const s = start.current; if (!s) return; let x = (e.clientX - s.x) / R, y = (e.clientY - s.y) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l } input.stick.x = x; input.stick.y = y; setAt({ x: x * R, y: y * R }) }} onPointerUp={end} onPointerCancel={end}><i style={{ transform: `translate(${at.x}px, ${at.y}px)` }} /></div>
      <div className="lift">{mode === 'walk' || mode === 'drive' ? <button className="glass ic" aria-label={mode === 'walk' ? 'Jump' : 'Handbrake'} {...hold(() => input.keys.add('Space'), () => input.keys.delete('Space'))}><Icon n={mode === 'walk' ? 'up' : 'stop'} /></button> : <><button className="glass ic" aria-label="Go up" {...hold(() => (input.stick.up = 1), () => (input.stick.up = 0))}><Icon n="up" /></button><button className="glass ic" aria-label="Go down" {...hold(() => (input.stick.up = -1), () => (input.stick.up = 0))}><Icon n="down" /></button></>}</div>
    </div>
  );
}
