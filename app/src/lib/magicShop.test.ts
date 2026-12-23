import { COSMETIC_CATALOG } from '../scene/cosmetics';
import { OFFERING_CATALOG } from '../scene/offerings';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEVNET_LIVE_SPACES, DEVNET_QUOTE_SIGNER } from '../config/shrine';
import {
  buildLiveShopItems,
  buildStaticShopCatalog,
  computeArtistSplitPreview,
  findShopItem,
  listingPicture,
  matchesShopFilter,
  resolveArtistTier,
  shopCostLabel,
  validateUnbrandedListing,
  type LiveRecord,
  type SpaceOwnerStageId,
} from './magicShop';
import type { DecodedConfig, DecodedSpaceState } from './shrineClient';

/** What programs/scripts/open-devnet-shrines.mjs listed on devnet, as the shop shows it. */
const LISTED = [
  { file: 'vigil-candle', name: 'Vigil Wax Candle', kind: 'Offering', cents: 100n },
  { file: 'bonk-talisman', name: 'BONK Fan Talisman', kind: 'Relic', cents: 300n },
  { file: 'wif-talisman', name: 'WIF Fan Talisman', kind: 'Relic', cents: 300n },
  { file: 'lotus-incense', name: 'Cedar & Lotus Incense', kind: 'Offering', cents: 300n },
  { file: 'singularity-seal', name: 'Seal of the Singularity', kind: 'Relic', cents: 500n },
  { file: 'light-seal', name: 'Seal of Light', kind: 'Relic', cents: 500n },
  { file: 'victory-seal', name: 'Seal of Victory', kind: 'Relic', cents: 500n },
  { file: 'michaelism-seal', name: 'Seal of Michaelism', kind: 'Relic', cents: 500n },
] as const;

const creator = DEVNET_QUOTE_SIGNER;
const CONFIG = { admin: creator, treasury: creator, quoteSigner: creator, collection: creator } as DecodedConfig;

function record(space: number, itemId: number, name: string, usdCents: bigint, sold: bigint, uri = 'https://godsare.fun/meta/x.json', kind: 'Offering' | 'Relic' = 'Offering'): LiveRecord {
  const spaceMeta = DEVNET_LIVE_SPACES[space];
  return {
    spaceMeta,
    space: { opened: true, symbol: spaceMeta.symbol, kind: spaceMeta.kind, spaceId: creator } as unknown as DecodedSpaceState,
    item: { address: creator, bump: 255, space: creator, itemId: BigInt(itemId), kind, usdCents, creator, name, uri, sold, active: true },
  };
}

const uriOf = (file: string) => `https://godsare.fun/relics/${file}.json`;
const readMetadata = (file: string): Record<string, unknown> => JSON.parse(readFileSync(`public/relics/${file}.json`, 'utf8'));

function chainItems(metadata = new Map(LISTED.map((l) => [uriOf(l.file), readMetadata(l.file)]))) {
  return buildLiveShopItems(CONFIG, LISTED.map((l, i) => record(0, i, l.name, l.cents, 0n, uriOf(l.file), l.kind)), metadata);
}

