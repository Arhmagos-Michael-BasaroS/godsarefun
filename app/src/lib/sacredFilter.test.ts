import { describe, expect, it } from 'vitest';
import {
  filterDiscoverableShrines,
  isExcludedFromHeroDiscovery,
} from './sacredFilter';

describe('Sacred & celebrity hero discovery filter (F2-c)', () => {
  it('excludes world-faith figures, deities, and living celebrities', () => {
    const blocked = [
      { symbol: '$Jesus', name: 'So Did Jesus', poolName: 'Jesus / SOL' },
      { symbol: 'BABYJESUS', name: 'BabyJesus', poolName: 'BABYJESUS / SOL' },
      { symbol: 'ALLAH', name: 'Peace Token', poolName: 'ALLAH / SOL' },
      { symbol: 'ZEN', name: 'Golden Buddha', poolName: 'ZEN / USDC' },
      { symbol: 'TRUMP2028', name: 'Maga Coin', poolName: 'TRUMP2028 / SOL' },
      { symbol: 'MARS', name: 'Elon Musk Mars', poolName: 'MARS / SOL' },
      { symbol: 'SWIFTIE', name: 'Taylor Swift Club', poolName: 'SWIFTIE / SOL' },
      { symbol: 'VTLK', name: 'Vitalik Cat', poolName: 'VTLK / SOL' },
      { symbol: 'YE', name: 'Ye West Coin', poolName: 'YE / SOL' },
    ];

    for (const candidate of blocked) {
      expect(isExcludedFromHeroDiscovery(candidate), JSON.stringify(candidate)).toBe(true);
    }
  });

  it('keeps ordinary long-tail Solana tokens intact', () => {
    const allowed = [
      { symbol: 'BONK', name: 'Bonk', poolName: 'BONK / SOL' },
      { symbol: 'WIF', name: 'dogwifhat', poolName: 'WIF / USDC' },
      { symbol: 'JUP', name: 'Jupiter', poolName: 'JUP / SOL' },
      { symbol: 'POPCAT', name: 'Popcat', poolName: 'POPCAT / SOL' },
      { symbol: 'SMOKE', name: 'SMOKE Temple', poolName: 'SMOKE / SOL' },
      { symbol: 'USDC', name: 'USD Coin', poolName: 'USDC / SOL' },
      { symbol: 'DOGE', name: 'Dogecoin', poolName: 'DOGE / SOL' },
    ];

    for (const candidate of allowed) {
      expect(isExcludedFromHeroDiscovery(candidate), JSON.stringify(candidate)).toBe(false);
    }

    const mixed = [{ symbol: '$Jesus', name: 'So Did Jesus' }, ...allowed];
    expect(filterDiscoverableShrines(mixed)).toEqual(allowed);
  });
});
