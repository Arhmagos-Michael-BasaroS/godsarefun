import { Connection, PublicKey } from '@solana/web3.js';
import { DEVNET_LIVE_SPACES, SHRINE_PROGRAM_ID, type DevnetLiveSpace } from '../config/shrine';
import { COSMETIC_CATALOG, type CosmeticItem, type PropSlotId } from '../scene/cosmetics';
import { OFFERING_CATALOG, type OfferingCatalogItem } from '../scene/offerings';
import type { NftCardData } from '../scene/types';
import { cardFromMetadata, fetchCoreJsonMetadata, isDirectImageUri, normalizeAssetUri } from './cardMetadata';
import { isExcludedFromHeroDiscovery, isQuietListedToken } from './sacredFilter';
import { tryOnHref } from './tryOn';
import {
  decodeConfigAccount,
  decodeItemAccount,
  decodeSpaceStateAccount,
  deriveConfigPda,
  deriveItemPda,
  deriveSpacePda,
  itemIdsToScan,
  visibleShopItems,
  type DecodedConfig,
  type DecodedItem,
  type DecodedSpaceState,
} from './shrineClient';

export type ArtistTierId = 'initiate' | 'adept' | 'master' | 'archon';
export type SpaceOwnerStageId = 'unclaimed' | 'claimed' | 'partner' | 'sovereign';

export interface CrafterProfile {
  name: string;
  discipline: string;
  intention: string;
}

export interface LiveOnChainListingRef {
  config: DecodedConfig;
  space: DecodedSpaceState;
  spaceMeta: DevnetLiveSpace;
  item: DecodedItem;
}

export type ShopCategory = 'offering' | 'relic' | 'decor' | 'key';

export interface ShopItem {
  id: string;
  title: string;
  category: ShopCategory;
  summary: string;
  /** The item's own picture. Missing = show the neutral "no picture" tile, never another item's picture. */
  pictureUri?: string;
  /** The metadata file that names the picture is still on its way: neither a picture nor "no picture" yet. */
  picturePending?: boolean;
  glbUri?: string;
  /** A flat picture with a transparent outline, shown on the stage as a solid plate. */
  plateUri?: string;
  /** Shown here, sold on another site. This shop never takes a payment for it. */
  soldElsewhere?: { label: string; href: string };
  /** What it costs on-chain. `null` = not listed, so there is no cost to show and nothing to buy. */
  usdCents: number | null;
  /** Our own idea of a fair cost for a studio work, for the day it is listed. Never shown to visitors. */
  suggestedUsdCents?: number;
  powerWeight: number;
  lifetimeLabel: string;
  tint: string;
  decorSlot?: PropSlotId;
  /** The same piece for the stage, about ten times finer than the rooms' model. */
  richUri?: string;
  /** Relics and decorations: the demo Altar with this piece in its place. */
  tryOnHref?: string;
  crafter: CrafterProfile;
  isLiveOnChain: boolean;
  /** On-chain items have no 3D model: the stage shows them as the card they become on an Altar. */
  card?: NftCardData;
  liveListing?: LiveOnChainListingRef;
  liveVariants?: LiveOnChainListingRef[];
}

export interface ShopFilter {
  query: string;
  /** Only items that cost this much or less. `null` = any cost, and works that are not listed yet. */
  maxCents: number | null;
}

export const SHOP_COST_CHOICES: ReadonlyArray<{ label: string; maxCents: number | null }> = [
  { label: 'Any cost', maxCents: null },
  { label: 'Up to $1', maxCents: 100 },
  { label: 'Up to $3', maxCents: 300 },
  { label: 'Up to $5', maxCents: 500 },
];

export const NOT_LISTED_LABEL = 'Preview · not listed yet';

/** The one place that says what an item costs. */
export function shopCostLabel(item: Pick<ShopItem, 'usdCents' | 'soldElsewhere'>): string {
  if (item.soldElsewhere) return item.soldElsewhere.label;
  if (item.usdCents === null) return NOT_LISTED_LABEL;
  return item.usdCents === 0 ? 'Free' : `$${(item.usdCents / 100).toFixed(2)} USD`;
}

