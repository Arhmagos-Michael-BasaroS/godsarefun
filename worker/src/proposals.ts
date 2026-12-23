// The queue of memorials and Moments that visitors propose. Before this, a proposal stayed in the visitor's own browser.
//
// Whoever is first matters here, so the time is OURS, and the order is the order of arrival. "First" means: nobody sent
// one of these articles before. Two people can report one event with different articles; a person decides that by reading.
// A proposal is never shown to anyone but us until a person has checked it: it may name someone it shouldn't.
//
// It lives in the candles' Durable Object class, but in an object of its own ("proposals"). A second class would need
// another one-way migration. The network address is kept as in candles.ts: only a hash, with a salt that dies daily.

import { clientKey } from './clientKey';
import { fromItsOwnSite, json, readUpTo } from './http';
import { isValidSolanaMint } from './omens/base58';

export const PROPOSALS_PATH = '/api/memorials/proposals';
export const PROPOSALS_INBOX_PATH = `${PROPOSALS_PATH}/inbox`;
export const MAX_PROPOSALS_PER_ADDRESS_AND_DAY = 5;
/** From everyone together. Someone with many addresses can fill one day, never the queue: tomorrow it is open again. */
export const MAX_PROPOSALS_PER_DAY = 200;
const KEEP_DAYS = 180;
const KEEP_MS = KEEP_DAYS * 86_400_000;
const MAX_BODY_BYTES = 4_096;
const MAX_LINK = 500;
/** As it is stored: a link in Ukrainian or Japanese letters grows when they are written as %XX. */
const MAX_STORED_LINK = 1_500;
/** The inbox is read in pages, so reading it costs the same however much is stored. */
export const INBOX_PAGE = 200;
const MIN_READ_KEY = 32;

export interface Proposal {
  mode: 'memorial' | 'moment';
  title: string;
  summary: string;
  sources: string[];
  wallet: string | null;
  /** The sign the visitor wishes for a memorial: an id from the app's list (app/src/lib/memorialSymbols.ts), or null. */
  symbol: string | null;
}

type Sql = { exec(query: string, ...bindings: unknown[]): { toArray(): Array<Record<string, unknown>> } };

// ---- what counts as a proposal (the app checks the same before sending: app/src/lib/moments.ts) ----

// Control characters could rewrite a terminal; direction marks could make a text read as something else.
const HIDDEN = /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u;

function text(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return t.length >= min && t.length <= max && !HIDDEN.test(t) ? t : null;
}

function article(value: unknown): { link: string; host: string; key: string } | null {
  if (typeof value !== 'string' || value.length > MAX_LINK || HIDDEN.test(value)) return null;
  let u: URL;
  try {
    u = new URL(value.trim());
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const path = u.pathname.replace(/\/+$/, '');
  if (u.protocol !== 'https:' || u.username || u.password || !host.includes('.') || path === '' || u.href.length > MAX_STORED_LINK) return null;
  // The same article shared twice often differs only in tracking parameters.
  const query = [...u.searchParams].filter(([k]) => !/^(utm_|fbclid$|gclid$|igshid$|mc_)/i.test(k)).map(([k, v]) => `${k}=${v}`).sort().join('&');
  return { link: u.href, host, key: `${host}${path}?${query}` };
}

/** Only the shape is checked, so there is one list of signs, the app's. A wish we can't read never costs the proposal. */
function sign(value: unknown): string | null {
  return typeof value === 'string' && value.length <= 32 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) ? value : null;
}

export function readProposal(input: unknown): { proposal: Proposal; keys: string[] } | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const { mode, title, summary, sources, wallet, symbol } = input as Record<string, unknown>;
  if (mode !== 'memorial' && mode !== 'moment') return null;
  const [t, s] = [text(title, 3, 48), text(summary, 16, 260)];
  if (!t || !s || !Array.isArray(sources) || sources.length > 3) return null;
  const articles = sources.map(article);
  if (articles.some((a) => a === null)) return null;
  const found = articles as Array<{ link: string; host: string; key: string }>;
  if (mode === 'memorial' && new Set(found.map((a) => a.host)).size < 2) return null;
  if (wallet !== null && wallet !== undefined && (typeof wallet !== 'string' || !isValidSolanaMint(wallet))) return null;
  return {
    proposal: { mode, title: t, summary: s, sources: found.map((a) => a.link), wallet: (wallet as string | undefined) ?? null, symbol: mode === 'memorial' ? sign(symbol) : null },
    keys: [...new Set(found.map((a) => a.key))],
  };
}

// ---- inside the Durable Object ----

export function createProposalTables(sql: Sql): void {
  sql.exec(
    'CREATE TABLE IF NOT EXISTS proposals (id INTEGER PRIMARY KEY AUTOINCREMENT, received_at INTEGER NOT NULL, mode TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL, sources TEXT NOT NULL, wallet TEXT)'
  );
  sql.exec('CREATE TABLE IF NOT EXISTS articles (link TEXT PRIMARY KEY, proposal INTEGER NOT NULL)');
  // Added later. CREATE TABLE IF NOT EXISTS never changes a table that is there, so an older queue gets the column here.
  if (sql.exec("SELECT 1 FROM pragma_table_info('proposals') WHERE name = 'symbol'").toArray().length === 0) {
    sql.exec('ALTER TABLE proposals ADD COLUMN symbol TEXT');
  }
}

