# Data: sources, accuracy, licences

## What is real and what is generated

| Element | Source | Real or generated |
|---|---|---|
| Building footprints | OpenStreetMap, Google Open Buildings, Microsoft (conflated by Overture Maps 2026-12-16) | Real |
| Building heights | OSM `height` (76), OSM `building:levels` (476), Google Open Buildings 2.5D 2023 (114,972) | Real, measured heights are typically within 1 to 2 m for low-rise and too low for towers |
| Remaining heights (8,587) | Random, 1 to 3 floors | Generated. The building panel says so |
| Windows, balconies, paint, tanks | Shader and worker geometry | Generated |
| Shop names, signs and goods | Drawn by `src/world/shopSheet.ts` | Invented. They do not show which business is really there; search and the building panel use the real mapped places |
| Parked vehicles, carts, tea shops, planters, benches, bins | Placed by rule in `src/workers/chunk.worker.ts`, clear of buildings, lanes and walking lines | Generated |
| Road centrelines, names, one-way, bridges, turn bans | OSM via Overture | Real |
| Road widths | Class default, narrowed to the real gap between footprints | Estimated. Where a footprint still stands inside the lane, traffic and routes steer round it |
| Flyover height | 6.2 m per OSM level, 7% ramps | Estimated; position and extent are real |
| Terrain | Copernicus GLO-30, rooftops filtered | Real, smoothed |
| Parks, water, land use | OSM | Real |
| Trees | 598 mapped in OSM; the rest placed where Sentinel-2 NDVI shows vegetation | Density real, positions and species generated |
| Metro alignment and stations | OSM | Real alignment, deck height estimated |
| Surface grain, stains and relief | Photographs from Poly Haven, packed by `scripts/data/surfaces.py` | Real materials, not of these streets; colours and placement generated |
| Leaves | Photographs from Poly Haven, arranged into sprays by `scripts/data/leaves.py`; the coconut frond is drawn | Real leaves of similar plants, not of these species |
| Signals and crossings | OSM nodes | Real positions, timing generated |
| Street lamps | Spaced along roads | Generated |
| People and vehicles | Modelled in code, moved along the mapped roads and pavements | Generated |
| Orion Mall, World Trade Center, ISKCON and GT World Mall | Mapped footprints; fronts, towers, ornament and interiors modelled by eye from public drone and street footage | Footprints real, heights and details approximate. Interior layouts and shop names invented; the road side of Orion was not checked against pictures |
| Power poles, wires, upper-floor signs, hoardings and roof items | Placed by rule along roads and on roofs | Generated, not surveyed |
| Pickups, kitchens and drops in the jobs | Mapped places; the road stop is the nearest point a vehicle can reach | Places real, orders and passengers invented |
| Auto fare in the jobs | Bengaluru meter since 1 August 2025: ₹36 for the first 2 km, then ₹18 a km | Real rate; tips and delivery pay invented |

## Why not Overpass directly?

Overture republishes the same OSM features with their OSM ids as partitioned GeoParquet. Fetching the
corridor takes under a minute and puts no load on the volunteer Overpass servers. Every OSM-sourced
building and road keeps its OSM id, so it can be traced back.

## Licences

- OpenStreetMap and the derived database in `public/data`: **ODbL 1.0**, © OpenStreetMap contributors
- Google Open Buildings: CC BY 4.0 / ODbL 1.0. Microsoft ML footprints: ODbL 1.0
- Copernicus DEM: © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved
- Sentinel-2: contains modified Copernicus Sentinel data 2026
- Surface photographs: [Poly Haven](https://polyhaven.com), CC0 (asphalt_04, gravel_embedded_concrete, concrete_floor_02, concrete_pavers_02, brown_mud_dry, leafy_grass, plaster_grey_04, cracked_concrete_wall, concrete_layers_02, red_brick, bark_brown_02)
- Leaf photographs: [Poly Haven](https://polyhaven.com), CC0 (jacaranda_tree, island_tree_01)
- Overture Maps places: CDLA-Permissive 2.0

Attribution is always visible in the app and is burned into the film's closing card.

## Rebuild

```bash
python3 -m venv .venv && .venv/bin/pip install -r scripts/data/requirements.txt
```
```bash
.venv/bin/python scripts/data/fetch_sources.py
```
```bash
.venv/bin/python scripts/data/build_world.py
```
```bash
.venv/bin/python scripts/data/verify.py
```
