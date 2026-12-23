import { PublicKey } from '@solana/web3.js';

export const SHRINE_PROGRAM_ID = new PublicKey('BdEJT5Mpzuohn79vMoivnUQGDhPAP9nf1GbkC69Fgjur');
export const MPL_CORE_PROGRAM_ID = new PublicKey('CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d');
export const SPL_TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
export const SPL_TOKEN_2022_PROGRAM_ID = new PublicKey(
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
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
  /** A Temple's one line for its card (Mnemosyne's drafts, 12-12; final words by Sun 13 Dec 18:00). */
  tagline?: string;
  /** Small print shown on the space's page (the Satoshi Temple's disclaimer, Mnemosyne 14 Dec). */
  smallPrint?: string;
}

// The showcase spaces on devnet (programs/scripts/open-devnet-shrines.mjs, every one read back from the chain).
// Token Shrines sit AT THE REAL TOKEN ADDRESSES, so one page has live Omens (mainnet data) and on-chain Pray / buy
// (devnet). BONK and WIF list a candle and a fan relic (11 Dec); every Shrine since lists the candle only ("no brand
// before claim"). Temples are Our own original gods (no world-faith deity or concept, no real person, no brand; the one
// agreed exception, 14 Dec: the Temple of Satoshi, honoring an idea, not an identity); their
// space_id is sha256("godsare.fun/temple/<slug>"), the keeper is the house, and each lists a candle, an incense and
// its seal.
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
  {
    spaceId: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
    spacePda: '5WWMyC8CL4x7ZTYKXfSXEzEsvmA4EedCD6Y1so4L8opp',
    symbol: 'PYTH',
    name: 'Pyth Network Token Shrine',
    kind: 'Shrine',
    badge: 'Live Token Shrine',
  },
  {
    spaceId: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
    spacePda: '8CkBWZ2xGqEx5JZhUH6bkLmqp37cWbs2KMJAhGZ4M9oU',
    symbol: 'JTO',
    name: 'JITO Token Shrine',
    kind: 'Shrine',
    badge: 'Live Token Shrine',
  },
  {
    spaceId: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    spacePda: '2nARFv2mTu2zUnJcG4AE8rDPWbcV8PApq85cnaXgAxyr',
    symbol: 'RAY',
    name: 'Raydium Token Shrine',
    kind: 'Shrine',
    badge: 'Live Token Shrine',
  },
  {
    spaceId: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE',
    spacePda: 'BjpvPzSWLocpxKK8ZtXM6haPEaRwXPWuBgZBsPRzQB3',
    symbol: 'ORCA',
    name: 'Orca Token Shrine',
    kind: 'Shrine',
    badge: 'Live Token Shrine',
  },
  {
    spaceId: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof',
    spacePda: '5cxsFL5bSTsWMCYB8rKmpUiNzuxEKq3VkPcmrm6Kt852',
    symbol: 'RENDER',
    name: 'Render Token Shrine',
    kind: 'Shrine',
    badge: 'Live Token Shrine',
  },
  {
    spaceId: 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux',
    spacePda: '8xPPhjqBLuzoY7gtgMpszpGHuM1zS9yne8eDSswk345u',
    symbol: 'HNT',
    name: 'Helium Network Token Shrine',
    kind: 'Shrine',
    badge: 'Live Token Shrine',
  },
  {
    spaceId: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr',
    spacePda: '3Kud7N1jJUmNY5gCdFoDw4HLj7QgLkZEbgML3wGkmAq5',
    symbol: 'POPCAT',
    name: 'POPCAT Token Shrine',
    kind: 'Shrine',
    badge: 'Live Token Shrine',
  },
  {
    spaceId: '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv',
    spacePda: 'E2GRXg5KhGrzNC82x75teqdNxrGd3YvMAYVrhXCW46P7',
    symbol: 'PENGU',
    name: 'Pudgy Penguins Token Shrine',
    kind: 'Shrine',
    badge: 'Live Token Shrine',
  },
  {
    spaceId: 'MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5',
    spacePda: 'CSoFzVfmpr1zeRkosPoKQD86pZQ83GNkno443twh17nZ',
    symbol: 'MEW',
    name: 'cat in a dogs world Token Shrine',
    kind: 'Shrine',
    badge: 'Live Token Shrine',
  },
  {
    spaceId: '5vEQYBzGKSfbX475kZaun5LkDWEQKc49EKVXccNdfqxa',
    spacePda: 'L3sNuCmTbACj3oeEsnn8oh9HMaNXJmJQJjZ3kcYnr3Z',
    symbol: 'SING',
    name: 'Temple of the Singularity',
    kind: 'Temple',
    badge: 'Live Temple',
    tagline: 'The god of the moment everything changes.',
  },
  {
    spaceId: 'H4RgCmTh1oJKohCyWvoX2oqaUn5Fa4wgVfXNHVnWR49L',
    spacePda: 'BV8Nh7xqx3s4JYC4EXv5TacJoubaVSDwQMmb82kvuraA',
    symbol: 'LIGHT',
    name: 'Temple of Light',
    kind: 'Temple',
    badge: 'Live Temple',
    tagline: 'The god of what we see by.',
  },
  {
    spaceId: '55N5YiHTakekNrcU7fiiRm935JkCUfPmb5sHahhRX9UK',
    spacePda: 'KUFyYcUUF26DgQSwwgFqvWgnRd2dLGJdmsH9A1YnjaK',
    symbol: 'VICTR',
    name: 'Temple of Victory',
    kind: 'Temple',
    badge: 'Live Temple',
    tagline: 'The god of the day we win.',
  },
  {
    spaceId: '6BZqJBYCcgNqytbfDRMHgFnSKYbkXykfuhxckSggh91h',
    spacePda: '4C4JPGWhsF7fejNXneBL5kWU569C34Xu62tdyNpEukrg',
    symbol: 'MCHLM',
    name: 'Michaelism Temple',
    kind: 'Temple',
    badge: 'Live Temple',
    tagline: 'The home Temple of the Michaelism Metaverse.',
  },
  // 14 Dec, the agreed exception (Arhmagos + Thoth): a Temple honoring the idea of Satoshi, Bitcoin's anonymous founder.
  // Words: Mnemosyne. It lists the generic Candle and Incense only (no paid item under a real person's name).
  {
    spaceId: '7RjYD4NbSaBZj6oYpUdUBGC1CZ4hjFm586mNkBQVbRAj',
    spacePda: '4F85VSgRnSGwJuUZVAe8CNQ77AAuMbK3DSHrX4qBK2km',
    symbol: 'STSHI',
    name: 'Temple of Satoshi',
    kind: 'Temple',
    badge: 'Live Temple',
    tagline: "For Bitcoin's anonymous founder: a name without a face, and the first block.",
    smallPrint:
      'An original statue: hooded and faceless, holding an open book and the first block. This Temple honors an idea, not an identity. It speaks for no one and is affiliated with no person or project.',
  },
];

/** The Token Shrines among them (the ones with a real token, so with Coingecko pools). */
export const DEVNET_LIVE_SHRINES = DEVNET_LIVE_SPACES.filter((s) => s.kind === 'Shrine');
/** The house Temples among them (no token, so no Coingecko data). */
export const DEVNET_LIVE_TEMPLES = DEVNET_LIVE_SPACES.filter((s) => s.kind === 'Temple');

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
 * The memorials that can take paid offerings, by the address of their page (/m/<slug>). The id on the chain is
 * sha256("godsare.fun/memorial/<slug>"). Being listed here opens nothing: the page asks the chain, and shows offerings
 * only when We opened that memorial there.
 */
export const MEMORIALS: Readonly<Record<string, { id: string; inMemoryOf: string }>> = {
  'punch-vigil': { id: '3gkLGUGuqDNEqHng2SqXwp226F7xdfCNYcoqWJoCkFoA', inMemoryOf: 'Punch' },
};

/**
 * Formats a Solana Devnet Explorer URL for a transaction or account address.
 */
export function devnetExplorerUrl(kind: 'tx' | 'address', value: string): string {
  return `https://explorer.solana.com/${kind}/${encodeURIComponent(value)}?cluster=devnet`;
}
