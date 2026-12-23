import * as THREE from 'three/webgpu';
import { buildKeyShelf } from '../src/lib/atalismanKeys';
import { buildStaticShopCatalog } from '../src/lib/magicShop';
import { MEMORIAL_SYMBOLS } from '../src/lib/memorialSymbols';
import { STUDIO_FOV, eachVertex, lightStudio, loadModelItem } from '../src/scene/shopStudio';
import { createContactShadowTexture } from '../src/scene/pbrTextures';
import { loadPlateItem } from '../src/scene/talismanPlate';

/**
 * Photographs every studio work from its real model, in the light of the shop's own stage. Run it with
 * `node scripts/render-shop-thumbs.mjs`, which opens this page and saves what it returns.
 */
const SIZE = 512;
const FILL = 0.8; // the item fills this much of the picture

async function shoot(idPrefix = ''): Promise<Array<{ file: string; jpeg: string; cut: string; fill: number }>> {
  const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true });
  await renderer.init();
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.setSize(SIZE * 2, SIZE * 2);
  const scene = new THREE.Scene();
  lightStudio(scene, renderer);
  const camera = new THREE.PerspectiveCamera(STUDIO_FOV, 1, 0.05, 40);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: createContactShadowTexture(), transparent: true, depthWrite: false }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.002;
  scene.add(ground);

  const shots = [];
  // The memorial signs stand in the same light, for the form that lets people choose one.
  const signs = MEMORIAL_SYMBOLS.map((s) => ({ id: `symbol-${s.id}`, glbUri: s.statueUri, plateUri: undefined, richUri: undefined, pictureUri: s.thumbUri }));
  for (const work of [...buildStaticShopCatalog(), ...buildKeyShelf(), ...signs].filter((w) => w.id.startsWith(idPrefix))) {
    const { object, dispose } = await (work.plateUri ? loadPlateItem(work.plateUri) : loadModelItem(work.richUri ?? work.glbUri!));
    scene.add(object);
    const box = new THREE.Box3();
    const points: THREE.Vector3[] = [];
    eachVertex(object, (v) => {
      box.expandByPoint(v);
      points.push(v.clone());
    });
    const size = box.getSize(new THREE.Vector3());
    ground.scale.set(size.x * 1.7, Math.max(size.z, 0.12) * 1.9, 1);

    // Flat pieces (the halos) face the camera more; everything else stands at three quarters.
    const turn = size.z < size.x * 0.3 ? 0.32 : 0.5;
    const look = new THREE.Vector3(Math.sin(turn) * Math.cos(0.24), Math.sin(0.24), Math.cos(turn) * Math.cos(0.24));
    const target = box.getCenter(new THREE.Vector3());
    let distance = 3;
    let fill = 0;
    for (let pass = 0; pass < 12; pass += 1) {
      camera.position.copy(target).addScaledVector(look, distance);
      camera.lookAt(target);
      camera.updateMatrixWorld(true);
      const lo = new THREE.Vector2(Infinity, Infinity);
      const hi = new THREE.Vector2(-Infinity, -Infinity);
      const p = new THREE.Vector3();
      for (const v of points) {
        p.copy(v).project(camera);
        lo.min(p as unknown as THREE.Vector2);
        hi.max(p as unknown as THREE.Vector2);
      }
      fill = Math.max(hi.x - lo.x, hi.y - lo.y) / 2;
      const reach = Math.tan(THREE.MathUtils.degToRad(STUDIO_FOV / 2)) * distance;
      target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), ((hi.x + lo.x) / 2) * reach);
      target.addScaledVector(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1), ((hi.y + lo.y) / 2) * reach);
      distance *= fill / FILL;
    }

    renderer.render(scene, camera);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(renderer.domElement, 0, 0, SIZE, SIZE);
    const cut = canvas.toDataURL('image/webp', 0.86);
    ctx.clearRect(0, 0, SIZE, SIZE);
    const glow = ctx.createRadialGradient(SIZE / 2, SIZE * 0.44, 0, SIZE / 2, SIZE * 0.44, SIZE * 0.72);
    glow.addColorStop(0, '#4a3176');
    glow.addColorStop(0.55, '#261942');
    glow.addColorStop(1, '#120c20');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(renderer.domElement, 0, 0, SIZE, SIZE);
    shots.push({ file: work.pictureUri!, jpeg: canvas.toDataURL('image/jpeg', 0.82), cut, fill });
    scene.remove(object);
    dispose();
  }
  return shots;
}

Object.assign(window, { shootShopThumbs: shoot });
