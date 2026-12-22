import * as THREE from 'three/webgpu';
import { float, mix, positionGeometry, sin, smoothstep, time, uv, vec3, vec4 } from 'three/tsl';

/** A flame's height as a share of its candle's height. */
export const FLAME_SHARE = 0.2;

/** A teardrop one unit tall, standing on its base. */
export function flameGeometry(): THREE.BufferGeometry {
  const profile: ReadonlyArray<readonly [number, number]> = [[0, 0], [0.11, 0.05], [0.175, 0.18], [0.16, 0.36], [0.095, 0.62], [0.035, 0.85], [0, 1]];
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 10);
}

/**
 * Deep orange at the wick, pale gold above. The studio has no bloom to colour the air around a flame, so there the
 * flame itself carries a deeper gold.
 */
export function flameHeart(studio = false): THREE.MeshBasicNodeMaterial {
  const heart = new THREE.MeshBasicNodeMaterial();
  const [root, tip] = studio ? [vec3(1.0, 0.22, 0.02), vec3(1.0, 0.6, 0.13)] : [vec3(1.0, 0.36, 0.06), vec3(1.0, 0.86, 0.5)];
  heart.colorNode = mix(root, tip, smoothstep(0.02, 0.5, positionGeometry.y)).mul(studio ? 2.2 : 1.5);
  return heart;
}

/** One halo sprite per wick; it is light, not a part of the item, so nothing that measures the item may count it. */
function halo(size: number): THREE.Sprite {
  const glow = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  const near = smoothstep(1.0, 0.0, uv().sub(0.5).length().mul(2));
  // Blended, not added: on the shop's transparent pictures an added light would leave a black square.
  glow.colorNode = vec4(vec3(1.0, 0.4, 0.07), near.mul(near).mul(0.55));
  const sprite = new THREE.Sprite(glow);
  sprite.scale.setScalar(size);
  return sprite;
}

/**
 * Lights the wicks of a single model for the shop's studio: a small flame at every `FX_flame` marker. (In a room,
 * OfferingField draws the flames of all offerings together.) Gives back how many burn.
 */
export function lightWicks(model: THREE.Object3D, still: boolean): number {
  model.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const tall = FLAME_SHARE * Math.max(size.y, size.x * 0.95);
  const wicks: THREE.Object3D[] = [];
  model.traverse((node) => {
    if (node.name.startsWith('FX_flame')) wicks.push(node);
  });
  wicks.forEach((wick, i) => {
    const heart = flameHeart(true);
    if (!still) {
      const beat = sin(time.mul(8.3).add(i * 2.4)).mul(sin(time.mul(5.1).add(i * 4.1)));
      const lean = sin(time.mul(2.2).add(i * 1.9)).mul(0.05).mul(positionGeometry.y);
      heart.positionNode = positionGeometry.mul(vec3(1, float(1).add(beat.mul(0.12)), 1)).add(vec3(lean, 0, 0));
    }
    const flame = new THREE.Mesh(flameGeometry(), heart);
    flame.name = 'flame';
    const glow = halo(4.2);
    glow.name = 'flame';
    glow.position.y = 0.42;
    flame.add(glow);
    const own = tall / Math.max(1e-6, wick.getWorldScale(new THREE.Vector3()).y); // a marker may sit in a scaled parent
    flame.position.y = -0.06 * own;
    flame.scale.setScalar(own);
    wick.add(flame);
  });
  return wicks.length;
}
