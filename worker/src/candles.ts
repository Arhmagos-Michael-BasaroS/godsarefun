// The shared candles of /m: everyone sees the same count. One Durable Object keeps them, so two candles lit at the
// same moment are both counted. It counts CANDLES, never people, and starts at zero: no number here is ever made up.
//
// Who may light: a browser lights one candle per page and day (the app remembers that itself). Here only a ceiling
// stands against scripts, per network address: many phones share one address, so it can't be one.
// The address is never stored. It is hashed with a random salt made for the UTC day; the first candle of the next
// day deletes that salt, with every hash made from it. An IPv6 address counts by its /64 (see clientKey.ts).

import { clientKey } from './clientKey';
import { WAVE_1_MEMORIALS_AND_MOMENTS } from './eternal';
import { fromItsOwnSite, json } from './http';
import { createProposalTables, keepProposal, listProposals, type Proposal } from './proposals';

export const CANDLES_PATH = '/api/candles';
export const MAX_PER_ADDRESS_AND_DAY = 20;

const SLUGS: ReadonlySet<string> = new Set(WAVE_1_MEMORIALS_AND_MOMENTS.map((m) => m.slug));

/** The part of a Durable Object's state this class uses (a plain interface, so the tests can stand in for it). */
export interface CandleStorage {
  sql: { exec(query: string, ...bindings: unknown[]): { toArray(): Array<Record<string, unknown>> } };
}

export class CandleBook {
  private readonly sql: CandleStorage['sql'];

  constructor(state: { storage: CandleStorage }) {
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS totals (slug TEXT PRIMARY KEY, candles INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL)');
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS today (day TEXT, slug TEXT, address TEXT, candles INTEGER NOT NULL, PRIMARY KEY (day, slug, address))'
    );
    createProposalTables(this.sql);
  }

  /** Only the Worker below calls this; the object has no public address. */
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/proposals') {
      if (req.method === 'GET') return Response.json(listProposals(this.sql, Number(url.searchParams.get('after') ?? 0)));
      const p = (await req.json()) as { proposal: Proposal; keys: string[]; ip: string; day: string; now: number };
      const today = this.dayAt(p.day);
      return Response.json(keepProposal(this.sql, p.proposal, p.keys, await this.addressOf(p.ip, today), today, p.now));
    }
    if (req.method === 'GET') return Response.json(this.totals());
    const { slug, ip, day } = (await req.json()) as { slug: string; ip: string; day: string };
    const today = this.dayAt(day);
    return Response.json(this.light(slug, await this.addressOf(ip, today), today));
  }

  /**
   * The day never goes back. A request stamped before midnight can arrive after it (someone may even hold it back on
   * purpose): it counts for the day that has begun, or it would delete that day's salt and reset everyone's ceiling.
   */
  private dayAt(day: string): string {
    const newest = String(this.sql.exec('SELECT MAX(day) AS day FROM salts').toArray()[0]?.day ?? '');
    return newest > day ? newest : day;
  }

  private async addressOf(ip: string, day: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${this.saltOf(day)}|${ip}`));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  totals(): Record<string, number> {
    const rows = this.sql.exec('SELECT slug, candles FROM totals').toArray();
    return Object.fromEntries(rows.map((r) => [String(r.slug), Number(r.candles)]));
  }

  /** No `await` in here: the object runs it in one piece, so the ceiling and the total can't disagree. */
  light(slug: string, address: string, day: string): { counted: boolean; candles: number } {
    const row = this.sql.exec('SELECT candles FROM today WHERE day = ? AND slug = ? AND address = ?', day, slug, address).toArray()[0];
    const counted = Number(row?.candles ?? 0) < MAX_PER_ADDRESS_AND_DAY;
    if (counted) {
      this.sql.exec(
        'INSERT INTO today VALUES (?, ?, ?, 1) ON CONFLICT (day, slug, address) DO UPDATE SET candles = candles + 1',
        day, slug, address
      );
      this.sql.exec('INSERT INTO totals VALUES (?, 1) ON CONFLICT (slug) DO UPDATE SET candles = candles + 1', slug);
    }
    return { counted, candles: this.totals()[slug] ?? 0 };
  }

  /** Today's salt. A new day makes a new one and deletes the old salt with every address hashed by it. */
  private saltOf(day: string): string {
    const known = this.sql.exec('SELECT salt FROM salts WHERE day = ?', day).toArray()[0];
    if (known) return String(known.salt);
    const salt = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
    this.sql.exec('DELETE FROM salts');
    this.sql.exec('DELETE FROM today');
    this.sql.exec('INSERT INTO salts VALUES (?, ?)', day, salt);
    return salt;
  }
}

/** GET /api/candles: every page's total. POST /api/candles/<slug>: light one. The rate limit is checked before this. */
export async function handleCandles(
  req: Request,
  book: DurableObjectNamespace | undefined,
  cors: Record<string, string>,
  now: number
): Promise<Response> {
  if (!book) return json(503, { error: 'candles_unavailable' }, cors);
  const slug = new URL(req.url).pathname.slice(CANDLES_PATH.length + 1);
  if (req.method === 'GET' ? slug !== '' : !SLUGS.has(slug)) return json(404, { error: 'not_found' }, cors);
  if (req.method !== 'GET' && req.method !== 'POST') {
    return json(405, { error: 'method_not_allowed' }, { ...cors, Allow: 'GET, POST, OPTIONS' });
  }
  if (req.method === 'POST' && !cors['Access-Control-Allow-Origin'] && !fromItsOwnSite(req)) return json(403, { error: 'forbidden_origin' }, cors);

  const stub = book.get(book.idFromName('all'));
  try {
    if (req.method === 'GET') {
      const candles = (await (await stub.fetch('https://candles/')).json()) as Record<string, number>;
      return json(200, { candles }, cors);
    }
    const body = JSON.stringify({ slug, ip: clientKey(req.headers.get('CF-Connecting-IP')), day: new Date(now).toISOString().slice(0, 10) });
    const res = (await (await stub.fetch('https://candles/', { method: 'POST', body })).json()) as { counted: boolean; candles: number };
    return json(res.counted ? 200 : 429, { slug, ...res, ...(res.counted ? {} : { error: 'enough_for_today' }) }, cors);
  } catch (e) {
    console.error('[candles] storage unavailable:', String(e));
    return json(503, { error: 'candles_unavailable' }, cors);
  }
}
