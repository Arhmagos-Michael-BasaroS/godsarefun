import { describe, expect, it } from 'vitest';
import { DEVNET_LIVE_SPACES, DEVNET_QUOTE_SIGNER } from '../config/shrine';
import {
  buildLiveShopItems,
  buildStaticShopCatalog,
  computeArtistSplitPreview,
  filterShopItems,
  guessThumbFromUri,
  resolveArtistTier,
  validateUnbrandedListing,
  type SpaceOwnerStageId,
} from './magicShop';
import type { DecodedConfig, DecodedItem, DecodedSpaceState } from './shrineClient';

describe('Open Magic Shop catalog and filters', () => {
  it('builds the complete unbranded showcase catalog with verified /models and /thumbs paths', () => {
    const items = buildStaticShopCatalog();
    const offerings = items.filter((i) => i.category === 'offering');
    const relics = items.filter((i) => i.category === 'relic');
    const decor = items.filter((i) => i.category === 'decor');

    expect(offerings.length).toBe(15);
    expect(relics.length).toBe(3);
    expect(decor.length).toBe(18);
    expect(items.length).toBe(36);

    const ids = new Set(items.map((i) => i.id));
    expect(ids.size).toBe(items.length);

    for (const item of items) {
      expect(item.glbUri?.startsWith('/models/')).toBe(true);
      expect(item.thumbUri?.startsWith('/thumbs/')).toBe(true);
      expect(item.isLiveOnChain).toBe(false);
    }
  });

  it('filters by category, free/paid tier, search query, and sorts cleanly', () => {
    const catalog = buildStaticShopCatalog();
    const first = catalog[0];
    const mockLive = {
      ...first,
      id: 'live-bonk-0',
      title: 'Live Wax Candle',
      isLiveOnChain: true,
    };
    const combined = [mockLive, ...catalog];

    expect(
      filterShopItems(combined, { category: 'live', costTier: 'all', query: '', sort: 'featured' }).map((i) => i.id)
    ).toEqual(['live-bonk-0']);

    const freeDecor = filterShopItems(combined, {
      category: 'decor',
      costTier: 'free',
      query: 'shiba',
      sort: 'featured',
    });
    expect(freeDecor.length).toBe(1);
    expect(freeDecor[0].title).toContain('Shiba');

    const sortedDesc = filterShopItems(catalog, {
      category: 'all',
      costTier: 'paid',
      query: '',
      sort: 'cost-desc',
    });
    for (let i = 1; i < sortedDesc.length; i += 1) {
      expect(sortedDesc[i - 1].usdCents).toBeGreaterThanOrEqual(sortedDesc[i].usdCents);
    }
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

describe('computeArtistSplitPreview (Freeze v1.13 artist-first split)', () => {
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

describe('guessThumbFromUri and buildLiveShopItems deduplication', () => {
  it('maps offering/relic names and JSON URIs to matching studio thumbnails', () => {
    expect(guessThumbFromUri('https://arweave.net/demo-meta.json', 'Offering', 'Vigil Wax Candle')).toBe(
      '/thumbs/thumb_offer_hc_moon_sakura.jpg'
    );
    expect(guessThumbFromUri('https://arweave.net/incense.json', 'Offering', 'Cedar & Lotus Incense')).toBe(
      '/thumbs/thumb_offer_incense_senko_censer.jpg'
    );
    expect(guessThumbFromUri('https://godsare.fun/thumbs/thumb_offer_bol_filigree_gold.jpg', 'Offering', 'Candle')).toBe(
      '/thumbs/thumb_offer_bol_filigree_gold.jpg'
    );
  });

  it('deduplicates identical live on-chain listings across spaces and sums totals cleanly', () => {
    const creator = DEVNET_QUOTE_SIGNER;
    const cfg = { admin: creator, treasury: creator, quoteSigner: creator, collection: creator } as DecodedConfig;
    const makeSpace = (idx: number) =>
      ({
        opened: true,
        symbol: DEVNET_LIVE_SPACES[idx].symbol,
        kind: DEVNET_LIVE_SPACES[idx].kind,
        spaceId: creator,
      }) as unknown as DecodedSpaceState;
    const makeItem = (idx: number, name: string, usdCents: bigint, sold: bigint): DecodedItem => ({
      address: creator,
      bump: 255,
      space: creator,
      itemId: BigInt(idx),
      kind: 'Offering',
      usdCents,
      creator,
      name,
      uri: 'https://godsare.fun/meta/offering.json',
      sold,
      active: true,
    });

    const items = buildLiveShopItems(cfg, [
      { spaceMeta: DEVNET_LIVE_SPACES[0], space: makeSpace(0), item: makeItem(0, 'Vigil Wax Candle', 100n, 2n) },
      { spaceMeta: DEVNET_LIVE_SPACES[1], space: makeSpace(1), item: makeItem(1, 'Vigil Wax Candle', 100n, 5n) },
      { spaceMeta: DEVNET_LIVE_SPACES[2], space: makeSpace(2), item: makeItem(2, 'Vigil Wax Candle', 100n, 1n) },
      { spaceMeta: DEVNET_LIVE_SPACES[13], space: makeSpace(13), item: makeItem(13, 'Cedar & Lotus Incense', 300n, 4n) },
    ]);

    expect(items.length).toBe(2);

    const candle = items.find((i) => i.title === 'Vigil Wax Candle');
    expect(candle).toBeDefined();
    expect(candle?.badge).toBe('Live · 3 Spaces');
    expect(candle?.thumbUri).toBe('/thumbs/thumb_offer_hc_moon_sakura.jpg');
    expect(candle?.liveVariants?.length).toBe(3);
    expect(candle?.liveListing?.spaceMeta.symbol).toBe(DEVNET_LIVE_SPACES[1].symbol); // highest sold (5) first
    expect(candle?.summary).toContain('3 devnet Spaces (8 placed total)');

    const incense = items.find((i) => i.title === 'Cedar & Lotus Incense');
    expect(incense?.badge).toBe(`Live · ${DEVNET_LIVE_SPACES[13].symbol}`);
    expect(incense?.thumbUri).toBe('/thumbs/thumb_offer_incense_senko_censer.jpg');
    expect(incense?.liveVariants?.length).toBe(1);

    // Search filter still matches any space in a grouped card
    expect(
      filterShopItems(items, {
        category: 'live',
        costTier: 'all',
        query: DEVNET_LIVE_SPACES[2].symbol.toLowerCase(),
        sort: 'featured',
      }).map((i) => i.title)
    ).toEqual(['Vigil Wax Candle']);
  });
});