export interface ArtistSplitPreview {
  usdCents: number;
  artistTier: ArtistTierId;
  artistTierLabel: string;
  artistRateOnRemainder: number;
  ownerStage: SpaceOwnerStageId;
  ownerStageLabel: string;
  ownerRateOnPlatform: number;
  hasKeeper: boolean;
  burnPct: number;
  tithePct: number;
  keeperPct: number;
  remainderPct: number;
  artistPct: number;
  ownerPct: number;
  platformPct: number;
  burnCents: number;
  titheCents: number;
  keeperCents: number;
  artistCents: number;
  ownerCents: number;
  platformCents: number;
}

const OFFERING_COST_BY_WEIGHT = (weight: number): number => {
  if (weight >= 28) return 1500;
  if (weight >= 20) return 800;
  if (weight >= 14) return 300;
  return 100;
};

/** Our own works are credited to Us. A made-up studio here would read as a real artist who sells in the shop. */
const HOUSE = 'godsare.fun';

const OFFERING_INTENTIONS: Record<OfferingCatalogItem['kind'], CrafterProfile> = {
  candle: {
    name: HOUSE,
    discipline: 'Sacred Lightsmiths',
    intention: 'Forged to mark a quiet moment of focus, hope, and gratitude at any Shrine or Altar.',
  },
  incense: {
    name: HOUSE,
    discipline: 'Aromatic Craft',
    intention: 'Blended with cedar and botanical resin to set a calm, contemplative atmosphere.',
  },
  food: {
    name: HOUSE,
    discipline: 'Hospitality Craft',
    intention: 'Prepared as a symbolic gesture of hospitality and warmth for shared community spaces.',
  },
  flower: {
    name: HOUSE,
    discipline: 'Flower Craft',
    intention: 'Arranged as a gentle sign of thanks, or of remembrance.',
  },
  relic: {
    name: HOUSE,
    discipline: 'Cast Bronze & Crystal',
    intention: 'Crafted as an enduring keepsake of resolve, memory, and stewardship.',
  },
};

const RELIC_COSTS: Record<string, { usdCents: number; powerWeight: number; intention: string }> = {
  talisman_templar: {
    usdCents: 1200,
    powerWeight: 18,
    intention: 'Geometric crest of resolve and clear boundaries, carved for desk Altars and vaults.',
  },
  talisman_wolf: {
    usdCents: 1500,
    powerWeight: 22,
    intention: 'Pack-bond emblem celebrating loyal fellowship and shared vigilance across the network.',
  },
  talisman_crimson: {
    usdCents: 1800,
    powerWeight: 26,
    intention: 'Deep crimson medallion symbolizing steadfast craftsmanship and unbroken creative focus.',
  },
};

const DECOR_CRAFTER: Record<PropSlotId, CrafterProfile> = {
  lanterns: {
    name: HOUSE,
    discipline: 'Courtyard Lighting',
    intention: 'Shapes welcoming entryway warmth so every visitor arrives in steady light.',
  },
  sideProps: {
    name: HOUSE,
    discipline: 'Architectural Sculptures',
    intention: 'Carves stone, crystal, and reef forms to anchor the stillness of an open courtyard.',
  },
  heroFrame: {
    name: HOUSE,
    discipline: 'Brass & Light Frames',
    intention: 'Balances proportion and quiet orbital geometry around a space emblem.',
  },
  trimFinish: {
    name: HOUSE,
    discipline: 'Surface Finishes',
    intention: 'Harmonizes stone and brass trim across community spaces.',
  },
  artifactLeft: OFFERING_INTENTIONS.relic,
  artifactRight: OFFERING_INTENTIONS.relic,
};

