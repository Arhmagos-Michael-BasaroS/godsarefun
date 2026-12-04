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

export interface ResolvedAuthorityState {
  state: 'revoked' | 'active' | 'unknown';
  authority: string | null;
  source: AuthoritySource;
}

/**
 * Resolves mint or freeze authority safely per M1:
 * an `unknown` status or `unknown` source MUST NEVER render as revoked/safe.
 */
export function resolveAuthorityState(
  authorities: OmensAuthorities | undefined,
  kind: 'mint' | 'freeze'
): ResolvedAuthorityState {
  if (!authorities) {
    return { state: 'unknown', authority: null, source: 'unknown' };
  }

  const perField = kind === 'mint' ? authorities.mint : authorities.freeze;
  const status = perField?.status ?? authorities.status;
  const source = perField?.source ?? authorities.source;
  const value =
    perField !== undefined
      ? perField.value
      : kind === 'mint'
        ? authorities.mintAuthority
        : authorities.freezeAuthority;

  if (status !== 'ok' || source === 'unknown') {
    return { state: 'unknown', authority: null, source: 'unknown' };
  }

  if (typeof value === 'string' && value.trim().length > 0) {
    return { state: 'active', authority: value.trim(), source };
  }

  return { state: 'revoked', authority: null, source };
}
