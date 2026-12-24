import { useEffect, useState } from 'react';
/** re-render a small readout a few times a second without touching the world loop */
export function useTick(hz = 8) { const [, set] = useState(0); useEffect(() => { const i = setInterval(() => set((n) => n + 1), 1000 / hz); return () => clearInterval(i) }, [hz]) }
