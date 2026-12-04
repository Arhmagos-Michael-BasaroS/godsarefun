import { describe, expect, it, vi } from 'vitest';
import { createW1OutcomeFetcher } from '../../src/omens/coingecko';
import { assertPublicCopySafe } from '../../src/omens/copyGuard';
import { handleOmensRequest } from '../../src/omens/handler';
import { SPL_TOKEN_PROGRAM_ID } from '../../src/omens/solanaRpc';
import type { OmensEnv, OmensResponse } from '../../src/omens/types';

const VALID_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const ACTIVE_AUTH = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

function createMemoryKv(): KVNamespace {
  const store = new Map<string, { value: string; metadata: unknown }>();
  return {
    getWithMetadata: vi.fn(async (key: string) => {
      const hit = store.get(key);
      return hit
        ? { value: hit.value, metadata: hit.metadata, cacheStatus: null }
        : { value: null, metadata: null, cacheStatus: null };
    }),
    put: vi.fn(async (key: string, value: string, opts?: { metadata?: unknown }) => {
      store.set(key, { value, metadata: opts?.metadata ?? null });
    }),
  } as unknown as KVNamespace;
}

function createMockFetch(opts?: { rpcError?: boolean }): typeof fetch {
  return vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('solana.com') || url.includes('helius')) {
      if (opts?.rpcError) return new Response('upstream failure', { status: 502 });
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: {
            value: {
              owner: SPL_TOKEN_PROGRAM_ID,
              data: {
                program: 'spl-token',
                parsed: {
                  type: 'mint',
                  info: {
                    mintAuthority: null,
                    freezeAuthority: ACTIVE_AUTH,
                    decimals: 5,
                    supply: '9350000000000000',
                    isInitialized: true,
                  },
                },
              },
            },
          },
        }),
        { status: 200 },
      );
    }

    if (url.endsWith('/info')) {
      return new Response(
        JSON.stringify({
          data: {
            attributes: {
              name: 'Bonk',
              symbol: 'BONK',
              gt_score: 85,
              is_honeypot: 'no',
              holders: { count: 912000, distribution_percentage: { top_10: '29.5' } },
            },
          },
        }),
        { status: 200 },
      );
    }
    if (url.endsWith('/top_holders')) {
      return new Response(
        JSON.stringify({
          data: {
            attributes: {
              holders: [
                { rank: 1, address: 'Pool1111111111111111111111111111111111111111', label: 'Raydium Pool', percentage: '12.4' },
              ],
            },
          },
        }),
        { status: 200 },
      );
    }
    if (url.includes('/pools')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'solana_p1',
              attributes: {
                name: 'BONK / SOL',
                reserve_in_usd: '4100000',
                volume_usd: { h24: '1850000' },
                pool_created_at: '2023-02-01T00:00:00Z',
                transactions: { h24: { buys: 2400, sells: 1900, buyers: 800, sellers: 700 } },
              },
            },
          ],
        }),
        { status: 200 },
      );
    }
    return new Response('{}', { status: 404 });
  }) as unknown as typeof fetch;
}