/** Every sculpted piece exists twice: light for the rooms, and rich for the shop (packed by Cuserob's intake line). */
const richUriOf = (glbUri: string) => glbUri.replace(/^\/models\/\w+\//, '/models/shop/');

function mapOfferingItem(o: OfferingCatalogItem): ShopItem {
  return {
    id: `offer-${o.id}`,
    title: o.name,
    category: 'offering',
    summary: o.summary,
    pictureUri: o.thumbUri,
    glbUri: o.glbUri,
    richUri: o.imported ? richUriOf(o.glbUri) : undefined,
    usdCents: null,
    suggestedUsdCents: OFFERING_COST_BY_WEIGHT(o.powerWeight),
    powerWeight: o.powerWeight,
    lifetimeLabel: `${o.decayDays} ${o.decayDays === 1 ? 'day' : 'days'}`,
    tint: o.tint,
    crafter: OFFERING_INTENTIONS[o.kind],
    isLiveOnChain: false,
  };
}

function mapRelicItem(c: CosmeticItem): ShopItem {
  const meta = RELIC_COSTS[c.id] ?? {
    usdCents: 1200,
    powerWeight: 18,
    intention: 'Sculpted collector relic crafted for long-term placement on any Altar or Temple.',
  };
  return {
    id: `relic-${c.id}`,
    title: c.name,
    category: 'relic',
    summary: c.summary,
    pictureUri: c.thumbUri,
    glbUri: c.glbUri,
    richUri: c.glbUri && richUriOf(c.glbUri),
    usdCents: null,
    suggestedUsdCents: meta.usdCents,
    powerWeight: meta.powerWeight,
    lifetimeLabel: 'Permanent',
    tint: c.swatch,
    decorSlot: c.slot,
    tryOnHref: tryOnHref(c.slot, c.id),
    // Only the talismans carry the aTalisman-M name; every other relic is a work of the house.
    crafter:
      c.badge === 'aTalisman-M'
        ? { name: 'aTalisman-M', discipline: 'Digital Talismans', intention: meta.intention }
        : { name: HOUSE, discipline: 'Relic Sculptors', intention: meta.intention },
    isLiveOnChain: false,
  };
}

function mapDecorItem(c: CosmeticItem): ShopItem {
  const isFree = c.tier === 'free';
  const suggestedUsdCents = isFree
    ? 0
    : c.slot === 'heroFrame'
      ? 1400
      : c.slot === 'sideProps'
        ? 900
        : 600;
  return {
    id: `decor-${c.id}`,
    title: c.name,
    category: 'decor',
    summary: c.summary,
    pictureUri: c.thumbUri,
    glbUri: c.glbUri,
    usdCents: null,
    suggestedUsdCents,
    powerWeight: isFree ? 4 : c.slot === 'heroFrame' ? 16 : 12,
    lifetimeLabel: 'Permanent',
    tint: c.swatch,
    decorSlot: c.slot,
    tryOnHref: tryOnHref(c.slot, c.id),
    crafter: DECOR_CRAFTER[c.slot],
    isLiveOnChain: false,
  };
}

/**
 * Builds the curated unbranded catalog from every verified 3D GLB + studio thumbnail in /public:
 * the sculpted Offerings, the sculpted Relics and the Sanctuary Decorations.
 */
export function buildStaticShopCatalog(): ShopItem[] {
  // The catalogs grow at their end; the shelves show the newest first.
  const offerings = OFFERING_CATALOG.map(mapOfferingItem).reverse();
  const relics = COSMETIC_CATALOG.artifactLeft
    .filter((c) => c.id !== 'none' && Boolean(c.glbUri))
    .map(mapRelicItem)
    .reverse();
  const decor = (['lanterns', 'sideProps', 'heroFrame'] as const)
    .flatMap((slot) => COSMETIC_CATALOG[slot])
    .filter((c) => Boolean(c.glbUri) && Boolean(c.thumbUri))
    .map(mapDecorItem);

  return [...offerings, ...relics, ...decor];
}

/** Does this item match the search box and the cost filter? The panels dim what doesn't. */
export function matchesShopFilter(item: ShopItem, { query, maxCents }: ShopFilter): boolean {
  if (maxCents !== null && (item.usdCents === null || item.usdCents > maxCents)) return false;
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const spaces = item.liveVariants?.map((v) => `${v.spaceMeta.symbol} ${v.spaceMeta.name}`).join(' ') ?? '';
  const hay = `${item.title} ${item.summary} ${item.category} ${item.crafter.name} ${spaces}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

const listingId = (v: LiveOnChainListingRef): string => `live-${v.spaceMeta.symbol.toLowerCase()}-${v.item.itemId.toString()}`;

/** The item a `/shop?item=` address names. One listing sold in many spaces answers to the id it has in any of them. */
export function findShopItem(items: readonly ShopItem[], id: string | null): ShopItem | undefined {
  if (!id) return undefined;
  return items.find((i) => i.id === id) ?? items.find((i) => i.liveVariants?.some((v) => listingId(v) === id));
}

const BRAND_CLAIM_RE = /\b(?:official|trademark(?:ed)?|verified\s+by|endorsed\s+by|affiliated\s+with)\b|[™®©]/i;

const UNSAFE_CLAIM_RE = new RegExp(
  '\\b(?:' +
    [
      'cur(?:e|es|ed|ing)',
      'heal(?:s|ed|ing)',
      'med' + 'ical',
      'therap(?:y|eutic)',
      'guar' + 'anteed',
      'pass' + 'ive\\s+inc' + 'ome',
      'r' + 'oi',
      'ap' + 'y',
      'ap' + 'r',
      'pri' + 'ce',
      'pr' + 'ofit',
      'in' + 'vest',
      'ga' + 'ins',
      'pum' + 'p',
      'yi' + 'eld',
    ].join('|') +
    ')\\b',
  'i'
);

/**
 * The Open Magic Shop's rules for a new listing:
 * - No real-person, deity, religious figure, or political names (`sacredFilter`)
 * - No official brand/trademark claims
 * - Valid https://, ar://, or ipfs:// metadata/image URI
 * - Pure craft/belief intention without medical or speculative claims
 */
export function validateUnbrandedListing(
  title: string,
  intention: string,
  uri: string
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const cleanTitle = title.trim();
  const cleanIntention = intention.trim();
  const cleanUri = uri.trim();

  if (cleanTitle.length < 2 || cleanTitle.length > 32) {
    errors.push('Title must be between 2 and 32 characters (on-chain limit).');
  }
  if (cleanIntention.length < 10 || cleanIntention.length > 240) {
    errors.push('Crafter intention note must be between 10 and 240 characters.');
  }
  if (cleanUri.length < 8 || cleanUri.length > 200 || !/^(?:https:\/\/|ar:\/\/|ipfs:\/\/)/i.test(cleanUri)) {
    errors.push('Metadata or preview URI must use https://, ar://, or ipfs:// (up to 200 chars).');
  }

  if (
    isExcludedFromHeroDiscovery({ name: cleanTitle, symbol: cleanTitle }) ||
    isExcludedFromHeroDiscovery({ name: cleanIntention }) ||
    `${cleanTitle} ${cleanIntention}`
      .split(/[^a-zA-Z0-9]+/)
      .some((w) => w.length >= 2 && isQuietListedToken({ symbol: w }))
  ) {
    errors.push('Open Magic Shop items must remain unbranded: no world-faith deities, real people, or memorial subjects.');
  }

  if (BRAND_CLAIM_RE.test(cleanTitle) || BRAND_CLAIM_RE.test(cleanIntention)) {
    errors.push('Listings cannot claim official brand endorsement, trademarks, or sponsorship.');
  }

  if (UNSAFE_CLAIM_RE.test(cleanTitle) || UNSAFE_CLAIM_RE.test(cleanIntention)) {
    errors.push('Describe craft, symbol, and devotional intention only (no medical or financial claims).');
  }

  return { valid: errors.length === 0, errors };
}

export function resolveArtistTier(lifetimeSalesUsd: number): {
  id: ArtistTierId;
  label: string;
  rateOnRemainder: number;
} {
  if (lifetimeSalesUsd >= 1_000_000) {
    return { id: 'archon', label: 'Archon ($1M+ · 90%)', rateOnRemainder: 0.90 };
  }
  if (lifetimeSalesUsd >= 100_000) {
    return { id: 'master', label: 'Master ($100k+ · 80%)', rateOnRemainder: 0.80 };
  }
  if (lifetimeSalesUsd >= 10_000) {
    return { id: 'adept', label: 'Adept ($10k+ · 70%)', rateOnRemainder: 0.70 };
  }
  return { id: 'initiate', label: 'Initiate ($0–$10k · 55%)', rateOnRemainder: 0.55 };
}

const OWNER_STAGES: Record<SpaceOwnerStageId, { label: string; rate: number }> = {
  unclaimed: { label: 'Unclaimed Space (0%)', rate: 0.0 },
  claimed: { label: 'Verified Owner · Claimed (50% of platform)', rate: 0.50 },
  partner: { label: 'Verified Partner (75% of platform)', rate: 0.75 },
  sovereign: { label: 'Verified Sovereign (90% of platform)', rate: 0.90 },
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * The artist-first split:
 * Step 1: 5% burn, Step 2: 5% blessing tithe/burn, Step 4: optional 4.5% keeper fee.
 * Artist marginal band (55/70/80/90%) is paid FIRST from the remaining pool.
 * Verified space owner takes 0/50/75/90% strictly from the remaining platform cut,
 * never reducing the artist's Creator Share.
 */
export function computeArtistSplitPreview(
  usdCents: number,
  lifetimeSalesUsd: number,
  ownerStage: SpaceOwnerStageId,
  hasKeeper = false
): ArtistSplitPreview {
  const safeCents = Math.max(0, Math.round(usdCents));
  const tier = resolveArtistTier(Math.max(0, lifetimeSalesUsd));
  const stage = OWNER_STAGES[ownerStage];

  const burnPct = 5;
  const tithePct = 5;
  const keeperPct = hasKeeper ? 4.5 : 0;
  const remainderPct = round2(100 - burnPct - tithePct - keeperPct);

  const artistPct = round2(remainderPct * tier.rateOnRemainder);
  const afterArtistPct = round2(remainderPct - artistPct);
  const ownerPct = round2(afterArtistPct * stage.rate);
  const platformPct = round2(Math.max(0, afterArtistPct - ownerPct));

  const burnCents = Math.round((safeCents * burnPct) / 100);
  const titheCents = Math.round((safeCents * tithePct) / 100);
  const keeperCents = Math.round((safeCents * keeperPct) / 100);
  const artistCents = Math.round((safeCents * artistPct) / 100);
  const ownerCents = Math.round((safeCents * ownerPct) / 100);
  const platformCents = Math.max(0, safeCents - burnCents - titheCents - keeperCents - artistCents - ownerCents);

  return {
    usdCents: safeCents,
    artistTier: tier.id,
    artistTierLabel: tier.label,
    artistRateOnRemainder: tier.rateOnRemainder,
    ownerStage,
    ownerStageLabel: stage.label,
    ownerRateOnPlatform: stage.rate,
    hasKeeper,
    burnPct,
    tithePct,
    keeperPct,
    remainderPct,
    artistPct,
    ownerPct,
    platformPct,
    burnCents,
    titheCents,
    keeperCents,
    artistCents,
    ownerCents,
    platformCents,
  };
}

type ListingMetadata = Record<string, unknown> | null | undefined;

/** A listing's own picture: the one its metadata file names, or the listed address itself when that is a picture. */
export function listingPicture(uri: string, meta: ListingMetadata): string | undefined {
  return normalizeAssetUri(meta?.image) ?? (isDirectImageUri(uri) ? normalizeAssetUri(uri) : undefined);
}

/** The first sentence of the description, for listings whose metadata We host. Other people's text stays off the page. */
function houseLine(uri: string, meta: ListingMetadata): string | undefined {
  if (!normalizeAssetUri(uri)?.startsWith('/relics/') || typeof meta?.description !== 'string') return undefined;
  return /^.+?[.!?](?=\s|$)/.exec(meta.description.trim())?.[0];
}

export interface LiveRecord {
  spaceMeta: DevnetLiveSpace;
  space: DecodedSpaceState;
  item: DecodedItem;
}

/**
 * Normalizes and deduplicates decoded on-chain listings across spaces so identical listings
 * (e.g. "Vigil Wax Candle" seeded across multiple Shrines) appear once with multi-space selection.
 */
export function buildLiveShopItems(
  config: DecodedConfig,
  records: ReadonlyArray<LiveRecord>,
  metadata: ReadonlyMap<string, ListingMetadata> = new Map()
): ShopItem[] {
  const allowedSet = new Set(visibleShopItems(records.map((r) => r.item)));
  const grouped = new Map<string, LiveOnChainListingRef[]>();

  for (const r of records) {
    if (!allowedSet.has(r.item)) continue;
    const dedupeKey = `${r.item.kind}:${r.item.name.trim().toLowerCase()}:${r.item.usdCents.toString()}:${r.item.creator.toBase58()}`;
    const list = grouped.get(dedupeKey) ?? [];
    list.push({
      config,
      space: r.space,
      spaceMeta: r.spaceMeta,
      item: r.item,
    });
    grouped.set(dedupeKey, list);
  }

  const spaceOrder = new Map<string, number>(DEVNET_LIVE_SPACES.map((s, idx) => [s.spaceId, idx]));
  const items: ShopItem[] = [];

  const orderOf = (v: LiveOnChainListingRef) => spaceOrder.get(v.spaceMeta.spaceId) ?? Number.MAX_SAFE_INTEGER;
  for (const variants of grouped.values()) {
    const sortedVariants = [...variants].sort((a, b) => {
      if (a.item.sold !== b.item.sold) return a.item.sold > b.item.sold ? -1 : 1;
      return orderOf(a) - orderOf(b) || a.spaceMeta.symbol.localeCompare(b.spaceMeta.symbol);
    });

    const primary = sortedVariants[0];
    const totalSold = sortedVariants.reduce((sum, v) => sum + v.item.sold, 0n);
    const usdCents = Number(primary.item.usdCents);
    const category = primary.item.kind === 'Offering' ? 'offering' : 'relic';
    const isMultiSpace = sortedVariants.length > 1;
    // The id must not move when another space sells more: it comes from the first space in Our list, not the busiest one.
    const id = listingId([...variants].sort((a, b) => orderOf(a) - orderOf(b))[0]);
    const { uri } = primary.item;
    const meta = metadata.get(uri);
    const pictureUri = listingPicture(uri, meta);
    const picturePending = !pictureUri && !metadata.has(uri);
    const where = isMultiSpace ? `Listed in ${sortedVariants.length} devnet spaces` : `Listed in ${primary.spaceMeta.name}`;
    const placed = `${where} · ${totalSold.toString()} placed so far.`;
    const line = houseLine(uri, meta);

    items.push({
      id,
      title: primary.item.name,
      category,
      summary: line ? `${line} ${placed}` : placed,
      pictureUri,
      picturePending,
      usdCents,
      powerWeight: Math.max(1, Math.round(usdCents / 100)),
      lifetimeLabel: category === 'offering' ? 'Seasonal Devotion' : 'Permanent Core NFT',
      tint: category === 'offering' ? '#fbbf24' : '#7dd3fc',
      crafter: {
        name: `${primary.item.creator.toBase58().slice(0, 4)}...${primary.item.creator.toBase58().slice(-4)}`,
        discipline: isMultiSpace
          ? `Devnet Crafter (${sortedVariants.length} Spaces)`
          : `Devnet Crafter (${primary.spaceMeta.symbol})`,
        intention: isMultiSpace
          ? `On-chain ${primary.item.kind} ready to keep on My Altar or offer into any of ${sortedVariants.length} devnet Spaces.`
          : `On-chain ${primary.item.kind} ready to keep on My Altar or offer into ${primary.spaceMeta.name}.`,
      },
      isLiveOnChain: true,
      card: cardFromMetadata(id, meta, primary.item.name, pictureUri),
      liveListing: primary,
      liveVariants: sortedVariants,
    });
  }

  return items;
}

/** Metadata files already read. A purchase refreshes the listings, and their pictures must not blink. */
const readFiles = new Map<string, ListingMetadata>();

/**
 * The live listings of every opened Temple and Shrine on Solana devnet. `onListings` gets them as soon as the chain has
 * answered, and again each time a metadata file arrives with a picture: one slow host never holds up the shop.
 * Throws when devnet can't be read, so the page can tell "nothing is listed" from "the listings didn't load".
 */
export async function fetchAllLiveListings(
  connection: Connection,
  onListings: (items: ShopItem[]) => void,
  programId: PublicKey = SHRINE_PROGRAM_ID
): Promise<void> {
  const configPda = deriveConfigPda(programId);
  const spacePdas = DEVNET_LIVE_SPACES.map((s) => deriveSpacePda(new PublicKey(s.spaceId), programId));
  const headerInfos = await connection.getMultipleAccountsInfo([configPda, ...spacePdas], 'confirmed');

  const configInfo = headerInfos[0];
  if (!configInfo || !configInfo.owner.equals(programId)) return onListings([]);
  const config = decodeConfigAccount(configInfo.data);

  const pendingItems: Array<{ spaceMeta: DevnetLiveSpace; space: DecodedSpaceState; itemPda: PublicKey }> = [];
  for (let i = 0; i < DEVNET_LIVE_SPACES.length; i += 1) {
    const info = headerInfos[i + 1];
    if (!info || !info.owner.equals(programId)) continue;
    const space = decodeSpaceStateAccount(spacePdas[i], info.data);
    if (!space.opened || space.nextItemId <= 0n) continue;
    const ids = itemIdsToScan(space.nextItemId);
    for (const id of ids) {
      pendingItems.push({
        spaceMeta: DEVNET_LIVE_SPACES[i],
        space,
        itemPda: deriveItemPda(spacePdas[i], id, programId),
      });
    }
  }

  if (pendingItems.length === 0) return onListings([]);

  // Solana RPC getMultipleAccountsInfo caps at 100 pubkeys per request
  const decodedRecords: LiveRecord[] = [];
  for (let start = 0; start < pendingItems.length; start += 100) {
    const chunk = pendingItems.slice(start, start + 100);
    const infos = await connection.getMultipleAccountsInfo(
      chunk.map((c) => c.itemPda),
      'confirmed'
    );
    for (let j = 0; j < infos.length; j += 1) {
      const acct = infos[j];
      if (!acct || !acct.owner.equals(programId)) continue;
      const decoded = decodeItemAccount(chunk[j].itemPda, acct.data);
      if (!decoded.active) continue;
      decodedRecords.push({
        spaceMeta: chunk[j].spaceMeta,
        space: chunk[j].space,
        item: decoded,
      });
    }
  }

  const files = new Map(readFiles);
  const show = () => onListings(buildLiveShopItems(config, decodedRecords, files));
  show();
  const missing = [...new Set(decodedRecords.map((r) => r.item.uri))].filter((uri) => !files.has(uri) && !isDirectImageUri(uri));
  await Promise.all(
    missing.map(async (uri) => {
      const file = await fetchCoreJsonMetadata(uri, 20_000);
      files.set(uri, file);
      if (file) readFiles.set(uri, file); // a failed read is tried again at the next refresh
      show();
    })
  );
}
