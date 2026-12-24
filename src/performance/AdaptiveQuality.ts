import { useWorld } from '../state/worldStore';
import { clock, engine } from '../world/engine';
import { QUALITY } from './LODManager';

export const frameStats = { fps: 60, scale: 1, tris: 0, calls: 0 };
let ema = 16, bad = 0, good = 0, age = 0;
const ORDER = ['low', 'medium', 'high', 'ultra'] as const;

/** keeps the frame rate up by trimming resolution first, then the quality tier; never runs during film rendering */
export function adapt(ms: number) {
  if (clock.fixed || ms > 1000) return; ema += (Math.min(ms, 200) - ema) * 0.05; frameStats.fps = 1000 / ema; age += ms;
  const s = useWorld.getState(), gl = engine.renderer; if (!s.adaptive || !s.ready || age < 6000 || document.hidden) return;
  bad = ema > 30 ? bad + ms : 0; good = ema < 14 ? good + ms : 0; const base = Math.min(QUALITY[s.quality].pixelRatio, Math.max(1, devicePixelRatio)), set = (k: number) => { frameStats.scale = k; gl.setPixelRatio(base * k); bad = good = 0; age = 3000 };
  if (bad > 1800) { if (frameStats.scale > 0.62) set(Math.max(0.6, frameStats.scale - 0.15)); else { const i = ORDER.indexOf(s.quality); if (i > 0) { frameStats.scale = 0.85; s.set({ quality: ORDER[i - 1] }); bad = 0; age = 0 } } }
  else if (good > 5000 && frameStats.scale < 1) set(Math.min(1, frameStats.scale + 0.1));
}
