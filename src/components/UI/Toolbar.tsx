import { setMode } from '../../controllers/modes';
import { type Mode, useWorld } from '../../state/worldStore';
import { Icon } from './Icon';

export const MODES: { id: Mode; label: string; key: string }[] = [{ id: 'walk', label: 'Walk', key: '1' }, { id: 'drive', label: 'Drive', key: '2' }, { id: 'fly', label: 'Fly', key: '3' }, { id: 'drone', label: 'Drone Tour', key: '4' }, { id: 'earth', label: 'Earth', key: '5' }];
export function Toolbar() {
  const { mode, panel, set } = useWorld(), tog = (p: 'search' | 'settings' | 'play') => set({ panel: panel === p ? 'none' : p });
  return (
    <nav className="glass toolbar" aria-label="Exploration modes">
      {MODES.map((m) => <button key={m.id} className={mode === m.id ? 'on' : ''} aria-pressed={mode === m.id} title={`${m.label} (${m.key})`} onClick={() => setMode(m.id)}><Icon n={m.id} /><span>{m.label}</span></button>)}
      <i className="sep" />
      {mode !== 'drone' && <button className={panel === 'play' ? 'on' : ''} aria-expanded={panel === 'play'} title="Play (G)" onClick={() => tog('play')}><Icon n="play2" /><span>Play</span></button>}
      <button className={panel === 'search' ? 'on' : ''} aria-expanded={panel === 'search'} title="Search (/)" onClick={() => tog('search')}><Icon n="search" /><span>Search</span></button>
      <button className={panel === 'settings' ? 'on' : ''} aria-expanded={panel === 'settings'} title="Settings" onClick={() => tog('settings')}><Icon n="settings" /><span>Settings</span></button>
    </nav>
  );
}
