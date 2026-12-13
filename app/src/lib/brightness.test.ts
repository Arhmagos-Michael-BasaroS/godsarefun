import { describe, expect, it } from 'vitest';
import { BRIGHTNESS_MAX, BRIGHTNESS_MIN, clampBrightness, readBrightness, saveBrightness } from './brightness';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("the visitor's brightness", () => {
  it('starts at 100 % and is remembered for every scene', () => {
    const m = memory();
    expect(readBrightness(m)).toBe(1);
    saveBrightness(1.4, m);
    expect(readBrightness(m)).toBe(1.4);
  });
  it('stays within its range, whatever is stored', () => {
    expect(clampBrightness(9)).toBe(BRIGHTNESS_MAX);
    expect(clampBrightness(0)).toBe(BRIGHTNESS_MIN);
    expect(clampBrightness(Number.NaN)).toBe(1);
    const m = memory();
    m.setItem('gaf.brightness', 'bright!');
    expect(readBrightness(m)).toBe(1);
  });
});
