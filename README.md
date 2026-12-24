# West Bengaluru, a 3D digital twin

An explorable 3D city built from open map data, from Orion Mall in Rajajinagar to GT World Mall and Vijayanagar.

```bash
npm install
```
```bash
npm run dev
```

Then open http://localhost:5173. The city data is in the repository, so nothing else is needed.

## Ways to explore

| Mode | Controls |
|---|---|
| Walk (1) | WASD, Shift to run, Space to jump, drag to look, V for first or third person |
| Drive (2) | WASD or arrows, Space handbrake, H horn, V cockpit or chase, R back to the road |
| Fly (3) | WASD, E and Q for height, Shift faster, wheel sets speed |
| Earth (5) | Drag, wheel to zoom at the cursor, right-drag to tilt; 2D map and satellite drape |

`/` opens search. Click any building for its height, where that height came from, and its footprint source.
Routes follow the mapped road graph with one-way streets and turn bans, and "Follow for me" drives or walks them.

See [docs/ROADMAP.md](docs/ROADMAP.md) for status and [docs/DATA.md](docs/DATA.md) for what is real, what is generated, and licences.