describe('Open Magic Shop catalog and filters', () => {
  it('shows every offering, relic and decoration of the catalogs, each with its own model and picture on disk', () => {
    const items = buildStaticShopCatalog();
    expect(items.filter((i) => i.category === 'offering').length).toBe(OFFERING_CATALOG.length);
    expect(items.filter((i) => i.category === 'relic').length).toBe(COSMETIC_CATALOG.artifactLeft.filter((c) => c.glbUri).length);
    expect(items.filter((i) => i.category === 'decor').length).toBe(18);
    expect(items.length).toBeGreaterThanOrEqual(38);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(new Set(items.map((i) => i.pictureUri)).size).toBe(items.length);
    for (const item of items) {
      expect(existsSync(`public${item.glbUri}`), item.glbUri).toBe(true);
      expect(existsSync(`public${item.pictureUri}`), item.pictureUri).toBe(true);
    }
  });

  it('shows no cost for a work that is not listed on-chain', () => {
    for (const item of buildStaticShopCatalog()) {
      expect(item.usdCents).toBeNull();
      expect(shopCostLabel(item)).toBe('Preview · not listed yet');
    }
    expect(shopCostLabel({ usdCents: 300 })).toBe('$3.00 USD');
    expect(shopCostLabel({ usdCents: 0 })).toBe('Free');
  });

  it('credits a studio work to Us or to aTalisman-M, never to an invented maker', () => {
    for (const item of buildStaticShopCatalog()) {
      expect(item.crafter.name, item.title).toBe(item.id.startsWith('relic-talisman_') ? 'aTalisman-M' : 'godsare.fun');
    }
    expect(chainItems()[0].crafter.name).toMatch(/^\w{4}\.\.\.\w{4}$/); // on-chain: the real creator's address
  });

  it('filters by words and by cost; a work without a cost matches no cost filter', () => {
    const studio = buildStaticShopCatalog();
    const names = (query: string, maxCents: number | null = null) =>
      [...chainItems(), ...studio].filter((i) => matchesShopFilter(i, { query, maxCents })).map((i) => i.title);
    expect(names('shiba')).toEqual(['Moss Stone Shiba Guardians']);
    expect(names('  Seal   LIGHT ')).toEqual(['Seal of Light']);
    expect(names('', 100)).toEqual(['Vigil Wax Candle']);
    expect(names('', 300)).toEqual(['Vigil Wax Candle', 'BONK Fan Talisman', 'WIF Fan Talisman', 'Cedar & Lotus Incense']);
    expect(names('nothing like this')).toEqual([]);
  });
});

describe('the rich models of the stage', () => {
  const PUBLIC_DIR = new URL('../../public', import.meta.url).pathname;
  const works = buildStaticShopCatalog();
  const rich = works.filter((w) => w.richUri);

  it('every imported offering and every relic has one, and no file lies there unused', () => {
    const imported = OFFERING_CATALOG.filter((o) => o.imported).length;
    const relics = works.filter((w) => w.id.startsWith('relic-')).length;
    expect(rich).toHaveLength(imported + relics);
    expect(new Set(rich.map((w) => w.richUri!.split('/').pop()))).toEqual(new Set(readdirSync(`${PUBLIC_DIR}/models/shop`)));
  });

  it.each(rich.map((w) => [w.id, w] as const))('%s: much finer than the rooms’ model, and light enough to travel', (_id, w) => {
    const file = readFileSync(`${PUBLIC_DIR}${w.richUri}`);
    const g = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12))) as {
      extensionsRequired: string[];
      meshes: Array<{ primitives: Array<{ indices: number; attributes: Record<string, number> }> }>;
      accessors: Array<{ count: number }>;
    };
    const parts = g.meshes.flatMap((m) => m.primitives);
    const tris = parts.reduce((n, p) => n + g.accessors[p.indices].count / 3, 0);
    expect(tris).toBeGreaterThan(60_000);
    expect(tris).toBeLessThan(170_000);
    for (const p of parts) expect(Object.keys(p.attributes)).toEqual(expect.arrayContaining(['POSITION', 'NORMAL', 'TEXCOORD_0']));
    // The stage's loader knows these; anything else would fail in the browser.
    const known = ['KHR_mesh_quantization', 'EXT_meshopt_compression', 'KHR_texture_transform', 'EXT_texture_webp'];
    expect(g.extensionsRequired.filter((e) => !known.includes(e))).toEqual([]);
    expect(file.length).toBeLessThan(4.2 * 1024 * 1024);
    expect(file.length).toBeGreaterThan(statSync(`${PUBLIC_DIR}${w.glbUri}`).size);
  });
});

