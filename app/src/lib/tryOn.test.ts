import { describe, expect, it } from 'vitest';
import { buildStaticShopCatalog } from './magicShop';
import { readTryOn, tryOnHref } from './tryOn';

describe('try it on the demo Altar', () => {
  it('leads every relic and decoration of the shop to its own place', () => {
    const pieces = buildStaticShopCatalog().filter((i) => i.category !== 'offering');
    expect(pieces.length).toBeGreaterThan(20);
    for (const piece of pieces) {
      const asked = new URL(piece.tryOnHref!, 'https://godsare.fun');
      expect(asked.pathname).toBe('/a/demo');
      const found = readTryOn(asked.searchParams.get('try'));
      expect(found?.name, piece.id).toBe(piece.title);
      expect(found?.slot, piece.id).toBe(piece.decorSlot);
    }
    for (const offering of buildStaticShopCatalog().filter((i) => i.category === 'offering')) expect(offering.tryOnHref).toBeUndefined();
  });

  it('ignores a link nobody of Us wrote', () => {
    for (const odd of [null, '', 'lanterns', 'lanterns.nope', 'nowhere.toro_granite', 'artifactLeft.phoenix_feather.x', '__proto__.x', tryOnHref('lanterns', '')]) {
      expect(readTryOn(odd), String(odd)).toBeNull();
    }
  });
});
