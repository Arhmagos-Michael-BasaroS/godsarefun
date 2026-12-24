import { COSMETIC_CATALOG } from '../scene/cosmetics';
import { OFFERING_CATALOG } from '../scene/offerings';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { PublicKey } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import { DEVNET_LIVE_SPACES, DEVNET_QUOTE_SIGNER } from '../config/shrine';
import {
  afterTakingIn,
  buildAltarItems,
  buildLiveShopItems,
  buildStaticShopCatalog,
  findShopItem,
  listingPicture,
  makerLine,
  matchesShopFilter,
  shopCostLabel,
  studioWorkOf,
  validateUnbrandedListing,
  withoutListed,
  type AltarListingRef,
  type LiveRecord,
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
    // A memorial's picture belongs to its keepsakes, which are given and never listed.
    const memorial = 'https://godsare.fun/relics/memorial/27e60571951cb3d6/candle.jpg';
    expect(listingPicture(memorial, null)).toBeUndefined();
    expect(listingPicture('https://example.com/team.json', { image: memorial })).toBeUndefined();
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
    expect(candle.summary).toBe('A small vigil candle. Listed in the BONK_SHRINE · 0 placed so far.'.replace('BONK_SHRINE', DEVNET_LIVE_SPACES[0].name));
    const uri = 'https://example.com/mine.json';
    const [other] = buildLiveShopItems(CONFIG, [record(0, 0, 'Thing', 100n, 0n, uri)], new Map([[uri, { description: 'Anything at all.' }]]));
    expect(other.summary).not.toContain('Anything');
  });
});

