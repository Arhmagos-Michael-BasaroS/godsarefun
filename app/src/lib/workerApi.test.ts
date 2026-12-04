import { describe, expect, it } from 'vitest';
import {
  computeSkyWeatherFromOhlcv,
  formatCompactUsd,
  formatUsdToSol,
  parsePoolsEnvelope,
} from './workerApi';
import { resolveAuthorityState, type OmensAuthorities } from '../types/omens';

describe('W1 pool envelope parser', () => {
  it('parses included tokens, skips WSOL, and keeps deepest pool per mint', () => {
    const bonkMint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
    const wsolMint = 'So11111111111111111111111111111111111111112';

    const envelope = {
      meta: {
        source: 'CoinGecko',
        fetched_at: '2026-12-04T01:00:00.000Z',
        age_s: 5,
        cache: 'hit' as const,
      },
      data: {
        data: [
          {
            id: 'solana_pool_small',
            attributes: {
              address: 'PoolSmall1111111111111111111111111111111111',
              name: 'BONK / SOL',
              reserve_in_usd: '12000',
              volume_usd: { h24: '4500' },
              price_change_percentage: { h24: '8.5' },
              pool_created_at: '2024-01-01T00:00:00Z',
            },
            relationships: {
              base_token: { data: { id: `solana_${bonkMint}` } },
              quote_token: { data: { id: `solana_${wsolMint}` } },
            },
          },
          {
            id: 'solana_pool_deep',
            attributes: {
              address: 'PoolDeep11111111111111111111111111111111111',
              name: 'BONK / USDC',
              reserve_in_usd: '4100000',
              volume_usd: { h24: '920000' },
              price_change_percentage: { h24: '6.2' },
              pool_created_at: '2023-12-25T00:00:00Z',
            },
            relationships: {
              base_token: { data: { id: `solana_${bonkMint}` } },
              quote_token: { data: { id: `solana_${wsolMint}` } },
            },
          },
        ],
        included: [
          {
            id: `solana_${bonkMint}`,
            attributes: {
              address: bonkMint,
              name: 'Bonk',
              symbol: 'BONK',
              image_url: 'https://example.com/bonk.png',
            },
          },
        ],
      },
    };

    const result = parsePoolsEnvelope(envelope);
    expect(result).toHaveLength(1);
    expect(result[0].mint).toBe(bonkMint);
    expect(result[0].poolAddress).toBe('PoolDeep11111111111111111111111111111111111');
    expect(result[0].symbol).toBe('BONK');
    expect(result[0].mood).toBe('aurora');
    expect(result[0].imageUrl).toBe('https://example.com/bonk.png');
  });
});

describe('OHLCV market sky mapping', () => {
  it('orders candles oldest-to-newest for C1 ridge and computes aurora mood on steady climb', () => {
    const newestFirst = [
      [1700003600, 1.2, 1.25, 1.18, 1.24, 5000],
      [1700000000, 1.0, 1.12, 0.99, 1.1, 4200],
      [1699996400, 0.95, 1.02, 0.94, 1.0, 3800],
    ];
    const weather = computeSkyWeatherFromOhlcv(newestFirst, 2_500_000);
    expect(weather.ridge).toEqual([0, 0.4167, 1]);
    expect(weather.momentum).toBeGreaterThan(0.5);
    expect(weather.mood).toBe('aurora');
    expect(weather.liquidityDepth).toBeGreaterThan(0.7);
  });

  it('switches to storm mood when candle restlessness is extreme', () => {
    const volatileRows = [
      [6, 1, 1, 1, 1.5, 100],
      [5, 1, 1, 1, 0.9, 100],
      [4, 1, 1, 1, 1.4, 100],
      [3, 1, 1, 1, 0.8, 100],
      [2, 1, 1, 1, 1.3, 100],
      [1, 1, 1, 1, 1.0, 100],
    ];
    const weather = computeSkyWeatherFromOhlcv(volatileRows, 50_000);
    expect(weather.mood).toBe('storm');
    expect(weather.volatility).toBeGreaterThanOrEqual(0.72);
  });
});

describe('M1 authority state resolution', () => {
  it('never reports unknown authorities as revoked even when values are null', () => {
    const unknownAuth: OmensAuthorities = {
      status: 'unknown',
      mintAuthority: null,
      freezeAuthority: null,
      source: 'unknown',
    };
    expect(resolveAuthorityState(unknownAuth, 'mint')).toEqual({
      state: 'unknown',
      authority: null,
      source: 'unknown',
    });
    expect(resolveAuthorityState(unknownAuth, 'freeze')).toEqual({
      state: 'unknown',
      authority: null,
      source: 'unknown',
    });
  });

  it('supports per-authority hybrid results when RPC failed and Coingecko partial data exists', () => {
    const hybridAuth: OmensAuthorities = {
      status: 'unknown',
      mintAuthority: null,
      freezeAuthority: null,
      source: 'coingecko',
      mint: { value: null, status: 'ok', source: 'coingecko' },
      freeze: { value: null, status: 'unknown', source: 'unknown' },
    };
    expect(resolveAuthorityState(hybridAuth, 'mint')).toEqual({
      state: 'revoked',
      authority: null,
      source: 'coingecko',
    });
    expect(resolveAuthorityState(hybridAuth, 'freeze')).toEqual({
      state: 'unknown',
      authority: null,
      source: 'unknown',
    });
  });

  it('identifies active vs revoked authorities cleanly when status is ok', () => {
    const okAuth: OmensAuthorities = {
      status: 'ok',
      mintAuthority: 'BJE5TestMintAuthority111111111111111111111',
      freezeAuthority: null,
      source: 'solana-rpc',
    };
    expect(resolveAuthorityState(okAuth, 'mint').state).toBe('active');
    expect(resolveAuthorityState(okAuth, 'freeze').state).toBe('revoked');
  });
});

describe('USD and SOL formatting', () => {
  it('formats compact USD and SOL conversion', () => {
    expect(formatCompactUsd(4_100_000)).toBe('$4.10M');
    expect(formatUsdToSol(12, 200)).toBe('~0.0600 SOL');
    expect(formatUsdToSol(12, null)).toBeNull();
  });
});
