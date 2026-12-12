import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import { abs, atan, attribute, clamp, cos, float, floor, fract, length, max, mix, mod, positionLocal, sin, smoothstep, step, time, uv, varying, vec3 } from 'three/tsl';

type F = Node<'float'>;
const RED = new THREE.Color('#b31942');
const WHITE = new THREE.Color('#f6f3ec');
const NAVY = new THREE.Color('#14295c');
const v3 = (c: THREE.Color) => vec3(c.r, c.g, c.b);

/** 1 inside a five-pointed star of radius `r`, centred at 0, pointing up. */
function star(dx: F, dy: F, r: number): F {
  const fifth = (Math.PI * 2) / 5;
  const a = atan(dx, dy);
  const folded = abs(mod(a.add(Math.PI * 2 + fifth / 2), fifth).sub(fifth / 2));
  // The straight edge from a point (1, 0°) to a valley (0.382, 36°), in polar form.
  const edge = float(0.2245 * r).div(cos(folded).mul(0.2245).add(sin(folded).mul(0.691)));
  const d = length(vec3(dx, dy, 0));
  return smoothstep(r * 0.06, -r * 0.06, d.sub(edge)) as unknown as F;
}

/** Thirteen stripes and fifty stars, drawn in the shader on a plane of 1.9 : 1, waving from its left edge. */
export function createFlagMaterial(opts: { phase: number; still: boolean; flutter?: number }): THREE.MeshStandardNodeMaterial {
  const p = uv();
  const u = p.x as unknown as F;
  const down = float(1).sub(p.y) as unknown as F;
  const stripe = mod(floor(down.mul(13)), 2);
  const field = mix(v3(RED), v3(WHITE), stripe);

  const inCanton = step(u, 0.4).mul(step(down, 7 / 13));
  const cx = u.div(0.4).mul(12);
  const cy = down.div(7 / 13).mul(10);
  const col = clamp(floor(cx.add(0.5)), 1, 11);
  const row = clamp(floor(cy.add(0.5)), 1, 9);
  const here = float(1).sub(mod(col.add(row), 2)); // fifty of the ninety-nine crossings
  const s = star(cx.sub(col).mul(0.0633) as unknown as F, row.sub(cy).mul(0.05385) as unknown as F, 0.0308).mul(here);
  const colour = mix(field, mix(v3(NAVY), v3(WHITE), s), inCanton);

  const t = opts.still ? float(0.6) : time.mul(3).add(opts.phase);
  const wave = sin(u.mul(8).sub(t)).mul(0.07).add(sin(u.mul(15).sub(t.mul(1.5)).add(p.y.mul(2))).mul(0.022)).mul(u).mul(opts.flutter ?? 1);
  const slope = cos(u.mul(8).sub(t)).mul(u);

  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.78, metalness: 0 });
  m.positionNode = positionLocal.add(vec3(0, u.mul(u).mul(-0.05), wave));
  const shade = float(0.9).add(slope.mul(0.22));
  m.colorNode = colour.mul(shade);
  m.emissiveNode = colour.mul(shade).mul(0.16);
  return m;
}

/** A pleated half-round fan: navy heart, white ring, red rim. */
export function createBuntingMaterial(): THREE.MeshStandardNodeMaterial {
  const p = uv().sub(0.5).mul(2);
  const r = length(p) as unknown as F;
  const pleat = sin(atan(p.y, p.x).mul(26)).mul(0.14).add(0.92);
  const colour = mix(mix(v3(NAVY), v3(WHITE), step(0.4, r)), v3(RED), step(0.7, r));
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.8, metalness: 0 });
  m.colorNode = colour.mul(pleat);
  m.emissiveNode = colour.mul(pleat).mul(0.14);
  return m;
}

/** Slow fireworks in red, white and blue: one draw call. */
export function createFireworks(opts: { still: boolean }): { mesh: THREE.Mesh; dispose: () => void } {
  const BURSTS = 7;
  const SPARKS = 90;
  const n = BURSTS * SPARKS;
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geo.setIndex(quad.getIndex());
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  geo.instanceCount = n;
  const dir = new Float32Array(n * 3);
  const burst = new Float32Array(n * 4);
  const tint = new Float32Array(n * 3);
  const palette = [new THREE.Color('#ff5560'), new THREE.Color('#fff4e0'), new THREE.Color('#6fa3ff')];
  for (let i = 0; i < n; i++) {
    const b = Math.floor(i / SPARKS);
    const y = 1 - (2 * ((i % SPARKS) + 0.5)) / SPARKS;
    const a = i * 2.39996;
    const k = Math.sqrt(1 - y * y);
    dir.set([Math.cos(a) * k, y, Math.sin(a) * k], i * 3);
    burst.set([-10.5 + b * 3.5, 5.6 + ((b * 37) % 5) * 0.7, -15 - ((b * 13) % 4), (b * 0.381) % 1], i * 4);
    const c = palette[b % 3];
    tint.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('aDir', new THREE.InstancedBufferAttribute(dir, 3));
  geo.setAttribute('aBurst', new THREE.InstancedBufferAttribute(burst, 4));
  geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
  return { mesh: buildSparks(geo, opts.still), dispose: () => { geo.dispose(); quad.dispose(); } };
}

function buildSparks(geo: THREE.InstancedBufferGeometry, still: boolean): THREE.Mesh {
  const aDir = attribute('aDir', 'vec3') as unknown as Node<'vec3'>;
  const aBurst = attribute('aBurst', 'vec4') as unknown as Node<'vec4'>;
  const aTint = attribute('aTint', 'vec3') as unknown as Node<'vec3'>;
  const age = still ? float(0.3) : fract(time.div(4.6).add(aBurst.w));
  const out = float(1).sub(float(2.718).pow(age.mul(-5)));
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const size = max(float(1).sub(age), 0.05).mul(0.27);
  m.positionNode = aBurst.xyz
    .add(aDir.mul(out).mul(2.6))
    .add(vec3(0, age.mul(age).mul(-1.6), 0))
    .add(vec3(positionLocal.x, positionLocal.y, 0).mul(size));
  const dot = smoothstep(0.5, 0.05, length(uv().sub(0.5)));
  const fade = float(1).sub(age).pow(1.4).mul(smoothstep(0, 0.02, age));
  m.colorNode = varying(aTint).mul(dot).mul(varying(fade)).mul(3.8);
  const mesh = new THREE.Mesh(geo, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}
