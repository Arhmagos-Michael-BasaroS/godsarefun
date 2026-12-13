import { describe, expect, it } from 'vitest';
import { readQuality, saveQuality } from './quality';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("the visitor's graphics quality", () => {
  it('starts on Auto, remembers a choice, and ignores anything unknown', () => {
    const m = memory();
    expect(readQuality(m)).toBe('auto');
    saveQuality('lite', m);
    expect(readQuality(m)).toBe('lite');
    m.setItem('gaf.quality', 'insane');
    expect(readQuality(m)).toBe('auto');
  });
});
