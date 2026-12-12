import { describe, expect, it } from 'vitest';
import type { LivePoolShrine } from '../types/api';
import { selectStormyShrines, STORMY_MAX } from './stormy';

const shrine = (symbol: string, change24hPct: number | null, mood: LivePoolShrine['mood']): LivePoolShrine => ({
  mint: `${symbol}MintAddress1111111111111111111111111`.slice(0, 44),
  poolAddress: `${symbol}Pool`,
  symbol,
  name: symbol,
  poolName: `${symbol} / SOL`,
  liquidityUsd: 100_000,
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

  it('an empty or quiet feed gives an empty row (the page then shows "Clear skies")', () => {
    expect(selectStormyShrines([])).toEqual([]);
  });
});
