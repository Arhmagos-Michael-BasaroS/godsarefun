import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import type { SpaceKind, StyleId } from '../types';
import { STYLES, SPACE_CONFIGS } from '../styles';
import { getCanonicalSlots, extractSlotsFromGltf, type SlotAnchorId } from '../slots';
import { getDefaultLoadoutForStyle, type CosmeticLoadout, type PropSlotId } from '../cosmetics';
import {
  classifyShellEmissiveGroup,
  createDefaultLightingGroups,
  type LightGroupId,
  type LightingGroupsConfig,
} from '../lightingGroups';
import { loadGlbSceneCached } from '../glbCache';
import { createLivingCircuitMaterial } from '../tsl/livingCircuit';
import { dressShell } from './shellDressing';
import { createLibertyDecor } from './liberty';
import { addReach, lampZ, nothing, wayOut } from './clearance';
import { FLOATER_EXTREMES, animateFloater, makeFloating, type Floater } from './floatingArtifact';
import type { HeroChoice } from '../hero';
import {
  createContactShadowTexture,
  createFernClusterTexture,
  createLotusPadTexture,
  createMossVineTexture,
  createProceduralPbrSet,
  createSakuraBranchTexture,
  isLoadableUri,
  resolvePublicAssetUrl,
  type PbrTextureSet,
  buildMedallionCanvas,
  loadCardImage,
} from '../pbrTextures';

export interface LanternRig {
  key: 'left' | 'right' | `extra_${number}`;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  light: THREE.PointLight;
  on: boolean;
}

export interface ClickablePropAnchor {
  slot: PropSlotId;
  object: THREE.Object3D;
}

export interface ArchitectureHandle {
  group: THREE.Group;
  lanterns: LanternRig[];
  iconMedallion: THREE.Group;
  slotGuides: THREE.Group;
  photoBackdrop: THREE.Mesh;
  clickableProps: ClickablePropAnchor[];
  extractedSlots: Partial<Record<SlotAnchorId, [number, number, number]>>;
  setHero: (hero: HeroChoice, symbol: string) => void;
  setEmblemTexture: (uri: string | undefined, symbol: string) => void;
  setPhotoBackdrop: (tex: THREE.Texture | null) => void;
  setShowSlots: (visible: boolean) => void;
  setLanternState: (idx: number, on: boolean) => void;
  setLightingGroups: (cfg: LightingGroupsConfig) => void;
  loadGlbShell: (uri: string) => Promise<Partial<Record<SlotAnchorId, [number, number, number]>>>;
  clearGlbShell: () => void;
  loadPropGlb: (slot: PropSlotId, uri: string) => Promise<void>;
  update: (nowSec: number, liquidityDepth: number, reducedMotion: boolean) => void;
  dispose: () => void;
}

