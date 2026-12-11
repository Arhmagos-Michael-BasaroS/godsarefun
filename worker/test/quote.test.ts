import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { type Env } from '../src/index';
import { base58, quoteMessage, toHex, QUOTE_TTL_S } from '../src/quote';

const PRO = 'https://pro-api.coingecko.com/api/v3';
const CG_KEY = 'unit-test-key-not-real';
const SOL_PATH = '/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true';

class FakeKV {
  store = new Map<string, { value: string; metadata: unknown }>();
  async getWithMetadata(key: string) {
    const e = this.store.get(key);
    return e ? { value: e.value, metadata: e.metadata, cacheStatus: null } : { value: null, metadata: null, cacheStatus: null };
  }
  async put(key: string, value: string, opts?: { metadata?: unknown }) {
    this.store.set(key, { value, metadata: opts?.metadata });
  }
  seed(value: string, ageMs: number) {
    this.store.set(`cg:v1:${SOL_PATH}`, { value, metadata: { fetched_at: Date.now() - ageMs, status: 200 } });
  }
}

/** A real Ed25519 key, exported the way `solana-keygen` stores it: 64 bytes = seed ‖ pubkey. */
async function makeSigner() {
  const kp = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array((await crypto.subtle.exportKey('pkcs8', kp.privateKey)) as ArrayBuffer);
  const pub = new Uint8Array((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer);
  const seed = pkcs8.slice(pkcs8.length - 32);
  return { secret: JSON.stringify([...seed, ...pub]), pub, publicKey: kp.publicKey };
}

let kv: FakeKV;
let upstream: ReturnType<typeof vi.fn>;
let signer: Awaited<ReturnType<typeof makeSigner>>;

function priceBody(usd: number, ageS = 10) {
  return JSON.stringify({ solana: { usd, last_updated_at: Math.floor(Date.now() / 1000) - ageS } });
}

async function call(extra: Partial<Env> = {}) {
  const env: Env = {
    CG_CACHE: kv as unknown as KVNamespace,
    COINGECKO_API_KEY: CG_KEY,
    COINGECKO_API_BASE: PRO,
    QUOTE_SIGNER_KEYPAIR: signer.secret,
    ...extra,
  };
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => pending.push(p), passThroughOnException() {}, props: {} };
  const res = await worker.fetch(new Request('https://worker.test/api/quote') as never, env, ctx as unknown as ExecutionContext);
  await Promise.all(pending);
  const body = await res.text();
  return { res, body, json: () => JSON.parse(body) };
}

beforeEach(async () => {
  kv = new FakeKV();
  signer = await makeSigner();
  upstream = vi.fn(async () => new Response(priceBody(69.34), { status: 200 }));
  vi.stubGlobal('fetch', upstream);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the quote message (must match the program byte for byte)', () => {
  it('matches an independently computed vector (Python struct.pack)', () => {
    const m = quoteMessage(69_340_000n, 1_796_345_000n);
    expect(m.length).toBe(36);
    expect(toHex(m)).toBe('676f647361726566756e3a736f6c7573643a7631600b220400000000a80c126b00000000');
  });
  it('base58 encodes like Solana (leading zero bytes → "1")', () => {
    expect(base58(new Uint8Array(32))).toBe('11111111111111111111111111111111');
    expect(base58(new Uint8Array([0, 0, 1]))).toBe('112');
  });
});

describe('GET /api/quote', () => {
  it('signs a fresh rate: the signature verifies over the exact message; no secret leaves', async () => {
    const before = Math.floor(Date.now() / 1000);
    const { res, body, json } = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const { data, meta } = json();
    expect(data.sol_usd_micro).toBe('69340000');
    expect(data.expires_at).toBeGreaterThanOrEqual(before + QUOTE_TTL_S);
    expect(data.expires_at).toBeLessThanOrEqual(before + QUOTE_TTL_S + 2);
    expect(data.quote_signer).toBe(base58(signer.pub));
    const msg = quoteMessage(BigInt(data.sol_usd_micro), BigInt(data.expires_at));
    expect(data.message_hex).toBe(toHex(msg));
    const sig = Uint8Array.from(data.signature_hex.match(/../g).map((h: string) => parseInt(h, 16)));
    expect(sig.length).toBe(64);
    expect(await crypto.subtle.verify({ name: 'Ed25519' }, signer.publicKey, sig, msg)).toBe(true);
    expect(meta.cache).toBe('miss');
    // The secret (the seed) never appears in the response.
    const seedHex = toHex(Uint8Array.from(JSON.parse(signer.secret).slice(0, 32)));
    expect(body).not.toContain(seedHex);
    expect(body).not.toContain(signer.secret);
    expect(body).not.toContain(CG_KEY);
  });

  it('a cache hit inside the 30 s freshness is fine', async () => {
    kv.seed(priceBody(70.5), 10_000);
    const { res, json } = await call();
    expect(res.status).toBe(200);
    expect(json().data.sol_usd_micro).toBe('70500000');
    expect(json().meta.cache).toBe('hit');
    expect(upstream).not.toHaveBeenCalled();
  });

  it('NEVER signs a stale rate (G3 W1-1): Coingecko down + a 100 s old cache → 503', async () => {
    kv.seed(priceBody(70.5), 100_000);
    upstream.mockImplementation(async () => new Response('boom', { status: 500 }));
    const { res, json } = await call();
    expect(res.status).toBe(503);
    expect(json()).toEqual({ error: 'rate_stale' });
  });

  it('refuses a rate whose own CoinGecko timestamp is older than 5 minutes', async () => {
    upstream.mockImplementation(async () => new Response(priceBody(69.34, 400), { status: 200 }));
    const { res, json } = await call();
    expect(res.status).toBe(503);
    expect(json().error).toBe('rate_stale');
  });

  it.each([[0.5], [200_000]])('refuses a rate outside $1–$100k (%s)', async (usd) => {
    upstream.mockImplementation(async () => new Response(priceBody(usd), { status: 200 }));
    const { res, json } = await call();
    expect(res.status).toBe(502);
    expect(json().error).toBe('rate_out_of_range');
  });

  it('Coingecko down with no cache → 503 rate_unavailable', async () => {
    upstream.mockImplementation(async () => new Response('boom', { status: 500 }));
    const { res, json } = await call();
    expect(res.status).toBe(503);
    expect(json().error).toBe('rate_unavailable');
  });

  it('a missing, malformed, short or mismatched key → 500 misconfigured (and no signature)', async () => {
    const other = await makeSigner();
    const mismatched = JSON.stringify([...JSON.parse(signer.secret).slice(0, 32), ...other.pub]);
    for (const secret of [undefined, '', 'not json', JSON.stringify(new Array(63).fill(1)), mismatched]) {
      const { res, body } = await call({ QUOTE_SIGNER_KEYPAIR: secret });
      expect(res.status).toBe(500);
      expect(body).not.toContain('signature_hex');
    }
  });
});
