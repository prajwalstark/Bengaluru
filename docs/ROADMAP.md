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
- [ ] 62 second film
- [ ] MP4 export at 1080p and 4K

## Phase 5: Optimisation and polish
- [x] LOD, quality tiers, adaptive resolution
- [x] Positional audio
- [x] Interface pass, touch controls
- [x] Browser test suite
