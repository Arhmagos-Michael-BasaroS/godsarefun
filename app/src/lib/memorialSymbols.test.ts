import { existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MEMORIAL_SYMBOLS, findMemorialSymbol } from './memorialSymbols';

describe('the signs of a memorial', () => {
  it.each(MEMORIAL_SYMBOLS.map((s) => [s.id, s] as const))('%s has a light statue and its own picture on disk', (_id, s) => {
    expect(statSync(`public${s.statueUri}`).size).toBeLessThanOrEqual(1024 * 1024);
    expect(existsSync(`public${s.thumbUri}`)).toBe(true);
  });

  it('are all different, and an unknown one falls back to the flame', () => {
    expect(new Set(MEMORIAL_SYMBOLS.map((s) => s.id)).size).toBe(MEMORIAL_SYMBOLS.length);
    for (const raw of [undefined, null, '', 'punch', '<x>']) expect(findMemorialSymbol(raw).id).toBe('flame');
    expect(findMemorialSymbol('dove').name).toContain('Olive');
  });

  it('keep their ids for good: stored proposals point to them', () => {
    expect(MEMORIAL_SYMBOLS.map((s) => s.id)).toEqual([
      'flame', 'dove', 'lantern-trio', 'candle-wreath', 'lotus-bowl', 'cairn', 'bell', 'kintsugi', 'forget-me-not',
    ]);
    for (const { id } of MEMORIAL_SYMBOLS) expect(id).toMatch(/^[a-z0-9-]{1,32}$/);
  });
});
