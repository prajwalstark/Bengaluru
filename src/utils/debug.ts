import { exportFilm, FilmStage } from '../cinematic/VideoExporter';
import { useFilm } from '../cinematic/filmStore';
import { drone, film } from '../cinematic/DroneCamera';
import { compiled } from '../cinematic/FlightPath';
import { defaultFilm } from '../cinematic/Storyboard';
import { stepSystems } from '../world/engine';
import { renderFrame } from '../world/render';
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
import { pedSim, trafficSim } from '../world/Agents';
import { environment } from '../world/Environment';
import { metroSim } from '../world/Landmarks';
import { lens } from '../world/render';
import { world } from '../world/WorldData';
import { rig } from '../controllers/CameraController';
import { flight } from '../controllers/FlightController';

/** Handle for the automated tests and the film renderer. */
export function installDebug() {
  (window as unknown as { twin: unknown }).twin = { store: useWorld, engine, clock, rig, flight, trafficSim, pedSim, metroSim, world: () => world, lens, environment, walk, drive, earth, modes, physics, planRoute, input, search, nearby, pick, describe, exportFilm, FilmStage, useFilm, drone, film, compiled, defaultFilm, film_: { stepSystems, renderFrame } };
}
