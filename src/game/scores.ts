/** what the visitor has earned and found; kept in this browser only */
export interface Scores { money: number; rides: number; stars: number; drops: number; best: Record<string, number>; found: Record<string, number> }
const KEY = 'twin.scores', none = (): Scores => ({ money: 0, rides: 0, stars: 0, drops: 0, best: {}, found: {} });
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0), rec = (v: unknown) => Object.fromEntries(Object.entries((v && typeof v === 'object' ? v : {}) as Record<string, unknown>).filter(([, n]) => num(n) > 0)) as Record<string, number>;
export function loadScores(): Scores {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Scores> | null; return s ? { money: num(s.money), rides: num(s.rides), stars: num(s.stars), drops: num(s.drops), best: rec(s.best), found: rec(s.found) } : none() } catch { return none() }
}
export const saveScores = (s: Scores) => { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private window: scores last until the page closes */ } };
export const noScores = none;

/** Bengaluru auto meter since 1 August 2025: Rs 36 for the first 2 km, then Rs 18 a kilometre */
export const meter = (m: number) => Math.round(36 + Math.max(0, m / 1000 - 2) * 18);
export type Medal = 'gold' | 'silver' | 'bronze' | '';
/** average speeds a course asks for, in metres per second */
export const PACE = { drive: { gold: 13, silver: 9.5, bronze: 6.5 }, flight: { gold: 62, silver: 45, bronze: 28 } };
export const medalTime = (kind: 'drive' | 'flight', metres: number, m: 'gold' | 'silver' | 'bronze') => Math.round(metres / PACE[kind][m]);
export const medalFor = (kind: 'drive' | 'flight', metres: number, seconds: number): Medal => (['gold', 'silver', 'bronze'] as const).find((m) => seconds <= medalTime(kind, metres, m)) ?? '';
export const clockText = (s: number) => { const t = Math.max(0, s); return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` };
export const raceText = (s: number) => { const t = Math.round(Math.max(0, s) * 10); return `${Math.floor(t / 600)}:${String(Math.floor((t % 600) / 10)).padStart(2, '0')}.${t % 10}` };
