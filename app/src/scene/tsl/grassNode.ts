import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  attribute, cos, exp, fract, uv, float, length, max, min, mix, positionGeometry, pow, sin, smoothstep, transformNormalToView, uniform, uniformArray, varying, vec2, vec3, normalize,
} from 'three/tsl';
import type { QualityTier, StyleId } from '../types';
import { STYLES } from '../styles';

type F = Node<'float'>;
type V2 = Node<'vec2'>;

// 16 m deep (6 m behind the Shrine, Arhmagos 13 Dec): the counts grew with the depth, so the meadow stays as thick.
const TUFTS: Record<QualityTier, number> = { ultra: 29700, balanced: 19400, lite: 8000 };
const TOUCHES = 12;
const POLLEN_PER_TOUCH = 8;
const TOUCH_GAP = 0.32;

const TIPS: Partial<Record<StyleId, string>> = {
  s2_ivory: '#a9c86a', s3_obsidian: '#3f7f86', s4_crimson: '#7da04a', s5_lagoon: '#9ccf6e', s6_cyber_violet: '#b06cf0', s7_cyber_blue: '#4fa8f0',
  s8_cogforge: '#d9a648', s9_circuiticus: '#3fd0c8', s10_voxel: '#79c94a',
};
const ROOTS: Partial<Record<StyleId, string>> = {
  s3_obsidian: '#0d2328', s6_cyber_violet: '#24103f', s7_cyber_blue: '#0c2340', s8_cogforge: '#3d2a10', s9_circuiticus: '#0c2c34',
};

