import { useMemo } from 'react';
import * as THREE from 'three';
import { terrainMaterial } from './materials';
import { world } from './WorldData';

/** Copernicus height field with the Sentinel-2 drape. Sits just under the detailed chunks and carries on 2 km past them. */
export function Terrain() {
  const mesh = useMemo(() => {
    const t = world.terrain, step = 2, nx = Math.floor((t.nx - 1) / step) + 1, nz = Math.floor((t.nz - 1) / step) + 1;
    const [X0, Z0, X1, Z1] = world.meta.bounds;
    const p = new Float32Array(nx * nz * 3), ix = new Uint32Array((nx - 1) * (nz - 1) * 6);
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = t.x0 + i * step * t.cell, z = t.z0 + j * step * t.cell;
      const inside = x > X0 - 1 && x < X1 + 1 && z > Z0 - 1 && z < Z1 + 1;
      p[k++] = x; p[k++] = t.h[j * step * t.nx + i * step] - (inside ? 1.6 : 0.1); p[k++] = z;
    }
    for (let j = 0, k = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      ix[k++] = a; ix[k++] = a + nx; ix[k++] = a + nx + 1; ix[k++] = a; ix[k++] = a + nx + 1; ix[k++] = a + 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, terrainMaterial);
    m.receiveShadow = true;
    return m;
  }, []);
  return <primitive object={mesh} />;
}
