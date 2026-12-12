import * as THREE from 'three/webgpu';
import {
  float,
  instancedDynamicBufferAttribute,
  interleavedGradientNoise,
  mix,
  positionGeometry,
  screenCoordinate,
  smoothstep,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** One drawable piece of an offering (one material). */
export interface OfferingPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

/** An offering model, measured once and shared by every copy in the scene. */
export interface OfferingTemplate {
  id: string;
  parts: OfferingPart[];
  width: number;
  height: number;
  depth: number;
  fit: 'height' | 'width';
  /** Where the light and the smoke start, in model space. */
  glow: THREE.Vector3[];
  smoke: THREE.Vector3[];
  /** Wick tips: a living flame burns here. */
  flame: THREE.Vector3[];
  glowColor: string;
}

export interface OfferingInstance<R> {
  templateId: string;
  /** Whatever the caller wants back from pick(). */
  ref: R;
  x: number;
  y: number;
  z: number;
  /** Height (or width, by the template's `fit`) in world units. */
  size: number;
  /** 0 = gone, 1 = fully here; between them it dissolves: tall things upward, flat things sideways. */
  fade: number;
  tint: string;
  selected: boolean;
  /** The free room on the shelf; a wider offering is scaled down to it. */
  maxFootprint?: number;
  /** Candles burn down: a vertical squash in (0, 1]. */
  stretchY?: number;
  /** Seconds since this offering was placed: a short burst of light while it is under BURST_SECONDS. */
  burst?: number;
}

export const BURST_SECONDS = 1.5;
const BURST_MOTES = 34;

export const CANDLE_ID = 'candle';

/** The classic vigil candle (and the stand-in while a model is loading). One unit tall. */
export function createCandleTemplate(): OfferingTemplate {
  const brass = mergeGeometries([
    new THREE.CylinderGeometry(0.15, 0.2, 0.055, 14).translate(0, 0.0275, 0),
    new THREE.CylinderGeometry(0.212, 0.14, 0.05, 14).translate(0, 0.07, 0),
  ]);
  const wax = new THREE.CylinderGeometry(0.094, 0.118, 0.72, 14).translate(0, 0.07 + 0.36, 0);
  const flame = new THREE.SphereGeometry(0.052, 10, 10).scale(0.72, 1.9, 0.72).translate(0, 0.885, 0);
  return {
    id: CANDLE_ID,
    parts: [
      { geometry: brass, material: new THREE.MeshStandardMaterial({ color: '#d4af5a', roughness: 0.28, metalness: 0.86 }) },
      { geometry: wax, material: new THREE.MeshStandardMaterial({ color: '#fbf3e2', roughness: 0.42, emissive: '#ffb066', emissiveIntensity: 0.07 }) },
      { geometry: flame, material: new THREE.MeshStandardMaterial({ color: '#fff7e0', emissive: '#ffd27a', emissiveIntensity: 3.2 }) },
    ],
    width: 0.42,
    height: 1,
    depth: 0.42,
    fit: 'height',
    glow: [new THREE.Vector3(0, 0.89, 0)],
    smoke: [],
    flame: [],
    glowColor: '#ffc070',
  };
}

/** Turns a loaded glTF scene into a template: one part per material, plus the FX_* anchors. */
export function templateFromScene(
  id: string,
  scene: THREE.Object3D,
  opts: { fit: 'height' | 'width'; glowColor: string },
): OfferingTemplate {
  scene.updateMatrixWorld(true);
  const parts: OfferingPart[] = [];
  const glow: THREE.Vector3[] = [];
  const smoke: THREE.Vector3[] = [];
  const flame: THREE.Vector3[] = [];
  const box = new THREE.Box3();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      geometry.computeBoundingBox();
      box.union(geometry.boundingBox as THREE.Box3);
      parts.push({ geometry, material: mesh.material as THREE.MeshStandardMaterial });
    } else if (o.name.startsWith('FX_glow')) {
      glow.push(o.getWorldPosition(new THREE.Vector3()));
    } else if (o.name.startsWith('FX_smoke')) {
      smoke.push(o.getWorldPosition(new THREE.Vector3()));
    } else if (o.name.startsWith('FX_flame')) {
      flame.push(o.getWorldPosition(new THREE.Vector3()));
    }
  });
  const size = box.getSize(new THREE.Vector3());
  return { id, parts, width: size.x, height: size.y, depth: size.z, fit: opts.fit, glow, smoke, flame, glowColor: opts.glowColor };
}

