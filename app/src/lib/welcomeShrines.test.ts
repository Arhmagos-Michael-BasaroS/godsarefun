import { describe, expect, it } from 'vitest';
import { selectWelcomeNewShrines } from './welcomeShrines';

describe('selectWelcomeNewShrines (Freeze v1.15)', () => {
  it('excludes Quiet List ($PUNCH) and world-faith/celebrity tokens while annotating safe new pools', () => {
    const sample = [
      { mint: 'MintPunch', symbol: 'PUNCH', name: 'Punch', liquidityUsd: 50000 },
      { mint: 'MintTrump', symbol: 'TRUMP', name: 'Trump', liquidityUsd: 90000 },
      { mint: 'MintGood1', symbol: 'CATV', name: 'Cat Vigil', liquidityUsd: 24000 },
      { mint: 'MintGood2', symbol: 'MOONX', name: 'Starship Owl', liquidityUsd: 18000 },
      { mint: 'MintGood3', symbol: 'CEDAR', name: 'Cedar Token', liquidityUsd: 12000 },
    ];

    const welcomed = selectWelcomeNewShrines(sample, 2);
    expect(welcomed.map((w) => w.shrine.symbol)).toEqual(['CATV', 'MOONX']);
    expect(welcomed[0].welcomeBadge).toContain('Read Omens First');
  });
});
