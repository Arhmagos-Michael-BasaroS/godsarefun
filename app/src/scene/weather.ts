import type { SkyWeather } from './types';

export interface OhlcvCandle {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type MarketPresetId = 'rising' | 'calm' | 'falling' | 'storm';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Converts up to 48 hourly OHLCV candles and pool liquidity USD into C1/C2 SkyWeather:
 * - momentum in [-1, 1] from log-return across window
 * - turbulence in [0, 1] from return stdev
 * - ridge: 48 normalized closes in [0, 1] driving far horizon mountain heights
 */
export function weatherFromOhlcv(candles: OhlcvCandle[], liquidityUsd: number): SkyWeather {
  if (!candles.length) {
    return {
      momentum: 0,
      liquidityDepth: clamp(Math.log10(Math.max(1, liquidityUsd)) / 7, 0, 1),
      mood: 'calm',
      turbulence: 0.12,
      ridge: Array.from({ length: 48 }, (_, i) => 0.35 + 0.12 * Math.sin(i * 0.28)),
    };
  }

  const slice = candles.slice(-48);
  const first = Math.max(1e-9, slice[0].close);
  const last = Math.max(1e-9, slice[slice.length - 1].close);
  const logRet = Math.log(last / first);
  const momentum = clamp(Math.tanh(logRet * 2.8), -1, 1);

  const rets: number[] = [];
  for (let i = 1; i < slice.length; i++) {
    const prev = Math.max(1e-9, slice[i - 1].close);
    const curr = Math.max(1e-9, slice[i].close);
    rets.push(Math.log(curr / prev));
  }
  const mean = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const variance = rets.length
    ? rets.reduce((acc, r) => acc + (r - mean) ** 2, 0) / rets.length
    : 0;
  const turbulence = clamp(Math.sqrt(variance) * 14.0, 0, 1);

  let lo = Infinity;
  let hi = -Infinity;
  for (const c of slice) {
    if (c.close < lo) lo = c.close;
    if (c.close > hi) hi = c.close;
  }
  const span = Math.max(1e-9, hi - lo);
  const normalized = slice.map((c) => clamp((c.close - lo) / span, 0.08, 0.96));
  const ridge: number[] = [];
  for (let i = 0; i < 48; i++) {
    const srcIdx = Math.min(normalized.length - 1, Math.floor((i / 48) * normalized.length));
    ridge.push(normalized[srcIdx]);
  }

  const liquidityDepth = clamp(Math.log10(Math.max(100, liquidityUsd) / 1000) / 4.2, 0.05, 1);

  let mood: SkyWeather['mood'] = 'calm';
  if (turbulence > 0.68) mood = 'storm';
  else if (momentum > 0.35) mood = 'aurora';
  else if (momentum < -0.3) mood = 'ember';

  return { momentum, liquidityDepth, mood, turbulence, ridge };
}

export function getPresetWeather(preset: MarketPresetId): SkyWeather {
  const baseCandles: OhlcvCandle[] = [];
  let level = 100;
  for (let i = 0; i < 48; i++) {
    const drift =
      preset === 'rising'
        ? 0.015
        : preset === 'falling'
          ? -0.014
          : preset === 'storm'
            ? (i % 2 === 0 ? 0.075 : -0.082)
            : 0.002 * Math.sin(i * 0.4);
    const wave =
      preset === 'storm'
        ? 0.04 * Math.sin(i * 1.9)
        : 0.008 * Math.sin(i * 0.55 + (preset === 'rising' ? 0.3 : 1.1));
    level = Math.max(12, level * Math.exp(drift + wave));
    baseCandles.push({
      ts: i * 3600,
      open: level * 0.99,
      high: level * 1.03,
      low: level * 0.97,
      close: level,
      volume: 10000 + i * 250,
    });
  }
  const liq = preset === 'rising' ? 2_400_000 : preset === 'storm' ? 420_000 : 880_000;
  const w = weatherFromOhlcv(baseCandles, liq);
  if (preset === 'rising') w.mood = 'aurora';
  if (preset === 'calm') w.mood = 'calm';
  if (preset === 'falling') w.mood = 'ember';
  if (preset === 'storm') w.mood = 'storm';
  return w;
}