describe('handleOmensRequest worker handler', () => {
  it('returns canonical OmensResponse on ?mint= and /api/omens/<mint>, caching MISS -> HIT -> STALE', async () => {
    let clockMs = Date.parse('2026-12-04T12:00:00Z');
    const kv = createMemoryKv();
    const env: OmensEnv = {
      COINGECKO_API_KEY: 'test-cg-key',
      ALLOWED_ORIGINS: 'http://localhost:5173',
      CG_CACHE: kv,
    };
    const pending: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => pending.push(p) };

    const res1 = await handleOmensRequest(
      new Request(`https://api.example/api/omens?mint=${VALID_MINT}`, {
        headers: { Origin: 'http://localhost:5173' },
      }),
      env,
      ctx,
      { fetchFn: createMockFetch(), now: () => clockMs },
    );
    await Promise.all(pending);

    expect(res1.status).toBe(200);
    expect(res1.headers.get('X-Cache')).toBe('MISS');
    expect(res1.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
    expect(res1.headers.get('X-Data-Attribution')).toBe('Data by Coingecko API');

    const body1 = (await res1.json()) as OmensResponse;
    expect(body1.mint).toBe(VALID_MINT);
    expect(body1.symbol).toBe('BONK');
    expect(body1.authorities).toEqual({
      status: 'ok',
      mintAuthority: null,
      freezeAuthority: ACTIVE_AUTH,
      source: 'solana-rpc',
      mint: { value: null, status: 'ok', source: 'solana-rpc' },
      freeze: { value: ACTIVE_AUTH, status: 'ok', source: 'solana-rpc' },
    });
    expect(body1.cards.map((c) => c.id)).toEqual(['authorities', 'holders', 'market_health']);
    expect(body1.attribution.label).toBe('Data by Coingecko API');
    assertPublicCopySafe(body1);

    // 20 seconds later -> HIT preserving original timestamp
    clockMs += 20_000;
    const res2 = await handleOmensRequest(
      new Request(`https://api.example/api/omens/${VALID_MINT}`),
      env,
      ctx,
      { fetchFn: createMockFetch({ rpcError: true }), now: () => clockMs },
    );
    expect(res2.status).toBe(200);
    expect(res2.headers.get('X-Cache')).toBe('HIT');
    const body2 = (await res2.json()) as OmensResponse;
    expect(body2.attribution.updatedAtIso).toBe('2026-12-04T12:00:00.000Z');

    // 5 minutes later + total upstream failure -> serves STALE
    clockMs += 300_000;
    const failFetch = vi.fn(async () => new Response('down', { status: 503 })) as unknown as typeof fetch;
    const res3 = await handleOmensRequest(
      new Request(`https://api.example/api/omens?mint=${VALID_MINT}`),
      env,
      ctx,
      { fetchFn: failFetch, now: () => clockMs },
    );
    expect(res3.status).toBe(200);
    expect(res3.headers.get('X-Cache')).toBe('STALE');
  });

  it('enforces CORS allowlist, HTTP method, mint validation, cluster validation, and rate limits', async () => {
    const env: OmensEnv = { ALLOWED_ORIGINS: 'https://godsare.fun' };

    const preflightAllowed = await handleOmensRequest(
      new Request('https://api.example/api/omens', {
        method: 'OPTIONS',
        headers: { Origin: 'https://godsare.fun' },
      }),
      env,
    );
    expect(preflightAllowed.status).toBe(204);
    expect(preflightAllowed.headers.get('Access-Control-Allow-Origin')).toBe('https://godsare.fun');

    const preflightDisallowed = await handleOmensRequest(
      new Request('https://api.example/api/omens', {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example' },
      }),
      env,
    );
    expect(preflightDisallowed.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const postRes = await handleOmensRequest(
      new Request(`https://api.example/api/omens?mint=${VALID_MINT}`, { method: 'POST' }),
      env,
    );
    expect(postRes.status).toBe(405);

    const badMint = await handleOmensRequest(
      new Request('https://api.example/api/omens?mint=badmint'),
      env,
    );
    expect(badMint.status).toBe(400);

    const badCluster = await handleOmensRequest(
      new Request(`https://api.example/api/omens?mint=${VALID_MINT}&cluster=testnet`),
      env,
    );
    expect(badCluster.status).toBe(400);

    const limitedRes = await handleOmensRequest(
      new Request(`https://api.example/api/omens?mint=${VALID_MINT}`, {
        headers: { 'CF-Connecting-IP': '192.0.2.1' },
      }),
      {
        ...env,
        RATE_LIMITER: { limit: vi.fn(async () => ({ success: false })) },
      },
    );
    expect(limitedRes.status).toBe(429);
  });

  it('fails closed with 500 on untrusted COINGECKO_API_BASE without leaking keys or URLs', async () => {
    const res = await handleOmensRequest(
      new Request(`https://api.example/api/omens?mint=${VALID_MINT}`),
      {
        COINGECKO_API_KEY: 'test-secret-cg-key',
        COINGECKO_API_BASE: 'https://attacker.example/v3',
      },
    );
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain('test-secret-cg-key');
    expect(text).not.toContain('attacker.example');
  });

  it('propagates real W1 cached fetchedAt into attribution.updatedAtIso via createW1OutcomeFetcher', async () => {
    const nowMs = Date.parse('2026-12-04T12:05:00.000Z');
    const cachedAtMs = Date.parse('2026-12-04T12:00:00.000Z');
    const w1Adapter = createW1OutcomeFetcher(async (path, ttl) => {
      if (path.endsWith('/info')) {
        return {
          kind: 'ok',
          cache: 'stale',
          fetchedAt: cachedAtMs,
          ttl,
          body: JSON.stringify({
            data: { attributes: { name: 'Bonk', symbol: 'BONK', gt_score: 82, holders: { count: 1000, distribution_percentage: { top_10: '20' } } } },
          }),
        };
      }
      if (path.endsWith('/top_holders')) {
        return {
          kind: 'ok',
          cache: 'hit',
          fetchedAt: nowMs - 60_000,
          ttl,
          body: JSON.stringify({ data: { attributes: { holders: [] } } }),
        };
      }
      return {
        kind: 'ok',
        cache: 'hit',
        fetchedAt: nowMs - 30_000,
        ttl,
        body: JSON.stringify({
          data: [
            {
              id: 'solana_p1',
              attributes: {
                name: 'BONK / SOL',
                reserve_in_usd: '500000',
                pool_created_at: '2024-01-01T00:00:00Z',
                transactions: { h24: { buys: 120, sells: 100, buyers: 50, sellers: 40 } },
              },
            },
          ],
        }),
      };
    });

    const res = await handleOmensRequest(
      new Request(`https://api.example/api/omens?mint=${VALID_MINT}`),
      {},
      undefined,
      {
        fetchFn: createMockFetch(),
        cgFetcher: w1Adapter,
        now: () => nowMs,
      },
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as OmensResponse;
    expect(body.attribution).toEqual({
      label: 'Data by Coingecko API',
      updatedAtIso: '2026-12-04T12:00:00.000Z',
    });
  });

  it('hardens against RATE_LIMITER errors (M2), malformed URI percent-encoding (L1), and caching degraded answers (L2)', async () => {
    const kv = createMemoryKv();
    const env: OmensEnv = {
      COINGECKO_API_KEY: 'test-cg-key',
      CG_CACHE: kv,
      RATE_LIMITER: {
        limit: vi.fn(async () => {
          throw new Error('rate limiter binding down');
        }),
      },
    };

    // L1: malformed % encoding yields 400 invalid_mint instead of uncaught URIError
    const malformedRes = await handleOmensRequest(
      new Request('https://api.example/api/omens/%E0%A4%A'),
      env,
    );
    expect(malformedRes.status).toBe(400);
    expect((await malformedRes.json()) as { error: string }).toMatchObject({ error: 'invalid_mint' });

    // M2 + L2: rate limiter fails open, RPC 502 falls back to CG/unknown, degraded response is NOT cached
    const pending: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => pending.push(p) };
    const degradedRes = await handleOmensRequest(
      new Request(`https://api.example/api/omens?mint=${VALID_MINT}`),
      env,
      ctx,
      { fetchFn: createMockFetch({ rpcError: true }) },
    );
    await Promise.all(pending);

    expect(degradedRes.status).toBe(200);
    expect(degradedRes.headers.get('Cache-Control')).toBe('no-store');
    expect((kv.put as unknown as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();

    const degradedBody = (await degradedRes.json()) as OmensResponse;
    expect(degradedBody.authorities.status).toBe('unknown');
    expect(degradedBody.authorities.source).toBe('unknown');

    // Recovery: next request immediately hits healthy RPC instead of serving stale degraded snapshot
    const recoveredRes = await handleOmensRequest(
      new Request(`https://api.example/api/omens?mint=${VALID_MINT}`),
      env,
      ctx,
      { fetchFn: createMockFetch({ rpcError: false }) },
    );
    await Promise.all(pending);

    expect(recoveredRes.status).toBe(200);
    expect(recoveredRes.headers.get('X-Cache')).toBe('MISS');
    expect(recoveredRes.headers.get('Cache-Control')).toBe('public, max-age=30');
    expect((kv.put as unknown as ReturnType<typeof vi.fn>)).toHaveBeenCalledTimes(1);
    const recoveredBody = (await recoveredRes.json()) as OmensResponse;
    expect(recoveredBody.authorities).toEqual({
      status: 'ok',
      mintAuthority: null,
      freezeAuthority: ACTIVE_AUTH,
      source: 'solana-rpc',
      mint: { value: null, status: 'ok', source: 'solana-rpc' },
      freeze: { value: ACTIVE_AUTH, status: 'ok', source: 'solana-rpc' },
    });
  });
});
