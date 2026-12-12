import { WalletAdapterNetwork } from '@solana/wallet-adapter-base';
import { PublicKey, clusterApiUrl } from '@solana/web3.js';

export const SOLANA_NETWORK = WalletAdapterNetwork.Devnet;
export const DEVNET_FAUCET_URL = 'https://faucet.solana.com/?cluster=devnet';

/** The official faucet with the wallet prefilled. Devnet's RPC airdrop is closed (it answers 410). */
export function devnetFaucetUrl(address?: string): string {
  return address
    ? `https://faucet.solana.com/?walletAddress=${encodeURIComponent(address)}&cluster=devnet`
    : DEVNET_FAUCET_URL;
}
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

/** Coingecko's attribution guide: the credit is a LINK, close to the data ("Powered by Coingecko API" for on-chain data). */
export const COINGECKO_ATTRIBUTION_URL = 'https://www.coingecko.com/en/api/?utm_source=godsarefun&utm_medium=referral';

const BASE58_PUBKEY_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface SampleTokenShrine {
  mint: string;
  symbol: string;
  name: string;
  tagline: string;
  mood: 'aurora' | 'calm' | 'ember' | 'storm';
}

/**
 * Curated fallback Token Shrines used when live Coingecko pool feeds are unreachable.
 */
export const SAMPLE_TOKEN_SHRINES: readonly SampleTokenShrine[] = [
  {
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    symbol: 'BONK',
    name: 'Bonk',
    tagline: 'Community hound of the Solana long tail',
    mood: 'aurora',
  },
  {
    mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    symbol: 'WIF',
    name: 'dogwifhat',
    tagline: 'Knit-cap spirit of sudden desert winds',
    mood: 'ember',
  },
  {
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    symbol: 'JUP',
    name: 'Jupiter',
    tagline: 'Star-chart navigator of deep Solana pools',
    mood: 'calm',
  },
];

/**
 * Resolves the configured Solana devnet RPC endpoint.
 * Note (F1-c): any `VITE_SOLANA_RPC_URL` is bundled into browser JS, so any
 * keyed RPC URL placed here MUST be domain-locked or proxied via the Worker.
 */
export function getRpcEndpoint(): string {
  const override = import.meta.env.VITE_SOLANA_RPC_URL;
  if (typeof override === 'string' && override.trim().length > 0) {
    return override.trim();
  }
  return clusterApiUrl(SOLANA_NETWORK);
}

/**
 * Validates that a candidate string is a well-formed base58 Solana public key.
 */
export function isValidSolanaAddress(input: string): boolean {
  const trimmed = input.trim();
  if (!BASE58_PUBKEY_RE.test(trimmed)) {
    return false;
  }
  try {
    const pk = new PublicKey(trimmed);
    return pk.toBase58() === trimmed;
  } catch {
    return false;
  }
}

/**
 * Formats a Solana public key into a compact 4...4 display badge.
 */
export function shortenAddress(address: string, head = 4, tail = 4): string {
  const trimmed = address.trim();
  if (trimmed.length <= head + tail + 3) {
    return trimmed;
  }
  return `${trimmed.slice(0, head)}...${trimmed.slice(-tail)}`;
}