/** No `await` in here: the object runs it in one piece, so two proposals can't both be the first. */
export function keepProposal(sql: Sql, p: Proposal, keys: string[], address: string, day: string, now: number): { received: boolean; first?: boolean; error?: string } {
  const sent = Number(sql.exec("SELECT candles FROM today WHERE day = ? AND slug = 'proposal' AND address = ?", day, address).toArray()[0]?.candles ?? 0);
  if (sent >= MAX_PROPOSALS_PER_ADDRESS_AND_DAY) return { received: false, error: 'enough_for_today' };

  sql.exec('DELETE FROM articles WHERE proposal IN (SELECT id FROM proposals WHERE received_at < ?)', now - KEEP_MS);
  sql.exec('DELETE FROM proposals WHERE received_at < ?', now - KEEP_MS);
  const today = Number(sql.exec("SELECT SUM(candles) AS n FROM today WHERE day = ? AND slug = 'proposal'", day).toArray()[0]?.n ?? 0);
  if (today >= MAX_PROPOSALS_PER_DAY) return { received: false, error: 'queue_full' };

  sql.exec("INSERT INTO today VALUES (?, 'proposal', ?, 1) ON CONFLICT (day, slug, address) DO UPDATE SET candles = candles + 1", day, address);
  const first = keys.every((k) => sql.exec('SELECT 1 FROM articles WHERE link = ?', k).toArray().length === 0);
  const id = Number(
    sql.exec(
      'INSERT INTO proposals (received_at, mode, title, summary, sources, wallet, symbol) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
      now, p.mode, p.title, p.summary, JSON.stringify(p.sources), p.wallet, p.symbol
    ).toArray()[0].id
  );
  for (const k of keys) sql.exec('INSERT INTO articles VALUES (?, ?) ON CONFLICT (link) DO NOTHING', k, id);
  return { received: true, first };
}

/** One page: what came after the proposal with this id, oldest first. */
export function listProposals(sql: Sql, after: number): Array<Record<string, unknown>> {
  return sql.exec('SELECT * FROM proposals WHERE id > ? ORDER BY id LIMIT ?', after, INBOX_PAGE).toArray().map((r) => ({
    id: Number(r.id), receivedAt: new Date(Number(r.received_at)).toISOString(), mode: r.mode, title: r.title, summary: r.summary,
    sources: JSON.parse(String(r.sources)) as string[], wallet: r.wallet ?? null, symbol: r.symbol ?? null,
  }));
}

// ---- in the Worker ----

/** Compares the hashes, so the time it takes says nothing about where a wrong key differs. */
async function isReadKey(given: string, key: string | undefined): Promise<boolean> {
  if (!key || key.length < MIN_READ_KEY) return false;
  const [a, b] = await Promise.all([given, key].map(async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))));
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}

/** POST /api/memorials/proposals: send one. GET …/inbox: read them, for us only. The rate limit is checked before this. */
export async function handleProposals(
  req: Request,
  book: DurableObjectNamespace | undefined,
  readKey: string | undefined,
  cors: Record<string, string>,
  clock: () => number
): Promise<Response> {
  const url = new URL(req.url);
  const inbox = url.pathname === PROPOSALS_INBOX_PATH;
  if (inbox) {
    const given = /^Bearer (.+)$/.exec(req.headers.get('Authorization') ?? '')?.[1] ?? '';
    // A 404, not a 403: nobody needs to know that there is something to read.
    if (req.method !== 'GET' || !(await isReadKey(given, readKey))) return json(404, { error: 'not_found' });
  } else if (!cors['Access-Control-Allow-Origin'] && !fromItsOwnSite(req)) {
    return json(403, { error: 'forbidden_origin' }, cors);
  }
  if (!book) return json(503, { error: 'proposals_unavailable' }, cors);

  const stub = book.get(book.idFromName('proposals'));
  try {
    if (inbox) {
      const after = /^\d{1,12}$/.exec(url.searchParams.get('after') ?? '')?.[0] ?? '0';
      return json(200, { proposals: await (await stub.fetch(`https://candles/proposals?after=${after}`)).json() });
    }

    const raw = await readUpTo(req, MAX_BODY_BYTES);
    if (raw === null) return json(413, { error: 'too_large' }, cors);
    const now = clock(); // only now: a body can take minutes to arrive
    let input: unknown;
    try {
      input = JSON.parse(raw);
    } catch {
      return json(400, { error: 'invalid_proposal' }, cors);
    }
    const read = readProposal(input);
    if (!read) return json(400, { error: 'invalid_proposal' }, cors);

    const body = JSON.stringify({ ...read, ip: clientKey(req.headers.get('CF-Connecting-IP')), day: new Date(now).toISOString().slice(0, 10), now });
    const kept = (await (await stub.fetch('https://candles/proposals', { method: 'POST', body })).json()) as ReturnType<typeof keepProposal>;
    return json(kept.received ? 201 : kept.error === 'enough_for_today' ? 429 : 503, kept, cors);
  } catch (e) {
    console.error('[proposals] storage unavailable:', String(e));
    return json(503, { error: 'proposals_unavailable' }, cors);
  }
}
