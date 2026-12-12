import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  abs,
  atan,
  clamp,
  float,
  floor,
  fract,
  fwidth,
  hash,
  length,
  max,
  mix,
  normalWorldGeometry,
  positionWorld,
  pow,
  smoothstep,
  step,
  time,
  vec2,
  vec3,
} from 'three/tsl';

type F = Node<'float'>;

/** hash() wants a positive seed. */
const rnd = (seed: F): F => hash(seed.add(4096)) as unknown as F;

export interface LivingCircuitOptions {
  /** Traces per metre. */
  density: number;
  /** For round rooms: unroll the wall around the vertical axis at this radius. */
  unrollRadius?: number;
  trace: string;
  gold: string;
  strength: number;
  still?: boolean;
}

/**
 * Circuit traces that live: lanes run down the wall, turn together at 45 degrees, end in round solder
 * points, and light travels along them. Drawn entirely in the shader from world position (no picture).
 */
export function createLivingCircuitMaterial(src: THREE.MeshStandardMaterial, o: LivingCircuitOptions): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = src.name;
  m.color.copy(src.color);
  m.map = src.map;
  m.normalMap = src.normalMap;
  m.roughnessMap = src.roughnessMap;
  m.metalnessMap = src.metalnessMap;
  m.roughness = src.roughness;
  m.metalness = src.metalness;
  m.vertexColors = src.vertexColors;
  m.side = src.side;

  const n = abs(normalWorldGeometry);
  const w = positionWorld;
  const across = o.unrollRadius
    ? atan(w.x, w.z.negate()).mul(o.unrollRadius)
    : n.x.greaterThan(n.z).select(w.z, w.x);
  const flat = n.y.greaterThan(0.6);
  const px = (flat.select(w.x, across) as unknown as F).mul(o.density);
  const py = (flat.select(w.z, w.y.negate()) as unknown as F).mul(o.density);

  // All lanes turn together, so no trace ever crosses another.
  const BLOCK = 9;
  const block = floor(py.div(BLOCK)) as unknown as F;
  const along = py.sub(block.mul(BLOCK));
  const shift0 = floor(rnd(block).mul(5)).sub(2);
  const shift1 = floor(rnd(block.add(1)).mul(5)).sub(2);
  const run = max(abs(shift1.sub(shift0)), float(0.001));
  const x = px.add(mix(shift0, shift1, clamp(along.sub(3).div(run), 0, 1)));
  const lane = floor(x) as unknown as F;
  const u = x.sub(lane).sub(0.5);

  // Each lane is cut into pieces; some pieces are missing.
  const pieceLen = rnd(lane.mul(3)).mul(7).add(5);
  const v = py.add(rnd(lane.add(17)).mul(20));
  const piece = floor(v.div(pieceLen)) as unknown as F;
  const at = v.sub(piece.mul(pieceLen));
  const end = pieceLen.sub(0.7);
  const id = lane.mul(13).add(piece.mul(7)) as unknown as F;
  const present = step(0.4, rnd(id.add(3)));

  const px1 = fwidth(px).mul(0.8);
  const line = float(1)
    .sub(smoothstep(float(0.07).sub(px1), float(0.07).add(px1), abs(u)))
    .mul(step(0.6, at))
    .mul(step(at, end));
  const dot = float(1).sub(smoothstep(float(0.2).sub(px1), float(0.2).add(px1), length(vec2(u, at.sub(end)))));
  const faraway = smoothstep(0.75, 0.3, px1);

  const clock = o.still ? float(0) : time;
  const beat = fract(v.mul(0.055).sub(clock.mul(rnd(lane.add(51)).mul(0.22).add(0.1))).add(rnd(lane.add(7))));
  const pulse = pow(beat, 14);
  const dim = rnd(id.add(29)).mul(0.34).add(0.1);
  const t = new THREE.Color(o.trace);
  const g = new THREE.Color(o.gold);
  const tone = mix(vec3(t.r, t.g, t.b), vec3(g.r, g.g, g.b), step(0.84, rnd(lane.add(91))));
  const light = line.mul(dim.add(pulse.mul(2.2))).add(dot.mul(dim.mul(1.4).add(pulse.mul(2.6))));
  m.emissiveNode = tone.mul(light).mul(present).mul(faraway).mul(o.strength);
  return m;
}
