import { PublicKey } from '@solana/web3.js';

export const SHRINE_PROGRAM_ID = new PublicKey('BdEJT5Mpzuohn79vMoivnUQGDhPAP9nf1GbkC69Fgjur');
export const MPL_CORE_PROGRAM_ID = new PublicKey('CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d');
export const SPL_TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
export const SPL_TOKEN_2022_PROGRAM_ID = new PublicKey(
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
);
export const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey(
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
);
export const INSTRUCTIONS_SYSVAR_ID = new PublicKey(
  'Sysvar1nstructions1111111111111111111111111'
);

export const DEVNET_CONFIG_PDA = new PublicKey('DRWZePZVxRYJM6FhM7KgffC9gGQEbP5jjB5vGt75NCbA');
export const DEVNET_RELICS_COLLECTION = new PublicKey(
  '4nKRTy1ZDqzu7j7h7D5cF9Nx8tJysgjbBcoxiJujLoBo'
);
export const DEVNET_COLLECTION_AUTHORITY_PDA = new PublicKey(
  'TRy8BP4xaWVXxZ9PWMqh5CoziovvzAp9251RefuxMdo'
);
export const DEVNET_QUOTE_SIGNER = new PublicKey('7oocVEXgd2NALhgU7ZWy2hgNHQp77UN17R9RFsDm8kH7');

export interface DevnetLiveSpace {
  spaceId: string;
  spacePda: string;
  symbol: string;
  name: string;
  kind: 'Temple' | 'Shrine';
  badge: string;
}

// The showcase Token Shrines, opened on devnet AT THE REAL TOKEN ADDRESSES (programs/scripts/open-devnet-shrines.mjs),
// so one page has live Omens (mainnet data) and on-chain Pray / buy (devnet). Each lists a candle and a fan relic.
export const DEVNET_LIVE_SPACES: readonly DevnetLiveSpace[] = [
  {
    spaceId: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    spacePda: 'Hjjc51tFWhmWsZsFYHdn8TnZ9e2f6ye97boLH75NE5pB',
    symbol: 'BONK',
    name: 'Bonk Token Shrine',
    kind: 'Shrine',
    badge: 'Live Token Shrine',
  },
  {
    spaceId: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    spacePda: 'dKUTXqrHUVNoA56KYQKBuePZHzGcpM7G3Abo5i49fGB',
    symbol: 'WIF',
    name: 'dogwifhat Token Shrine',
    kind: 'Shrine',
    badge: 'Live Token Shrine',
  },
  {
    spaceId: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    spacePda: 'C8DW67bLi8Br88kREiysMf6WSF7np7nkViaUjUdGTXZt',
    symbol: 'JUP',
    name: 'Jupiter Token Shrine',
    kind: 'Shrine',
    badge: 'Live Token Shrine',
  },
];

/**
 * Listings the shop never shows. "No brand before claim" (Arhmagos, 12-12): no paid item under a company's name until
 * that company claims its Shrine. The item stays on-chain (the program has no remove), only the shop hides it.
 */
export const HIDDEN_LISTINGS: readonly { spaceId: string; itemId: bigint; reason: string }[] = [
  {
    spaceId: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    itemId: 1n,
    reason: 'JUP Fan Talisman: a company brand (Jupiter) before it claims its Shrine',
  },
];

/**
 * Formats a Solana Devnet Explorer URL for a transaction or account address.
 */
export function devnetExplorerUrl(kind: 'tx' | 'address', value: string): string {
  return `https://explorer.solana.com/${kind}/${encodeURIComponent(value)}?cluster=devnet`;
}
