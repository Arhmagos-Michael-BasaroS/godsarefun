// GET /api/quote: a SOL/USD rate signed with the Worker's Ed25519 quote key, for `shrine::buy`.
// The program verifies the signature through the Ed25519 precompile, then checks the exact
// 36-byte message: b"godsarefun:solusd:v1" ‖ sol_usd_micro (u64 LE) ‖ expires_at (i64 LE),
// a rate within $1–$100k, and `now ≤ expires_at ≤ now + 300 s`.
//
// G3 W1-1: never sign a rate from the stale-if-error cache. The rate must come from W1's cache as `hit` or
// `miss` (never `stale`), be ≤ 60 s old in our cache, and carry a CoinGecko `last_updated_at` ≤ 5 min old.
// So a signed rate can be up to ≈ 5 min old and the quote lives 2 min more, and any quote can be replayed in
// that window (the money-path review, 2026-12-12): accepted for DEVNET test SOL; tighten both before mainnet.

import { cachedFetch } from './cache';
import type { UpstreamConfig } from './coingecko';
import { resolveRoute } from './routes';

export const QUOTE_DOMAIN = 'godsarefun:solusd:v1';
export const QUOTE_TTL_S = 120;
export const MAX_CACHE_AGE_S = 60;
export const MAX_UPSTREAM_PRICE_AGE_S = 300;
export const MIN_SOL_USD_MICRO = 1_000_000n; // $1 (= the program's bound)
export const MAX_SOL_USD_MICRO = 100_000_000_000n; // $100,000

export function quoteMessage(solUsdMicro: bigint, expiresAt: bigint): Uint8Array {
  const m = new Uint8Array(36);
  m.set(new TextEncoder().encode(QUOTE_DOMAIN), 0);
  const v = new DataView(m.buffer);
  v.setBigUint64(20, solUsdMicro, true);
  v.setBigInt64(28, expiresAt, true);
  return m;
}

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function base58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let out = '';
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = '1' + out;
  }
  return out;
}

export function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class QuoteConfigError extends Error {}

export interface QuoteSigner {
  key: CryptoKey;
  address: string;
}

// PKCS#8 wrapper for a raw 32-byte Ed25519 seed (RFC 8410).
const PKCS8_ED25519_PREFIX = new Uint8Array([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20]);

let cached: { secret: string; signer: Promise<QuoteSigner> } | null = null;

/** Load the quote key from the Worker secret (a Solana keypair JSON: 64 bytes = seed ‖ pubkey). */
export function loadQuoteSigner(secret: string | undefined): Promise<QuoteSigner> {
  if (!secret || !secret.trim()) return Promise.reject(new QuoteConfigError('QUOTE_SIGNER_KEYPAIR is not set'));
  if (cached && cached.secret === secret) return cached.signer;
  const signer = (async () => {
    let bytes: number[];
    try {
      bytes = JSON.parse(secret);
    } catch {
      throw new QuoteConfigError('QUOTE_SIGNER_KEYPAIR is not a JSON byte array');
    }
    if (!Array.isArray(bytes) || bytes.length !== 64 || bytes.some((b) => !Number.isInteger(b) || b < 0 || b > 255)) {
      throw new QuoteConfigError('QUOTE_SIGNER_KEYPAIR must be 64 bytes (a Solana keypair)');
    }
    const seed = Uint8Array.from(bytes.slice(0, 32));
    const pub = Uint8Array.from(bytes.slice(32));
    const pkcs8 = new Uint8Array(PKCS8_ED25519_PREFIX.length + 32);
    pkcs8.set(PKCS8_ED25519_PREFIX, 0);
    pkcs8.set(seed, PKCS8_ED25519_PREFIX.length);
    const key = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'Ed25519' }, false, ['sign']);
    // Self-check: the stored public key must belong to the seed, or every quote would be rejected on-chain.
    const probe = new TextEncoder().encode('godsarefun:quote-key-self-check');
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key, probe));
    const pubKey = await crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']);
    if (!(await crypto.subtle.verify({ name: 'Ed25519' }, pubKey, sig, probe))) {
      throw new QuoteConfigError('QUOTE_SIGNER_KEYPAIR public key does not match its seed');
    }
    return { key, address: base58(pub) };
  })();
  cached = { secret, signer };
  signer.catch(() => {
    if (cached?.signer === signer) cached = null;
  });
  return signer;
}

export type QuoteOutcome =
  | { kind: 'ok'; body: string }
  | { kind: 'error'; status: 500 | 502 | 503; error: string; retryAfter?: string };

interface Ctx {
  waitUntil(p: Promise<unknown>): void;
}

export async function buildQuote(
  kv: KVNamespace,
  ctx: Ctx,
  cfg: UpstreamConfig,
  signerSecret: string | undefined,
  nowMs: number,
): Promise<QuoteOutcome> {
  let signer: QuoteSigner;
  try {
    signer = await loadQuoteSigner(signerSecret);
  } catch (e) {
    console.error('[quote] misconfigured:', e instanceof Error ? e.message : String(e));
    return { kind: 'error', status: 500, error: 'misconfigured' };
  }

  const route = resolveRoute('sol-usd', new URLSearchParams())!;
  const o = await cachedFetch(kv, ctx, cfg, route, nowMs);
  if (o.kind !== 'ok') {
    return { kind: 'error', status: 503, error: 'rate_unavailable', retryAfter: o.kind === 'error' ? o.retryAfter : undefined };
  }
  const ageS = Math.max(0, Math.floor((nowMs - o.fetchedAt) / 1000));
  if (o.cache === 'stale' || ageS > MAX_CACHE_AGE_S) {
    return { kind: 'error', status: 503, error: 'rate_stale', retryAfter: '15' };
  }
  let usd: unknown;
  let upstreamAt: unknown;
  try {
    const body = JSON.parse(o.body) as { solana?: { usd?: unknown; last_updated_at?: unknown } };
    usd = body.solana?.usd;
    upstreamAt = body.solana?.last_updated_at;
  } catch {
    return { kind: 'error', status: 502, error: 'rate_unreadable' };
  }
  if (typeof usd !== 'number' || !Number.isFinite(usd) || usd <= 0) {
    return { kind: 'error', status: 502, error: 'rate_unreadable' };
  }
  if (typeof upstreamAt !== 'number' || nowMs / 1000 - upstreamAt > MAX_UPSTREAM_PRICE_AGE_S) {
    return { kind: 'error', status: 503, error: 'rate_stale', retryAfter: '30' };
  }
  const micro = BigInt(Math.round(usd * 1_000_000));
  if (micro < MIN_SOL_USD_MICRO || micro > MAX_SOL_USD_MICRO) {
    return { kind: 'error', status: 502, error: 'rate_out_of_range' };
  }
  const expiresAt = BigInt(Math.floor(nowMs / 1000) + QUOTE_TTL_S);
  const message = quoteMessage(micro, expiresAt);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, signer.key, message));

  const payload = {
    meta: { source: 'CoinGecko', fetched_at: new Date(o.fetchedAt).toISOString(), age_s: ageS, cache: o.cache },
    data: {
      sol_usd_micro: micro.toString(),
      expires_at: Number(expiresAt),
      quote_signer: signer.address,
      signature_hex: toHex(signature),
      message_hex: toHex(message),
    },
  };
  return { kind: 'ok', body: JSON.stringify(payload) };
}
