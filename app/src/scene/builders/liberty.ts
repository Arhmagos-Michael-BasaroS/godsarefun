import * as THREE from 'three/webgpu';
import type { SpaceKind } from '../types';
import { createBuntingMaterial, createFireworks, createFlagMaterial } from '../tsl/flag';

export interface LibertyHandle {
  group: THREE.Group;
  dispose: () => void;
}

/** S11, Stars & Stripes: waving flags, pleated bunting and slow fireworks, for each of the three spaces. */
export function createLibertyDecor(spaceKind: SpaceKind, gold: THREE.Material, still: boolean): LibertyHandle {
  const group = new THREE.Group();
  group.name = 'StarsAndStripes';
  const trash: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(d: T): T => {
    trash.push(d);
    return d;
  };

  const flagGeo = keep(new THREE.PlaneGeometry(1.9, 1, 40, 10).translate(0.95, 0, 0));
  const poleGeo = keep(new THREE.CylinderGeometry(0.018, 0.026, 1, 10).translate(0, 0.5, 0));
  const ballGeo = keep(new THREE.SphereGeometry(0.06, 16, 12));
  /** A flag on a pole: `h` is the pole, `w` the height of the cloth. */
  const flag = (x: number, y: number, z: number, h: number, w: number, phase: number) => {
    const away = Math.sign(x); // the pair flies outwards, the stars beside the pole
    const pole = new THREE.Mesh(poleGeo, gold);
    pole.position.set(x, y, z);
    pole.scale.set(h * 0.42, h, h * 0.42);
    const ball = new THREE.Mesh(ballGeo, gold);
    ball.position.set(x, y + h, z);
    ball.scale.setScalar(h * 0.36);
    const cloth = new THREE.Mesh(flagGeo, keep(createFlagMaterial({ phase, still })));
    cloth.position.set(x + away * h * 0.008, y + h - w * 0.56, z);
    cloth.rotation.y = away < 0 ? Math.PI : 0;
    cloth.scale.setScalar(w);
    for (const m of [pole, ball, cloth]) {
      m.castShadow = true;
      group.add(m);
    }
  };

  /** A flag hung from its short edge, the stars at the upper left. */
  const hang = (x: number, y: number, z: number, w: number, phase: number) => {
    const g = keep(new THREE.PlaneGeometry(1, 1.9, 10, 40).translate(0, -0.95, 0));
    const at = g.getAttribute('position');
    const uvs = g.getAttribute('uv');
    for (let i = 0; i < at.count; i++) uvs.setXY(i, -at.getY(i) / 1.9, 0.5 - at.getX(i));
    const cloth = new THREE.Mesh(g, keep(createFlagMaterial({ phase, still, flutter: 0.4 })));
    cloth.position.set(x, y, z);
    cloth.rotation.y = -Math.sign(x) * 0.3;
    cloth.scale.setScalar(w);
    cloth.castShadow = true;
    const rod = new THREE.Mesh(poleGeo, gold);
    rod.position.set(x - w * 0.56 * Math.cos(0.3), y, z - Math.sign(x) * w * 0.56 * Math.sin(0.3));
    rod.rotation.set(0, cloth.rotation.y, -Math.PI / 2);
    rod.scale.set(0.9, w * 1.12, 0.9);
    group.add(cloth, rod);
  };

  const fanGeo = keep(new THREE.CircleGeometry(0.5, 40, Math.PI, Math.PI));
  const fanMat = keep(createBuntingMaterial());
  const bunting = (xs: number[], y: number, z: number, size: number, bend?: (x: number) => [number, number]) => {
    const mesh = new THREE.InstancedMesh(fanGeo, fanMat, xs.length);
    const d = new THREE.Object3D();
    xs.forEach((x, i) => {
      const [zz, turn] = bend ? bend(x) : [z, 0];
      d.position.set(x, y, zz);
      d.rotation.set(0, turn, 0);
      d.scale.setScalar(size);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
    });
    keep(mesh);
    group.add(mesh);
  };

  if (spaceKind === 'shrine') {
    flag(-3.4, 0, -0.9, 3.9, 0.98, 0);
    flag(3.4, 0, -0.9, 3.9, 0.98, 1.7);
    bunting([-2.65, -1.6, -0.53, 0.53, 1.6, 2.65], 2.98, -0.66, 1.0);
    const fire = createFireworks({ still });
    trash.push(fire);
    keep(fire.mesh.material as THREE.Material);
    group.add(fire.mesh);
  } else if (spaceKind === 'temple') {
    hang(-1.95, 3.72, -4.45, 0.66, 0);
    hang(1.95, 3.72, -4.45, 0.66, 1.7);
    const R = 5.35;
    const ring = [-0.86, -0.66, -0.24, 0.24, 0.66, 0.86].map((a) => Math.sin(a) * R);
    bunting(ring, 4.5, 0, 1.25, (x) => [-Math.sqrt(R * R - x * x), -Math.asin(x / R)]);
  } else {
    flag(-0.8, 0.72, 0.02, 0.27, 0.1, 0);
    flag(0.8, 0.72, 0.02, 0.27, 0.1, 1.7);
    bunting([-1.08, -0.82, -0.56, 0.56, 0.82, 1.08], 0.668, 0.1, 0.25);
  }
  return { group, dispose: () => trash.forEach((t) => t.dispose()) };
}
