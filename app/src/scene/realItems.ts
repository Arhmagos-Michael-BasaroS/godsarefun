import { DEFAULT_INCENSE_ID, getOfferingCatalogItem } from './offerings';
import { createInitialRingBuffer, wrapIndex, type RingBufferState, type TierKey } from './ringBuffer';
import type { AltarRelicItem, CardTier, NftCardData, OfferingDesign, ShrineOffering, SpaceKind } from './types';

/** What the app knows to be real: given offerings and owned relics. */
export interface RealItems {
  offerings?: ShrineOffering[];
  relics?: AltarRelicItem[];
  /** Fill the empty places with showcase items (always marked as such). */
  fill: boolean;
}

/** The sculpted model for a design, or undefined for a plain candle. */
export function catalogIdFor(d: OfferingDesign): string | undefined {
  if (getOfferingCatalogItem(d.catalogId)) return d.catalogId;
  return d.kind === 'incense' ? DEFAULT_INCENSE_ID : undefined;
}

const TIER_BY_VALUE: Array<[number, CardTier]> = [[100, 'legendary'], [50, 'epic'], [20, 'rare'], [10, 'uncommon']];

export function cardFromRelic(r: AltarRelicItem): NftCardData {
  if (r.card) return r.card;
  const tier = TIER_BY_VALUE.find(([min]) => r.tierValue >= min)?.[1] ?? 'common';
  return { id: r.id, name: r.name, imageUri: r.imageUri, tier, foil: tier === 'common' ? 'none' : 'aureum', artStyle: 'photoreal' };
}

/** Kept candles and incense, and any relic with its own 3D model, stand on the altar steps; every other relic is a card. */
function isKeptOffering(r: AltarRelicItem): boolean {
  return !r.card && (r.slot === 'candle' || r.slot === 'incense' || (r.design !== undefined && catalogIdFor(r.design) !== undefined));
}

function designFromOffering(o: ShrineOffering): OfferingDesign {
  const item = getOfferingCatalogItem(catalogIdFor(o.design));
  return {
    heightM: item?.sizeM,
    tint: item?.tint,
    displayName: item?.name,
    powerWeight: item?.powerWeight,
    ...o.design,
    id: o.id,
    catalogId: item?.id,
    artStyle: o.design.artStyle ?? 'photoreal',
    giver: o.giver,
    litAtMs: o.litAtMs,
    lifetimeSec: o.lifetimeSec,
  };
}

function designFromRelic(r: AltarRelicItem): OfferingDesign {
  const design: OfferingDesign = r.design ?? { id: r.id, kind: r.slot === 'incense' ? 'incense' : 'candle', imageUri: r.imageUri };
  return { ...designFromOffering({ id: r.id, design, litAtMs: 0, lifetimeSec: 0 }), displayName: r.name, litAtMs: undefined, lifetimeSec: undefined };
}

const mark = <T extends object>(x: T): T & { showcase: true } => ({ ...x, showcase: true });

/** The scene's contents from real data: real things first, showcase items (if wanted) around them. */
export function buildRealRingBuffer(spaceKind: SpaceKind, real: RealItems): RingBufferState {
  const buf = createInitialRingBuffer(spaceKind);
  const relics = real.relics ?? [];
  const given = [...(real.offerings ?? [])].reverse().map(designFromOffering); // newest first
  const all = [...given, ...relics.filter(isKeptOffering).map(designFromRelic)];

  const share: Record<TierKey, OfferingDesign[]> = { front: all.slice(0, 7), mid: all.slice(7, 13), upper: all.slice(13) };
  for (const key of ['upper', 'mid', 'front'] as TierKey[]) {
    const tier = buf.tiers[key];
    tier.items = [...share[key], ...(real.fill ? tier.items.map(mark) : [])];
    tier.headPos = wrapIndex(-2, tier.items.length); // the first real one starts in view
  }

  const cards = relics.filter((r) => !isKeptOffering(r)).map(cardFromRelic);
  const [left, right, ...rest] = cards;
  const filler = (c: NftCardData | null) => (real.fill && c ? mark(c) : null);
  buf.pedestals = { pedestalLeft: left ?? filler(buf.pedestals.pedestalLeft), pedestalRight: right ?? filler(buf.pedestals.pedestalRight) };
  buf.decor = {
    centralIcon: filler(buf.decor.centralIcon),
    roofCrest: filler(buf.decor.roofCrest),
    bannerLeft: filler(buf.decor.bannerLeft),
    bannerRight: filler(buf.decor.bannerRight),
  };
  buf.shelfQueue = [...rest, ...(real.fill ? buf.shelfQueue.map(mark) : [])];
  buf.shelfSlots.forEach((slot, i) => {
    slot.itemIdx = i < buf.shelfQueue.length ? i : -1;
  });
  buf.shelfPtr = Math.min(buf.shelfSlots.length, buf.shelfQueue.length);
  return buf;
}
