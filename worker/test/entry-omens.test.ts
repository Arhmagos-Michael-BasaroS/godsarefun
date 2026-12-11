// The JOIN test: /api/omens through the Worker's entry point (`worker.fetch`), the same door a
// browser uses. W2's own tests call `handleOmensRequest` directly, so they stayed green while the
// entry answered 404 to every Omens request (found at the G1 integration, 2026-12-11).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from '../src/index';

const CG_KEY = 'unit-test-cg-key-not-real';
const HELIUS_KEY = 'unit-test-helius-key-not-real';
const PRO = 'https://pro-api.coingecko.com/api/v3';
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

class FakeKV {
  store = new Map<string, { value: string; metadata: unknown }>();
  async getWithMetadata(key: string) {
    const e = this.store.get(key);
    return e ? { ...e, cacheStatus: null } : { value: null, metadata: null, cacheStatus: null };
  }
  async put(key: string, value: string, opts?: { metadata?: unknown }) {
    this.store.set(key, { value, metadata: opts?.metadata });
  }
}

type FetchImpl = (url: string, init?: RequestInit) => Promise<Response>;
let kv: FakeKV;
let env: Env;
let upstream: ReturnType<typeof vi.fn<FetchImpl>>;

const mintAccount = {
  jsonrpc: '2.0',
  id: 1,
  result: {
    value: {
      owner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      data: {
        program: 'spl-token',
        parsed: {
          type: 'mint',
          info: { decimals: 5, supply: '1', isInitialized: true, mintAuthority: null, freezeAuthority: null },
        },
      },
    },
  },
};

async function call(path: string, init?: RequestInit, extraEnv: Partial<Env> = {}) {
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => pending.push(p), passThroughOnException() {}, props: {} };
  const res = await worker.fetch(
    new Request('https://worker.test' + path, init) as never,
    { ...env, ...extraEnv },
    ctx as unknown as ExecutionContext,
  );
  await Promise.all(pending);
  const body = await res.clone().text();
  for (const secret of [CG_KEY, HELIUS_KEY]) {
    expect(body).not.toContain(secret);
    expect(JSON.stringify([...res.headers])).not.toContain(secret);
  }
  return { res, body };
}

const cgCalls = () => upstream.mock.calls.filter(([u]) => String(u).startsWith(PRO));

beforeEach(() => {
  kv = new FakeKV();
  env = {
    CG_CACHE: kv as unknown as KVNamespace,
    COINGECKO_API_KEY: CG_KEY,
    COINGECKO_API_BASE: PRO,
    HELIUS_API_KEY: HELIUS_KEY,
    ALLOWED_ORIGINS: 'http://localhost:5173',
  };
  upstream = vi.fn<FetchImpl>(async (url) =>
    String(url).startsWith(PRO)
      ? new Response(JSON.stringify({ data: { attributes: { name: 'Bonk', symbol: 'BONK' } } }))
      : new Response(JSON.stringify(mintAccount)),
  );
  vi.stubGlobal('fetch', upstream);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('/api/omens through the entry point', () => {
  it.each([`/api/omens/${BONK}`, `/api/omens?mint=${BONK}`])('%s answers with three Omen cards', async (path) => {
    const { res, body } = await call(path);
    expect(res.status).toBe(200);
    const json = JSON.parse(body);
    expect(json.mint).toBe(BONK);
    expect(json.cards).toHaveLength(3);
    expect(json.authorities).toMatchObject({ status: 'ok', mintAuthority: null });
  });

  it('reads Coingecko through W1: the raw answers land in the shared cache', async () => {
    await call(`/api/omens/${BONK}`);
    expect(cgCalls().length).toBeGreaterThan(0);
    const shared = [...kv.store.keys()].filter((k) => k.startsWith('cg:v1:'));
    expect(shared).toContain(`cg:v1:/onchain/networks/solana/tokens/${BONK}/info`);
  });

  it('a page view that already loaded /api/cg/token/:mint/info does not call it again', async () => {
    await call(`/api/cg/token/${BONK}/info`);
    await call(`/api/omens/${BONK}`);
    expect(cgCalls().filter(([u]) => String(u).endsWith(`/tokens/${BONK}/info`))).toHaveLength(1);
  });

  it('keeps working without a Coingecko key (the RPC card still answers), never as a 404', async () => {
    const { res, body } = await call(`/api/omens/${BONK}`, undefined, { COINGECKO_API_KEY: undefined });
    expect(res.status).toBe(200);
    expect(JSON.parse(body).cards).toHaveLength(3);
    expect(cgCalls()).toHaveLength(0);
  });

  it('an untrusted Coingecko base fails closed (500) and sends nothing anywhere', async () => {
    const { res } = await call(`/api/omens/${BONK}`, undefined, { COINGECKO_API_BASE: 'https://evil.example' });
    expect(res.status).toBe(500);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('one rate limit per request, under its own key', async () => {
    const limit = vi.fn(async (_: { key: string }) => ({ success: true }));
    await call(`/api/omens/${BONK}`, undefined, { RATE_LIMITER: { limit } as unknown as RateLimit });
    expect(limit).toHaveBeenCalledTimes(1);
    expect(limit.mock.calls[0][0].key).toMatch(/^omens:/);
  });

  it('answers the browser preflight, and a bad mint with 400', async () => {
    const pre = await call(`/api/omens/${BONK}`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } });
    expect(pre.res.status).toBe(204);
    expect(pre.res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
    expect((await call('/api/omens/not-a-mint')).res.status).toBe(400);
  });

  it('a look-alike path is still a 404', async () => {
    expect((await call('/api/omensx')).res.status).toBe(404);
  });
});
