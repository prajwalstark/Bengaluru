import { cityAudio, scenesOf } from '../audio/CityAudio';
import { composeScore, wav } from '../audio/Score';
import { exportScene } from '../cinematic/SceneExport';
import { exportFilm, FilmStage } from '../cinematic/VideoExporter';
import { useFilm } from '../cinematic/filmStore';
import { drone, film } from '../cinematic/DroneCamera';
import { compiled } from '../cinematic/FlightPath';
import { defaultFilm, TOURS } from '../cinematic/Storyboard';
import { stepSystems } from '../world/engine';
import { photosReady } from '../world/photo';
import { leavesReady } from '../world/trees';
import { contact, renderFrame } from '../world/render';
import * as modes from '../controllers/modes';
import { walk } from '../controllers/WalkController';
import { drive } from '../controllers/DriveController';
import { earth } from '../controllers/EarthController';
import { input } from '../controllers/input';
import { physics } from '../physics/PhysicsWorld';
import { planRoute } from '../navigation/RoutePlanner';
import { nearby, search } from '../navigation/Search';
import { describe, pick } from '../world/picking';
import { useWorld } from '../state/worldStore';
import { clock, engine } from '../world/engine';
import { agentLayer, pedSim, trafficSim } from '../world/Agents';
import { environment } from '../world/Environment';
import { metroSim } from '../world/Landmarks';
import { lens } from '../world/render';
import { world } from '../world/WorldData';
import { PROP_SOLID, propsOf, streetProps } from '../world/StreetProps';
import { shopCanvas } from '../world/shopSheet';
import { roadNet } from '../navigation/RoadNet';
import * as jobs from '../game/Jobs';
import { rig } from '../controllers/CameraController';
import { flight } from '../controllers/FlightController';

/** Handle for the automated tests and the film renderer. */
export function installDebug() {
  (window as unknown as { twin: unknown }).twin = { store: useWorld, engine, clock, rig, flight, agentLayer, trafficSim, pedSim, metroSim, world: () => world, lens, environment, walk, drive, earth, modes, jobs, streetProps, propsOf, PROP_SOLID, roadNet, shopCanvas, physics, planRoute, input, search, nearby, pick, describe, cityAudio, scoreWav: (f: Parameters<typeof scenesOf>[0], a: number, b: number) => { const [l, r] = composeScore(f.shots.reduce((q, s) => q + s.duration, 0), scenesOf(f)); return wav([l.subarray(a * 48000, b * 48000), r.subarray(a * 48000, b * 48000)]) }, exportFilm, exportScene, FilmStage, useFilm, drone, film, compiled, defaultFilm, TOURS, film_: { stepSystems, renderFrame, contact, photosReady: () => photosReady() && leavesReady() } };
}
