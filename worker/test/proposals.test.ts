import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { CandleBook, type CandleStorage } from '../src/candles';
import worker, { type Env } from '../src/index';
import { INBOX_PAGE, MAX_PROPOSALS_PER_ADDRESS_AND_DAY, MAX_PROPOSALS_PER_DAY } from '../src/proposals';

const ORIGIN = 'https://godsare.fun';
const READ_KEY = 'a-long-test-key-that-is-not-a-real-secret-0123456789';
const PATH = '/api/memorials/proposals';
const WALLET = 'So11111111111111111111111111111111111111112';

const event = (over: Record<string, unknown> = {}) => ({
  mode: 'memorial',
  title: 'The old lighthouse',
  summary: 'The lighthouse that guided the harbour for a century fell in the storm.',
  sources: ['https://www.abc.example/news/lighthouse-falls', 'https://paper.example/2026/12/lighthouse'],
  wallet: null,
  symbol: null,
  ...over,
});

function setup(opts: { readKey?: string | null; withBook?: boolean; db?: DatabaseSync } = {}) {
  const db = opts.db ?? new DatabaseSync(':memory:');
  const storage: CandleStorage = {
    sql: {
      exec(query, ...bindings) {
        const rows = db.prepare(query).all(...(bindings as SQLInputValue[])) as Array<Record<string, unknown>>;
        return { toArray: () => rows };
      },
    },
  };
  const book = new CandleBook({ storage });
  const names: string[] = [];
  const ns = { idFromName: (n: string) => (names.push(n), n), get: () => ({ fetch: (u: string, i?: RequestInit) => book.fetch(new Request(u, i)) }) };
  const env = {
    CG_CACHE: {}, ALLOWED_ORIGINS: ORIGIN,
    ...(opts.withBook === false ? {} : { CANDLE_BOOK: ns }),
    ...(opts.readKey === null ? {} : { PROPOSALS_READ_KEY: opts.readKey ?? READ_KEY }),
  } as unknown as Env;
  const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
  const send = async (body: unknown, o: { ip?: string; origin?: string | null } = {}) => {
    const headers: Record<string, string> = { 'CF-Connecting-IP': o.ip ?? '203.0.113.1', 'Content-Type': 'application/json' };
    if (o.origin !== null) headers.Origin = o.origin ?? ORIGIN;
    const res = await worker.fetch(new Request(`https://worker.test${PATH}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) }) as never, env, ctx);
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  const read = async (key?: string) => {
    const res = await worker.fetch(new Request(`https://worker.test${PATH}/inbox`, { headers: key ? { Authorization: `Bearer ${key}` } : {} }) as never, env, ctx);
    return { status: res.status, body: (await res.json()) as { proposals?: Array<Record<string, unknown>> }, cache: res.headers.get('Cache-Control') };
  };
  return { send, read, db, env, ctx, names };
}

describe('proposing a memorial', () => {
  it('reaches us with everything the visitor sent, stamped by our clock', async () => {
    const { send, read, names } = setup();
    const before = Date.now();
    expect(await send(event({ wallet: WALLET }))).toEqual({ status: 201, body: { received: true, first: true } });
    const { status, body, cache } = await read(READ_KEY);
    expect(status).toBe(200);
    expect(cache).toBe('no-store');
    expect(body.proposals).toHaveLength(1);
    const p = body.proposals![0];
    expect(p).toMatchObject({ id: 1, ...event({ wallet: WALLET }) });
    expect(Date.parse(String(p.receivedAt))).toBeGreaterThanOrEqual(before);
    expect(new Set(names)).toEqual(new Set(['proposals'])); // never mixed with the candles' own object
  });

  it('keeps the wish for a sign, and never loses a proposal because of one', async () => {
    const { send, read } = setup();
    const wishes: Array<[unknown, string | null]> = [['candle-wreath', 'candle-wreath'], ['a-sign-of-next-year', 'a-sign-of-next-year'], [undefined, null], [null, null],
      ['Dove', null], ['dove\n', null], ['-dove', null], ['a'.repeat(33), null], [7, null], [{ id: 'dove' }, null], ["x'); DROP TABLE proposals; --", null]];
    for (const [i, [symbol]] of wishes.entries()) expect((await send(event({ symbol }), { ip: `203.0.${i}.1` })).status).toBe(201);
    expect((await send(event({ mode: 'moment', sources: [], symbol: 'dove' }), { ip: '203.0.99.1' })).status).toBe(201); // a Moment has no sign
    expect((await read(READ_KEY)).body.proposals!.map((p) => p.symbol)).toEqual([...wishes.map(([, kept]) => kept), null]);
  });

  it('gives an older queue the new column and keeps what is in it', async () => {
    const db = new DatabaseSync(':memory:');
    db.prepare('CREATE TABLE proposals (id INTEGER PRIMARY KEY AUTOINCREMENT, received_at INTEGER NOT NULL, mode TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL, sources TEXT NOT NULL, wallet TEXT)').all();
    db.prepare(`INSERT INTO proposals (received_at, mode, title, summary, sources) VALUES (${Date.now()}, 'memorial', 'An older one', 'Sent before there were signs.', '[]')`).all();
    const { send, read } = setup({ db });
    setup({ db }); // the object starts again: the column is added once
    expect((await send(event({ symbol: 'bell' }))).status).toBe(201);
    expect((await read(READ_KEY)).body.proposals!.map((p) => [p.title, p.symbol])).toEqual([['An older one', null], ['The old lighthouse', 'bell']]);
  });

  it('tells the first from the second by the articles, however the link is written', async () => {
    const { send, read } = setup();
    expect((await send(event())).body).toEqual({ received: true, first: true });
    const again = event({ sources: ['https://ABC.example/news/lighthouse-falls/?utm_source=x#top', 'https://other.example/a-third-article'] });
    expect((await send(again, { ip: '203.0.113.2' })).body).toEqual({ received: true, first: false });
    expect((await send(event({ sources: ['https://abc.example/news/another-story', 'https://paper.example/else'] }))).body).toEqual({ received: true, first: true });
    expect((await read(READ_KEY)).body.proposals!.map((p) => p.id)).toEqual([1, 2, 3]);
  });

  it('keeps a link apart from another when only its query names the article', async () => {
    const { send } = setup();
    expect((await send(event({ sources: ['https://abc.example/story?id=1', 'https://paper.example/story?id=1'] }))).body.first).toBe(true);
    expect((await send(event({ sources: ['https://abc.example/story?id=2', 'https://paper.example/story?id=2'] }))).body.first).toBe(true);
    expect((await send(event({ sources: ['https://abc.example/story?utm_medium=y&id=1', 'https://new.example/x'] }))).body.first).toBe(false);
  });

  it('takes a light-hearted Moment without articles', async () => {
    const { send } = setup();
    expect((await send(event({ mode: 'moment', sources: [] }))).status).toBe(201);
  });

  it.each([
    ['one article only', { sources: ['https://abc.example/news/one'] }],
    ['two articles from one site', { sources: ['https://abc.example/1', 'https://www.abc.example/2'] }],
    ['a front page', { sources: ['https://abc.example/', 'https://paper.example/story'] }],
    ['a link without https', { sources: ['http://abc.example/1', 'https://paper.example/2'] }],
    ['a script instead of a link', { sources: ['javascript:alert(1)', 'https://paper.example/2'] }],
    ['a link with a password in it', { sources: ['https://me:secret@abc.example/1', 'https://paper.example/2'] }],
    ['four articles', { sources: ['https://a.example/1', 'https://b.example/1', 'https://c.example/1', 'https://d.example/1'] }],
    ['a very long link', { sources: [`https://abc.example/${'x'.repeat(600)}`, 'https://paper.example/2'] }],
    ['a short title', { title: 'ab' }],
    ['a long title', { title: 'x'.repeat(49) }],
    ['a short story', { summary: 'too short' }],
    ['a long story', { summary: 'x'.repeat(261) }],
    ['a terminal escape in the title', { title: 'Nice \u001b[2Jtitle' }],
    ['text that reverses its direction', { summary: 'A perfectly normal story \u202e about a lighthouse.' }],
    ['another kind', { mode: 'token' }],
    ['a wallet that is no address', { wallet: 'not-a-wallet' }],
    ['a title that is no text', { title: { a: 1 } }],
    ['sources that are no list', { sources: 'https://abc.example/1' }],
  ])('refuses %s', async (_, over) => {
    const { send, read } = setup();
    const r = await send(event(over));
    expect(r.status).toBe(400);
    expect((await read(READ_KEY)).body.proposals).toEqual([]);
  });

  it('refuses a body that is no JSON, no object, or too big', async () => {
    const { send } = setup();
    expect((await send('{nope')).status).toBe(400);
    expect((await send('null')).status).toBe(400);
    expect((await send('[]')).status).toBe(400);
    expect((await send({ ...event(), junk: 'x'.repeat(5000) })).status).toBe(413);
  });

  it('stops one address at its daily number, and never stores the address', async () => {
    const { send, db } = setup();
    for (let i = 0; i < MAX_PROPOSALS_PER_ADDRESS_AND_DAY; i += 1) {
      expect((await send(event({ sources: [`https://a.example/${i}`, `https://b.example/${i}`] }))).status).toBe(201);
    }
    expect(await send(event())).toEqual({ status: 429, body: { received: false, error: 'enough_for_today' } });
    expect((await send(event(), { ip: '203.0.113.2' })).status).toBe(201);
    const everything = ['proposals', 'today', 'salts', 'totals'].map((t) => JSON.stringify(db.prepare(`SELECT * FROM ${t}`).all())).join();
    expect(everything).not.toContain('203.0.113');
  });

  it('counts an IPv6 network as one address', async () => {
    const { send } = setup();
    for (let i = 0; i < MAX_PROPOSALS_PER_ADDRESS_AND_DAY; i += 1) expect((await send(event(), { ip: `2001:db8:1:2::${i + 1}` })).status).toBe(201);
    expect((await send(event(), { ip: '2001:db8:1:2:abcd:ef01:2345:6789' })).status).toBe(429);
    expect((await send(event(), { ip: '2001:db8:1:3::1' })).status).toBe(201);
  });

  it('is full for today when everyone together sent too many, and open again tomorrow', async () => {
    const { send, db } = setup();
    const day = new Date().toISOString().slice(0, 10);
    await send(event());
    db.prepare(`INSERT INTO today VALUES ('${day}', 'proposal', 'many others', ${MAX_PROPOSALS_PER_DAY - 1})`).all();
    expect(await send(event(), { ip: '203.0.113.2' })).toEqual({ status: 503, body: { received: false, error: 'queue_full' } });
    vi.useFakeTimers({ now: Date.now() + 86_400_000 });
    try {
      expect((await send(event(), { ip: '203.0.113.2' })).status).toBe(201);
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts a body held back over midnight for the new day, and resets nobody', async () => {
    const { env, ctx, send, db } = setup();
    vi.useFakeTimers({ now: Date.parse('2027-01-05T23:59:50Z') });
    try {
      let more!: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({ start: (c) => void (more = c) });
      const slow = worker.fetch(new Request(`https://worker.test${PATH}`, { method: 'POST', headers: { 'CF-Connecting-IP': '198.51.100.7', Origin: ORIGIN }, body, duplex: 'half' } as RequestInit) as never, env, ctx);
      vi.setSystemTime(Date.parse('2027-01-06T00:00:30Z'));
      for (let i = 0; i < MAX_PROPOSALS_PER_ADDRESS_AND_DAY; i += 1) expect((await send(event())).status).toBe(201);
      more.enqueue(new TextEncoder().encode(JSON.stringify(event())));
      more.close();
      expect((await slow).status).toBe(201);
      expect((await send(event())).status).toBe(429); // still at the ceiling
      expect(db.prepare('SELECT day FROM salts').all()).toEqual([{ day: '2027-01-06' }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never lets an old stamp take the day back, not for candles and not for proposals', async () => {
    const { db } = setup();
    const storage = { sql: { exec: (q: string, ...b: unknown[]) => { const rows = db.prepare(q).all(...(b as SQLInputValue[])) as Array<Record<string, unknown>>; return { toArray: () => rows }; } } };
    const book = new CandleBook({ storage });
    const light = (day: string) => book.fetch(new Request('https://candles/', { method: 'POST', body: JSON.stringify({ slug: 'punch-vigil', ip: '203.0.113.9', day }) }));
    await light('2027-01-06');
    await light('2027-01-05');
    const proposal = { mode: 'moment', title: 'A late one', summary: 'Stamped before midnight.', sources: [], wallet: null, symbol: null };
    await book.fetch(new Request('https://candles/proposals', { method: 'POST', body: JSON.stringify({ proposal, keys: [], ip: '203.0.113.9', day: '2027-01-05', now: 0 }) }));
    expect(db.prepare('SELECT day, SUM(candles) AS n FROM today GROUP BY day').all()).toEqual([{ day: '2027-01-06', n: 3 }]);
  });

  it('stops reading a body that is too big, also when it does not say its length', async () => {
    const { env, ctx } = setup();
    let chunks = 0;
    const endless = new ReadableStream<Uint8Array>({ pull: (c) => { chunks += 1; c.enqueue(new Uint8Array(1_024).fill(120)); } });
    const res = await worker.fetch(new Request(`https://worker.test${PATH}`, { method: 'POST', headers: { 'CF-Connecting-IP': '198.51.100.7', Origin: ORIGIN }, body: endless, duplex: 'half' } as RequestInit) as never, env, ctx);
    expect(res.status).toBe(413);
    expect(chunks).toBeLessThan(8);
    let read = false;
    const honest = new ReadableStream<Uint8Array>({ pull: () => void (read = true) }, { highWaterMark: 0 });
    const big = await worker.fetch(new Request(`https://worker.test${PATH}`, { method: 'POST', headers: { 'CF-Connecting-IP': '198.51.100.8', Origin: ORIGIN, 'Content-Length': '9000000' }, body: honest, duplex: 'half' } as RequestInit) as never, env, ctx);
    expect([big.status, read]).toEqual([413, false]);
  });

  it('refuses other sites', async () => {
    const { send } = setup();
    expect((await send(event(), { origin: 'https://elsewhere.example' })).status).toBe(403);
    expect((await send(event(), { origin: null })).status).toBe(403);
    expect((await send(event(), { origin: 'https://worker.test' })).status).toBe(201);
  });

  it('forgets a proposal after 180 days', async () => {
    const { send, read } = setup();
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 22), toFake: ['Date'] });
    try {
      await send(event());
      vi.setSystemTime(Date.UTC(2027, 5, 21)); // 181 days later
      await send(event({ title: 'Another event' }));
      expect((await read(READ_KEY)).body.proposals!.map((p) => p.title)).toEqual(['Another event']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('says so when its store is missing', async () => {
    const { send } = setup({ withBook: false });
    expect((await send(event())).status).toBe(503);
  });
});

describe('reading the proposals', () => {
  it('is read in pages, so its size never stops us from reading it', async () => {
    const { env, ctx, db } = setup();
    const row = db.prepare("INSERT INTO proposals (received_at, mode, title, summary, sources) VALUES (1, 'moment', 'One of many', 'Sent by a script, again and again.', '[]')");
    for (let i = 0; i < INBOX_PAGE + 5; i += 1) row.all();
    const page = async (query: string) => {
      const res = await worker.fetch(new Request(`https://worker.test${PATH}/inbox${query}`, { headers: { Authorization: `Bearer ${READ_KEY}` } }) as never, env, ctx);
      return ((await res.json()) as { proposals: Array<{ id: number }> }).proposals.map((p) => p.id);
    };
    const first = await page('');
    expect([first.length, first[0], first.at(-1)]).toEqual([INBOX_PAGE, 1, INBOX_PAGE]);
    expect(await page(`?after=${INBOX_PAGE}`)).toEqual([201, 202, 203, 204, 205]);
    expect(await page('?after=205')).toEqual([]);
    for (const odd of ['-1', '1 OR 1=1', 'x', '9'.repeat(40)]) expect((await page(`?after=${encodeURIComponent(odd)}`))[0]).toBe(1);
  });

  it('takes a link in Ukrainian letters, but not one that grows without end', async () => {
    const { send } = setup();
    const link = (n: number) => [`https://uk.example/стаття/${'а'.repeat(n)}`, 'https://paper.example/2026/12/x'];
    expect((await send(event({ sources: link(150) }))).status).toBe(201);
    expect((await send(event({ sources: link(400) }))).status).toBe(400);
  });

  it('needs the key, and hides itself without one', async () => {
    const { send, read } = setup();
    await send(event());
    for (const key of [undefined, 'wrong', READ_KEY.slice(0, -1), `${READ_KEY}x`]) {
      const r = await read(key);
      expect(r.status).toBe(404);
      expect(JSON.stringify(r.body)).not.toContain('lighthouse');
    }
  });

  it('is closed while no key is set, or when the key is too short to be one', async () => {
    expect((await setup({ readKey: null }).read('')).status).toBe(404);
    expect((await setup({ readKey: null }).read('undefined')).status).toBe(404);
    expect((await setup({ readKey: 'short' }).read('short')).status).toBe(404);
  });

  it('leaves the public list and the candles as they were', async () => {
    const { send, env, ctx } = setup();
    await send(event());
    const list = await worker.fetch(new Request(`https://worker.test${PATH}`) as never, env, ctx);
    expect(list.status).toBe(200);
    expect(await list.text()).not.toContain('lighthouse');
    const candles = await worker.fetch(new Request('https://worker.test/api/candles') as never, env, ctx);
    expect(await candles.json()).toEqual({ candles: {} });
    const pre = await worker.fetch(new Request(`https://worker.test${PATH}`, { method: 'OPTIONS', headers: { Origin: ORIGIN } }) as never, env, ctx);
    expect(pre.headers.get('Access-Control-Allow-Methods')).toBe('GET, POST, OPTIONS');
    expect(pre.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
  });
});
