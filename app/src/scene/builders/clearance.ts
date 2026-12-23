import * as THREE from 'three/webgpu';

/** Rings turn round their middle, so only the distance from it counts. Depths are kept in steps of this many metres. */
const STEP = 0.02;
const STEPS = 90;

/** How far something reaches along z, at each distance from the z axis; -Infinity where there is nothing. */
export type Reach = Float32Array;
export const nothing = (): Reach => new Float32Array(STEPS).fill(-Infinity);

/** Every point that is really drawn under `root`, in the space of `toPlane`. */
function eachPoint(root: THREE.Object3D, toPlane: THREE.Matrix4, visit: (v: THREE.Vector3) => void): void {
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  root.traverseVisible((o) => {
    const at = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry.getAttribute('position') : undefined;
    if (!at) return;
    // A split model shares its points between both halves: only those its own triangles use are really there.
    const index = (o as THREE.Mesh).geometry.getIndex();
    m.multiplyMatrices(toPlane, o.matrixWorld);
    for (let i = 0; i < (index?.count ?? at.count); i++) visit(v.fromBufferAttribute(at, index ? index.getX(i) : i).applyMatrix4(m));
  });
}

/** Adds everything visible under `root` to `reach`. `side` 1: how far it comes forward; -1: how far it goes back. */
export function addReach(reach: Reach, root: THREE.Object3D, toPlane: THREE.Matrix4, side: 1 | -1): Reach {
  eachPoint(root, toPlane, (v) => {
    const step = Math.floor(Math.hypot(v.x, v.y) / STEP);
    if (step < STEPS) reach[step] = Math.max(reach[step], side * v.z);
  });
  return reach;
}

/** The z at which a lamp keeps `room` metres from the body, or its own z if that is already enough: a lamp that is too near burns a white spot. */
export function lampZ(lamp: THREE.Vector3, body: THREE.Object3D, toPlane: THREE.Matrix4, room = 0.55): number {
  let z = lamp.z;
  eachPoint(body, toPlane, (v) => {
    const beside = Math.hypot(v.x - lamp.x, v.y - lamp.y);
    if (beside < room) z = Math.max(z, v.z + Math.sqrt(room * room - beside * beside));
  });
  return z;
}

/** How far the body has to come forward so that nothing of it touches the ring. `slack`: neighbours looked at, in steps. */
export function wayOut(ring: Reach, body: Reach, gap = 0.04, slack = 3): number {
  let way = 0;
  for (let i = 0; i < STEPS; i++) {
    if (ring[i] === -Infinity) continue;
    for (let k = Math.max(0, i - slack); k <= Math.min(STEPS - 1, i + slack); k++) way = Math.max(way, ring[i] + body[k] + gap);
  }
  return way;
}
