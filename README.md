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
| Drone Tour (4) | Space plays the film, E edits the path in 3D |
| Earth (5) | Drag, wheel to zoom at the cursor, right-drag to tilt; 2D map and satellite drape |

`/` opens search. Click any building for its height, where that height came from, and its footprint source.
Routes follow the mapped road graph with one-way streets and turn bans, and "Follow for me" drives or walks them.

## Things to do

Press `G` or the Play button.

- **Auto rides:** pick up a waiting passenger, drive them on Bengaluru's own meter rate, and earn a tip for a smooth, punctual trip.
- **Food deliveries:** collect from a mapped kitchen and make three drops by motorcycle.
- **Timed drives:** three courses between landmarks with gates to pass and gold, silver and bronze times.
- **Off the helipad:** a flight from the roof of the World Trade Center, round the temples and back.
- **Landmark hunt:** find all 21 landmarks from their clues with the place names switched off.

"Follow for me" works on rides and deliveries, but it earns no tip and a timed drive done that way does not count. Scores stay in your browser.

Tree positions come from the map and from satellite greenery; their species are a typical Bengaluru mix. Shop signs, goods and everything standing on the pavements are invented, because the map does not record them. Streets, buildings and heights are real; [docs/DATA.md](docs/DATA.md) lists which is which.

On a touch screen a thumb stick replaces the keys. Sound is off until you turn it on in Settings, where each source has its own volume.

## The film

Drone Tour plays a 62 second film of twelve shots along the corridor. Two more routes, a corridor flight and a landmark circuit, are under "Start from". In **Edit path** you can drag waypoints in the city (Shift for height, Alt-click to add), change the camera move, subject, lens, easing, light, weather and captions, drag shot edges on the timeline, and save or load the result as a file.

**Export** renders an MP4 (H.264, 30 fps, 1080p or 4K) one frame at a time, so the video is smooth however slow the computer is. With `npm run dev` it uses FFmpeg on your computer. Without FFmpeg it uses the encoder built into Chrome or Edge.

The same render runs from the command line and continues where it stopped if interrupted:

```bash
npm run render -- --size 1080p
```
```bash
npm run render -- --size 4k
```

On a computer without a graphics card, expect about 4 to 5 seconds per 1080p frame and 12 seconds per 4K frame: about 2.5 hours and 6 hours for the whole film. Add `--gpu` if you have one.

Useful options: `--quality medium`, `--from 15 --to 24`, `--film my-film.json`, `--silent` for no soundtrack. Files go to `output/`. The music and every sound effect are synthesised by the code in `src/audio`, so no recordings need a licence.

### Rendering with Blender

Blender can render the same film with true shadows, reflections and bounced light. It needs [Blender 5.3](https://www.blender.org) and FFmpeg.

```bash
npm run blender -- --size 1080p
```

The app writes out each shot (buildings, streets, trees, and every vehicle, train and person for every frame), Blender rebuilds it, and FFmpeg adds the titles and soundtrack. The app's own surface shaders are translated into Blender materials, so windows, shop fronts, signs and road paint match. Trees, people and vehicles in this render are the earlier models. Run the same command again after an interruption and it carries on.

It uses full ray tracing (Cycles, 24 samples), about 6 to 17 seconds per 1080p frame on a MacBook Air, or just over 5 hours for the whole film. On a Mac it keeps the computer awake, but closing the lid still pauses it.

Options: `--engine eevee` for the faster, less accurate engine, `--samples 64`, `--shots 4,7`, `--film my-film.json`, `--reuse` to skip the export. Allow 5 GB of disk space for the scene files, plus the frames. Two limits: falling rain is not drawn, and the live app itself still runs on Three.js, since Blender cannot run in a browser.

## Putting it online

The build is a plain static site of about 40 MB, with no server, database or keys. `render.yaml` describes it for [Render](https://render.com):

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/prajwalstark/Bengaluru)

Render then rebuilds the site on every push. Phones and tablets start on Medium or Low quality, computers on High, and the app lowers it by itself when frames drop. Any other static host works too: run `npm run build` and publish the `dist` folder at the root of a domain.

## Tests

```bash
npm test
```

This drives the real app in a headless browser: map accuracy, traffic rules, people and pavement items against building footprints, walking and driving, every job from start to score, the interface, the film's flight path against solid buildings, exports, and measured sound levels. The `gpu` suite makes shader maths as strict as on real graphics chips, checks that nothing turns black, that trees do not flare in the sun that cars seen close are clear, and that the surface and leaf photographs load. Name suites to run only those, such as `npm test -- film filmui`. The `corridor` suite drives the full 4.8 km and takes the longest.

See [docs/ROADMAP.md](docs/ROADMAP.md) for status and [docs/DATA.md](docs/DATA.md) for what is real, what is generated, and licences.
