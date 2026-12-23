// Response helpers. Kept OUT of the entry module on purpose: workerd treats every named export
// of src/index.ts as an entrypoint and refuses to start on a non-handler export (found by the
// first real `wrangler dev` run, 2026-12-04).

import type { Outcome } from './cache';

export const ATTRIBUTION = 'CoinGecko';

export function respond(o: Outcome, cors: Record<string, string>, now: number): Response {
  if (o.kind === 'not_found') return json(404, { error: 'not_found' }, cors);
  if (o.kind === 'error') {
    const extra: Record<string, string> = o.retryAfter ? { 'Retry-After': o.retryAfter } : {};
    return json(o.status, { error: o.error }, { ...cors, ...extra });
  }
  const ageS = Math.max(0, Math.floor((now - o.fetchedAt) / 1000));
  const meta = {
    source: ATTRIBUTION,
    fetched_at: new Date(o.fetchedAt).toISOString(),
    age_s: ageS,
    cache: o.cache,
  };
  // The body was validated as JSON when it was cached, so it is spliced in as text (no re-parse).
  const body = `{"meta":${JSON.stringify(meta)},"data":${o.body}}`;
  const maxAge = o.cache === 'stale' ? 0 : Math.max(0, o.ttl - ageS);
  return new Response(body, {
    status: 200,
    headers: {
      ...baseHeaders(),
      ...cors,
      'Cache-Control': `public, max-age=${maxAge}`,
      'X-Cache': o.cache,
    },
  });
}

export function corsHeaders(origin: string | null, allowedOrigins: string | undefined): Record<string, string> {
  const allowed = (allowedOrigins ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const h: Record<string, string> = { Vary: 'Origin' };
  if (origin && allowed.includes(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function baseHeaders(): Record<string, string> {
  return { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' };
}

export function json(status: number, payload: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...baseHeaders(), 'Cache-Control': 'no-store', ...extra },
  });
}

/**
 * Only Our own pages may light a candle or send a proposal: a page on another site must not do it in a visitor's name.
 * "Our own" is a page served from this very address (godsare.fun, or the workers.dev one), or an origin on the allowed
 * list, which the caller checks through the CORS headers.
 */
export function fromItsOwnSite(req: Request): boolean {
  try {
    return new URL(req.headers.get('Origin') ?? '').host === new URL(req.url).host;
  } catch {
    return false; // no origin, or the opaque "null"
  }
}

/** The body as text, or null when it is longer than `max` bytes. It stops reading there, so a huge body costs nothing. */
export async function readUpTo(req: Request, max: number): Promise<string | null> {
  if (Number(req.headers.get('Content-Length') ?? 0) > max) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.byteLength;
  }
  return new TextDecoder().decode(all);
}
