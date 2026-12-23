import { RoomLoading } from '../components/RoomLoading';
import { AutoGraphics, askMachine } from './autoGraphics';
import type { FloorMode, HeroChoice } from './hero';
import { forwardRef, use, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type {
  AltarSceneProps,
  CameraPresetId,
  CompatibilityMode,
  NftArtStyle,
  QualityTier,
  RenderAppearance,
  ShrineSceneProps,
  SpaceKind,
  StyleId,
} from './types';
import type {
  FixedDecorSlotKey,
  FixedPedestalSlotKey,
  TierDisplayConfig,
  TierKey,
} from './ringBuffer';
import type { SpacePowerMetrics, VerificationTier } from './divinePower';
import type { PropSlotId } from './cosmetics';
import { SceneErrorBoundary } from './SceneErrorBoundary';
import {
  WebGPUShrineEngine,
  type HoveredAssetInfo,
  type InspectInfo,
  type PerfSnapshot,
  type SceneNftEntry,
} from './engine';

export interface ShrineWebGPUHandle {
  injectOffering: (
    tierKey: TierKey | 'shelves' | FixedPedestalSlotKey | FixedDecorSlotKey,
    title: string,
    artStyle: NftArtStyle,
    customUri?: string,
    catalogId?: string,
  ) => void;
  loadBackdropFile: (file: File) => void;
  resetBackdrop: () => void;
  loadPropGlb: (slot: PropSlotId, uri: string) => void;
  toggleLanternLights: () => void;
  setCameraPreset: (presetId: CameraPresetId, instant?: boolean) => void;
  setShowcaseDof: (enabled: boolean) => void;
  setTurntable: (enabled: boolean) => void;
  capturePngSnapshot: () => Promise<string | null>;
  selectSceneNft: (entryId: string) => void;
  clearSelection: () => void;
}

export interface ShrineWebGPUSceneExtraProps {
  showSlots?: boolean;
  atmosphereOn?: boolean;
  hero?: HeroChoice;
  floorMode?: FloorMode;
  stillMode?: boolean;
  tierDisplay?: TierDisplayConfig;
  verificationTier?: VerificationTier;
  onBackendReady?: (backend: 'webgpu' | 'webgl2') => void;
  onPerfUpdate?: (perf: PerfSnapshot) => void;
  onHoverChange?: (hover: HoveredAssetInfo | null) => void;
  onToast?: (msg: string) => void;
  onFocusChange?: (cardId: string | null, flipped: boolean) => void;
  onPropSelect?: (info: { slot: PropSlotId; screenX: number; screenY: number }) => void;
  onSceneInventoryChange?: (entries: SceneNftEntry[], power: SpacePowerMetrics) => void;
  onSelectedNftChange?: (selectedId: string | null) => void;
  /** A click on a card, an offering or a piece of decor (null: clicked away). */
  onInspect?: (info: InspectInfo | null) => void;
  /** False when the page closed its inspector: the scene lets go of the card it flew to. */
  inspectOpen?: boolean;
  /** The visitor's brightness, a factor on the exposure (1 = as made). */
  brightness?: number;
}

const PREPARING: Record<SpaceKind, string> = { temple: 'Preparing the sanctuary', shrine: 'Preparing the Shrine', altar: 'Preparing the Altar' };

export const ShrineScene = forwardRef<
  ShrineWebGPUHandle,
  ShrineSceneProps & ShrineWebGPUSceneExtraProps
>(function ShrineScene(props, ref) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<WebGPUShrineEngine | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [room, setRoom] = useState({ share: 0, leaving: false, shown: true });
  // The curtain opens when the room says it is ready. The minute is for a machine that never says anything.
  useEffect(() => {
    if (!room.shown) return undefined;
    const timer = window.setTimeout(() => setRoom((r) => (r.leaving ? { ...r, shown: false } : { ...r, leaving: true })), room.leaving ? 800 : 60_000);
    return () => window.clearTimeout(timer);
  }, [room.leaving, room.shown]);
  // Automatic graphics: what the machine looks like first, then how fast it really is.
  const machine = use(askMachine()); // the page shows its loading ring until the answer is here
  const [auto] = useState(() => new AutoGraphics(machine));
  const [autoLevel, setAutoLevel] = useState(auto.current);
  const isAuto = (props.quality ?? 'auto') === 'auto';
  const quality: QualityTier = props.quality && props.quality !== 'auto' ? props.quality : autoLevel.quality;
  const renderScale = isAuto ? autoLevel.renderScale : 1;
  const isAutoRef = useRef(isAuto);
  useEffect(() => {
    if (props.inspectOpen === false) engineRef.current?.clearSelection();
  }, [props.inspectOpen]);
  const brightnessRef = useRef(props.brightness ?? 1);
  brightnessRef.current = props.brightness ?? 1;
  useEffect(() => engineRef.current?.setBrightness(props.brightness ?? 1), [props.brightness]);
  const onInspectRef = useRef(props.onInspect);
  onInspectRef.current = props.onInspect;
  const onHoverRef = useRef(props.onHoverChange);
  onHoverRef.current = props.onHoverChange;
  const onToastRef = useRef(props.onToast);
  onToastRef.current = props.onToast;
  const modelsRef = useRef(0);
  useEffect(() => {
    isAutoRef.current = isAuto;
    if (auto.sceneChanged(performance.now() / 1000)) setAutoLevel(auto.current);
  }, [auto, isAuto, props.spaceKind, props.styleId]);

  useImperativeHandle(
    ref,
    () => ({
      injectOffering(tierKey, title, artStyle, customUri, catalogId) {
        engineRef.current?.injectOffering(tierKey, title, artStyle, customUri, catalogId);
      },
      loadBackdropFile(file) {
        engineRef.current?.loadPhotoBackdropFromFile(file);
      },
      resetBackdrop() {
        engineRef.current?.resetPhotoBackdrop();
      },
      loadPropGlb(slot, uri) {
        void engineRef.current?.loadPropGlb(slot, uri);
      },
      toggleLanternLights() {
        engineRef.current?.toggleLanternLights();
      },
      setCameraPreset(presetId, instant) {
        engineRef.current?.setCameraPreset(presetId, instant);
      },
      setShowcaseDof(enabled) {
        engineRef.current?.setShowcaseDof(enabled);
      },
      setTurntable(enabled) {
        engineRef.current?.setTurntable(enabled);
      },
      capturePngSnapshot() {
        return engineRef.current?.capturePngSnapshot() ?? Promise.resolve(null);
      },
      selectSceneNft(entryId) {
        engineRef.current?.selectSceneNft(entryId);
      },
      clearSelection() {
        engineRef.current?.clearSelection();
      },
    }),
    [],
  );

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const engine = new WebGPUShrineEngine(
      el,
      {
        spaceKind: props.spaceKind ?? 'shrine',
        styleId: props.styleId ?? 's1_forest',
        renderAppearance: props.renderAppearance ?? 'photoreal',
        compatibilityMode: props.compatibilityMode ?? 'universal',
        quality,
        renderScale,
        weather: props.weather,
        symbol: props.symbol,
        emblemUri: props.emblemUri,
        hero: props.hero,
        floorMode: props.floorMode,
        lanternCount: props.lanternCount,
        showSlots: Boolean(props.showSlots),
        atmosphereOn: props.atmosphereOn ?? true,
        stillMode: Boolean(props.stillMode),
        debugFocus: props.debugFocus,
        debugFlip: props.debugFlip,
        glbShellUri: props.glbShellUri,
        shellMode: props.shellMode,
        backdropPlate: props.backdropPlate,
        cosmeticLoadout: props.cosmeticLoadout,
        cameraPreset: props.cameraPreset,
        showcaseDof: props.showcaseDof,
        turntable: props.turntable,
        lightingGroups: props.lightingGroups,
        tierDisplay: props.tierDisplay,
        verificationTier: props.verificationTier,
        offerings: props.offerings,
        giftedRelics: props.giftedRelics,
        showcaseFill: props.showcaseFill,
      },
      {
        onBackendReady: props.onBackendReady,
        onPerfUpdate: (snap) => {
          props.onPerfUpdate?.(snap);
          const now = performance.now() / 1000;
          const loading = snap.offeringModels !== modelsRef.current;
          modelsRef.current = snap.offeringModels;
          if (document.hidden || loading) auto.settle(now);
          else if (isAutoRef.current && auto.feed(snap.fps, now)) setAutoLevel(auto.current);
        },
        onRoomProgress: (share, ready) => setRoom((r) => ({ ...r, share: Math.max(r.share, share), leaving: r.leaving || ready })),
        onHoverChange: (h) => onHoverRef.current?.(h),
        onToast: (m) => onToastRef.current?.(m),
        onFocusChange: props.onFocusChange,
        onPropSelect: props.onPropSelect,
        onSceneInventoryChange: props.onSceneInventoryChange,
        onSelectedNftChange: props.onSelectedNftChange,
        onInspect: (info) => onInspectRef.current?.(info),
        onError: (err) => setInitError(err.message),
      },
    );

    engineRef.current = engine;
    engine.setBrightness(brightnessRef.current);
    void engine.init();

    return () => {
      engine.dispose();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.updateConfig({
      spaceKind: props.spaceKind ?? 'shrine',
      styleId: props.styleId ?? 's1_forest',
      renderAppearance: props.renderAppearance ?? 'photoreal',
      compatibilityMode: props.compatibilityMode ?? 'universal',
      quality,
      renderScale,
      weather: props.weather,
      symbol: props.symbol,
      emblemUri: props.emblemUri,
      hero: props.hero,
      floorMode: props.floorMode,
      lanternCount: props.lanternCount,
      showSlots: Boolean(props.showSlots),
      atmosphereOn: props.atmosphereOn ?? true,
      stillMode: Boolean(props.stillMode),
      glbShellUri: props.glbShellUri,
      shellMode: props.shellMode,
      backdropPlate: props.backdropPlate,
      cosmeticLoadout: props.cosmeticLoadout,
      cameraPreset: props.cameraPreset,
      showcaseDof: props.showcaseDof,
      turntable: props.turntable,
      lightingGroups: props.lightingGroups,
      tierDisplay: props.tierDisplay,
      verificationTier: props.verificationTier,
      offerings: props.offerings,
      giftedRelics: props.giftedRelics,
      showcaseFill: props.showcaseFill,
    });
  }, [
    props.spaceKind,
    props.styleId,
    props.renderAppearance,
    props.compatibilityMode,
    quality,
    renderScale,
    props.weather,
    props.symbol,
    props.emblemUri,
    props.hero,
    props.floorMode,
    props.lanternCount,
    props.showSlots,
    props.atmosphereOn,
    props.stillMode,
    props.glbShellUri,
    props.shellMode,
    props.backdropPlate,
    props.cosmeticLoadout,
    props.cameraPreset,
    props.showcaseDof,
    props.turntable,
    props.lightingGroups,
    props.tierDisplay,
    props.verificationTier,
    props.offerings,
    props.giftedRelics,
    props.showcaseFill,
  ]);

  if (initError) {
    return (
      <div className="scene-fallback" role="status">
        <h2>{props.symbol} Token Sanctuary</h2>
        <p>Sky mood: {props.weather.mood} · Lanterns lit: {props.lanternCount}</p>
        <p className="muted">{initError}</p>
      </div>
    );
  }

  return (
    <SceneErrorBoundary
      fallbackTitle={`${props.symbol} Token Sanctuary`}
      fallbackSubtitle={`Sky mood: ${props.weather.mood} · Vigil lanterns lit: ${props.lanternCount}`}
    >
      <div
        ref={hostRef}
        className="scene-viewport"
        aria-label={`${props.symbol} WebGPU 3D Sanctuary`}
      >
        {room.shown && <RoomLoading name={PREPARING[props.spaceKind ?? 'shrine']} share={room.share} leaving={room.leaving} />}
      </div>
    </SceneErrorBoundary>
  );
});

