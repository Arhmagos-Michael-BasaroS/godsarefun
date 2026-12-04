/**
 * Null-safe CoinGecko Onchain API client & payload normalizer for Divination.
 *
 * Security: The API key is sent strictly via header (`x-cg-pro-api-key` or `x-cg-demo-api-key`)
 * and ONLY to the two official CoinGecko API hosts. Authority order (Architecture A3):
 * keyed Solana RPC is authoritative; CoinGecko `/info` authority fields are parsed strictly as
 * a fallback when RPC fails, and `null`/`unknown` is never treated as revoked.
 */

import type {
  AuthorityStatus,
  NormalizedCoingeckoOmensData,
  NormalizedHolderEntry,
  NormalizedPool,
  OmensEnv,
} from './types';

export const COINGECKO_PRO_BASE = 'https://pro-api.coingecko.com/api/v3';
export const COINGECKO_DEMO_BASE = 'https://api.coingecko.com/api/v3';
const DEFAULT_TIMEOUT_MS = 8000;

export class CoingeckoConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CoingeckoConfigError';
  }
}

export interface CoingeckoUpstreamConfig {
  base: string;
  header: 'x-cg-pro-api-key' | 'x-cg-demo-api-key';
  key: string;
}

export type CoingeckoJsonFetcher = (path: string) => Promise<{
  ok: boolean;
  status: number;
  data: unknown;
  fetchedAt?: number;
  cache?: 'hit' | 'miss' | 'stale';
}>;

/**
 * Structural match to W1's `Outcome` (`worker/src/cache.ts`), keeping W2 decoupled from W1 files.
 */
export type W1CacheOutcome =
  | { kind: 'ok'; cache: 'hit' | 'miss' | 'stale'; body: string; fetchedAt: number; ttl: number }
  | { kind: 'not_found' }
  | { kind: 'error'; status: number; error: string; retryAfter?: string };

/**
 * Matches W1 `worker/src/routes.ts` per-route freshness TTLs in seconds.
 */
export function inferW1RouteTtl(path: string): number {
  const cleanPath = path.split('?')[0] ?? path;
  if (cleanPath.endsWith('/info')) return 600;
  if (cleanPath.endsWith('/top_holders')) return 300;
  if (cleanPath.endsWith('/pools')) return 120;
  if (cleanPath.endsWith('/trades')) return 30;
  return 60;
}

/**
 * Wraps W1's `cachedFetch` so `/api/omens` shares W1's KV cache, single key path, and real fetch ages.
 */
export function createW1OutcomeFetcher(
  fetchViaW1: (path: string, ttlSeconds: number) => Promise<W1CacheOutcome>,
): CoingeckoJsonFetcher {
  return async (path: string) => {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const outcome = await fetchViaW1(normalizedPath, inferW1RouteTtl(normalizedPath));
    if (outcome.kind === 'ok') {
      try {
        const data = JSON.parse(outcome.body) as unknown;
        return {
          ok: true,
          status: 200,
          data,
          fetchedAt: outcome.fetchedAt,
          cache: outcome.cache,
        };
      } catch {
        return { ok: false, status: 502, data: null };
      }
    }
    if (outcome.kind === 'not_found') {
      return { ok: false, status: 404, data: null };
    }
    return { ok: false, status: outcome.status, data: null };
  };
}

const POOL_OR_PROGRAM_PATTERN =
  /\b(raydium|orca|meteora|whirlpool|pump|pool|amm|vault|liquidity|burn|dead|program|escrow|treasury|lp|clmm|dlmm|cpmm)\b/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function clampPct(value: number | null): number | null {
  if (value === null) return null;
  return Math.max(0, Math.min(100, value));
}

export function isLikelyPoolOrProgramLabel(label: string | null): boolean {
  if (!label) return false;
  return POOL_OR_PROGRAM_PATTERN.test(label);
}

/**
 * Validates `COINGECKO_API_BASE` against the official CoinGecko Pro/Demo hosts before
 * checking key presence, preventing key exfiltration via untrusted base overrides.
 */
export function resolveAllowedCoingeckoBase(
  env: Pick<OmensEnv, 'COINGECKO_API_BASE'>,
): { base: string; header: 'x-cg-pro-api-key' | 'x-cg-demo-api-key' } {
  const base = (env.COINGECKO_API_BASE?.trim() || COINGECKO_PRO_BASE).replace(/\/+$/, '');
  if (base === COINGECKO_PRO_BASE) {
    return { base, header: 'x-cg-pro-api-key' };
  }
  if (base === COINGECKO_DEMO_BASE) {
    return { base, header: 'x-cg-demo-api-key' };
  }
  throw new CoingeckoConfigError('COINGECKO_API_BASE must be the official pro or demo API base');
}

