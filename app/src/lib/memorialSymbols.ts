/**
 * The signs a memorial can carry. A memorial shows the event and a symbol, never a victim (freeze v1.15), so whoever
 * proposes or opens one chooses a sign from here. The first is the one a memorial has when nobody chooses.
 *
 * Stored proposals point to these ids: add new ones, never rename or reuse one.
 */
export interface MemorialSymbol {
  id: string;
  name: string;
  /** A few quiet words, free of any one religion's claim: the same sign means different things to different people. */
  meaning: string;
  statueUri: string;
  thumbUri: string;
}

const sign = (id: string, name: string, meaning: string): MemorialSymbol => ({
  id,
  name,
  meaning,
  statueUri: `/models/heroes/hero_memorial_${id.replaceAll('-', '_')}.glb`,
  thumbUri: `/thumbs/thumb_hero_memorial_${id.replaceAll('-', '_')}.jpg`,
});

export const MEMORIAL_SYMBOLS: readonly MemorialSymbol[] = [
  sign('flame', 'Memorial Flame', 'A light that is kept'),
  sign('dove', 'Dove with an Olive Branch', 'Peace'),
  sign('lantern-trio', 'Three Paper Lanterns', 'A light on the way'),
  sign('candle-wreath', 'Wreath of Candles', 'Remembering together'),
  sign('lotus-bowl', 'White Lotus', 'Stillness'),
  sign('cairn', 'Cairn of River Stones', 'A stone from everyone'),
  sign('bell', 'Remembrance Bell', 'A sound that stays'),
  sign('kintsugi', 'Mended Bowl', 'Broken, and made whole with care'),
  sign('forget-me-not', 'Forget-Me-Not', 'Not forgotten'),
];

export function findMemorialSymbol(id: string | null | undefined): MemorialSymbol {
  return MEMORIAL_SYMBOLS.find((s) => s.id === id) ?? MEMORIAL_SYMBOLS[0];
}
