import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCandles, isLitToday, lightCandle, rememberLit } from './candles';

const answer = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
afterEach(() => vi.unstubAllGlobals());

describe('shared candles', () => {
  it('reads every page at once', async () => {
    answer(200, { candles: { 'punch-vigil': 3 } });
    expect(await fetchCandles()).toEqual({ 'punch-vigil': 3 });
  });

  it('says "not known" instead of showing a wrong number', async () => {
    answer(503, { error: 'candles_unavailable' });
    expect(await fetchCandles()).toBeNull();
    answer(200, { candles: { pesto: -4 } });
    expect(await fetchCandles()).toBeNull();
    answer(200, { candles: { pesto: '12' } });
    expect(await fetchCandles()).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    expect(await fetchCandles()).toBeNull();
    expect(await lightCandle('pesto')).toEqual({ state: 'unavailable' });
  });

  it('tells a lit candle, a full day and a failure apart', async () => {
    answer(200, { slug: 'pesto', counted: true, candles: 8 });
    expect(await lightCandle('pesto')).toEqual({ state: 'lit', candles: 8 });
    answer(429, { slug: 'pesto', counted: false, candles: 8, error: 'enough_for_today' });
    expect(await lightCandle('pesto')).toEqual({ state: 'enough', candles: 8 });
    answer(429, { error: 'rate_limited' });
    expect(await lightCandle('pesto')).toEqual({ state: 'unavailable' });
  });

  it('remembers this device’s candle until the UTC day ends, for that page only', () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const evening = Date.parse('2026-12-20T23:59:00Z');
    rememberLit('pesto', evening, store);
    expect(isLitToday('pesto', evening, store)).toBe(true);
    expect(isLitToday('moo-deng', evening, store)).toBe(false);
    expect(isLitToday('pesto', evening + 120_000, store)).toBe(false);
  });
});