describe('the on-chain items and their pictures', () => {
  it('shows every item with the picture its own metadata names, and no two items share one', () => {
    const items = chainItems();
    expect(items.map((i) => i.title)).toEqual(LISTED.map((l) => l.name));
    const seen = new Map<string, string>();
    for (const [i, item] of items.entries()) {
      const meta = readMetadata(LISTED[i].file);
      expect(meta.name).toBe(item.title);
      expect(item.pictureUri).toBe(new URL(String(meta.image)).pathname);
      expect(item.card?.imageUri).toBe(item.pictureUri);
      const bytes = createHash('sha256').update(readFileSync(`public${item.pictureUri}`)).digest('hex');
      expect(seen.get(bytes), `${item.title} has the same picture as ${seen.get(bytes)}`).toBeUndefined();
      seen.set(bytes, item.title);
    }
  });

  it('never borrows a picture: no metadata, no picture', () => {
    const unread = new Map(LISTED.map((l) => [uriOf(l.file), null as unknown as Record<string, unknown>]));
    for (const item of chainItems(unread)) {
      expect(item.pictureUri).toBeUndefined();
      expect(item.card?.imageUri).toBeUndefined();
      expect(item.picturePending).toBe(false);
    }
    expect(listingPicture('https://example.com/dedication.json', null)).toBeUndefined();
    expect(listingPicture('https://example.com/team.json', { image: 42 })).toBeUndefined();
  });

  it('says "no picture" only once the metadata file has been read, not while it is on its way', () => {
    expect(chainItems(new Map()).every((i) => i.picturePending && !i.pictureUri)).toBe(true);
    expect(chainItems().some((i) => i.picturePending)).toBe(false);
  });

  it('takes a listed picture address as the picture, from Our own site when it is Ours', () => {
    expect(listingPicture('https://godsare.fun/thumbs/thumb_offer_bol_filigree_gold.jpg', null)).toBe('/thumbs/thumb_offer_bol_filigree_gold.jpg');
    expect(listingPicture('https://example.com/thumbs/mine.jpg?v=2', null)).toBe('https://example.com/thumbs/mine.jpg?v=2');
  });

  it('quotes the description only from metadata We host', () => {
    const [candle] = chainItems();
    expect(candle.summary).toBe('A small vigil candle. Listed in BONK_SHRINE · 0 placed so far.'.replace('BONK_SHRINE', DEVNET_LIVE_SPACES[0].name));
    const uri = 'https://example.com/mine.json';
    const [other] = buildLiveShopItems(CONFIG, [record(0, 0, 'Thing', 100n, 0n, uri)], new Map([[uri, { description: 'Anything at all.' }]]));
    expect(other.summary).not.toContain('Anything');
  });
});

