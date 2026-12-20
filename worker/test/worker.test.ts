import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from '../src/index';
import * as entry from '../src/index';
import { NEGATIVE_TTL_S, STALE_MAX_S, cacheKey } from '../src/cache';
import { resolveRoute } from '../src/routes';

// A fake key that can't trip the repo's secret scan; the suite asserts it never leaves the Worker.
const KEY = 'unit-test-key-not-real';
const PRO = 'https://pro-api.coingecko.com/api/v3';
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const POOL = '31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777';
const NET = '/onchain/networks/solana';

class FakeKV {
  store = new Map<string, { value: string; metadata: unknown; expirationTtl?: number }>();
  failReads = false;
  failWrites = false;
  async getWithMetadata(key: string) {
    if (this.failReads) throw new Error('kv read down');
    const e = this.store.get(key);
    return e ? { value: e.value, metadata: e.metadata, cacheStatus: null } : { value: null, metadata: null, cacheStatus: null };
  }
  async put(key: string, value: string, opts?: { expirationTtl?: number; metadata?: unknown }) {
    if (this.failWrites) throw new Error('kv write down');
    this.store.set(key, { value, metadata: opts?.metadata, expirationTtl: opts?.expirationTtl });
  }
  seed(path: string, value: string, ageMs: number, status: 200 | 404 = 200) {
    this.store.set(`cg:v1:${path}`, { value, metadata: { fetched_at: Date.now() - ageMs, status } });
  }
}

type FetchImpl = (url: string, init?: RequestInit) => Promise<Response>;
let kv: FakeKV;
let env: Env;
let upstream: ReturnType<typeof vi.fn<FetchImpl>>;
let pending: Promise<unknown>[];
const seen: { body: string; headers: string }[] = [];

function respondWith(status: number, body: string, headers: Record<string, string> = {}) {
  upstream.mockImplementation(async () => new Response(body, { status, headers }));
}

async function call(path: string, init?: RequestInit, extraEnv: Partial<Env> = {}) {
  pending = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => pending.push(p), passThroughOnException() {}, props: {} };
  const res = await worker.fetch(
    new Request('https://worker.test' + path, init) as never,
    { ...env, ...extraEnv },
    ctx as unknown as ExecutionContext,
  );
  await Promise.all(pending);
  const body = await res.clone().text();
  seen.push({ body, headers: JSON.stringify([...res.headers]) });
  return { res, body, json: () => JSON.parse(body) };
}

beforeEach(() => {
  kv = new FakeKV();
  env = {
    CG_CACHE: kv as unknown as KVNamespace,
    COINGECKO_API_KEY: KEY,
    COINGECKO_API_BASE: PRO,
    ALLOWED_ORIGINS: 'http://localhost:5173, https://godsare.fun',
  };
  upstream = vi.fn<FetchImpl>();
  respondWith(200, '{"ok":1}');
  vi.stubGlobal('fetch', upstream);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // The key must never appear in any response body or header, on any path.
  for (const r of seen) {
    expect(r.body).not.toContain(KEY);
    expect(r.headers).not.toContain(KEY);
  }
  seen.length = 0;
});

