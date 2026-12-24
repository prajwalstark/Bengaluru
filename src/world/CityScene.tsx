import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { bindInput, endInputStep } from '../controllers/input';
import { rig } from '../controllers/CameraController';
import { flight } from '../controllers/FlightController';
import { QUALITY } from '../performance/LODManager';
import { WorldStreaming } from '../performance/WorldStreaming';
import { params, useWorld } from '../state/worldStore';
import { Buildings } from './Buildings';
import { clock, engine, stepSystems } from './engine';
import { Environment } from './Environment';
import { initMaterials } from './materials';
import { Roads } from './Roads';
import { Terrain } from './Terrain';
import { world } from './WorldData';

function Loop() {
  const { gl, scene, camera, size } = useThree();
  const quality = useWorld((s) => s.quality);
  useEffect(() => {
    engine.renderer = gl; engine.scene = scene; engine.camera = camera as THREE.PerspectiveCamera;
    return bindInput(gl.domElement);
  }, [gl, scene, camera]);
  useEffect(() => { engine.streaming.setQuality(QUALITY[quality]) }, [quality]);
  useEffect(() => { gl.setPixelRatio(Math.min(QUALITY[quality].pixelRatio, Math.max(1, devicePixelRatio))) }, [gl, quality, size]);
  const boot = useRef(true);
  useFrame((_, delta) => {
    if (clock.fixed) return; // the film renderer steps time itself
    engine.renderer ??= gl;
    engine.camera ??= camera as THREE.PerspectiveCamera;
    const dt = Math.min(delta, 0.1);
    rig.update(dt); endInputStep();
    engine.streaming.update(engine.camera.position, clock.t);
    stepSystems(dt);
    gl.render(scene, camera);
    if (boot.current && engine.streaming.chunks.size > 12) { boot.current = false; useWorld.getState().set({ ready: true }) }
  }, 1);
  return null;
}

export function CityScene() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const t = world.terrain;
    initMaterials('/data/satellite.jpg', [t.x0, t.z0, (t.nx - 1) * t.cell, (t.nz - 1) * t.cell]);
    engine.streaming = new WorldStreaming(false);
    // opening view: south-west of Brigade Gateway looking across the lake towers
    const p = params.get('cam')?.split(',').map(Number) ?? [820, 0, -1650, -0.75, -0.3, 170];
    flight.pose.pos.set(p[0], world.h(p[0], p[2]) + (p[5] || 0) + (p[1] || 0), p[2]);
    rig.register('fly', flight);
    rig.pose.pos.copy(flight.pose.pos); rig.pose.quat.setFromEuler(new THREE.Euler(p[4], p[3], 0, 'YXZ'));
    rig.switchTo('fly', 0);
    setOk(true);
    return () => engine.streaming.dispose();
  }, []);
  if (!ok) return null;
  return (
    <Canvas
      shadows={{ type: THREE.PCFShadowMap }}
      gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.0 }}
      camera={{ fov: 58, near: 0.5, far: 14000 }}
      style={{ position: 'absolute', inset: 0, touchAction: 'none' }}
    >
      <Environment />
      <Terrain />
      <Roads />
      <Buildings />
      <Loop />
    </Canvas>
  );
}
