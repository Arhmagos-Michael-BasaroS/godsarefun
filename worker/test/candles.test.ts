import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { CandleBook, MAX_PER_ADDRESS_AND_DAY, type CandleStorage } from '../src/candles';
import worker, { type Env } from '../src/index';

const ORIGIN = 'https://godsare.fun';

/** The real class on a real SQLite, behind the same two calls the Worker makes. */
function setup(withBook = true) {
  const db = new DatabaseSync(':memory:');
  const storage: CandleStorage = {
    sql: {
      exec(query, ...bindings) {
        const rows = db.prepare(query).all(...(bindings as SQLInputValue[])) as Array<Record<string, unknown>>;
        return { toArray: () => rows };
      },
    },
  };
  const book = new CandleBook({ storage });
  const ns = { idFromName: (n: string) => n, get: () => ({ fetch: (u: string, i?: RequestInit) => book.fetch(new Request(u, i)) }) };
  const env = { CG_CACHE: {}, ALLOWED_ORIGINS: ORIGIN, ...(withBook ? { CANDLE_BOOK: ns } : {}) } as unknown as Env;
  const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
  const call = async (method: string, path: string, opts: { ip?: string; origin?: string | null } = {}) => {
    const headers: Record<string, string> = { 'CF-Connecting-IP': opts.ip ?? '203.0.113.1' };
    if (opts.origin !== null) headers.Origin = opts.origin ?? ORIGIN;
    const res = await worker.fetch(new Request(`https://worker.test${path}`, { method, headers }) as never, env, ctx);
    return { status: res.status, res, body: (res.status === 204 ? {} : await res.json()) as Record<string, unknown> };
  };
  return { call, db, book };
}

describe('/api/candles', () => {
  it('starts with no candles at all', async () => {
    const { call } = setup();
    expect(await call('GET', '/api/candles')).toMatchObject({ status: 200, body: { candles: {} } });
  });

  it('shows one visitor the candle another visitor lit', async () => {
    const { call } = setup();
    expect(await call('POST', '/api/candles/punch-vigil', { ip: '203.0.113.1' })).toMatchObject({ status: 200, body: { counted: true, candles: 1 } });
    expect(await call('POST', '/api/candles/punch-vigil', { ip: '203.0.113.2' })).toMatchObject({ body: { candles: 2 } });
    await call('POST', '/api/candles/pesto');
    expect((await call('GET', '/api/candles', { ip: '198.51.100.9' })).body).toEqual({ candles: { 'punch-vigil': 2, pesto: 1 } });
  });

  it('counts every candle when many are lit at the same moment', async () => {
    const { call } = setup();
    await Promise.all(Array.from({ length: 50 }, (_, i) => call('POST', '/api/candles/moo-deng', { ip: `198.51.100.${i}` })));
    expect((await call('GET', '/api/candles')).body).toEqual({ candles: { 'moo-deng': 50 } });
  });

  it('stops one address at the daily ceiling, page by page, and leaves the total honest', async () => {
    const { call } = setup();
    for (let i = 0; i < MAX_PER_ADDRESS_AND_DAY; i += 1) expect((await call('POST', '/api/candles/pesto')).status).toBe(200);
    expect(await call('POST', '/api/candles/pesto')).toMatchObject({ status: 429, body: { counted: false, candles: MAX_PER_ADDRESS_AND_DAY } });
    expect((await call('POST', '/api/candles/moo-deng')).status).toBe(200);
    expect((await call('POST', '/api/candles/pesto', { ip: '203.0.113.2' })).body).toMatchObject({ candles: MAX_PER_ADDRESS_AND_DAY + 1 });
  });

  it('counts an IPv6 network as one address, so rotating inside a /64 passes no ceiling', async () => {
    const { call } = setup();
    for (let i = 0; i < MAX_PER_ADDRESS_AND_DAY; i += 1) {
      expect((await call('POST', '/api/candles/pesto', { ip: `2001:db8:1:2::${(i + 1).toString(16)}` })).status).toBe(200);
    }
    expect((await call('POST', '/api/candles/pesto', { ip: '2001:db8:1:2:abcd:ef01:2345:6789' })).status).toBe(429);
    expect((await call('POST', '/api/candles/pesto', { ip: '2001:db8:1:3::1' })).body).toMatchObject({ candles: MAX_PER_ADDRESS_AND_DAY + 1 });
  });

  it('never stores an address, and forgets its hash with the day', async () => {
    const { db, book } = setup();
    const light = (ip: string, day: string) => book.fetch(new Request('https://candles/', { method: 'POST', body: JSON.stringify({ slug: 'pesto', ip, day }) }));
    await light('203.0.113.77', '2026-12-20');
    const dump = () => JSON.stringify([db.prepare('SELECT * FROM today').all(), db.prepare('SELECT * FROM salts').all(), db.prepare('SELECT * FROM totals').all()]);
    expect(dump()).not.toContain('203.0.113.77');
    const first = db.prepare('SELECT address FROM today').all() as Array<{ address: string }>;
    await light('203.0.113.77', '2026-12-21');
    const next = db.prepare('SELECT day, address FROM today').all() as Array<{ day: string; address: string }>;
    expect(next.map((r) => r.day)).toEqual(['2026-12-21']);
    expect(next[0].address).not.toBe(first[0].address);
    expect(db.prepare('SELECT count(*) AS n FROM salts').get()).toEqual({ n: 1 });
    expect(book.totals()).toEqual({ pesto: 2 });
  });

  it('accepts a page served from its own address, even one that is not on the list', async () => {
    const { call } = setup();
    expect(await call('POST', '/api/candles/pesto', { origin: 'https://worker.test' })).toMatchObject({ status: 200, body: { candles: 1 } });
  });

  it('refuses other sites, unknown pages and other methods', async () => {
    const { call } = setup();
    expect((await call('POST', '/api/candles/pesto', { origin: 'null' })).status).toBe(403);
    expect((await call('POST', '/api/candles/pesto', { origin: 'https://worker.test.evil.example' })).status).toBe(403);
    expect((await call('POST', '/api/candles/pesto', { origin: 'https://evil.example' })).status).toBe(403);
    expect((await call('POST', '/api/candles/pesto', { origin: null })).status).toBe(403);
    expect((await call('POST', '/api/candles/not-a-page')).status).toBe(404);
    expect((await call('POST', '/api/candles')).status).toBe(404);
    expect((await call('DELETE', '/api/candles/pesto')).status).toBe(405);
    expect((await call('POST', '/api/quote')).status).toBe(405);
    expect((await call('GET', '/api/candles')).body).toEqual({ candles: {} });
  });

  it('answers 503 without its store, so the page can say so', async () => {
    const { call } = setup(false);
    expect((await call('GET', '/api/candles')).status).toBe(503);
    expect((await call('POST', '/api/candles/pesto')).status).toBe(503);
  });

  it('allows POST in the preflight of candles only', async () => {
    const { call } = setup();
    expect((await call('OPTIONS', '/api/candles/pesto')).res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    expect((await call('OPTIONS', '/api/quote')).res.headers.get('Access-Control-Allow-Methods')).not.toContain('POST');
  });
});
