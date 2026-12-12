import { describe, expect, it } from 'vitest';
import {
  CARD_TIER_GGF_VALUE,
  VERIFICATION_BASE_PP,
  computeAstralTier,
  computeSpacePower,
} from './divinePower';
import type { NftCardData } from './types';

function makeCard(tier: NftCardData['tier']): NftCardData {
  return {
    id: `test-${tier}`,
    name: `Card ${tier}`,
    tier,
    foil: 'spectrum',
  };
}

describe('Divine Economy space power engine', () => {
  it('classifies all 5 Astral tiers accurately per Divine Economy v0.4', () => {
    expect(computeAstralTier(0)).toEqual({
      id: 'common',
      label: 'Common',
      astralPerHour: 0.1,
      nextThreshold: 100,
    });
    expect(computeAstralTier(100)).toEqual({
      id: 'uncommon',
      label: 'Uncommon',
      astralPerHour: 0.2,
      nextThreshold: 250,
    });
    expect(computeAstralTier(250)).toEqual({
      id: 'rare',
      label: 'Rare',
      astralPerHour: 0.4,
      nextThreshold: 500,
    });
    expect(computeAstralTier(500)).toEqual({
      id: 'epic',
      label: 'Epic',
      astralPerHour: 0.8,
      nextThreshold: 1000,
    });
    expect(computeAstralTier(1000)).toEqual({
      id: 'legendary',
      label: 'Legendary',
      astralPerHour: 2.5,
      nextThreshold: null,
    });
  });

  it('computes Prayer Power as base(verification) + 10% of GGF across all verification tiers', () => {
    expect(VERIFICATION_BASE_PP).toEqual({ wallet: 1, social: 3, world_id: 30 });
    const cards = [makeCard('rare'), makeCard('epic')]; // 100 + 200 = 300 GGF
    const socialRes = computeSpacePower({
      spaceKind: 'altar',
      offeringCountUpper: 3,
      offeringCountMid: 4,
      offeringCountFront: 5,
      shelfCards: [],
      pedestalCards: cards,
      decorCards: [],
      lanternCount: 2,
      equippedRelicCount: 0,
      verificationTier: 'social',
    });
    expect(socialRes.ggf).toBe(CARD_TIER_GGF_VALUE.rare + CARD_TIER_GGF_VALUE.epic);
    expect(socialRes.prayerPower).toBe(3 + 30);
    expect(socialRes.astralTier).toBe('rare');
    expect(socialRes.astralPerHour).toBe(0.4);

    const worldRes = computeSpacePower({
      spaceKind: 'altar',
      offeringCountUpper: 3,
      offeringCountMid: 4,
      offeringCountFront: 5,
      shelfCards: [],
      pedestalCards: cards,
      decorCards: [],
      lanternCount: 2,
      equippedRelicCount: 0,
      verificationTier: 'world_id',
    });
    expect(worldRes.prayerPower).toBe(30 + 30);
  });

  it('enforces the 20% Temple keeper booster cap on low-offering high-GGF scenarios', () => {
    const mythics = [makeCard('mythic'), makeCard('mythic')]; // 2400 GGF -> 15% = 360
    const res = computeSpacePower({
      spaceKind: 'temple',
      offeringCountUpper: 1,
      offeringCountMid: 1,
      offeringCountFront: 1, // 3 * 12 = 36 + 2*8 = 52 offeringPower -> 20% cap = 10
      shelfCards: [],
      pedestalCards: mythics,
      decorCards: [],
      lanternCount: 2,
      equippedRelicCount: 0,
      verificationTier: 'wallet',
    });
    const offeringPower = 3 * 12 + 2 * 8; // 52
    const expectedPp = 1 + Math.round(2400 * 0.1); // 241
    const expectedKeeperCap = Math.round(offeringPower * 0.2); // 10
    expect(res.primaryLabel).toBe('Temple Power (TP)');
    expect(res.primaryValue).toBe(offeringPower + expectedPp + expectedKeeperCap);
  });

  it('returns distinct Shrine Shine (SP) and Altar GGF primary labels', () => {
    const baseInput = {
      offeringCountUpper: 5,
      offeringCountMid: 6,
      offeringCountFront: 7,
      shelfCards: Array.from({ length: 14 }, () => makeCard('common')), // capped at 12 * 20 = 240
      pedestalCards: [makeCard('rare')], // +100
      decorCards: [makeCard('uncommon')], // +50
      lanternCount: 4,
      equippedRelicCount: 2, // +150 -> total GGF = 540
    };
    const shrineRes = computeSpacePower({ ...baseInput, spaceKind: 'shrine' });
    const altarRes = computeSpacePower({ ...baseInput, spaceKind: 'altar' });
    expect(shrineRes.primaryLabel).toBe('Shrine Shine (SP)');
    expect(shrineRes.tertiaryValueText).toBe('15 relics');
    expect(altarRes.primaryLabel).toBe('Grace Force (GGF)');
    expect(altarRes.primaryValue).toBe(540);
    expect(altarRes.tertiaryValueText).toBe('0.8 / hr');
  });
});

describe('offering weights', () => {
  const base = { spaceKind: 'temple' as const, offeringCountUpper: 2, offeringCountMid: 1, offeringCountFront: 0, shelfCards: [], pedestalCards: [], decorCards: [], lanternCount: 0, equippedRelicCount: 0 };
  it('keeps 12 per offering when no weights are given', () => {
    expect(computeSpacePower(base).secondaryValue).toBe(36);
  });
  it('uses the mean weight of each tier when given', () => {
    const m = computeSpacePower({ ...base, offeringWeights: { upper: 20, mid: 10, front: 99 } });
    expect(m.secondaryValue).toBe(50);
    expect(m.breakdown[0].value).toBe('+50 TP');
  });
});
