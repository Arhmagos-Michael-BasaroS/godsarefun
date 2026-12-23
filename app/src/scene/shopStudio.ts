import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { lightWicks } from './builders/wickFlame';
import { loadGlbSceneCached } from './glbCache';
import { createHoloNftCard } from './tsl/foilCardNode';
import type { NftCardData } from './types';

/**
 * The Magic Shop's studio: one light and one way to stand an item, shared by the stage (ShopStage.tsx) and by the
 * icon pictures (tools/shop-thumbs.ts), so an icon always looks like the item it opens.
 */

export const STUDIO_FOV = 28;
const MAX_GLOW = 0.7;

export interface StudioItem {
  /** Stands on y = 0, centred on the y axis, and stays inside a 1 × 1 cylinder however it is turned. */
  object: THREE.Object3D;
  dispose: () => void;
}

export function lightStudio(scene: THREE.Scene, renderer: THREE.WebGPURenderer): () => void {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.5;

  const key = new THREE.DirectionalLight('#ffe6c4', 2.4);
  key.position.set(1.9, 3.2, 2.7);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -1.1, right: 1.1, top: 1.3, bottom: -0.9, near: 0.5, far: 8 });
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 4;
  // Two lights from behind draw the edge of dark pieces (obsidian, black wax) against the dark room.
  const violetEdge = new THREE.DirectionalLight('#b69cff', 3.0);
  violetEdge.position.set(-2.6, 1.9, -2.4);
  const goldEdge = new THREE.DirectionalLight('#ffcf8f', 1.7);
  goldEdge.position.set(2.7, 1.3, -2.2);
  const fill = new THREE.HemisphereLight('#f1e8ff', '#1c1230', 0.55);
  scene.add(key, violetEdge, goldEdge, fill);

  return () => {
    scene.environment = null;
    key.shadow.dispose();
    env.dispose();
    pmrem.dispose();
    room.dispose();
  };
}

export function disposeTree(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    for (const material of [mesh.material ?? []].flat()) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
  });
}

/** Calls `visit` for every vertex of the object, in the object's parent space. A flame counts, its halo doesn't. */
export function eachVertex(root: THREE.Object3D, visit: (v: THREE.Vector3) => void): void {
  root.updateWorldMatrix(true, true);
  const v = new THREE.Vector3();
  root.traverse((node) => {
    const at = (node as THREE.Mesh).isMesh ? (node as THREE.Mesh).geometry.getAttribute('position') : undefined;
    if (!at) return;
    for (let i = 0; i < at.count; i += 1) visit(v.fromBufferAttribute(at, i).applyMatrix4(node.matrixWorld));
  });
}

/** Scales and moves a model so that it stands on y = 0 and fits a 1 × 1 cylinder at every angle. */
function stand(model: THREE.Object3D): THREE.Group {
  const box = new THREE.Box3();
  eachVertex(model, (v) => box.expandByPoint(v));
  const centre = box.getCenter(new THREE.Vector3());
  let reach = 0;
  eachVertex(model, (v) => {
    reach = Math.max(reach, Math.hypot(v.x - centre.x, v.z - centre.z));
  });
  const holder = new THREE.Group();
  holder.add(model);
  model.position.sub(new THREE.Vector3(centre.x, box.min.y, centre.z));
  holder.scale.setScalar(1 / Math.max(box.max.y - box.min.y, reach * 2, 1e-4));
  model.traverse((node) => {
    node.castShadow = node.receiveShadow = node.name !== 'flame';
    for (const material of [(node as THREE.Mesh).material ?? []].flat()) {
      // The models glow for a dim Temple with bloom. In a lit studio that strength burns every colour out to white.
      if (material instanceof THREE.MeshStandardMaterial) material.emissiveIntensity = Math.min(material.emissiveIntensity, MAX_GLOW);
    }
  });
  return holder;
}

const loader = new GLTFLoader();
// The shop's rich models are packed with meshopt; the rooms' light ones are plain glTF and need no decoder.
loader.setMeshoptDecoder(MeshoptDecoder);

export async function loadModelItem(glbUri: string): Promise<StudioItem> {
  const { scene: model } = await loadGlbSceneCached(glbUri, loader);
  lightWicks(model, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  return { object: stand(model), dispose: () => disposeTree(model) };
}

function pictureLoads(uri: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`This picture didn't load: ${uri}`));
    img.src = uri;
  });
}

/** An on-chain item: the same card it becomes on an Altar, with its own picture on it. */
export async function loadCardItem(card: NftCardData & { imageUri: string }): Promise<StudioItem> {
  await pictureLoads(card.imageUri);
  const handle = createHoloNftCard(card);
  const object = new THREE.Group();
  object.add(handle.group);
  handle.group.scale.setScalar(1.96);
  handle.group.position.y = 0.52;
  return { object, dispose: handle.dispose };
}

const STONE = '#1f1533';

/** The pedestal: two steps of dark stone with gold bands. Its top is y = 0. `tint` gives the stone another colour. */
export function createPedestal(): StudioItem & { tint: (stone: string | null) => void } {
  const object = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.46, metalness: 0.15 });
  const gold = new THREE.MeshStandardMaterial({ color: '#e3b65c', roughness: 0.26, metalness: 1 });
  const disc = (top: number, bottom: number, height: number, y: number) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, 96), stone);
    mesh.position.y = y - height / 2;
    mesh.receiveShadow = true;
    object.add(mesh);
  };
  const band = (radius: number, tube: number, y: number) => {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 12, 128), gold);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = y;
    object.add(mesh);
  };
  disc(0.6, 0.6, 0.07, 0);
  band(0.6, 0.011, -0.006);
  disc(0.7, 0.74, 0.1, -0.07);
  band(0.705, 0.009, -0.073);
  // A hairline of gold set into the top: it shows that the pedestal turns with the item.
  const inlay = new THREE.Mesh(new THREE.RingGeometry(0.545, 0.553, 96), gold);
  inlay.rotation.x = -Math.PI / 2;
  inlay.position.y = 0.0012;
  object.add(inlay);
  for (let i = 0; i < 12; i += 1) {
    const stud = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 8), gold);
    const a = (i / 12) * Math.PI * 2;
    stud.position.set(Math.cos(a) * 0.575, 0.002, Math.sin(a) * 0.575);
    object.add(stud);
  }
  return { object, dispose: () => disposeTree(object), tint: (colour) => stone.color.set(colour ?? STONE) };
}
