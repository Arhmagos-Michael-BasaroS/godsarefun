export type OmenSeverity = 'clear' | 'caution' | 'warning';

export interface OmenCard {
  id: 'authorities' | 'holders' | 'market_health';
  title: string;
  severity: OmenSeverity;
  headline: string;
  details: string[];
  source: 'solana-rpc' | 'coingecko' | 'hybrid';
}

export interface OmensResponse {
  mint: string;
  symbol: string | null;
  name: string | null;
  authorities: {
    mintAuthority: string | null;
    freezeAuthority: string | null;
    source: 'solana-rpc';
  };
  cards: [OmenCard, OmenCard, OmenCard];
  attribution: {
    label: 'Data by Coingecko API';
    updatedAtIso: string;
  };
}
