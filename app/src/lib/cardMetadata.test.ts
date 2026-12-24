import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cardFromMetadata,
  cardTierIndex,
  cardTierToValue,
  defaultCardFoil,
  fetchCoreJsonMetadata,
  isMemorialFile,
  normalizeAssetUri,
  parseCardFoil,
  parseCardTier,
} from './cardMetadata';

describe('C1 card tier & foil mapping', () => {
  it('parses tiers case-insensitively and computes ascending tier values', () => {
    expect(parseCardTier('Epic')).toBe('epic');
    expect(parseCardTier(' MYTHIC ')).toBe('mythic');
    expect(parseCardTier('unknown-tier')).toBe('common');
    expect(parseCardTier(undefined)).toBe('common');

    expect(cardTierIndex('common')).toBe(0);
    expect(cardTierIndex('mythic')).toBe(7);
    expect(cardTierToValue('common')).toBe(10);
    expect(cardTierToValue('legendary')).toBe(50);
    expect(cardTierToValue('mythic')).toBe(80);
  });

  it('matches C1 foil presets and defaults cleanly', () => {
    expect(defaultCardFoil('common')).toBe('none');
    expect(defaultCardFoil('rare')).toBe('spectrum');
    expect(defaultCardFoil('epic')).toBe('radiant');
    expect(defaultCardFoil('legendary')).toBe('aureum');
    expect(defaultCardFoil('cosmic')).toBe('stellar');
    expect(defaultCardFoil('mythic')).toBe('crosshatch');

    expect(parseCardFoil('Aureum Gold', 'common')).toBe('aureum');
    expect(parseCardFoil('none', 'mythic')).toBe('none');
    expect(parseCardFoil('unrecognized', 'epic')).toBe('radiant');
  });
});

describe('Asset URI normalization & safety', () => {
  it('rewrites ipfs:// and ar:// to HTTPS gateways and accepts C1-safe URIs', () => {
    expect(normalizeAssetUri('ipfs://QmHash123/candle.png')).toBe(
      'https://ipfs.io/ipfs/QmHash123/candle.png'
    );
    expect(normalizeAssetUri('ipfs://ipfs/bafy123/art.webp')).toBe(
      'https://ipfs.io/ipfs/bafy123/art.webp'
    );
    expect(normalizeAssetUri('ar://TxId456')).toBe('https://arweave.net/TxId456');
    // Plain https is accepted as is (our own /relics/ hosts load from the app itself: integrationFixes.test.ts).
    expect(normalizeAssetUri('https://example.com/relics/smoke.png')).toBe(
      'https://example.com/relics/smoke.png'
    );
    expect(normalizeAssetUri('/demo-cards/candle.png')).toBe('/demo-cards/candle.png');
    expect(normalizeAssetUri('candle-01.png')).toBe('candle-01.png');
  });

  it('drops unsafe URI schemes', () => {
    expect(normalizeAssetUri('javascript:alert(1)')).toBeUndefined();
    expect(normalizeAssetUri('file:///etc/passwd')).toBeUndefined();
    expect(normalizeAssetUri('ftp://example.com/a.png')).toBeUndefined();
    expect(normalizeAssetUri('data:text/html,<script>1</script>')).toBeUndefined();
    expect(normalizeAssetUri('')).toBeUndefined();
  });
});

