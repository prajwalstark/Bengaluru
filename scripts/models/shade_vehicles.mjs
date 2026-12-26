// node scripts/models/shade_vehicles.mjs <url of the dev server> <work file>: writes the shapes drawn in code (auto, scooter, bus, van, motorcycle) for shade_vehicles.py
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const b = await chromium.launch(), p = await b.newPage(); await p.goto(`${process.argv[2]}/data/world.json`);
const out = await p.evaluate(async () => {
  const V = await import('/src/world/agents/vehicles.ts'), all = [];
  for (let k = 3; k < 8; k++) for (const [level, g] of [[0, V.VEH_FINE[k].solid], [1, V.VEH_NEAR[k]]]) { const P = g.attributes.position, N = g.attributes.normal; all.push({ kind: k, level, p: Array.from(P.array, (v) => +v.toFixed(4)), n: Array.from(N.array, (v) => +v.toFixed(3)), i: g.index ? Array.from(g.index.array) : Array.from({ length: P.count }, (_, i) => i) }) } return all;
});
writeFileSync(process.argv[3], JSON.stringify(out)); console.log(out.map((o) => `${o.kind}/${o.level}: ${o.p.length / 3}`).join(', ')); await b.close();
