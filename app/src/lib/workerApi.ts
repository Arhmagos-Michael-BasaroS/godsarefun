import { API_BASE_URL, isValidSolanaAddress } from '../config/solana';
import type { SkyWeather } from '../scene/types';
import type {
  LivePoolShrine,
  ShrineMarketSky,
  SolUsdQuote,
  WorkerEnvelope,
  WorkerMeta,
} from '../types/api';
import type { OmensResponse } from '../types/omens';

const WSOL_MINT = 'So11111111111111111111111111111111111111112';

type OhlcvRow = [number, number, number, number, number, number];

interface CgIncludedToken {
  id: string;
  type?: string;
  attributes?: {
    address?: string | null;
    name?: string | null;
    symbol?: string | null;
    image_url?: string | null;
  };
}

interface CgPoolItem {
  id?: string;
  type?: string;
  attributes?: {
    address?: string | null;
    name?: string | null;
    pool_created_at?: string | null;
    reserve_in_usd?: string | number | null;
    market_cap_usd?: string | number | null;
    fdv_usd?: string | number | null;
    volume_usd?: {
      h24?: string | number | null;
    };
    price_change_percentage?: {
      h24?: string | number | null;
    };
  };
  relationships?: {
    base_token?: { data?: { id?: string | null } | null };
    quote_token?: { data?: { id?: string | null } | null };
  };
}

interface CgPoolsBody {
  data?: CgPoolItem[];
  included?: CgIncludedToken[];
}

interface CgOhlcvBody {
  data?: {
    attributes?: {
      ohlcv_list?: unknown[];
    };
  };
}