/** Drop-in compatibility wrapper for AltarSceneProps callers (e.g. `/a/:wallet`). */
export function AltarScene(
  props: AltarSceneProps & Pick<ShrineWebGPUSceneExtraProps, 'onHoverChange' | 'onInspect' | 'onToast' | 'inspectOpen' | 'brightness'>,
) {
  return (
    <ShrineScene
      mint={props.wallet}
      symbol={props.wallet.slice(0, 6).toUpperCase() || 'ALTAR'}
      weather={{
        momentum: 0.15,
        liquidityDepth: 0.5,
        mood: props.accentMood ?? 'calm',
        turbulence: 0.12,
      }}
      lanternCount={2}
      giftedRelics={props.relics}
      debugPerf={props.debugPerf}
      debugFocus={props.debugFocus}
      debugFlip={props.debugFlip}
      spaceKind={'altar' as SpaceKind}
      hero={props.hero}
      styleId={(props.styleId ?? 's1_forest') as StyleId}
      renderAppearance={(props.renderAppearance ?? 'photoreal') as RenderAppearance}
      compatibilityMode={(props.compatibilityMode ?? 'universal') as CompatibilityMode}
      quality={props.quality}
      glbShellUri={props.glbShellUri}
      shellMode={props.shellMode}
      backdropPlate={props.backdropPlate}
      cameraPreset={props.cameraPreset}
      showcaseDof={props.showcaseDof}
      turntable={props.turntable}
      lightingGroups={props.lightingGroups}
      tierDisplay={props.tierDisplay}
      verificationTier={props.verificationTier}
      cosmeticLoadout={props.cosmeticLoadout}
      onHoverChange={props.onHoverChange}
      onInspect={props.onInspect}
      inspectOpen={props.inspectOpen}
      onToast={props.onToast}
      brightness={props.brightness}
    />
  );
}