const createAccent = () => uniform(new THREE.Color('#5eead4'));

/** Rebuilds a plain PBR material as a node material that can dissolve per instance. */
function dissolvingMaterial(
  src: THREE.MeshStandardMaterial,
  hasVertexColors: boolean,
  fadeAttr: THREE.InstancedBufferAttribute,
  template: OfferingTemplate,
  accent: ReturnType<typeof createAccent>,
): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.color.copy(src.color);
  m.roughness = src.roughness;
  m.metalness = src.metalness;
  m.map = src.map;
  m.normalMap = src.normalMap;
  m.normalScale.copy(src.normalScale);
  m.roughnessMap = src.roughnessMap;
  m.metalnessMap = src.metalnessMap;
  m.vertexColors = hasVertexColors;
  m.envMapIntensity = 1.15;
  m.side = src.side;

  const fade = instancedDynamicBufferAttribute(fadeAttr, 'float') as unknown as ReturnType<typeof float>;
  // A line sweeps through the model; everything beyond it is not here yet.
  const along =
    template.fit === 'height'
      ? positionGeometry.y.div(template.height)
      : positionGeometry.x.div(template.width).add(0.5);
  const here = fade.mul(1.2).sub(along).sub(interleavedGradientNoise(screenCoordinate.xy).mul(0.06));
  m.maskNode = here.greaterThan(0);
  const edge = smoothstep(0.12, 0.0, here).mul(fade.lessThan(0.985).select(float(1), float(0)));
  const emissive = src.emissive.clone().multiplyScalar(src.emissiveIntensity);
  m.emissiveNode = vec3(emissive.r, emissive.g, emissive.b).add(accent.mul(edge).mul(1.6));
  return m;
}

interface Batch<R> {
  template: OfferingTemplate;
  meshes: THREE.InstancedMesh[];
  fade: THREE.InstancedBufferAttribute;
  refs: R[];
  scales: number[];
}

const MAX_BILLBOARDS = 420;
/** width, height, how much it leans, brightness, colour */
const FLAME_TONGUES: ReadonlyArray<readonly [number, number, number, number, string]> = [
  [0.15, 1.5, 1, 0.75, '#ff7a1a'],
  [0.085, 1.15, 0.7, 1.15, '#ffc14d'],
  [0.04, 0.7, 0.4, 1.5, '#fff4d6'],
];
const PUFFS = 4;

/** A teardrop one unit tall, standing on its base. */
function flameGeometry(): THREE.BufferGeometry {
  const profile: ReadonlyArray<readonly [number, number]> = [[0, 0], [0.11, 0.05], [0.175, 0.18], [0.16, 0.36], [0.095, 0.62], [0.035, 0.85], [0, 1]];
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 10);
}

/**
 * Draws every offering in the space as instances: all the copies of one part are a single draw call.
 * Glows and smoke are one more shared, additive layer. Use: begin() → push()… → commit() each frame.
 */
export class OfferingField<R> {
  readonly group = new THREE.Group();
  private readonly capacity: number;
  private readonly batches = new Map<string, Batch<R>>();
  private readonly accent = createAccent();
  private readonly billboards: THREE.InstancedMesh;
  private billboardCount = 0;
  private readonly ring: THREE.Mesh;
  private ringUsed = false;
  private pending: Array<{ x: number; y: number; z: number; size: number; color: THREE.Color; glow: number; smoke: boolean; seed: number }> = [];

  private readonly burstRing: THREE.Mesh;
  private readonly flameCore: THREE.InstancedMesh;
  private flameCount = 0;
  private pendingFlames: Array<{ x: number; y: number; z: number; size: number; glow: number; seed: number }> = [];
  private pendingBursts: Array<{ x: number; y: number; z: number; size: number; color: THREE.Color; t: number }> = [];

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpGold = new THREE.Color();