/** Four crossed, tapered blades: one tuft, one unit tall. */
function tuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const rows = [0, 0.38, 0.72, 1];
  for (let b = 0; b < 4; b++) {
    const a = (b / 4) * Math.PI + 0.3;
    const ox = Math.cos(a * 3.1) * 0.16;
    const oz = Math.sin(a * 2.3) * 0.16;
    const tall = 0.72 + 0.28 * Math.abs(Math.sin(b * 2.4 + 1));
    const base = pos.length / 3;
    rows.forEach((y, r) => {
      const w = 0.055 * (1 - y) ** 0.75;
      const lean = y * y * 0.12;
      const push = (s: number) => pos.push(ox + Math.cos(a) * w * s - Math.sin(a) * lean, y * tall, oz + Math.sin(a) * w * s + Math.cos(a) * lean);
      if (r === rows.length - 1) push(0);
      else {
        push(-1);
        push(1);
      }
    });
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4, base + 3, base + 5, base + 4, base + 4, base + 5, base + 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export interface GrassHandle {
  group: THREE.Group;
  update: (nowSec: number, still: boolean) => void;
  /** The pointer brushes the grass. */
  brush: (x: number, z: number, nowSec: number) => void;
  /** A click: the grass bows away in a ring. */
  bow: (x: number, z: number, nowSec: number) => void;
  dispose: () => void;
}

/** A meadow you can touch: the blades part under the pointer, spring back, and light up where they were touched. */
export function createGrassField(opts: { styleId: StyleId; quality: QualityTier; groundMap: THREE.Texture | null }): GrassHandle {
  const st = STYLES[opts.styleId];
  const count = TUFTS[opts.quality];
  const tuft = tuftGeometry();
  const geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(tuft.getIndex());
  geo.setAttribute('position', tuft.getAttribute('position'));
  geo.instanceCount = count;

  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const root = new Float32Array(count * 4);
  const shape = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    let x = 0;
    let z = 0;
    for (let tries = 0; tries < 8; tries++) {
      const far = rnd() ** 1.35;
      x = (rnd() * 2 - 1) * (5 + far * 8);
      z = 10 - far * 16;
      // Not under the shrine itself.
      if (Math.abs(x) > 3.4 || z > 2.0) break;
    }
    const path = Math.min(1, Math.max(0, (Math.abs(x + Math.sin(z * 0.9) * 0.25) - 0.45) / 0.5));
    const patch = 0.5 + 0.5 * Math.sin(x * 1.7 + Math.sin(z * 1.3) * 1.4) * Math.sin(z * 1.1 + x * 0.6);
    root.set([x, z, rnd() * Math.PI * 2, rnd()], i * 4);
    shape.set([(0.13 + 0.17 * rnd() + 0.1 * patch) * (0.28 + 0.72 * path), 0.75 + 0.5 * rnd(), patch], i * 3);
  }
  geo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(root, 4));
  geo.setAttribute('aShape', new THREE.InstancedBufferAttribute(shape, 3));

  const uTime = uniform(0);
  const uPointer = uniform(new THREE.Vector3(0, 999, 0));
  const touches = Array.from({ length: TOUCHES }, () => new THREE.Vector4(0, 999, -99, 0));
  const uTouches = uniformArray(touches, 'vec4');

  const aRoot = attribute('aRoot', 'vec4') as unknown as Node<'vec4'>;
  const aShape = attribute('aShape', 'vec3') as unknown as Node<'vec3'>;
  const where = aRoot.xy as unknown as V2;
  const tall = aShape.x as unknown as F;
  const t = positionGeometry.y as unknown as F;

  // Wind rolls over the meadow in waves.
  const gust = sin(uTime.mul(1.1).add(where.x.mul(0.55)).add(where.y.mul(0.4))).mul(0.5).add(0.5);
  const flutter = sin(uTime.mul(3.1).add(aRoot.w.mul(30)).add(where.x.mul(2)));
  const wind = vec2(gust.mul(0.26).add(flutter.mul(0.05)), gust.mul(0.1).add(flutter.mul(0.04)));

  // Where it is touched, it leans away.
  let push: Node<'vec2'> = vec2(0, 0) as unknown as Node<'vec2'>;
  let lit: F = float(0) as unknown as F;
  const lean = (centre: Node<'vec2'>, radius: number, strength: F): void => {
    const d = where.sub(centre);
    const l = max(length(d), 0.02);
    const near = smoothstep(radius, 0.0, l);
    push = push.add(d.div(l).mul(near).mul(strength)) as unknown as Node<'vec2'>;
    lit = max(lit, near.mul(strength.abs())) as unknown as F;
  };
  lean(uPointer.xy as unknown as Node<'vec2'>, 1.15, uPointer.z.mul(1.15) as unknown as F);
  for (let k = 0; k < TOUCHES; k++) {
    const u = uTouches.element(k) as unknown as Node<'vec4'>;
    const age = max(uTime.sub(u.z), 0);
    lean(u.xy as unknown as Node<'vec2'>, 1.2, exp(age.mul(-1.05)).mul(cos(age.mul(4.2))).mul(u.w) as unknown as F);
  }

  const raw = wind.add(push);
  const len = length(raw);
  const bend = raw.mul(min(len, 0.95).div(max(len, 0.001)));
  const curve = pow(t, 1.6);
  const c = cos(aRoot.z);
  const s = sin(aRoot.z);
  const spread = aShape.y.mul(0.42);
  const lx = positionGeometry.x.mul(c).sub(positionGeometry.z.mul(s)).mul(spread);
  const lz = positionGeometry.x.mul(s).add(positionGeometry.z.mul(c)).mul(spread);
  const drop = float(1).sub(min(len, 0.95).mul(min(len, 0.95)).mul(t).mul(0.5));

  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.82, metalness: 0 });
  m.positionNode = vec3(
    where.x.add(lx).add(bend.x.mul(curve).mul(tall)),
    t.mul(tall).mul(drop),
    where.y.add(lz).add(bend.y.mul(curve).mul(tall)),
  );
  m.normalNode = transformNormalToView(normalize(vec3(bend.x.mul(0.5), 1, bend.y.mul(0.5))));

  const rgb = (hex: string) => {
    const k = new THREE.Color(hex);
    return vec3(k.r, k.g, k.b);
  };
  const tip = mix(rgb(TIPS[opts.styleId] ?? '#86b552'), rgb('#d8dc82'), varying(aShape.z.mul(aRoot.w).mul(0.55)));
  const height = varying(t);
  m.colorNode = mix(rgb(ROOTS[opts.styleId] ?? '#1c3a18'), tip, pow(height, 1.2));
  m.emissiveNode = rgb(st.accentGlow).mul(varying(lit).mul(height).mul(1.25));

  const blades = new THREE.Mesh(geo, m);
  blades.frustumCulled = false;
  blades.receiveShadow = true;

  // Pollen drifts up where the grass was touched.
  const pollenGeo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  pollenGeo.setIndex(quad.getIndex());
  pollenGeo.setAttribute('position', quad.getAttribute('position'));
  pollenGeo.setAttribute('uv', quad.getAttribute('uv'));
  pollenGeo.instanceCount = TOUCHES * POLLEN_PER_TOUCH;
  const speck = new Float32Array(TOUCHES * POLLEN_PER_TOUCH * 4);
  for (let i = 0; i < TOUCHES * POLLEN_PER_TOUCH; i++) speck.set([Math.floor(i / POLLEN_PER_TOUCH), rnd(), rnd(), rnd()], i * 4);
  pollenGeo.setAttribute('aSpeck', new THREE.InstancedBufferAttribute(speck, 4));
  const aSpeck = attribute('aSpeck', 'vec4') as unknown as Node<'vec4'>;
  const from = uTouches.element(aSpeck.x.toInt()) as unknown as Node<'vec4'>;
  const since = max(uTime.sub(from.z), 0);
  const angle = aSpeck.y.mul(6.283);
  const reach = aSpeck.z.mul(0.55).add(since.mul(0.12));
  const pollen = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  pollen.positionNode = vec3(
    from.x.add(cos(angle).mul(reach)).add(sin(since.mul(2.2).add(angle)).mul(0.07)),
    since.mul(aSpeck.w.mul(0.35).add(0.3)).add(0.16),
    from.y.add(sin(angle).mul(reach)),
  ).add(vec3(positionGeometry.x, positionGeometry.y, 0).mul(aSpeck.z.mul(0.035).add(0.035)));
  const alive = exp(since.mul(-1.1)).mul(smoothstep(0, 0.15, since)).mul(float(0.7).add(fract(aSpeck.w.mul(7)).mul(0.6)));
  pollen.colorNode = mix(rgb('#fff0b8'), rgb(st.accentGlow), fract(aSpeck.w.mul(13))).mul(varying(alive)).mul(smoothstep(0.5, 0.0, length(uv().sub(0.5)))).mul(2.4);
  const specks = new THREE.Mesh(pollenGeo, pollen);
  specks.frustumCulled = false;
  specks.renderOrder = 6;

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(74, 68).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: opts.groundMap, color: new THREE.Color(ROOTS[opts.styleId] ?? '#3c5a2c').lerp(new THREE.Color(TIPS[opts.styleId] ?? '#86b552'), 0.35), roughness: 0.96 }),
  );
  ground.position.set(0, 0.003, 2.1);
  ground.receiveShadow = true;

  const group = new THREE.Group();
  group.name = 'TouchGrass';
  group.add(ground, blades, specks);

  let cursor = 0;
  let last = { x: 0, z: 999, at: -99 };
  const leave = (x: number, z: number, nowSec: number, strength: number) => {
    touches[cursor].set(x, z, nowSec, strength);
    cursor = (cursor + 1) % TOUCHES;
  };
  return {
    group,
    update(nowSec, still) {
      uTime.value = still ? 0 : nowSec;
      uPointer.value.z = still ? 0 : Math.max(0, 1 - Math.max(0, nowSec - last.at - 0.25) / 0.9);
    },
    brush(x, z, nowSec) {
      const moved = Math.hypot(x - last.x, z - last.z);
      if (moved > TOUCH_GAP) leave(last.x, last.z, nowSec, 0.75);
      if (moved > TOUCH_GAP || last.z === 999) last = { x, z, at: nowSec };
      else last.at = nowSec;
      uPointer.value.x = x;
      uPointer.value.y = z;
    },
    bow(x, z, nowSec) {
      leave(x, z, nowSec, 1.5);
    },
    dispose() {
      geo.dispose();
      tuft.dispose();
      pollenGeo.dispose();
      quad.dispose();
      pollen.dispose();
      m.dispose();
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      group.removeFromParent();
    },
  };
}
