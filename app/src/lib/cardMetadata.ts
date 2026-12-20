import type { CardTier, FoilPreset, NftCardData } from '../scene/types';

/**
 * Core NFT metadata -> C1 `NftCardData` mapper for I1 & F2.
 * Mirrors Cuserob's `c1/cards.ts` (`cardFromMetadata`) 1:1 while normalizing
 * `ipfs://` and `ar://` URIs to HTTPS gateways and safely fetching JSON traits.
 */

const TIERS: readonly CardTier[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
  'sovereign',
  'cosmic',
  'mythic',
];

const TIER_DEFAULT_FOIL: Record<CardTier, FoilPreset> = {
  common: 'none',
  uncommon: 'none',
  rare: 'spectrum',
  epic: 'radiant',
  legendary: 'aureum',
  sovereign: 'aureum',
  cosmic: 'stellar',
  mythic: 'crosshatch',
};

const FOIL_PRESETS: readonly FoilPreset[] = [
  'spectrum',
  'stellar',
  'aureum',
  'radiant',
  'crosshatch',
];

const NAME_MAX = 48;
const LORE_MAX = 280;

function capText(raw: string, max: number): string {
  const trimmed = raw.trim();
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1)}…`;
}

export function parseCardTier(value: string | undefined): CardTier {
  const key = (value ?? '').trim().toLowerCase();
  return (TIERS as readonly string[]).includes(key) ? (key as CardTier) : 'common';
}

export function cardTierIndex(tier: CardTier): number {
  return TIERS.indexOf(tier);
}

/**
 * Maps the 8-rung aTalisman-M ladder to numeric sorting scores (10..80)
 * so higher-tier Core assets rise to the top shelf on My Altar.
 */
export function cardTierToValue(tier: CardTier): number {
  const idx = cardTierIndex(tier);
  return (idx >= 0 ? idx + 1 : 1) * 10;
}

export function defaultCardFoil(tier: CardTier): FoilPreset {
  return TIER_DEFAULT_FOIL[tier];
}

export function parseCardFoil(value: string | undefined, tier: CardTier): FoilPreset {
  const key = (value ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (key === 'none') return 'none';
  for (const preset of FOIL_PRESETS) {
    if (key.startsWith(preset)) return preset;
  }
  return defaultCardFoil(tier);
}

function isSafeRelativePath(trimmed: string): boolean {
  if (!trimmed || /[\s\0-\x1f]/.test(trimmed)) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return false;
  if (trimmed.startsWith('//')) return false;
  return true;
}

/**
 * Validates loadable URIs using C1's `isLoadableUri` rules and translates
 * on-chain `ipfs://` and `ar://` schemes into HTTPS gateway URLs.
 */
/**
 * Relic metadata and pictures on our own hosts are served by the app itself (`app/public/relics/`), so they load
 * wherever the app runs: localhost, a fresh clone, *.workers.dev, godsare.fun. On-chain items keep their absolute
 * URIs for wallets and explorers.
 */
const OWN_RELIC_HOSTS = new Set(['gods.michaelism.org', 'godsare.fun', 'www.godsare.fun']);
const OWN_PICTURE_PATHS = ['/relics/', '/thumbs/'];

function ownRelicPath(uri: string): string | undefined {
  try {
    const url = new URL(uri);
    if (url.protocol === 'https:' && OWN_RELIC_HOSTS.has(url.hostname) && OWN_PICTURE_PATHS.some((p) => url.pathname.startsWith(p))) {
      return url.pathname;
    }
  } catch {
    /* not an absolute URL */
  }
  return undefined;
}

export function normalizeAssetUri(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const own = ownRelicPath(trimmed);
  if (own) return own;

  if (/^ipfs:\/\//i.test(trimmed)) {
    const rest = trimmed.slice('ipfs://'.length).replace(/^\/+/, '').replace(/^ipfs\/+/i, '');
    if (!rest || /[\s\0-\x1f]/.test(rest)) return undefined;
    return `https://ipfs.io/ipfs/${rest}`;
  }

  if (/^ar:\/\//i.test(trimmed)) {
    const rest = trimmed.slice('ar://'.length).replace(/^\/+/, '');
    if (!rest || /[\s\0-\x1f]/.test(rest)) return undefined;
    return `https://arweave.net/${rest}`;
  }

  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('../') ||
    /^data:image\//i.test(trimmed) ||
    /^blob:/i.test(trimmed)
  ) {
    return trimmed;
  }

  return isSafeRelativePath(trimmed) ? trimmed : undefined;
}

type RawAttribute = { trait_type?: unknown; value?: unknown };

export function cardFromMetadata(
  id: string,
  meta: object | null | undefined,
  fallbackName?: string,
  fallbackImageUri?: string
): NftCardData {
  const record = (meta && typeof meta === 'object' ? meta : {}) as Record<string, unknown>;
  const attrs: RawAttribute[] = Array.isArray(record.attributes)
    ? (record.attributes as RawAttribute[])
    : [];

  const trait = (...names: string[]): unknown => {
    const hit = attrs.find(
      (entry) =>
        entry &&
        typeof entry.trait_type === 'string' &&
        names.includes(entry.trait_type.trim().toLowerCase().replace(/[\s-]/g, '_'))
    );
    return hit?.value;
  };

  const tierRaw = trait('tier', 'rarity');
  const tier = parseCardTier(typeof tierRaw === 'string' ? tierRaw : undefined);
  const foilRaw = trait('foil');

  const rawName =
    typeof record.name === 'string' && record.name.trim()
      ? record.name
      : typeof fallbackName === 'string' && fallbackName.trim()
        ? fallbackName
        : 'Untitled';

  const lore =
    typeof record.description === 'string' && record.description.trim()
      ? capText(record.description, LORE_MAX)
      : undefined;

  const card: NftCardData = {
    id,
    name: capText(rawName, NAME_MAX),
    tier,
    foil: parseCardFoil(typeof foilRaw === 'string' ? foilRaw : undefined, tier),
  };

  const imageUri = normalizeAssetUri(record.image) ?? normalizeAssetUri(fallbackImageUri);
  const plateUri = normalizeAssetUri(trait('plate'));
  const glyphUri = normalizeAssetUri(trait('glyph'));
  const foilUri = normalizeAssetUri(trait('foil_mask', 'foilmask'));

  if (imageUri) card.imageUri = imageUri;
  if (plateUri) card.plateUri = plateUri;
  if (glyphUri) card.glyphUri = glyphUri;
  if (foilUri) card.foilUri = foilUri;
  if (lore) card.lore = lore;

  return card;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg)$/i;

/** An address that is a picture itself, not a metadata file. */
export function isDirectImageUri(uri: string): boolean {
  return IMAGE_EXT_RE.test(uri.trim().split(/[?#]/)[0]);
}

/**
 * Best-effort off-chain JSON metadata fetch for a Core asset URI.
 * Resolves to `null` for direct image URLs, rejected schemes, timeouts, or network errors.
 */
export async function fetchCoreJsonMetadata(
  uri: string,
  timeoutMs = 3000
): Promise<Record<string, unknown> | null> {
  const normalized = normalizeAssetUri(uri);
  if (!normalized) return null;
  if (!/^https?:\/\//i.test(normalized) && !normalized.startsWith('/')) {
    return null;
  }
  if (isDirectImageUri(normalized)) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(normalized, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const body = (await response.json()) as unknown;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return null;
    }
    return body as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
