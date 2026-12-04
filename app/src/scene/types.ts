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
}

export interface AltarRelicItem {
  id: string;
  name: string;
  slot: 'candle' | 'talisman' | 'incense' | 'statue' | 'furniture' | 'cloth' | 'relic';
  /** GGF tier value captured at mint. */
  tierValue: number;
  imageUri?: string;
}

export interface AltarSceneProps {
  /** Worshipper wallet address (or 'demo'). */
  wallet: string;
  /** Relics currently held on My Altar (rendered from wallet Core NFTs). */
  relics: AltarRelicItem[];
  /** Optional ambient mood accent. */
  accentMood?: SkyWeather['mood'];
}