  constructor(capacity = 64) {
    this.capacity = capacity;

    const glowMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const d = uv().sub(0.5).length().mul(2);
    const falloff = smoothstep(1.0, 0.0, d);
    glowMat.colorNode = vec4(vec3(falloff.mul(falloff)), 1);
    this.billboards = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glowMat, MAX_BILLBOARDS);
    this.billboards.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.billboards.setColorAt(0, this.tmpColor.set('#000000'));
    this.billboards.frustumCulled = false;
    this.billboards.renderOrder = 6;
    this.billboards.visible = false;
    this.group.add(this.billboards);

    // Added light disappears against a bright sky, so each flame also has a solid heart.
    const heart = new THREE.MeshBasicNodeMaterial();
    const up = positionGeometry.y;
    heart.colorNode = mix(vec3(1.0, 0.36, 0.06), vec3(1.0, 0.86, 0.5), smoothstep(0.02, 0.5, up)).mul(1.5);
    this.flameCore = new THREE.InstancedMesh(flameGeometry(), heart, capacity);
    this.flameCore.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flameCore.frustumCulled = false;
    this.flameCore.visible = false;
    this.group.add(this.flameCore);

    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.035, 8, 36).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.ring.visible = false;
    this.group.add(this.ring);

    this.burstRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.014, 8, 48).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffe3a8', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.burstRing.visible = false;
    this.group.add(this.burstRing);

    this.setTemplate(createCandleTemplate());
  }

  /** How many glows, puffs and motes were drawn in the last frame. */
  get lightCount(): number {
    return this.billboardCount;
  }

  has(id: string): boolean {
    return this.batches.has(id);
  }

  setAccent(color: string): void {
    this.accent.value.set(color);
  }

  setTemplate(template: OfferingTemplate): void {
    this.removeBatch(template.id);
    const fade = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity).fill(1), 1);
    fade.setUsage(THREE.DynamicDrawUsage);
    const meshes = template.parts.map((part) => {
      const material = dissolvingMaterial(part.material, part.geometry.hasAttribute('color'), fade, template, this.accent);
      const mesh = new THREE.InstancedMesh(part.geometry, material, this.capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Instances move every frame: one fixed, generous sphere instead of recomputing it for each ray.
      mesh.frustumCulled = false;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      mesh.count = 0;
      mesh.visible = false;
      mesh.userData.offeringTemplateId = template.id;
      this.group.add(mesh);
      return mesh;
    });
    this.batches.set(template.id, { template, meshes, fade, refs: [], scales: [] });
  }

  begin(): void {
    for (const b of this.batches.values()) {
      b.refs.length = 0;
      b.scales.length = 0;
    }
    this.pending.length = 0;
    this.pendingBursts.length = 0;
    this.pendingFlames.length = 0;
    this.ringUsed = false;
  }

  push(o: OfferingInstance<R>): void {
    const batch = this.batches.get(o.templateId) ?? this.batches.get(CANDLE_ID);
    if (!batch || batch.refs.length >= this.capacity) return;
    const t = batch.template;
    let scale = o.size / Math.max(1e-4, t.fit === 'height' ? t.height : t.width);
    if (o.maxFootprint !== undefined && t.width * scale > o.maxFootprint) scale = o.maxFootprint / t.width;

    const i = batch.refs.length;
    batch.refs.push(o.ref);
    batch.scales.push(scale);
    const sy = scale * (o.stretchY ?? 1);
    this.dummy.position.set(o.x, o.y, o.z);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(scale, sy, scale);
    this.dummy.updateMatrix();
    for (const m of batch.meshes) m.setMatrixAt(i, this.dummy.matrix);
    batch.fade.setX(i, o.fade);

    const worldH = t.height * sy;
    for (const g of t.glow) {
      this.pending.push({
        x: o.x + g.x * scale, y: o.y + g.y * sy, z: o.z + g.z * scale + t.width * scale * 0.2,
        size: worldH * 0.62, color: new THREE.Color(t.id === CANDLE_ID ? o.tint : t.glowColor), glow: 0.5 * o.fade, smoke: false, seed: o.x * 7 + o.z * 3,
      });
    }
    t.smoke.forEach((s, k) => {
      this.pending.push({
        x: o.x + s.x * scale, y: o.y + s.y * sy, z: o.z + s.z * scale,
        size: worldH, color: new THREE.Color(t.glowColor), glow: 0.24 * o.fade, smoke: true, seed: o.x * 5 + k * 1.7,
      });
    });
    for (const f of t.flame) {
      this.pendingFlames.push({
        x: o.x + f.x * scale, y: o.y + f.y * sy, z: o.z + f.z * scale + t.depth * scale * 0.06, size: worldH, glow: o.fade, seed: o.x * 11 + o.z * 5,
      });
    }
    if (o.burst !== undefined && o.burst < BURST_SECONDS) {
      this.pendingBursts.push({
        x: o.x, y: o.y, z: o.z, size: Math.max(worldH, t.width * scale), color: new THREE.Color(t.glowColor), t: Math.max(0, o.burst) / BURST_SECONDS,
      });
    }
    if (o.selected) {
      this.ringUsed = true;
      this.ring.position.set(o.x, o.y + worldH * 0.015, o.z);
      // Around the foot (the depth), not around a pair of wings.
      this.ring.scale.setScalar(Math.max(t.depth * scale, worldH * 0.3) * 1.3);
    }
  }

  commit(nowSec: number, paused: boolean, camera: THREE.Camera): void {
    for (const b of this.batches.values()) {
      for (const m of b.meshes) {
        m.count = b.refs.length;
        m.visible = b.refs.length > 0;
        m.instanceMatrix.needsUpdate = true;
      }
      b.fade.needsUpdate = true;
    }

    const t = paused ? 0 : nowSec;
    this.billboardCount = 0;
    for (const p of this.pending) {
      if (!p.smoke) {
        const flicker = 0.88 + 0.12 * Math.sin(t * 9.1 + p.seed) * Math.sin(t * 5.3 + p.seed * 2.1);
        this.addBillboard(camera, p.x, p.y, p.z, p.size * (0.94 + 0.06 * flicker), p.color, p.glow * flicker);
        continue;
      }
      for (let k = 0; k < PUFFS; k++) {
        const life = (t * 0.24 + k / PUFFS + p.seed * 0.13) % 1;
        const l = life < 0 ? life + 1 : life;
        const sway = Math.sin(t * 1.3 + p.seed + l * 5) * 0.045 * l;
        this.addBillboard(
          camera,
          p.x + sway * p.size,
          p.y + l * 0.55 * p.size,
          p.z,
          p.size * (0.06 + 0.2 * l),
          p.color,
          p.glow * Math.sin(Math.PI * l),
        );
      }
    }
    this.drawFlames(camera, t);
    this.flameCore.count = this.flameCount;
    this.flameCore.visible = this.flameCount > 0;
    this.flameCore.instanceMatrix.needsUpdate = true;
    this.drawBursts(camera);
    this.billboards.count = this.billboardCount;
    this.billboards.visible = this.billboardCount > 0;
    this.billboards.instanceMatrix.needsUpdate = true;
    if (this.billboards.instanceColor) this.billboards.instanceColor.needsUpdate = true;
    this.ring.visible = this.ringUsed;
  }

  /** Three nested tongues of light at each wick: orange, gold, white. */
  private drawFlames(camera: THREE.Camera, t: number): void {
    this.flameCount = 0;
    for (const f of this.pendingFlames) {
      const beat = Math.sin(t * 8.3 + f.seed) * Math.sin(t * 5.1 + f.seed * 1.7);
      const tall = f.size * (0.2 + 0.025 * beat);
      const lean = Math.sin(t * 2.2 + f.seed) * f.size * 0.008;
      if (f.glow > 0.9 && this.flameCount < this.capacity) {
        this.dummy.position.set(f.x, f.y - tall * 0.06, f.z);
        this.dummy.rotation.set(0, 0, -lean / Math.max(1e-4, tall));
        this.dummy.scale.setScalar(tall * 0.95);
        this.dummy.updateMatrix();
        this.flameCore.setMatrixAt(this.flameCount++, this.dummy.matrix);
      }
      for (const [w, h, lift, glow, color] of FLAME_TONGUES) {
        this.addBillboard(camera, f.x + lean * lift, f.y + tall * h * 0.42, f.z, f.size * w, this.tmpGold.set(color), glow * f.glow, tall * h);
      }
    }
  }

  /** A flash, a widening ring and a fountain of motes: the moment an offering is accepted. */
  private drawBursts(camera: THREE.Camera): void {
    this.burstRing.visible = this.pendingBursts.length > 0;
    const gold = this.tmpGold.set('#ffe9b8');
    for (const b of this.pendingBursts) {
      const left = 1 - b.t;
      const out = 1 - left * left * left;
      this.addBillboard(camera, b.x, b.y + b.size * 0.45, b.z + b.size * 0.3, b.size * (1.2 + out), b.color, 1.3 * left * left);
      for (let k = 0; k < BURST_MOTES; k++) {
        const h = (Math.sin(k * 78.233) * 43758.5453) % 1;
        const speed = 0.45 + 0.55 * Math.abs(h);
        const a = k * 2.39996;
        const r = b.size * 0.95 * out * speed;
        const y = b.size * (0.25 + 1.5 * speed * b.t - 0.75 * b.t * b.t);
        const twinkle = 0.65 + 0.35 * Math.sin(b.t * 30 + k);
        this.addBillboard(camera, b.x + Math.cos(a) * r, b.y + y, b.z + Math.sin(a) * r * 0.7, b.size * 0.085 * (0.4 + left), k % 3 ? gold : b.color, 1.6 * left * twinkle);
      }
      this.burstRing.position.set(b.x, b.y + b.size * 0.03, b.z);
      this.burstRing.scale.setScalar(b.size * (0.5 + 2.1 * out));
      (this.burstRing.material as THREE.MeshBasicMaterial).opacity = left * 0.9;
    }
  }

  private addBillboard(camera: THREE.Camera, x: number, y: number, z: number, size: number, color: THREE.Color, glow: number, height = size): void {
    if (this.billboardCount >= MAX_BILLBOARDS || glow <= 0.003) return;
    this.dummy.position.set(x, y, z);
    this.dummy.quaternion.copy(camera.quaternion);
    this.dummy.scale.set(size, height, size);
    this.dummy.updateMatrix();
    this.billboards.setMatrixAt(this.billboardCount, this.dummy.matrix);
    this.billboards.setColorAt(this.billboardCount, this.tmpColor.copy(color).multiplyScalar(glow));
    this.billboardCount++;
  }

  /** The offering under the ray, or null. */
  pick(ray: THREE.Raycaster): R | null {
    const meshes: THREE.InstancedMesh[] = [];
    for (const b of this.batches.values()) if (b.refs.length > 0) meshes.push(...b.meshes);
    const hit = ray.intersectObjects(meshes, false)[0];
    if (!hit || hit.instanceId === undefined) return null;
    return this.batches.get(hit.object.userData.offeringTemplateId as string)?.refs[hit.instanceId] ?? null;
  }

  countOf(id: string): number {
    return this.batches.get(id)?.refs.length ?? 0;
  }

  scaleOf(id: string, index: number): number | undefined {
    return this.batches.get(id)?.scales[index];
  }

  private removeBatch(id: string): void {
    const b = this.batches.get(id);
    if (!b) return;
    for (const m of b.meshes) {
      this.group.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
    this.batches.delete(id);
  }

  dispose(): void {
    for (const id of [...this.batches.keys()]) this.removeBatch(id);
    this.billboards.geometry.dispose();
    (this.billboards.material as THREE.Material).dispose();
    this.billboards.dispose();
    this.flameCore.geometry.dispose();
    (this.flameCore.material as THREE.Material).dispose();
    this.flameCore.dispose();
    this.ring.geometry.dispose();
    (this.ring.material as THREE.Material).dispose();
    this.burstRing.geometry.dispose();
    (this.burstRing.material as THREE.Material).dispose();
    this.group.clear();
  }
}