describe('validateUnbrandedListing', () => {
  const PICTURE = 'https://godsare.fun/thumbs/thumb_offer_lotus_blossom_bowl.jpg';
  it.each(['Amber Lotus Lantern', 'Cedar Candle', 'Gilded Filigree Beacon', 'Jade Lotus Bowl', 'Crimson Vow Talisman'])('accepts a clean title: %s', (title) => {
    expect(validateUnbrandedListing(title, PICTURE)).toEqual({ valid: true, errors: [] });
  });

  // The title alone decides now: until 24 Dec a note beside it was read too, and then thrown away.
  it.each([
    ['a living public figure', 'Trump Gold Candle'],
    ['a religious figure', 'Buddha Incense'],
    ['a memorial subject', 'Punch Memorial Bell'],
    ['an official brand claim', 'Official Brand Seal'],
    ['a medical promise', 'Bowl That Cures Ailments'],
    ['a financial promise', 'Guaranteed Profit Candle'], // copy-lint-ignore: a refused title
    ['no real title', ' a '],
  ])('rejects %s: %s', (_why, title) => {
    expect(validateUnbrandedListing(title, PICTURE).valid).toBe(false);
  });

  it.each(['http://insecure.example.com/item.png', 'javascript:alert(1)', 'https:', `https://a.example/${'x'.repeat(200)}`])('rejects a link that is not safe or not one: %s', (uri) => {
    expect(validateUnbrandedListing('Cedar Candle', uri).valid).toBe(false);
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

describe('pieces for the Altar in the shop', () => {
  const at = (symbol: string) => DEVNET_LIVE_SPACES.find((s) => s.symbol === symbol)!;
  const listing = (symbol: string, id: bigint, file: string, cost: bigint, over: object = {}): AltarListingRef => ({
    config: CONFIG,
    spaceMeta: at(symbol),
    has: null,
    piece: { id, name: String(readMetadata(file).name), uri: uriOf(file), cost, limit: 100, taken: 12, onSale: true, takenDown: false, network: 1n, creator, ...over } as AltarListingRef['piece'],
  });
  const files = new Map(['phoenix-feather', 'winged-key'].map((f) => [uriOf(f), readMetadata(f)]));
  const items = buildAltarItems(
    [listing('PYTH', 4n, 'winged-key', 10_000n), listing('LIGHT', 9n, 'phoenix-feather', 250_000n), listing('ORCA', 2n, 'winged-key', 10_000n), listing('SING', 3n, 'hourglass', 50_000n, { onSale: false })],
    files,
  );

  it('stand there once each, the great one first, and what rests is not shown', () => {
    expect(items.map((i) => [i.title, i.altar!.length, shopCostLabel(i)])).toEqual([['Phoenix Feather', 1, '250,000 Grace'], ['Winged Key', 2, '10,000 Embers']]);
    expect(items[0].summary).toContain('Only in the Temple of Light.');
    expect(items[1].summary).toContain('In 2 spaces.');
    expect(findShopItem(items, 'altar-orca-2')?.title).toBe('Winged Key');
    // A link to the old preview leads to the piece, now that it can be had.
    expect(findShopItem(items, 'relic-phoenix_feather')?.id).toBe('altar-light-9');
    expect(items[0].tryOnHref).toBe('/a/demo?try=artifactLeft.phoenix_feather');
  });
  it('after a take, only that space has less, and only that piece one more taken', () => {
    const rows = [listing('LIGHT', 1n, 'light-seal', 10_000n), listing('LIGHT', 9n, 'phoenix-feather', 250_000n), listing('PYTH', 1n, 'winged-key', 10_000n)].map((l) => ({ ...l, has: 12_000n }));
    expect(afterTakingIn(rows, at('LIGHT').spaceId, 1n).map((l) => [l.has, l.piece.taken])).toEqual([[2_000n, 13], [2_000n, 12], [12_000n, 12]]);
  });
  it('stand on the stage as Our own sculpture, found by Our file and never by the name', () => {
    expect(items[0].glbUri).toMatch(/phoenix_feather/);
    expect(items[0].richUri).toBeTruthy();
    expect(studioWorkOf('https://godsare.fun.evil.example/relics/phoenix-feather.json')).toBeUndefined();
    expect(studioWorkOf('https://example.com/relics/phoenix-feather.json')).toBeUndefined();
    expect(studioWorkOf(uriOf('vigil-candle'))).toBeUndefined();
  });
  it('a stranger who links to Our file gets neither Our name, nor Our sculpture, nor Our visitors', () => {
    const stranger = new PublicKey(new Uint8Array(32).fill(5));
    const address = `${stranger.toBase58().slice(0, 4)}...${stranger.toBase58().slice(-4)}`;
    const both = buildAltarItems([listing('LIGHT', 4n, 'phoenix-feather', 250_000n, { creator: stranger }), listing('LIGHT', 9n, 'phoenix-feather', 250_000n)], files);
    expect(both.map((i) => [i.altar!.length, i.altar![0].piece.id, makerLine(i), Boolean(i.glbUri)])).toEqual([
      [1, 4n, `Listed by ${address}, not by Us.`, false],
      [1, 9n, 'Made by godsare.fun', true],
    ]);
    expect(both[0].summary).toBe('Only in the Temple of Light.');
    expect([both[0].card?.lore, both[1].card?.lore]).toEqual([undefined, expect.stringContaining('A godsare.fun piece')]);
    expect(findShopItem(both, 'relic-phoenix_feather')?.id).toBe('altar-light-9');
    // The same with an offering: Our own preview stays, and its links don't lead to the stranger.
    const honey = record(0, 1, 'Jar of Golden Honey', 200n, 0n, uriOf('honey-jar'));
    const theirs = buildLiveShopItems(CONFIG, [{ ...honey, item: { ...honey.item, creator: stranger } }], new Map([[uriOf('honey-jar'), readMetadata('honey-jar')]]));
    expect(makerLine(theirs[0])).toBe(`Listed by ${address}, not by Us.`);
    expect(makerLine(chainItems()[0])).toBe('Made by godsare.fun');
    expect([theirs[0].glbUri, theirs[0].workId, theirs[0].summary]).toEqual([undefined, undefined, `Listed in the ${DEVNET_LIVE_SPACES[0].name} · 0 placed so far.`]);
    expect(withoutListed(buildStaticShopCatalog(), theirs).some((i) => i.id === 'offer-honey_jar')).toBe(true);
  });
  it('the same piece listed again in the same space has a tile of its own', () => {
    const again = buildAltarItems([listing('LIGHT', 1n, 'phoenix-feather', 250_000n, { taken: 100 }), listing('LIGHT', 9n, 'phoenix-feather', 250_000n)], files);
    expect(again.map((i) => i.id)).toEqual(['altar-light-1', 'altar-light-9']);
  });
  it('a listed work is not among the previews too', () => {
    const studio = buildStaticShopCatalog();
    const honey = buildLiveShopItems(CONFIG, [record(0, 1, 'Jar of Golden Honey', 200n, 0n, uriOf('honey-jar'))]);
    const left = withoutListed(studio, [...items, ...honey]);
    expect(studio.filter((i) => !left.includes(i)).map((i) => i.id).sort()).toEqual(['offer-honey_jar', 'relic-phoenix_feather', 'relic-winged_key']);
  });
  it('every new file on disk belongs to a work of Ours, has its picture, and says so itself', () => {
    const slugs = readdirSync('public/relics').filter((f) => f.endsWith('.jpg')).map((f) => f.replace('.jpg', ''));
    expect(slugs.length).toBe(19);
    for (const slug of slugs) {
      const file = readMetadata(slug);
      expect(studioWorkOf(uriOf(slug))?.title, slug).toBeTruthy();
      expect(file.image, slug).toBe(`https://godsare.fun/relics/${slug}.jpg`);
      expect(Buffer.byteLength(String(file.name)), slug).toBeLessThanOrEqual(32);
      expect(String(file.description), slug).toMatch(/no real money\.$/);
    }
  });
});
