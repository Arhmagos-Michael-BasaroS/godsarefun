import { describe, expect, it, vi } from 'vitest';
import type { AltarRelicItem } from '../scene/types';
import {
  computeAltarPowerSummary,
  computeInternalPowerUnits,
  fetchArenaSpaces,
  formatInternalPower,
  sortArenaSpaces,
  type ArenaSpaceEntry,
} from './arena';

const makeEntry = (overrides: Partial<ArenaSpaceEntry>): ArenaSpaceEntry => ({
  spaceId: '5vEQYBzGKSfbX475kZaun5LkDWEQKc49EKVXccNdfqxa',
  spacePda: 'L3sNuCmTbACj3oeEsnn8oh9HMaNXJmJQJjZ3kcYnr3Z',
  symbol: 'SING',
  name: 'Temple of the Singularity',
  kind: 'Temple',
  styleId: 's9_circuiticus',
  opened: true,
  internalPower: 0,
  tpCents: 0n,
  prayersTotal: 0n,
  burnedRaw: 0n,
  ...overrides,
});

describe('God Arena power math and rankings (Freeze v1.14)', () => {
  it('computes internal Power units and formats without currency symbols', () => {
    const units = computeInternalPowerUnits({ paidCentsTotal: 1250n, prayersTotal: 4n });
    expect(units).toBe(1290);

    const templeText = formatInternalPower(units, 'Temple');
    const shrineText = formatInternalPower(420, 'Shrine');
    expect(templeText).toBe('1,290 TP');
    expect(shrineText).toBe('420 SP');
    expect(templeText).not.toContain('$');
    expect(shrineText).not.toContain('$');
  });

  describe('prayers add at most 15 % of the sales, so a rank cannot be prayed up', () => {
    const power = (paidCentsTotal: bigint, prayersTotal: bigint) => computeInternalPowerUnits({ paidCentsTotal, prayersTotal });

    it('without sales there is no Power, however many prayers', () => {
      expect(power(0n, 0n)).toBe(0);
      expect(power(0n, 100_000n)).toBe(0);
    });

    it('a few sales and thousands of prayers: only 15 % is added', () => {
      expect(power(500n, 5_000n)).toBe(575);
      expect(power(100_000n, 1_000_000n)).toBe(115_000);
    });

    it('is exact at the edge, and rounds down', () => {
      expect(power(1_000n, 14n)).toBe(1_140); // 140 < 150
      expect(power(1_000n, 15n)).toBe(1_150); // 150 = 150
      expect(power(1_000n, 16n)).toBe(1_150); // 160 > 150
      expect(power(333n, 100n)).toBe(382); // 15 % = 49.95
    });

    it('spaces without sales stand in the order of their prayers, below every space with one', () => {
      const entry = (symbol: string, paid: bigint, prayersTotal: bigint) => makeEntry({ symbol, spaceId: symbol, prayersTotal, internalPower: power(paid, prayersTotal) });
      const board = sortArenaSpaces([entry('FEW', 0n, 2n), entry('MANY', 0n, 9_000n), entry('SOLD', 100n, 0n)], 'power', 'all');
      expect(board.map((e) => e.symbol)).toEqual(['SOLD', 'MANY', 'FEW']);
    });
  });

  it('sorts Power and Followers boards cleanly and filters Temple vs Shrine', () => {
    const entries: ArenaSpaceEntry[] = [
      makeEntry({ symbol: 'BONK', kind: 'Shrine', internalPower: 400, prayersTotal: 15n, burnedRaw: 100n }),
      makeEntry({ symbol: 'LIGHT', kind: 'Temple', internalPower: 900, prayersTotal: 5n, burnedRaw: 50n }),
      makeEntry({ symbol: 'WIF', kind: 'Shrine', internalPower: 400, prayersTotal: 20n, burnedRaw: 10n }),
      makeEntry({ symbol: 'VICTR', kind: 'Temple', internalPower: 900, prayersTotal: 5n, burnedRaw: 200n }),
    ];

    const byPower = sortArenaSpaces(entries, 'power', 'all');
    expect(byPower.map((e) => e.symbol)).toEqual(['VICTR', 'LIGHT', 'WIF', 'BONK']);

    const byFollowers = sortArenaSpaces(entries, 'followers', 'all');
    expect(byFollowers.map((e) => e.symbol)).toEqual(['WIF', 'BONK', 'VICTR', 'LIGHT']);

    const templesOnly = sortArenaSpaces(entries, 'power', 'temple');
    expect(templesOnly.map((e) => e.symbol)).toEqual(['VICTR', 'LIGHT']);

    const shrinesOnly = sortArenaSpaces(entries, 'followers', 'shrine');
    expect(shrinesOnly.map((e) => e.symbol)).toEqual(['WIF', 'BONK']);
  });

  it('falls back gracefully with liveRpc=false if devnet RPC throws', async () => {
    const failingConn = {
      getMultipleAccountsInfo: vi.fn().mockRejectedValue(new Error('429 Too Many Requests')),
    };
    const res = await fetchArenaSpaces(failingConn as never);
    expect(res.liveRpc).toBe(false);
    expect(res.entries.length).toBeGreaterThanOrEqual(17);
    expect(res.entries.every((e) => e.internalPower === 0)).toBe(true);
  });
});

describe('Altar Power summary (GGF, PP, Astral tier)', () => {
  const relic = (id: string, tierValue: number): AltarRelicItem => ({
    id,
    name: id,
    slot: 'relic',
    tierValue,
  });

  it('computes GGF, Prayer Power, and Astral tiers across empty and high-tier Altars', () => {
    const empty = computeAltarPowerSummary([], 'wallet');
    expect(empty).toMatchObject({
      ggf: 0,
      prayerPower: 1,
      astralPerHour: 0.1,
      astralTierId: 'common',
      nextAstralThreshold: 100,
      progressPct: 0,
    });

    const uncommon = computeAltarPowerSummary([relic('a', 120)], 'wallet');
    expect(uncommon.ggf).toBe(120);
    expect(uncommon.prayerPower).toBe(13);
    expect(uncommon.astralTierId).toBe('uncommon');
    expect(uncommon.astralPerHour).toBe(0.2);

    const legendary = computeAltarPowerSummary([relic('a', 600), relic('b', 450)], 'world_id');
    expect(legendary).toMatchObject({
      ggf: 1050,
      prayerPower: 135,
      astralPerHour: 2.5,
      astralTierId: 'legendary',
      nextAstralThreshold: null,
      progressPct: 100,
    });
  });
});
