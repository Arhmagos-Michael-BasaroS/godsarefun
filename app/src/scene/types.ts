/**
 * C1 Drop-In Contract shared with Cuserob (Visual Design Team).
 * F2 and I1 drive both scenes solely through these props so C1 3D upgrades
 * drop cleanly into `ShrineScene.tsx` and `AltarScene.tsx`.
 */

export interface SkyWeather {
  /** Normalized 24h momentum in [-1, 1] derived from Coingecko OHLCV. */
  momentum: number;
  /** Normalized pool depth in [0, 1] driving aura radius and glow. */
  liquidityDepth: number;
  /** High-level sky mood palette selector. */
  mood: 'calm' | 'aurora' | 'ember' | 'storm';
  /** C1: normalized restlessness in [0, 1] (stdev of candle log-changes): cloud speed, wind, lightning. */
  turbulence?: number;
  /** C1: far ridge silhouette from recent closes, normalized to [0, 1], oldest to newest. */
  ridge?: number[];
}

/**
 * C1: engine effect preset id, e.g. 'flame.gold', 'smoke.sandalwood', 'sparkle.gold+halo'.
 */
export type EffectSpec = string;

/** C1: offering design (candle / incense art). */
export interface OfferingDesign {
  id: string;
  kind: 'candle' | 'incense';
  imageUri?: string;
  depthUri?: string;
  glbUri?: string;
  anchor?: [number, number];
  effect?: EffectSpec;
  heightM?: number;
  tint?: string;
}

/** C1: offering Offered at a Shrine (burns for its lifetime, then stays as an ember). */
export interface ShrineOffering {
  id: string;
  design: OfferingDesign;
  giver?: string;
  litAtMs: number;
  lifetimeSec: number;
}

export interface ShrineSceneProps {
  /** Token mint address (or space id). */
  mint: string;
  /** Display symbol / title shown in overlay or canvas signage. */
  symbol: string;
  /** Market-driven sky and aura parameters from Coingecko OHLCV + pools. */
  weather: SkyWeather;
  /** Number of vigil lanterns lit by daily prayers (0..30 visual cap). */
  lanternCount: number;
  /** Optional interactive slot highlighting or pulse when an offering is active. */
  activeEmbers?: number;
  /** C1: token logo image URL. */
  emblemUri?: string;
  /** C1: offerings Offered at this Shrine (newest last). */
  offerings?: ShrineOffering[];
  /** C1: relics gifted to this Shrine. */
  giftedRelics?: AltarRelicItem[];
  /** C1: "now" override in ms for deterministic screenshots / tests. */
  nowMs?: number;
  /** C1 (dev only): show fps / draw calls / triangles HUD. */
  debugPerf?: boolean;
  /** C1 (dev only): start with this card focused up close. */
  debugFocus?: string;
  /** C1 (dev only): show the back side of the focused card. */
  debugFlip?: boolean;
}

/** C1: the aTalisman-M tier ladder. */
export type CardTier =
  | 'common'
  | 'uncommon'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'sovereign'
  | 'cosmic'
  | 'mythic';

/** C1: holofoil shader preset family. */
export type FoilPreset = 'none' | 'spectrum' | 'stellar' | 'aureum' | 'radiant' | 'crosshatch';

/**
 * C1: an NFT rendered as an aTalisman-M style card in Shrine wall ledges or on My Altar easels.
 */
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
}

export interface AltarRelicItem {
  id: string;
  name: string;
  slot: 'candle' | 'talisman' | 'incense' | 'statue' | 'furniture' | 'cloth' | 'relic';
  /** GGF tier value captured at mint. */
  tierValue: number;
  imageUri?: string;
  /** C1: kept offerings carry their design and stand unlit on My Altar. */
  design?: OfferingDesign;
  /** C1: relic sub-type for placeholder styling when no image is present. */
  relicType?: 'talisman' | 'artifact' | 'blessing_scroll';
  /** C1: display this NFT as an interactive aTalisman-M style card (takes precedence over placeholders). */
  card?: NftCardData;
}

export interface AltarSceneProps {
  /** Worshipper wallet address (or 'demo'). */
  wallet: string;
  /** Relics currently held on My Altar (rendered from wallet Core NFTs). */
  relics: AltarRelicItem[];
  /** Optional ambient mood accent. */
  accentMood?: SkyWeather['mood'];
  /** C1 (dev only): show fps / draw calls / triangles HUD. */
  debugPerf?: boolean;
  /** C1 (dev only): start with this card focused up close. */
  debugFocus?: string;
  /** C1 (dev only): show the back side of the focused card. */
  debugFlip?: boolean;
}
