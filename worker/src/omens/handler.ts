/**
 * Cloudflare Worker route handler for `/api/omens` (hybrid Divination).
 *
 * Combines keyed Solana RPC `getAccountInfo` (`jsonParsed`) authority inspection with
 * CoinGecko Onchain token/holder/pool data, cached in Workers KV with stale-if-error fallback.
 */

import { clientKey } from '../clientKey';
import { isValidSolanaMint } from './base58';
import {
  CoingeckoConfigError,
  type CoingeckoJsonFetcher,
  createCoingeckoFetcher,
  emptyCoingeckoOmensData,
  fetchCoingeckoOmensData,
  resolveCoingeckoConfig,
} from './coingecko';
import { buildOmensResponse } from './scoring';
import { fetchSolanaMintInspection } from './solanaRpc';
import type { OmensEnv, SolanaCluster } from './types';

export const OMENS_FRESH_TTL_S = 60;
export const OMENS_STALE_MAX_S = 3600;
const OMENS_CACHE_PREFIX = 'omens:v1:';
const OMENS_PATH_PREFIX = '/api/omens';
const DEFAULT_ALLOWED_ORIGINS =
  'http://localhost:5173,http://localhost:4173,http://127.0.0.1:5173,http://127.0.0.1:4173,https://godsare.fun,https://www.godsare.fun,https://gods.michaelism.org';

interface CacheMeta {
  fetched_at: number;
}

export interface OmensHandlerDeps {
  fetchFn?: typeof fetch;
  cgFetcher?: CoingeckoJsonFetcher;
  now?: () => number;
}

function buildCorsHeaders(request: Request, env: OmensEnv): Record<string, string> {
  const origin = request.headers.get('Origin');
  const rawAllowed = env.ALLOWED_ORIGINS?.trim() || DEFAULT_ALLOWED_ORIGINS;
  const allowed = rawAllowed
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
  if (origin && allowed.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(
  status: number,
  body: unknown,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...headers,
    },
  });
}

function extractMintFromRequest(url: URL): string {
  const queryMint = url.searchParams.get('mint')?.trim();
  if (queryMint) return queryMint;

  if (url.pathname.startsWith(`${OMENS_PATH_PREFIX}/`)) {
    try {
      return decodeURIComponent(url.pathname.slice(OMENS_PATH_PREFIX.length + 1)).trim();
    } catch {
      return '';
    }
  }
  return '';
}

function parseClusterParam(url: URL): SolanaCluster | undefined | 'invalid' {
  const raw = url.searchParams.get('cluster')?.trim().toLowerCase();
  if (!raw) return undefined;
  if (raw === 'mainnet-beta' || raw === 'mainnet') return 'mainnet-beta';
  if (raw === 'devnet') return 'devnet';
  return 'invalid';
}

function scheduleCacheWrite(
  kv: KVNamespace | undefined,
  ctx: Pick<ExecutionContext, 'waitUntil'> | undefined,
  key: string,
  value: string,
  nowMs: number,
): void {
  if (!kv) return;
  const writePromise = kv
    .put(key, value, {
      expirationTtl: OMENS_STALE_MAX_S,
      metadata: { fetched_at: nowMs } satisfies CacheMeta,
    })
    .catch((err) => {
      console.error('[omens] KV write failed', String(err));
    });

  if (ctx) {
    ctx.waitUntil(writePromise);
  }
}

/**
 * Handles `GET /api/omens?mint=<mint>` and `GET /api/omens/<mint>`.
 */
