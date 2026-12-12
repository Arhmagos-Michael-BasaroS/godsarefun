import type { CardTier, NftCardData, SpaceKind } from './types';

export type AstralTierId = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export type VerificationTier = 'wallet' | 'social' | 'world_id';

export interface AstralTierInfo {
  id: AstralTierId;
  label: string;
  astralPerHour: number;
  nextThreshold: number | null;
}

export interface SpacePowerInput {
  spaceKind: SpaceKind;
  offeringCountUpper: number;
  offeringCountMid: number;
  offeringCountFront: number;
  shelfCards: NftCardData[];
  pedestalCards: NftCardData[];
  decorCards: NftCardData[];
  lanternCount: number;
  equippedRelicCount: number;
  verificationTier?: VerificationTier;
  customOfferingPowerBonus?: number;
  /** Mean power of one offering on each tier; 12 when not given. */
  offeringWeights?: { upper: number; mid: number; front: number };
}

export interface SpacePowerMetrics {
  spaceKind: SpaceKind;
  primaryLabel: string;
  primaryValue: number;
  secondaryLabel: string;
  secondaryValue: number;
  tertiaryLabel: string;
  tertiaryValueText: string;
  rankBadge: string;
  ggf: number;
  prayerPower: number;
  astralPerHour: number;
  astralTier: AstralTierId;
  astralTierLabel: string;
  nextAstralThreshold: number | null;
  caption: string;
  breakdown: Array<{ label: string; value: string }>;
}

/** Freeze v1.9 finding #9 verified-human Prayer Power weights. */
export const VERIFICATION_BASE_PP: Record<VerificationTier, number> = {
  wallet: 1,
  social: 3,
  world_id: 30,
};

/** God's Grace Force (GGF) contribution per installed relic card rarity tier. */
export const CARD_TIER_GGF_VALUE: Record<CardTier, number> = {
  common: 20,
  uncommon: 50,
  rare: 100,
  epic: 200,
  legendary: 400,
  sovereign: 650,
  cosmic: 900,
  mythic: 1200,
};

/** Computes the Altar's Astral accrual tier per Divine Economy v0.4 §19.2. */
export function computeAstralTier(ggf: number): AstralTierInfo {
  if (ggf < 100) {
    return { id: 'common', label: 'Common', astralPerHour: 0.1, nextThreshold: 100 };
  }
  if (ggf < 250) {
    return { id: 'uncommon', label: 'Uncommon', astralPerHour: 0.2, nextThreshold: 250 };
  }
  if (ggf < 500) {
    return { id: 'rare', label: 'Rare', astralPerHour: 0.4, nextThreshold: 500 };
  }
  if (ggf < 1000) {
    return { id: 'epic', label: 'Epic', astralPerHour: 0.8, nextThreshold: 1000 };
  }
  return { id: 'legendary', label: 'Legendary', astralPerHour: 2.5, nextThreshold: null };
}

/**
 * Evaluates Temple Power (TP), Shrine Shine (SP), or Altar Grace Force (GGF) + Prayer Power (PP)
 * and non-convertible Astral progression strictly matching Thoth's Divine Economy specification.
 */
