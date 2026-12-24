import { useState } from 'react';
import { clearRoute, follow, following, routeTo, setMode } from '../../controllers/modes';
import { fmtDist, fmtTime } from '../../navigation/RoutePlanner';
import { useGame } from '../../game/Jobs';
import { useWorld } from '../../state/worldStore';
import { Icon } from '../UI/Icon';
import { useTick } from '../UI/hud';

const ARROW: Record<string, string> = { left: '↰', right: '↱', sleft: '↖', sright: '↗', uturn: '⮌', straight: '↑', start: '↑', arrive: '◎' };
export function RoutePanel() {
  useTick(4); const { route, progress, mode, routeError, set } = useWorld(), [open, setOpen] = useState(false), working = useGame((s) => !!s.job);
  if (routeError) return <section className="glass panel left route" role="alert"><p>{routeError}</p><button className="btn" onClick={() => set({ routeError: '' })}>Dismiss</button></section>;
  if (!route || !progress) return null; const moving = mode === 'walk' || mode === 'drive', auto = following(), arrive = new Date(Date.now() + progress.eta * 1000);
  return (
    <section className={`glass panel left route${working ? ' brief' : ''}`} aria-label="Route">
      <header><div className="turn">{ARROW[progress.next.turn]}</div><div><b>{moving ? progress.next.text : `Route to ${route.to.name}`}</b><small>{moving ? `in ${fmtDist(progress.nextIn)}` : 'Along mapped roads, one-way streets respected'}</small></div><button className="ic" aria-label="End route" title="End route" onClick={clearRoute}><Icon n="close" s={18} /></button></header>
      <dl className="stats"><div><dt>Left</dt><dd>{fmtDist(progress.left)}</dd></div><div><dt>Time</dt><dd>{fmtTime(progress.eta)}</dd></div><div><dt>Arrive</dt><dd>{arrive.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</dd></div></dl>
      {!working && <div className="seg"><button className={route.profile === 'drive' ? 'on' : ''} onClick={() => routeTo(route.to, undefined, 'drive')}>Drive</button><button className={route.profile === 'walk' ? 'on' : ''} onClick={() => routeTo(route.to, undefined, 'walk')}>Walk</button></div>}
      <div className="btns">
        {!moving || (mode === 'walk') !== (route.profile === 'walk') ? <button className="btn hot" onClick={() => setMode(route.profile === 'walk' ? 'walk' : 'drive')}>Start {route.profile === 'walk' ? 'walking' : 'driving'}</button> : <button className={'btn' + (auto ? ' on' : ' hot')} onClick={() => follow(!auto)}>{auto ? 'Take over' : 'Follow for me'}</button>}
        <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide steps' : `${route.steps.length} steps`}</button>
      </div>
      {open && <ol>{route.steps.map((s, i) => <li key={i} className={s === progress.next ? 'sel' : s.at < progress.along ? 'past' : ''}><i>{ARROW[s.turn]}</i>{s.text}<small>{fmtDist(s.at)}</small></li>)}</ol>}
    </section>
  );
}
