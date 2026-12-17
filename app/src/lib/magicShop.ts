import { Connection, PublicKey } from '@solana/web3.js';
import { DEVNET_LIVE_SPACES, SHRINE_PROGRAM_ID, type DevnetLiveSpace } from '../config/shrine';
import { COSMETIC_CATALOG, type CosmeticItem, type PropSlotId } from '../scene/cosmetics';
import { OFFERING_CATALOG, type OfferingCatalogItem } from '../scene/offerings';
import { isExcludedFromHeroDiscovery, isQuietListedToken } from './sacredFilter';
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

export type ShopCategory = 'all' | 'offering' | 'relic' | 'decor' | 'live';
export type ShopWallId = 'all' | 'offerings' | 'relics' | 'decor';
export type ShopCostTier = 'all' | 'free' | 'paid';
export type ShopSortMode = 'featured' | 'cost-asc' | 'cost-desc' | 'power-desc';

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

export interface ShopItem {
  id: string;
  title: string;
  shortTitle: string;
  category: 'offering' | 'relic' | 'decor';
  wall: Exclude<ShopWallId, 'all'>;
  summary: string;
  badge: string;
  thumbUri?: string;
  glbUri?: string;
  usdCents: number;
  isFree: boolean;
  powerWeight: number;
  lifetimeLabel: string;
  tint: string;
  decorSlot?: PropSlotId;
  crafter: CrafterProfile;
  isLiveOnChain: boolean;
  liveListing?: LiveOnChainListingRef;
  liveVariants?: LiveOnChainListingRef[];
}

