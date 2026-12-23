// godsare.fun Worker: GET /api/cg/* (the Coingecko proxy with a KV cache), /api/omens (the three
// Omen cards), /api/quote (the signed SOL/USD rate) and /api/health. The contract is in ../README.md.
// and /api/candles (the shared candles of /m, the only thing here a visitor can change).
// This entry module exports ONLY the handler, the Durable Object class and types: workerd treats any other named
// export as an entrypoint and refuses to start. Helpers live in ./http.ts.

import { cachedFetch } from './cache';
import { CANDLES_PATH, CandleBook, handleCandles } from './candles';
import { clientKey } from './clientKey';
import { ConfigError, upstreamConfig } from './coingecko';
import { handleMemorialProposals, handleWelcomeShrines } from './eternal';
import { corsHeaders, json, respond } from './http';
import { createW1OutcomeFetcher, handleOmensRequest, type CoingeckoJsonFetcher } from './omens';
import { handleProposals, PROPOSALS_INBOX_PATH, PROPOSALS_PATH } from './proposals';
import { buildQuote } from './quote';
import { BadRequest, resolveRoute } from './routes';

export { CandleBook };

export interface Env {
  CG_CACHE: KVNamespace;
  COINGECKO_API_KEY?: string; // Worker secret (wrangler secret put COINGECKO_API_KEY); never a [var]
  COINGECKO_API_BASE?: string;
  ALLOWED_ORIGINS?: string; // comma-separated exact origins
  RATE_LIMITER?: RateLimit; // optional [[ratelimits]] binding
  CANDLE_BOOK?: DurableObjectNamespace; // the shared candles and the proposals; without it both answer 503
  PROPOSALS_READ_KEY?: string; // Worker secret, 32+ characters: reads the proposals. Without it nobody can.
  QUOTE_SIGNER_KEYPAIR?: string; // Worker secret: the devnet quote key (Solana keypair JSON); never a [var]
  HELIUS_API_KEY?: string; // Worker secret: the keyed Solana RPC for /api/omens (public RPCs refuse Workers)
  SOLANA_RPC_URL?: string; // optional overrides of the two RPC endpoints
  SOLANA_DEVNET_RPC_URL?: string;
  SOLANA_CLUSTER?: string; // "devnet": a mint unknown on mainnet is looked up on devnet too
}

const CG_PREFIX = '/api/cg/';
const OMENS_PATH = '/api/omens';

/** /api/omens reads Coingecko through the /api/cg/* cache: one key path, shared entries, real ages. */
function omensCoingecko(env: Env, ctx: ExecutionContext): CoingeckoJsonFetcher | undefined {
  let cfg;
  try {
    cfg = upstreamConfig(env);
  } catch (e) {
    // No key: the handler answers from the RPC alone. An untrusted base: the handler fails closed (500).
    if (e instanceof ConfigError) return undefined;
    throw e;
  }
  return createW1OutcomeFetcher((path, ttl) => cachedFetch(env.CG_CACHE, ctx, cfg, { path, ttl }, Date.now()));
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const cors = corsHeaders(req.headers.get('Origin'), env.ALLOWED_ORIGINS);

    if (url.pathname === '/api/omens/welcome' && req.method === 'GET') {
      return handleWelcomeShrines(cors);
    }

    // Before the shared checks below: the Omens handler has its own preflight, method and rate-limit checks.
    if (url.pathname === OMENS_PATH || url.pathname.startsWith(`${OMENS_PATH}/`)) {
      return handleOmensRequest(req, env, ctx, { cgFetcher: omensCoingecko(env, ctx) });
    }

    const isCandles = url.pathname === CANDLES_PATH || url.pathname.startsWith(`${CANDLES_PATH}/`);
    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          'Access-Control-Allow-Methods': isCandles || url.pathname === PROPOSALS_PATH ? 'GET, POST, OPTIONS' : 'GET, OPTIONS',
          ...(url.pathname === PROPOSALS_PATH ? { 'Access-Control-Allow-Headers': 'Content-Type' } : {}), // it sends JSON
          'Access-Control-Max-Age': '86400',
        },
      });
    }
    const isProposing = (url.pathname === PROPOSALS_PATH && req.method === 'POST') || url.pathname === PROPOSALS_INBOX_PATH;
    if (req.method !== 'GET' && !isCandles && !isProposing) return json(405, { error: 'method_not_allowed' }, { ...cors, Allow: 'GET, OPTIONS' });

    if (url.pathname === '/api/health') {
      let upstream = 'misconfigured';
      try {
        upstream = new URL(upstreamConfig(env).base).host;
      } catch {
        /* reported as misconfigured */
      }
      return json(200, { ok: upstream !== 'misconfigured', upstream, cache: Boolean(env.CG_CACHE) }, cors);
    }

    if (url.pathname === PROPOSALS_PATH && !isProposing) {
      return handleMemorialProposals(cors);
    }

    const isQuote = url.pathname === '/api/quote';
    if (!isQuote && !isCandles && !isProposing && !url.pathname.startsWith(CG_PREFIX)) return json(404, { error: 'not_found' }, cors);

    if (env.RATE_LIMITER) {
      const ip = clientKey(req.headers.get('CF-Connecting-IP'));
      let allowed = true;
      try {
        allowed = (await env.RATE_LIMITER.limit({ key: ip })).success;
      } catch (e) {
        // Fail open: a limiter hiccup must not take reads down; KV + Coingecko limits still bound the cost (G3 W1-3).
        console.error('[cg] rate limiter unavailable; failing open:', String(e));
      }
      if (!allowed) return json(429, { error: 'rate_limited' }, { ...cors, 'Retry-After': '60' });
    }

    if (isCandles) return handleCandles(req, env.CANDLE_BOOK, cors, Date.now());
    if (isProposing) return handleProposals(req, env.CANDLE_BOOK, env.PROPOSALS_READ_KEY, cors, Date.now());

    if (isQuote) {
      let qcfg;
      try {
        qcfg = upstreamConfig(env);
      } catch (e) {
        if (e instanceof ConfigError) return json(500, { error: 'misconfigured' }, cors);
        throw e;
      }
      const q = await buildQuote(env.CG_CACHE, ctx, qcfg, env.QUOTE_SIGNER_KEYPAIR, Date.now());
      if (q.kind === 'error') {
        return json(q.status, { error: q.error }, { ...cors, ...(q.retryAfter ? { 'Retry-After': q.retryAfter } : {}) });
      }
      return new Response(q.body, {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', ...cors },
      });
    }

    let route;
    try {
      route = resolveRoute(url.pathname.slice(CG_PREFIX.length), url.searchParams);
    } catch (e) {
      if (e instanceof BadRequest) return json(400, { error: 'bad_request', detail: e.message }, cors);
      throw e;
    }
    if (!route) return json(404, { error: 'not_found' }, cors);

    let cfg;
    try {
      cfg = upstreamConfig(env);
    } catch (e) {
      if (e instanceof ConfigError) {
        console.error('[cg] misconfigured:', e.message);
        return json(500, { error: 'misconfigured' }, cors);
      }
      throw e;
    }

    const outcome = await cachedFetch(env.CG_CACHE, ctx, cfg, route, Date.now());
    return respond(outcome, cors, Date.now());
  },
} satisfies ExportedHandler<Env>;
