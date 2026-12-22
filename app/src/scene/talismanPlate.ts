import * as THREE from 'three/webgpu';
import { float, max, min, smoothstep, texture } from 'three/tsl';
import type { StudioItem } from './shopStudio';

const THICKNESS = 0.045;
const LAYERS = 14;

/**
 * An aTalisman-M Key as a solid plate, cut to the outline of its own picture. The edge is a stack of thin cut-out
 * layers, so branches and crystals get a real side too. The coloured lines of the glyph glow; metal and stone don't.
 */
export async function loadPlateItem(pictureUri: string): Promise<StudioItem> {
  const map = await new THREE.TextureLoader().loadAsync(pictureUri);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const { width, height } = map.image as HTMLImageElement;
  const face = new THREE.PlaneGeometry(width / height, 1).translate(0, 0.5, 0);

  const art = texture(map);
  const high = max(art.r, art.g, art.b);
  const glow = art.rgb.mul(smoothstep(0.4, 0.8, high.sub(min(art.r, art.g, art.b)))).mul(high);

  const front = new THREE.MeshStandardNodeMaterial({ map, alphaTest: 0.5, roughness: 0.4, metalness: 0.35 });
  front.emissiveNode = glow.mul(0.85);
  // Seen from behind: a dark plate, with the glyph shining through it.
  const back = new THREE.MeshStandardNodeMaterial({ map, color: '#a79bbd', alphaTest: 0.5, roughness: 0.5, metalness: 0.2 });
  back.emissiveNode = glow.mul(1.1);
  const side = new THREE.MeshStandardNodeMaterial({ color: '#5a4d63', alphaTest: 0.5, roughness: 0.45, metalness: 0.8 });
  side.opacityNode = float(art.a);

  const object = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.z = z;
    mesh.castShadow = true;
    object.add(mesh);
    return mesh;
  };
  add(face, front, THICKNESS / 2);
  // Mirrored, so that the outline of the back lies exactly behind the front.
  const behind = face.clone().rotateY(Math.PI);
  const uv = behind.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) uv.setX(i, 1 - uv.getX(i));
  add(behind, back, -THICKNESS / 2);
  side.side = THREE.DoubleSide;
  for (let i = 1; i < LAYERS; i += 1) add(face, side, THICKNESS * (0.5 - i / LAYERS));

  return {
    object,
    dispose: () => {
      map.dispose();
      face.dispose();
      behind.dispose();
      for (const material of [front, back, side]) material.dispose();
    },
  };
}