describe('route table: each public route maps to exactly one verified Coingecko path', () => {
  const cases: [string, string][] = [
    ['/api/cg/sol-usd', '/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true'],
    ['/api/cg/pools/trending', `${NET}/trending_pools?include=base_token,quote_token&page=1&duration=24h`],
    ['/api/cg/pools/trending?duration=1h&page=3', `${NET}/trending_pools?include=base_token,quote_token&page=3&duration=1h`],
    ['/api/cg/pools/new?page=2', `${NET}/new_pools?include=base_token,quote_token&page=2`],
    [`/api/cg/token/${BONK}`, `${NET}/tokens/${BONK}`],
    [`/api/cg/token/${BONK}/info`, `${NET}/tokens/${BONK}/info`],
    [`/api/cg/token/${BONK}/holders`, `${NET}/tokens/${BONK}/top_holders`],
    [`/api/cg/token/${BONK}/pools`, `${NET}/tokens/${BONK}/pools?include=base_token,quote_token&page=1`],
    [`/api/cg/token/${BONK}/trades`, `${NET}/tokens/${BONK}/trades`],
    [`/api/cg/pool/${POOL}/trades`, `${NET}/pools/${POOL}/trades`],
    [`/api/cg/pool/${POOL}/ohlcv/hour`, `${NET}/pools/${POOL}/ohlcv/hour?aggregate=1&limit=100&currency=usd&token=base`],
    [
      `/api/cg/pool/${POOL}/ohlcv/minute?aggregate=15&limit=1000&token=quote`,
      `${NET}/pools/${POOL}/ohlcv/minute?aggregate=15&limit=1000&currency=usd&token=quote`,
    ],
    [`/api/cg/pool/${POOL}/ohlcv/day`, `${NET}/pools/${POOL}/ohlcv/day?aggregate=1&limit=100&currency=usd&token=base`],
  ];
  it.each(cases)('%s → %s', async (path, expected) => {
    const { res } = await call(path);
    expect(res.status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(1);
    const [url, init] = upstream.mock.calls[0];
    expect(url).toBe(PRO + expected);
    expect(url).not.toContain(KEY);
    expect((init?.headers as Record<string, string>)['x-cg-pro-api-key']).toBe(KEY);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('drops parameters the client adds (no upstream param injection, a bounded cache key)', async () => {
    await call('/api/cg/pools/trending?include=dex,network&x_cg_pro_api_key=evil&duration=6h&foo=1');
    expect(upstream.mock.calls[0][0]).toBe(`${PRO}${NET}/trending_pools?include=base_token,quote_token&page=1&duration=6h`);
  });

  it('gives per-route freshness: fast markets short, metadata long', () => {
    const q = new URLSearchParams();
    expect(resolveRoute('sol-usd', q)?.ttl).toBe(30);
    expect(resolveRoute(`token/${BONK}/trades`, q)?.ttl).toBe(30);
    expect(resolveRoute(`token/${BONK}/info`, q)?.ttl).toBe(600);
    expect(resolveRoute(`pool/${POOL}/ohlcv/day`, q)?.ttl).toBe(1800);
  });
});

describe('input validation: 400 before any upstream call', () => {
  it.each([
    ['/api/cg/token/0OIlnotbase58xxxxxxxxxxxxxxxxxxxxxxxx'],
    ['/api/cg/token/short'],
    ['/api/cg/token/..%2F..%2Fsimple%2Fprice'],
    [`/api/cg/token/${BONK}%3Fx=1/info`],
    ['/api/cg/pools/trending?page=11'],
    ['/api/cg/pools/trending?page=0'],
    ['/api/cg/pools/trending?page=abc'],
    ['/api/cg/pools/trending?page=-1'],
    ['/api/cg/pools/new?page=1.5'],
    ['/api/cg/pools/trending?duration=7d'],
    [`/api/cg/pool/${POOL}/ohlcv/week`],
    [`/api/cg/pool/${POOL}/ohlcv/hour?aggregate=7`],
    [`/api/cg/pool/${POOL}/ohlcv/day?aggregate=4`],
    [`/api/cg/pool/${POOL}/ohlcv/hour?limit=1001`],
    [`/api/cg/pool/${POOL}/ohlcv/hour?token=both`],
    [`/api/cg/pool/not-an-address/trades`],
  ])('%s', async (path) => {
    const { res, json } = await call(path);
    expect(res.status).toBe(400);
    expect(json().error).toBe('bad_request');
    expect(upstream).not.toHaveBeenCalled();
  });
});

describe('unknown routes and methods', () => {
  it.each([
    ['/api/cg/'],
    ['/api/cg/simple/price'],
    ['/api/cg/sol-usd/'],
    [`/api/cg/token/${BONK}/info/extra`],
    [`/api/cg/token/${BONK}/holders_chart`],
    [`/api/cg/pool/${POOL}`],
    ['/api/other'],
    ['/'],
  ])('%s → 404', async (path) => {
    const { res } = await call(path);
    expect(res.status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('POST → 405 with Allow', async () => {
    const { res } = await call('/api/cg/sol-usd', { method: 'POST' });
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('GET, OPTIONS');
  });
});

describe('CORS', () => {
  it('preflight from an allowed origin → 204 with the methods', async () => {
    const { res } = await call('/api/cg/sol-usd', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
    expect(res.headers.get('Access-Control-Allow-Methods')).toBe('GET, OPTIONS');
  });
  it('echoes only an exact allowed origin', async () => {
    const ok = await call('/api/cg/sol-usd', { headers: { Origin: 'https://godsare.fun' } });
    expect(ok.res.headers.get('Access-Control-Allow-Origin')).toBe('https://godsare.fun');
    expect(ok.res.headers.get('Vary')).toBe('Origin');
    const bad = await call('/api/cg/sol-usd', { headers: { Origin: 'https://godsare.fun.evil.example' } });
    expect(bad.res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('cache-through (KV)', () => {
  const SOL_PATH = '/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true';

  it('miss → upstream once, stored with fetched_at and the stale window, envelope with badge data', async () => {
    respondWith(200, '{"solana":{"usd":69.34}}');
    const before = Date.now();
    const { res, json } = await call('/api/cg/sol-usd');
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Cache')).toBe('miss');
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=30');
    const body = json();
    expect(body.data).toEqual({ solana: { usd: 69.34 } });
    expect(body.meta.source).toBe('CoinGecko');
    expect(body.meta.cache).toBe('miss');
    expect(body.meta.age_s).toBe(0);
    expect(Date.parse(body.meta.fetched_at)).toBeGreaterThanOrEqual(before - 1000);
    const stored = kv.store.get(cacheKey({ path: SOL_PATH, ttl: 30 }))!;
    expect(stored.value).toBe('{"solana":{"usd":69.34}}');
    expect(stored.expirationTtl).toBe(STALE_MAX_S);
    expect((stored.metadata as { status: number }).status).toBe(200);
  });

  it('hit inside the ttl → no upstream call, real age, remaining max-age', async () => {
    kv.seed(SOL_PATH, '{"solana":{"usd":70}}', 10_000);
    const { res, json } = await call('/api/cg/sol-usd');
    expect(upstream).not.toHaveBeenCalled();
    expect(json().meta.cache).toBe('hit');
    expect(json().meta.age_s).toBe(10);
    expect(json().data.solana.usd).toBe(70);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=20');
  });

  it('past the ttl → refreshed from upstream', async () => {
    kv.seed(SOL_PATH, '{"solana":{"usd":70}}', 31_000);
    respondWith(200, '{"solana":{"usd":71}}');
    const { json } = await call('/api/cg/sol-usd');
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(json().meta.cache).toBe('miss');
    expect(json().data.solana.usd).toBe(71);
    expect(kv.store.get(`cg:v1:${SOL_PATH}`)!.value).toBe('{"solana":{"usd":71}}');
  });

  it.each([
    ['429', () => respondWith(429, 'slow down')],
    ['500', () => respondWith(500, 'boom')],
    ['401', () => respondWith(401, 'bad key')],
    ['non-JSON 200', () => respondWith(200, '<html>')],
    ['network error', () => upstream.mockRejectedValue(new TypeError('fetch failed'))],
  ])('stale-if-error on %s → the last good answer, labelled stale, browser cache 0', async (_n, setup) => {
    kv.seed(SOL_PATH, '{"solana":{"usd":70}}', 100_000);
    setup();
    const { res, json } = await call('/api/cg/sol-usd');
    expect(res.status).toBe(200);
    expect(json().meta.cache).toBe('stale');
    expect(json().meta.age_s).toBe(100);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0');
  });

  it('never serves stale beyond the window', async () => {
    kv.seed(SOL_PATH, '{"solana":{"usd":70}}', (STALE_MAX_S + 1) * 1000);
    respondWith(500, 'boom');
    const { res, json } = await call('/api/cg/sol-usd');
    expect(res.status).toBe(502);
    expect(json().error).toBe('upstream_unavailable');
  });

  it.each([
    [429, 503, 'upstream_rate_limited'],
    [500, 502, 'upstream_unavailable'],
    [503, 502, 'upstream_unavailable'],
    [401, 502, 'upstream_auth'],
    [403, 502, 'upstream_auth'],
    [400, 400, 'upstream_rejected_params'],
  ])('no cache + upstream %i → %i %s, upstream body not echoed', async (up, status, error) => {
    respondWith(up, 'UPSTREAM-SECRET-DETAIL', up === 429 ? { 'retry-after': '12' } : {});
    const { res, body, json } = await call('/api/cg/sol-usd');
    expect(res.status).toBe(status);
    expect(json()).toEqual({ error });
    expect(body).not.toContain('UPSTREAM-SECRET-DETAIL');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    if (up === 429) expect(res.headers.get('Retry-After')).toBe('12');
  });

  it.each([
    ['99999', '300'],
    ['0', '1'],
    ['Wed, 21 Oct 2026 07:28:00 GMT', '30'],
    ['-5', '30'],
    ['', '30'],
  ])('upstream Retry-After %j is clamped to [1, 300] → %s (G3 W1-3)', async (given, expected) => {
    respondWith(429, 'slow down', given === '' ? {} : { 'retry-after': given });
    const { res } = await call('/api/cg/sol-usd');
    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe(expected);
  });

  it.each([['null'], ['123'], ['"ok"'], ['true']])(
    'a 200 whose JSON is not an object (%s) is rejected and never cached (G3 W1-4)',
    async (body) => {
      respondWith(200, body);
      const { res, json } = await call('/api/cg/sol-usd');
      expect(res.status).toBe(502);
      expect(json().error).toBe('upstream_bad_response');
      expect(kv.store.size).toBe(0);
    },
  );

  it('no cache + network error → 502', async () => {
    upstream.mockRejectedValue(new TypeError('fetch failed'));
    const { res } = await call('/api/cg/sol-usd');
    expect(res.status).toBe(502);
  });

  it('non-JSON 200 is never cached', async () => {
    respondWith(200, '<html>maintenance</html>');
    const { res } = await call('/api/cg/sol-usd');
    expect(res.status).toBe(502);
    expect(kv.store.size).toBe(0);
  });

  it('upstream 404 → 404, negative-cached for a minute (random-address spam costs one call)', async () => {
    const path = `/api/cg/token/${BONK}/info`;
    respondWith(404, '{"errors":[{"status":"404"}]}');
    expect((await call(path)).res.status).toBe(404);
    expect(kv.store.get(`cg:v1:${NET}/tokens/${BONK}/info`)!.expirationTtl).toBe(NEGATIVE_TTL_S);
    expect((await call(path)).res.status).toBe(404);
    expect(upstream).toHaveBeenCalledTimes(1);
    kv.seed(`${NET}/tokens/${BONK}/info`, 'null', (NEGATIVE_TTL_S + 1) * 1000, 404);
    respondWith(200, '{"data":{}}');
    expect((await call(path)).res.status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it('a KV read failure degrades to a miss, not an error', async () => {
    kv.failReads = true;
    const { res, json } = await call('/api/cg/sol-usd');
    expect(res.status).toBe(200);
    expect(json().meta.cache).toBe('miss');
  });

  it('a KV write failure still answers 200', async () => {
    kv.failWrites = true;
    const { res } = await call('/api/cg/sol-usd');
    expect(res.status).toBe(200);
  });
});

describe('the entry module', () => {
  // A Durable Object class is the one named export workerd accepts here (checked on the real runtime, 20 Dec 2026).
  it('exports only the default handler and the candle store (workerd refuses to start on any other named export)', () => {
    expect(Object.keys(entry).sort()).toEqual(['CandleBook', 'default']);
  });
});

describe('rate limit, configuration, health', () => {
  it('the per-IP limiter returns 429 before any upstream call', async () => {
    const limit = vi.fn(async () => ({ success: false }));
    const { res } = await call('/api/cg/sol-usd', { headers: { 'CF-Connecting-IP': '203.0.113.7' } }, {
      RATE_LIMITER: { limit } as unknown as RateLimit,
    });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    expect(limit).toHaveBeenCalledWith({ key: '203.0.113.7' });
    expect(upstream).not.toHaveBeenCalled();
  });

  it('a limiter binding error fails open and is logged (G3 W1-3)', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { res } = await call('/api/cg/sol-usd', {}, {
      RATE_LIMITER: { limit: async () => { throw new Error('binding down'); } } as unknown as RateLimit,
    });
    expect(res.status).toBe(200);
    expect(err).toHaveBeenCalled();
  });

  it('passes when the limiter allows', async () => {
    const { res } = await call('/api/cg/sol-usd', {}, {
      RATE_LIMITER: { limit: async () => ({ success: true }) } as unknown as RateLimit,
    });
    expect(res.status).toBe(200);
  });

  it('a missing key → 500 misconfigured, no upstream call', async () => {
    const { res, json } = await call('/api/cg/sol-usd', {}, { COINGECKO_API_KEY: '' });
    expect(res.status).toBe(500);
    expect(json().error).toBe('misconfigured');
    expect(upstream).not.toHaveBeenCalled();
  });

  it('a foreign base URL is refused, so the key is never sent there', async () => {
    const { res } = await call('/api/cg/sol-usd', {}, { COINGECKO_API_BASE: 'https://evil.example/api/v3' });
    expect(res.status).toBe(500);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('the demo base uses the demo header', async () => {
    await call('/api/cg/sol-usd', {}, { COINGECKO_API_BASE: 'https://api.coingecko.com/api/v3/' });
    const [url, init] = upstream.mock.calls[0];
    expect(url.startsWith('https://api.coingecko.com/api/v3/simple/price')).toBe(true);
    expect((init?.headers as Record<string, string>)['x-cg-demo-api-key']).toBe(KEY);
  });

  it('health reports the upstream host and never the key', async () => {
    const ok = await call('/api/health');
    expect(ok.json()).toEqual({ ok: true, upstream: 'pro-api.coingecko.com', cache: true });
    const bad = await call('/api/health', {}, { COINGECKO_API_KEY: undefined });
    expect(bad.json().ok).toBe(false);
  });
});
