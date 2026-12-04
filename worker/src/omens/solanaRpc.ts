/**
 * Deterministic Solana RPC `getAccountInfo` (`encoding: "jsonParsed"`) client & SPL/Token-2022 mint parser.
 * Mint and freeze authorities are read first from keyed Solana RPC; CoinGecko `/info` is only a fallback.
 */

import { encodeBase58 } from './base58';
import type { OmensEnv, SolanaCluster, SolanaMintInspection, Token2022Extensions } from './types';

export const SPL_TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

export const DEFAULT_MAINNET_RPC = 'https://api.mainnet-beta.solana.com';
export const DEFAULT_DEVNET_RPC = 'https://api.devnet.solana.com';

const DEFAULT_TIMEOUT_MS = 5000;
const SPL_MINT_BASE_LEN = 82;
const TOKEN_2022_ACCOUNT_TYPE_OFFSET = 165;
const TOKEN_2022_ACCOUNT_TYPE_MINT = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function emptyToken2022Extensions(): Token2022Extensions {
  return {
    permanentDelegate: null,
    transferFeeBps: null,
    defaultAccountState: null,
    transferHookProgram: null,
    mintCloseAuthority: null,
    metadataName: null,
    metadataSymbol: null,
  };
}

function parseToken2022Extensions(rawExtensions: unknown): Token2022Extensions {
  const ext = emptyToken2022Extensions();
  if (!Array.isArray(rawExtensions)) return ext;

  for (const item of rawExtensions) {
    if (!isRecord(item)) continue;
    const name = nonEmptyString(item.extension);
    const state = isRecord(item.state) ? item.state : null;
    if (!name || !state) continue;

    switch (name) {
      case 'permanentDelegate': {
        ext.permanentDelegate = nonEmptyString(state.delegate);
        break;
      }
      case 'transferFeeConfig': {
        const newer = isRecord(state.newerTransferFee) ? state.newerTransferFee : null;
        const older = isRecord(state.olderTransferFee) ? state.olderTransferFee : null;
        const bps = newer?.transferFeeBasisPoints ?? older?.transferFeeBasisPoints;
        if (typeof bps === 'number' && Number.isFinite(bps) && bps >= 0) {
          ext.transferFeeBps = bps;
        }
        break;
      }
      case 'defaultAccountState': {
        const accountState = nonEmptyString(state.state)?.toLowerCase();
        if (accountState === 'frozen' || accountState === 'initialized') {
          ext.defaultAccountState = accountState;
        }
        break;
      }
      case 'transferHook': {
        ext.transferHookProgram = nonEmptyString(state.programId);
        break;
      }
      case 'mintCloseAuthority': {
        ext.mintCloseAuthority = nonEmptyString(state.closeAuthority);
        break;
      }
      case 'tokenMetadata': {
        ext.metadataName = nonEmptyString(state.name);
        ext.metadataSymbol = nonEmptyString(state.symbol);
        break;
      }
      default:
        break;
    }
  }

  return ext;
}

