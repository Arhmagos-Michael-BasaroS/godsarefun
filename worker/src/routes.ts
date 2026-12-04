// The /api/cg/* route table. Each public route maps to exactly ONE Coingecko path.
// The upstream query string is rebuilt here from validated values only, so a client can't
// reach other Coingecko endpoints or inflate the cache key space. Every path below was
// verified live against the Analyst API on 2026-12-04 (12/12 returned 200).

export class BadRequest extends Error {}

export interface UpstreamRoute {
  /** Coingecko path + canonical query string (fixed param order). Also the cache key. */
  path: string;
  /** Logical freshness in seconds: younger cache entries are served without an upstream call. */
  ttl: number;
}

const NET = '/onchain/networks/solana';

/** Solana base58 public key (mints and pools are both 32-byte keys: 32–44 chars). */
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function address(segment: string, what: string): string {
  if (!SOLANA_ADDRESS.test(segment)) throw new BadRequest(`${what} must be a Solana base58 address`);
  return segment;
}

function intParam(q: URLSearchParams, name: string, def: number, min: number, max: number): number {
  const raw = q.get(name);
  if (raw === null || raw === '') return def;
  if (!/^\d{1,4}$/.test(raw)) throw new BadRequest(`${name} must be an integer ${min}..${max}`);
  const n = Number(raw);
  if (n < min || n > max) throw new BadRequest(`${name} must be an integer ${min}..${max}`);
  return n;
}

function enumParam<T extends string>(q: URLSearchParams, name: string, def: T, allowed: readonly T[]): T {
  const raw = q.get(name);
  if (raw === null || raw === '') return def;
  if (!(allowed as readonly string[]).includes(raw)) throw new BadRequest(`${name} must be one of ${allowed.join(', ')}`);
  return raw as T;
}

const OHLCV_AGGREGATES = { day: ['1'], hour: ['1', '4', '12'], minute: ['1', '5', '15'] } as const;
type Timeframe = keyof typeof OHLCV_AGGREGATES;
const OHLCV_TTL: Record<Timeframe, number> = { minute: 60, hour: 300, day: 1800 };

/**
 * Resolve the part of the path after `/api/cg/` to an upstream route.
 * Returns null for an unknown route (→ 404); throws BadRequest for a known route with bad input (→ 400).
 */
export function resolveRoute(subpath: string, q: URLSearchParams): UpstreamRoute | null {
  const s = subpath.split('/');

  if (s.length === 1 && s[0] === 'sol-usd') {
    return { path: '/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true', ttl: 30 };
  }

  if (s.length === 2 && s[0] === 'pools' && s[1] === 'trending') {
    const duration = enumParam(q, 'duration', '24h', ['5m', '1h', '6h', '24h'] as const);
    const page = intParam(q, 'page', 1, 1, 10);
    return { path: `${NET}/trending_pools?include=base_token,quote_token&page=${page}&duration=${duration}`, ttl: 60 };
  }

  if (s.length === 2 && s[0] === 'pools' && s[1] === 'new') {
    const page = intParam(q, 'page', 1, 1, 10);
    return { path: `${NET}/new_pools?include=base_token,quote_token&page=${page}`, ttl: 60 };
  }

  if (s[0] === 'token' && s.length >= 2 && s.length <= 3) {
    const mint = address(s[1], 'token');
    const leaf = s[2];
    if (leaf === undefined) return { path: `${NET}/tokens/${mint}`, ttl: 60 };
    if (leaf === 'info') return { path: `${NET}/tokens/${mint}/info`, ttl: 600 };
    if (leaf === 'holders') return { path: `${NET}/tokens/${mint}/top_holders`, ttl: 300 };
    if (leaf === 'trades') return { path: `${NET}/tokens/${mint}/trades`, ttl: 30 };
    if (leaf === 'pools') {
      const page = intParam(q, 'page', 1, 1, 10);
      return { path: `${NET}/tokens/${mint}/pools?include=base_token,quote_token&page=${page}`, ttl: 120 };
    }
    return null;
  }

  if (s[0] === 'pool' && s.length >= 3) {
    const pool = address(s[1], 'pool');
    if (s.length === 3 && s[2] === 'trades') return { path: `${NET}/pools/${pool}/trades`, ttl: 30 };
    if (s.length === 4 && s[2] === 'ohlcv') {
      const tf = s[3] as Timeframe;
      if (!(tf in OHLCV_AGGREGATES)) throw new BadRequest('timeframe must be one of day, hour, minute');
      const aggregate = enumParam(q, 'aggregate', '1', OHLCV_AGGREGATES[tf]);
      const limit = intParam(q, 'limit', 100, 1, 1000);
      const token = enumParam(q, 'token', 'base', ['base', 'quote'] as const);
      return {
        path: `${NET}/pools/${pool}/ohlcv/${tf}?aggregate=${aggregate}&limit=${limit}&currency=usd&token=${token}`,
        ttl: OHLCV_TTL[tf],
      };
    }
    return null;
  }

  return null;
}