export async function handleOmensRequest(
  request: Request,
  env: OmensEnv,
  ctx?: Pick<ExecutionContext, 'waitUntil'>,
  deps?: OmensHandlerDeps,
): Promise<Response> {
  const cors = buildCorsHeaders(request, env);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  if (request.method !== 'GET') {
    return jsonResponse(405, { error: 'method_not_allowed' }, { ...cors, Allow: 'GET, OPTIONS' });
  }

  const url = new URL(request.url);
  const mint = extractMintFromRequest(url);
  if (!isValidSolanaMint(mint)) {
    return jsonResponse(
      400,
      { error: 'invalid_mint', detail: 'A valid Solana token mint address is required.' },
      cors,
    );
  }

  const explicitCluster = parseClusterParam(url);
  if (explicitCluster === 'invalid') {
    return jsonResponse(
      400,
      { error: 'invalid_cluster', detail: 'cluster must be mainnet-beta or devnet.' },
      cors,
    );
  }

  // Validate CoinGecko base URL before any upstream or cache bypass so untrusted bases fail closed.
  let cgFetcher: CoingeckoJsonFetcher | null = deps?.cgFetcher ?? null;
  if (!cgFetcher) {
    try {
      const cfg = resolveCoingeckoConfig(env);
      if (cfg) {
        cgFetcher = createCoingeckoFetcher(cfg, deps?.fetchFn ?? fetch);
      }
    } catch (err) {
      if (err instanceof CoingeckoConfigError) {
        console.error('[omens] misconfigured CoinGecko upstream');
        return jsonResponse(500, { error: 'misconfigured' }, cors);
      }
      throw err;
    }
  }

  if (env.RATE_LIMITER) {
    const clientIp = clientKey(request.headers.get('CF-Connecting-IP'));
    try {
      const { success } = await env.RATE_LIMITER.limit({ key: `omens:${clientIp}` });
      if (!success) {
        return jsonResponse(429, { error: 'rate_limited' }, cors);
      }
    } catch (err) {
      console.error('[omens] rate limiter failed; allowing request', String(err));
    }
  }

  const nowMs = (deps?.now ?? Date.now)();
  const kv = env.CG_CACHE ?? env.OMENS_KV;
  const clusterKey = explicitCluster ?? (env.SOLANA_CLUSTER?.trim() === 'devnet' ? 'auto-devnet' : 'mainnet-beta');
  const cacheKey = `${OMENS_CACHE_PREFIX}${clusterKey}:${mint}`;

  let staleBody: string | null = null;
  if (kv) {
    try {
      const cached = await kv.getWithMetadata<CacheMeta>(cacheKey, 'text');
      const meta = cached.metadata;
      const ageMs = meta ? nowMs - meta.fetched_at : Infinity;
      if (cached.value !== null && meta && ageMs >= 0) {
        if (ageMs < OMENS_FRESH_TTL_S * 1000) {
          return new Response(cached.value, {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'public, max-age=30',
              'X-Cache': 'HIT',
              'X-Data-Attribution': 'Data by Coingecko API',
              ...cors,
            },
          });
        }
        if (ageMs < OMENS_STALE_MAX_S * 1000) {
          staleBody = cached.value;
        }
      }
    } catch (err) {
      console.error('[omens] KV read failed; treating as miss', String(err));
    }
  }

  const [rpc, cg] = await Promise.all([
    fetchSolanaMintInspection(mint, env, {
      cluster: explicitCluster,
      fetchFn: deps?.fetchFn,
    }),
    cgFetcher
      ? fetchCoingeckoOmensData(mint, cgFetcher)
      : Promise.resolve(emptyCoingeckoOmensData(['coingecko:not_configured'])),
  ]);

  if (rpc.status === 'rpc_error' && !cg.dataAvailable && staleBody !== null) {
    return new Response(staleBody, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=0',
        'X-Cache': 'STALE',
        'X-Data-Attribution': 'Data by Coingecko API',
        ...cors,
      },
    });
  }

  const responsePayload = buildOmensResponse({ mint, rpc, cg, nowMs });
  const serialized = JSON.stringify(responsePayload);
  const isDegraded = rpc.status === 'rpc_error' || !cg.dataAvailable;

  if (!isDegraded) {
    scheduleCacheWrite(kv, ctx, cacheKey, serialized, nowMs);
  }

  return new Response(serialized, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': isDegraded ? 'no-store' : 'public, max-age=30',
      'X-Cache': 'MISS',
      'X-Data-Attribution': 'Data by Coingecko API',
      ...cors,
    },
  });
}