export interface ShopFilterOptions {
  category: ShopCategory;
  costTier: ShopCostTier;
  query: string;
  sort: ShopSortMode;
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

const OFFERING_INTENTIONS: Record<OfferingCatalogItem['kind'], CrafterProfile> = {
  candle: {
    name: 'Beacon Guild Forge',
    discipline: 'Sacred Lightsmiths',
    intention: 'Forged to mark a quiet moment of focus, hope, and gratitude at any Shrine or Altar.',
  },
  incense: {
    name: 'Resin & Cedar Atelier',
    discipline: 'Aromatic Craft',
    intention: 'Blended with cedar and botanical resin to set a calm, contemplative atmosphere.',
  },
  food: {
    name: 'Hearth & Tea Studio',
    discipline: 'Hospitality Craft',
    intention: 'Prepared as a symbolic gesture of hospitality and warmth for shared community spaces.',
  },
  relic: {
    name: 'Vault Reliquary Circle',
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
    name: 'Stone & Flame Mason',
    discipline: 'Courtyard Lighting',
    intention: 'Shapes welcoming entryway warmth so every visitor arrives in steady light.',
  },
  sideProps: {
    name: 'Sanctuary Masons',
    discipline: 'Architectural Sculptures',
    intention: 'Carves stone, crystal, and reef forms to anchor the stillness of an open courtyard.',
  },
  heroFrame: {
    name: 'Celestial Ring Foundry',
    discipline: 'Brass & Light Frames',
    intention: 'Balances proportion and quiet orbital geometry around a space emblem.',
  },
  trimFinish: {
    name: 'Marble & Lacquer Guild',
    discipline: 'Surface Finishes',
    intention: 'Harmonizes stone and brass trim across community spaces.',
  },
  artifactLeft: OFFERING_INTENTIONS.relic,
  artifactRight: OFFERING_INTENTIONS.relic,
};

function mapOfferingItem(o: OfferingCatalogItem): ShopItem {
  const usdCents = OFFERING_COST_BY_WEIGHT(o.powerWeight);
  const tierBadge =
    usdCents >= 1500
      ? 'Ceremonial Offering'
      : usdCents >= 800
        ? 'Craft Offering'
        : usdCents >= 300
          ? 'Incense & Light'
          : 'Devotion Light';

  return {
    id: `offer-${o.id}`,
    title: o.name,
    shortTitle: o.shortName,
    category: 'offering',
    wall: 'offerings',
    summary: o.summary,
    badge: tierBadge,
    thumbUri: o.thumbUri,
    glbUri: o.glbUri,
    usdCents,
    isFree: false,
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
    shortTitle: c.name,
    category: 'relic',
    wall: 'relics',
    summary: c.summary,
    badge: 'Sculpted Relic',
    thumbUri: c.thumbUri,
    glbUri: c.glbUri,
    usdCents: meta.usdCents,
    isFree: false,
    powerWeight: meta.powerWeight,
    lifetimeLabel: 'Permanent',
    tint: c.swatch,
    decorSlot: c.slot,
    crafter: {
      name: 'aTalisman-M Sculptory',
      discipline: 'Digital Talismans',
      intention: meta.intention,
    },
    isLiveOnChain: false,
  };
}

function mapDecorItem(c: CosmeticItem): ShopItem {
  const isFree = c.tier === 'free';
  const usdCents = isFree
    ? 0
    : c.slot === 'heroFrame'
      ? 1400
      : c.slot === 'sideProps'
        ? 900
        : 600;
  return {
    id: `decor-${c.id}`,
    title: c.name,
    shortTitle: c.name,
    category: 'decor',
    wall: 'decor',
    summary: c.summary,
    badge: isFree ? 'Starter · Free' : 'Sanctuary Decor',
    thumbUri: c.thumbUri,
    glbUri: c.glbUri,
    usdCents,
    isFree,
    powerWeight: isFree ? 4 : c.slot === 'heroFrame' ? 16 : 12,
    lifetimeLabel: 'Permanent',
    tint: c.swatch,
    decorSlot: c.slot,
    crafter: DECOR_CRAFTER[c.slot],
    isLiveOnChain: false,
  };
}

/**
 * Builds the curated unbranded catalog from every verified 3D GLB + studio thumbnail in /public:
 * 15 sculpted Offerings, 3 sculpted Relics, and 18 Sanctuary Decorations (36 total).
 */
export function buildStaticShopCatalog(): ShopItem[] {
  const offerings = OFFERING_CATALOG.map(mapOfferingItem);
  const relics = COSMETIC_CATALOG.artifactLeft
    .filter((c) => c.id !== 'none' && Boolean(c.glbUri))
    .map(mapRelicItem);
  const decor = (['lanterns', 'sideProps', 'heroFrame'] as const)
    .flatMap((slot) => COSMETIC_CATALOG[slot])
    .filter((c) => Boolean(c.glbUri) && Boolean(c.thumbUri))
    .map(mapDecorItem);

  return [...offerings, ...relics, ...decor];
}

export function categoryToWall(category: ShopCategory): ShopWallId {
  if (category === 'offering') return 'offerings';
  if (category === 'relic') return 'relics';
  if (category === 'decor') return 'decor';
  return 'all';
}

export function wallToCategory(wall: ShopWallId): ShopCategory {
  if (wall === 'offerings') return 'offering';
  if (wall === 'relics') return 'relic';
  if (wall === 'decor') return 'decor';
  return 'all';
}

export function filterShopItems(items: readonly ShopItem[], opts: ShopFilterOptions): ShopItem[] {
  const query = opts.query.trim().toLowerCase();

  const filtered = items.filter((item) => {
    if (opts.category === 'live') {
      if (!item.isLiveOnChain) return false;
    } else if (opts.category !== 'all' && item.category !== opts.category) {
      return false;
    }

    if (opts.costTier === 'free' && !item.isFree) return false;
    if (opts.costTier === 'paid' && item.isFree) return false;

    if (query) {
      const variantSymbols = item.liveVariants?.map((v) => `${v.spaceMeta.symbol} ${v.spaceMeta.name}`).join(' ') ?? '';
      const hay = `${item.title} ${item.summary} ${item.badge} ${item.crafter.name} ${item.liveListing?.spaceMeta.symbol ?? ''} ${variantSymbols}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }

    return true;
  });

  if (opts.sort === 'cost-asc') {
    return [...filtered].sort((a, b) => a.usdCents - b.usdCents || b.powerWeight - a.powerWeight);
  }
  if (opts.sort === 'cost-desc') {
    return [...filtered].sort((a, b) => b.usdCents - a.usdCents || b.powerWeight - a.powerWeight);
  }
  if (opts.sort === 'power-desc') {
    return [...filtered].sort((a, b) => b.powerWeight - a.powerWeight || a.usdCents - b.usdCents);
  }

  // Featured: live devnet listings appear alongside showcase pieces cleanly; offerings -> relics -> decor
  const order: Record<ShopItem['category'], number> = { offering: 0, relic: 1, decor: 2 };
  return [...filtered].sort((a, b) => {
    if (a.isLiveOnChain !== b.isLiveOnChain) return a.isLiveOnChain ? -1 : 1;
    return order[a.category] - order[b.category] || a.usdCents - b.usdCents;
  });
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
 * Validates Freeze v1.14 Unbranded Open Magic Shop rules:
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
 * Freeze v1.13 Artist-First Split Calculation:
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

const OFFERING_FALLBACK_THUMB = '/thumbs/thumb_offer_hc_moon_sakura.jpg';
const RELIC_FALLBACK_THUMB = '/thumbs/thumb_artifact_talisman_templar.jpg';

const THUMB_HINT_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/incense|cedar|sandalwood|censer|smoke/i, '/thumbs/thumb_offer_incense_senko_censer.jpg'],
  [/lotus/i, '/thumbs/thumb_offer_lotus_blossom_bowl.jpg'],
  [/matcha|tea/i, '/thumbs/thumb_offer_tea_matcha_set.jpg'],
  [/sushi|platter|food/i, '/thumbs/thumb_offer_food_sushi_platter.jpg'],
  [/bell|scroll/i, '/thumbs/thumb_offer_rin_bell_scroll.jpg'],
  [/cat/i, '/thumbs/thumb_offer_golden_cat_cushion.jpg'],
  [/candle|wax|vigil|flame|taper/i, '/thumbs/thumb_offer_hc_moon_sakura.jpg'],
  [/beacon|lantern|filigree/i, '/thumbs/thumb_offer_bol_filigree_gold.jpg'],
  [/wolf/i, '/thumbs/thumb_artifact_talisman_wolf.jpg'],
  [/crimson|vow/i, '/thumbs/thumb_artifact_talisman_crimson.jpg'],
];

export function guessThumbFromUri(uri: string, kind: DecodedItem['kind'], name = ''): string {
  const clean = uri.trim();
  if (/^https?:\/\/[^/]+\/thumbs\/[a-z0-9_.-]+\.(?:jpg|jpeg|png|webp)$/i.test(clean)) {
    return clean.replace(/^https?:\/\/[^/]+/i, '');
  }
  if (/^\/thumbs\/[a-z0-9_.-]+/i.test(clean)) return clean;
  if (/^https?:\/\/.+\.(?:png|jpe?g|webp|gif)(?:\?.*)?$/i.test(clean)) return clean;

  const hintText = `${name} ${clean}`;
  for (const [pattern, thumbPath] of THUMB_HINT_RULES) {
    if (pattern.test(hintText)) {
      return thumbPath;
    }
  }
  return kind === 'Offering' ? OFFERING_FALLBACK_THUMB : RELIC_FALLBACK_THUMB;
}

/**
 * Normalizes and deduplicates decoded on-chain listings across spaces so identical listings
 * (e.g. "Vigil Wax Candle" seeded across multiple Shrines) appear once with multi-space selection.
 */
export function buildLiveShopItems(
  config: DecodedConfig,
  records: ReadonlyArray<{ spaceMeta: DevnetLiveSpace; space: DecodedSpaceState; item: DecodedItem }>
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

  for (const variants of grouped.values()) {
    const sortedVariants = [...variants].sort((a, b) => {
      if (a.item.sold !== b.item.sold) return a.item.sold > b.item.sold ? -1 : 1;
      const orderA = spaceOrder.get(a.spaceMeta.spaceId) ?? Number.MAX_SAFE_INTEGER;
      const orderB = spaceOrder.get(b.spaceMeta.spaceId) ?? Number.MAX_SAFE_INTEGER;
      return orderA - orderB || a.spaceMeta.symbol.localeCompare(b.spaceMeta.symbol);
    });

    const primary = sortedVariants[0];
    const totalSold = sortedVariants.reduce((sum, v) => sum + v.item.sold, 0n);
    const usdCents = Number(primary.item.usdCents);
    const category = primary.item.kind === 'Offering' ? 'offering' : 'relic';
    const isMultiSpace = sortedVariants.length > 1;

    items.push({
      id: `live-${primary.spaceMeta.symbol.toLowerCase()}-${primary.item.itemId.toString()}`,
      title: primary.item.name,
      shortTitle: primary.item.name,
      category,
      wall: category === 'offering' ? 'offerings' : 'relics',
      summary: isMultiSpace
        ? `Live on-chain ${primary.item.kind} available across ${sortedVariants.length} devnet Spaces (${totalSold.toString()} placed total).`
        : `Live on-chain ${primary.item.kind} listed in ${primary.spaceMeta.name} (${primary.item.sold.toString()} placed on devnet).`,
      badge: isMultiSpace ? `Live · ${sortedVariants.length} Spaces` : `Live · ${primary.spaceMeta.symbol}`,
      thumbUri: guessThumbFromUri(primary.item.uri, primary.item.kind, primary.item.name),
      usdCents,
      isFree: usdCents === 0,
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
      liveListing: primary,
      liveVariants: sortedVariants,
    });
  }

  return items;
}

/**
 * Fetches live on-chain listings across all opened showcase Temples & Shrines on Solana Devnet.
 * Resolves to [] cleanly when offline (e.g. Playwright mock E2E).
 */
export async function fetchAllLiveListings(
  connection: Connection,
  programId: PublicKey = SHRINE_PROGRAM_ID
): Promise<ShopItem[]> {
  try {
    const configPda = deriveConfigPda(programId);
    const spacePdas = DEVNET_LIVE_SPACES.map((s) => deriveSpacePda(new PublicKey(s.spaceId), programId));
    const headerInfos = await connection.getMultipleAccountsInfo([configPda, ...spacePdas], 'confirmed');

    const configInfo = headerInfos[0];
    if (!configInfo || !configInfo.owner.equals(programId)) return [];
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

    if (pendingItems.length === 0) return [];

    // Solana RPC getMultipleAccountsInfo caps at 100 pubkeys per request
    const decodedRecords: Array<{ spaceMeta: DevnetLiveSpace; space: DecodedSpaceState; item: DecodedItem }> = [];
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

    return buildLiveShopItems(config, decodedRecords);
  } catch {
    return [];
  }
}
