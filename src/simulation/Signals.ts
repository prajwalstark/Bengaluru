import type { RoadNet } from '../navigation/RoadNet';

/** Two-phase signals at mapped signal nodes. State is a pure function of time. */
export class Signals {
  private phase = new Map<number, 0 | 1>(); // edge*2+end -> phase
  constructor(net: RoadNet) {
    const r = net.r;
    for (const n of r.signals) {
      let ref: number | null = null;
      for (const e of net.adj[n]) {
        if (!net.drivable(e)) continue;
        const end = r.eB[e] === n, L = net.len(e), p = net.at(e, Math.max(0, L - 12), end), a = Math.atan2(p.dz, p.dx);
        ref ??= a;
        this.phase.set(e * 2 + (end ? 1 : 0), Math.abs(Math.cos(a - ref)) > 0.7 ? 0 : 1);
      }
    }
  }
  /** 0 green, 1 amber, 2 red for traffic leaving edge e at its B end (fwd) or A end */
  state(node: number, e: number, fwd: boolean, t: number): 0 | 1 | 2 {
    const p = this.phase.get(e * 2 + (fwd ? 1 : 0)) ?? 0, C = 44, u = (t + (node * 7.3) % C) % C, v = p === 0 ? u : (u + C / 2) % C;
    return v < 17 ? 0 : v < 20 ? 1 : 2;
  }
}