function decodeBase64Bytes(encoded: string): Uint8Array | null {
  try {
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function parseRawMintBytes(
  bytes: Uint8Array,
  owner: string,
  cluster: SolanaCluster,
): SolanaMintInspection {
  const isToken2022 = owner === TOKEN_2022_PROGRAM_ID;
  const isValidClassicLen = owner === SPL_TOKEN_PROGRAM_ID && bytes.length === SPL_MINT_BASE_LEN;
  const isValidToken2022Len =
    isToken2022 &&
    (bytes.length === SPL_MINT_BASE_LEN ||
      (bytes.length > TOKEN_2022_ACCOUNT_TYPE_OFFSET &&
        bytes[TOKEN_2022_ACCOUNT_TYPE_OFFSET] === TOKEN_2022_ACCOUNT_TYPE_MINT));

  if (!isValidClassicLen && !isValidToken2022Len) {
    return { status: 'not_a_mint', owner, cluster };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const mintAuthorityOption = view.getUint32(0, true);
  const freezeAuthorityOption = view.getUint32(46, true);
  if ((mintAuthorityOption !== 0 && mintAuthorityOption !== 1) || (freezeAuthorityOption !== 0 && freezeAuthorityOption !== 1)) {
    return { status: 'not_a_mint', owner, cluster };
  }

  const mintAuthority = mintAuthorityOption === 1 ? encodeBase58(bytes.subarray(4, 36)) : null;
  const supply = view.getBigUint64(36, true).toString();
  const decimals = bytes[44];
  const isInitialized = bytes[45] !== 0;
  const freezeAuthority = freezeAuthorityOption === 1 ? encodeBase58(bytes.subarray(50, 82)) : null;

  return {
    status: 'ok',
    program: isToken2022 ? 'spl-token-2022' : 'spl-token',
    mintAuthority,
    freezeAuthority,
    decimals,
    supply,
    isInitialized,
    extensions: emptyToken2022Extensions(),
    cluster,
  };
}

/**
 * Parses `result.value` returned by Solana JSON-RPC `getAccountInfo` (`encoding: "jsonParsed"`).
 */
export function parseMintAccountValue(value: unknown, cluster: SolanaCluster): SolanaMintInspection {
  if (value === null || value === undefined) {
    return { status: 'not_found', cluster };
  }
  if (!isRecord(value)) {
    return { status: 'not_a_mint', owner: null, cluster };
  }

  const owner = nonEmptyString(value.owner);
  const data = value.data;

  // Raw binary fallback: [base64, "base64"]
  if (Array.isArray(data) && typeof data[0] === 'string' && data[1] === 'base64') {
    if (owner !== SPL_TOKEN_PROGRAM_ID && owner !== TOKEN_2022_PROGRAM_ID) {
      return { status: 'not_a_mint', owner, cluster };
    }
    const rawBytes = decodeBase64Bytes(data[0]);
    if (!rawBytes) {
      return { status: 'not_a_mint', owner, cluster };
    }
    return parseRawMintBytes(rawBytes, owner, cluster);
  }

  if (!isRecord(data)) {
    return { status: 'not_a_mint', owner, cluster };
  }

  const dataProgram = nonEmptyString(data.program);
  let program: 'spl-token' | 'spl-token-2022';
  if (dataProgram === 'spl-token-2022' || owner === TOKEN_2022_PROGRAM_ID) {
    program = 'spl-token-2022';
  } else if (dataProgram === 'spl-token' || owner === SPL_TOKEN_PROGRAM_ID) {
    program = 'spl-token';
  } else {
    return { status: 'not_a_mint', owner, cluster };
  }

  const parsed = isRecord(data.parsed) ? data.parsed : null;
  if (!parsed || parsed.type !== 'mint' || !isRecord(parsed.info)) {
    return { status: 'not_a_mint', owner, cluster };
  }

  const info = parsed.info;
  const decimals = typeof info.decimals === 'number' && Number.isFinite(info.decimals) && info.decimals >= 0 ? info.decimals : 0;
  const supply =
    typeof info.supply === 'string'
      ? info.supply
      : typeof info.supply === 'number' && Number.isFinite(info.supply)
        ? String(info.supply)
        : '0';

  return {
    status: 'ok',
    program,
    mintAuthority: nonEmptyString(info.mintAuthority),
    freezeAuthority: nonEmptyString(info.freezeAuthority),
    decimals,
    supply,
    isInitialized: typeof info.isInitialized === 'boolean' ? info.isInitialized : true,
    extensions: parseToken2022Extensions(info.extensions),
    cluster,
  };
}

export function resolveRpcEndpoint(env: OmensEnv, cluster: SolanaCluster): string {
  const heliusKey = env.HELIUS_API_KEY?.trim();
  if (cluster === 'devnet') {
    const explicit = env.SOLANA_DEVNET_RPC_URL?.trim();
    if (explicit) return explicit;
    if (heliusKey) return `https://devnet.helius-rpc.com/?api-key=${heliusKey}`;
    return DEFAULT_DEVNET_RPC;
  }
  const explicitMainnet = env.SOLANA_RPC_URL?.trim();
  if (explicitMainnet) return explicitMainnet;
  if (heliusKey) return `https://mainnet.helius-rpc.com/?api-key=${heliusKey}`;
  return DEFAULT_MAINNET_RPC;
}

async function queryMintAccountInfo(
  mint: string,
  endpoint: string,
  cluster: SolanaCluster,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<SolanaMintInspection> {
  try {
    const res = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getAccountInfo',
        params: [mint, { encoding: 'jsonParsed', commitment: 'confirmed' }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      return { status: 'rpc_error', reason: `rpc_http_${res.status}`, cluster };
    }

    let payload: unknown;
    try {
      payload = await res.json();
    } catch {
      return { status: 'rpc_error', reason: 'rpc_invalid_json', cluster };
    }

    if (!isRecord(payload)) {
      return { status: 'rpc_error', reason: 'rpc_invalid_json', cluster };
    }
    if ('error' in payload && payload.error !== undefined && payload.error !== null) {
      return { status: 'rpc_error', reason: 'rpc_error_response', cluster };
    }
    if (!isRecord(payload.result) || !('value' in payload.result)) {
      return { status: 'rpc_error', reason: 'rpc_missing_result', cluster };
    }

    return parseMintAccountValue(payload.result.value, cluster);
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
    return {
      status: 'rpc_error',
      reason: isTimeout ? 'rpc_timeout' : 'rpc_network_error',
      cluster,
    };
  }
}

/**
 * Fetches deterministic mint and freeze authorities from Solana RPC `getAccountInfo` (`jsonParsed`).
 * Live Token Shrines are read from mainnet-beta by default; when `SOLANA_CLUSTER=devnet`
 * and no explicit cluster is specified, falls back to devnet RPC if the mint is not on mainnet.
 */
export async function fetchSolanaMintInspection(
  mint: string,
  env: OmensEnv,
  opts?: {
    cluster?: SolanaCluster;
    fetchFn?: typeof fetch;
    timeoutMs?: number;
  },
): Promise<SolanaMintInspection> {
  const fetchFn = opts?.fetchFn ?? fetch;
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const targetCluster: SolanaCluster = opts?.cluster ?? 'mainnet-beta';

  const primaryEndpoint = resolveRpcEndpoint(env, targetCluster);
  const primary = await queryMintAccountInfo(mint, primaryEndpoint, targetCluster, fetchFn, timeoutMs);

  if (
    primary.status === 'not_found' &&
    opts?.cluster === undefined &&
    env.SOLANA_CLUSTER?.trim() === 'devnet'
  ) {
    const devnetEndpoint = resolveRpcEndpoint(env, 'devnet');
    const devnetResult = await queryMintAccountInfo(mint, devnetEndpoint, 'devnet', fetchFn, timeoutMs);
    if (devnetResult.status !== 'not_found') {
      return devnetResult;
    }
  }

  return primary;
}
