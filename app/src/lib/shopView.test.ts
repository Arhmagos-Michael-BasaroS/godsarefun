import { describe, expect, it } from 'vitest';
import { readShopView, saveShopView } from './shopView';

describe('the size of the shop', () => {
  it('is wide until the visitor chooses, and is remembered', () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    expect(readShopView(storage)).toBe('wide');
    saveShopView('compact', storage);
    expect(readShopView(storage)).toBe('compact');
    saveShopView('wide', storage);
    expect(readShopView(storage)).toBe('wide');
  });
  it('works where nothing can be stored', () => {
    const refuse = () => {
      throw new Error('denied');
    };
    expect(readShopView({ getItem: refuse })).toBe('wide');
    expect(() => saveShopView('compact', { setItem: refuse })).not.toThrow();
    expect(readShopView({ getItem: () => 'something else' })).toBe('wide');
  });
});
