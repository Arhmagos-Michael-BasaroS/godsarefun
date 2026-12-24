import { Connection, PublicKey } from '@solana/web3.js';
import { DEVNET_LIVE_SPACES, SHRINE_PROGRAM_ID, type DevnetLiveSpace } from '../config/shrine';
import { COSMETIC_CATALOG, type CosmeticItem, type PropSlotId } from '../scene/cosmetics';
import { OFFERING_CATALOG, type OfferingCatalogItem } from '../scene/offerings';
import type { NftCardData } from '../scene/types';
import { cardFromMetadata, fetchCoreJsonMetadata, isDirectImageUri, isMemorialFile, normalizeAssetUri } from './cardMetadata';
import { afterTaking, fetchAltarShelves, type AltarPiece } from './altarClient';
import { amount, coinOf, makerLine as listedLine, shortAddress } from './altarShelf';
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

/** One Altar piece in one space, and what the visitor has there (`null` = no wallet, or not read yet). */
export interface AltarListingRef {
  config: DecodedConfig;
  spaceMeta: DevnetLiveSpace;
  piece: AltarPiece;
  has: bigint | null;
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
  /** The studio work that is listed here. Links to its preview lead to the listing from then on. */
  workId?: string;
  /** A piece for the visitor's own Altar: it costs Grace or Embers of one of these spaces, never SOL. */
  altar?: AltarListingRef[];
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
export function shopCostLabel(item: Pick<ShopItem, 'usdCents' | 'soldElsewhere' | 'altar'>): string {
  if (item.altar) return `${amount(item.altar[0].piece.cost)} ${coinOf(item.altar[0].spaceMeta.kind)}`;
  if (item.soldElsewhere) return item.soldElsewhere.label;
  if (item.usdCents === null) return NOT_LISTED_LABEL;
  return item.usdCents === 0 ? 'Free' : `$${(item.usdCents / 100).toFixed(2)} USD`;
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
  const spaces = [...(item.liveVariants ?? []), ...(item.altar ?? [])].map((v) => `${v.spaceMeta.symbol} ${v.spaceMeta.name}`).join(' ');
  const hay = `${item.title} ${item.summary} ${item.category} ${item.crafter.name} ${spaces}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Whose work stands on the stage. A listing is Ours only by the wallet that signed it. */
export function makerLine(item: ShopItem): string {
  const [piece, live] = [item.altar?.[0], item.liveListing];
  if (piece) return listedLine(piece.piece.creator, piece.config.admin);
  if (live) return listedLine(live.item.creator, live.config.admin);
  return `Made by ${item.crafter.name}`;
}

const listingId = (v: LiveOnChainListingRef): string => `live-${v.spaceMeta.symbol.toLowerCase()}-${v.item.itemId.toString()}`;

const altarId = (a: AltarListingRef): string => `altar-${a.spaceMeta.symbol.toLowerCase()}-${a.piece.id.toString()}`;

/** The item a `/shop?item=` address names. One listing sold in many spaces answers to the id it has in any of them. */
export function findShopItem(items: readonly ShopItem[], id: string | null): ShopItem | undefined {
  if (!id) return undefined;
  return items.find((i) => i.id === id) ?? items.find((i) => i.liveVariants?.some((v) => listingId(v) === id) || i.altar?.some((a) => altarId(a) === id) || i.workId === id);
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
  uri: string
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const cleanTitle = title.trim();
  const cleanUri = uri.trim();

  if (cleanTitle.length < 2 || cleanTitle.length > 32) {
    errors.push('The title needs 2 to 32 characters.');
  }
  if (cleanUri.length < 8 || cleanUri.length > 200 || !/^(?:https:\/\/|ar:\/\/|ipfs:\/\/)/i.test(cleanUri)) {
    errors.push('The link must start with https://, ar:// or ipfs:// and have at most 200 characters.');
  }

  if (
    isExcludedFromHeroDiscovery({ name: cleanTitle, symbol: cleanTitle }) ||
    cleanTitle
      .split(/[^a-zA-Z0-9]+/)
      .some((w) => w.length >= 2 && isQuietListedToken({ symbol: w }))
  ) {
    errors.push("Please choose a title without names from the world's faiths, real people or memorials.");
  }

  if (BRAND_CLAIM_RE.test(cleanTitle)) {
    errors.push('Please leave out words like "official" and signs like ™.');
  }

  if (UNSAFE_CLAIM_RE.test(cleanTitle)) {
    errors.push('The title only names the work: nothing about health or money.');
  }

  return { valid: errors.length === 0, errors };
}

type ListingMetadata = Record<string, unknown> | null | undefined;

/** A listing's own picture: the one its metadata file names, or the listed address itself when that is a picture. */
export function listingPicture(uri: string, meta: ListingMetadata): string | undefined {
  // Nothing on a shelf is a memorial's keepsake: those are given, never listed.
  const picture = (raw: unknown) => (isMemorialFile(raw) ? undefined : normalizeAssetUri(raw));
  return picture(meta?.image) ?? (isDirectImageUri(uri) ? picture(uri) : undefined);
}

/** The first sentence of the description, for listings whose metadata We host. Other people's text stays off the page. */
export function ownFirstSentence(uri: string, meta: ListingMetadata): string | undefined {
  if (!normalizeAssetUri(uri)?.startsWith('/relics/') || typeof meta?.description !== 'string') return undefined;
  return /^.+?[.!?](?=\s|$)/.exec(meta.description.trim())?.[0];
}

let works: Map<string, ShopItem> | null = null;
/**
 * The studio work a file of Ours stands for: /relics/honey-jar.json -> the sculpted honey jar. The file alone proves
 * nothing, because anybody can link to it: ask only for listings that Our own wallet signed (`isHouse`).
 */
export function studioWorkOf(uri: string): ShopItem | undefined {
  const slug = /^\/relics\/([a-z0-9-]+)\.json$/.exec(normalizeAssetUri(uri) ?? '')?.[1];
  if (!slug) return undefined;
  works ??= new Map(buildStaticShopCatalog().map((i) => [i.id.replace(/^(?:offer|relic|decor)-/, ''), i]));
  return works.get(slug.replace(/-/g, '_'));
}

/** Signed by the wallet that keeps godsare.fun. */
const isHouse = (creator: PublicKey, config: DecodedConfig): boolean => creator.equals(config.admin);

/** What a listing's card says. A stranger who links to a file of Ours doesn't get Our text on the back of it. */
const cardMeta = (uri: string, meta: ListingMetadata, own: boolean): ListingMetadata =>
  meta && !own && normalizeAssetUri(uri)?.startsWith('/relics/') ? { ...meta, description: undefined } : meta;

/** The previews that aren't on a shelf yet: a listed work of Ours stands there once, not twice. */
export function withoutListed(studio: readonly ShopItem[], listings: readonly ShopItem[]): ShopItem[] {
  const listed = new Set(listings.map((i) => i.workId));
  return studio.filter((i) => !listed.has(i.id));
}

/** The pieces for the Altar of all spaces. The same piece of the same maker in several spaces stands there once, with a choice of the space. */
export function buildAltarItems(listings: readonly AltarListingRef[], metadata: ReadonlyMap<string, ListingMetadata>): ShopItem[] {
  const groups = new Map<string, AltarListingRef[]>();
  for (const l of listings) {
    // What rests or was taken off is seen in its own space; the shop shows what can be had, and what is all taken.
    if (!l.piece.onSale) continue;
    let key = [l.piece.creator.toBase58(), l.piece.uri, l.piece.name, l.piece.cost, coinOf(l.spaceMeta.kind)].join('|');
    // Listed again in the same space, for example after all were taken: a tile of its own, or nobody could reach it.
    while (groups.get(key)?.some((g) => g.spaceMeta.spaceId === l.spaceMeta.spaceId)) key += '+';
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  return [...groups.values()]
    .sort((a, b) => Number(b[0].piece.cost - a[0].piece.cost) || a[0].piece.name.localeCompare(b[0].piece.name))
    .map((altar) => {
      const { name, uri, creator } = altar[0].piece;
      const own = isHouse(creator, altar[0].config);
      const meta = metadata.get(uri);
      const work = own ? studioWorkOf(uri) : undefined;
      const pictureUri = listingPicture(uri, meta);
      const id = altarId(altar[0]);
      const where = altar.length > 1 ? `In ${altar.length} spaces.` : `Only in the ${altar[0].spaceMeta.name}.`;
      return {
        id,
        title: name,
        category: 'relic' as const,
        summary: [own && ownFirstSentence(uri, meta), where].filter(Boolean).join(' '),
        pictureUri,
        picturePending: !pictureUri && !metadata.has(uri),
        workId: work?.id,
        glbUri: work?.glbUri,
        richUri: work?.richUri,
        tryOnHref: work?.tryOnHref,
        usdCents: null,
        powerWeight: 1,
        lifetimeLabel: 'Permanent Core NFT',
        tint: work?.tint ?? '#7dd3fc',
        crafter: work?.crafter ?? { name: own ? HOUSE : shortAddress(creator), discipline: 'Altar pieces', intention: '' },
        isLiveOnChain: false,
        card: cardFromMetadata(id, cardMeta(uri, meta, own), name, pictureUri),
        altar,
      };
    });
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
    const where = isMultiSpace ? `Listed in ${sortedVariants.length} devnet spaces` : `Listed in the ${primary.spaceMeta.name}`;
    const placed = `${where} · ${totalSold.toString()} placed so far.`;
    const own = isHouse(primary.item.creator, config);
    const line = own ? ownFirstSentence(uri, meta) : undefined;
    const work = own ? studioWorkOf(uri) : undefined;

    items.push({
      id,
      title: primary.item.name,
      category,
      summary: line ? `${line} ${placed}` : placed,
      pictureUri,
      picturePending,
      workId: work?.id,
      glbUri: work?.glbUri,
      richUri: work?.richUri,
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
          ? `On-chain ${primary.item.kind} to place in any of ${sortedVariants.length} devnet Spaces.`
          : `On-chain ${primary.item.kind} to place in the ${primary.spaceMeta.name}.`,
      },
      isLiveOnChain: true,
      card: cardFromMetadata(id, cardMeta(uri, meta, own), primary.item.name, pictureUri),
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

/** The shelves as they are right after a piece was taken in one space: a server may need some seconds until it knows. */
export function afterTakingIn(listings: readonly AltarListingRef[], spaceId: string, id: bigint): AltarListingRef[] {
  const here = listings.filter((l) => l.spaceMeta.spaceId === spaceId);
  const next = afterTaking({ pieces: here.map((l) => l.piece), has: here[0]?.has ?? null }, id);
  return listings.map((l) => (here.includes(l) ? { ...l, has: next.has, piece: next.pieces[here.indexOf(l)] } : l));
}

/** The Altar pieces of every open space, and what the visitor has in each. Throws when devnet can't be read. */
export async function fetchAllAltarPieces(connection: Connection, wallet: PublicKey | undefined, programId: PublicKey = SHRINE_PROGRAM_ID): Promise<AltarListingRef[]> {
  const spacePdas = DEVNET_LIVE_SPACES.map((s) => deriveSpacePda(new PublicKey(s.spaceId), programId));
  const [configInfo, ...infos] = await connection.getMultipleAccountsInfo([deriveConfigPda(programId), ...spacePdas], 'confirmed');
  if (!configInfo?.owner.equals(programId)) return [];
  const config = decodeConfigAccount(configInfo.data);
  const open = infos.flatMap((info, i) => {
    if (!info?.owner.equals(programId)) return [];
    const space = decodeSpaceStateAccount(spacePdas[i], info.data);
    return space.opened && space.nextItemId > 0n ? [{ spaceMeta: DEVNET_LIVE_SPACES[i], space }] : [];
  });
  const shelves = await fetchAltarShelves(connection, open.map((o) => o.space), wallet, programId);
  return open.flatMap(({ spaceMeta, space }) => {
    const shelf = shelves.get(space.address.toBase58());
    return (shelf?.pieces ?? []).map((piece) => ({ config, spaceMeta, piece, has: shelf!.has }));
  });
}