describe('cardFromMetadata & fetchCoreJsonMetadata', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads traits Tier/Rarity, foil, plate, glyph, foil_mask, and enforces text caps', () => {
    const card = cardFromMetadata('asset42', {
      name: 'Smoke Candle',
      description: 'Lit for the long tail vigil.',
      image: 'ipfs://QmArt/candle.png',
      attributes: [
        { trait_type: 'Tier', value: 'Legendary' },
        { trait_type: 'foil', value: 'stellar-aura' },
        { trait_type: 'plate', value: 'ar://PlateTx1' },
        { trait_type: 'glyph', value: '/demo-cards/glyph.png' },
        { trait_type: 'foil_mask', value: 'https://example.org/mask.png' },
      ],
    });

    expect(card).toEqual({
      id: 'asset42',
      name: 'Smoke Candle',
      tier: 'legendary',
      foil: 'stellar',
      imageUri: 'https://ipfs.io/ipfs/QmArt/candle.png',
      plateUri: 'https://arweave.net/PlateTx1',
      glyphUri: '/demo-cards/glyph.png',
      foilUri: 'https://example.org/mask.png',
      lore: 'Lit for the long tail vigil.',
    });

    const capped = cardFromMetadata(
      'asset99',
      {
        name: 'A'.repeat(120),
        description: 'B'.repeat(500),
        image: 'javascript:alert(1)',
        attributes: [{ trait_type: 'Rarity', value: 'cosmic' }],
      },
      'Fallback Name',
      'https://example.org/fallback.png'
    );

    expect(capped.name).toHaveLength(48);
    expect(capped.name.endsWith('…')).toBe(true);
    expect(capped.lore).toHaveLength(280);
    expect(capped.lore?.endsWith('…')).toBe(true);
    expect(capped.tier).toBe('cosmic');
    expect(capped.foil).toBe('stellar');
    expect(capped.imageUri).toBe('https://example.org/fallback.png');
  });

  it('falls back cleanly on null metadata', () => {
    expect(cardFromMetadata('empty', null, 'Smoke Candle')).toEqual({
      id: 'empty',
      name: 'Smoke Candle',
      tier: 'common',
      foil: 'none',
    });
  });

  it('skips direct image URLs and handles non-2xx JSON metadata cleanly', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ name: 'Amber Lotus', image: 'https://example.org/a.png' }), {
        status: 200,
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const directImg = await fetchCoreJsonMetadata('https://example.org/direct.png');
    expect(directImg).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    const okJson = await fetchCoreJsonMetadata('https://example.org/meta.json');
    expect(okJson).toEqual({ name: 'Amber Lotus', image: 'https://example.org/a.png' });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('not found', { status: 404 })));
    const errJson = await fetchCoreJsonMetadata('https://example.org/missing.json');
    expect(errJson).toBeNull();
  });
});

describe('the files of a memorial speak only for a real keepsake', () => {
  const FILE = 'https://godsare.fun/relics/memorial/27e60571951cb3d6/candle.json';
  afterEach(() => vi.unstubAllGlobals());

  it('is known on every way that leads to it', () => {
    for (const way of [
      FILE,
      FILE.replace('https', 'http'),
      FILE.replace('godsare.fun', 'www.godsare.fun'),
      FILE.replace('.json', '.jpg?x=1#y'),
      FILE.replace('memorial', '%6demorial'),
      FILE.replace('memorial', '%256demorial'),
      FILE.replace('/relics/', '//relics//'),
      FILE.replace('/relics/memorial', '/relics/x/..%2fmemorial'),
      FILE.replace('/relics/memorial', '/thumbs/../relics/memorial'),
      FILE.replace('/relics/memorial', '\\relics\\memorial'),
      '/relics/memorial/27e60571951cb3d6/candle.jpg',
      'relics/memorial/27e60571951cb3d6/candle.jpg',
      ` ${FILE} `,
    ]) {
      expect(isMemorialFile(way), way).toBe(true);
    }
  });
  it('and nothing else is taken for one', () => {
    for (const other of ['https://godsare.fun/relics/honey-jar.json', '/relics/phoenix-feather.jpg', 'ipfs://bafy/1.json', 'ar://abc', 'https://example.com/100%.png', 'data:image/svg+xml;utf8,<svg width="100%"/>', undefined, 7]) {
      expect(isMemorialFile(other), String(other)).toBe(false);
    }
  });
  it('is not even read for another NFT, not over a forwarding address either', async () => {
    const file = { name: 'In memory of Punch', image: FILE.replace('.json', '.jpg') };
    const read = vi.fn(async (_: string) => ({ ok: true, url: FILE, json: async () => file }));
    vi.stubGlobal('fetch', read);
    expect(await fetchCoreJsonMetadata(FILE)).toBeNull();
    expect(read).not.toHaveBeenCalled();
    expect(await fetchCoreJsonMetadata('https://example.com/forward.json')).toBeNull();
    expect(await fetchCoreJsonMetadata(FILE, 3000, { keepsake: true })).toEqual(file);
  });
  it("its picture isn't borrowed by a stranger's own file", () => {
    const theirs = { name: 'Mine', image: FILE.replace('.json', '.jpg'), attributes: [{ trait_type: 'plate', value: '/relics/memorial/27e60571951cb3d6/candle.jpg' }] };
    const card = cardFromMetadata('a', theirs, 'Mine', FILE.replace('.json', '.jpg'));
    expect([card.imageUri, card.plateUri]).toEqual([undefined, undefined]);
    expect(cardFromMetadata('a', theirs, 'Mine', undefined, { keepsake: true }).imageUri).toBe('/relics/memorial/27e60571951cb3d6/candle.jpg');
  });
});
