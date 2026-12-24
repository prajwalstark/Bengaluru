import gsap from 'gsap';
import { type Film, filmLength, shotAt } from './FlightPath';

const FONT = '"Anek Latin Variable", system-ui, sans-serif', KN = '"Anek Kannada Variable", "Anek Latin Variable", sans-serif';
export const loadTitleFonts = () => Promise.all([document.fonts.load(`600 60px "Anek Latin Variable"`, 'Bengaluru'), document.fonts.load(`400 60px "Anek Latin Variable"`, 'Bengaluru'), document.fonts.load(`600 60px "Anek Kannada Variable"`, 'ಬೆಂಗಳೂರು')]);
/** 0 to 1 to 0 envelope between two times */
const env = (t: number, a: number, b: number, i = 0.7, o = 0.6) => (t <= a || t >= b ? 0 : t < a + i ? gsap.parseEase('power2.out')((t - a) / i) : t > b - o ? gsap.parseEase('power2.in')((b - t) / o) : 1);

/** Titles, labels and fades for one instant. The live preview and the exporter share it, so they always match. */
export function drawTitles(c: CanvasRenderingContext2D, w: number, h: number, film: Film, t: number, dips = true) {
  const k = h / 1080, L = filmLength(film), { i, start, local } = shotAt(film, t), shot = film.shots[i], m = 96 * k, end = L - 4.7; c.save(); c.textBaseline = 'alphabetic';
  const text = (s: string, x: number, y: number, size: number, weight: number, a: number, font = FONT, color = '255,255,255') => { c.font = `${weight} ${size * k}px ${font}`; c.fillStyle = `rgba(${color},${a})`; c.fillText(s, x, y) };
  const shade = (a: number, from: number) => { const g = c.createLinearGradient(0, h * from, 0, h); g.addColorStop(0, 'rgba(6,9,13,0)'); g.addColorStop(1, `rgba(6,9,13,${a})`); c.fillStyle = g; c.fillRect(0, h * from, w, h * (1 - from)) };
  if (film.titles) {
    const o = env(t, 0.9, Math.min(6.2, film.shots[0].duration - 0.5), 1.1, 0.8);
    if (o > 0) { shade(0.62 * o, 0.45); const r = (1 - o) * 18 * k; text('ಬೆಂಗಳೂರು', m, h - 232 * k + r, 150, 600, o, KN, '244,200,104'); text('West Bengaluru', m, h - 142 * k + r * 1.5, 62, 600, o); text('Orion Mall to Vijayanagar', m, h - 92 * k + r * 2, 34, 400, o * 0.86) }
  }
  const a = shot.label && !(film.titles && t > end) ? env(local, 0.35, shot.duration - 0.15, 0.55, 0.45) : 0;
  if (a > 0) { shade(0.5 * a, 0.68); const x = m + (1 - a) * -14 * k, y = h - (shot.sub ? 128 : 96) * k; c.fillStyle = `rgba(244,200,104,${a})`; c.fillRect(m - 26 * k, y - 38 * k, 5 * k, (shot.sub ? 88 : 48) * k * a); text(shot.label, x, y, 50, 600, a); if (shot.sub) text(shot.sub, x, y + 42 * k, 29, 400, a * 0.84) }
  if (film.titles && t > end) {
    const e = env(t, end, L + 9, 1.3); c.fillStyle = `rgba(6,9,13,${0.46 * e})`; c.fillRect(0, 0, w, h); c.textAlign = 'center'; const r = (1 - e) * 20 * k;
    text('ಬೆಂಗಳೂರು', w / 2, h * 0.47 + r, 168, 600, e, KN, '244,200,104'); text('Rajajinagar to Vijayanagar', w / 2, h * 0.47 + 84 * k + r, 48, 600, e);
    const s = env(t, end + 0.7, L + 9, 1.1) * 0.82; text('Map data © OpenStreetMap contributors (ODbL), Overture Maps, Google Open Buildings and Microsoft', w / 2, h - 118 * k, 23, 400, s); text('Terrain © DLR e.V. and Airbus Defence and Space, Copernicus. Contains modified Copernicus Sentinel data 2026', w / 2, h - 86 * k, 23, 400, s); text('Footprints and streets are mapped. Façades, vehicles and people are generated.', w / 2, h - 54 * k, 23, 400, s);
  }
  // dips to black: film start and end, plus any shot joined by a fade
  let b = Math.max(1 - Math.min(1, t / 0.8), film.titles ? Math.max(0, 1 - (L - t) / 0.7) : 0); if (shot.join === 'fade' && i) b = Math.max(b, 1 - local / 0.4); if (film.shots[i + 1]?.join === 'fade') b = Math.max(b, 1 - (start + shot.duration - t) / 0.4);
  if (dips && b > 0) { c.fillStyle = `rgba(0,0,0,${Math.min(1, b)})`; c.fillRect(0, 0, w, h) } c.restore();
}
