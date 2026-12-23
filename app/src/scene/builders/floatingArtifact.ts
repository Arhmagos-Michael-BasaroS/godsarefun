import * as THREE from 'three/webgpu';

/** Finds the empty height between a pedestal and the thing above it; null if they touch. */
export function findGap(geometry: THREE.BufferGeometry, minGap = 0.02): number | null {
  const pos = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (!pos || !index) return null;
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox as THREE.Box3;
  const h = max.y - min.y;
  const spans: Array<[number, number]> = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = pos.getY(index.getX(i));
    const b = pos.getY(index.getX(i + 1));
    const c = pos.getY(index.getX(i + 2));
    spans.push([Math.min(a, b, c), Math.max(a, b, c)]);
  }
  spans.sort((p, q) => p[0] - q[0]);
  let reach = min.y;
  let best: { at: number; size: number } | null = null;
  for (const [lo, hi] of spans) {
    const gap = lo - reach;
    if (gap > minGap * h && (!best || gap > best.size)) best = { at: reach + gap / 2, size: gap };
    reach = Math.max(reach, hi);
  }
  return best ? best.at : null;
}

/** Splits a model in two at a height: what stays below and what is above. */
export function splitAt(geometry: THREE.BufferGeometry, y: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const pos = geometry.getAttribute('position');
  const index = geometry.getIndex() as THREE.BufferAttribute;
  const below: number[] = [];
  const above: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    (pos.getY(tri[0]) < y ? below : above).push(...tri);
  }
  return [below, above].map((list) => {
    const g = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(geometry.attributes)) g.setAttribute(name, attr);
    g.setIndex(list);
    // The vertices are shared, so the box must come from this half's triangles only.
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (const i of list) box.expandByPoint(v.fromBufferAttribute(pos, i));
    g.boundingBox = box;
    return g;
  }) as [THREE.BufferGeometry, THREE.BufferGeometry];
}

export interface Floater {
  pivot: THREE.Object3D;
  restY: number;
  height: number;
  phase: number;
}

/** Lifts the upper part of a model off its pedestal, as if by magnets. Gives null if it has no gap. */
export function makeFloating(mesh: THREE.Mesh, phase: number, glow: string): Floater | null {
  const gap = findGap(mesh.geometry);
  if (gap === null || !mesh.parent) return null;
  const [below, above] = splitAt(mesh.geometry, gap);
  const box = above.boundingBox as THREE.Box3;
  const baseBox = below.boundingBox as THREE.Box3;
  const centre = box.getCenter(new THREE.Vector3());
  const height = box.max.y - box.min.y;

  const pivot = new THREE.Group();
  const upper = new THREE.Mesh(above, mesh.material);
  upper.castShadow = true;
  upper.receiveShadow = true;
  upper.position.copy(centre).negate();
  pivot.add(upper);
  pivot.position.copy(centre);
  const restY = centre.y + height * 0.07;
  mesh.geometry = below;
  mesh.add(pivot);

  // The field that carries it.
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry((box.max.x - box.min.x) * 0.36, height * 0.008, 8, 40).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(glow).multiplyScalar(1.6), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  ring.position.set(centre.x, baseBox.max.y + (box.min.y - baseBox.max.y) * 0.5, centre.z);
  mesh.add(ring);
  return { pivot, restY, height, phase };
}

export function animateFloater(f: Floater, t: number, motion: number): void {
  const s = t + f.phase;
  f.pivot.position.y = f.restY + Math.sin(s * 1.25) * f.height * 0.045 * motion;
  f.pivot.rotation.set(Math.sin(s * 0.9) * 0.05 * motion, Math.sin(s * 0.55) * 0.34 * motion, 0.05 + Math.sin(s * 0.75 + 1) * 0.07 * motion);
}

/** The turns of `animateFloater` at their widest, for whoever must know how much room a floating thing needs. */
export const FLOATER_EXTREMES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 0, 0.05],
  [0.05, 0.34, 0.12],
  [0.05, -0.34, -0.02],
  [-0.05, 0.34, -0.02],
  [-0.05, -0.34, 0.12],
];