describe('validateUnbrandedListing', () => {
  it('accepts clean unbranded craft descriptions with valid URIs', () => {
    const res = validateUnbrandedListing(
      'Amber Lotus Lantern',
      'Hand-carved cedar and amber lantern celebrating focused mindfulness and shared fellowship.',
      'https://godsare.fun/thumbs/thumb_offer_lotus_blossom_bowl.jpg'
    );
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('rejects religious figures, living public figures, and memorial subjects', () => {
    expect(
      validateUnbrandedListing(
        'Trump Gold Candle',
        'A golden candle honoring political leadership.',
        'https://godsare.fun/thumbs/thumb_offer_bol_filigree_gold.jpg'
      ).valid
    ).toBe(false);

    expect(
      validateUnbrandedListing(
        'Buddha Incense',
        'Quiet incense sticks for meditation.',
        'https://godsare.fun/thumbs/thumb_offer_incense_senko_censer.jpg'
      ).valid
    ).toBe(false);

    expect(
      validateUnbrandedListing(
        'Punch Memorial Bell',
        'Respectful tribute lantern.',
        'https://godsare.fun/thumbs/thumb_offer_rin_bell_scroll.jpg'
      ).valid
    ).toBe(false);
  });

  it('rejects official brand claims, financial promises, and unsafe URI schemes', () => {
    expect(
      validateUnbrandedListing(
        'Official Brand Seal',
        'Verified by company treasury for holders.',
        'https://godsare.fun/thumbs/thumb_artifact_talisman_templar.jpg'
      ).valid
    ).toBe(false);

    expect(
      validateUnbrandedListing(
        'Healing Herb Bowl',
        'Medical therapy bowl that cures ailments.',
        'https://godsare.fun/thumbs/thumb_offer_tea_matcha_set.jpg'
      ).valid
    ).toBe(false);

    expect(
      validateUnbrandedListing(
        'Cedar Candle',
        'Warm beeswax candle for quiet evening study.',
        'http://insecure.example.com/item.png'
      ).valid
    ).toBe(false);
  });
});

describe('computeArtistSplitPreview (the artist-first split)', () => {
  it('pays Initiate artists 55% of remainder first and takes Sovereign 90% owner share only from platform cut', () => {
    const split = computeArtistSplitPreview(1000, 0, 'sovereign', false);
    // 100% - 5% burn - 5% tithe = 90% remainder
    expect(split.burnPct).toBe(5);
    expect(split.tithePct).toBe(5);
    expect(split.keeperPct).toBe(0);
    expect(split.remainderPct).toBe(90);
    // 90% * 55% = 49.5% artist; remaining platform pool = 40.5%; 40.5% * 90% = 36.45% owner; platform = 4.05%
    expect(split.artistPct).toBe(49.5);
    expect(split.ownerPct).toBe(36.45);
    expect(split.platformPct).toBe(4.05);
    expect(
      split.burnCents + split.titheCents + split.keeperCents + split.artistCents + split.ownerCents + split.platformCents
    ).toBe(1000);
  });

  it('never reduces the artist share as space owner stage increases from unclaimed to sovereign', () => {
    const stages: SpaceOwnerStageId[] = ['unclaimed', 'claimed', 'partner', 'sovereign'];
    const artistShares = stages.map((stage) => computeArtistSplitPreview(2500, 50_000, stage, false).artistPct);
    expect(new Set(artistShares).size).toBe(1);
    expect(artistShares[0]).toBe(63); // 90% * 70% Adept band = 63%
  });

  it('resolves all four artist lifetime tiers (55 / 70 / 80 / 90%) and keeper mode', () => {
    expect(resolveArtistTier(0).id).toBe('initiate');
    expect(resolveArtistTier(10_000).id).toBe('adept');
    expect(resolveArtistTier(100_000).id).toBe('master');
    expect(resolveArtistTier(1_000_000).id).toBe('archon');

    const archonWithKeeper = computeArtistSplitPreview(10_000, 2_000_000, 'partner', true);
    expect(archonWithKeeper.keeperPct).toBe(4.5);
    expect(archonWithKeeper.remainderPct).toBe(85.5);
    expect(archonWithKeeper.artistPct).toBe(76.95); // 85.5% * 90%
    expect(
      archonWithKeeper.burnCents +
        archonWithKeeper.titheCents +
        archonWithKeeper.keeperCents +
        archonWithKeeper.artistCents +
        archonWithKeeper.ownerCents +
        archonWithKeeper.platformCents
    ).toBe(10_000);
  });
});

describe('one listing in many spaces', () => {
  const inThree = (sold: [bigint, bigint, bigint]) =>
    buildLiveShopItems(CONFIG, sold.map((n, i) => record(i, i, 'Vigil Wax Candle', 100n, n)));

  it('appears once, with every space to choose from and the sales added up', () => {
    const items = inThree([2n, 5n, 1n]);
    expect(items.length).toBe(1);
    expect(items[0].liveVariants?.length).toBe(3);
    expect(items[0].liveListing?.spaceMeta.symbol).toBe(DEVNET_LIVE_SPACES[1].symbol); // the busiest first
    expect(items[0].summary).toContain('Listed in 3 devnet spaces · 8 placed so far.');
    const query = DEVNET_LIVE_SPACES[2].symbol.toLowerCase();
    expect(matchesShopFilter(items[0], { query, maxCents: null })).toBe(true);
  });

  it('keeps its address when another space sells more, and answers to its id in any space', () => {
    const before = inThree([2n, 5n, 1n]);
    const after = inThree([2n, 5n, 9n]);
    expect(after[0].id).toBe(before[0].id);
    for (const [i, space] of DEVNET_LIVE_SPACES.slice(0, 3).entries()) {
      expect(findShopItem(after, `live-${space.symbol.toLowerCase()}-${i}`)).toBe(after[0]);
    }
    expect(findShopItem(after, 'live-nowhere-0')).toBeUndefined();
    expect(findShopItem(after, null)).toBeUndefined();
  });
});
