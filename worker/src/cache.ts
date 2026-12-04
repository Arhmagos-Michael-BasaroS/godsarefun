// Cache-through for Coingecko responses in Workers KV.
//
// KV's minimum expirationTtl is 60 s, but some routes want ~30 s freshness. So freshness is
// LOGICAL (fetched_at in the KV metadata vs the route's ttl), and the physical expiry is
// STALE_MAX_S. The time in between is a stale-if-error window: when Coingecko fails (429, 5xx,
// timeout, a key problem), the last good answer is served, labelled "stale" with its real age.

import { fetchUpstream, type UpstreamConfig } from './coingecko';
import type { UpstreamRoute } from './routes';

export const STALE_MAX_S = 3600;
export const NEGATIVE_TTL_S = 60;
const KEY_PREFIX = 'cg:v1:';

export interface CacheMeta {
  fetched_at: number; // ms since epoch
  status: 200 | 404;
}

export type Outcome =
  | { kind: 'ok'; cache: 'hit' | 'miss' | 'stale'; body: string; fetchedAt: number; ttl: number }
  | { kind: 'not_found' }
  | { kind: 'error'; status: 400 | 502 | 503; error: string; retryAfter?: string };

interface Ctx {
  waitUntil(p: Promise<unknown>): void;
}

export function cacheKey(route: UpstreamRoute): string {
  return KEY_PREFIX + route.path;
}

export async function cachedFetch(
  kv: KVNamespace,
  ctx: Ctx,
  cfg: UpstreamConfig,
  route: UpstreamRoute,
  now: number,
): Promise<Outcome> {
  const key = cacheKey(route);

  let cached: { value: string | null; metadata: CacheMeta | null } = { value: null, metadata: null };
  try {
    cached = await kv.getWithMetadata<CacheMeta>(key, 'text');
  } catch (e) {
    console.error('[cg] KV read failed; treating as a miss', key, String(e));
  }
  const meta = cached.metadata;
  const age = meta ? now - meta.fetched_at : Infinity;

  if (cached.value !== null && meta) {
    if (meta.status === 404 && age < NEGATIVE_TTL_S * 1000) return { kind: 'not_found' };
    if (meta.status === 200 && age >= 0 && age < route.ttl * 1000) {
      return { kind: 'ok', cache: 'hit', body: cached.value, fetchedAt: meta.fetched_at, ttl: route.ttl };
    }
  }
  const stale =
    cached.value !== null && meta?.status === 200 && age < STALE_MAX_S * 1000
      ? { body: cached.value, fetchedAt: meta.fetched_at }
      : null;

  const up = await fetchUpstream(cfg, route.path);

  if (up.status === 200) {
    // Validate once; hits are served as text without re-parsing. Only a JSON object (or array)
    // is accepted: a bare null/number/string would reach the app as `"data": null` (G3 W1-4).
    let parsed: unknown;
    try {
      parsed = JSON.parse(up.text);
    } catch {
      parsed = undefined;
    }
    if (parsed === null || typeof parsed !== 'object') {
      console.error('[cg] upstream 200 without a JSON object body', route.path);
      return staleOr(stale, route, { kind: 'error', status: 502, error: 'upstream_bad_response' });
    }
    put(kv, ctx, key, up.text, { fetched_at: now, status: 200 }, STALE_MAX_S);
    return { kind: 'ok', cache: 'miss', body: up.text, fetchedAt: now, ttl: route.ttl };
  }

  if (up.status === 404) {
    put(kv, ctx, key, 'null', { fetched_at: now, status: 404 }, NEGATIVE_TTL_S);
    return { kind: 'not_found' };
  }

  if (up.status === 400 || up.status === 422) {
    return { kind: 'error', status: 400, error: 'upstream_rejected_params' };
  }

  if (up.status === 401 || up.status === 403) {
    console.error('[cg] upstream auth failure', up.status, '- check the COINGECKO_API_KEY secret and plan');
    return staleOr(stale, route, { kind: 'error', status: 502, error: 'upstream_auth' });
  }

  if (up.status === 429) {
    return staleOr(stale, route, {
      kind: 'error',
      status: 503,
      error: 'upstream_rate_limited',
      retryAfter: clampRetryAfter(up.retryAfter),
    });
  }

  console.error('[cg] upstream unavailable', up.status, route.path);
  return staleOr(stale, route, { kind: 'error', status: 502, error: 'upstream_unavailable' });
}

/** Upstream Retry-After as whole seconds clamped to [1, 300]; dates and junk fall back to 30 (G3 W1-3). */
export function clampRetryAfter(raw: string | null): string {
  const v = raw?.trim() ?? '';
  if (!/^\d{1,10}$/.test(v)) return '30';
  return String(Math.min(300, Math.max(1, Number(v))));
}

function staleOr(
  stale: { body: string; fetchedAt: number } | null,
  route: UpstreamRoute,
  err: Outcome,
): Outcome {
  if (!stale) return err;
  return { kind: 'ok', cache: 'stale', body: stale.body, fetchedAt: stale.fetchedAt, ttl: route.ttl };
}

function put(kv: KVNamespace, ctx: Ctx, key: string, value: string, metadata: CacheMeta, expirationTtl: number) {
  ctx.waitUntil(
    kv.put(key, value, { expirationTtl, metadata }).catch((e: unknown) => {
      console.error('[cg] KV write failed', key, String(e));
    }),
  );
}
