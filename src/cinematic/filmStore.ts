import { create } from 'zustand';
import { makeShot } from './CameraAnimations';
import { type Film, filmLength, type MoveKind, parseFilm, type Shot, shotStart, type Waypoint } from './FlightPath';
import { defaultFilm } from './Storyboard';

export interface ExportStatus { state: 'idle' | 'running' | 'done' | 'failed' | 'cancelled'; frame: number; frames: number; eta: number; perFrame: number; label: string; url: string; file: string; error: string }
export const IDLE: ExportStatus = { state: 'idle', frame: 0, frames: 0, eta: 0, perFrame: 0, label: '', url: '', file: '', error: '' };
interface S {
  film: Film | null; t: number; playing: boolean; rate: number; shot: number; point: number; view: 'camera' | 'edit'; exporting: ExportStatus; soloShot: boolean; panel: 'shot' | 'export'; past: Film[];
  set(p: Partial<S>): void; ensure(): Film; change(f: Film): void; undo(): void;
  editShot(i: number, p: Partial<Shot>): void; editPoint(i: number, j: number, p: Partial<Waypoint>): void; addPoint(i: number, after: number, at?: Partial<Waypoint>): void; removePoint(i: number, j: number): void;
  addShot(kind: MoveKind, s: Shot): void; removeShot(i: number): void; moveShot(i: number, by: number): void; copyShot(i: number): void; load(text: string): void; reset(f?: Film): void;
}
const KEY = 'bengaluru-film', clampT = (f: Film, t: number) => Math.min(Math.max(0, t), filmLength(f));
let lastEdit = 0, saver = 0;
export const useFilm = create<S>((set, get) => {
  // a drag or a slider sweep counts as one step to undo
  const change = (f: Film) => {
    const s = get(), now = performance.now(), same = now - lastEdit < 700; lastEdit = now; set({ film: f, past: s.film && !same ? [...s.past.slice(-49), s.film] : s.past, t: clampT(f, s.t), shot: Math.min(s.shot, f.shots.length - 1) });
    clearTimeout(saver); saver = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(f)) } catch { /* private window: the film still works for this visit */ } }, 400);
  };
  const shots = (fn: (s: Shot[]) => Shot[]) => { const f = get().ensure(); change({ ...f, shots: fn([...f.shots]) }) };
  return {
    film: null, t: 0, playing: false, rate: 1, shot: 0, point: -1, view: 'camera', exporting: IDLE, soloShot: false, panel: 'shot', past: [], set: (p) => set(p),
    ensure() { let f = get().film; if (!f) { try { const s = localStorage.getItem(KEY); if (s) f = parseFilm(s) } catch { f = null } f ??= defaultFilm(); set({ film: f }) } return f },
    change, undo() { lastEdit = 0; const p = get().past; if (p.length) { const f = p[p.length - 1]; set({ film: f, past: p.slice(0, -1), t: clampT(f, get().t), shot: Math.min(get().shot, f.shots.length - 1), point: -1 }) } },
    editShot: (i, p) => shots((s) => { s[i] = { ...s[i], ...p }; return s }),
    editPoint: (i, j, p) => shots((s) => { const w = [...s[i].waypoints]; w[j] = { ...w[j], ...p }; s[i] = { ...s[i], waypoints: w, move: 'custom' }; return s }),
    addPoint(i, after, at) { shots((s) => { const w = [...s[i].waypoints], a = w[after] ?? w[w.length - 1], b = w[after + 1], c = w[after - 1]; const n = b ? { ...a, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, alt: (a.alt + b.alt) / 2 } : c ? { ...a, x: 2 * a.x - c.x, z: 2 * a.z - c.z } : { ...a, x: a.x + 40 }; w.splice(after + 1, 0, { ...n, ...at }); s[i] = { ...s[i], waypoints: w, move: 'custom' }; return s }); set({ point: after + 1 }) },
    removePoint(i, j) { if ((get().film?.shots[i].waypoints.length ?? 0) <= 2) return; shots((s) => { s[i] = { ...s[i], waypoints: s[i].waypoints.filter((_, k) => k !== j), move: 'custom' }; return s }); set({ point: -1 }) },
    addShot(_k, shot) { const i = get().shot; shots((s) => { s.splice(i + 1, 0, shot); return s }); set({ shot: i + 1, point: -1, t: shotStart(get().film!, i + 1) }) },
    removeShot(i) { if ((get().film?.shots.length ?? 0) <= 1) return; shots((s) => s.filter((_, k) => k !== i)); const f = get().film!, k = Math.min(i, f.shots.length - 1); set({ shot: k, point: -1, t: shotStart(f, k) }) },
    moveShot(i, by) { const j = i + by, n = get().film?.shots.length ?? 0; if (j < 0 || j >= n) return; shots((s) => { const [x] = s.splice(i, 1); s.splice(j, 0, x); return s }); set({ shot: j, t: shotStart(get().film!, j) }) },
    copyShot(i) { shots((s) => { s.splice(i + 1, 0, { ...s[i], id: crypto.randomUUID(), name: s[i].name + ' copy' }); return s }); set({ shot: i + 1, t: shotStart(get().film!, i + 1) }) },
    load(text) { change(parseFilm(text)); set({ t: 0, shot: 0, point: -1, playing: false }) }, reset(f = defaultFilm()) { change(f); set({ t: 0, shot: 0, point: -1, playing: false }) },
  };
});
export { makeShot };
