import { useState } from 'react';
import { DRIVES, FLIGHTS } from '../../data/play';
import { LANDMARKS } from '../../data/landmarks';
import { again, backToGate, clearScores, clueText, courseOf, DROPS, end, flightOf, nextClue, pointer, pointTheWay, type Result, startCourse, startDelivery, startHunt, startRide, useGame } from '../../game/Jobs';
import { clockText, medalFor, medalTime, meter, raceText } from '../../game/scores';
import { landmarkById } from '../../data/landmarks';
import { fmtDist } from '../../navigation/RoutePlanner';
import { useWorld } from '../../state/worldStore';
import { Icon } from '../UI/Icon';
import { useTick } from '../UI/hud';

const MEDAL = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze', '': '' }, Medal = ({ m }: { m: 'gold' | 'silver' | 'bronze' | '' }) => (m ? <em className={`medal ${m}`}>{MEDAL[m]}</em> : null);
const lengths = new Map<string, number>(), metresOf = (id: string) => { if (!lengths.has(id)) lengths.set(id, DRIVES.some((d) => d.id === id) ? courseOf(id)?.route.metres ?? 0 : flightOf(id).metres); return lengths.get(id)! };

export function PlayPanel() {
  const { set } = useWorld(), { scores: s, job } = useGame(), [sure, setSure] = useState(false), found = LANDMARKS.filter((l) => s.found[l.id]).length;
  const course = (d: { id: string; name: string; text: string }, kind: 'drive' | 'flight') => { const m = metresOf(d.id), b = s.best[d.id]; return <li key={d.id}><button className="row" onClick={() => startCourse(d.id)}><b>{d.name}</b><small>{d.text}</small><span>{b ? <>{raceText(b)} <Medal m={medalFor(kind, m, b)} /></> : `Gold ${clockText(medalTime(kind, m, 'gold'))}`}</span></button></li> };
  return (
    <section className="glass panel left play" aria-label="Play">
      <header><h2>Play</h2><button className="ic" aria-label="Close" onClick={() => set({ panel: 'none' })}><Icon n="close" s={18} /></button></header>
      <p className="purse"><b>₹{s.money.toLocaleString('en-IN')}</b> earned</p>
      {job && <p className="now-on">{job.title} is running. Starting something else ends it.</p>}
      <h4>Work</h4>
      <ul><li><button className="row" onClick={startRide}><b>Auto rides</b><small>Pick up a passenger and drive on the meter, ₹{meter(0)} for the first 2 km</small><span>{s.rides ? `${s.rides} done, ${(s.stars / s.rides).toFixed(1)} of 5` : 'New'}</span></button></li>
        <li><button className="row" onClick={startDelivery}><b>Food deliveries</b><small>One kitchen, {DROPS} drops, by motorcycle</small><span>{s.drops ? `${s.drops} dropped` : 'New'}</span></button></li></ul>
      <h4>Against the clock</h4><ul>{DRIVES.map((d) => course(d, 'drive'))}{FLIGHTS.map((d) => course(d, 'flight'))}</ul>
      <h4>Explore</h4><ul><li><button className="row" onClick={startHunt} disabled={found === LANDMARKS.length}><b>Landmark hunt</b><small>Find the places from their clues, with the labels off</small><span>{found} of {LANDMARKS.length}</span></button></li></ul>
      <div className="btns"><button className="btn" onClick={() => { if (sure) clearScores(); setSure(!sure) }}>{sure ? 'Clear every score' : 'Clear scores'}</button>{sure && <button className="btn" onClick={() => setSure(false)}>Keep them</button>}</div>
    </section>
  );
}

const TASK = { ride: { pickup: 'Pick up at', carry: 'Drive to' }, delivery: { pickup: 'Collect from', carry: 'Deliver to' } } as const;
/** what to do now, how far it is and how long is left */
export function JobCard() {
  useTick(10); const { job: j, result: r } = useGame(); if (r && !j) return <Done r={r} />; if (!j) return null;
  const p = pointer(), left = j.limit - j.t, race = j.kind === 'drive' || j.kind === 'flight', count = j.stage === 'count', found = j.stage === 'found' ? landmarkById(j.clue) : null;
  const big = race ? (count ? String(Math.max(1, Math.ceil(left))) : raceText(j.t)) : j.stage === 'carry' ? (left >= 0 ? clockText(left) : `+${clockText(-left)}`) : '';
  return (
    <section className={`glass panel right job${race ? ' race' : ''}`} aria-label={j.title}>
      <header>{p && <div className="turn" style={{ transform: `rotate(${p.a}rad)` }} aria-hidden="true">↑</div>}<div><small>{j.kind === 'delivery' && j.stage === 'carry' ? `Drop ${j.drops + 1} of ${DROPS}` : j.title}</small>
        <b>{found ? found.name : j.kind === 'hunt' ? clueText(j.clue) : race ? (count ? 'Get ready' : `Gate ${Math.min(j.gate + 1, j.gates.length)} of ${j.gates.length}`) : `${TASK[j.kind as 'ride'][j.stage as 'pickup']} ${j.stop?.name}`}</b></div>
        <button className="ic" aria-label="Quit" title="Quit" onClick={end}><Icon n="close" s={18} /></button></header>
      {(big || p) && <p className={`clock${!race && left < 0 ? ' late' : ''}`}>{big && <b role="timer">{big}</b>}{p && <span>{fmtDist(p.d)} away</span>}</p>}
      {j.stage === 'carry' && j.kind === 'ride' && <p>Meter ₹{meter(j.odo)}{j.bumps > 0 && `, ${j.bumps} ${j.bumps === 1 ? 'bump' : 'bumps'}`}</p>}
      {!race && j.kind !== 'hunt' && p && p.d < 60 && <p>{j.dwell > 0 ? (j.kind === 'ride' ? (j.stage === 'pickup' ? 'Getting in' : 'Getting out') : 'Handing over') : 'Stop inside the ring'}</p>}
      {race && j.auto && <p>Following the route by itself. This time will not count.</p>}
      {race && !count && <div className="btns"><button className="btn" onClick={backToGate}>Back to last gate</button><button className="btn" onClick={() => startCourse(j.course)}>Start again</button></div>}
      {j.stage === 'seek' && <div className="btns">{j.pointed ? <p>Worth 50 points now.</p> : <button className="btn" onClick={pointTheWay}>Point the way</button>}<button className="btn" onClick={() => nextClue()}>Another clue</button></div>}
      {found && <><p>{found.blurb}</p><p className="clock"><b>{j.pay}</b><span>points</span></p><div className="btns"><button className="btn hot" onClick={() => nextClue()}>Next clue</button></div></>}
    </section>
  );
}
function Done({ r }: { r: Result }) {
  const set = useGame((s) => s.set), more = { ride: 'Next passenger', delivery: 'Next order', drive: 'Drive again', flight: 'Fly again', hunt: '' }[r.kind];
  return (
    <section className="glass panel right job" aria-label={r.title} role="status">
      <header><div><b>{r.title}</b></div><button className="ic" aria-label="Close" onClick={() => set({ result: null })}><Icon n="close" s={18} /></button></header>{r.medal && <Medal m={r.medal} />}
      <dl>{r.lines.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>{r.note && <p>{r.note}</p>}
      {more && <div className="btns"><button className="btn hot" onClick={() => again(r)}>{more}</button><button className="btn" onClick={() => { set({ result: null }); useWorld.getState().set({ panel: 'play' }) }}>All jobs</button></div>}
    </section>
  );
}
