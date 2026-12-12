import * as THREE from 'three/webgpu';
import {
  Fn,
  uv,
  time,
  vec3,
  vec4,
  uniform,
  texture,
  mix,
  dot,
  pow,
  clamp,
  sin,
  cos,
  abs,
  smoothstep,
  normalize,
  normalWorld,
  cameraPosition,
  positionWorld,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CardTier, FoilPreset, NftCardData } from '../types';
import { buildCardArtCanvas, buildCardBackCanvas, loadCardImage } from '../pbrTextures';

export const TIER_RIM_COLORS: Record<CardTier, string> = {
  common: '#94a3b8',
  uncommon: '#34d399',
  rare: '#38bdf8',
  epic: '#c084fc',
  legendary: '#f59e0b',
  sovereign: '#f87171',
  cosmic: '#818cf8',
  mythic: '#fde047',
};

const FOIL_INDEX: Record<FoilPreset, number> = {
  none: 0,
  spectrum: 1,
  stellar: 2,
  aureum: 3,
  radiant: 4,
  crosshatch: 5,
};

export interface FoilCardMeshHandle {
  group: THREE.Group;
  frontMesh: THREE.Mesh;
  card: NftCardData;
  setFoilGlare: (gx: number, gy: number) => void;
  dispose: () => void;
}

/**
 * Creates a physical 3D aTalisman-M style NFT card using original TSL shader math
 * for all 5 holofoil presets (`spectrum`, `stellar`, `aureum`, `radiant`, `crosshatch`)
 * with zero third-party textures.
 */
