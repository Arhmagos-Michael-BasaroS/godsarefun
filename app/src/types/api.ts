import type { SkyWeather } from '../scene/types';

export interface WorkerMeta {
  source: string;
  fetched_at: string;
  age_s: number;
  cache: 'hit' | 'miss' | 'stale';
}

export interface WorkerEnvelope<T> {
  meta: WorkerMeta;
  data: T;
}

export interface LivePoolShrine {
  mint: string;
  poolAddress: string;
  symbol: string;
  name: string;
  poolName: string;
  imageUrl?: string;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  change24hPct: number | null;
  /** Coingecko's pool market cap and FDV in USD (market cap is often missing for new tokens). */
  marketCapUsd?: number | null;
  fdvUsd?: number | null;
  createdAtIso: string | null;
  mood: SkyWeather['mood'];
}

export interface ShrineMarketSky {
  mint: string;
  poolAddress: string | null;
  poolName: string | null;
  symbol: string | null;
  name: string | null;
  emblemUri?: string;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  change24hPct: number | null;
  weather: SkyWeather;
  meta: WorkerMeta | null;
}

export interface SolUsdQuote {
  usdPerSol: number;
  meta: WorkerMeta | null;
}