export function computeSpacePower(input: SpacePowerInput): SpacePowerMetrics {
  const activeShelves = input.shelfCards.slice(0, 12);
  let relicGgf = 0;
  for (const card of activeShelves) relicGgf += CARD_TIER_GGF_VALUE[card.tier] ?? 20;
  for (const card of input.pedestalCards) relicGgf += CARD_TIER_GGF_VALUE[card.tier] ?? 20;
  for (const card of input.decorCards) relicGgf += CARD_TIER_GGF_VALUE[card.tier] ?? 20;
  relicGgf += Math.max(0, input.equippedRelicCount) * 75;

  const activeOfferings =
    Math.max(0, input.offeringCountUpper) +
    Math.max(0, input.offeringCountMid) +
    Math.max(0, input.offeringCountFront);
  const customBonus = Math.max(0, input.customOfferingPowerBonus ?? 0);
  const lanterns = Math.max(0, input.lanternCount);
  const w = input.offeringWeights ?? { upper: 12, mid: 12, front: 12 };
  const litPower = Math.round(
    Math.max(0, input.offeringCountUpper) * w.upper +
      Math.max(0, input.offeringCountMid) * w.mid +
      Math.max(0, input.offeringCountFront) * w.front,
  );
  const offeringPower = litPower + lanterns * 8 + customBonus;

  const vTier: VerificationTier = input.verificationTier ?? 'social';
  const basePp = VERIFICATION_BASE_PP[vTier];
  const ggfShare = Math.round(relicGgf * 0.1);
  const prayerPower = Math.round(basePp + relicGgf * 0.1);
  const astralInfo = computeAstralTier(relicGgf);

  if (input.spaceKind === 'temple') {
    const keeperBoost = Math.min(Math.round(relicGgf * 0.15), Math.round(offeringPower * 0.2));
    const totalTp = offeringPower + prayerPower + keeperBoost;
    const rankBadge =
      totalTp >= 1500 ? 'Sovereign Sanctum' : totalTp >= 800 ? 'Radiant Temple' : 'Awakened Temple';
    return {
      spaceKind: 'temple',
      primaryLabel: 'Temple Power (TP)',
      primaryValue: totalTp,
      secondaryLabel: '30d Live Devotion',
      secondaryValue: offeringPower,
      tertiaryLabel: 'Active Offerings',
      tertiaryValueText: `${activeOfferings} lit`,
      rankBadge,
      ggf: relicGgf,
      prayerPower,
      astralPerHour: astralInfo.astralPerHour,
      astralTier: astralInfo.id,
      astralTierLabel: astralInfo.label,
      nextAstralThreshold: astralInfo.nextThreshold,
      caption: 'Devotion + Prayer Power + Keeper Boost (capped at 20%)',
      breakdown: [
        { label: 'Live Offerings (${n})'.replace('${n}', String(activeOfferings)), value: `+${litPower} TP` },
        { label: 'Daily Lanterns', value: `+${lanterns * 8} TP` },
        { label: 'Custom Consecrations', value: `+${customBonus} TP` },
        { label: 'Prayer Power (PP)', value: `+${prayerPower} TP` },
        { label: 'Keeper Boost (<=20% cap)', value: `+${keeperBoost} TP` },
      ],
    };
  }

  if (input.spaceKind === 'shrine') {
    const shrineShine = offeringPower + lanterns * 15 + relicGgf;
    const relicCount = input.pedestalCards.length + input.shelfCards.length;
    const rankBadge =
      shrineShine >= 2200 ? 'Beacon Ascendant' : shrineShine >= 1000 ? 'Luminous Shrine' : 'Active Shrine';
    return {
      spaceKind: 'shrine',
      primaryLabel: 'Shrine Shine (SP)',
      primaryValue: shrineShine,
      secondaryLabel: 'Daily Lanterns',
      secondaryValue: lanterns,
      tertiaryLabel: 'Gifted Relics',
      tertiaryValueText: `${relicCount} relics`,
      rankBadge,
      ggf: relicGgf,
      prayerPower,
      astralPerHour: astralInfo.astralPerHour,
      astralTier: astralInfo.id,
      astralTierLabel: astralInfo.label,
      nextAstralThreshold: astralInfo.nextThreshold,
      caption: 'Subject receives Astral (spiritual, non-monetary)',
      breakdown: [
        { label: 'Offering Devotion', value: `+${offeringPower} SP` },
        { label: 'Lantern Luminance', value: `+${lanterns * 15} SP` },
        { label: 'Gifted Relics GGF', value: `+${relicGgf} SP` },
        { label: 'Follower Prayer Power', value: `${prayerPower} PP` },
        { label: 'Altar Astral Progression', value: `${astralInfo.astralPerHour.toFixed(1)} / hr` },
      ],
    };
  }

  return {
    spaceKind: 'altar',
    primaryLabel: 'Grace Force (GGF)',
    primaryValue: relicGgf,
    secondaryLabel: 'Prayer Power (PP)',
    secondaryValue: prayerPower,
    tertiaryLabel: 'Astral Accrual',
    tertiaryValueText: `${astralInfo.astralPerHour.toFixed(1)} / hr`,
    rankBadge: `${astralInfo.label} Altar`,
    ggf: relicGgf,
    prayerPower,
    astralPerHour: astralInfo.astralPerHour,
    astralTier: astralInfo.id,
    astralTierLabel: astralInfo.label,
    nextAstralThreshold: astralInfo.nextThreshold,
    caption: 'Non-convertible progression from installed Altar relics',
    breakdown: [
      { label: `Base PP (${vTier === 'world_id' ? 'World ID' : vTier === 'social' ? 'Social' : 'Wallet'})`, value: `+${basePp} PP` },
      { label: '10% of GGF into PP', value: `+${ggfShare} PP` },
      { label: 'Equipped Space Relics', value: `+${Math.max(0, input.equippedRelicCount) * 75} GGF` },
      { label: 'Live Desk Offerings', value: `${activeOfferings} lit (+${offeringPower} Devotion)` },
      {
        label: 'Next Astral Tier',
        value: astralInfo.nextThreshold !== null ? `${astralInfo.nextThreshold} GGF` : 'Legendary Max',
      },
    ],
  };
}
