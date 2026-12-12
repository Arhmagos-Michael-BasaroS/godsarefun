import * as THREE from 'three/webgpu';
import type { OfferingMeshHandle } from './effects';

/** A picture someone uploaded, standing on a brass saucer as a 2.5D offering. About one unit tall at height = 1. */
export function createCutoutOffering(imageUri: string, height: number): OfferingMeshHandle {
  const group = new THREE.Group();
  const saucerGeo = new THREE.CylinderGeometry(height * 0.22, height * 0.16, height * 0.06, 18);
  const saucerMat = new THREE.MeshStandardMaterial({ color: '#d4af5a', roughness: 0.28, metalness: 0.86 });
  const saucer = new THREE.Mesh(saucerGeo, saucerMat);
  saucer.position.y = height * 0.03;

  const cardGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const cardMat = new THREE.MeshStandardMaterial({
    transparent: true, alphaTest: 0.04, roughness: 0.6, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: 0.22,
  });
  const card = new THREE.Mesh(cardGeo, cardMat);
  card.position.y = height * 0.06;
  card.scale.set(height, height, 1);
  card.castShadow = true;
  card.visible = false;

  const ringGeo = new THREE.TorusGeometry(height * 0.27, height * 0.02, 8, 28).rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = height * 0.02;
  ring.visible = false;
  group.add(saucer, card, ring);

  let disposed = false;
  let texture: THREE.Texture | null = null;
  new THREE.TextureLoader().load(
    imageUri,
    (tex) => {
      if (disposed) {
        tex.dispose();
        return;
      }
      texture = tex;
      tex.colorSpace = THREE.SRGBColorSpace;
      const img = tex.image as { width: number; height: number };
      const aspect = img.width > 0 && img.height > 0 ? Math.min(2, Math.max(0.3, img.width / img.height)) : 1;
      card.scale.x = height * aspect;
      cardMat.map = tex;
      cardMat.emissiveMap = tex;
      cardMat.needsUpdate = true;
      card.visible = true;
    },
    undefined,
    () => console.warn('Offering picture could not be read.'),
  );

  return {
    group,
    setAlpha(a) {
      cardMat.opacity = Math.max(0, Math.min(1, a));
    },
    setHighlighted(on) {
      ring.visible = on;
    },
    dispose() {
      disposed = true;
      texture?.dispose();
      for (const d of [saucerGeo, saucerMat, cardGeo, cardMat, ringGeo, ringMat]) d.dispose();
    },
  };
}
