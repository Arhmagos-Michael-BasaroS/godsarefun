import { describe, expect, it } from 'vitest';
import type { LivePoolShrine } from '../types/api';
import { mergeStormySources, selectStormyShrines, STORMY_MAX, STORMY_MIN_CAP_USD, STORMY_MIN_LIQUIDITY_USD } from './stormy';

const shrine = (
  symbol: string,
  change24hPct: number | null,
  mood: LivePoolShrine['mood'],
  size: { marketCapUsd?: number | null; fdvUsd?: number | null; liquidityUsd?: number | null } = {}
): LivePoolShrine => ({
  mint: `${symbol}MintAddress1111111111111111111111111`.slice(0, 44),
  poolAddress: `${symbol}Pool`,
  symbol,
  name: symbol,
  poolName: `${symbol} / SOL`,
  liquidityUsd: size.liquidityUsd === undefined ? 100_000 : size.liquidityUsd,
  marketCapUsd: size.marketCapUsd === undefined ? 5_000_000 : size.marketCapUsd,
  fdvUsd: size.fdvUsd === undefined ? 5_000_000 : size.fdvUsd,
  volume24hUsd: 50_000,
  change24hPct,
  createdAtIso: null,
  mood,
});

describe('Stormy skies: which trending Shrines (Mnemosyne copy v1.0)', () => {
  it('keeps only restless skies (24h ≤ −5 %, mood "ember"), the hardest day first, at most 3', () => {
    const picked = selectStormyShrines([
      shrine('CALM', 1, 'calm'),
      shrine('DIP', -6, 'ember'),
      shrine('UP', 12, 'aurora'),
      shrine('DEEP', -31, 'ember'),
      shrine('MID', -12, 'ember'),
      shrine('LOW', -9, 'ember'),
    ]);
    expect(picked.map((s) => s.symbol)).toEqual(['DEEP', 'MID', 'LOW']);
    expect(STORMY_MAX).toBe(3);
  });

  it('a volatile sky ("storm") that is not falling is not a stormy Shrine; an unknown change never is', () => {
    expect(selectStormyShrines([shrine('VOL', 2, 'storm'), shrine('NA', null, 'calm')])).toEqual([]);
  });

  it("Arhmagos's floor: market cap ≥ $1M (FDV when the market cap is missing) and pool liquidity ≥ $50k", () => {
    const picked = selectStormyShrines([
      shrine('BIG', -20, 'ember'),
      shrine('TINY', -40, 'ember', { marketCapUsd: 45_000, fdvUsd: 45_000 }),
      shrine('FDVONLY', -15, 'ember', { marketCapUsd: null, fdvUsd: 2_000_000 }),
      shrine('NOCAP', -30, 'ember', { marketCapUsd: null, fdvUsd: null }),
      shrine('SHALLOW', -25, 'ember', { liquidityUsd: 16_000 }),
      shrine('EDGE', -10, 'ember', { marketCapUsd: 1_000_000, liquidityUsd: 50_000 }),
    ]);
    expect(picked.map((s) => s.symbol)).toEqual(['BIG', 'FDVONLY', 'EDGE']);
    expect(STORMY_MIN_CAP_USD).toBe(1_000_000);
    expect(STORMY_MIN_LIQUIDITY_USD).toBe(50_000);
  });

  it('an empty or quiet feed gives an empty row (the page then shows "Clear skies")', () => {
    expect(selectStormyShrines([])).toEqual([]);
  });
});

describe('two sources: trending + the devnet Shrine tokens (Thoth, 12-12)', () => {
  it('merges without duplicates (the trending entry wins), then the same rules pick the row', () => {
    const trending = [shrine('AAA', -8, 'ember'), shrine('BONK', -6, 'ember', { liquidityUsd: 900_000 })];
    const showcase = [shrine('BONK', -6, 'ember', { liquidityUsd: 111 }), shrine('WIF', -12, 'ember')];
    const merged = mergeStormySources(trending, showcase);
    expect(merged.map((s) => s.symbol)).toEqual(['AAA', 'BONK', 'WIF']);
    expect(merged.find((s) => s.symbol === 'BONK')?.liquidityUsd).toBe(900_000);
    expect(selectStormyShrines(merged).map((s) => s.symbol)).toEqual(['WIF', 'AAA', 'BONK']);
  });
});
