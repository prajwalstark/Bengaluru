import { useWorld } from '../state/worldStore';
import { clock, engine } from '../world/engine';
import { rig } from '../controllers/CameraController';
import { flight } from '../controllers/FlightController';

/** Handle for the automated tests and the film renderer. */
export function installDebug() {
  (window as unknown as { twin: unknown }).twin = { store: useWorld, engine, clock, rig, flight };
}
