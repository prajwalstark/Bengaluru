# Roadmap

Each phase ends with a running app, a clean console, automated checks and a README update.

## Phase 1: Geographical foundation
- [x] Geodata acquisition (OSM via Overture, Open Buildings heights, Copernicus DEM, Sentinel-2)
- [x] Coordinate conversion, tested against great-circle distance
- [x] Terrain, levelled under lakes
- [x] 124,111 real footprints, 93% with a sourced height
- [x] Road graph with one-way rules, flyover profiles, turn restrictions
- [x] Ground split into road, footpath, park, water, rail
- [x] 21 landmarks tied to source features
- [x] Streaming, worker geometry, IndexedDB cache
- [x] Geographic accuracy tests

## Phase 2: City realism
- [x] Custom models: Orion Mall, World Trade Center, ISKCON, GT World Mall, Sheraton, metro stations, Veeranjaneya
- [x] Building materials with weathering, shops, lit windows
- [x] Vegetation from mapped trees and NDVI
- [x] Street lamps, signals, bus stops
- [x] Time of day and weather, rain, wet roads, reflections
- [x] Traffic, pedestrians, metro trains

## Phase 3: Exploration
- [x] Walk, drive, fly
- [x] Search, routing on the road graph, guidance
- [x] Earth mode with 2D map and satellite drape
- [x] Seamless transitions between every mode

## Phase 4: Cinematic system
- [x] Drone spline camera and shot library
- [x] Flight path editor and timeline
- [x] 62 second film, rendered in full at 1080p (1,860 frames, H.264, AAC sound)
- [x] MP4 export at 1080p and 4K, in the app and from the command line
- [ ] Full-length 4K master (a clip has been rendered and checked; see the README for the command)

## Phase 5: Optimisation and polish
- [x] LOD, quality tiers, adaptive resolution
- [x] Positional audio
- [x] Interface pass, touch controls
- [x] Browser test suite

## Blender render
- [x] Export of every shot: geometry, moving parts per frame, camera, light, titles, soundtrack
- [x] Shader translator (GLSL to Blender nodes), scene builder, light meter, resumable rendering
- [x] A still from each of the 12 shots compared with the app's own frame (Cycles)
- [x] The full 1080p film rendered on a MacBook Air: 1,860 frames, checked for missing frames, flicker, freezes, titles and sound level
- [ ] The 4K film

## Street life and play
- [x] Shopfronts with depth: 32 sign boards in Kannada and English, 16 kinds of shop, awnings, goods outside, projecting signs, shutters
- [x] Balconies on low commercial blocks, window frames and curtains, air conditioners
- [x] Pavement items: parked cars, autos and two-wheelers, pushcarts, tea shops, planters, benches, bins, electrical boxes; solid when walking or driving
- [x] Worn road paint, oil lines, wheel paths, sealed cracks and stains (recipe from the `blender-film` skill by Mr omi)
- [x] Nearby blocks get their detail even when the view stands still
- [x] People in five kinds of dress (shirt and trousers, saree, lungi, salwar kameez, school uniform) with hip, knee, ankle, shoulder and elbow movement, bags, phones and talking gestures
- [x] New cars, auto, bus, van, scooter and motorcycle; riders' clothes and helmets vary
- [x] World Trade Center reworked from drone footage: green glass, framed openings on the lake side, helipad
- [x] Auto rides, deliveries, timed drives, a helipad flight and a landmark hunt, with saved scores
- [x] The same people and vehicles in the Blender render, checked on one frame

## Light and surfaces
- [x] Light thrown back by sunlit ground, neutral shade, leaf-shaped tree shadows, haze that thins with height and glows towards the sun
- [x] Exposure that settles like an eye (Medium and up); brighter nights and a headlight beam on your own vehicle
- [x] The speckled line at eye level on High is gone
- [x] Photo grain and relief on roads, pavements, walls, roofs, stone landmarks and bark; peeling paint, bare brick and interlocking pavers. 1.7 MB, 0.9 MB on Low, which leaves out the relief
- [x] Trees rebuilt: rain tree, gulmohar, mango-like round trees with some pink tabebuias, coconut and ashoka, with branching limbs and sprays of photographed leaves that glow with the sun behind them. Real leaves on Low too. 0.4 MB
- [x] People sculpted as solid bodies: faces with eyes that blink, lips, beards and bindis, fingers, soft light on skin, folds and prints in the cloth, sarees and dupattas laid over the body
- [x] Vehicles rebuilt: lacquered paint that mirrors sky and street, wheels in real openings, lamps, grilles and number plates. Close by (12 m on Low, 26 on Medium, 45 on High) you look through clear glass at seats, dashboard and the people inside; buses have rows of passengers and are lit at night
- [x] Riders, drivers and passengers are the same figures as on the pavement, seated. The driver sits on the right, and bus doors are now on the kerb side
- [x] Orion Mall, World Trade Center, ISKCON and GT World Mall remodelled inside and out. The temple stairs lead up to the shrine door, and both malls have floors of shops you can walk through
- [x] Streets: power poles with sagging wires, upper-floor boards, hoardings, drain pipes, and on the roofs dishes, pipes, washing lines, sheds and phone masts. Low leaves these out
- [x] Cars made in Blender from an open model: hatchback, saloon and SUV with real panel shapes, cabin and lamps
- [x] People made in Blender from an open model: sculpted faces and hands, clothes that fall by the cloth solver. 0.9 MB
- [x] Street walls with modelled window frames, grilles, doors, shutters, air conditioners, balcony plants, chairs and crates near the viewer (40 m on Medium, 75 on High, 130 on Ultra; Low keeps the painted ones). 0.6 MB
- [x] Autos, two-wheelers, buses and vans with soft shade worked out in Blender
- [ ] The new surfaces, trees, people, vehicles and landmarks in the Blender render, which keeps the earlier ones

## Not verified yet
- Speed of the Blender models on real graphics chips. Drawn in turn with the version before on the software renderer: High 5% slower, Medium 2%, Low 8%.
- Speed of the new landmarks, wires and roof clutter on real graphics chips. Drawn in turn with the version before on the software renderer: High 8 to 10% slower, Medium about 6%, Low the same.
- The road side of Orion Mall, which was not in the footage used for reference.
- Speed of the new people and vehicles on real graphics chips. Drawn in turn with the version before on the software renderer: High 2% slower, Medium 2 to 3% faster, Low 6% slower.
- Speed of the new trees on real graphics chips. Drawn in turn with the version before on the software renderer, High and Medium take the same time; Low takes 6% longer in an open street and up to 28% longer under trees.
- Frame rate with the new streets, people and vehicles. The version before it ran smoothly on a MacBook Air. Development runs on a software renderer, so the quality tiers are tuned by triangle and draw-call counts.
- How the soundtrack and city sounds feel to a listener. Levels, tuning and distance response are measured by tests.
- Touch controls on a physical phone. They were tested in an emulated one.