interface CgSolUsdBody {
  solana?: {
    usd?: number;
  };
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function stripSolanaPrefix(id: string | null | undefined): string {
  if (!id) return '';
  return id.startsWith('solana_') ? id.slice('solana_'.length) : id;
}

function scaleLiquidityDepth(liquidityUsd: number | null): number {
  if (liquidityUsd === null || liquidityUsd <= 0) {
    return 0.35;
  }
  // Map $1k -> ~0.15 up to $10M+ -> 1.0 smoothly on log10 scale
  const logVal = Math.log10(Math.max(100, liquidityUsd));
  const normalized = (logVal - 2.5) / 4.5;
  return Number(Math.max(0.1, Math.min(1, normalized)).toFixed(3));
}

/** A card's sky turns Golden at +5% or more in 24 hours, Restless at -5% or less. */
export const SKY_TURN_PCT = 5;

/** The 24h change as the card shows it (one decimal). The sky turns on this, so the number and the sky never disagree. */
function shownSize(change24hPct: number): string {
  return Math.abs(change24hPct).toFixed(1);
}

function moodFromChange(change24hPct: number | null): SkyWeather['mood'] {
  if (change24hPct === null || !Number.isFinite(change24hPct)) return 'calm';
  const size = Number(shownSize(change24hPct));
  if (size < SKY_TURN_PCT) return 'calm';
  return change24hPct > 0 ? 'aurora' : 'ember';
}

/** "▲ +7.2%" / "▼ −12.4%" / "0.0%" / "—": the arrow and the sign, never colour alone. */
export function formatChange24h(change24hPct: number | null): string {
  if (change24hPct === null || !Number.isFinite(change24hPct)) return '—';
  const shown = shownSize(change24hPct);
  if (shown === '0.0') return '0.0%';
  return change24hPct > 0 ? `▲ +${shown}%` : `▼ \u2212${shown}%`;
}

/** The sky pill's own words, e.g. "Restless sky: down 12.4% in 24 hours (±5% turns the sky)". */
export function explainCardSky(skyLabel: string, change24hPct: number | null): string {
  const rule = `(±${SKY_TURN_PCT}% turns the sky)`;
  if (change24hPct === null || !Number.isFinite(change24hPct)) return `${skyLabel}: no 24h change yet ${rule}`;
  const shown = shownSize(change24hPct);
  if (shown === '0.0') return `${skyLabel}: flat in 24 hours ${rule}`;
  return `${skyLabel}: ${change24hPct > 0 ? 'up' : 'down'} ${shown}% in 24 hours ${rule}`;
}

export function formatCompactUsd(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

export function formatUsdToSol(usdAmount: number, usdPerSol: number | null): string | null {
  if (!Number.isFinite(usdAmount) || usdPerSol === null || !Number.isFinite(usdPerSol) || usdPerSol <= 0) {
    return null;
  }
  const sol = usdAmount / usdPerSol;
  if (sol >= 1) return `~${sol.toFixed(3)} SOL`;
  return `~${sol.toFixed(4)} SOL`;
}

export function parsePoolsEnvelope(envelope: WorkerEnvelope<CgPoolsBody>): LivePoolShrine[] {
  const pools = Array.isArray(envelope?.data?.data) ? envelope.data.data : [];
  const included = Array.isArray(envelope?.data?.included) ? envelope.data.included : [];
  const tokenMap = new Map<string, CgIncludedToken>();

  for (const item of included) {
    if (item && typeof item.id === 'string') {
      tokenMap.set(item.id, item);
    }
  }

  const byMint = new Map<string, LivePoolShrine>();

  for (const pool of pools) {
    const baseRelId = pool?.relationships?.base_token?.data?.id ?? '';
    const quoteRelId = pool?.relationships?.quote_token?.data?.id ?? '';
    const baseMint = stripSolanaPrefix(baseRelId);
    const quoteMint = stripSolanaPrefix(quoteRelId);

    let targetMint = baseMint;
    let targetRelId = baseRelId;
    if (baseMint === WSOL_MINT && quoteMint && quoteMint !== WSOL_MINT) {
      targetMint = quoteMint;
      targetRelId = quoteRelId;
    }

    if (!targetMint || targetMint === WSOL_MINT || !isValidSolanaAddress(targetMint)) {
      continue;
    }

    const poolAddress = pool?.attributes?.address?.trim() ?? '';
    if (!poolAddress) continue;

    const tokenAttrs = tokenMap.get(targetRelId)?.attributes;
    const liquidityUsd = toFiniteNumber(pool?.attributes?.reserve_in_usd);
    const volume24hUsd = toFiniteNumber(pool?.attributes?.volume_usd?.h24);
    const change24hPct = toFiniteNumber(pool?.attributes?.price_change_percentage?.h24);
    const symbol = tokenAttrs?.symbol?.trim() || targetMint.slice(0, 5);
    const name = tokenAttrs?.name?.trim() || `${symbol} Shrine`;
    const imageUrl = tokenAttrs?.image_url?.trim() || undefined;

    const candidate: LivePoolShrine = {
      mint: targetMint,
      poolAddress,
      symbol,
      name,
      poolName: pool?.attributes?.name?.trim() || `${symbol} Pool`,
      imageUrl,
      liquidityUsd,
      volume24hUsd,
      change24hPct,
      marketCapUsd: toFiniteNumber(pool?.attributes?.market_cap_usd),
      fdvUsd: toFiniteNumber(pool?.attributes?.fdv_usd),
      createdAtIso: pool?.attributes?.pool_created_at ?? null,
      mood: moodFromChange(change24hPct),
    };

    const existing = byMint.get(targetMint);
    if (!existing || (candidate.liquidityUsd ?? 0) > (existing.liquidityUsd ?? 0)) {
      byMint.set(targetMint, candidate);
    }
  }

  return Array.from(byMint.values());
}

export function computeSkyWeatherFromOhlcv(
  ohlcvList: unknown[],
  liquidityUsd: number | null
): SkyWeather {
  const validRows: OhlcvRow[] = [];
  for (const raw of ohlcvList) {
    if (!Array.isArray(raw) || raw.length < 5) continue;
    const ts = toFiniteNumber(raw[0]);
    const open = toFiniteNumber(raw[1]);
    const high = toFiniteNumber(raw[2]);
    const low = toFiniteNumber(raw[3]);
    const close = toFiniteNumber(raw[4]);
    const vol = toFiniteNumber(raw[5]) ?? 0;
    if (ts !== null && open !== null && high !== null && low !== null && close !== null && close > 0) {
      validRows.push([ts, open, high, low, close, vol]);
    }
  }

  const liquidityDepth = scaleLiquidityDepth(liquidityUsd);
  if (validRows.length === 0) {
    return {
      momentum: 0,
      liquidityDepth,
      mood: 'calm',
      turbulence: 0.15,
      ridge: [0.5, 0.5],
    };
  }

  // Coingecko provides newest-first; sort ascending by timestamp so ridge flows oldest -> newest.
  const chronological = [...validRows].sort((a, b) => a[0] - b[0]);
  const closes = chronological.map((row) => row[4]);
  const recentCloses = closes.slice(-48);
  const minClose = Math.min(...recentCloses);
  const maxClose = Math.max(...recentCloses);
  const span = maxClose - minClose;
  const ridge = recentCloses.map((c) => (span > 0 ? Number(((c - minClose) / span).toFixed(4)) : 0.5));

  const firstClose = closes[0];
  const lastClose = closes[closes.length - 1];
  const pctMove = firstClose > 0 ? (lastClose - firstClose) / firstClose : 0;
  const momentum = Number(Math.max(-1, Math.min(1, pctMove / 0.25)).toFixed(4));

  const logSteps: number[] = [];
  for (let i = 1; i < closes.length; i += 1) {
    if (closes[i - 1] > 0 && closes[i] > 0) {
      logSteps.push(Math.log(closes[i] / closes[i - 1]));
    }
  }

  let stdev = 0;
  if (logSteps.length > 1) {
    const mean = logSteps.reduce((acc, v) => acc + v, 0) / logSteps.length;
    const variance =
      logSteps.reduce((acc, v) => acc + (v - mean) ** 2, 0) / logSteps.length;
    stdev = Math.sqrt(variance);
  }
  const normalizedRestless = Number(Math.max(0, Math.min(1, stdev / 0.12)).toFixed(4));

  let mood: SkyWeather['mood'] = 'calm';
  if (normalizedRestless >= 0.72) {
    mood = 'storm';
  } else if (momentum >= 0.2) {
    mood = 'aurora';
  } else if (momentum <= -0.2) {
    mood = 'ember';
  }

  return {
    momentum,
    liquidityDepth,
    mood,
    turbulence: normalizedRestless,
    ridge,
  };
}

async function fetchJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  const payload = (await response.json().catch(() => null)) as
    | (T & { error?: string; detail?: string })
    | null;

  if (!response.ok || payload === null) {
    const detail = payload?.detail || payload?.error || `HTTP ${response.status}`;
    throw new Error(detail);
  }

  return payload;
}

export async function fetchTrendingShrines(
  duration: '5m' | '1h' | '6h' | '24h' = '24h',
  signal?: AbortSignal
): Promise<{ shrines: LivePoolShrine[]; meta: WorkerMeta }> {
  const envelope = await fetchJson<WorkerEnvelope<CgPoolsBody>>(
    `/api/cg/pools/trending?duration=${duration}&page=1`,
    signal
  );
  return {
    shrines: parsePoolsEnvelope(envelope),
    meta: envelope.meta,
  };
}

export async function fetchNewShrines(
  signal?: AbortSignal
): Promise<{ shrines: LivePoolShrine[]; meta: WorkerMeta }> {
  const envelope = await fetchJson<WorkerEnvelope<CgPoolsBody>>(
    '/api/cg/pools/new?page=1',
    signal
  );
  return {
    shrines: parsePoolsEnvelope(envelope),
    meta: envelope.meta,
  };
}

export async function fetchShrineOmens(
  mint: string,
  signal?: AbortSignal
): Promise<OmensResponse> {
  return fetchJson<OmensResponse>(`/api/omens/${encodeURIComponent(mint)}`, signal);
}

export async function fetchSolUsdQuote(signal?: AbortSignal): Promise<SolUsdQuote> {
  const envelope = await fetchJson<WorkerEnvelope<CgSolUsdBody>>('/api/cg/sol-usd', signal);
  const usdPerSol = toFiniteNumber(envelope?.data?.solana?.usd);
  if (usdPerSol === null || usdPerSol <= 0) {
    throw new Error('SOL/USD rate unavailable');
  }
  return {
    usdPerSol,
    meta: envelope.meta ?? null,
  };
}

export interface SignedSolUsdQuote {
  solUsdMicro: bigint;
  expiresAt: bigint;
  signature: Uint8Array;
  quoteSigner: string;
  fetchedAtIso?: string;
}

interface RawSignedQuotePayload {
  sol_usd_micro?: string | number;
  solUsdMicro?: string | number;
  expires_at?: string | number;
  expiresAt?: string | number;
  signature_hex?: string;
  signature_b64?: string;
  signature?: string;
  quote_signer?: string;
  quoteSigner?: string;
  meta?: WorkerMeta;
}

interface RawSignedQuoteResponse extends RawSignedQuotePayload {
  data?: RawSignedQuotePayload;
}

function decodeSignatureBytes(raw: RawSignedQuotePayload): Uint8Array {
  const hex = typeof raw.signature_hex === 'string' ? raw.signature_hex.trim() : '';
  if (hex) {
    const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
    if (!/^[0-9a-fA-F]{128}$/.test(clean)) {
      throw new Error('Signed quote signature_hex is invalid.');
    }
    const out = new Uint8Array(64);
    for (let i = 0; i < 64; i += 1) {
      out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }

  const b64 =
    typeof raw.signature_b64 === 'string'
      ? raw.signature_b64.trim()
      : typeof raw.signature === 'string'
        ? raw.signature.trim()
        : '';
  if (!b64) {
    throw new Error('Signed quote is missing a signature.');
  }
  const binary = atob(b64);
  if (binary.length !== 64) {
    throw new Error('Signed quote signature must be 64 bytes.');
  }
  const out = new Uint8Array(64);
  for (let i = 0; i < 64; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function fetchSignedSolUsdQuote(signal?: AbortSignal): Promise<SignedSolUsdQuote> {
  const raw = await fetchJson<RawSignedQuoteResponse>('/api/quote', signal);
  const payload = raw.data ?? raw;
  const microRaw = payload.sol_usd_micro ?? payload.solUsdMicro;
  const expRaw = payload.expires_at ?? payload.expiresAt;
  const quoteSigner = (payload.quote_signer ?? payload.quoteSigner ?? '').trim();

  if (microRaw === undefined || expRaw === undefined || !isValidSolanaAddress(quoteSigner)) {
    throw new Error('Malformed signed quote response from Worker.');
  }

  const solUsdMicro = BigInt(microRaw);
  const expiresAt = BigInt(expRaw);
  if (solUsdMicro < 1_000_000n || solUsdMicro > 100_000_000_000n) {
    throw new Error('Signed SOL/USD rate is out of bounds.');
  }
  if (expiresAt <= 0n) {
    throw new Error('Signed quote expiry is invalid.');
  }

  return {
    solUsdMicro,
    expiresAt,
    signature: decodeSignatureBytes(payload),
    quoteSigner,
    fetchedAtIso: raw.meta?.fetched_at ?? payload.meta?.fetched_at,
  };
}

/** A token's deepest pool as a Shrine card (the same shape as the trending feed), from /api/cg/token/:mint/pools. */
export async function fetchTokenPoolShrine(mint: string, signal?: AbortSignal): Promise<LivePoolShrine | null> {
  const envelope = await fetchJson<WorkerEnvelope<CgPoolsBody>>(
    `/api/cg/token/${encodeURIComponent(mint)}/pools?page=1`,
    signal
  );
  return parsePoolsEnvelope(envelope).find((s) => s.mint === mint) ?? null;
}

export async function fetchShrineMarketSky(
  mint: string,
  signal?: AbortSignal
): Promise<ShrineMarketSky> {
  const poolsEnv = await fetchJson<WorkerEnvelope<CgPoolsBody>>(
    `/api/cg/token/${encodeURIComponent(mint)}/pools?page=1`,
    signal
  );

  const pools = Array.isArray(poolsEnv?.data?.data) ? poolsEnv.data.data : [];
  const included = Array.isArray(poolsEnv?.data?.included) ? poolsEnv.data.included : [];
  const tokenEntry = included.find((item) => item.id === `solana_${mint}`);

  let topPool: CgPoolItem | null = null;
  let topLiquidity = -1;
  for (const pool of pools) {
    const liq = toFiniteNumber(pool?.attributes?.reserve_in_usd) ?? 0;
    if (!topPool || liq > topLiquidity) {
      topPool = pool;
      topLiquidity = liq;
    }
  }

  const liquidityUsd = toFiniteNumber(topPool?.attributes?.reserve_in_usd);
  const volume24hUsd = toFiniteNumber(topPool?.attributes?.volume_usd?.h24);
  const change24hPct = toFiniteNumber(topPool?.attributes?.price_change_percentage?.h24);
  const poolAddress = topPool?.attributes?.address?.trim() ?? null;
  const poolName = topPool?.attributes?.name?.trim() ?? null;

  let weather: SkyWeather = {
    momentum: 0,
    liquidityDepth: scaleLiquidityDepth(liquidityUsd),
    mood: moodFromChange(change24hPct),
    turbulence: 0.15,
    ridge: [0.5, 0.5],
  };
  let meta: WorkerMeta | null = poolsEnv.meta ?? null;

  if (poolAddress) {
    const quoteRelId = topPool?.relationships?.quote_token?.data?.id ?? '';
    const tokenRole = quoteRelId === `solana_${mint}` ? 'quote' : 'base';
    try {
      const ohlcvEnv = await fetchJson<WorkerEnvelope<CgOhlcvBody>>(
        `/api/cg/pool/${encodeURIComponent(poolAddress)}/ohlcv/hour?aggregate=1&limit=48&token=${tokenRole}`,
        signal
      );
      const list = ohlcvEnv?.data?.data?.attributes?.ohlcv_list;
      if (Array.isArray(list)) {
        weather = computeSkyWeatherFromOhlcv(list, liquidityUsd);
      }
      meta = ohlcvEnv.meta ?? meta;
    } catch {
      // Keep pool-derived weather when OHLCV is unavailable for a brand-new pool.
    }
  }

  return {
    mint,
    poolAddress,
    poolName,
    symbol: tokenEntry?.attributes?.symbol?.trim() ?? null,
    name: tokenEntry?.attributes?.name?.trim() ?? null,
    emblemUri: tokenEntry?.attributes?.image_url?.trim() || undefined,
    liquidityUsd,
    volume24hUsd,
    change24hPct,
    weather,
    meta,
  };
}