function makeSymbolEmblemCanvas(symbol: string, accent: string, bg: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 122, 10, 128, 128, 126);
  g.addColorStop(0, '#1e293b');
  g.addColorStop(0.62, '#0f1724');
  g.addColorStop(0.86, bg);
  g.addColorStop(1, accent);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(128, 128, 124, 0, Math.PI * 2);
  ctx.fill();

  // Concentric engraved coin rings & outer brushed champagne-gold rim
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(128, 128, 86, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(128, 128, 110, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(128, 128, 103, 0, Math.PI * 2);
  ctx.stroke();

  ctx.font = '700 54px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(4, 8, 15, 0.85)';
  ctx.fillText(symbol.slice(0, 6).toUpperCase(), 130, 135);
  ctx.fillStyle = '#fef3c7';
  ctx.fillText(symbol.slice(0, 6).toUpperCase(), 128, 132);
  return c;
}

/** The centre of a space sways this far to each side (radians). */
const HERO_SWAY = 0.14;

/**
 * Builds the multi-part beveled 3D architectural sanctuary matching the canonical slot chassis
 * across all 5 styles (`S1–S5`) and all 3 space scales (`Temple`, `Shrine`, `Altar`), plus
 * Phase 3 Blender `.glb` drop-in support and 2.5D photo backdrop overlay.
 */
export function createSanctuaryArchitecture(
  spaceKind: SpaceKind,
  styleId: StyleId,
  symbol: string,
  emblemUri?: string,
  loadoutInput?: Partial<CosmeticLoadout>,
): ArchitectureHandle {
  const group = new THREE.Group();
  const st = STYLES[styleId];
  const sc = SPACE_CONFIGS[spaceKind].scaleFactor;
  const slots = getCanonicalSlots(spaceKind);
  const loadout: CosmeticLoadout = { ...getDefaultLoadoutForStyle(styleId), ...loadoutInput };
  let archDisposed = false;
  const reducedMotionPreferred =
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const disposables: Array<{ dispose: () => void }> = [];
  const sharedDracoLoader = new DRACOLoader();
  disposables.push(sharedDracoLoader);
  const sharedGltfLoader = new GLTFLoader();
  sharedGltfLoader.setDRACOLoader(sharedDracoLoader);
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const mainPbr: PbrTextureSet = createProceduralPbrSet(
    styleId === 's1_forest' ? 'moss_wall' : st.pbrPrefix,
    2.5,
  );
  const roofPbr: PbrTextureSet = createProceduralPbrSet(
    styleId === 's1_forest' ? 'roof_tiles' : st.pbrPrefix,
    3,
  );
  const goldPbr: PbrTextureSet = createProceduralPbrSet('brushed_antique_gold', 2);
  disposables.push(mainPbr, roofPbr, goldPbr);

  const lacquerPbr: PbrTextureSet | null =
    styleId === 's4_crimson' ||
    loadout.trimFinish === 'vermilion_imperial' ||
    loadout.lanterns === 'cyber_hex' ||
    loadout.heroFrame === 'jade_mandala'
      ? createProceduralPbrSet('vermilion_lacquer', 2)
      : null;
  if (lacquerPbr) disposables.push(lacquerPbr);

  const trimOverridePrefix =
    loadout.trimFinish === 'ivory_gilded'
      ? 'ivory_marble'
      : loadout.trimFinish === 'obsidian_gilded'
        ? 'obsidian_slate'
        : null;
  const trimOverridePbr: PbrTextureSet | null = trimOverridePrefix
    ? createProceduralPbrSet(trimOverridePrefix, 2)
    : null;
  if (trimOverridePbr) disposables.push(trimOverridePbr);

  // Lightened albedo tinting so real 512px PBR maps show crisp micro-detail without double-darkening
  const wallColor = st.skinLoadedShell
    ? '#ffffff'
    : styleId === 's1_forest'
      ? '#e2e8de'
      : styleId === 's5_lagoon'
        ? '#faf5ec'
        : styleId === 's4_crimson'
          ? '#c4bab4'
          : styleId === 's3_obsidian'
            ? '#88919e'
            : '#faf6ee';
  const darkColor = st.skinLoadedShell
    ? '#cbd5e1'
    : styleId === 's1_forest'
      ? '#b4c0ae'
      : styleId === 's5_lagoon'
        ? '#e4dac6'
        : styleId === 's4_crimson'
          ? '#9e928b'
          : styleId === 's3_obsidian'
            ? '#646d7a'
            : '#e5dccb';

  const wallEmissiveIntensity =
    styleId === 's10_voxel' ? 0.55 : styleId === 's8_cogforge' ? 0.9 : 1.25;

  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: mainPbr.albedo,
      normalMap: mainPbr.normal,
      roughnessMap: mainPbr.roughness,
      aoMap: mainPbr.ao,
      emissiveMap: mainPbr.emissive ?? null,
      emissive: mainPbr.emissive ? '#ffffff' : '#000000',
      emissiveIntensity: mainPbr.emissive ? wallEmissiveIntensity : 0,
      color: wallColor,
      roughness: st.wallRoughness,
      metalness: styleId === 's3_obsidian' ? 0.18 : st.skinLoadedShell ? 0.28 : 0.06,
    }),
  );

  const lacquerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: lacquerPbr?.albedo ?? null,
      normalMap: lacquerPbr?.normal ?? null,
      roughnessMap: lacquerPbr?.roughness ?? null,
      color: styleId === 's4_crimson' || lacquerPbr ? '#e8453c' : wallColor,
      roughness: styleId === 's4_crimson' || lacquerPbr ? 0.24 : st.wallRoughness,
      metalness: styleId === 's4_crimson' || lacquerPbr ? 0.14 : 0.06,
    }),
  );

  const darkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: mainPbr.albedo,
      normalMap: mainPbr.normal,
      color: darkColor,
      roughness: 0.78,
      metalness: 0.12,
    }),
  );

  const roofMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: roofPbr.albedo,
      normalMap: roofPbr.normal,
      roughnessMap: roofPbr.roughness,
      aoMap: roofPbr.ao,
      color: styleId === 's1_forest' ? '#d8e0d4' : wallColor,
      roughness: 0.68,
      metalness: 0.15,
    }),
  );

  const trimColorHex =
    loadout.trimFinish === 'vermilion_imperial'
      ? '#e6c27a'
      : loadout.trimFinish === 'ivory_gilded'
        ? '#edd596'
        : loadout.trimFinish === 'obsidian_gilded'
          ? '#c7a45a'
          : st.trimMetalness > 0.6
            ? '#f0dcaf'
            : st.trimColor;

  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: st.trimMetalness > 0.5 || loadout.trimFinish !== 'native_theme' ? goldPbr.albedo : null,
      normalMap: st.trimMetalness > 0.5 || loadout.trimFinish !== 'native_theme' ? goldPbr.normal : null,
      roughnessMap:
        st.trimMetalness > 0.5 || loadout.trimFinish !== 'native_theme' ? goldPbr.roughness : null,
      color: trimColorHex,
      roughness: 0.28,
      metalness: loadout.trimFinish !== 'native_theme' ? 0.86 : st.trimMetalness,
    }),
  );

  const frameOverrideMat = trimOverridePbr
    ? trackMat(
        new THREE.MeshStandardMaterial({
          map: trimOverridePbr.albedo,
          normalMap: trimOverridePbr.normal,
          roughnessMap: trimOverridePbr.roughness,
          aoMap: trimOverridePbr.ao,
          color: loadout.trimFinish === 'ivory_gilded' ? '#fbf6ec' : '#858e9b',
          roughness: loadout.trimFinish === 'ivory_gilded' ? 0.32 : 0.4,
          metalness: 0.16,
        }),
      )
    : null;

  const glowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: st.accentGlow,
      emissive: st.accentGlow,
      emissiveIntensity: 1.55,
      roughness: 0.2,
    }),
  );

  const shelfLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fde68a',
      emissive: styleId === 's4_crimson' || styleId === 's2_ivory' ? '#fbbf24' : '#f59e0b',
      emissiveIntensity: 1.35,
      roughness: 0.3,
    }),
  );

  let activeLightGroups: LightingGroupsConfig = createDefaultLightingGroups();
  const lightGroupMats: Record<LightGroupId, Set<THREE.MeshStandardMaterial>> = {
    neonPrimary: new Set(),
    neonAccent: new Set(),
    lanterns: new Set(),
    haloProps: new Set(),
  };

  const applySettingToMat = (
    groupId: LightGroupId,
    mat: THREE.MeshStandardMaterial,
    enabled = true,
  ): void => {
    const setting = activeLightGroups[groupId];
    const baseEm = (mat.userData.baseEmissiveHex as string | undefined) ?? '#ffffff';
    const baseCol = (mat.userData.baseColorHex as string | undefined) ?? '#ffffff';
    const baseInt =
      typeof mat.userData.baseEmissiveIntensity === 'number'
        ? mat.userData.baseEmissiveIntensity
        : 1.5;
    const isPbrMap = Boolean(mat.userData.isPbrEmissiveMap);
    const isGlass = Boolean(mat.userData.isGlass);

    mat.emissive.set(setting.color ?? baseEm);
    mat.emissiveIntensity = enabled ? baseInt * setting.brightness : 0;
    if (!isPbrMap && !isGlass) {
      mat.color.set(setting.color ?? baseCol);
    }
  };

  const registerEmissiveMat = (
    groupId: LightGroupId,
    mat: THREE.MeshStandardMaterial,
    sourceTag: string,
    isGlass = false,
    propSlot?: PropSlotId,
    lanternIndex?: number,
  ): THREE.MeshStandardMaterial => {
    if (!mat.userData.lightInitialized) {
      mat.userData.lightInitialized = true;
      mat.userData.baseEmissiveHex = `#${mat.emissive.getHexString()}`;
      mat.userData.baseColorHex = `#${mat.color.getHexString()}`;
      mat.userData.baseEmissiveIntensity =
        mat.emissiveIntensity > 0 ? mat.emissiveIntensity : 1.0;
      mat.userData.isPbrEmissiveMap = Boolean(mat.emissiveMap);
      mat.userData.isGlass = isGlass;
    }
    mat.userData.lightSource = sourceTag;
    if (propSlot) mat.userData.propSlot = propSlot;
    if (typeof lanternIndex === 'number') {
      mat.userData.lanternIndex = lanternIndex;
      mat.userData.lanternEmissive = true;
    }
    lightGroupMats[groupId].add(mat);
    const lOn = typeof lanternIndex === 'number' ? (lanternsRef[lanternIndex]?.on ?? true) : true;
    applySettingToMat(groupId, mat, lOn);
    return mat;
  };

  const clearMatsByTag = (
    groupIds: LightGroupId[],
    sourceTag: string,
    propSlot?: PropSlotId,
  ): void => {
    for (const gid of groupIds) {
      for (const m of Array.from(lightGroupMats[gid])) {
        if (m.userData.lightSource === sourceTag && (!propSlot || m.userData.propSlot === propSlot)) {
          lightGroupMats[gid].delete(m);
        }
      }
    }
  };

  const enforceNearestVoxelMaps = (mat: THREE.MeshStandardMaterial): void => {
    if (styleId !== 's10_voxel') return;
    for (const tex of [mat.map, mat.emissiveMap, mat.roughnessMap]) {
      if (tex) {
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.needsUpdate = true;
      }
    }
  };

  let lanternsRef: LanternRig[] = [];
  registerEmissiveMat('neonPrimary', glowMat, 'procedural');
  registerEmissiveMat('neonAccent', shelfLightMat, 'procedural');

  const shellGroup = new THREE.Group();
  shellGroup.scale.setScalar(sc);
  group.add(shellGroup);

  // Separate overlay group keeps interactive NFT props, lanterns, medallion, and foliage
  // visible when an external Blender `.glb` sanctuary shell replaces `shellGroup`.
  const isCourtyard = spaceKind === 'shrine';
  const isRotunda = spaceKind === 'temple';
  const isAltar = spaceKind === 'altar';
  const overlayScale = isCourtyard ? sc : 1.0;

  const overlayGroup = new THREE.Group();
  overlayGroup.scale.setScalar(overlayScale);
  group.add(overlayGroup);
  const bodyW = isAltar ? 4.4 : spaceKind === 'shrine' ? 6.4 : 5.4;
  const bodyH = isAltar ? 2.65 : 3.25;

  const isOpenMoonGate =
    st.archStyle === 'moon_gate_cyber' ||
    st.archStyle === 'sea_glass_moon' ||
    loadout.heroFrame === 'jade_mandala';
  const accentFrameMat =
    loadout.trimFinish === 'vermilion_imperial'
      ? lacquerMat
      : frameOverrideMat
        ? frameOverrideMat
        : styleId === 's4_crimson'
          ? lacquerMat
          : wallMat;

  const clickableProps: ClickablePropAnchor[] = [];
  const animatedSpinners: Array<{ obj: THREE.Object3D; speed: number; tag?: string }> = [];
  const removeSpinnersByTag = (tag: string): void => {
    for (let i = animatedSpinners.length - 1; i >= 0; i--) {
      if (animatedSpinners[i]?.tag === tag) {
        animatedSpinners.splice(i, 1);
      }
    }
  };
  const registerGlbSpinners = (root: THREE.Object3D, tag: string): void => {
    root.traverse((obj) => {
      if (obj.name.startsWith('SpinCCW_')) {
        animatedSpinners.push({ obj, speed: -0.22, tag });
      } else if (obj.name.startsWith('Spin_')) {
        animatedSpinners.push({ obj, speed: 0.22, tag });
      }
    });
  };
  const crystalHoverers: Array<{ obj: THREE.Object3D; baseY: number; phase: number }> = [];

  // 1. Central Back Wall (closed niche for forest/marble/obsidian; open sky portal for Moon-Gate styles)
  if (isOpenMoonGate) {
    const basePlinthGeo = trackGeo(new THREE.BoxGeometry(2.35, 1.05, 0.52));
    const basePlinth = new THREE.Mesh(basePlinthGeo, darkMat);
    basePlinth.position.set(0, 0.525, -1.45);
    basePlinth.receiveShadow = true;
    shellGroup.add(basePlinth);
  } else {
    const centerWallGeo = trackGeo(new THREE.BoxGeometry(2.35, bodyH, 0.52));
    const centerWall = new THREE.Mesh(centerWallGeo, darkMat);
    centerWall.position.set(0, bodyH * 0.5 + 0.35, -1.45);
    centerWall.castShadow = true;
    centerWall.receiveShadow = true;
    shellGroup.add(centerWall);
  }

  // Side recessed alcove backings + 3 shelves per side
  const shelfX = isAltar ? 1.78 : 2.15;
  const alcoveW = isAltar ? 1.18 : 1.38;
  const alcoveBackGeo = trackGeo(new THREE.BoxGeometry(alcoveW, 2.35, 0.24));
  const shelfPlankGeo = trackGeo(new THREE.BoxGeometry(alcoveW * 0.94, 0.08, 0.34));
  const ledStripGeo = trackGeo(new THREE.BoxGeometry(alcoveW * 0.86, 0.025, 0.04));

  for (const side of [-1, 1]) {
    const alcoveBack = new THREE.Mesh(alcoveBackGeo, darkMat);
    alcoveBack.position.set(side * shelfX, 1.75, -1.32);
    alcoveBack.receiveShadow = true;
    shellGroup.add(alcoveBack);

    // Side alcove outer & inner stone/lacquer pilasters
    const innerH = bodyH + 0.12;
    const outerH = styleId === 's1_forest' ? bodyH - 0.34 : bodyH + 0.12;
    const innerPilGeo = trackGeo(new THREE.BoxGeometry(0.28, innerH, 0.58));
    const outerPilGeo = trackGeo(new THREE.BoxGeometry(0.28, outerH, 0.58));
    const innerPil = new THREE.Mesh(innerPilGeo, accentFrameMat);
    innerPil.position.set(side * (shelfX - alcoveW * 0.58), innerH * 0.5 + 0.26, -1.16);
    innerPil.castShadow = true;
    const outerPil = new THREE.Mesh(outerPilGeo, accentFrameMat);
    outerPil.position.set(side * (shelfX + alcoveW * 0.58), outerH * 0.5 + 0.26, -1.16);
    outerPil.castShadow = true;
    shellGroup.add(innerPil, outerPil);

    // Glowing vertical trim on pilasters for cyber / ivory / obsidian styles
    if (styleId !== 's1_forest') {
      const seamGeo = trackGeo(new THREE.BoxGeometry(0.028, bodyH - 0.1, 0.03));
      const seam = new THREE.Mesh(seamGeo, glowMat);
      seam.position.set(side * (shelfX - alcoveW * 0.58), bodyH * 0.5 + 0.32, -0.86);
      shellGroup.add(seam);
    }

    // 3 shelves + warm hidden under-shelf LED bar
    const shelfYs = [2.38, 1.78, 1.18];
    for (const sy of shelfYs) {
      const plank = new THREE.Mesh(shelfPlankGeo, wallMat);
      plank.position.set(side * shelfX, sy - 0.16, -1.12);
      plank.castShadow = true;
      plank.receiveShadow = true;
      shellGroup.add(plank);

      const led = new THREE.Mesh(ledStripGeo, shelfLightMat);
      led.position.set(side * shelfX, sy + 0.24, -1.18);
      shellGroup.add(led);
    }

    // Top lintel & bottom sill of alcove
    const sillGeo = trackGeo(new THREE.BoxGeometry(alcoveW + 0.2, 0.16, 0.48));
    const topLintel = new THREE.Mesh(sillGeo, wallMat);
    topLintel.position.set(side * shelfX, 2.98, -1.15);
    const botSill = new THREE.Mesh(sillGeo, wallMat);
    botSill.position.set(side * shelfX, 0.56, -1.15);
    shellGroup.add(topLintel, botSill);
  }

  // 2. Central Portal Arch / Secular Moon-Gate / Replaceable HeroFrame Relic
  const heroFrameGroup = new THREE.Group();
  heroFrameGroup.position.set(
    0,
    isRotunda ? 2.75 : isAltar ? 1.24 : 2.02,
    isRotunda ? -5.08 : isAltar ? -0.86 : -1.08,
  );
  if (isRotunda) {
    heroFrameGroup.scale.setScalar(1.06);
  } else if (isAltar) {
    heroFrameGroup.scale.setScalar(0.36);
  }
  heroFrameGroup.userData.propSlot = 'heroFrame';
  overlayGroup.add(heroFrameGroup);
  clickableProps.push({ slot: 'heroFrame', object: heroFrameGroup });

  const crystalMat = registerEmissiveMat(
    'haloProps',
    trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#e9d5ff',
        roughness: 0.12,
        metalness: 0.08,
        clearcoat: 1.0,
        emissive: '#a855f7',
        emissiveIntensity: 0.35,
      }),
    ) as unknown as THREE.MeshStandardMaterial,
    'procedural',
  );

  if (loadout.heroFrame === 'jade_mandala') {
    const outerMoon = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.98, 0.11, 16, 48)),
      lacquerMat,
    );
    const jadeOctMat = registerEmissiveMat(
      'haloProps',
      trackMat(
        new THREE.MeshStandardMaterial({
          color: '#34d399',
          emissive: '#10b981',
          emissiveIntensity: 1.65,
          roughness: 0.22,
        }),
      ),
      'procedural',
    );
    const jadeOct = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.74, 0.03, 10, 8)),
      jadeOctMat,
    );
    jadeOct.position.z = 0.03;
    const brassRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.58, 0.018, 10, 48)),
      trimMat,
    );
    brassRing.position.z = 0.05;
    heroFrameGroup.add(outerMoon, jadeOct, brassRing);
    animatedSpinners.push({ obj: jadeOct, speed: 0.12 });
  } else if (loadout.heroFrame === 'gold_astrolabe') {
    const archMesh = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.88, 0.11, 12, 36, Math.PI)),
      accentFrameMat,
    );
    archMesh.position.set(0, 0.13, -0.04);
    const goldRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.7, 0.036, 14, 48)),
      trimMat,
    );
    const cyanRingMat = registerEmissiveMat(
      'haloProps',
      trackMat(
        new THREE.MeshStandardMaterial({
          color: '#5eead4',
          emissive: '#22d3ee',
          emissiveIntensity: 1.55,
          roughness: 0.2,
        }),
      ),
      'procedural',
    );
    const cyanRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.54, 0.022, 12, 48)),
      cyanRingMat,
    );
    cyanRing.position.z = 0.03;
    const lugGeo = trackGeo(new THREE.SphereGeometry(0.048, 10, 10));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const lug = new THREE.Mesh(lugGeo, trimMat);
      lug.position.set(Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0.04);
      goldRing.add(lug);
    }
    heroFrameGroup.add(archMesh, goldRing, cyanRing);
    animatedSpinners.push({ obj: goldRing, speed: 0.16 });
  } else if (loadout.heroFrame === 'prism_halo') {
    const seaArch = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.95, 0.11, 16, 48)),
      trackMat(
        new THREE.MeshPhysicalMaterial({
          color: '#a5f3fc',
          roughness: 0.12,
          metalness: 0.05,
          transmission: 0.55,
          thickness: 0.4,
          clearcoat: 1.0,
        }),
      ),
    );
    const quartzHalo = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.68, 0.034, 14, 48)),
      crystalMat,
    );
    quartzHalo.position.z = 0.03;
    const octGeo = trackGeo(new THREE.OctahedronGeometry(0.12));
    for (const side of [-1, 1]) {
      const jewel = new THREE.Mesh(octGeo, crystalMat);
      jewel.scale.set(0.75, 1.35, 0.75);
      jewel.position.set(side * 0.86, -0.25, 0.08);
      heroFrameGroup.add(jewel);
      crystalHoverers.push({ obj: jewel, baseY: -0.25, phase: side * 1.4 });
    }
    heroFrameGroup.add(seaArch, quartzHalo);
  } else if (isOpenMoonGate) {
    const ringGeo = trackGeo(new THREE.TorusGeometry(0.98, 0.12, 16, 48));
    const ringMat = st.archStyle === 'sea_glass_moon'
      ? trackMat(
          new THREE.MeshPhysicalMaterial({
            color: '#a5f3fc',
            roughness: 0.12,
            metalness: 0.05,
            transmission: 0.55,
            thickness: 0.4,
            clearcoat: 1.0,
          }),
        )
      : accentFrameMat;
    const moonGate = new THREE.Mesh(ringGeo, ringMat);
    moonGate.position.z = -0.04;
    moonGate.castShadow = true;
    moonGate.userData.proceduralPortalArch = true;
    const halo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.76, 0.024, 12, 64)), glowMat);
    heroFrameGroup.add(moonGate, halo);
  } else {
    const arch = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.86, 0.11, 12, 36, Math.PI)),
      accentFrameMat,
    );
    arch.position.set(0, 0.13, -0.04);
    arch.castShadow = true;
    arch.userData.proceduralPortalArch = true;
    const halo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.56, 0.024, 12, 48)), glowMat);
    heroFrameGroup.add(arch, halo);
  }

  // 3. Roof / Crown Silhouette per Style
  if (styleId === 's1_forest') {
    // Sweeping concave curved stone-tiled roof flush over center sanctuary + slim ridgepole crest
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-1.85, 3.24);
    roofShape.quadraticCurveTo(-0.9, 3.45, 0, 4.02);
    roofShape.quadraticCurveTo(0.9, 3.45, 1.85, 3.24);
    roofShape.lineTo(1.85, 3.10);
    roofShape.lineTo(-1.85, 3.10);
    roofShape.closePath();

    const mainRoofGeo = trackGeo(
      new THREE.ExtrudeGeometry(roofShape, { depth: 1.32, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 }),
    );
    mainRoofGeo.translate(0, 0, -1.8);
    const mainRoof = new THREE.Mesh(mainRoofGeo, roofMat);
    mainRoof.castShadow = true;
    shellGroup.add(mainRoof);

    // Flanking lower wing roofs flush atop wing lintels
    const wingRoofGeo = trackGeo(new THREE.BoxGeometry(1.75, 0.16, 1.12));
    for (const side of [-1, 1]) {
      const wr = new THREE.Mesh(wingRoofGeo, roofMat);
      wr.position.set(side * shelfX, 3.12, -1.14);
      wr.rotation.z = -side * 0.14;
      wr.castShadow = true;
      shellGroup.add(wr);
    }

    // Slim architectural ridgepole aligned flush along the pointed gable crest
    const ridgeBeamGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.10, 1.44));
    const ridgeBeam = new THREE.Mesh(ridgeBeamGeo, trimMat);
    ridgeBeam.position.set(0, 4.02, -1.14);
    shellGroup.add(ridgeBeam);
  } else {
    // Cornice entablature with metallic trim & glowing frieze band
    const corniceGeo = trackGeo(new THREE.BoxGeometry(bodyW + 0.55, 0.26, 0.85));
    const cornice = new THREE.Mesh(corniceGeo, accentFrameMat);
    cornice.position.set(0, bodyH + 0.42, -1.16);
    cornice.castShadow = true;
    shellGroup.add(cornice);

    const trimBandGeo = trackGeo(new THREE.BoxGeometry(bodyW + 0.6, 0.06, 0.9));
    const trimBand = new THREE.Mesh(trimBandGeo, trimMat);
    trimBand.position.set(0, bodyH + 0.28, -1.16);
    shellGroup.add(trimBand);

    const glowLineGeo = trackGeo(new THREE.BoxGeometry(bodyW + 0.58, 0.022, 0.04));
    const glowLine = new THREE.Mesh(glowLineGeo, glowMat);
    glowLine.position.set(0, bodyH + 0.37, -0.71);
    shellGroup.add(glowLine);
  }

  // 4. Hybrid 3 Wide Flat-Riser Stepped Altar Terraces + Courtyard Retaining Dais
  const daisGeo = trackGeo(new THREE.BoxGeometry(bodyW + 1.2, 0.34, 1.45));
  const dais = new THREE.Mesh(daisGeo, wallMat);
  dais.position.set(0, 0.17, -1.15);
  dais.receiveShadow = true;
  shellGroup.add(dais);

  const tierSpecs = [
    { w: isAltar ? 3.2 : 3.4, y: 0.72, h: 0.28, z: -0.32, d: 0.66 },
    { w: isAltar ? 3.65 : 3.9, y: 0.44, h: 0.28, z: 0.32, d: 0.66 },
    { w: isAltar ? 4.1 : 4.4, y: 0.16, h: 0.28, z: 0.98, d: 0.68 },
  ];
  for (const t of tierSpecs) {
    const stepGeo = trackGeo(new THREE.BoxGeometry(t.w, t.h, t.d));
    const stepMesh = new THREE.Mesh(stepGeo, darkMat);
    stepMesh.position.set(0, t.y, t.z);
    stepMesh.castShadow = true;
    stepMesh.receiveShadow = true;
    shellGroup.add(stepMesh);

    const capGeo = trackGeo(new THREE.BoxGeometry(t.w + 0.06, 0.05, t.d + 0.06));
    const capMesh = new THREE.Mesh(capGeo, styleId === 's4_crimson' ? lacquerMat : wallMat);
    capMesh.position.set(0, t.y + t.h * 0.5 + 0.02, t.z);
    capMesh.receiveShadow = true;
    shellGroup.add(capMesh);

    if (styleId !== 's1_forest') {
      const stripGeo = trackGeo(new THREE.BoxGeometry(t.w + 0.07, 0.018, 0.025));
      const strip = new THREE.Mesh(stripGeo, styleId === 's4_crimson' ? glowMat : trimMat);
      strip.position.set(0, t.y + t.h * 0.5 + 0.01, t.z + t.d * 0.5 + 0.02);
      shellGroup.add(strip);
    }
  }

  // 5. Flanking Low Offering Pedestals (+ optional wax candles for S3 / Altar)
  const pedGeo = trackGeo(new THREE.BoxGeometry(0.86, 0.44, 0.86));
  const pedCapGeo = trackGeo(new THREE.BoxGeometry(0.94, 0.07, 0.94));
  const candleBodyGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.036, 0.22, 10));
  const candleMat = trackMat(new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.55 }));
  const wickFlameGeo = trackGeo(new THREE.SphereGeometry(0.026, 8, 8));
  const wickFlameMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#ffcf70' }),
  );

  for (const side of [-1, 1]) {
    const px = side * 2.45;
    const pz = 0.68;
    const ped = new THREE.Mesh(pedGeo, wallMat);
    ped.position.set(px, 0.22, pz);
    ped.castShadow = true;
    ped.receiveShadow = true;
    const pedCap = new THREE.Mesh(pedCapGeo, trimMat);
    pedCap.position.set(px, 0.46, pz);
    shellGroup.add(ped, pedCap);

    if (st.hasTierCandles || isAltar) {
      for (const [ox, oz, hScale] of [
        [-0.22, 0.14, 1.0],
        [-0.08, 0.22, 0.72],
        [0.2, 0.18, 0.85],
      ]) {
        const cm = new THREE.Mesh(candleBodyGeo, candleMat);
        cm.scale.y = hScale;
        cm.position.set(px + ox, 0.5 + 0.11 * hScale, pz + oz);
        const fl = new THREE.Mesh(wickFlameGeo, wickFlameMat);
        fl.position.set(px + ox, 0.5 + 0.23 * hScale, pz + oz);
        shellGroup.add(cm, fl);
      }
    }
  }

  // 6. Central Rotating Emblem Medallion
  if (styleId === 's11_liberty') {
    const liberty = createLibertyDecor(spaceKind, trimMat, reducedMotionPreferred);
    overlayGroup.add(liberty.group);
    disposables.push(liberty);
  }
  const iconMedallion = new THREE.Group();
  const iconSlot = slots.SLOT_ICON_HERO;
  iconMedallion.position.set(
    iconSlot.position[0] / overlayScale,
    iconSlot.position[1] / overlayScale,
    iconSlot.position[2] / overlayScale,
  );
  if (isRotunda) {
    iconMedallion.scale.setScalar(1.12);
  } else if (isAltar) {
    iconMedallion.scale.setScalar(0.42);
  }
  overlayGroup.add(iconMedallion);

  const rimGeo = trackGeo(new THREE.TorusGeometry(0.42, 0.042, 14, 48));
  const rimMesh = new THREE.Mesh(rimGeo, trimMat);
  iconMedallion.add(rimMesh);

  let emblemTex: THREE.Texture | null = null;
  const discRingGeo = trackGeo(new THREE.CylinderGeometry(0.39, 0.39, 0.04, 36));
  discRingGeo.rotateX(Math.PI / 2);
  const discGeo = trackGeo(new THREE.CircleGeometry(0.39, 36));
  const discMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.22,
      metalness: 0.68,
      emissive: st.accentGlow,
      emissiveIntensity: 0.10,
      side: THREE.DoubleSide,
    }),
  );
  const discEdgeMesh = new THREE.Mesh(discRingGeo, trimMat);
  const discMesh = new THREE.Mesh(discGeo, discMat);
  discMesh.position.z = 0.022;
  const discBackMesh = new THREE.Mesh(discGeo, discMat);
  discBackMesh.position.z = -0.022;
  discBackMesh.rotation.y = Math.PI;
  iconMedallion.add(discEdgeMesh, discMesh, discBackMesh);
  let statue: THREE.Object3D | null = null;
  /** A two-faced statue (the Michaelism coin) turns slowly; it faces front for visitors who ask for less motion. */
  let statueSpin = false;
  /** True while the centre shows a picture (a token icon or an NFT), which keeps its own light. */
  let pictureShown = false;
  let heroSeq = 0;
  const STATUE_Z = 0.1;
  const APSE_FILL_Z = -4.4;
  let apseFill: THREE.PointLight | null = null;
  /**
   * Statues are as deep as they like, and they sway: a deep one reached back through the light ring behind it. This brings
   * it forward just as far as it needs. Called when the statue or the ring has arrived.
   */
  const standClear = () => {
    if (!statue) return;
    statue.position.z = STATUE_Z;
    if (!heroFrameGroup.visible) return;
    iconMedallion.position.y = iconSlot.position[1] / overlayScale;
    iconMedallion.rotation.y = 0;
    overlayGroup.updateWorldMatrix(true, true);
    const toRing = new THREE.Matrix4().makeTranslation(heroFrameGroup.position.clone().negate()).multiply(overlayGroup.matrixWorld.clone().invert());
    const ring = addReach(nothing(), heroFrameGroup, toRing, 1);
    const body = nothing();
    const floater = floaters.get('hero');
    for (const sway of [-HERO_SWAY, 0, HERO_SWAY]) {
      iconMedallion.rotation.y = sway;
      for (const [x, y, z] of floater ? FLOATER_EXTREMES : [[0, 0, 0]]) {
        floater?.pivot.rotation.set(x, y, z);
        addReach(body, statue, toRing, -1);
      }
    }
    iconMedallion.rotation.y = 0;
    const way = wayOut(ring, body);
    statue.position.z = STATUE_Z + way / iconMedallion.scale.z;
    if (!apseFill) return;
    // Its light goes with it, or its face would lie in the dark; and it keeps away from the statue's skin.
    const lamp = apseFill.position.clone().sub(heroFrameGroup.position);
    lamp.z += APSE_FILL_Z + way - apseFill.position.z;
    apseFill.position.z = heroFrameGroup.position.z + lampZ(lamp, statue, toRing);
  };
  const showMedallion = (on: boolean) => {
    for (const part of [rimMesh, discEdgeMesh, discMesh, discBackMesh]) part.visible = on;
    if (statue) iconMedallion.remove(statue);
    statue = null;
  };

  const applySymbolFallback = (sym: string) => {
    const tex = new THREE.CanvasTexture(makeSymbolEmblemCanvas(sym, st.trimColor, st.secondaryColor));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    emblemTex?.dispose();
    emblemTex = tex;
    discMat.map = tex;
    discMat.needsUpdate = true;
  };
  applySymbolFallback(symbol);

  // 7. Replaceable Clickable Lanterns / Candelabras / Brazier Urns (`slot = 'lanterns'`)
  const lanterns: LanternRig[] = [];
  lanternsRef = lanterns;
  const lanternCoords: Array<{ key: LanternRig['key']; x: number; y: number; z: number; scale: number }> =
    isCourtyard
      ? [
          { key: 'left', x: -3.25, y: 0, z: 1.45, scale: 1.0 },
          { key: 'right', x: 3.25, y: 0, z: 1.45, scale: 1.0 },
          { key: 'extra_1', x: -4.25, y: 0, z: 0.85, scale: 1.0 },
          { key: 'extra_2', x: 4.25, y: 0, z: 0.85, scale: 1.0 },
        ]
      : isRotunda
        ? [
            { key: 'left', x: -3.25, y: 0.4, z: -1.65, scale: 0.88 },
            { key: 'right', x: 3.25, y: 0.4, z: -1.65, scale: 0.88 },
          ]
        : [
            { key: 'left', x: -1.04, y: 0.77, z: -0.36, scale: 0.24 },
            { key: 'right', x: 1.04, y: 0.77, z: -0.36, scale: 0.24 },
          ];

  const lBaseGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.32, 0.22, 6));
  const lShaftGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.72, 8));
  const lPlateGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.22, 0.1, 6));
  const lCoreGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.24, 0.22));
  const lCapGeo = trackGeo(new THREE.ConeGeometry(0.38, 0.24, 6));
  const lFinialGeo = trackGeo(new THREE.SphereGeometry(0.065, 10, 10));

  const jadeCoreMat = registerEmissiveMat(
    'lanterns',
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#a7f3d0',
        emissive: '#10b981',
        emissiveIntensity: 2.6,
        roughness: 0.2,
      }),
    ),
    'procedural',
  );
  const darkIronMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.38, metalness: 0.72 }),
  );
  const marbleUrnPbr: PbrTextureSet | null =
    loadout.lanterns === 'marble_urn'
      ? trimOverridePbr ?? (styleId === 's2_ivory' ? mainPbr : createProceduralPbrSet('ivory_marble', 2))
      : null;
  if (marbleUrnPbr && marbleUrnPbr !== trimOverridePbr && marbleUrnPbr !== mainPbr) {
    disposables.push(marbleUrnPbr);
  }
  const marbleUrnMat = marbleUrnPbr
    ? trackMat(
        new THREE.MeshStandardMaterial({
          map: marbleUrnPbr.albedo,
          normalMap: marbleUrnPbr.normal,
          color: '#faf6ed',
          roughness: 0.24,
          metalness: 0.08,
        }),
      )
    : wallMat;
  const cyanCollarMat = registerEmissiveMat(
    'lanterns',
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#99f6e4',
        emissive: '#22d3ee',
        emissiveIntensity: 2.4,
        roughness: 0.18,
      }),
    ),
    'procedural',
  );

  for (const lc of lanternCoords) {
    const lg = new THREE.Group();
    lg.position.set(lc.x, lc.y, lc.z);
    lg.scale.setScalar(lc.scale);
    lg.userData.propSlot = 'lanterns';

    const coreMat = registerEmissiveMat(
      'lanterns',
      trackMat(
        new THREE.MeshStandardMaterial({
          color: '#ffe082',
          emissive: '#ff9e2c',
          emissiveIntensity: 3.2,
          roughness: 0.2,
        }),
      ),
      'procedural',
      false,
      'lanterns',
      lanterns.length,
    );

    let coreMesh: THREE.Mesh;
    let lightColor = '#ffaa4c';
    let lightY = 1.18;

    if (loadout.lanterns === 'cyber_hex') {
      const hexPed = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 0.22, 6)), darkIronMat);
      hexPed.position.y = 0.11;
      const hexColumn = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.21, 0.62, 6)), lacquerMat);
      hexColumn.position.y = 0.53;
      coreMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.36, 6)), jadeCoreMat);
      coreMesh.position.y = 1.02;
      const cage = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.2, 0.025, 6, 6)), trimMat);
      cage.rotation.x = Math.PI / 2;
      cage.position.y = 1.02;
      const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.36, 0.24, 6)), darkIronMat);
      cap.position.y = 1.32;
      const fin = new THREE.Mesh(lFinialGeo, trimMat);
      fin.position.y = 1.48;
      lg.add(hexPed, hexColumn, coreMesh, cage, cap, fin);
      lightColor = '#34d399';
      lightY = 1.08;
    } else if (loadout.lanterns === 'bronze_candelabra') {
      const bPed = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.32, 0.24, 8)), trimMat);
      bPed.position.y = 0.12;
      const bStem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 0.84, 12)), trimMat);
      bStem.position.y = 0.66;
      const crossBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.055, 0.07)), trimMat);
      crossBar.position.y = 1.04;
      const cGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.048, 0.24, 12));
      const fGeo = trackGeo(new THREE.SphereGeometry(0.036, 10, 10));
      const flameGroup = new THREE.Group();
      flameGroup.position.y = 1.18;
      for (const [cx, cy] of [
        [-0.22, 0.0],
        [0.0, 0.06],
        [0.22, 0.0],
      ]) {
        const candle = new THREE.Mesh(cGeo, candleMat);
        candle.position.set(cx, 1.12 + cy, 0);
        const cup = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.075, 0.05, 0.04, 10)), trimMat);
        cup.position.set(cx, 1.02 + cy, 0);
        const flame = new THREE.Mesh(fGeo, wickFlameMat);
        flame.scale.set(0.85, 1.4, 0.85);
        flame.position.set(cx, 0.08 + cy, 0);
        flameGroup.add(flame);
        lg.add(candle, cup);
      }
      coreMesh = new THREE.Mesh(fGeo, coreMat);
      coreMesh.position.y = 1.3;
      coreMesh.add(flameGroup);
      lg.add(bPed, bStem, crossBar, coreMesh);
      lightColor = '#ffd080';
      lightY = 1.32;
    } else if (loadout.lanterns === 'marble_urn') {
      const sqBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.16, 0.54)), marbleUrnMat);
      sqBase.position.y = 0.08;
      const goldTrim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.2, 16)), trimMat);
      goldTrim.position.y = 0.26;
      const bowl = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.18, 0.58, 16)), marbleUrnMat);
      bowl.position.y = 0.65;
      const rimLip = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.33, 0.045, 10, 24)), marbleUrnMat);
      rimLip.rotation.x = Math.PI / 2;
      rimLip.position.y = 0.94;
      coreMesh = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.28, 0.032, 10, 24)), cyanCollarMat);
      coreMesh.rotation.x = Math.PI / 2;
      coreMesh.position.y = 0.84;
      lg.add(sqBase, goldTrim, bowl, rimLip, coreMesh);
      lightColor = '#67e8f9';
      lightY = 1.05;
    } else {
      const b1 = new THREE.Mesh(lBaseGeo, wallMat);
      b1.position.y = 0.11;
      const s1 = new THREE.Mesh(lShaftGeo, wallMat);
      s1.position.y = 0.58;
      const p1 = new THREE.Mesh(lPlateGeo, wallMat);
      p1.position.y = 0.99;
      coreMesh = new THREE.Mesh(lCoreGeo, coreMat);
      coreMesh.position.y = 1.15;
      const cap = new THREE.Mesh(lCapGeo, roofMat);
      cap.position.y = 1.38;
      const fin = new THREE.Mesh(lFinialGeo, trimMat);
      fin.position.y = 1.54;
      lg.add(b1, s1, p1, coreMesh, cap, fin);
    }

    const ptLight = new THREE.PointLight(
      lightColor,
      isAltar ? 1.15 : isRotunda ? 1.8 : 3.4 * sc,
      isAltar ? 3.2 : isRotunda ? 7.5 : 9.5 * sc,
      1.5,
    );
    ptLight.userData.baseColorHex = `#${ptLight.color.getHexString()}`;
    ptLight.position.y = lightY;

    lg.add(ptLight);
    overlayGroup.add(lg);
    lanterns.push({ key: lc.key, group: lg, coreMesh, light: ptLight, on: true });
    clickableProps.push({ slot: 'lanterns', object: lg });
  }

  // Dedicated indoor global fill lighting for Temple Rotunda / Tabletop Altar
  if (isRotunda) {
    const isLightStone = styleId === 's2_ivory' || styleId === 's5_lagoon';
    const oculusFill = new THREE.PointLight(
      styleId === 's3_obsidian' ? '#a5f3fc' : styleId === 's5_lagoon' ? '#e0f7fa' : styleId === 's11_liberty' ? '#dfe8ff' : '#fff7e6',
      isLightStone ? 2.4 : 4.0,
      16.0,
      1.6,
    );
    oculusFill.position.set(0, 7.6, -0.2);
    apseFill = new THREE.PointLight('#fff0dc', isLightStone ? 1.4 : 2.2, 8.5, 1.6);
    apseFill.position.set(0, 3.2, APSE_FILL_Z);
    overlayGroup.add(oculusFill, apseFill);
  } else if (isAltar) {
    const isLightStone = styleId === 's2_ivory' || styleId === 's5_lagoon';
    const canopyLight = new THREE.PointLight('#fff1d6', isLightStone ? 1.4 : 2.3, 6.5, 1.6);
    canopyLight.position.set(0, 1.95, 0.2);
    const deskFill = new THREE.PointLight('#f8fafc', isLightStone ? 0.8 : 1.2, 5.5, 1.6);
    deskFill.position.set(-1.1, 1.45, 0.95);
    overlayGroup.add(canopyLight, deskFill);
  }

  // 8. Surrounding Environment, Grounded Contact Shadows, Lotus Lilies & Clickable Side Sculptures (`slot = 'sideProps'`)
  const contactTex = createContactShadowTexture();
  disposables.push(contactTex);
  const contactMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    }),
  );
  const contactPlaneGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const addContactShadow = (cx: number, cz: number, sx: number, sz: number) => {
    const sm = new THREE.Mesh(contactPlaneGeo, contactMat);
    sm.rotation.x = -Math.PI / 2;
    sm.position.set(cx, 0.009, cz);
    sm.scale.set(sx, sz, 1);
    overlayGroup.add(sm);
  };

  if (isCourtyard) {
    addContactShadow(0, -0.28, 8.2, 3.8);
    addContactShadow(-2.45, 0.68, 1.35, 1.35);
    addContactShadow(2.45, 0.68, 1.35, 1.35);
    for (const lc of lanternCoords) {
      addContactShadow(lc.x, lc.z, 1.35, 1.35);
    }
  } else if (isRotunda) {
    addContactShadow(0, -0.55, 5.8, 5.8);
    addContactShadow(-1.52, -4.95, 1.15, 1.15);
    addContactShadow(1.52, -4.95, 1.15, 1.15);
    for (const lc of lanternCoords) {
      addContactShadow(lc.x, lc.z, 1.15, 1.15);
    }
  }

  const sidePropGroups: THREE.Group[] = [];
  if (st.foliageMode === 'forest' && isCourtyard) {
    // Organic sculpted gnarled cedar/sakura trunks loaded asynchronously via Blender .glb (thin fallback until loaded)
    const treeFallbackRoot = new THREE.Group();
    const barkFallbackMat = trackMat(new THREE.MeshStandardMaterial({ color: '#332924', roughness: 0.92 }));
    const fallbackGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.24, 5.4, 8));
    for (const [tx, tz, tiltZ] of [
      [-4.75, -1.65, -0.08],
      [4.75, -1.65, 0.08],
    ]) {
      const ft = new THREE.Mesh(fallbackGeo, barkFallbackMat);
      ft.position.set(tx, 2.7, tz);
      ft.rotation.z = tiltZ;
      ft.castShadow = true;
      treeFallbackRoot.add(ft);
    }
    overlayGroup.add(treeFallbackRoot);

    void loadGlbSceneCached(
      resolvePublicAssetUrl('/models/props/prop_gnarled_sakura_tree.glb'),
      sharedGltfLoader,
    )
      .then((gltf) => {
        if (archDisposed) return;
        treeFallbackRoot.visible = false;
        for (const [tx, tz, rotY] of [
          [-4.75, -1.65, 0.15],
          [4.75, -1.65, Math.PI - 0.15],
        ]) {
          const cloned = gltf.scene.clone(true);
          cloned.position.set(tx, 0, tz);
          cloned.rotation.y = rotY;
          cloned.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });
          overlayGroup.add(cloned);
        }
      })
      .catch(() => {
        // Keep subtle fallback trunks if offline
      });

    // Overhanging 512px transparent sakura blossom branch cutouts
    const sakuraTex = createSakuraBranchTexture(() => archDisposed);
    disposables.push(sakuraTex);
    const sakMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: sakuraTex,
        transparent: true,
        alphaTest: 0.15,
        side: THREE.DoubleSide,
      }),
    );
    const sakGeo = trackGeo(new THREE.PlaneGeometry(3.4, 3.2));
    const sakL = new THREE.Mesh(sakGeo, sakMat);
    sakL.position.set(-3.05, 3.65, 0.9);
    const sakR = new THREE.Mesh(sakGeo, sakMat);
    sakR.position.set(3.05, 3.65, 0.9);
    sakR.scale.x = -1;
    overlayGroup.add(sakL, sakR);

    // Hanging mossy ivy clusters under flanking eaves
    const mossVineTex = createMossVineTexture(() => archDisposed);
    disposables.push(mossVineTex);
    const vineMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: mossVineTex,
        transparent: true,
        alphaTest: 0.18,
        side: THREE.DoubleSide,
      }),
    );
    const vineGeo = trackGeo(new THREE.PlaneGeometry(1.55, 1.05));
    for (const [vx, vy, vz] of [
      [-2.15, 2.58, -0.78],
      [2.15, 2.58, -0.78],
    ]) {
      const vm = new THREE.Mesh(vineGeo, vineMat);
      vm.position.set(vx, vy, vz);
      overlayGroup.add(vm);
    }

    // Forest fern cutouts
    const fernTex = createFernClusterTexture(() => archDisposed);
    disposables.push(fernTex);
    const fernMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: fernTex,
        transparent: true,
        alphaTest: 0.2,
        side: THREE.DoubleSide,
        roughness: 0.78,
      }),
    );
    const fernGeo = trackGeo(new THREE.PlaneGeometry(0.95, 0.95));
    for (const [fx, fz, ry] of [
      [-3.85, 0.85, 0.3],
      [-3.45, 0.45, -0.4],
      [3.85, 0.85, -0.3],
      [3.45, 0.45, 0.4],
    ]) {
      const fm = new THREE.Mesh(fernGeo, fernMat);
      fm.position.set(fx, 0.45, fz);
      fm.rotation.y = ry;
      overlayGroup.add(fm);
    }
  }

  // Floating water lily pads & lotus blossoms on outdoor Shrine Forest & Coastal lagoon waters
  if ((st.foliageMode === 'forest' || st.foliageMode === 'coastal') && isCourtyard) {
    const lotusTex = createLotusPadTexture(() => archDisposed);
    disposables.push(lotusTex);
    const lotusMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: lotusTex,
        transparent: true,
        alphaTest: 0.22,
        side: THREE.DoubleSide,
        roughness: 0.55,
      }),
    );
    const lotusGeo = trackGeo(new THREE.PlaneGeometry(0.92, 0.92));
    for (const [lx, lz, lrot, lscale] of [
      [-4.15, 2.45, 0.35, 1.05],
      [-3.25, 3.35, 1.4, 0.82],
      [4.2, 2.5, -0.65, 1.0],
      [3.35, 3.25, 2.1, 0.85],
    ]) {
      const lm = new THREE.Mesh(lotusGeo, lotusMat);
      lm.rotation.set(-Math.PI / 2, 0, lrot);
      lm.scale.setScalar(lscale);
      lm.position.set(lx, 0.015, lz);
      overlayGroup.add(lm);
    }
  }

  // The stone Shiba guardians keep watch in a pair at the foot of the steps, where they are seen (not behind the lanterns).
  const guardians = isCourtyard && loadout.sideProps === 'guardian_shiba';
  const sidePropAnchors: Array<[number, number, number, number]> = guardians
    ? [
        [-2.62, 0, 1.78, 0.72],
        [2.62, 0, 1.78, 0.72],
      ]
    : isAltar
    ? [
        [-0.82, 0.72, -0.36, 0.24],
        [0.82, 0.72, -0.36, 0.24],
      ]
    : isRotunda
      ? [
          [-2.75, 0.0, -3.55, 0.82],
          [2.75, 0.0, -3.55, 0.82],
        ]
      : [
          [-3.95, 0, -0.25, 1.0],
          [3.95, 0, -0.25, 1.0],
          [-2.9, 0, -0.85, 0.76],
          [2.9, 0, -0.85, 0.76],
        ];

  const shouldRenderSideProps =
    (isCourtyard && (st.foliageMode === 'forest' || st.foliageMode === 'coastal' || loadout.sideProps !== 'moss_boulders')) ||
    (isRotunda && loadout.sideProps !== 'moss_boulders') ||
    (isAltar && loadout.sideProps !== 'moss_boulders');

  if (shouldRenderSideProps) {
    const roseGoldMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#e5b299', roughness: 0.25, metalness: 0.85 }),
    );
    const coralMat = trackMat(new THREE.MeshStandardMaterial({ color: '#fb7185', roughness: 0.62 }));
    const basaltMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#28303b', roughness: 0.32, metalness: 0.22 }),
    );
    const cyanSeamMat = registerEmissiveMat(
      'haloProps',
      trackMat(
        new THREE.MeshStandardMaterial({ color: '#67e8f9', emissive: '#06b6d4', emissiveIntensity: 1.7 }),
      ),
      'procedural',
    );
    const travertinePbr =
      loadout.sideProps === 'coral_travertine' && st.pbrPrefix !== 'weathered_stone'
        ? createProceduralPbrSet('weathered_stone', 2)
        : null;
    if (travertinePbr) disposables.push(travertinePbr);
    const travertineMat = travertinePbr
      ? trackMat(
          new THREE.MeshStandardMaterial({
            map: travertinePbr.albedo,
            normalMap: travertinePbr.normal,
            color: '#f5ead8',
            roughness: 0.52,
          }),
        )
      : wallMat;

    const boulderGeo = trackGeo(new THREE.DodecahedronGeometry(0.52, 1));
    const bushGeo = trackGeo(new THREE.IcosahedronGeometry(0.16, 1));
    const hexBaseGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.48, 0.16, 6));
    const prismShaftGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.13, 0.64, 6));
    const prismTipGeo = trackGeo(new THREE.ConeGeometry(0.09, 0.18, 6));

    for (const [ax, ay, az, aScale] of sidePropAnchors) {
      const spGroup = new THREE.Group();
      spGroup.position.set(ax, ay, az);
      spGroup.scale.setScalar(aScale);
      spGroup.userData.propSlot = 'sideProps';
      if (guardians) spGroup.rotation.y = ax < 0 ? 0.32 : -0.32;

      if (loadout.sideProps === 'crystal_prisms') {
        const plinth = new THREE.Mesh(hexBaseGeo, roseGoldMat);
        plinth.position.y = 0.08;
        plinth.castShadow = true;
        spGroup.add(plinth);
        for (const [px, pz, hS, tiltX, tiltZ] of [
          [0, 0, 1.35, 0.04, 0.02],
          [-0.18, 0.1, 0.88, 0.22, 0.26],
          [0.19, 0.08, 0.94, -0.18, -0.24],
          [-0.08, -0.18, 0.78, -0.25, 0.15],
          [0.12, -0.16, 0.72, 0.2, -0.2],
        ]) {
          const spire = new THREE.Group();
          spire.position.set(px, 0.14, pz);
          spire.rotation.set(tiltX, 0, tiltZ);
          const body = new THREE.Mesh(prismShaftGeo, crystalMat);
          body.scale.set(1, hS, 1);
          body.position.y = 0.32 * hS;
          const tip = new THREE.Mesh(prismTipGeo, crystalMat);
          tip.position.y = 0.64 * hS + 0.08;
          spire.add(body, tip);
          spGroup.add(spire);
        }
      } else if (loadout.sideProps === 'coral_travertine') {
        const rock = new THREE.Mesh(boulderGeo, travertineMat);
        rock.scale.set(1.25, 0.62, 1.05);
        rock.position.y = 0.18;
        rock.castShadow = true;
        spGroup.add(rock);
        for (const [bx, by, bz, bs] of [
          [-0.18, 0.4, 0.14, 1.05],
          [0.12, 0.46, 0.06, 0.9],
          [-0.02, 0.34, 0.26, 0.78],
        ]) {
          const coral = new THREE.Mesh(bushGeo, coralMat);
          coral.position.set(bx, by, bz);
          coral.scale.setScalar(bs);
          spGroup.add(coral);
        }
      } else if (loadout.sideProps === 'obsidian_monoliths') {
        const mBase = new THREE.Mesh(hexBaseGeo, basaltMat);
        mBase.position.y = 0.08;
        spGroup.add(mBase);
        for (const [mx, mz, mh] of [
          [0, 0, 1.15],
          [-0.22, 0.12, 0.74],
          [0.2, -0.1, 0.85],
        ]) {
          const pillar = new THREE.Mesh(
            trackGeo(new THREE.CylinderGeometry(0.14, 0.18, mh, 6)),
            basaltMat,
          );
          pillar.position.set(mx, 0.16 + mh * 0.5, mz);
          pillar.castShadow = true;
          const seam = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(0.025, mh * 0.82, 0.025)),
            cyanSeamMat,
          );
          seam.position.set(mx, 0.16 + mh * 0.5, mz + 0.16);
          spGroup.add(pillar, seam);
        }
      } else {
        const bm = new THREE.Mesh(boulderGeo, wallMat);
        bm.scale.set(1.25, 0.82, 1.0);
        bm.position.y = 0.22;
        bm.castShadow = true;
        bm.receiveShadow = true;
        spGroup.add(bm);
      }

      overlayGroup.add(spGroup);
      if (!isAltar) {
        addContactShadow(ax, az, 1.65 * aScale, 1.65 * aScale);
      }
      sidePropGroups.push(spGroup);
      clickableProps.push({ slot: 'sideProps', object: spGroup });
    }
  }

  // 9. Hybrid 2.5D Photo Backdrop Plane (hidden until user drops/loads a photo)
  const bgGeo = trackGeo(new THREE.PlaneGeometry(11.5 * sc, 6.5 * sc));
  const bgMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  const photoBackdrop = new THREE.Mesh(bgGeo, bgMat);
  photoBackdrop.position.set(0, 2.75 * sc, -2.5 * sc);
  photoBackdrop.visible = false;
  group.add(photoBackdrop);

  // 10. Toggleable Canonical Slot Guides Overlay
  const slotGuides = new THREE.Group();
  slotGuides.visible = false;
  for (const s of Object.values(slots)) {
    const boxGeo = trackGeo(new THREE.BoxGeometry(s.size[0], s.size[1], Math.max(0.08, s.size[2])));
    const edgesGeo = trackGeo(new THREE.EdgesGeometry(boxGeo));
    const col =
      s.kind === 'hero' || s.kind === 'decor'
        ? '#fbbf24'
        : s.kind === 'tier'
          ? '#38bdf8'
          : s.kind === 'water'
            ? '#22d3ee'
            : '#34d399';
    const lineMat = trackMat(new THREE.LineBasicMaterial({ color: col }));
    const wire = new THREE.LineSegments(edgesGeo, lineMat);
    wire.position.set(s.position[0], s.position[1], s.position[2]);
    slotGuides.add(wire);
  }
  group.add(slotGuides);

  let externalShellRoot: THREE.Object3D | null = null;
  let emblemAbort = false;
  const loader = new THREE.TextureLoader();
  // The two front corners of the Altar desk: a place for artifacts.
  const artifactGroups: Partial<Record<PropSlotId, THREE.Group>> = {};
  if (isAltar) {
    for (const [slot, x] of [['artifactLeft', -0.64], ['artifactRight', 0.64]] as const) {
      const g = new THREE.Group();
      g.position.set(x, 0.72, -0.07);
      g.rotation.y = x < 0 ? 0.3 : -0.3;
      group.add(g);
      artifactGroups[slot] = g;
      clickableProps.push({ slot, object: g });
    }
  }

  const floaters = new Map<string, Floater>();
  const propLoadSeq: Record<PropSlotId, number> = {
    lanterns: 0,
    sideProps: 0,
    heroFrame: 0,
    trimFinish: 0,
    artifactLeft: 0,
    artifactRight: 0,
  };

  const handle: ArchitectureHandle = {
    group,
    lanterns,
    iconMedallion,
    slotGuides,
    photoBackdrop,
    clickableProps,
    extractedSlots: {},
    setEmblemTexture(uri: string | undefined, sym: string) {
      emblemAbort = true;
      if (!isLoadableUri(uri)) {
        applySymbolFallback(sym);
        return;
      }
      emblemAbort = false;
      loader.load(
        uri,
        (tex) => {
          if (emblemAbort) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          emblemTex?.dispose();
          emblemTex = tex;
          discMat.map = tex;
          discMat.needsUpdate = true;
        },
        undefined,
        () => applySymbolFallback(sym),
      );
    },
    setHero(hero: HeroChoice, sym: string) {
      const seq = ++heroSeq;
      statueSpin = hero.kind === 'statue' && hero.spin === true;
      // A turning statue (the Michaelism coin) would cut through the frame's rings: it stands free (Arhmagos, 13 Dec).
      heroFrameGroup.visible = !statueSpin;
      emblemAbort = true;
      floaters.delete('hero');
      showMedallion(true);
      discMat.metalness = 0.68;
      discMat.roughness = 0.22;
      discMat.color.setScalar(1);
      discMat.emissive.set(st.accentGlow);
      discMat.emissiveMap = null;
      discMat.needsUpdate = true;
      pictureShown = false;
      applySymbolFallback(sym);
      if (hero.kind === 'name' || !isLoadableUri(hero.uri)) return;
      if (hero.kind === 'statue') {
        loadGlbSceneCached(hero.uri, sharedGltfLoader)
          .then((gltf) => {
            if (archDisposed || seq !== heroSeq) return;
            const box = new THREE.Box3().setFromObject(gltf.scene);
            const size = box.getSize(new THREE.Vector3());
            const k = 1.5 / Math.max(size.x, size.y);
            gltf.scene.scale.setScalar(k);
            gltf.scene.position.set((-(box.min.x + box.max.x) / 2) * k, (-(box.min.y + box.max.y) / 2) * k, STATUE_Z);
            let body: THREE.Mesh | null = null;
            gltf.scene.traverse((o) => {
              if ((o as THREE.Mesh).isMesh && !body) body = o as THREE.Mesh;
            });
            showMedallion(false);
            statue = gltf.scene;
            iconMedallion.add(statue);
            const f = body ? makeFloating(body, 1, st.accentGlow) : null;
            if (f) floaters.set('hero', f);
            standClear();
          })
          .catch((e) => console.warn('hero statue failed, showing the name:', e));
        return;
      }
      loadCardImage(hero.uri, (img) => {
        if (archDisposed || seq !== heroSeq) return;
        const tex = new THREE.CanvasTexture(buildMedallionCanvas(img));
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 16;
        emblemTex?.dispose();
        emblemTex = tex;
        discMat.map = tex;
        // A picture should read like a lit sign, not like polished metal: matte, self-lit, no coloured glow on top.
        discMat.metalness = 0;
        discMat.roughness = 0.6;
        discMat.color.setScalar(0.55);
        discMat.emissive.set('#ffffff');
        discMat.emissiveMap = tex;
        discMat.emissiveIntensity = 0.75;
        pictureShown = true;
        discMat.needsUpdate = true;
      });
    },
    setPhotoBackdrop(tex: THREE.Texture | null) {
      if (bgMat.map && bgMat.map !== tex) {
        bgMat.map.dispose();
      }
      bgMat.map = tex;
      bgMat.needsUpdate = true;
      photoBackdrop.visible = tex !== null;
      if (tex !== null) {
        shellGroup.visible = false;
        overlayGroup.visible = false;
        if (externalShellRoot) externalShellRoot.visible = false;
      } else {
        overlayGroup.visible = true;
        if (externalShellRoot) {
          externalShellRoot.visible = true;
          shellGroup.visible = false;
        } else {
          shellGroup.visible = true;
        }
      }
    },
    setShowSlots(visible: boolean) {
      slotGuides.visible = visible;
    },
    setLanternState(idx: number, on: boolean) {
      const l = lanterns[idx];
      if (!l) return;
      l.on = on;
      l.light.visible = on;
      l.coreMesh.visible = on;
      l.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj.userData.lanternEmissive) {
          const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
          if (mat && 'emissiveIntensity' in mat) {
            const base =
              typeof mat.userData.baseEmissiveIntensity === 'number'
                ? mat.userData.baseEmissiveIntensity
                : 2.5;
            mat.emissiveIntensity = on ? base * activeLightGroups.lanterns.brightness : 0;
          }
        }
      });
    },
    setLightingGroups(cfg: LightingGroupsConfig) {
      activeLightGroups = cfg;
      for (const gid of ['neonPrimary', 'neonAccent', 'haloProps'] as LightGroupId[]) {
        for (const mat of lightGroupMats[gid]) {
          applySettingToMat(gid, mat, true);
        }
      }
      for (const mat of lightGroupMats.lanterns) {
        const idx = mat.userData.lanternIndex as number | undefined;
        const on = typeof idx === 'number' ? (lanterns[idx]?.on ?? true) : true;
        applySettingToMat('lanterns', mat, on);
      }
      for (const l of lanterns) {
        const baseHex = (l.light.userData.baseColorHex as string | undefined) ?? '#ffaa4c';
        l.light.color.set(cfg.lanterns.color ?? baseHex);
        l.light.intensity =
          (isAltar ? 1.15 : isRotunda ? 1.8 : 3.4 * sc) * cfg.lanterns.brightness;
      }
    },
    clearGlbShell() {
      removeSpinnersByTag('shell');
      clearMatsByTag(['neonPrimary', 'neonAccent'], 'shell');
      if (externalShellRoot) {
        group.remove(externalShellRoot);
        externalShellRoot = null;
      }
      heroFrameGroup.traverse((c) => {
        if (c.userData.proceduralPortalArch) c.visible = true;
      });
      handle.extractedSlots = {};
      shellGroup.visible = !photoBackdrop.visible;
      overlayGroup.visible = !photoBackdrop.visible;
    },
    async loadGlbShell(uri: string) {
      if (!isLoadableUri(uri) || archDisposed) return {};
      const gltf = await loadGlbSceneCached(uri, sharedGltfLoader);
      if (archDisposed) return {};
      if (externalShellRoot) {
        group.remove(externalShellRoot);
      }
      removeSpinnersByTag('shell');
      clearMatsByTag(['neonPrimary', 'neonAccent'], 'shell');
      externalShellRoot = gltf.scene;
      externalShellRoot.scale.setScalar(overlayScale);
      if (st.skinLoadedShell) {
        const clothTint =
          styleId === 's8_cogforge'
            ? '#8b1818'
            : styleId === 's6_cyber_violet'
              ? '#3b1d5e'
              : styleId === 's7_cyber_blue'
                ? '#103456'
                : styleId === 's9_circuiticus'
                  ? '#1a2538'
                  : '#8a613b';
        const skinWallMat = trackMat(
          new THREE.MeshStandardMaterial({
            map: mainPbr.albedo,
            normalMap: mainPbr.normal,
            roughnessMap: mainPbr.roughness,
            aoMap: mainPbr.ao,
            emissiveMap: mainPbr.emissive ?? null,
            emissive: mainPbr.emissive ? '#ffffff' : '#000000',
            emissiveIntensity: mainPbr.emissive ? wallEmissiveIntensity : 0,
            color: '#ffffff',
            roughness: st.wallRoughness,
            metalness: styleId === 's10_voxel' ? 0.06 : 0.32,
          }),
        );
        const skinDarkMat = trackMat(
          new THREE.MeshStandardMaterial({
            map: mainPbr.albedo,
            normalMap: mainPbr.normal,
            roughnessMap: mainPbr.roughness,
            emissiveMap: mainPbr.emissive ?? null,
            emissive: mainPbr.emissive ? st.accentGlow : '#000000',
            emissiveIntensity: mainPbr.emissive ? 0.48 : 0,
            color: st.secondaryColor,
            roughness: Math.min(0.9, st.wallRoughness + 0.12),
            metalness: styleId === 's10_voxel' ? 0.05 : 0.25,
          }),
        );
        const skinTrimMat = trackMat(
          new THREE.MeshStandardMaterial({
            map: goldPbr.albedo,
            normalMap: goldPbr.normal,
            roughnessMap: goldPbr.roughness,
            color: st.trimColor,
            roughness: styleId === 's10_voxel' ? 0.45 : 0.22,
            metalness: st.trimMetalness,
          }),
        );
        const skinClothMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: clothTint,
            roughness: 0.72,
            metalness: 0.08,
          }),
        );
        const skinGlowMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: st.accentGlow,
            emissive: st.accentGlow,
            emissiveIntensity: 2.1,
            roughness: 0.18,
            metalness: 0.2,
          }),
        );
        const skinGlassMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: st.accentGlow,
            emissive: st.accentGlow,
            emissiveIntensity: 0.65,
            transparent: true,
            opacity: 0.42,
            roughness: 0.12,
            metalness: 0.1,
          }),
        );

        externalShellRoot.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const matName =
              (Array.isArray(mesh.material)
                ? mesh.material[0]?.name
                : (mesh.material as THREE.Material | undefined)?.name
              )?.toLowerCase() ?? '';
            if (matName.includes('glass')) {
              mesh.material = skinGlassMat;
            } else if (matName.includes('glow') || matName.includes('seam') || matName.includes('crystal')) {
              mesh.material = skinGlowMat;
            } else if (matName.includes('cloth')) {
              mesh.material = skinClothMat;
            } else if (matName.includes('trim') || matName.includes('gold') || matName.includes('brass')) {
              mesh.material = skinTrimMat;
            } else if (
              matName.includes('dark') ||
              matName.includes('deep') ||
              matName.includes('shadow') ||
              matName.includes('niche') ||
              matName.includes('wood')
            ) {
              mesh.material = skinDarkMat;
            } else {
              mesh.material = skinWallMat;
            }
          }
        });
      } else {
        const registeredMats = new Set<THREE.Material>();
        externalShellRoot.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const rawMat of mats) {
              if (!rawMat || registeredMats.has(rawMat)) continue;
              registeredMats.add(rawMat);
              const stdMat = rawMat as THREE.MeshStandardMaterial;
              enforceNearestVoxelMaps(stdMat);
              const emMag = stdMat.emissive
                ? stdMat.emissive.r + stdMat.emissive.g + stdMat.emissive.b
                : 0;
              const hasEmissive = Boolean(stdMat.emissiveMap) || emMag > 0.05;
              const grp = classifyShellEmissiveGroup(stdMat.name || '', hasEmissive);
              if (grp) {
                const isGlassMat =
                  Boolean(stdMat.transparent) || (stdMat.name || '').toLowerCase().includes('glass');
                registerEmissiveMat(grp, stdMat, 'shell', isGlassMat);
              }
            }
          }
        });
      }
      if (!isCourtyard) {
        const extra = new Map<string, PbrTextureSet>();
        const set = (prefix: string): PbrTextureSet => {
          let t = extra.get(prefix);
          if (!t) {
            t = createProceduralPbrSet(prefix, 2);
            extra.set(prefix, t);
            disposables.push(t);
          }
          return t;
        };
        dressShell(externalShellRoot, styleId, (surface) =>
          surface === 'gold'
            ? goldPbr
            : surface === 'lacquer'
              ? (lacquerPbr ?? set('vermilion_lacquer'))
              : set(surface === 'wood' ? 'dark_wood' : 'ivory_marble'),
        ).forEach(trackMat);
      }
      if (styleId === 's9_circuiticus') {
        const living = new Map<THREE.Material, THREE.Material>();
        externalShellRoot.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          const mat = mesh.isMesh ? (mesh.material as THREE.MeshStandardMaterial) : null;
          if (!mat || !/CarbonChassis|ObsidianSlate/.test(mat.name)) return;
          let alive = living.get(mat);
          if (!alive) {
            alive = trackMat(
              createLivingCircuitMaterial(mat, {
                density: isAltar ? 15 : isRotunda ? 5.5 : 6.5,
                unrollRadius: isRotunda ? 6.4 : undefined,
                trace: st.accentGlow,
                gold: st.trimColor,
                strength: /Carbon/.test(mat.name) ? 1 : 0.65,
                still: reducedMotionPreferred,
              }),
            );
            living.set(mat, alive);
          }
          mesh.material = alive;
        });
      }
      heroFrameGroup.traverse((c) => {
        if (c.userData.proceduralPortalArch) c.visible = false;
      });
      shellGroup.visible = false;
      overlayGroup.visible = !photoBackdrop.visible;
      externalShellRoot.visible = !photoBackdrop.visible;
      group.add(externalShellRoot);
      registerGlbSpinners(externalShellRoot, 'shell');
      externalShellRoot.updateMatrixWorld(true);
      handle.extractedSlots = extractSlotsFromGltf(externalShellRoot);
      return handle.extractedSlots;
    },
    async loadPropGlb(slot: PropSlotId, uri: string) {
      if (!isLoadableUri(uri) || archDisposed) return;
      const seq = ++propLoadSeq[slot];
      const gltf = await loadGlbSceneCached(uri, sharedGltfLoader);
      if (archDisposed || seq !== propLoadSeq[slot]) return;

      gltf.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const sizeVec = new THREE.Vector3();
      const centerVec = new THREE.Vector3();
      box.getSize(sizeVec);
      box.getCenter(centerVec);
      const targetH = isAltar
        ? slot === 'lanterns'
          ? 0.34
          : slot === 'heroFrame'
            ? 0.44
            : slot === 'sideProps'
              ? 0.24
              : 0.24
        : isRotunda
          ? slot === 'lanterns'
            ? 1.35
            : slot === 'heroFrame'
              ? 1.55
              : 0.95
          : slot === 'lanterns'
            ? 1.55
            : slot === 'heroFrame'
              ? 1.65
              : 1.05;

      const anchors =
        slot === 'lanterns'
          ? lanterns.map((l) => l.group)
          : slot === 'sideProps'
            ? sidePropGroups
            : slot === 'heroFrame'
              ? [heroFrameGroup]
              : artifactGroups[slot]
                ? [artifactGroups[slot] as THREE.Group]
                : [];
      removeSpinnersByTag(slot);
      floaters.delete(slot);
      clearMatsByTag(
        slot === 'lanterns' ? ['lanterns'] : ['haloProps'],
        'prop',
        slot,
      );

      for (let aIdx = 0; aIdx < anchors.length; aIdx++) {
        const anchor = anchors[aIdx];
        const kept = anchor.children.filter((c) => (c as THREE.Light).isLight);
        anchor.clear();
        kept.forEach((k) => anchor.add(k));

        const anchorScale = isCourtyard ? 1.0 : Math.max(0.05, anchor.scale.y);
        const normScale = targetH / (Math.max(0.05, sizeVec.y) * anchorScale);
        const cloned = gltf.scene.clone(true);
        cloned.scale.setScalar(normScale);
        cloned.position.set(
          -centerVec.x * normScale,
          slot === 'heroFrame' ? -centerVec.y * normScale : -box.min.y * normScale,
          -centerVec.z * normScale,
        );
        const lanternOn = slot === 'lanterns' ? (lanterns[aIdx]?.on ?? true) : true;
        const targetGroup: LightGroupId = slot === 'lanterns' ? 'lanterns' : 'haloProps';
        cloned.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            if (mesh.material) {
              const mat = mesh.material as THREE.MeshStandardMaterial;
              enforceNearestVoxelMaps(mat);
              if ('envMapIntensity' in mat) {
                mat.envMapIntensity = 1.15;
              }
              const emissiveMag = mat.emissive
                ? mat.emissive.r + mat.emissive.g + mat.emissive.b
                : 0;
              const isEmissive =
                mesh.name.startsWith('Core_') ||
                mat.name.startsWith('PropMat_Emissive') ||
                Boolean(mat.emissiveMap) ||
                emissiveMag > 0.12;
              if (isEmissive) {
                const clonedMat = mat.clone();
                mesh.material = clonedMat;
                disposables.push(clonedMat);
                if (slot === 'lanterns') {
                  mesh.userData.lanternEmissive = true;
                  registerEmissiveMat(
                    'lanterns',
                    clonedMat,
                    'prop',
                    false,
                    'lanterns',
                    aIdx,
                  );
                  if (!lanternOn) {
                    clonedMat.emissiveIntensity = 0;
                  }
                } else {
                  registerEmissiveMat(targetGroup, clonedMat, 'prop', Boolean(clonedMat.transparent), slot);
                }
              }
            }
          }
        });
        anchor.add(cloned);
        registerGlbSpinners(cloned, slot);
        if (slot === 'heroFrame') standClear();
        if (artifactGroups[slot]) {
          let body: THREE.Mesh | null = null;
          cloned.traverse((o) => {
            if ((o as THREE.Mesh).isMesh && !body) body = o as THREE.Mesh;
          });
          const f = body ? makeFloating(body, slot === 'artifactLeft' ? 0 : 2.1, st.accentGlow) : null;
          if (f) floaters.set(slot, f);
        }
      }
    },
    update(nowSec: number, liquidityDepth: number, reducedMotion: boolean) {
      const motion = reducedMotion ? 0 : 1;
      iconMedallion.position.y =
        iconSlot.position[1] / overlayScale + Math.sin(nowSec * 1.4) * (isAltar ? 0.015 : 0.035) * motion;
      iconMedallion.rotation.y = Math.sin(nowSec * 0.55) * HERO_SWAY * motion;
      if (statue && statueSpin) statue.rotation.y = nowSec * 0.5 * motion;
      if (!pictureShown) discMat.emissiveIntensity = 0.08 + liquidityDepth * 0.14;

      for (const f of floaters.values()) animateFloater(f, nowSec, motion);
      for (const s of animatedSpinners) {
        s.obj.rotation.z = nowSec * s.speed * motion;
      }
      for (const cr of crystalHoverers) {
        cr.obj.position.y = cr.baseY + Math.sin(nowSec * 1.6 + cr.phase) * 0.045 * motion;
        cr.obj.rotation.y = nowSec * 0.75 * motion;
      }

      for (let i = 0; i < lanterns.length; i++) {
        const l = lanterns[i];
        if (!l.on) continue;
        const flicker = 0.92 + Math.sin(nowSec * 9.5 + i * 2.3) * 0.08 + Math.sin(nowSec * 17.1 + i) * 0.04;
        const baseI = isAltar ? 1.15 : isRotunda ? 1.8 : 3.4 * sc;
        l.light.intensity = baseI * flicker * activeLightGroups.lanterns.brightness;
      }
    },
    dispose() {
      archDisposed = true;
      emblemAbort = true;
      emblemTex?.dispose();
      bgMat.map?.dispose();
      for (const d of disposables) d.dispose();
    },
  };

  if (emblemUri) {
    handle.setEmblemTexture(emblemUri, symbol);
  }
  return handle;
}
