import type { LivePoolShrine } from '../types/api';

/** At most this many cards in the "Stormy skies" row. */
export const STORMY_MAX = 3;
/** Arhmagos's floor (12-12): only established tokens get a kind word, never a tiny rug-prone one. */
export const STORMY_MIN_CAP_USD = 1_000_000; // market cap, or FDV when the market cap is missing
export const STORMY_MIN_LIQUIDITY_USD = 50_000; // the pool's own liquidity

/**
 * The "Stormy skies" row (copy: Mnemosyne, M1 Stormy Shrines v1.0, 2026-12-12): Trending Pools only (never New
 * Pools: a falling new pool is often a rug), already passed through `filterDiscoverableShrines`, keeping the
 * restless skies (Coingecko 24h change ≤ −5 %, the app's `ember` mood) of established tokens (market cap, or FDV
 * when missing, ≥ $1M and pool liquidity ≥ $50k), the hardest day first, at most 3.
 */
/**
 * The candidates: the trending feed plus the devnet Shrine tokens (BONK, WIF, JUP: established, never rugs, and
 * they carry real lantern counts). One entry per mint; the trending entry wins. Never New Pools.
 */
export function mergeStormySources(
  trending: readonly LivePoolShrine[],
  showcase: readonly LivePoolShrine[]
): LivePoolShrine[] {
  const seen = new Set(trending.map((s) => s.mint));
  return [...trending, ...showcase.filter((s) => !seen.has(s.mint))];
}

export function selectStormyShrines(trending: readonly LivePoolShrine[]): LivePoolShrine[] {
  return trending
    .filter((s) => s.mood === 'ember' && typeof s.change24hPct === 'number')
    .filter((s) => (s.marketCapUsd ?? s.fdvUsd ?? 0) >= STORMY_MIN_CAP_USD)
    .filter((s) => (s.liquidityUsd ?? 0) >= STORMY_MIN_LIQUIDITY_USD)
    .sort((a, b) => (a.change24hPct ?? 0) - (b.change24hPct ?? 0))
    .slice(0, STORMY_MAX);
}
