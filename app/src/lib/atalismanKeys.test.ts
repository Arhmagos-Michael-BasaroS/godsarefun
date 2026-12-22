import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KEY_LABEL, buildKeyShelf } from './atalismanKeys';
import { buildStaticShopCatalog, matchesShopFilter, shopCostLabel } from './magicShop';

describe('the aTalisman-M Keys shelf', () => {
  const keys = buildKeyShelf();

  it('has 8 Keys, each with its own plate and picture on disk', () => {
    expect(new Set(keys.map((k) => k.id)).size).toBe(8);
    for (const k of keys) for (const uri of [k.pictureUri!, k.plateUri!]) expect(existsSync(`public${uri}`), uri).toBe(true);
  });

  it('never looks like something this shop sells: every cost line says real money on mainnet', () => {
    for (const k of keys) {
      expect(k.isLiveOnChain || k.liveListing !== undefined || k.usdCents !== null, k.title).toBe(false);
      expect(shopCostLabel(k)).toBe(KEY_LABEL);
      expect(k.soldElsewhere!.href).toMatch(/^https:\/\/atalisman-m\.michaelism\.org\/vault\.html\?id=\d+$/);
      expect(matchesShopFilter(k, { query: '', maxCents: 1000 }), 'a cost filter must not offer it').toBe(false);
    }
    expect(KEY_LABEL).toMatch(/mainnet.*real money/);
  });

  it('stays apart from the studio works', () => {
    expect(buildStaticShopCatalog().some((i) => i.category === 'key' || i.soldElsewhere)).toBe(false);
  });
});
