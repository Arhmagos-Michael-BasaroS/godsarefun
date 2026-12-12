import type { LivePoolShrine } from '../types/api';

/** At most this many cards in the "Stormy skies" row. */
export const STORMY_MAX = 3;

/**
 * The "Stormy skies" row (copy: Mnemosyne, M1 Stormy Shrines v1.0, 2026-12-12): Trending Pools only (never New
 * Pools: a falling new pool is often a rug), already passed through `filterDiscoverableShrines`, keeping the
 * restless skies (Coingecko 24h change ≤ −5 %, the app's `ember` mood), the hardest day first, at most 3.
 */
export function selectStormyShrines(trending: readonly LivePoolShrine[]): LivePoolShrine[] {
  return trending
    .filter((s) => s.mood === 'ember' && typeof s.change24hPct === 'number')
    .sort((a, b) => (a.change24hPct ?? 0) - (b.change24hPct ?? 0))
    .slice(0, STORMY_MAX);
}
