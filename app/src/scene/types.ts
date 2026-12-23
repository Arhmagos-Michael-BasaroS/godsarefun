/**
 * C2 Drop-In Contract: extends C1's ShrineScene & AltarScene contracts strictly additively
 * so existing F2 / I1 callers compile unchanged while unlocking WebGPU spaces, 5 styles,
 * 6 Render Appearances, compatibility rules, and Phase 3 Blender .glb shells.
 */

import type { CosmeticLoadout } from './cosmetics';
import type { HeroChoice } from './hero';
import type { VerificationTier } from './divinePower';
import type { LightingGroupsConfig } from './lightingGroups';
import type { TierDisplayConfig } from './ringBuffer';

export interface SkyWeather {
  /** Normalized 24h momentum in [-1, 1] derived from Coingecko OHLCV. */
  momentum: number;
  /** Normalized pool depth in [0, 1] driving aura radius and glow. */
  liquidityDepth: number;
  /** High-level sky mood palette selector. */
  mood: 'calm' | 'aurora' | 'ember' | 'storm';
  /** C1: normalized restlessness in [0, 1] (stdev of candle-to-candle changes): cloud speed, wind, lightning. */
  turbulence?: number;
  /** C1: the far ridge = the shape of the recent closes, normalized to [0, 1], oldest -> newest. */
  ridge?: number[];
}

export type EffectSpec = string;

export type SpaceKind = 'temple' | 'shrine' | 'altar';
export type StyleId =
  | 's1_forest'
  | 's2_ivory'
  | 's3_obsidian'
  | 's4_crimson'
  | 's5_lagoon'
  | 's6_cyber_violet'
  | 's7_cyber_blue'
  | 's8_cogforge'
  | 's9_circuiticus'
  | 's10_voxel'
  | 's11_liberty';
export type RenderAppearance =
  | 'photoreal'
  | 'anime'
  | 'pixel_hd2d'
  | 'illustrated_25d'
  | 'universal_arcane'
  | 'universal_museum';
export type NftArtStyle = 'photoreal' | 'anime' | 'pixel' | 'illustrated_25d';
export type CompatibilityMode = 'strict' | 'frame_fallback' | 'universal';
export type QualityTier = 'ultra' | 'balanced' | 'lite';
export type BackdropPlateId = 'auto' | 'bg1' | 'bg2' | 'bg3' | 'bg4' | 'bg5' | 'bg6' | 'bg7' | 'bg8' | 'bg9' | 'bg10' | 'bg11' | 'sky_only';
export type ShellMode = 'blender' | 'procedural' | 'custom';
export type CameraPresetId = 'hero' | 'vista' | 'offerings' | 'gallery';

export interface OfferingDesign {
  id: string;
  kind: 'candle' | 'incense' | 'food' | 'flower' | 'relic';
  /** C2 Step 14: the sculpted model in OFFERING_CATALOG (offerings.ts). */
  catalogId?: string;
  displayName?: string;
  thumbUri?: string;
  powerWeight?: number;
  /** C2: who gave it, when it was lit and how long it burns (real offerings only). */
  giver?: string;
  litAtMs?: number;
  lifetimeSec?: number;
  /** C2: a filler, not something anyone gave or owns. */
  showcase?: boolean;
  imageUri?: string;
  depthUri?: string;
  glbUri?: string;
  anchor?: [number, number];
  effect?: EffectSpec;
  heightM?: number;
  tint?: string;
  /** C2: art medium of the offering asset for style-compatibility filtering/framing. */
  artStyle?: NftArtStyle;
}

export interface ShrineOffering {
  id: string;
  design: OfferingDesign;
  giver?: string;
  litAtMs: number;
  lifetimeSec: number;
}

export type CardTier =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'sovereign'
  | 'cosmic'
  | 'mythic';

export type FoilPreset = 'none' | 'spectrum' | 'stellar' | 'aureum' | 'radiant' | 'crosshatch';

export interface NftCardData {
  id: string;
  name: string;
  imageUri?: string;
  plateUri?: string;
  glyphUri?: string;
  foilUri?: string;
  tier: CardTier;
  foil: FoilPreset;
  lore?: string;
  /** C2: native rendering medium of this NFT artwork. */
  artStyle?: NftArtStyle;
  /** C2: keeper / collector handle (privacy-filtered upstream). */
  ownerHandle?: string;
  /** C2: optional collection batch label for tooltip. */
  collection?: string;
  /** C2: a filler, not something anyone gave or owns. */
  showcase?: boolean;
}

export interface AltarRelicItem {
  id: string;
  name: string;
  slot: 'candle' | 'talisman' | 'incense' | 'statue' | 'furniture' | 'cloth' | 'relic';
  tierValue: number;
  /** A memorial's keepsake, with the words that stand under it. It never counts for Power. */
  keepsake?: string;
  imageUri?: string;
  design?: OfferingDesign;
  relicType?: 'talisman' | 'artifact' | 'blessing_scroll';
  card?: NftCardData;
}

export interface ShrineSceneProps {
  mint: string;
  symbol: string;
  weather: SkyWeather;
  lanternCount: number;
  activeEmbers?: number;
  emblemUri?: string;
  offerings?: ShrineOffering[];
  giftedRelics?: AltarRelicItem[];
  /** C2: fill empty places with showcase items, marked as such (default true). Only used with real data. */
  showcaseFill?: boolean;
  nowMs?: number;
  debugPerf?: boolean;
  debugFocus?: string;
  debugFlip?: boolean;
  /** C2 additions (all optional) */
  spaceKind?: SpaceKind;
  styleId?: StyleId;
  renderAppearance?: RenderAppearance;
  compatibilityMode?: CompatibilityMode;
  /** 'auto' (the default) starts at Medium and follows the machine's real speed. */
  quality?: QualityTier | 'auto';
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
}

export interface AltarSceneProps {
  wallet: string;
  relics: AltarRelicItem[];
  /** What stands in the centre (a showcase Altar's medallion); none shows the Altar's name. */
  hero?: HeroChoice;
  accentMood?: SkyWeather['mood'];
  debugPerf?: boolean;
  debugFocus?: string;
  debugFlip?: boolean;
  /** C2 additions (all optional) */
  styleId?: StyleId;
  renderAppearance?: RenderAppearance;
  compatibilityMode?: CompatibilityMode;
  /** 'auto' (the default) starts at Medium and follows the machine's real speed. */
  quality?: QualityTier | 'auto';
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
}
