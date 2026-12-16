import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  computeSkyWeatherFromOhlcv,
  explainCardSky,
  fetchSignedSolUsdQuote,
  formatChange24h,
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
    expect(weather.turbulence).toBeGreaterThanOrEqual(0.72);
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

describe('the 24h change on Token Shrine cards', () => {
  it('shows the arrow and the sign, one decimal, a true minus', () => {
    expect(formatChange24h(7.24)).toBe('▲ +7.2%');
    expect(formatChange24h(-12.43)).toBe('▼ \u221212.4%');
    expect(formatChange24h(5)).toBe('▲ +5.0%');
  });

  it('shows a flat day without an arrow, and a dash when there is no data', () => {
    expect(formatChange24h(0.04)).toBe('0.0%');
    expect(formatChange24h(-0.04)).toBe('0.0%');
    expect(formatChange24h(null)).toBe('—');
    expect(formatChange24h(Number.NaN)).toBe('—');
  });

  it('lets the sky pill explain itself in words', () => {
    expect(explainCardSky('Restless sky', -12.43)).toBe(
      'Restless sky: down 12.4% in 24 hours (±5% turns the sky)',
    );
    expect(explainCardSky('Golden sky', 7.2)).toBe('Golden sky: up 7.2% in 24 hours (±5% turns the sky)');
    expect(explainCardSky('Calm sky', 0.01)).toBe('Calm sky: flat in 24 hours (±5% turns the sky)');
    expect(explainCardSky('Calm sky', null)).toBe('Calm sky: no 24h change yet (±5% turns the sky)');
  });

  it('turns the card sky at ±5%, the same line the words name', () => {
    const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
    const shrineWith = (h24: string | null) =>
      parsePoolsEnvelope({
        meta: { source: 'CoinGecko', fetched_at: '2026-12-15T05:00:00.000Z', age_s: 1, cache: 'hit' as const },
        data: {
          data: [
            {
              id: 'solana_pool',
              attributes: {
                address: 'PoolDeep11111111111111111111111111111111111',
                reserve_in_usd: '50000',
                price_change_percentage: { h24 },
              },
              relationships: { base_token: { data: { id: `solana_${mint}` } } },
            },
          ],
          included: [{ id: `solana_${mint}`, attributes: { address: mint, symbol: 'BONK', name: 'Bonk' } }],
        },
      } as never)[0];
    expect(shrineWith('5')?.mood).toBe('aurora');
    expect(shrineWith('4.94')?.mood).toBe('calm'); // shown as +4.9%: still Calm
    expect(shrineWith('-5')?.mood).toBe('ember');
    expect(shrineWith(null)?.mood).toBe('calm');
  });

  it('turns the sky on the shown number, so a card never reads "Calm sky: up 5.0%"', () => {
    const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
    const moodAt = (h24: string) =>
      parsePoolsEnvelope({
        meta: { source: 'CoinGecko', fetched_at: '2026-12-15T05:00:00.000Z', age_s: 1, cache: 'hit' as const },
        data: {
          data: [
            {
              id: 'solana_pool',
              attributes: { address: 'PoolDeep11111111111111111111111111111111111', reserve_in_usd: '50000', price_change_percentage: { h24 } },
              relationships: { base_token: { data: { id: `solana_${mint}` } } },
            },
          ],
          included: [{ id: `solana_${mint}`, attributes: { address: mint, symbol: 'BONK', name: 'Bonk' } }],
        },
      } as never)[0]?.mood;
    for (const v of ['4.96', '4.95']) {
      expect(formatChange24h(Number(v))).toBe('▲ +5.0%');
      expect(moodAt(v)).toBe('aurora');
    }
    for (const v of ['-4.96', '-4.95']) {
      expect(formatChange24h(Number(v))).toBe('▼ \u22125.0%');
      expect(moodAt(v)).toBe('ember');
    }
    expect(formatChange24h(4.94)).toBe('▲ +4.9%');
    expect(moodAt('4.94')).toBe('calm');
    expect(moodAt('-4.94')).toBe('calm');
  });
});

describe('Worker /api/quote signed quote parser', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('decodes hex and base64 64-byte signatures cleanly', async () => {
    const signer = '7oocVEXgd2NALhgU7ZWy2hgNHQp77UN17R9RFsDm8kH7';
    const hexSig = 'ab'.repeat(64);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            sol_usd_micro: '185000000',
            expires_at: 1800000000,
            signature_hex: hexSig,
            quote_signer: signer,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const qHex = await fetchSignedSolUsdQuote();
    expect(qHex.solUsdMicro).toBe(185_000_000n);
    expect(qHex.expiresAt).toBe(1_800_000_000n);
    expect(qHex.signature).toHaveLength(64);
    expect(qHex.signature[0]).toBe(0xab);
    expect(qHex.quoteSigner).toBe(signer);

    const b64Sig = btoa(String.fromCharCode(...new Uint8Array(64).fill(7)));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            sol_usd_micro: 200_000_000,
            expires_at: 1800000120,
            signature_b64: b64Sig,
            quote_signer: signer,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const qB64 = await fetchSignedSolUsdQuote();
    expect(qB64.solUsdMicro).toBe(200_000_000n);
    expect(qB64.signature[63]).toBe(7);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: {
              sol_usd_micro: '195000000',
              expires_at: 1800000240,
              signature_hex: hexSig,
              quote_signer: signer,
            },
            meta: {
              fetched_at: '2026-12-04T19:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const qEnv = await fetchSignedSolUsdQuote();
    expect(qEnv.solUsdMicro).toBe(195_000_000n);
    expect(qEnv.expiresAt).toBe(1_800_000_240n);
    expect(qEnv.quoteSigner).toBe(signer);
    expect(qEnv.fetchedAtIso).toBe('2026-12-04T19:00:00.000Z');
  });

  it('rejects out-of-range SOL/USD quote rates', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            sol_usd_micro: 500,
            expires_at: 1800000000,
            signature_hex: '00'.repeat(64),
            quote_signer: '7oocVEXgd2NALhgU7ZWy2hgNHQp77UN17R9RFsDm8kH7',
          }),
          { status: 200 }
        )
      )
    );
    await expect(fetchSignedSolUsdQuote()).rejects.toThrow(/out of bounds/i);
  });
});
