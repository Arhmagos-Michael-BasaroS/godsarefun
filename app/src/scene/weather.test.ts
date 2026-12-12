import { describe, expect, it } from 'vitest';
import { getPresetWeather, weatherFromOhlcv, type OhlcvCandle } from './weather';

describe('weatherFromOhlcv', () => {
  it('derives bounded momentum, turbulence, liquidityDepth, and 48 ridge points', () => {
    const candles: OhlcvCandle[] = Array.from({ length: 48 }, (_, i) => ({
      ts: i * 3600,
      open: 100 + i,
      high: 102 + i,
      low: 99 + i,
      close: 100 + i * 2,
      volume: 5000,
    }));
    const w = weatherFromOhlcv(candles, 1_500_000);
    expect(w.momentum).toBeGreaterThan(0.3);
    expect(w.momentum).toBeLessThanOrEqual(1);
    expect(w.turbulence).toBeGreaterThanOrEqual(0);
    expect(w.turbulence).toBeLessThanOrEqual(1);
    expect(w.liquidityDepth).toBeGreaterThan(0);
    expect(w.ridge).toHaveLength(48);
  });

  it('generates distinct preset weather profiles', () => {
    expect(getPresetWeather('rising').mood).toBe('aurora');
    expect(getPresetWeather('calm').mood).toBe('calm');
    expect(getPresetWeather('falling').mood).toBe('ember');
    expect(getPresetWeather('storm').mood).toBe('storm');
  });
});
