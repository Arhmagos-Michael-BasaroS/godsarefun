import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type {
  AltarRelicItem,
  BackdropPlateId,
  CameraPresetId,
  CompatibilityMode,
  NftArtStyle,
  NftCardData,
  OfferingDesign,
  QualityTier,
  RenderAppearance,
  ShellMode,
  ShrineOffering,
  SkyWeather,
  SpaceKind,
  StyleId,
} from './types';
import {
  CAMERA_PRESETS,
  SPACE_CONFIGS,
  shellFitY,
  STYLES,
  evaluateNftCompatibility,
  resolveDefaultShellUri,
  type NftPlacementVerdict,
} from './styles';
import { getCanonicalSlots, type SlotAnchorId } from './slots';
import {
  applyTierDisplayConfig,
  createInitialRingBuffer,
  nextInLine,
  getTotalPoolSize,
  injectCardToShelfQueue,
  injectOfferingAtNext,
  isStillTier,
  MAX_SHOW_ALL_PER_TIER,
  makeDemoCard,
  sampleVisibleTierSlots,
  stepRingBuffer,
  wrapIndex,
  type FixedDecorSlotKey,
  type FixedPedestalSlotKey,
  type RingBufferState,
  type TierDisplayConfig,
  type TierKey,
} from './ringBuffer';
import {
  computeSpacePower,
  type SpacePowerMetrics,
  type VerificationTier,
} from './divinePower';
import {
  DisposingLru,
  createProceduralPbrSet,
  createWaterNormalTexture,
  isLoadableUri,
  resolvePublicAssetUrl,
  type PbrTextureSet,
} from './pbrTextures';
import { createGrassField, type GrassHandle } from './tsl/grassNode';
import { heroChoice, type FloorMode, type HeroChoice } from './hero';
import { createReflectiveCourtyard, type ReflectiveCourtyardHandle } from './tsl/waterNode';
import { createHoloNftCard, type FoilCardMeshHandle } from './tsl/foilCardNode';
import { createSkyAndAtmosphere, type SkyAndAtmosphereHandle } from './tsl/skyAndMistNode';
import { createVolumetricGodrays, type GodraysHandle } from './tsl/godraysNode';
import { createPostPipeline, type PostPipelineHandle } from './tsl/postPipeline';
import { createSanctuaryArchitecture, type ArchitectureHandle } from './builders/architecture';
import {
  PROP_SLOT_LABELS,
  PROP_SLOT_ORDER,
  getCosmeticItem,
  getDefaultLoadoutForStyle,
  isSlotInSpace,
  type CosmeticLoadout,
  type PropSlotId,
} from './cosmetics';
import {
  createDefaultLightingGroups,
  type LightingGroupsConfig,
} from './lightingGroups';
import { glbWatchers, loadGlbSceneCached } from './glbCache';
import { RoomProgress } from './roomProgress';
import { FpsMeter } from './fpsMeter';
import {
  OFFERING_CATALOG,
  designFromCatalog,
  getOfferingCatalogItem,
  meanOfferingPower,
  offeringLabel,
  offeringPower,
} from './offerings';
import { buildRealRingBuffer } from './realItems';
import { BURST_SECONDS, CANDLE_ID, OfferingField, templateFromScene } from './builders/offeringField';
import { createCutoutOffering } from './builders/cutoutOffering';
import {
  createSanctuaryEffects,
  createTierMicroPortals,
  type EffectsHandle,
  type OfferingMeshHandle,
  type TierPortalsHandle,
} from './builders/effects';

export type SceneNftCategory = 'card' | 'hero' | 'offering' | 'prop';

export interface SceneNftEntry {
  id: string;
  category: SceneNftCategory;
  label: string;
  slotLabel: string;
  tierLabel: string;
  selected: boolean;
}

export interface HoveredAssetInfo {
  x: number;
  y: number;
  id: string;
  title: string;
  tier: string;
  artStyle: NftArtStyle;
  owner: string;
  collection: string;
  lore: string;
  verdict: NftPlacementVerdict;
}

/** What a visitor clicked in the scene: enough to say what it is and what can be done with it. */
export interface InspectInfo {
  kind: 'card' | 'offering' | 'decor';
  id: string;
  title: string;
  /** The collection, the tier, or the decor's place. */
  group: string;
  owner?: string;
  lore: string;
  /** A filler that shows what can stand here; nobody gave or owns it. */
  showcase: boolean;
  /** Decor only: its place and its catalog entry. */
  slot?: PropSlotId;
  decorTier?: 'free' | 'collectible_nft';
  badge?: string;
}

export interface PerfSnapshot {
  backend: 'webgpu' | 'webgl2';
  fps: number;
  calls: number;
  triangles: number;
  activePool: number;
  totalPool: number;
  /** How many sculpted offering models are really loaded (the rest show as candles). */
  offeringModels: number;
  styleId: StyleId;
  spaceKind: SpaceKind;
  renderAppearance: RenderAppearance;
  quality: QualityTier;
  azimuthRad?: number;
}

export interface EngineCallbacks {
  onBackendReady?: (backend: 'webgpu' | 'webgl2') => void;
  onPerfUpdate?: (perf: PerfSnapshot) => void;
  onHoverChange?: (hover: HoveredAssetInfo | null) => void;
  onToast?: (msg: string) => void;
  onError?: (err: Error) => void;
  onFocusChange?: (cardId: string | null, flipped: boolean) => void;
  onPropSelect?: (info: { slot: PropSlotId; screenX: number; screenY: number }) => void;
  onSceneInventoryChange?: (entries: SceneNftEntry[], power: SpacePowerMetrics) => void;
  onSelectedNftChange?: (selectedId: string | null) => void;
  /** A click on a card, an offering or a piece of decor; null when the visitor clicks away. */
  onInspect?: (info: InspectInfo | null) => void;
  /** How much of the room is here (0 to 1); `ready` comes once, after a frame with all of it was drawn. */
  onRoomProgress?: (share: number, ready: boolean) => void;
}

export interface EngineConfigState {
  spaceKind: SpaceKind;
  styleId: StyleId;
  renderAppearance: RenderAppearance;
  compatibilityMode: CompatibilityMode;
  quality: QualityTier;
  /** 1 = full resolution; less for slow machines. */
  renderScale?: number;
  weather: SkyWeather;
  symbol: string;
  emblemUri?: string;
  /** What stands in the centre; without it, the token's icon if there is one, else its name. */
  hero?: HeroChoice;
  /** The Shrine's floor. */
  floorMode?: FloorMode;
  lanternCount: number;
  showSlots: boolean;
  atmosphereOn: boolean;
  stillMode: boolean;
  debugFocus?: string;
  debugFlip?: boolean;
  glbShellUri?: string;
  shellMode?: ShellMode;
  backdropPlate?: BackdropPlateId;
  cosmeticLoadout?: Partial<CosmeticLoadout>;
  cameraPreset?: CameraPresetId;
  showcaseDof?: boolean;
  turntable?: boolean;
  lightingGroups?: LightingGroupsConfig;
  tierDisplay?: TierDisplayConfig;
  verificationTier?: VerificationTier;
  /** Real data from the app. When neither is given, the scene shows its demo collection. */
  offerings?: ShrineOffering[];
  giftedRelics?: AltarRelicItem[];
  showcaseFill?: boolean;
}

declare global {
  interface Window {
    __c2perf?: PerfSnapshot;
  }
}

/** Candles burn down: real ones by the clock, demo ones to assorted heights. */
function candleHeight(o: OfferingDesign, index: number): number {
  if (o.litAtMs && o.lifetimeSec) {
    const burnt = (Date.now() - o.litAtMs) / 1000 / o.lifetimeSec;
    return 1 - 0.65 * Math.max(0, Math.min(1, burnt));
  }
  return 1 - (((index * 7) % 10) / 14) * 0.6;
}

/** Compares real data by content: the app may hand over a new array with the same items on every render. */
function realItemsKey(s: EngineConfigState): string {
  return [s.offerings?.map((o) => o.id).join(), s.giftedRelics?.map((r) => r.id).join(), s.showcaseFill].join('|');
}

/** The centre by its content: a page may hand over a new object with the same statue on every render. */
function heroKey(h: HeroChoice | undefined): string {
  return h ? [h.kind, h.uri, h.spin === true].join('|') : '';
}

interface OfferingRef {
  tierKey: TierKey;
  offering: OfferingDesign;
  itemIndex: number;
}

