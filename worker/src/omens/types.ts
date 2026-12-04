/**
 * Shared `/api/omens` contract (matches `app/src/types/omens.ts`) and internal
 * normalized structures for hybrid Divination (Solana RPC + Coingecko Onchain).
 */

export type OmenSeverity = 'clear' | 'caution' | 'warning';
export type OmenCardSource = 'solana-rpc' | 'coingecko' | 'hybrid' | 'unknown';
export type AuthorityStatus = 'ok' | 'unknown';
export type AuthoritySource = 'solana-rpc' | 'coingecko' | 'unknown';

export interface AuthorityCheck {
  value: string | null;
  status: AuthorityStatus;
  source: AuthoritySource;
}

export interface OmensAuthorities {
  status: AuthorityStatus;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  source: AuthoritySource;
  mint?: AuthorityCheck;
  freeze?: AuthorityCheck;
}

export interface OmenCard {
  id: 'authorities' | 'holders' | 'market_health';
  title: string;
  severity: OmenSeverity;
  headline: string;
  details: string[];
  source: OmenCardSource;
}

export interface OmensResponse {
  mint: string;
  symbol: string | null;
  name: string | null;
  authorities: OmensAuthorities;
  cards: [OmenCard, OmenCard, OmenCard];
  attribution: {
    label: 'Data by Coingecko API';
    updatedAtIso: string;
  };
}

export type SolanaCluster = 'mainnet-beta' | 'devnet';

export interface Token2022Extensions {
  permanentDelegate: string | null;
  transferFeeBps: number | null;
  defaultAccountState: 'initialized' | 'frozen' | null;
  transferHookProgram: string | null;
  mintCloseAuthority: string | null;
  metadataName: string | null;
  metadataSymbol: string | null;
}

export type SolanaMintInspection =
  | {
      status: 'ok';
      program: 'spl-token' | 'spl-token-2022';
      mintAuthority: string | null;
      freezeAuthority: string | null;
      decimals: number;
      supply: string;
      isInitialized: boolean;
      extensions: Token2022Extensions;
      cluster: SolanaCluster;
    }
  | {
      status: 'not_found';
      cluster: SolanaCluster;
    }
  | {
      status: 'not_a_mint';
      owner: string | null;
      cluster: SolanaCluster;
    }
  | {
      status: 'rpc_error';
      reason: string;
      cluster: SolanaCluster;
    };

export interface NormalizedHolderEntry {
  rank: number;
  address: string;
  label: string | null;
  percentage: number | null;
  isPoolOrProgram: boolean;
}

export interface NormalizedPool {
  address: string | null;
  name: string | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  createdAtIso: string | null;
  buys24h: number | null;
  sells24h: number | null;
  buyers24h: number | null;
  sellers24h: number | null;
}

export interface NormalizedCoingeckoOmensData {
  name: string | null;
  symbol: string | null;
  gtScore: number | null;
  isHoneypot: boolean;
  holderCount: number | null;
  top10Pct: number | null;
  devHoldingPct: number | null;
  topHolders: NormalizedHolderEntry[];
  pools: NormalizedPool[];
  fallbackTradeBuys: number | null;
  fallbackTradeSells: number | null;
  cgMintAuthority: { status: AuthorityStatus; value: string | null };
  cgFreezeAuthority: { status: AuthorityStatus; value: string | null };
  dataAvailable: boolean;
  oldestFetchedAtMs: number | null;
  partialErrors: string[];
}

export interface OmensEnv {
  COINGECKO_API_KEY?: string;
  COINGECKO_API_BASE?: string;
  ALLOWED_ORIGINS?: string;
  HELIUS_API_KEY?: string;
  SOLANA_RPC_URL?: string;
  SOLANA_DEVNET_RPC_URL?: string;
  SOLANA_CLUSTER?: string;
  CG_CACHE?: KVNamespace;
  OMENS_KV?: KVNamespace;
  RATE_LIMITER?: {
    limit(opts: { key: string }): Promise<{ success: boolean }>;
  };
}
