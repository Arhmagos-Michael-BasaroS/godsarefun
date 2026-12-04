import { describe, expect, it, vi } from 'vitest';
import {
  COINGECKO_DEMO_BASE,
  COINGECKO_PRO_BASE,
  CoingeckoConfigError,
  type W1CacheOutcome,
  createW1OutcomeFetcher,
  fetchCoingeckoOmensData,
  inferW1RouteTtl,
  normalizeCoingeckoPayloads,
  parseCoingeckoAuthority,
  resolveCoingeckoConfig,
} from '../../src/omens/coingecko';
import { buildOmensResponse } from '../../src/omens/scoring';

describe('coingecko client and null-safe normalizer', () => {
  it('allows only the two official CoinGecko API hosts', () => {
    expect(resolveCoingeckoConfig({ COINGECKO_API_KEY: 'test-cg-key' })).toEqual({
      base: COINGECKO_PRO_BASE,
      header: 'x-cg-pro-api-key',
      key: 'test-cg-key',
    });

    expect(
      resolveCoingeckoConfig({
        COINGECKO_API_KEY: 'test-cg-key',
        COINGECKO_API_BASE: 'https://api.coingecko.com/api/v3/',
      }),
    ).toEqual({
      base: COINGECKO_DEMO_BASE,
      header: 'x-cg-demo-api-key',
      key: 'test-cg-key',
    });

    expect(() =>
      resolveCoingeckoConfig({
        COINGECKO_API_KEY: 'test-cg-key',
        COINGECKO_API_BASE: 'https://evil-proxy.example/api/v3',
      }),
    ).toThrow(CoingeckoConfigError);

    expect(() =>
      resolveCoingeckoConfig({
        COINGECKO_API_BASE: 'https://evil-proxy.example/api/v3',
      }),
    ).toThrow(CoingeckoConfigError);
  });

  it('normalizes full CoinGecko payloads and sorts pools by liquidity descending', () => {
    const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
    const data = normalizeCoingeckoPayloads({
      mint,
      info: {
        data: {
          attributes: {
            name: 'Bonk',
            symbol: 'BONK',
            gt_score: 84.6,
            is_honeypot: 'no',
            mint_authority: 'no',
            freeze_authority: 'no',
            developer_holding_percentage: '0.5',
            holders: {
              count: 912000,
              distribution_percentage: { top_10: '31.4' },
            },
          },
        },
      },
      topHolders: {
        data: {
          attributes: {
            holders: [
              { rank: 1, address: 'Pool1111111111111111111111111111111111111111', label: 'Raydium Vault', percentage: '14.0' },
              { rank: 2, address: 'Wal2111111111111111111111111111111111111111', label: null, percentage: '4.2' },
            ],
          },
        },
      },
      pools: {
        data: [
          {
            id: 'solana_smallPool',
            attributes: {
              address: 'SmallPool',
              name: 'BONK / USDC',
              reserve_in_usd: '120000',
              volume_usd: { h24: '50000' },
              pool_created_at: '2024-05-01T00:00:00Z',
              transactions: { h24: { buys: 100, sells: 90, buyers: 40, sellers: 35 } },
            },
          },
          {
            id: 'solana_bigPool',
            attributes: {
              address: 'BigPool',
              name: 'BONK / SOL',
              reserve_in_usd: '4100000',
              volume_usd: { h24: '1900000' },
              pool_created_at: '2023-01-01T00:00:00Z',
              transactions: { h24: { buys: 3100, sells: 2200, buyers: 950, sellers: 710 } },
            },
          },
        ],
      },
    });

    expect(data.name).toBe('Bonk');
    expect(data.symbol).toBe('BONK');
    expect(data.gtScore).toBe(84.6);
    expect(data.isHoneypot).toBe(false);
    expect(data.holderCount).toBe(912000);
    expect(data.top10Pct).toBe(31.4);
    expect(data.topHolders[0].isPoolOrProgram).toBe(true);
    expect(data.topHolders[1].isPoolOrProgram).toBe(false);
    expect(data.pools[0].address).toBe('BigPool');
    expect(data.pools[0].liquidityUsd).toBe(4_100_000);
  });

  it('handles completely null/partial CoinGecko payloads safely without throwing', () => {
    const normalized = normalizeCoingeckoPayloads({
      info: {
        data: {
          attributes: {
            name: null,
            symbol: null,
            gt_score: null,
            is_honeypot: 'unknown',
            mint_authority: null,
            freeze_authority: null,
            holders: { count: null, distribution_percentage: { top_10: null } },
          },
        },
      },
      topHolders: null,
      pools: { data: [{ id: 'solana_p1', attributes: { reserve_in_usd: null, volume_usd: null, transactions: null } }] },
    });

    expect(normalized.gtScore).toBeNull();
    expect(normalized.holderCount).toBeNull();
    expect(normalized.top10Pct).toBeNull();
    expect(normalized.pools).toHaveLength(1);
    expect(normalized.pools[0].liquidityUsd).toBeNull();
  });

  it('gracefully survives /top_holders 403 and falls back to /trades when 24h pool counts are missing', async () => {
    const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
    const calledPaths: string[] = [];

    const fetcher = vi.fn(async (path: string) => {
      calledPaths.push(path);
      if (path.endsWith('/info')) {
        return {
          ok: true,
          status: 200,
          data: {
            data: {
              attributes: {
                name: 'Fresh Token',
                symbol: 'FRESH',
                holders: { count: 420, distribution_percentage: { top_10: '24.5' } },
              },
            },
          },
        };
      }
      if (path.endsWith('/top_holders')) {
        return { ok: false, status: 403, data: null };
      }
      if (path.includes('/pools')) {
        return {
          ok: true,
          status: 200,
          data: {
            data: [
              {
                id: 'solana_p1',
                attributes: {
                  name: 'FRESH / SOL',
                  reserve_in_usd: '75000',
                  pool_created_at: '2026-11-10T00:00:00Z',
                  transactions: { h24: null },
                },
              },
            ],
          },
        };
      }
      if (path.endsWith('/trades')) {
        return {
          ok: true,
          status: 200,
          data: {
            data: [
              { attributes: { kind: 'buy' } },
              { attributes: { kind: 'buy' } },
              { attributes: { kind: 'sell' } },
            ],
          },
        };
      }
      return { ok: false, status: 404, data: null };
    });

    const cg = await fetchCoingeckoOmensData(mint, fetcher);
    expect(cg.top10Pct).toBe(24.5);
    expect(cg.partialErrors).toContain('top_holders:403');
    expect(cg.fallbackTradeBuys).toBe(2);
    expect(cg.fallbackTradeSells).toBe(1);
    expect(calledPaths.some((p) => p.endsWith('/trades'))).toBe(true);
  });

  it('never trusts CoinGecko mint_authority="no" or null over deterministic Solana RPC inspection', () => {
    const activeAuth = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
    const cg = normalizeCoingeckoPayloads({
      info: {
        data: {
          attributes: {
            name: 'Sneaky',
            symbol: 'SNK',
            mint_authority: 'no',
            freeze_authority: 'no',
          },
        },
      },
    });

    const response = buildOmensResponse({
      mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      rpc: {
        status: 'ok',
        program: 'spl-token',
        mintAuthority: activeAuth,
        freezeAuthority: null,
        decimals: 6,
        supply: '1000',
        isInitialized: true,
        extensions: {
          permanentDelegate: null,
          transferFeeBps: null,
          defaultAccountState: null,
          transferHookProgram: null,
          mintCloseAuthority: null,
          metadataName: null,
          metadataSymbol: null,
        },
        cluster: 'mainnet-beta',
      },
      cg,
      nowMs: Date.parse('2026-12-04T00:00:00Z'),
    });

    expect(response.authorities).toEqual({
      status: 'ok',
      mintAuthority: activeAuth,
      freezeAuthority: null,
      source: 'solana-rpc',
      mint: { value: activeAuth, status: 'ok', source: 'solana-rpc' },
      freeze: { value: null, status: 'ok', source: 'solana-rpc' },
    });
    expect(response.cards[0].severity).toBe('warning');
    expect(response.cards[0].headline).toContain('Mint authority is still active');
  });

  it('parses CoinGecko /info fallback authority values safely without treating null/unknown as revoked', () => {
    expect(parseCoingeckoAuthority('no')).toEqual({ status: 'ok', value: null });
    expect(parseCoingeckoAuthority('false')).toEqual({ status: 'ok', value: null });
    expect(parseCoingeckoAuthority('yes')).toEqual({ status: 'ok', value: 'active' });
    expect(parseCoingeckoAuthority('BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG')).toEqual({
      status: 'ok',
      value: 'BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG',
    });
    expect(parseCoingeckoAuthority(null)).toEqual({ status: 'unknown', value: null });
    expect(parseCoingeckoAuthority('unknown')).toEqual({ status: 'unknown', value: null });
    expect(parseCoingeckoAuthority(undefined)).toEqual({ status: 'unknown', value: null });
  });

  it('skips trades flagged with is_anomalous=true in /trades fallback', () => {
    const normalized = normalizeCoingeckoPayloads({
      trades: {
        data: [
          { attributes: { kind: 'buy', is_anomalous: false } },
          { attributes: { kind: 'buy', is_anomalous: true } },
          { attributes: { kind: 'sell', is_anomalous: true } },
          { attributes: { kind: 'sell', is_anomalous: false } },
          { attributes: { kind: 'buy' } },
        ],
      },
    });

    expect(normalized.fallbackTradeBuys).toBe(2);
    expect(normalized.fallbackTradeSells).toBe(1);
  });

  it('adapts W1 cachedFetch outcomes with exact W1 TTLs and propagates oldestFetchedAtMs', async () => {
    const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
    const seenTtls: Array<{ path: string; ttl: number }> = [];
    const tInfo = Date.parse('2026-12-04T02:55:00.000Z');
    const tPools = Date.parse('2026-12-04T02:59:00.000Z');
    const tTrades = Date.parse('2026-12-04T02:58:00.000Z');

    const adapter = createW1OutcomeFetcher(async (path, ttl): Promise<W1CacheOutcome> => {
      seenTtls.push({ path, ttl });
      if (path.endsWith('/info')) {
        return {
          kind: 'ok',
          cache: 'stale',
          fetchedAt: tInfo,
          ttl,
          body: JSON.stringify({
            data: { attributes: { name: 'Bonk', symbol: 'BONK', holders: { count: 500, distribution_percentage: { top_10: '25' } } } },
          }),
        };
      }
      if (path.endsWith('/top_holders')) {
        return { kind: 'not_found' };
      }
      if (path.includes('/pools')) {
        return {
          kind: 'ok',
          cache: 'hit',
          fetchedAt: tPools,
          ttl,
          body: JSON.stringify({
            data: [
              {
                id: 'solana_p1',
                attributes: { name: 'BONK / SOL', reserve_in_usd: '120000', transactions: { h24: null } },
              },
            ],
          }),
        };
      }
      if (path.endsWith('/trades')) {
        return {
          kind: 'ok',
          cache: 'miss',
          fetchedAt: tTrades,
          ttl,
          body: JSON.stringify({
            data: [
              { attributes: { kind: 'buy', is_anomalous: false } },
              { attributes: { kind: 'sell', is_anomalous: true } },
            ],
          }),
        };
      }
      return { kind: 'error', status: 503, error: 'upstream_rate_limited', retryAfter: '30' };
    });

    const data = await fetchCoingeckoOmensData(mint, adapter);
    expect(seenTtls).toEqual([
      { path: `/onchain/networks/solana/tokens/${mint}/info`, ttl: 600 },
      { path: `/onchain/networks/solana/tokens/${mint}/top_holders`, ttl: 300 },
      { path: `/onchain/networks/solana/tokens/${mint}/pools?include=base_token,quote_token&page=1`, ttl: 120 },
      { path: `/onchain/networks/solana/tokens/${mint}/trades`, ttl: 30 },
    ]);
    expect(inferW1RouteTtl('/onchain/networks/solana/tokens/abc')).toBe(60);
    expect(data.oldestFetchedAtMs).toBe(tInfo);
    expect(data.partialErrors).toEqual(['top_holders:404']);
    expect(data.fallbackTradeBuys).toBe(1);
    expect(data.fallbackTradeSells).toBe(0);

    const errRes = await adapter('/onchain/networks/solana/tokens/unknown');
    expect(errRes).toEqual({ ok: false, status: 503, data: null });
  });
});
