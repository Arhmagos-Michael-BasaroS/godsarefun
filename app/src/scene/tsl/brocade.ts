import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import { abs, float, fract, fwidth, max, mix, positionLocal, normalLocal, smoothstep, sin, vec2, vec3 } from 'three/tsl';

type F = Node<'float'>;

/** Woven cloth with a gold diamond lattice, drawn in the shader: no picture to download. */
export function createBrocadeMaterial(src: THREE.MeshStandardMaterial, cloth: string, thread: string): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = src.name;
  m.vertexColors = src.vertexColors;
  m.side = src.side;

  const p = positionLocal;
  const n = abs(normalLocal);
  // Lying cloth is drawn from x and z, hanging cloth from x and y.
  const q = vec2(p.x, mix(p.y, p.z, n.y.greaterThan(0.6).select(float(1), float(0)))).mul(11);
  const line = (v: F, width: number): F => {
    const d = abs(fract(v).sub(0.5));
    const aa = max(fwidth(v), float(0.001));
    return smoothstep(float(width).add(aa), float(width).sub(aa), d) as unknown as F;
  };
  const a = q.x.add(q.y) as unknown as F;
  const b = q.x.sub(q.y) as unknown as F;
  const lattice = max(line(a, 0.035), line(b, 0.035));
  // A small knot in the heart of every diamond.
  const knot = smoothstep(0.17, 0.11, max(abs(fract(a.add(0.5)).sub(0.5)), abs(fract(b.add(0.5)).sub(0.5))));
  const gold = max(lattice.mul(0.8), knot) as unknown as F;
  const weave = sin(q.x.mul(60)).mul(sin(q.y.mul(60))).mul(0.06).add(1);

  const c = new THREE.Color(cloth);
  const t = new THREE.Color(thread);
  m.colorNode = mix(vec3(c.r, c.g, c.b).mul(weave), vec3(t.r, t.g, t.b), gold);
  m.roughnessNode = mix(float(0.86), float(0.34), gold);
  m.metalnessNode = gold.mul(0.85);
  return m;
}