export class WebGPUShrineEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private state: EngineConfigState;

  private renderer: THREE.WebGPURenderer | null = null;
  /** The visitor's brightness (a factor on the exposure), kept until the renderer exists. */
  private brightness = 1;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls | null = null;
  private isWebGPUBackend = false;
  private aborted = false;
  private rafId = 0;

  private sky: SkyAndAtmosphereHandle | null = null;
  private arch: ArchitectureHandle | null = null;
  private water: ReflectiveCourtyardHandle | null = null;
  private grass: GrassHandle | null = null;
  private readonly floorPoint = new THREE.Vector3();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1);
  private waterNormalTex: THREE.Texture | null = null;
  /** Of the present style; there once the room is being built. */
  private floorPbr?: PbrTextureSet;
  private fx: EffectsHandle | null = null;
  private tierPortals: TierPortalsHandle | null = null;
  private godrays: GodraysHandle | null = null;
  private pipeline: PostPipelineHandle | null = null;
  private showcaseDofOn = false;
  private turntableOn = false;
  private turntablePhase = 0;
  private turntableAngle = 0;
  private pendingSnapshotResolvers: Array<(dataUrl: string | null) => void> = [];
  private cameraFlight: {
    startMs: number;
    durationMs: number;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
  } | null = null;

  private ringBuffer: RingBufferState;
  private dynamicGroup = new THREE.Group();

  private shelfCards = new Map<string, { itemIdx: number; handle: FoilCardMeshHandle }>();
  private pedestalCards = new Map<FixedPedestalSlotKey, { id: string; handle: FoilCardMeshHandle }>();
  private decorCards = new Map<FixedDecorSlotKey, { id: string; handle: FoilCardMeshHandle }>();
  /** Uploaded pictures; everything else is drawn by the instanced field. */
  private offeringPool = new DisposingLru<OfferingMeshHandle>(96);
  private offeringField = new OfferingField<OfferingRef>(64);
  private fpsMeter = new FpsMeter(0.4);
  /** When each newly placed offering arrived (scene seconds). */
  private births = new Map<string, number>();
  private activeOfferingsRoot = new THREE.Group();

  private focusVeil: THREE.Mesh;
  private focusedCardId: string | null = null;
  private focusedFlipped = false;
  private snapFocusNextFrame = false;
  private selectedOfferingId: string | null = null;
  private customOfferingPowerBonus = 0;
  private lastInventoryKey = '';
  private lastTierRenderedCounts: Record<TierKey, number> = { upper: 5, mid: 6, front: 7 };
  private lastVisibleOfferings: Array<{ tk: TierKey; item: OfferingDesign; itemIndex: number }> = [];

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private mouseNorm = new THREE.Vector2();
  private dragTierKey: TierKey | null = null;
  private lastDragX = 0;
  /** Where a press on an offering began: a press that barely moves is a click, not a drag. */
  private pressOnOffering: { x: number; y: number; ref: OfferingRef } | null = null;
  private reducedMotion = false;
  private worldBuildGen = 0;
  private readonly progress = new RoomProgress((share, ready) => this.callbacks.onRoomProgress?.(share, ready));
  private readonly countModel = (load: Promise<unknown>): void => {
    this.progress.wait(load).catch(() => {}); // whoever asked for it handles the failure
  };
  /** While the graphics card learns the room, nothing in it may be exchanged or thrown away: three.js would wait for it forever. */
  private learning: Promise<void> | null = null;
  /** What the page asked for in that time. */
  private configMeanwhile: Partial<EngineConfigState> | null = null;
  private readonly askedOfferings = new Set<string>();
  private readonly offeringLoader = new GLTFLoader();

  private startTimeMs = performance.now();
  private lastFrameMs = performance.now();
  private currentFps = 60;
  private activeRenderedCount = 0;
  private hasPublishedPerf = false;

  constructor(container: HTMLElement, initial: EngineConfigState, callbacks: EngineCallbacks) {
    this.container = container;
    this.state = { ...initial };
    this.callbacks = callbacks;
    this.showcaseDofOn = Boolean(initial.showcaseDof);
    this.turntableOn = Boolean(initial.turntable);
    this.ringBuffer = this.makeRingBuffer();
    if (initial.tierDisplay) {
      applyTierDisplayConfig(this.ringBuffer, initial.tierDisplay);
    }
    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const w = Math.max(320, container.clientWidth || 1280);
    const h = Math.max(240, container.clientHeight || 720);
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 160);
    const camCfg = SPACE_CONFIGS[initial.spaceKind];
    this.camera.position.set(...camCfg.cameraBase);

    const veilGeo = new THREE.PlaneGeometry(40, 24);
    const veilMat = new THREE.MeshBasicMaterial({
      color: '#04080a',
      transparent: true,
      opacity: 0.50,
      depthTest: true,
      depthWrite: false,
    });
    this.focusVeil = new THREE.Mesh(veilGeo, veilMat);
    this.focusVeil.visible = false;
    this.focusVeil.renderOrder = 25;
    this.scene.add(this.focusVeil);

    this.scene.add(this.dynamicGroup);
    this.dynamicGroup.add(this.activeOfferingsRoot);
    this.dynamicGroup.add(this.offeringField.group);

    if (initial.debugFocus) {
      this.focusedCardId = initial.debugFocus;
      this.focusedFlipped = Boolean(initial.debugFlip);
    }
  }

  async init(): Promise<void> {
    try {
      const renderer = new THREE.WebGPURenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
      await renderer.init();
      if (this.aborted) {
        renderer.dispose();
        return;
      }
      this.renderer = renderer;
      const backendObj = renderer.backend as unknown as { isWebGPUBackend?: boolean };
      this.isWebGPUBackend = Boolean(backendObj?.isWebGPUBackend);

      renderer.setPixelRatio(this.pixelRatio());
      renderer.setSize(
        Math.max(320, this.container.clientWidth),
        Math.max(240, this.container.clientHeight),
      );
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08 * this.brightness ** 2;
      renderer.shadowMap.enabled = this.state.quality !== 'lite';
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      this.container.appendChild(renderer.domElement);

      this.controls = new OrbitControls(this.camera, renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.06;
      this.controls.enablePan = false;
      this.controls.addEventListener('start', () => {
        this.cameraFlight = null;
        this.turntableOn = false;
        this.turntablePhase = 0;
        this.turntableAngle = 0;
      });
      this.applySpaceCamera(true);
      if (this.state.cameraPreset && this.state.cameraPreset !== 'hero') {
        this.setCameraPreset(this.state.cameraPreset, true);
      }

      this.waterNormalTex = createWaterNormalTexture();
      this.sky = createSkyAndAtmosphere(
        this.scene,
        this.state.weather,
        this.state.styleId,
        this.state.backdropPlate ?? 'auto',
      );
      this.scene.add(this.sky.group);

      glbWatchers.add(this.countModel);
      for (const tier of Object.values(this.ringBuffer.tiers)) {
        const seen = sampleVisibleTierSlots(tier, this.state.renderAppearance, this.state.compatibilityMode);
        for (const item of [...seen.map((s) => s.item), ...nextInLine(tier)]) this.askOfferingModel(item.catalogId);
      }
      await this.progress.wait(this.rebuildSpaceWorld());
      this.rebuildPipeline();
      this.bindEvents(renderer.domElement);
      await this.prepareRoom(renderer);
      if (this.aborted) return;

      this.callbacks.onBackendReady?.(this.isWebGPUBackend ? 'webgpu' : 'webgl2');
      this.startLoop();
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.callbacks.onError?.(error);
    }
  }

  /**
   * Before the first picture: waits for the pieces, puts everything in its place, and lets the graphics card learn to draw
   * it all in the background. Drawn right away, a new room froze the whole page for 7 to 13 seconds.
   */
  private async prepareRoom(renderer: THREE.WebGPURenderer): Promise<void> {
    await this.progress.pieces(8_000);
    if (this.aborted) return;
    this.moveRoom(performance.now());
    // Should the card never answer, the room is drawn directly after 20 s.
    this.learning = Promise.race([this.learnRoom(renderer), new Promise<void>((r) => setTimeout(r, 20_000))]);
    await this.learning;
    this.learning = null;
    if (this.aborted) return;
    this.applyFloorMode();
    if (this.configMeanwhile) this.updateConfig(this.configMeanwhile);
    this.configMeanwhile = null;
    this.progress.learning(1);
  }

  private async learnRoom(renderer: THREE.WebGPURenderer): Promise<void> {
    // Also what stands outside the first view: turning the camera must not freeze the page either.
    const culled: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (o.frustumCulled) culled.push(o);
      o.frustumCulled = false;
    });
    try {
      await this.water?.prepare(renderer, this.scene, this.camera);
      this.progress.learning(0.45);
      if (!this.aborted) await this.pipeline?.prepare();
    } catch (err) {
      if (!this.aborted) console.warn('The room could not be prepared ahead, drawing it directly:', err);
    } finally {
      for (const o of culled) o.frustumCulled = true;
    }
  }

  /**
   * Loads a sculpted offering in the background, once; until it is here (or if it fails) a candle stands in.
   * A room asks only for what its steps show and for the next pieces in line, so the catalog can grow without slowing it.
   */
  private askOfferingModel(catalogId: string | undefined): void {
    const o = getOfferingCatalogItem(catalogId);
    if (!o || this.askedOfferings.has(o.id)) return;
    this.askedOfferings.add(o.id);
    loadGlbSceneCached(resolvePublicAssetUrl(o.glbUri), this.offeringLoader)
      .then(async (gltf) => {
        await this.learning;
        if (this.aborted) return;
        this.offeringField.setTemplate(templateFromScene(o.id, gltf.scene, { fit: o.fit, glowColor: o.tint }));
      })
      .catch((err) => console.warn(`Offering model failed to load (${o.id}), showing a candle instead:`, err));
  }

  private applySpaceCamera(snap = false): void {
    this.cameraFlight = null;
    const kind = this.state.spaceKind;
    const cfg = SPACE_CONFIGS[kind];
    const aspect = this.camera.aspect || 1.6;
    const pull = aspect < 1.1 ? Math.min(2.4, 1.48 / Math.max(0.45, aspect)) : 1.0;
    this.controls?.target.set(...cfg.cameraTarget);
    if (this.controls) {
      const maxAz = cfg.maxAzimuthRad;
      this.controls.minDistance = cfg.minDistance;
      this.controls.maxDistance = cfg.maxDistance * pull;
      this.controls.minAzimuthAngle = -maxAz;
      this.controls.maxAzimuthAngle = maxAz;
      if (kind === 'temple') {
        this.controls.minPolarAngle = 0.14;
        this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
      } else if (kind === 'altar') {
        this.controls.minPolarAngle = 0.42;
        this.controls.maxPolarAngle = Math.PI / 2 - 0.08;
      } else {
        this.controls.minPolarAngle = 0.28;
        this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
      }
    }
    if (snap) {
      const [bx, by, bz] = cfg.cameraBase;
      const [tx, ty, tz] = cfg.cameraTarget;
      this.camera.position.set(
        tx + (bx - tx) * pull,
        ty + (by - ty) * (0.9 + 0.1 * pull),
        tz + (bz - tz) * pull,
      );
    }
    this.controls?.update();
  }

  public setShowcaseDof(enabled: boolean): void {
    this.showcaseDofOn = enabled;
    this.state.showcaseDof = enabled;
  }

  public setTurntable(enabled: boolean): void {
    this.turntableOn = enabled;
    this.state.turntable = enabled;
    if (!enabled) {
      this.turntablePhase = 0;
      this.turntableAngle = 0;
    }
  }

  public capturePngSnapshot(): Promise<string | null> {
    if (!this.renderer || this.aborted) return Promise.resolve(null);
    return new Promise<string | null>((resolve) => {
      this.pendingSnapshotResolvers.push(resolve);
    });
  }

  public setCameraPreset(presetId: CameraPresetId, instant = false): void {
    this.state.cameraPreset = presetId;
    this.turntablePhase = 0;
    this.turntableAngle = 0;
    const kind = this.state.spaceKind;
    const preset = CAMERA_PRESETS[kind].find((p) => p.id === presetId) ?? CAMERA_PRESETS[kind][0];
    const aspect = this.camera.aspect || 1.6;
    const pull = aspect < 1.1 ? Math.min(2.2, 1.42 / Math.max(0.45, aspect)) : 1.0;
    const [bx, by, bz] = preset.position;
    const [tx, ty, tz] = preset.target;
    const toTarget = new THREE.Vector3(tx, ty, tz);
    const toPos = new THREE.Vector3(
      tx + (bx - tx) * pull,
      ty + (by - ty) * (0.9 + 0.1 * pull),
      tz + (bz - tz) * pull,
    );

    if (this.controls) {
      this.controls.minPolarAngle = kind === 'temple' && presetId === 'vista' ? 0.12 : kind === 'temple' ? 0.18 : kind === 'altar' ? 0.42 : 0.24;
      this.controls.maxPolarAngle = kind === 'temple' && presetId === 'vista' ? Math.PI * 0.82 : kind === 'temple' ? Math.PI / 2 - 0.03 : kind === 'altar' ? Math.PI / 2 - 0.08 : Math.PI / 2 - 0.04;
    }

    if (instant || this.state.stillMode || this.reducedMotion) {
      this.cameraFlight = null;
      this.camera.position.copy(toPos);
      this.controls?.target.copy(toTarget);
      this.controls?.update();
      return;
    }

    const fromTarget = this.controls?.target.clone() ?? toTarget.clone();
    this.cameraFlight = {
      startMs: performance.now(),
      durationMs: 750,
      fromPos: this.camera.position.clone(),
      toPos,
      fromTarget,
      toTarget,
    };
  }

  private getActiveLoadout(): CosmeticLoadout {
    return {
      ...getDefaultLoadoutForStyle(this.state.styleId),
      ...this.state.cosmeticLoadout,
    };
  }

  private hydrateCosmeticProps(gen: number): void {
    const arch = this.arch;
    if (!arch) return;
    const loadout = this.getActiveLoadout();
    for (const slot of PROP_SLOT_ORDER) {
      const item = getCosmeticItem(slot, loadout[slot]);
      if (!item.glbUri || !isSlotInSpace(slot, this.state.spaceKind)) continue;
      const resolved = resolvePublicAssetUrl(item.glbUri);
      void arch
        .loadPropGlb(slot, resolved)
        .then(() => {
          if (gen === this.worldBuildGen && !this.aborted) {
            this.applyLightingGroups();
          }
        })
        .catch((err) => {
          if (gen === this.worldBuildGen && !this.aborted) {
            console.warn(`Cosmetic GLB hydration failed for ${slot}:`, err);
          }
        });
    }
  }

  private applyLightingGroups(): void {
    const cfg = this.state.lightingGroups ?? createDefaultLightingGroups();
    this.arch?.setLightingGroups(cfg);
    this.fx?.setLightOverrides(cfg.lanterns, cfg.haloProps);
    this.tierPortals?.setLightOverride(cfg.haloProps);
  }

  private resolveActiveShellUri(): string | undefined {
    const mode = this.state.shellMode ?? 'blender';
    if (mode === 'procedural') return undefined;
    if (this.state.glbShellUri) return this.state.glbShellUri;
    return resolveDefaultShellUri(this.state.spaceKind, this.state.styleId);
  }

  private pixelRatio(): number {
    const cap = { ultra: 1.75, balanced: 1.25, lite: 1 }[this.state.quality];
    return Math.min(window.devicePixelRatio || 1, cap) * (this.state.renderScale ?? 1);
  }

  /** Lays the water (or nothing, on the desk of an Altar); replaces the old one. */
  private buildFloor(): void {
    const pbr = this.floorPbr;
    if (!pbr) return;
    if (this.water) {
      this.scene.remove(this.water.mesh);
      this.water.dispose();
      this.water = null;
    }
    const sp = SPACE_CONFIGS[this.state.spaceKind];
    if (this.state.spaceKind !== 'altar') {
      const isRotunda = this.state.spaceKind === 'temple';
      this.water = createReflectiveCourtyard({
        width: sp.waterSize[0],
        depth: sp.waterSize[1],
        centerZ: isRotunda ? 0.0 : 2.1,
        y: isRotunda ? 0.015 : 0.004,
        circularRadius: isRotunda ? 5.2 : undefined,
        styleId: this.state.styleId,
        appearance: this.state.renderAppearance,
        quality: this.state.quality,
        albedoMap: pbr.albedo,
        normalMap: pbr.normal,
        roughnessMap: pbr.roughness,
        puddleMap: pbr.puddle,
        waterNormalMap: this.waterNormalTex ?? pbr.normal,
        repeat: isRotunda ? 3 : 4,
      });
      this.scene.add(this.water.mesh);
      this.applyFloorMode();
    } else {
      this.water = null;
    }
  }

  private applyHero(): void {
    const hero = this.state.hero ?? (this.state.emblemUri ? heroChoice('icon', { iconUri: this.state.emblemUri }) : heroChoice('name'));
    this.arch?.setHero(hero, this.state.symbol);
  }

  /** Grass or water in front of the Shrine. The hidden one costs nothing. */
  private applyFloorMode(rebuild = false): void {
    const wanted = this.state.floorMode === 'grass' && this.state.spaceKind === 'shrine' && this.water !== null;
    if (this.grass && (!wanted || rebuild)) {
      this.grass.dispose();
      this.grass = null;
    }
    if (wanted && !this.grass && this.floorPbr) {
      this.grass = createGrassField({ styleId: this.state.styleId, quality: this.state.quality, groundMap: this.floorPbr.albedo });
      this.scene.add(this.grass.group);
    }
    if (this.water) this.water.mesh.visible = !wanted;
  }

  private async rebuildArchitectureOnly(): Promise<void> {
    const gen = ++this.worldBuildGen;
    if (this.arch) {
      this.scene.remove(this.arch.group);
      this.arch.dispose();
      this.arch = null;
    }
    this.arch = createSanctuaryArchitecture(
      this.state.spaceKind,
      this.state.styleId,
      this.state.symbol,
      this.state.emblemUri,
      this.getActiveLoadout(),
    );
    this.arch.setShowSlots(this.state.showSlots);
    this.applyHero();
    this.scene.add(this.arch.group);
    const activeShellUri = this.resolveActiveShellUri();
    if (activeShellUri) {
      try {
        const shellUrl = activeShellUri.startsWith('/')
          ? resolvePublicAssetUrl(activeShellUri)
          : activeShellUri;
        await this.arch.loadGlbShell(shellUrl);
      } catch (err) {
        console.warn('GLB shell load failed, keeping procedural chassis:', err);
      }
    }
    if (gen !== this.worldBuildGen || this.aborted) return;
    this.hydrateCosmeticProps(gen);
    this.applyLightingGroups();
    this.syncStaticAndShelfCards();
  }

  private async rebuildSpaceWorld(): Promise<void> {
    const gen = ++this.worldBuildGen;
    if (this.arch) {
      this.scene.remove(this.arch.group);
      this.arch.dispose();
      this.arch = null;
    }
    this.grass?.dispose();
    this.grass = null;
    if (this.water) {
      this.scene.remove(this.water.mesh);
      this.water.dispose();
      this.water = null;
    }
    if (this.fx) {
      this.scene.remove(this.fx.group);
      this.fx.dispose();
      this.fx = null;
    }
    if (this.tierPortals) {
      this.scene.remove(this.tierPortals.group);
      this.tierPortals.dispose();
      this.tierPortals = null;
    }
    if (this.godrays) {
      this.scene.remove(this.godrays.group);
      this.godrays.dispose();
      this.godrays = null;
    }

    this.offeringPool.clear();
    this.clearDynamicCards();
    this.lastInventoryKey = '';
    if (this.state.tierDisplay) {
      applyTierDisplayConfig(this.ringBuffer, this.state.tierDisplay);
    }
    this.floorPbr?.dispose();
    const st = STYLES[this.state.styleId];
    this.floorPbr = createProceduralPbrSet(st.pbrPrefix, this.state.spaceKind === 'altar' ? 2 : 4);

    this.arch = createSanctuaryArchitecture(
      this.state.spaceKind,
      this.state.styleId,
      this.state.symbol,
      this.state.emblemUri,
      this.getActiveLoadout(),
    );
    this.arch.setShowSlots(this.state.showSlots);
    this.applyHero();
    this.scene.add(this.arch.group);

    const activeShellUri = this.resolveActiveShellUri();
    if (activeShellUri) {
      try {
        const shellUrl = activeShellUri.startsWith('/')
          ? resolvePublicAssetUrl(activeShellUri)
          : activeShellUri;
        await this.arch.loadGlbShell(shellUrl);
        if (this.state.glbShellUri) {
          this.callbacks.onToast?.('Loaded Blender .glb sanctuary shell.');
        }
      } catch (err) {
        console.warn('GLB shell load failed, keeping procedural chassis:', err);
      }
    }
    if (gen !== this.worldBuildGen || this.aborted) return;
    this.hydrateCosmeticProps(gen);

    this.sky?.setSpaceKind(this.state.spaceKind);
    this.buildFloor();

    this.fx = createSanctuaryEffects(
      this.state.spaceKind,
      this.state.lanternCount,
      this.state.styleId,
    );
    this.scene.add(this.fx.group);

    this.tierPortals = createTierMicroPortals(this.state.spaceKind, this.state.styleId);
    this.scene.add(this.tierPortals.group);
    this.offeringField.setAccent(STYLES[this.state.styleId].accentGlow);

    this.godrays = createVolumetricGodrays(this.state.spaceKind, this.state.styleId);
    this.godrays.update(0, this.state.styleId, this.state.atmosphereOn);
    this.scene.add(this.godrays.group);

    this.applyLightingGroups();
    this.syncStaticAndShelfCards();
    this.publishSceneInventory(true);
  }

  private rebuildPipeline(): void {
    if (!this.renderer) return;
    this.pipeline?.dispose();
    this.pipeline = createPostPipeline({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      quality: this.state.quality,
      appearance: this.state.renderAppearance,
      isWebGPUBackend: this.isWebGPUBackend,
    });
    const dist = this.controls ? this.camera.position.distanceTo(this.controls.target) : 5.5;
    this.pipeline.setShowcaseDof(Boolean(this.showcaseDofOn || this.focusedCardId), this.focusedCardId ? 0.72 : 1.0, this.focusedCardId ? 1.95 : dist);
  }

  private clearDynamicCards(): void {
    for (const entry of this.shelfCards.values()) {
      this.dynamicGroup.remove(entry.handle.group);
      entry.handle.dispose();
    }
    this.shelfCards.clear();

    for (const entry of this.pedestalCards.values()) {
      this.dynamicGroup.remove(entry.handle.group);
      entry.handle.dispose();
    }
    this.pedestalCards.clear();

    for (const entry of this.decorCards.values()) {
      this.dynamicGroup.remove(entry.handle.group);
      entry.handle.dispose();
    }
    this.decorCards.clear();
  }

  private syncStaticAndShelfCards(): void {
    const kind = this.state.spaceKind;
    const slots = getCanonicalSlots(kind);
    const sc = SPACE_CONFIGS[kind].scaleFactor;
    const isAltar = kind === 'altar';
    const isRotunda = kind === 'temple';

    // 1. Shelves (12 dual-column collectible cards across left & right display shelves/niches)
    const shelfW = isAltar ? 0.16 : isRotunda ? 0.42 : 0.34 * sc;
    const shelfH = isAltar ? 0.2 : isRotunda ? 0.51 : 0.41 * sc;
    const shelfRotX = isRotunda ? -0.04 : -0.05;
    for (let i = 0; i < this.ringBuffer.shelfSlots.length; i++) {
      const sl = this.ringBuffer.shelfSlots[i];
      const existing = this.shelfCards.get(sl.id);

      if (sl.itemIdx < 0 || this.ringBuffer.shelfQueue.length === 0) {
        if (existing) {
          this.dynamicGroup.remove(existing.handle.group);
          existing.handle.dispose();
          this.shelfCards.delete(sl.id);
        }
        continue;
      }
      const item = this.ringBuffer.shelfQueue[wrapIndex(sl.itemIdx, this.ringBuffer.shelfQueue.length)];
      const verdict = evaluateNftCompatibility(
        item.artStyle,
        this.state.renderAppearance,
        this.state.compatibilityMode,
      );

      if (!existing || existing.itemIdx !== sl.itemIdx || existing.handle.card.id !== item.id) {
        if (existing) {
          this.dynamicGroup.remove(existing.handle.group);
          existing.handle.dispose();
        }
        const handle = createHoloNftCard(item, {
          width: shelfW,
          height: shelfH,
          framedBadge: verdict === 'framed',
        });
        this.dynamicGroup.add(handle.group);
        this.shelfCards.set(sl.id, { itemIdx: sl.itemIdx, handle });
      }

      const cardHandle = this.shelfCards.get(sl.id)!.handle;
      if (this.focusedCardId === 'first') {
        this.focusedCardId = cardHandle.card.id;
      }
      const sideCode = sl.side === 'left' ? 'L' : 'R';
      const rowNum = (sl.row + 1) as 1 | 2 | 3;
      const anchorId = `SLOT_SHELF_${sideCode}${rowNum}` as SlotAnchorId;
      const slotDef = slots[anchorId];
      const shelfAnchor = this.arch?.extractedSlots[anchorId] ?? slotDef.position;
      const anchor: [number, number, number] = [shelfAnchor[0], shelfAnchor[1] + shellFitY(kind, this.state.styleId, 'shelves'), shelfAnchor[2]];
      const rotY = slotDef.rotation?.[1] ?? (sl.side === 'left' ? 0.12 : -0.12);
      const colSpan = isAltar
        ? (sl.col === 0 ? -0.11 : 0.11)
        : isRotunda
          ? (sl.col === 0 ? -0.44 : 0.44)
          : (sl.col === 0 ? -0.24 : 0.24) * sc;
      const zFwd = isAltar ? -0.04 : isRotunda ? -0.24 : 0.02 * sc;
      const yLift = isAltar ? 0.088 : isRotunda ? 0.218 : 0.088 * sc;
      const isFocused = this.focusedCardId === cardHandle.card.id;

      cardHandle.group.visible = verdict !== 'filtered';
      if (!isFocused) {
        const px = anchor[0] + colSpan * Math.cos(rotY) + zFwd * Math.sin(rotY);
        const pz = anchor[2] - colSpan * Math.sin(rotY) + zFwd * Math.cos(rotY);
        cardHandle.group.position.set(px, anchor[1] + yLift, pz);
        cardHandle.group.rotation.set(shelfRotX, rotY, 0);
        cardHandle.group.scale.setScalar(0.55 + sl.fadeAlpha * 0.45);
      }
    }

    // 2. Side Pedestal Cards
    const pedW = isAltar ? 0.16 : isRotunda ? 0.44 : 0.44 * sc;
    const pedH = isAltar ? 0.2 : isRotunda ? 0.54 : 0.54 * sc;
    const pedYLift = isAltar ? 0.036 : isRotunda ? 0.275 : 0.328 * sc;
    (['pedestalLeft', 'pedestalRight'] as FixedPedestalSlotKey[]).forEach((pk) => {
      const card = this.ringBuffer.pedestals[pk];
      const existing = this.pedestalCards.get(pk);
      if (!card) {
        if (existing) {
          this.dynamicGroup.remove(existing.handle.group);
          existing.handle.dispose();
          this.pedestalCards.delete(pk);
        }
        return;
      }
      const verdict = evaluateNftCompatibility(
        card.artStyle,
        this.state.renderAppearance,
        this.state.compatibilityMode,
      );
      if (!existing || existing.id !== card.id) {
        if (existing) {
          this.dynamicGroup.remove(existing.handle.group);
          existing.handle.dispose();
        }
        const handle = createHoloNftCard(card, {
          width: pedW,
          height: pedH,
          framedBadge: verdict === 'framed',
        });
        this.dynamicGroup.add(handle.group);
        this.pedestalCards.set(pk, { id: card.id, handle });
      }
      const ch = this.pedestalCards.get(pk)!.handle;
      const slotDef = pk === 'pedestalLeft' ? slots.SLOT_PEDESTAL_L : slots.SLOT_PEDESTAL_R;
      const anchor =
        pk === 'pedestalLeft'
          ? this.arch?.extractedSlots.SLOT_PEDESTAL_L ?? slotDef.position
          : this.arch?.extractedSlots.SLOT_PEDESTAL_R ?? slotDef.position;
      const rotY = slotDef.rotation?.[1] ?? (pk === 'pedestalLeft' ? 0.16 : -0.16);
      ch.group.visible = verdict !== 'filtered';
      if (this.focusedCardId !== ch.card.id) {
        ch.group.position.set(anchor[0], anchor[1] + pedYLift, anchor[2]);
        ch.group.rotation.set(-0.08, rotY, 0);
        ch.group.scale.setScalar(1);
      }
    });

    // 3. Architectural Decoration Anchors (Roof/Apse Crest + Banners/Easels; centralIcon renders via emblem medallion + badge)
    (['roofCrest', 'bannerLeft', 'bannerRight'] as FixedDecorSlotKey[]).forEach((dk) => {
      const card = this.ringBuffer.decor[dk];
      const existing = this.decorCards.get(dk);
      if (!card) {
        if (existing) {
          this.dynamicGroup.remove(existing.handle.group);
          existing.handle.dispose();
          this.decorCards.delete(dk);
        }
        return;
      }
      if (!existing || existing.id !== card.id) {
        if (existing) {
          this.dynamicGroup.remove(existing.handle.group);
          existing.handle.dispose();
        }
        const dW =
          dk === 'roofCrest'
            ? isAltar
              ? 0.18
              : isRotunda
                ? 0.56
                : 0.42 * sc
            : isAltar
              ? 0.18
              : isRotunda
                ? 0.42
                : 0.3 * sc;
        const dH =
          dk === 'roofCrest'
            ? isAltar
              ? 0.18
              : isRotunda
                ? 0.56
                : 0.42 * sc
            : isAltar
              ? 0.28
              : isRotunda
                ? 0.84
                : 0.56 * sc;
        const handle = createHoloNftCard(card, {
          width: dW,
          height: dH,
        });
        this.dynamicGroup.add(handle.group);
        this.decorCards.set(dk, { id: card.id, handle });
      }
      const ch = this.decorCards.get(dk)!.handle;
      const anchorId: SlotAnchorId =
        dk === 'roofCrest' ? 'SLOT_CREST' : dk === 'bannerLeft' ? 'SLOT_BANNER_L' : 'SLOT_BANNER_R';
      const slotDef = slots[anchorId];
      const baseAnchor = this.arch?.extractedSlots[anchorId] ?? slotDef.position;
      let ax = baseAnchor[0];
      let ay = baseAnchor[1];
      let az = baseAnchor[2];
      let rotY = slotDef.rotation?.[1] ?? 0;

      if (dk === 'roofCrest') {
        if (isAltar) {
          az = -0.785;
        } else if (isRotunda) {
          az = -5.56;
        } else {
          // The S1 roof has a rafter tail right in front of the usual place.
          ay = (this.state.styleId === 's1_forest' ? 3.43 : 3.28) * sc;
          az = -0.42 * sc;
        }
      } else if (isAltar && (dk === 'bannerLeft' || dk === 'bannerRight')) {
        az = -0.798;
        rotY = 0;
      } else if (!isAltar && !isRotunda && (dk === 'bannerLeft' || dk === 'bannerRight')) {
        ax = (dk === 'bannerLeft' ? -1.35 : 1.35) * sc;
        az = -0.82 * sc;
        rotY = 0;
      }

      if (this.focusedCardId !== ch.card.id) {
        ch.group.position.set(ax, ay, az);
        ch.group.rotation.set(0, rotY, 0);
        ch.group.scale.setScalar(1);
      }
    });
  }

  private updateFocusedCardPose(rawDt = 0.016): void {
    const allHandles = [
      ...Array.from(this.shelfCards.values()).map((e) => e.handle),
      ...Array.from(this.pedestalCards.values()).map((e) => e.handle),
      ...Array.from(this.decorCards.values()).map((e) => e.handle),
    ];

    const focused = this.focusedCardId
      ? allHandles.find((h) => h.card.id === this.focusedCardId) ??
        (this.focusedCardId === 'first' ? allHandles[0] : undefined)
      : undefined;

    for (const h of allHandles) {
      const isFocus = h === focused;
      h.group.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          m.renderOrder = isFocus ? 30 : 0;
        }
      });
    }

    if (!focused) {
      this.focusVeil.visible = false;
      return;
    }

    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const focusPos = this.camera.position.clone().addScaledVector(forward, 1.88);
    const lerpAlpha =
      this.state.stillMode ||
      this.reducedMotion ||
      Boolean(this.state.debugFocus) ||
      this.snapFocusNextFrame
        ? 1.0
        : 1 - Math.exp(-16 * Math.max(0.016, rawDt));
    this.snapFocusNextFrame = false;
    focused.group.position.lerp(focusPos, lerpAlpha);
    focused.group.lookAt(this.camera.position);
    if (this.focusedFlipped) {
      focused.group.rotateY(Math.PI);
    }
    const targetScale = 1.38 / Math.max(0.55, SPACE_CONFIGS[this.state.spaceKind].scaleFactor);
    focused.group.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), lerpAlpha);

    this.focusVeil.visible = true;
    this.focusVeil.position.copy(this.camera.position).addScaledVector(forward, 2.20);
    this.focusVeil.lookAt(this.camera.position);
  }

  private renderTierOfferings(nowSec: number): number {
    this.activeOfferingsRoot.clear();
    this.offeringField.begin();
    let rendered = 0;
    const crossings: Record<TierKey, { left: number; right: number }> = {
      upper: { left: 0, right: 0 },
      mid: { left: 0, right: 0 },
      front: { left: 0, right: 0 },
    };
    const counts: Record<TierKey, number> = { upper: 0, mid: 0, front: 0 };
    const visibleList: Array<{ tk: TierKey; item: OfferingDesign; itemIndex: number }> = [];

    (['upper', 'mid', 'front'] as TierKey[]).forEach((tk) => {
      const tier = this.ringBuffer.tiers[tk];
      const isStream = !isStillTier(tier);
      const columns = isStream ? tier.visibleSlots : MAX_SHOW_ALL_PER_TIER / 2;
      const spacing = (2 * tier.halfWidth * 0.94) / Math.max(1, columns - 1);
      const vis = sampleVisibleTierSlots(
        tier,
        this.state.renderAppearance,
        this.state.compatibilityMode,
      );
      for (const item of nextInLine(tier)) this.askOfferingModel(item.catalogId);
      for (const slot of vis) {
        this.askOfferingModel(slot.item.catalogId);
        counts[tk]++;
        visibleList.push({ tk, item: slot.item, itemIndex: slot.itemIndex });
        const item = slot.item;
        const selected = this.selectedOfferingId === item.id;
        const unit = 0.95 * slot.scale * 2;
        const height = (item.heightM ?? 0.16) * unit;
        const grow = isStream ? 0.45 + 0.55 * Math.pow(slot.alpha, 0.72) : 1.0;
        const ref: OfferingRef = { tierKey: tk, offering: item, itemIndex: slot.itemIndex };
        const born = this.births.get(item.id);
        const age = born === undefined ? undefined : nowSec - born;
        if (age !== undefined && age > BURST_SECONDS) this.births.delete(item.id);
        // A new offering comes down from just above its place while it takes shape.
        const arrive = age === undefined ? 1 : 1 - Math.pow(1 - Math.min(1, age / 0.9), 3);
        if (isLoadableUri(item.imageUri)) {
          let holder = this.offeringPool.get(item.id);
          if (!holder) {
            holder = createCutoutOffering(item.imageUri, 1);
            this.offeringPool.set(item.id, holder);
          }
          holder.group.position.set(slot.worldX, slot.worldY + shellFitY(this.state.spaceKind, this.state.styleId, 'steps'), slot.worldZ);
          holder.group.scale.setScalar(height * 1.25 * grow);
          holder.setAlpha(isStream ? slot.alpha : 1.0);
          holder.setHighlighted(selected);
          holder.group.userData = ref;
          this.activeOfferingsRoot.add(holder.group);
        } else {
          const sculpted = getOfferingCatalogItem(item.catalogId) !== undefined;
          this.offeringField.push({
            templateId: item.catalogId ?? CANDLE_ID,
            ref,
            x: slot.worldX,
            y: slot.worldY + shellFitY(this.state.spaceKind, this.state.styleId, 'steps') + (1 - arrive) * height * 0.8,
            z: slot.worldZ,
            size: height * grow,
            fade: Math.min(isStream ? slot.alpha : 1.0, arrive),
            burst: age,
            tint: item.tint ?? '#ffc070',
            selected,
            maxFootprint: spacing * 0.96,
            // Plain candles burn down to different heights.
            stretchY: sculpted ? 1 : candleHeight(item, slot.itemIndex),
          });
        }
        if (isStream) {
          if (slot.u < 0.2) {
            crossings[tk].left = Math.max(crossings[tk].left, 1 - slot.u / 0.2);
          }
          if (slot.u > 0.8) {
            crossings[tk].right = Math.max(crossings[tk].right, (slot.u - 0.8) / 0.2);
          }
        }
        rendered++;
      }
    });

    this.offeringField.commit(nowSec, this.state.stillMode || this.reducedMotion, this.camera);
    this.lastTierRenderedCounts = counts;
    this.lastVisibleOfferings = visibleList;
    this.tierPortals?.sync(
      this.ringBuffer.tiers,
      nowSec,
      crossings,
      this.state.stillMode || this.reducedMotion,
    );
    return rendered;
  }

  public setTierDisplayConfig(cfg: TierDisplayConfig): void {
    this.state.tierDisplay = cfg;
    applyTierDisplayConfig(this.ringBuffer, cfg);
    this.publishSceneInventory(true);
  }

  public setVerificationTier(tier: VerificationTier): void {
    this.state.verificationTier = tier;
    this.publishSceneInventory(true);
  }

  public selectSceneNft(entryId: string): void {
    if (entryId === 'hero-emblem') {
      this.focusedCardId = null;
      this.focusedFlipped = false;
      this.selectedOfferingId = null;
      this.callbacks.onFocusChange?.(null, false);
      this.setCameraPreset('hero', false);
      const nowSec = (performance.now() - this.startTimeMs) / 1000;
      this.fx?.triggerIconPulse(nowSec);
      this.water?.addRipple(0, 1.1, nowSec, 1.35);
      this.callbacks.onSelectedNftChange?.('hero-emblem');
      this.callbacks.onToast?.(`Selected ${this.state.symbol} Central Icon.`);
      this.publishSceneInventory(true);
      return;
    }

    if (entryId.startsWith('offering:')) {
      const offId = entryId.slice('offering:'.length);
      this.focusedCardId = null;
      this.focusedFlipped = false;
      this.selectedOfferingId = offId;
      this.callbacks.onFocusChange?.(null, false);
      this.setCameraPreset('offerings', false);
      this.callbacks.onSelectedNftChange?.(entryId);
      const match = this.lastVisibleOfferings.find((v) => v.item.id === offId);
      const label = match
        ? offeringLabel(match.item, match.itemIndex)
        : 'Sanctuary Offering';
      this.callbacks.onToast?.(`Selected ${label}.`);
      this.publishSceneInventory(true);
      return;
    }

    if (entryId.startsWith('prop:')) {
      const slot = entryId.slice('prop:'.length) as PropSlotId;
      this.focusedCardId = null;
      this.focusedFlipped = false;
      this.selectedOfferingId = null;
      this.callbacks.onFocusChange?.(null, false);
      const rect = this.container.getBoundingClientRect();
      let sx = rect.left + rect.width * 0.5;
      let sy = rect.top + rect.height * 0.5;
      const anchor = this.arch?.clickableProps.find((a) => a.slot === slot);
      if (anchor) {
        const wp = new THREE.Vector3();
        anchor.object.getWorldPosition(wp);
        wp.project(this.camera);
        if (wp.z <= 1) {
          sx = rect.left + ((wp.x + 1) * 0.5) * rect.width;
          sy = rect.top + ((1 - wp.y) * 0.5) * rect.height;
        }
      }
      this.callbacks.onPropSelect?.({ slot, screenX: sx, screenY: sy });
      this.callbacks.onSelectedNftChange?.(entryId);
      this.publishSceneInventory(true);
      return;
    }

    const cardHandle = this.getAllCardHandles().find((h) => h.card.id === entryId);
    if (!cardHandle) return;
    this.selectedOfferingId = null;
    this.focusedCardId = cardHandle.card.id;
    this.focusedFlipped = false;
    this.snapFocusNextFrame = true;
    this.callbacks.onFocusChange?.(this.focusedCardId, false);
    this.callbacks.onSelectedNftChange?.(cardHandle.card.id);
    this.publishSceneInventory(true);
  }

  /** The visitor's brightness slider: a factor on the scene's exposure (only on their screen). */
  public setBrightness(k: number): void {
    this.brightness = k;
    // Squared: the tone mapping softens exposure, so 160 % should really look brighter.
    if (this.renderer) this.renderer.toneMappingExposure = 1.08 * k ** 2;
  }

  public clearSelection(): void {
    this.focusedCardId = null;
    this.focusedFlipped = false;
    this.selectedOfferingId = null;
    this.callbacks.onFocusChange?.(null, false);
    this.callbacks.onSelectedNftChange?.(null);
    this.publishSceneInventory(true);
  }

  private publishSceneInventory(force = false): void {
    if (!this.callbacks.onSceneInventoryChange) return;
    const loadout = this.getActiveLoadout();
    const visibleOfferIds = this.lastVisibleOfferings.map((v) => v.item.id).join(',');
    const visibleShelfIds = Array.from(this.shelfCards.values())
      .filter((s) => s.handle.group.visible)
      .map((s) => s.handle.card.id)
      .join(',');
    const selectedId =
      this.focusedCardId ?? (this.selectedOfferingId ? `offering:${this.selectedOfferingId}` : null);
    const key = [
      this.state.spaceKind,
      this.state.styleId,
      this.state.renderAppearance,
      this.state.compatibilityMode,
      this.state.lanternCount,
      this.state.verificationTier ?? 'social',
      this.customOfferingPowerBonus,
      this.state.symbol,
      selectedId ?? '',
      loadout.lanterns,
      loadout.sideProps,
      loadout.heroFrame,
      loadout.trimFinish,
      loadout.artifactLeft,
      loadout.artifactRight,
      this.ringBuffer.tiers.upper.displayMode,
      this.ringBuffer.tiers.mid.displayMode,
      this.ringBuffer.tiers.front.displayMode,
      visibleShelfIds,
      visibleOfferIds,
    ].join('|');

    if (!force && key === this.lastInventoryKey) return;
    this.lastInventoryKey = key;

    const entries: SceneNftEntry[] = [];
    entries.push({
      id: 'hero-emblem',
      category: 'hero',
      label: `${this.state.symbol} Central Icon`,
      slotLabel: 'Hero Medallion',
      tierLabel: 'hero',
      selected: selectedId === 'hero-emblem',
    });

    const decorLabels: Record<FixedDecorSlotKey, string> = {
      centralIcon: 'Central Icon',
      roofCrest: 'Crest Niche',
      bannerLeft: 'Left Banner',
      bannerRight: 'Right Banner',
    };
    (['roofCrest', 'bannerLeft', 'bannerRight'] as FixedDecorSlotKey[]).forEach((dk) => {
      const entry = this.decorCards.get(dk);
      if (!entry || !entry.handle.group.visible) return;
      entries.push({
        id: entry.handle.card.id,
        category: 'card',
        label: entry.handle.card.name,
        slotLabel: decorLabels[dk],
        tierLabel: entry.handle.card.showcase ? 'showcase' : entry.handle.card.tier,
        selected: this.focusedCardId === entry.handle.card.id,
      });
    });

    (['pedestalLeft', 'pedestalRight'] as FixedPedestalSlotKey[]).forEach((pk) => {
      const entry = this.pedestalCards.get(pk);
      if (!entry || !entry.handle.group.visible) return;
      entries.push({
        id: entry.handle.card.id,
        category: 'card',
        label: entry.handle.card.name,
        slotLabel: pk === 'pedestalLeft' ? 'Left Pedestal' : 'Right Pedestal',
        tierLabel: entry.handle.card.showcase ? 'showcase' : entry.handle.card.tier,
        selected: this.focusedCardId === entry.handle.card.id,
      });
    });

    for (const sl of this.ringBuffer.shelfSlots) {
      const entry = this.shelfCards.get(sl.id);
      if (!entry || !entry.handle.group.visible) continue;
      entries.push({
        id: entry.handle.card.id,
        category: 'card',
        label: entry.handle.card.name,
        slotLabel: `Shelf ${sl.id}`,
        tierLabel: entry.handle.card.showcase ? 'showcase' : entry.handle.card.tier,
        selected: this.focusedCardId === entry.handle.card.id,
      });
    }

    const usedSlots = PROP_SLOT_ORDER.filter((s) => isSlotInSpace(s, this.state.spaceKind) && loadout[s] !== 'none');
    for (const slot of usedSlots) {
      const item = getCosmeticItem(slot, loadout[slot]);
      entries.push({
        id: `prop:${slot}`,
        category: 'prop',
        label: item.name,
        slotLabel: PROP_SLOT_LABELS[slot],
        tierLabel: item.badge,
        selected: false,
      });
    }

    const seenOfferIds = new Set<string>();
    for (const v of this.lastVisibleOfferings) {
      if (seenOfferIds.has(v.item.id)) continue;
      seenOfferIds.add(v.item.id);
      const offEntryId = `offering:${v.item.id}`;
      entries.push({
        id: offEntryId,
        category: 'offering',
        label: offeringLabel(v.item, v.itemIndex),
        slotLabel:
          v.tk === 'upper' ? 'Upper Tier' : v.tk === 'mid' ? 'Middle Tier' : 'Front Tier',
        tierLabel: v.item.showcase ? 'showcase' : `+${offeringPower(v.item)} power`,
        selected: this.selectedOfferingId === v.item.id,
      });
    }

    const equippedRelicCount = usedSlots.filter(
      (s) => getCosmeticItem(s, loadout[s]).tier === 'collectible_nft',
    ).length;

    // With real data, showcase fillers bring no power.
    const counts = (x: { showcase?: boolean }) => !x.showcase;
    const lit = (t: TierKey) =>
      this.hasRealData
        ? this.ringBuffer.tiers[t].items.filter(counts).length
        : this.lastTierRenderedCounts[t];
    const power = computeSpacePower({
      spaceKind: this.state.spaceKind,
      offeringCountUpper: lit('upper'),
      offeringCountMid: lit('mid'),
      offeringCountFront: lit('front'),
      shelfCards: Array.from(this.shelfCards.values())
        .filter((s) => s.handle.group.visible)
        .map((s) => s.handle.card)
        .filter(counts),
      pedestalCards: Array.from(this.pedestalCards.values())
        .filter((p) => p.handle.group.visible)
        .map((p) => p.handle.card)
        .filter(counts),
      decorCards: Array.from(this.decorCards.values())
        .filter((d) => d.handle.group.visible)
        .map((d) => d.handle.card)
        .filter(counts),
      lanternCount: this.state.lanternCount,
      equippedRelicCount,
      verificationTier: this.state.verificationTier,
      customOfferingPowerBonus: this.customOfferingPowerBonus,
      offeringWeights: {
        upper: meanOfferingPower(this.ringBuffer.tiers.upper.items.filter(counts)),
        mid: meanOfferingPower(this.ringBuffer.tiers.mid.items.filter(counts)),
        front: meanOfferingPower(this.ringBuffer.tiers.front.items.filter(counts)),
      },
    });

    this.callbacks.onSceneInventoryChange(entries, power);
  }

  public updateConfig(next: Partial<EngineConfigState>): void {
    if (this.learning) {
      this.configMeanwhile = { ...this.configMeanwhile, ...next };
      return;
    }
    const prev = this.state;
    this.state = { ...prev, ...next };

    const needSpaceRebuild =
      next.spaceKind !== undefined && next.spaceKind !== prev.spaceKind;
    const needStyleRebuild =
      next.styleId !== undefined && next.styleId !== prev.styleId;
    const needQualityRebuild =
      next.quality !== undefined && next.quality !== prev.quality;
    const needAppRebuild =
      next.renderAppearance !== undefined && next.renderAppearance !== prev.renderAppearance;

    const prevLoadout = {
      ...getDefaultLoadoutForStyle(prev.styleId),
      ...prev.cosmeticLoadout,
    };
    const nextLoadout = this.getActiveLoadout();
    const needCosmeticsRebuild =
      prevLoadout.lanterns !== nextLoadout.lanterns ||
      prevLoadout.sideProps !== nextLoadout.sideProps ||
      prevLoadout.heroFrame !== nextLoadout.heroFrame ||
      prevLoadout.trimFinish !== nextLoadout.trimFinish ||
      prevLoadout.artifactLeft !== nextLoadout.artifactLeft ||
      prevLoadout.artifactRight !== nextLoadout.artifactRight;
    const needShellRebuild =
      next.glbShellUri !== prev.glbShellUri || next.shellMode !== prev.shellMode;
    const needBackdropUpdate =
      next.backdropPlate !== prev.backdropPlate || needStyleRebuild;

    if (needBackdropUpdate) {
      this.sky?.setBackdropPlate(this.state.backdropPlate ?? 'auto', this.state.styleId);
    }

    if (needSpaceRebuild) {
      this.ringBuffer = this.makeRingBuffer();
      this.applySpaceCamera(true);
      if (next.cameraPreset && next.cameraPreset !== 'hero') {
        this.setCameraPreset(next.cameraPreset, true);
      }
    } else if (next.cameraPreset !== undefined && next.cameraPreset !== prev.cameraPreset) {
      this.setCameraPreset(next.cameraPreset, false);
    }

    if (!needSpaceRebuild && realItemsKey(prev) !== realItemsKey(this.state)) {
      this.refreshRealItems();
    }

    if (needSpaceRebuild || needStyleRebuild) {
      void this.rebuildSpaceWorld();
    } else if (needCosmeticsRebuild || needShellRebuild) {
      void this.rebuildArchitectureOnly();
    }

    if ((needQualityRebuild || this.state.renderScale !== prev.renderScale) && this.renderer) {
      this.renderer.setPixelRatio(this.pixelRatio());
    }
    if (needQualityRebuild && this.renderer) {
      this.renderer.shadowMap.enabled = this.state.quality !== 'lite';
      if (!needSpaceRebuild && !needStyleRebuild) this.buildFloor();
    }

    if (needQualityRebuild || needAppRebuild) {
      this.rebuildPipeline();
      this.syncStaticAndShelfCards();
    }

    if (next.compatibilityMode !== undefined && next.compatibilityMode !== prev.compatibilityMode) {
      this.syncStaticAndShelfCards();
    }
    if (next.showSlots !== undefined) {
      this.arch?.setShowSlots(next.showSlots);
    }
    if (next.lanternCount !== undefined) {
      this.fx?.setLanternCount(next.lanternCount);
    }
    if (heroKey(this.state.hero) !== heroKey(prev.hero) || this.state.emblemUri !== prev.emblemUri || this.state.symbol !== prev.symbol) {
      this.applyHero();
    }
    if (this.state.floorMode !== prev.floorMode || needQualityRebuild) this.applyFloorMode(needQualityRebuild);
    if (next.showcaseDof !== undefined && next.showcaseDof !== prev.showcaseDof) {
      this.setShowcaseDof(Boolean(next.showcaseDof));
    }
    if (next.turntable !== undefined && next.turntable !== prev.turntable) {
      this.setTurntable(Boolean(next.turntable));
    }
    if (next.lightingGroups !== undefined && next.lightingGroups !== prev.lightingGroups) {
      this.applyLightingGroups();
    }
    if (next.tierDisplay !== undefined && next.tierDisplay !== prev.tierDisplay) {
      this.setTierDisplayConfig(next.tierDisplay);
    }
    if (next.verificationTier !== undefined && next.verificationTier !== prev.verificationTier) {
      this.setVerificationTier(next.verificationTier);
    }
    this.publishSceneInventory(false);
  }

  private get hasRealData(): boolean {
    return this.state.offerings !== undefined || this.state.giftedRelics !== undefined;
  }

  private makeRingBuffer(): RingBufferState {
    if (!this.hasRealData) return createInitialRingBuffer(this.state.spaceKind);
    return buildRealRingBuffer(this.state.spaceKind, {
      offerings: this.state.offerings,
      relics: this.state.giftedRelics,
      fill: this.state.showcaseFill ?? true,
    });
  }

  /** New real data: rebuild the contents, and greet the offerings that were not here before. */
  private refreshRealItems(): void {
    const ids = (buf: RingBufferState) =>
      Object.values(buf.tiers).flatMap((t) => t.items.filter((i) => !i.showcase).map((i) => i.id));
    const before = new Set(ids(this.ringBuffer));
    this.ringBuffer = this.makeRingBuffer();
    if (this.state.tierDisplay) applyTierDisplayConfig(this.ringBuffer, this.state.tierDisplay);
    const nowSec = (performance.now() - this.startTimeMs) / 1000;
    for (const id of ids(this.ringBuffer)) if (!before.has(id)) this.births.set(id, nowSec);
    this.syncStaticAndShelfCards();
    this.publishSceneInventory(true);
  }

  public injectOffering(
    tierKey: TierKey | 'shelves' | FixedPedestalSlotKey | FixedDecorSlotKey,
    title: string,
    artStyle: NftArtStyle,
    customUri?: string,
    catalogId?: string,
  ): void {
    const sc = SPACE_CONFIGS[this.state.spaceKind].scaleFactor;
    if (tierKey === 'upper' || tierKey === 'mid' || tierKey === 'front') {
      const id = `custom-${Date.now()}`;
      const sculpted = getOfferingCatalogItem(catalogId);
      const design: OfferingDesign = sculpted
        ? designFromCatalog(sculpted, id)
        : {
            id,
            kind: 'candle',
            displayName: title,
            heightM: 0.16,
            tint: '#fbbf24',
            artStyle,
            imageUri: isLoadableUri(customUri) ? customUri : undefined,
          };
      const nowSec = (performance.now() - this.startTimeMs) / 1000;
      this.births.set(id, nowSec);
      injectOfferingAtNext(this.ringBuffer, tierKey, design, Math.floor(this.ringBuffer.tiers[tierKey].visibleSlots / 2));
      this.customOfferingPowerBonus += offeringPower(design);
      this.water?.addRipple(0, 0.95 * sc, nowSec, 1.1);
      this.publishSceneInventory(true);
      this.callbacks.onToast?.(`Offered: ${title}.`);
      return;
    }

    const card: NftCardData = {
      ...makeDemoCard((Date.now() % 900) + 100, 'Sanctuary Addition', artStyle),
      id: `custom-card-${Date.now()}`,
      name: title,
      tier: 'mythic',
      foil: 'aureum',
      imageUri: isLoadableUri(customUri) ? customUri : undefined,
      ownerHandle: '@You',
      lore: 'Consecrated directly into the sanctuary collection.',
    };

    if (tierKey === 'shelves') {
      injectCardToShelfQueue(this.ringBuffer, card);
      this.syncStaticAndShelfCards();
      this.callbacks.onToast?.(`Manifested "${title}" onto recessed wall shelves!`);
    } else if (tierKey === 'pedestalLeft' || tierKey === 'pedestalRight') {
      this.ringBuffer.pedestals[tierKey] = card;
      this.syncStaticAndShelfCards();
      this.callbacks.onToast?.(`Placed "${title}" on ${tierKey}!`);
    } else {
      this.ringBuffer.decor[tierKey] = card;
      if (tierKey === 'centralIcon' && customUri) {
        this.arch?.setEmblemTexture(customUri, title);
      }
      this.syncStaticAndShelfCards();
      this.callbacks.onToast?.(`Decorated ${tierKey} with "${title}"!`);
    }
  }

  public loadPhotoBackdropFromFile(file: File): void {
    const url = URL.createObjectURL(file);
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (tex) => {
        URL.revokeObjectURL(url);
        tex.colorSpace = THREE.SRGBColorSpace;
        this.arch?.setPhotoBackdrop(tex);
        this.callbacks.onToast?.('2.5D Photo Backdrop active! Toggle "Show Slots" to check alignment.');
      },
      undefined,
      () => {
        URL.revokeObjectURL(url);
        this.callbacks.onToast?.('Could not read backdrop image.');
      },
    );
  }

  public resetPhotoBackdrop(): void {
    this.arch?.setPhotoBackdrop(null);
    this.callbacks.onToast?.('Restored 3D procedural sanctuary architecture.');
  }

  public async loadPropGlb(slot: PropSlotId, uri: string): Promise<void> {
    if (!this.arch) return;
    try {
      await this.arch.loadPropGlb(slot, uri);
      this.applyLightingGroups();
      this.callbacks.onToast?.(`Equipped custom .GLB model on ${PROP_SLOT_LABELS[slot]}.`);
    } catch (err) {
      console.warn('Prop GLB load failed:', err);
      this.callbacks.onToast?.('Could not load .GLB prop asset.');
    }
  }

  public toggleLanternLights(): void {
    if (!this.arch?.lanterns.length) return;
    const targetState = !this.arch.lanterns[0].on;
    for (let i = 0; i < this.arch.lanterns.length; i++) {
      this.arch.setLanternState(i, targetState);
    }
    this.callbacks.onToast?.(
      `Sanctuary lanterns ${targetState ? 'lit' : 'extinguished'} (live reflections updated).`,
    );
  }

  /** The offering under the pointer: an instanced model or an uploaded picture. */
  private pickOffering(): OfferingRef | null {
    const sculpted = this.offeringField.pick(this.raycaster);
    if (sculpted) return sculpted;
    let obj: THREE.Object3D | null = this.raycaster.intersectObjects(this.activeOfferingsRoot.children, true)[0]?.object ?? null;
    while (obj && !obj.userData?.offering) obj = obj.parent;
    return obj ? (obj.userData as OfferingRef) : null;
  }

  private getAllCardHandles(): FoilCardMeshHandle[] {
    return [
      ...Array.from(this.shelfCards.values()).map((e) => e.handle),
      ...Array.from(this.pedestalCards.values()).map((e) => e.handle),
      ...Array.from(this.decorCards.values()).map((e) => e.handle),
    ];
  }

  private bindEvents(dom: HTMLElement): void {
    const onResize = () => {
      if (!this.renderer || this.aborted) return;
      const w = Math.max(320, this.container.clientWidth);
      const h = Math.max(240, this.container.clientHeight);
      const drawn = this.renderer.getSize(new THREE.Vector2());
      if (drawn.x === w && drawn.y === h) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.pipeline?.setSize(w, h);
      this.applySpaceCamera(false);
    };
    // The frame itself, not the window: it can change alone, and then the picture would be squeezed into it.
    const frame = new ResizeObserver(onResize);
    frame.observe(this.container);

    const updatePointer = (ev: PointerEvent) => {
      const rect = dom.getBoundingClientRect();
      this.pointerNdc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      this.pointerNdc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      this.mouseNorm.set(this.pointerNdc.x, this.pointerNdc.y);
    };

    const onPointerMove = (ev: PointerEvent) => {
      updatePointer(ev);
      if (this.grass) {
        this.raycaster.setFromCamera(this.pointerNdc, this.camera);
        if (this.raycaster.ray.intersectPlane(this.floorPlane, this.floorPoint)) {
          this.grass.brush(this.floorPoint.x, this.floorPoint.z, (performance.now() - this.startTimeMs) / 1000);
        }
      }
      if (this.dragTierKey) {
        const dx = ev.clientX - this.lastDragX;
        this.lastDragX = ev.clientX;
        const t = this.ringBuffer.tiers[this.dragTierKey];
        const delta = (dx / 380) * t.visibleSlots;
        t.headPos += delta;
        t.dragVel = delta * 22;
        t.idleTimer = 0;
        return;
      }

      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      // Reset hover state on tiers
      for (const tier of Object.values(this.ringBuffer.tiers)) tier.isHovered = false;

      // 1. Check NFT Cards
      const cardHandles = this.getAllCardHandles();
      const cardHits = this.raycaster.intersectObjects(
        cardHandles.map((h) => h.frontMesh),
        false,
      );
      if (cardHits.length > 0) {
        const hitObj = cardHits[0].object;
        const found = cardHandles.find((h) => h.frontMesh === hitObj);
        if (found) {
          if (cardHits[0].uv) {
            found.setFoilGlare(cardHits[0].uv.x, cardHits[0].uv.y);
          }
          dom.style.cursor = 'pointer';
          this.callbacks.onHoverChange?.({
            x: ev.clientX,
            y: ev.clientY,
            id: found.card.id,
            title: found.card.name,
            tier: found.card.tier,
            artStyle: found.card.artStyle ?? 'photoreal',
            owner: found.card.ownerHandle ?? '@SanctuaryCollector',
            collection: found.card.showcase ? 'Showcase' : found.card.collection ?? 'Sanctuary Archive',
            lore: found.card.lore ?? 'Kept in reverence.',
            verdict: evaluateNftCompatibility(
              found.card.artStyle,
              this.state.renderAppearance,
              this.state.compatibilityMode,
            ),
          });
          return;
        }
      }

      // 2. Check Tier Offerings
      const hovered = this.pickOffering();
      if (hovered) {
        const off = hovered.offering;
        this.ringBuffer.tiers[hovered.tierKey].isHovered = true;
        dom.style.cursor = 'grab';
        this.callbacks.onHoverChange?.({
          x: ev.clientX,
          y: ev.clientY,
          id: off.id,
          title: offeringLabel(off, hovered.itemIndex),
          tier: `+${offeringPower(off)} power`,
          artStyle: off.artStyle ?? 'photoreal',
          owner: off.giver ?? (this.hasRealData ? (off.showcase ? 'showcase item' : 'a worshipper') : `@Pilgrim_${String((hovered.itemIndex * 11 + 3) % 99).padStart(2, '0')}`),
          collection: off.showcase ? 'Showcase' : this.ringBuffer.tiers[hovered.tierKey].label,
          lore: getOfferingCatalogItem(off.catalogId)?.summary ?? `Effect: ${off.effect ?? 'flame.gold'}`,
          verdict: evaluateNftCompatibility(
            off.artStyle,
            this.state.renderAppearance,
            this.state.compatibilityMode,
          ),
        });
        return;
      }

      // 3. Check Replaceable Clickable 3D Sanctuary Props
      if (this.arch?.clickableProps.length) {
        for (const anchor of this.arch.clickableProps) {
          if (anchor.object.visible && this.raycaster.intersectObject(anchor.object, true).length > 0) {
            const loadout = this.getActiveLoadout();
            const item = getCosmeticItem(anchor.slot, loadout[anchor.slot]);
            dom.style.cursor = 'pointer';
            this.callbacks.onHoverChange?.({
              x: ev.clientX,
              y: ev.clientY,
              id: item.id,
              title: item.name,
              tier: item.badge,
              artStyle: 'photoreal',
              owner: 'Click prop to customize',
              collection: PROP_SLOT_LABELS[anchor.slot],
              lore: item.summary,
              verdict: 'native',
            });
            return;
          }
        }
      }

      dom.style.cursor = 'default';
      this.callbacks.onHoverChange?.(null);
    };

    const onPointerDown = (ev: PointerEvent) => {
      updatePointer(ev);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);

      // 1. Click Focused Card -> flip; click elsewhere -> dismiss
      if (this.focusedCardId) {
        const cardHandles = this.getAllCardHandles();
        const hit = this.raycaster.intersectObjects(
          cardHandles.map((h) => h.group),
          true,
        );
        const hitCard = hit.length
          ? cardHandles.find((h) => hit[0].object === h.group || h.group.children.includes(hit[0].object))
          : undefined;
        if (hitCard && hitCard.card.id === this.focusedCardId) {
          this.focusedFlipped = !this.focusedFlipped;
        } else {
          this.focusedCardId = null;
          this.focusedFlipped = false;
          this.callbacks.onInspect?.(null);
        }
        this.callbacks.onFocusChange?.(this.focusedCardId, this.focusedFlipped);
        this.callbacks.onSelectedNftChange?.(this.focusedCardId);
        this.publishSceneInventory(true);
        return;
      }

      // 2. Click Shelf / Pedestal / Decor Card -> Focus inspect
      const cardHandles = this.getAllCardHandles();
      const cardHits = this.raycaster.intersectObjects(
        cardHandles.map((h) => h.frontMesh),
        false,
      );
      if (cardHits.length > 0) {
        const found = cardHandles.find((h) => h.frontMesh === cardHits[0].object);
        if (found) {
          this.selectedOfferingId = null;
          this.focusedCardId = found.card.id;
          this.focusedFlipped = false;
          this.callbacks.onInspect?.({
            kind: 'card',
            id: found.card.id,
            title: found.card.name,
            group: found.card.showcase ? 'Showcase' : found.card.collection ?? 'Relic',
            owner: found.card.showcase ? undefined : found.card.ownerHandle,
            lore: found.card.lore ?? '',
            showcase: Boolean(found.card.showcase),
          });
          this.callbacks.onFocusChange?.(this.focusedCardId, this.focusedFlipped);
          this.callbacks.onSelectedNftChange?.(this.focusedCardId);
          this.publishSceneInventory(true);
          return;
        }
      }

      // 3. Click Central Icon Medallion -> Prayer resonance
      if (this.arch) {
        const iconHits = this.raycaster.intersectObject(this.arch.iconMedallion, true);
        if (iconHits.length > 0) {
          const nowSec = (performance.now() - this.startTimeMs) / 1000;
          this.fx?.triggerIconPulse(nowSec);
          this.water?.addRipple(0, 1.1, nowSec, 1.35);
          this.callbacks.onToast?.('Resonance sent to the central sanctuary icon.');
          return;
        }

        // 4. Click Stone Lantern / Candelabra / Brazier / Sculpture / Halo Frame
        if (ev.shiftKey) {
          for (let i = 0; i < this.arch.lanterns.length; i++) {
            const l = this.arch.lanterns[i];
            if (this.raycaster.intersectObject(l.group, true).length > 0) {
              this.arch.setLanternState(i, !l.on);
              this.callbacks.onToast?.(`Lantern ${i + 1} ${l.on ? 'lit' : 'extinguished'} (live reflection updated).`);
              return;
            }
          }
        }

        for (const anchor of this.arch.clickableProps) {
          if (anchor.object.visible && this.raycaster.intersectObject(anchor.object, true).length > 0) {
            const item = getCosmeticItem(anchor.slot, this.getActiveLoadout()[anchor.slot]);
            this.callbacks.onInspect?.({
              kind: 'decor',
              id: item.id,
              title: item.name,
              group: PROP_SLOT_LABELS[anchor.slot],
              lore: item.summary,
              showcase: false,
              slot: anchor.slot,
              decorTier: item.tier,
              badge: item.badge,
            });
            this.callbacks.onPropSelect?.({
              slot: anchor.slot,
              screenX: ev.clientX,
              screenY: ev.clientY,
            });
            return;
          }
        }
      }

      // 5. Drag Altar Tier Offering
      const grabbed = this.pickOffering();
      if (grabbed) {
        this.pressOnOffering = { x: ev.clientX, y: ev.clientY, ref: grabbed };
        this.dragTierKey = grabbed.tierKey;
        this.ringBuffer.tiers[this.dragTierKey].isDragging = true;
        this.lastDragX = ev.clientX;
        if (this.controls) this.controls.enabled = false;
        return;
      }

      // 6. Click Courtyard Water -> Interactive Concentric Ripple Ring!
      if (this.water) {
        const wHits = this.raycaster.intersectObject(this.water.mesh, false);
        if (wHits.length > 0) {
          const pt = wHits[0].point;
          const nowSec = (performance.now() - this.startTimeMs) / 1000;
          if (this.grass) this.grass.bow(pt.x, pt.z, nowSec);
          else this.water.addRipple(pt.x, pt.z, nowSec, 1.3);
        }
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      const press = this.pressOnOffering;
      this.pressOnOffering = null;
      if (press && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < 6) {
        const off = press.ref.offering;
        this.callbacks.onInspect?.({
          kind: 'offering',
          id: off.id,
          title: offeringLabel(off, press.ref.itemIndex),
          group: this.ringBuffer.tiers[press.ref.tierKey].label,
          owner: off.showcase ? undefined : off.giver,
          lore: getOfferingCatalogItem(off.catalogId)?.summary ?? '',
          showcase: Boolean(off.showcase) || !this.hasRealData,
        });
      }
      if (this.dragTierKey) {
        this.ringBuffer.tiers[this.dragTierKey].isDragging = false;
        this.dragTierKey = null;
        if (this.controls) this.controls.enabled = true;
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && (this.focusedCardId || this.selectedOfferingId)) {
        this.clearSelection();
      }
    };

    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);

    this.cleanupEvents = () => {
      frame.disconnect();
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
    };
  }

  private cleanupEvents: (() => void) | null = null;

  /** Everything that moves in the room, up to the moment before it is drawn. Gives the seconds since the last time. */
  private moveRoom(nowMs: number): number {
    const rawDt = Math.max(0.001, (nowMs - this.lastFrameMs) / 1000);
    const dt = Math.min(0.05, rawDt);
    this.lastFrameMs = nowMs;
    const nowSec = (nowMs - this.startTimeMs) / 1000;

    const motionPaused = this.state.stillMode || this.reducedMotion;
    stepRingBuffer(
      this.ringBuffer,
      motionPaused ? 0 : dt,
      motionPaused,
      this.state.renderAppearance,
      this.state.compatibilityMode,
    );

    this.syncStaticAndShelfCards();
    this.updateFocusedCardPose(rawDt);
    const tierActive = this.renderTierOfferings(nowSec);
    this.activeRenderedCount =
      tierActive +
      SPACE_CONFIGS[this.state.spaceKind].activeShelfSlots +
      Object.keys(this.ringBuffer.pedestals).length +
      Object.keys(this.ringBuffer.decor).length;
    this.publishSceneInventory(false);

    this.sky?.update(nowSec, this.state.weather, this.state.styleId, this.state.atmosphereOn);
    this.arch?.update(nowSec, this.state.weather.liquidityDepth, motionPaused);
    this.water?.updateUniforms(nowSec, this.state.styleId, this.state.renderAppearance);
    this.grass?.update(nowSec, motionPaused);
    this.godrays?.update(nowSec, this.state.styleId, this.state.atmosphereOn);
    this.fx?.update(
      dt,
      nowSec,
      this.state.weather,
      this.state.atmosphereOn,
      motionPaused,
      (rx, rz) => this.water?.addRipple(rx, rz, nowSec, 0.45),
    );

    if (this.cameraFlight) {
      const rawT = (nowMs - this.cameraFlight.startMs) / this.cameraFlight.durationMs;
      if (rawT >= 1) {
        this.camera.position.copy(this.cameraFlight.toPos);
        this.controls?.target.copy(this.cameraFlight.toTarget);
        this.cameraFlight = null;
      } else {
        const t = 1 - Math.pow(1 - Math.max(0, rawT), 3);
        this.camera.position.lerpVectors(this.cameraFlight.fromPos, this.cameraFlight.toPos, t);
        this.controls?.target.lerpVectors(this.cameraFlight.fromTarget, this.cameraFlight.toTarget, t);
      }
    } else if (this.turntableOn && !motionPaused && !this.focusedCardId && this.controls) {
      this.turntablePhase += dt;
      const kind = this.state.spaceKind;
      const maxSwing = kind === 'shrine' ? 0.34 : kind === 'temple' ? 0.30 : 0.22;
      const nextAngle = Math.sin(this.turntablePhase * 0.38) * maxSwing;
      const deltaAngle = nextAngle - this.turntableAngle;
      this.turntableAngle = nextAngle;
      if (Math.abs(deltaAngle) > 1e-6) {
        const offset = this.camera.position.clone().sub(this.controls.target);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), deltaAngle);
        this.camera.position.copy(this.controls.target).add(offset);
      }
    }

    if (this.pipeline) {
      if (this.focusedCardId) {
        this.pipeline.setShowcaseDof(true, 0.72, 1.88);
      } else if (this.showcaseDofOn) {
        const focusDist = this.controls
          ? this.camera.position.distanceTo(this.controls.target)
          : 5.5;
        this.pipeline.setShowcaseDof(true, 1.0, focusDist);
      } else {
        this.pipeline.setShowcaseDof(false, 0.0, 5.5);
      }
    }

    this.controls?.update();
    return rawDt;
  }

  private startLoop(): void {
    const tick = (nowMs: number) => {
      if (this.aborted || !this.renderer) return;
      this.rafId = requestAnimationFrame(tick);

      const rawDt = this.moveRoom(nowMs);
      this.pipeline?.render();
      this.progress.drawn(nowMs);

      if (this.pendingSnapshotResolvers.length > 0) {
        const resolvers = this.pendingSnapshotResolvers.splice(0);
        let dataUrl: string | null = null;
        try {
          dataUrl = this.renderer.domElement.toDataURL('image/png');
        } catch {
          dataUrl = null;
        }
        for (const resolve of resolvers) resolve(dataUrl);
      }

      // Perf tracking (publish immediately on frame 1 and refresh every 0.4s)
      const fps = this.fpsMeter.frame(rawDt);
      if (fps !== null) this.currentFps = fps;
      if (!this.hasPublishedPerf || fps !== null) {
        this.hasPublishedPerf = true;
        const info = this.renderer.info;
        const azTarget = this.controls?.target;
        const azimuthRad = azTarget
          ? Math.atan2(this.camera.position.x - azTarget.x, this.camera.position.z - azTarget.z)
          : 0;
        const snap: PerfSnapshot = {
          backend: this.isWebGPUBackend ? 'webgpu' : 'webgl2',
          fps: this.currentFps,
          calls: info.render?.drawCalls ?? info.render?.calls ?? 0,
          triangles: info.render?.triangles ?? 0,
          activePool: this.activeRenderedCount,
          totalPool: getTotalPoolSize(this.ringBuffer),
          offeringModels: OFFERING_CATALOG.filter((o) => this.offeringField.has(o.id)).length,
          styleId: this.state.styleId,
          spaceKind: this.state.spaceKind,
          renderAppearance: this.state.renderAppearance,
          quality: this.state.quality,
          azimuthRad,
        };
        window.__c2perf = snap;
        this.callbacks.onPerfUpdate?.(snap);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    this.aborted = true;
    for (const resolve of this.pendingSnapshotResolvers.splice(0)) resolve(null);
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.cleanupEvents?.();
    this.controls?.dispose();
    glbWatchers.delete(this.countModel);
    this.renderer?.domElement.remove();
    if (this.learning) void this.learning.then(() => this.throwAway());
    else this.throwAway();
  }

  private throwAway(): void {
    this.pipeline?.dispose();
    this.clearDynamicCards();
    this.offeringPool.clear();
    this.offeringField.dispose();
    this.sky?.dispose();
    this.arch?.dispose();
    this.water?.dispose();
    this.waterNormalTex?.dispose();
    this.floorPbr?.dispose();
    this.fx?.dispose();
    this.tierPortals?.dispose();
    this.godrays?.dispose();
    this.focusVeil.geometry.dispose();
    (this.focusVeil.material as THREE.Material).dispose();
    this.renderer?.dispose();
    this.renderer = null;
  }
}