export function createHoloNftCard(
  card: NftCardData,
  opts?: { width?: number; height?: number; framedBadge?: boolean },
): FoilCardMeshHandle {
  const width = opts?.width ?? 0.38;
  const height = opts?.height ?? 0.48;
  const depth = 0.018;

  const frontCanvas = buildCardArtCanvas(card);
  const backCanvas = buildCardBackCanvas(card);

  const frontTex = new THREE.CanvasTexture(frontCanvas);
  frontTex.colorSpace = THREE.SRGBColorSpace;
  frontTex.needsUpdate = true;

  let cardGone = false;
  if (card.imageUri) {
    loadCardImage(card.imageUri, (img) => {
      if (cardGone) return;
      const ctx = frontCanvas.getContext('2d');
      ctx?.resetTransform(); // the canvas was drawn in card units; this copies pixels
      ctx?.drawImage(buildCardArtCanvas(card, undefined, img), 0, 0);
      frontTex.needsUpdate = true;
    });
  }

  const backTex = new THREE.CanvasTexture(backCanvas);
  backTex.colorSpace = THREE.SRGBColorSpace;
  backTex.needsUpdate = true;

  const uGlare = uniform(new THREE.Vector2(0.5, 0.5));
  const uFoilMode = uniform(FOIL_INDEX[card.foil] ?? 0);
  // A painting must stay readable: the foil lives on the frame, with only a breath of it over the picture.
  const painted = Boolean(card.imageUri);
  const uTierCol = uniform(new THREE.Color(TIER_RIM_COLORS[card.tier] ?? '#38bdf8'));

  const frontMat = new THREE.MeshPhysicalNodeMaterial({
    roughness: painted ? 0.5 : 0.34,
    metalness: painted ? 0.0 : 0.28,
    clearcoat: painted ? 0.18 : 0.42,
    clearcoatRoughness: 0.36,
  });

  frontMat.colorNode = Fn(() => {
    const p = uv();
    const base = texture(frontTex, p).rgb;

    // Frame border mask (outer 7% rim + top/bottom bands receive full holofoil)
    const borderX = smoothstep(0.08, 0.02, p.x).add(smoothstep(0.92, 0.98, p.x));
    const borderY = smoothstep(0.09, 0.02, p.y).add(smoothstep(0.91, 0.98, p.y));
    const frameMask = clamp(borderX.add(borderY), 0.0, 1.0);

    // View-angle + pointer glare cone
    const vDir = normalize(cameraPosition.sub(positionWorld));
    const ndv = clamp(dot(normalize(normalWorld), vDir), 0.0, 1.0);
    const dGlare = p.sub(uGlare);
    const glareCone = smoothstep(0.65, 0.0, dGlare.length());

    const phase = p.x.mul(9.0).add(p.y.mul(7.0)).add(ndv.mul(5.0)).add(time.mul(0.8));

    // 1: Spectrum prism rainbow
    const rainbow = vec3(
      sin(phase).mul(0.5).add(0.5),
      sin(phase.add(2.094)).mul(0.5).add(0.5),
      sin(phase.add(4.188)).mul(0.5).add(0.5),
    );
    // 2: Stellar sparkling lattice
    const grid = abs(sin(p.x.mul(26.0).add(time.mul(0.6))).mul(cos(p.y.mul(26.0).sub(time.mul(0.4)))));
    const stellar = mix(uTierCol, vec3(1.0, 0.96, 0.85), pow(grid, 3.0));
    // 3: Aureum brushed gold sheen
    const goldStreak = pow(clamp(sin(p.x.mul(16.0).add(p.y.mul(16.0)).add(ndv.mul(6.0))), 0.0, 1.0), 4.0);
    const aureum = vec3(1.0, 0.84, 0.38).mul(goldStreak.mul(1.25).add(0.3));
    // 4: Radiant diagonal beam
    const beam = pow(clamp(abs(p.x.sub(uGlare.x).add(p.y.sub(uGlare.y).mul(0.6))).mul(-2.8).add(1.0), 0.0, 1.0), 3.0);
    const radiant = mix(uTierCol, vec3(1.0), beam);
    // 5: Crosshatch rainbow weave
    const hatchA = sin(p.x.add(p.y).mul(38.0)).mul(0.5).add(0.5);
    const hatchB = sin(p.x.sub(p.y).mul(38.0)).mul(0.5).add(0.5);
    const crosshatch = rainbow.mul(hatchA.mul(hatchB).mul(1.4));

    const foilCol = rainbow.mul(smoothstep(0.5, 1.5, uFoilMode).mul(smoothstep(2.5, 1.5, uFoilMode)))
      .add(stellar.mul(smoothstep(1.5, 2.5, uFoilMode).mul(smoothstep(3.5, 2.5, uFoilMode))))
      .add(aureum.mul(smoothstep(2.5, 3.5, uFoilMode).mul(smoothstep(4.5, 3.5, uFoilMode))))
      .add(radiant.mul(smoothstep(3.5, 4.5, uFoilMode).mul(smoothstep(5.5, 4.5, uFoilMode))))
      .add(crosshatch.mul(smoothstep(4.5, 5.5, uFoilMode)));

    const foilActive = smoothstep(0.1, 0.9, uFoilMode);
    const foilWeight = clamp(frameMask.mul(0.65).add(glareCone.mul(painted ? 0.07 : 0.32)), 0.0, 0.92).mul(foilActive);

    const rimTint = mix(base, uTierCol.mul(painted ? 0.9 : 1.25), frameMask.mul(painted ? 0.4 : 0.55));
    const finalCol = mix(rimTint, foilCol.mul(1.15), foilWeight);
    return vec4(finalCol, 1.0);
  })();

  frontMat.emissiveNode = Fn(() => {
    const p = uv();
    const dGlare = p.sub(uGlare).length();
    const borderX = smoothstep(0.06, 0.0, p.x).add(smoothstep(0.94, 1.0, p.x));
    const borderY = smoothstep(0.06, 0.0, p.y).add(smoothstep(0.94, 1.0, p.y));
    const rim = clamp(borderX.add(borderY), 0.0, 1.0);
    const foilActive = smoothstep(0.1, 0.9, uFoilMode);
    const glow = uTierCol.mul(rim.mul(painted ? 0.14 : 0.32).add(smoothstep(0.45, 0.0, dGlare).mul(painted ? 0.02 : 0.12).mul(foilActive)));
    return painted ? glow.add(texture(frontTex, p).rgb.mul(0.2)) : glow;
  })();

  const backMat = new THREE.MeshStandardNodeMaterial({
    map: backTex,
    roughness: 0.42,
    metalness: 0.25,
  });

  const rimMat = new THREE.MeshStandardNodeMaterial({
    color: opts?.framedBadge ? '#e2c275' : TIER_RIM_COLORS[card.tier] ?? '#c9a24a',
    roughness: 0.25,
    metalness: 0.88,
  });

  const bodyGeo = new THREE.BoxGeometry(width, height, depth);
  const frontGeo = new THREE.PlaneGeometry(width * 0.96, height * 0.96);
  const backGeo = new THREE.PlaneGeometry(width * 0.96, height * 0.96);

  const group = new THREE.Group();
  const rimMesh = new THREE.Mesh(bodyGeo, rimMat);
  rimMesh.castShadow = true;

  const frontMesh = new THREE.Mesh(frontGeo, frontMat);
  frontMesh.position.z = depth * 0.5 + 0.001;

  const backMesh = new THREE.Mesh(backGeo, backMat);
  backMesh.position.z = -(depth * 0.5 + 0.001);
  backMesh.rotation.y = Math.PI;

  group.add(rimMesh, frontMesh, backMesh);

  // Merged 3D brushed-metal Collector Bezel + corner filigree clasps (+1 draw call)
  const bezelT = Math.max(0.011, width * 0.038);
  const bezelD = depth * 0.42;
  const bezelZ = depth * 0.5 + 0.0015;
  const bezelParts: THREE.BufferGeometry[] = [];
  const pushBezelBox = (bw: number, bh: number, bd: number, bx: number, by: number, bz: number) => {
    const g = new THREE.BoxGeometry(bw, bh, bd);
    g.translate(bx, by, bz);
    bezelParts.push(g);
  };
  pushBezelBox(width, bezelT, bezelD, 0, (height - bezelT) * 0.5, bezelZ);
  pushBezelBox(width, bezelT, bezelD, 0, -(height - bezelT) * 0.5, bezelZ);
  pushBezelBox(bezelT, height - bezelT * 2, bezelD, -(width - bezelT) * 0.5, 0, bezelZ);
  pushBezelBox(bezelT, height - bezelT * 2, bezelD, (width - bezelT) * 0.5, 0, bezelZ);

  const claspTiers = new Set<CardTier>(['rare', 'epic', 'legendary', 'sovereign', 'cosmic', 'mythic']);
  if (opts?.framedBadge || claspTiers.has(card.tier)) {
    const cw = bezelT * 1.65;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        pushBezelBox(cw, cw, bezelD * 1.18, sx * (width * 0.5 - cw * 0.42), sy * (height * 0.5 - cw * 0.42), bezelZ + 0.0005);
      }
    }
  }

  const bezelGeo = mergeGeometries(bezelParts, false);
  for (const part of bezelParts) part.dispose();
  const bezelMat = new THREE.MeshStandardNodeMaterial({
    color: TIER_RIM_COLORS[card.tier] ?? '#d4af37',
    roughness: 0.22,
    metalness: 0.90,
  });
  if (bezelGeo) {
    const bezelMesh = new THREE.Mesh(bezelGeo, bezelMat);
    group.add(bezelMesh);
  }

  // Museum Collector Vitrine Slab when wrapping cross-style or museum NFTs
  const extraDisposables: Array<{ dispose: () => void }> = [];
  if (bezelGeo) extraDisposables.push(bezelGeo);
  extraDisposables.push(bezelMat);

  if (opts?.framedBadge) {
    const studGeo = new THREE.BoxGeometry(width + 0.048, height + 0.056, depth * 0.62);
    const studMat = new THREE.MeshStandardNodeMaterial({
      color: '#161f28',
      roughness: 0.28,
      metalness: 0.78,
    });
    const frameRim = new THREE.Mesh(studGeo, studMat);
    frameRim.position.z = -0.004;
    group.add(frameRim);
    extraDisposables.push(studGeo, studMat);

    const plateH = Math.max(0.018, height * 0.055);
    const plateGeo = new THREE.BoxGeometry(width * 0.56, plateH, depth * 0.48);
    const plateMat = new THREE.MeshStandardNodeMaterial({
      color: '#e6c36e',
      roughness: 0.20,
      metalness: 0.92,
    });
    const crestPlate = new THREE.Mesh(plateGeo, plateMat);
    crestPlate.position.set(0, height * 0.5 + plateH * 0.35, 0.002);
    group.add(crestPlate);
    extraDisposables.push(plateGeo, plateMat);

    const vitrineGeo = new THREE.PlaneGeometry(width * 0.94, height * 0.94);
    const vitrineMat = new THREE.MeshPhysicalNodeMaterial({
      color: '#e0f2fe',
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: painted ? 0.03 : 0.14,
      clearcoat: 0.9,
      depthWrite: false,
    });
    const vitrinePane = new THREE.Mesh(vitrineGeo, vitrineMat);
    vitrinePane.position.z = depth * 0.5 + 0.003;
    group.add(vitrinePane);
    extraDisposables.push(vitrineGeo, vitrineMat);
  }

  return {
    group,
    frontMesh,
    card,
    setFoilGlare(gx: number, gy: number) {
      uGlare.value.set(gx, gy);
    },
    dispose() {
      cardGone = true;
      bodyGeo.dispose();
      frontGeo.dispose();
      backGeo.dispose();
      frontMat.dispose();
      backMat.dispose();
      rimMat.dispose();
      frontTex.dispose();
      backTex.dispose();
      for (const d of extraDisposables) d.dispose();
    },
  };
}
