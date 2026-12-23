import { PublicKey, type Connection } from '@solana/web3.js';
import { DEVNET_LIVE_SPACES, SHRINE_PROGRAM_ID } from '../config/shrine';
import { computeAstralTier, VERIFICATION_BASE_PP, type AstralTierId, type VerificationTier } from '../scene/divinePower';
import type { AltarRelicItem, StyleId } from '../scene/types';
import { decodeSpaceStateAccount, deriveSpacePda } from './shrineClient';
import { ownLook } from './spaceLook';

export type ArenaBoardKind = 'power' | 'followers';
export type ArenaFilter = 'all' | 'temple' | 'shrine';

export interface ArenaSpaceEntry {
  spaceId: string;
  spacePda: string;
  symbol: string;
  name: string;
  kind: 'Temple' | 'Shrine';
  tagline?: string;
  styleId: StyleId;
  opened: boolean;
  internalPower: number;
  tpCents: bigint;
  prayersTotal: bigint;
  burnedRaw: bigint;
}

export interface AltarPowerSummary {
  ggf: number;
  prayerPower: number;
  astralPerHour: number;
  astralTierId: AstralTierId;
  astralTierLabel: string;
  nextAstralThreshold: number | null;
  progressPct: number;
}

/** What prayers may add to a space's Power, in percent of its sales. Prayers cost almost nothing, so they can't buy a rank. */
const PRAYER_CAP_PERCENT = 15n;

/**
 * Freeze v1.14 internal Power score: primary offerings plus daily prayers (10 each, at most 15 % of the offerings),
 * strictly as internal Power units (never shown in dollars). It takes the sales, not the program's `tp_cents`: the
 * program has already added every prayer to that number, without a limit.
 */
export function computeInternalPowerUnits(space: { paidCentsTotal: bigint; prayersTotal: bigint }): number {
  const prayed = space.prayersTotal * 10n;
  const cap = (space.paidCentsTotal * PRAYER_CAP_PERCENT) / 100n;
  return Number(space.paidCentsTotal + (prayed < cap ? prayed : cap));
}

/** Formats Power using internal unit suffixes (TP / SP) with zero currency symbols. */
export function formatInternalPower(units: number, kind: 'Temple' | 'Shrine'): string {
  const clamped = Number.isFinite(units) ? Math.max(0, Math.round(units)) : 0;
  return `${clamped.toLocaleString('en-US')} ${kind === 'Temple' ? 'TP' : 'SP'}`;
}

function compareBigIntDesc(a: bigint, b: bigint): number {
  if (b > a) return 1;
  if (b < a) return -1;
  return 0;
}

export function sortArenaSpaces(
  entries: readonly ArenaSpaceEntry[],
  board: ArenaBoardKind,
  filter: ArenaFilter
): ArenaSpaceEntry[] {
  const filtered = entries.filter((entry) => {
    if (filter === 'temple') return entry.kind === 'Temple';
    if (filter === 'shrine') return entry.kind === 'Shrine';
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (board === 'power') {
      const powerDiff = b.internalPower - a.internalPower;
      if (powerDiff !== 0) return powerDiff;
      const prayersDiff = compareBigIntDesc(a.prayersTotal, b.prayersTotal);
      if (prayersDiff !== 0) return prayersDiff;
    } else {
      const prayersDiff = compareBigIntDesc(a.prayersTotal, b.prayersTotal);
      if (prayersDiff !== 0) return prayersDiff;
      const powerDiff = b.internalPower - a.internalPower;
      if (powerDiff !== 0) return powerDiff;
    }
    const burnDiff = compareBigIntDesc(a.burnedRaw, b.burnedRaw);
    if (burnDiff !== 0) return burnDiff;
    return a.symbol.localeCompare(b.symbol);
  });
}

function baselineArenaEntries(): { entries: ArenaSpaceEntry[]; pdas: PublicKey[] } {
  const entries: ArenaSpaceEntry[] = [];
  const pdas: PublicKey[] = [];
  for (const s of DEVNET_LIVE_SPACES) {
    const pda = deriveSpacePda(new PublicKey(s.spaceId));
    pdas.push(pda);
    entries.push({
      spaceId: s.spaceId,
      spacePda: s.spacePda,
      symbol: s.symbol,
      name: s.name,
      kind: s.kind,
      tagline: s.tagline,
      styleId: ownLook(s.spaceId).styleId,
      opened: false,
      internalPower: 0,
      tpCents: 0n,
      prayersTotal: 0n,
      burnedRaw: 0n,
    });
  }
  return { entries, pdas };
}

/** Reads all devnet Temples and Token Shrines in one batched RPC call. */
export async function fetchArenaSpaces(
  connection: Connection
): Promise<{ entries: ArenaSpaceEntry[]; liveRpc: boolean }> {
  const { entries, pdas } = baselineArenaEntries();
  try {
    const infos = await connection.getMultipleAccountsInfo(pdas, 'confirmed');
    const hydrated = entries.map((entry, idx) => {
      const info = infos[idx];
      if (!info || !info.owner.equals(SHRINE_PROGRAM_ID)) {
        return entry;
      }
      try {
        const decoded = decodeSpaceStateAccount(pdas[idx], info.data);
        return {
          ...entry,
          opened: decoded.opened,
          tpCents: decoded.tpCents,
          prayersTotal: decoded.prayersTotal,
          burnedRaw: decoded.burnedRaw,
          internalPower: computeInternalPowerUnits(decoded),
        };
      } catch {
        return entry;
      }
    });
    return { entries: hydrated, liveRpc: true };
  } catch {
    return { entries, liveRpc: false };
  }
}

const BAND_FLOORS: Record<AstralTierId, number> = {
  common: 0,
  uncommon: 100,
  rare: 250,
  epic: 500,
  legendary: 1000,
};

/** Summarizes an Altar's GGF, Prayer Power (PP), and Astral progression from its holdings. */
export function computeAltarPowerSummary(
  relics: readonly AltarRelicItem[],
  verificationTier: VerificationTier = 'wallet'
): AltarPowerSummary {
  // Nobody climbs by giving at a memorial: a keepsake counts nothing.
  const ggf = relics.filter((relic) => !relic.keepsake).reduce((sum, relic) => {
    const val = Number.isFinite(relic.tierValue) ? relic.tierValue : 20;
    return sum + Math.max(10, Math.round(val > 0 ? val : 20));
  }, 0);
  const basePp = VERIFICATION_BASE_PP[verificationTier];
  const prayerPower = Math.round(basePp + ggf * 0.1);
  const tier = computeAstralTier(ggf);
  const bandFloor = BAND_FLOORS[tier.id];
  const progressPct =
    tier.nextThreshold === null
      ? 100
      : Math.max(0, Math.min(100, Math.round(((ggf - bandFloor) / (tier.nextThreshold - bandFloor)) * 100)));

  return {
    ggf,
    prayerPower,
    astralPerHour: tier.astralPerHour,
    astralTierId: tier.id,
    astralTierLabel: tier.label,
    nextAstralThreshold: tier.nextThreshold,
    progressPct,
  };
}
