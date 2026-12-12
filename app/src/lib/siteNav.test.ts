import { describe, expect, it } from 'vitest';
import { activePlace, navItems } from './siteNav';

describe('site navigation', () => {
  it('keeps "Omens & Shrines" lit inside a Shrine', () => {
    expect(activePlace('/')).toBe('shrines');
    expect(activePlace('/s/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')).toBe('shrines');
  });
  it('knows every Altar, the demo one too', () => {
    expect(activePlace('/a/demo')).toBe('altar');
    expect(activePlace('/a')).toBe('altar');
    expect(activePlace('/about')).toBeNull();
    expect(activePlace('/archive')).toBeNull();
  });
  it('lights "How it works" only on its own section', () => {
    expect(activePlace('/', '#how')).toBe('how');
    expect(activePlace('/s/x', '#how')).toBe('shrines');
  });
  it("links My Altar to the visitor's own Altar", () => {
    const items = navItems('/a/Wallet111', ' (Wal…111)');
    expect(items.map((i) => i.to)).toEqual(['/', '/a/Wallet111', '/#how']);
    expect(items[1].label).toBe('My Altar (Wal…111)');
  });
});