export function resolveCoingeckoConfig(
  env: Pick<OmensEnv, 'COINGECKO_API_KEY' | 'COINGECKO_API_BASE'>,
): CoingeckoUpstreamConfig | null {
  const { base, header } = resolveAllowedCoingeckoBase(env);
  const key = env.COINGECKO_API_KEY?.trim();
  if (!key) return null;
  return { base, header, key };
}

export function createCoingeckoFetcher(
  config: CoingeckoUpstreamConfig,
  fetchFn: typeof fetch = fetch,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): CoingeckoJsonFetcher {
  return async (path: string) => {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${config.base}${normalizedPath}`;
    try {
      const res = await fetchFn(url, {
        method: 'GET',
        headers: {
          accept: 'application/json',
          [config.header]: config.key,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!res.ok) {
        return { ok: false, status: res.status, data: null };
      }

      const data = await res.json();
      return { ok: true, status: res.status, data };
    } catch (err) {
      const isTimeout = err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
      return { ok: false, status: isTimeout ? 504 : 0, data: null };
    }
  };
}

export function emptyCoingeckoOmensData(partialErrors: string[] = []): NormalizedCoingeckoOmensData {
  return {
    name: null,
    symbol: null,
    gtScore: null,
    isHoneypot: false,
    holderCount: null,
    top10Pct: null,
    devHoldingPct: null,
    topHolders: [],
    pools: [],
    fallbackTradeBuys: null,
    fallbackTradeSells: null,
    cgMintAuthority: { status: 'unknown', value: null },
    cgFreezeAuthority: { status: 'unknown', value: null },
    dataAvailable: false,
    oldestFetchedAtMs: null,
    partialErrors,
  };
}

/**
 * Parses CoinGecko `/info` `mint_authority` / `freeze_authority` strictly for RPC-outage fallback.
 * `null` or `"unknown"` always resolves to `status: 'unknown'` and is NEVER treated as revoked.
 */
export function parseCoingeckoAuthority(raw: unknown): { status: AuthorityStatus; value: string | null } {
  if (raw === false) return { status: 'ok', value: null };
  if (raw === true) return { status: 'ok', value: 'active' };
  if (typeof raw !== 'string') return { status: 'unknown', value: null };

  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (lower === '' || lower === 'unknown' || lower === 'null' || lower === 'n/a') {
    return { status: 'unknown', value: null };
  }
  if (lower === 'no' || lower === 'false' || lower === 'revoked' || lower === 'none') {
    return { status: 'ok', value: null };
  }
  if (lower === 'yes' || lower === 'true' || lower === 'active') {
    return { status: 'ok', value: 'active' };
  }
  return { status: 'ok', value: trimmed };
}

function parseIsoTimestamp(value: unknown): string | null {
  const raw = nonEmptyString(value);
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function normalizePool(item: unknown): NormalizedPool | null {
  if (!isRecord(item)) return null;
  const attrs = isRecord(item.attributes) ? item.attributes : null;
  if (!attrs) return null;

  const idStr = nonEmptyString(item.id);
  const address =
    nonEmptyString(attrs.address) ??
    (idStr && idStr.includes('_') ? nonEmptyString(idStr.slice(idStr.indexOf('_') + 1)) : idStr);

  const volumeObj = isRecord(attrs.volume_usd) ? attrs.volume_usd : null;
  const txObj = isRecord(attrs.transactions) ? attrs.transactions : null;
  const h24Tx = txObj && isRecord(txObj.h24) ? txObj.h24 : null;

  const liquidityUsd = parseFiniteNumber(attrs.reserve_in_usd ?? attrs.total_reserve_in_usd);
  const volume24hUsd = parseFiniteNumber(volumeObj?.h24);

  return {
    address,
    name: nonEmptyString(attrs.name),
    liquidityUsd: liquidityUsd !== null && liquidityUsd >= 0 ? liquidityUsd : null,
    volume24hUsd: volume24hUsd !== null && volume24hUsd >= 0 ? volume24hUsd : null,
    createdAtIso: parseIsoTimestamp(attrs.pool_created_at),
    buys24h: parseFiniteNumber(h24Tx?.buys),
    sells24h: parseFiniteNumber(h24Tx?.sells),
    buyers24h: parseFiniteNumber(h24Tx?.buyers),
    sellers24h: parseFiniteNumber(h24Tx?.sellers),
  };
}

function extractTokenMetaFromPoolsIncluded(
  poolsPayload: unknown,
  mint?: string,
): { name: string | null; symbol: string | null } {
  if (!isRecord(poolsPayload) || !Array.isArray(poolsPayload.included)) {
    return { name: null, symbol: null };
  }

  let fallbackName: string | null = null;
  let fallbackSymbol: string | null = null;

  for (const item of poolsPayload.included) {
    if (!isRecord(item) || item.type !== 'token' || !isRecord(item.attributes)) continue;
    const attrs = item.attributes;
    const addr = nonEmptyString(attrs.address);
    const name = nonEmptyString(attrs.name);
    const symbol = nonEmptyString(attrs.symbol);

    if (mint && addr === mint) {
      return { name, symbol };
    }
    if (!fallbackName && name) fallbackName = name;
    if (!fallbackSymbol && symbol) fallbackSymbol = symbol;
  }

  return { name: fallbackName, symbol: fallbackSymbol };
}

/**
 * Normalizes raw CoinGecko Onchain JSON payloads (`/info`, `/top_holders`, `/pools`, `/trades`)
 * with strict null-safety, including fallback authority parsing when Solana RPC is unavailable.
 */
export function normalizeCoingeckoPayloads(raw: {
  mint?: string;
  info?: unknown;
  topHolders?: unknown;
  pools?: unknown;
  trades?: unknown;
  oldestFetchedAtMs?: number | null;
  partialErrors?: string[];
}): NormalizedCoingeckoOmensData {
  let dataAvailable = false;

  const infoAttrs =
    isRecord(raw.info) && isRecord(raw.info.data) && isRecord(raw.info.data.attributes)
      ? raw.info.data.attributes
      : null;

  if (infoAttrs) dataAvailable = true;

  let name = nonEmptyString(infoAttrs?.name);
  let symbol = nonEmptyString(infoAttrs?.symbol);

  const rawGt = parseFiniteNumber(infoAttrs?.gt_score);
  const gtScore = rawGt !== null ? Math.max(0, Math.min(100, rawGt)) : null;

  const honeypotRaw = infoAttrs?.is_honeypot;
  const isHoneypot =
    honeypotRaw === true ||
    (typeof honeypotRaw === 'string' &&
      (honeypotRaw.trim().toLowerCase() === 'yes' || honeypotRaw.trim().toLowerCase() === 'true'));

  const cgMintAuthority = parseCoingeckoAuthority(infoAttrs?.mint_authority);
  const cgFreezeAuthority = parseCoingeckoAuthority(infoAttrs?.freeze_authority);

  const holdersBlock = isRecord(infoAttrs?.holders) ? infoAttrs.holders : null;
  const holderCountRaw = parseFiniteNumber(holdersBlock?.count);
  const holderCount = holderCountRaw !== null && holderCountRaw >= 0 ? Math.trunc(holderCountRaw) : null;

  const distBlock =
    holdersBlock && isRecord(holdersBlock.distribution_percentage)
      ? holdersBlock.distribution_percentage
      : null;
  let top10Pct = clampPct(parseFiniteNumber(distBlock?.top_10));
  const devHoldingPct = clampPct(parseFiniteNumber(infoAttrs?.developer_holding_percentage));

  // Normalize /top_holders
  const topHolders: NormalizedHolderEntry[] = [];
  const holdersAttrs =
    isRecord(raw.topHolders) && isRecord(raw.topHolders.data) && isRecord(raw.topHolders.data.attributes)
      ? raw.topHolders.data.attributes
      : null;
  const rawHoldersList = holdersAttrs && Array.isArray(holdersAttrs.holders) ? holdersAttrs.holders : null;

  if (rawHoldersList) {
    dataAvailable = true;
    rawHoldersList.forEach((entry, index) => {
      if (!isRecord(entry)) return;
      const address = nonEmptyString(entry.address);
      if (!address) return;
      const rankNum = parseFiniteNumber(entry.rank);
      const label = nonEmptyString(entry.label);
      const pct = clampPct(parseFiniteNumber(entry.percentage));
      topHolders.push({
        rank: rankNum !== null && rankNum > 0 ? Math.trunc(rankNum) : index + 1,
        address,
        label,
        percentage: pct,
        isPoolOrProgram: isLikelyPoolOrProgramLabel(label),
      });
    });
    topHolders.sort((a, b) => a.rank - b.rank);
  }

  if (top10Pct === null && topHolders.length > 0) {
    const firstTen = topHolders.slice(0, 10).filter((h) => h.percentage !== null);
    if (firstTen.length > 0) {
      const sum = firstTen.reduce((acc, h) => acc + (h.percentage ?? 0), 0);
      top10Pct = clampPct(sum);
    }
  }

  // Normalize /pools
  const pools: NormalizedPool[] = [];
  if (isRecord(raw.pools) && Array.isArray(raw.pools.data)) {
    dataAvailable = true;
    for (const item of raw.pools.data) {
      const pool = normalizePool(item);
      if (pool) pools.push(pool);
    }
    pools.sort((a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1));
  }

  if (!name || !symbol) {
    const fallbackMeta = extractTokenMetaFromPoolsIncluded(raw.pools, raw.mint);
    if (!name) name = fallbackMeta.name;
    if (!symbol) symbol = fallbackMeta.symbol;
  }

  // Normalize /trades fallback
  let fallbackTradeBuys: number | null = null;
  let fallbackTradeSells: number | null = null;
  if (isRecord(raw.trades) && Array.isArray(raw.trades.data)) {
    dataAvailable = true;
    let buys = 0;
    let sells = 0;
    for (const trade of raw.trades.data) {
      if (!isRecord(trade) || !isRecord(trade.attributes)) continue;
      if (trade.attributes.is_anomalous === true) continue;
      const kind = nonEmptyString(trade.attributes.kind)?.toLowerCase();
      if (kind === 'buy') buys++;
      else if (kind === 'sell') sells++;
    }
    if (buys > 0 || sells > 0) {
      fallbackTradeBuys = buys;
      fallbackTradeSells = sells;
    }
  }

  return {
    name,
    symbol,
    gtScore,
    isHoneypot,
    holderCount,
    top10Pct,
    devHoldingPct,
    topHolders,
    pools,
    fallbackTradeBuys,
    fallbackTradeSells,
    cgMintAuthority,
    cgFreezeAuthority,
    dataAvailable,
    oldestFetchedAtMs:
      typeof raw.oldestFetchedAtMs === 'number' && Number.isFinite(raw.oldestFetchedAtMs)
        ? raw.oldestFetchedAtMs
        : null,
    partialErrors: raw.partialErrors ?? [],
  };
}

/**
 * Fetches `/info`, `/top_holders`, and `/pools` in parallel for a Solana mint, with an
 * optional `/trades` fallback if the primary pool lacks 24h transaction counts.
 */
export async function fetchCoingeckoOmensData(
  mint: string,
  fetcher: CoingeckoJsonFetcher,
): Promise<NormalizedCoingeckoOmensData> {
  const net = `/onchain/networks/solana/tokens/${mint}`;
  const partialErrors: string[] = [];
  const fetchedAts: number[] = [];

  const [infoRes, holdersRes, poolsRes] = await Promise.allSettled([
    fetcher(`${net}/info`),
    fetcher(`${net}/top_holders`),
    fetcher(`${net}/pools?include=base_token,quote_token&page=1`),
  ]);

  const unpack = (
    name: string,
    settled: PromiseSettledResult<{ ok: boolean; status: number; data: unknown; fetchedAt?: number }>,
  ): unknown => {
    if (settled.status === 'rejected') {
      partialErrors.push(`${name}:error`);
      return undefined;
    }
    if (!settled.value.ok) {
      partialErrors.push(`${name}:${settled.value.status}`);
      return undefined;
    }
    if (typeof settled.value.fetchedAt === 'number' && Number.isFinite(settled.value.fetchedAt) && settled.value.fetchedAt > 0) {
      fetchedAts.push(settled.value.fetchedAt);
    }
    return settled.value.data;
  };

  const info = unpack('info', infoRes);
  const topHolders = unpack('top_holders', holdersRes);
  const pools = unpack('pools', poolsRes);

  const preliminary = normalizeCoingeckoPayloads({
    mint,
    info,
    topHolders,
    pools,
    oldestFetchedAtMs: fetchedAts.length > 0 ? Math.min(...fetchedAts) : null,
    partialErrors,
  });

  const primaryPool = preliminary.pools[0];
  if (primaryPool && primaryPool.buys24h === null && primaryPool.sells24h === null) {
    try {
      const tradesRes = await fetcher(`${net}/trades`);
      if (tradesRes.ok) {
        if (typeof tradesRes.fetchedAt === 'number' && Number.isFinite(tradesRes.fetchedAt) && tradesRes.fetchedAt > 0) {
          fetchedAts.push(tradesRes.fetchedAt);
        }
        return normalizeCoingeckoPayloads({
          mint,
          info,
          topHolders,
          pools,
          trades: tradesRes.data,
          oldestFetchedAtMs: fetchedAts.length > 0 ? Math.min(...fetchedAts) : null,
          partialErrors,
        });
      }
      partialErrors.push(`trades:${tradesRes.status}`);
    } catch {
      partialErrors.push('trades:error');
    }
  }

  return preliminary;
}
