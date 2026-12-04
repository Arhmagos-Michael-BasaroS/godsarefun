import { describe, expect, it, vi } from 'vitest';
import { encodeBase58 } from '../../src/omens/base58';
import {
  DEFAULT_DEVNET_RPC,
  DEFAULT_MAINNET_RPC,
  SPL_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  fetchSolanaMintInspection,
  parseMintAccountValue,
  resolveRpcEndpoint,
} from '../../src/omens/solanaRpc';

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function buildRawMintBytes(opts: {
  mintAuthority?: Uint8Array | null;
  freezeAuthority?: Uint8Array | null;
  supply?: bigint;
  decimals?: number;
  extraLength?: number;
  token2022MintMarker?: boolean;
}): Uint8Array {
  const len = opts.extraLength ?? 82;
  const bytes = new Uint8Array(len);
  const view = new DataView(bytes.buffer);

  if (opts.mintAuthority) {
    view.setUint32(0, 1, true);
    bytes.set(opts.mintAuthority, 4);
  }
  view.setBigUint64(36, opts.supply ?? 1_000_000_000n, true);
  bytes[44] = opts.decimals ?? 6;
  bytes[45] = 1; // isInitialized
  if (opts.freezeAuthority) {
    view.setUint32(46, 1, true);
    bytes.set(opts.freezeAuthority, 50);
  }
  if (opts.token2022MintMarker && len > 165) {
    bytes[165] = 1;
  }
  return bytes;
}

describe('solanaRpc mint account parsing and client', () => {
  it('parses jsonParsed classic SPL mint with revoked authorities', () => {
    const result = parseMintAccountValue(
      {
        owner: SPL_TOKEN_PROGRAM_ID,
        data: {
          program: 'spl-token',
          parsed: {
            type: 'mint',
            info: {
              mintAuthority: null,
              freezeAuthority: null,
              decimals: 5,
              supply: '9350000000000000',
              isInitialized: true,
            },
          },
        },
      },
      'mainnet-beta',
    );

    expect(result).toMatchObject({
      status: 'ok',
      program: 'spl-token',
      mintAuthority: null,
      freezeAuthority: null,
      decimals: 5,
      supply: '9350000000000000',
      isInitialized: true,
    });
  });

  it('parses jsonParsed SPL mint with active mint and freeze authorities', () => {
    const authA = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
    const authB = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
    const result = parseMintAccountValue(
      {
        owner: SPL_TOKEN_PROGRAM_ID,
        data: {
          program: 'spl-token',
          parsed: {
            type: 'mint',
            info: {
              mintAuthority: authA,
              freezeAuthority: authB,
              decimals: 9,
              supply: '1000000000',
              isInitialized: true,
            },
          },
        },
      },
      'mainnet-beta',
    );

    expect(result).toMatchObject({
      status: 'ok',
      program: 'spl-token',
      mintAuthority: authA,
      freezeAuthority: authB,
    });
  });

  it('parses Token-2022 extensions including permanentDelegate, transferFeeConfig, and defaultAccountState', () => {
    const delegate = '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1';
    const hookProgram = 'HooK1111111111111111111111111111111111111111';
    const result = parseMintAccountValue(
      {
        owner: TOKEN_2022_PROGRAM_ID,
        data: {
          program: 'spl-token-2022',
          parsed: {
            type: 'mint',
            info: {
              mintAuthority: null,
              freezeAuthority: null,
              decimals: 6,
              supply: '5000000',
              isInitialized: true,
              extensions: [
                { extension: 'permanentDelegate', state: { delegate } },
                {
                  extension: 'transferFeeConfig',
                  state: { newerTransferFee: { transferFeeBasisPoints: 250 } },
                },
                { extension: 'defaultAccountState', state: { state: 'frozen' } },
                { extension: 'transferHook', state: { programId: hookProgram } },
                {
                  extension: 'tokenMetadata',
                  state: { name: 'Shrine Candle', symbol: 'CANDLE' },
                },
              ],
            },
          },
        },
      },
      'mainnet-beta',
    );

    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.program).toBe('spl-token-2022');
      expect(result.extensions).toEqual({
        permanentDelegate: delegate,
        transferFeeBps: 250,
        defaultAccountState: 'frozen',
        transferHookProgram: hookProgram,
        mintCloseAuthority: null,
        metadataName: 'Shrine Candle',
        metadataSymbol: 'CANDLE',
      });
    }
  });

  it('decodes raw base64 SPL and Token-2022 mint layouts when RPC returns binary fallback', () => {
    const authBytes = new Uint8Array(32).fill(7);
    const expectedAuth = encodeBase58(authBytes);
    const classicRaw = buildRawMintBytes({ mintAuthority: authBytes, freezeAuthority: null, decimals: 6 });

    const classic = parseMintAccountValue(
      { owner: SPL_TOKEN_PROGRAM_ID, data: [encodeBase64(classicRaw), 'base64'] },
      'mainnet-beta',
    );
    expect(classic).toMatchObject({
      status: 'ok',
      program: 'spl-token',
      mintAuthority: expectedAuth,
      freezeAuthority: null,
      decimals: 6,
    });

    const t22Raw = buildRawMintBytes({
      mintAuthority: null,
      freezeAuthority: authBytes,
      extraLength: 210,
      token2022MintMarker: true,
    });
    const t22 = parseMintAccountValue(
      { owner: TOKEN_2022_PROGRAM_ID, data: [encodeBase64(t22Raw), 'base64'] },
      'mainnet-beta',
    );
    expect(t22).toMatchObject({
      status: 'ok',
      program: 'spl-token-2022',
      mintAuthority: null,
      freezeAuthority: expectedAuth,
    });
  });

  it('distinguishes missing accounts from non-mint accounts', () => {
    expect(parseMintAccountValue(null, 'mainnet-beta')).toEqual({
      status: 'not_found',
      cluster: 'mainnet-beta',
    });

    expect(
      parseMintAccountValue(
        {
          owner: '11111111111111111111111111111111',
          data: ['', 'base64'],
        },
        'mainnet-beta',
      ),
    ).toEqual({
      status: 'not_a_mint',
      owner: '11111111111111111111111111111111',
      cluster: 'mainnet-beta',
    });

    expect(
      parseMintAccountValue(
        {
          owner: SPL_TOKEN_PROGRAM_ID,
          data: { program: 'spl-token', parsed: { type: 'account', info: {} } },
        },
        'mainnet-beta',
      ),
    ).toEqual({
      status: 'not_a_mint',
      owner: SPL_TOKEN_PROGRAM_ID,
      cluster: 'mainnet-beta',
    });
  });

  it('handles RPC failures without leaking RPC URLs or keys, and falls back to devnet when configured', async () => {
    const fetchErr = vi.fn(async () => new Response('boom', { status: 503 }));
    const errRes = await fetchSolanaMintInspection(
      'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      { HELIUS_API_KEY: 'test-helius-token' },
      { cluster: 'devnet', fetchFn: fetchErr as unknown as typeof fetch },
    );
    expect(errRes).toEqual({ status: 'rpc_error', reason: 'rpc_http_503', cluster: 'devnet' });
    expect(JSON.stringify(errRes)).not.toContain('test-helius-token');

    const calls: string[] = [];
    const fetchFallback = vi.fn(async (url: string | URL | Request) => {
      const target = String(url);
      calls.push(target);
      if (target === DEFAULT_MAINNET_RPC) {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { value: null } }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: {
            value: {
              owner: SPL_TOKEN_PROGRAM_ID,
              data: {
                program: 'spl-token',
                parsed: {
                  type: 'mint',
                  info: { mintAuthority: null, freezeAuthority: null, decimals: 9, supply: '1000', isInitialized: true },
                },
              },
            },
          },
        }),
        { status: 200 },
      );
    });

    const devnetRes = await fetchSolanaMintInspection(
      'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      { SOLANA_CLUSTER: 'devnet' },
      { fetchFn: fetchFallback as unknown as typeof fetch },
    );
    expect(calls).toEqual([DEFAULT_MAINNET_RPC, DEFAULT_DEVNET_RPC]);
    expect(devnetRes).toMatchObject({ status: 'ok', cluster: 'devnet', mintAuthority: null });
  });

  it('sends getAccountInfo (jsonParsed) and supports recorded mainnet BONK & USDC responses (B1)', async () => {
    const seenBodies: Array<{ method?: string; params?: unknown[] }> = [];
    const bonkPayload = {
      jsonrpc: '2.0',
      result: {
        context: { apiVersion: '4.4.2', slot: 477184741 },
        value: {
          data: {
            parsed: {
              info: {
                decimals: 5,
                freezeAuthority: null,
                isInitialized: true,
                mintAuthority: null,
                supply: '8799426358599240575',
              },
              type: 'mint',
            },
            program: 'spl-token',
            space: 82,
          },
          executable: false,
          lamports: 1092343898134,
          owner: SPL_TOKEN_PROGRAM_ID,
          rentEpoch: 18446744073709551615,
          space: 82,
        },
      },
      id: 1,
    };
    const usdcPayload = {
      jsonrpc: '2.0',
      result: {
        context: { apiVersion: '4.4.2', slot: 477184743 },
        value: {
          data: {
            parsed: {
              info: {
                decimals: 6,
                freezeAuthority: '7dGbd2QZcCKcTndnHcTL8q7SMVXAkp688NTQYwrRCrar',
                isInitialized: true,
                mintAuthority: 'BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG',
                supply: '7782017152641677',
              },
              type: 'mint',
            },
            program: 'spl-token',
            space: 82,
          },
          executable: false,
          lamports: 563953567918,
          owner: SPL_TOKEN_PROGRAM_ID,
          rentEpoch: 18446744073709551615,
          space: 82,
        },
      },
      id: 1,
    };

    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { method?: string; params?: unknown[] };
      seenBodies.push(parsed);
      const mintArg = parsed.params?.[0];
      return new Response(
        JSON.stringify(mintArg === 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' ? usdcPayload : bonkPayload),
        { status: 200 },
      );
    });

    const bonk = await fetchSolanaMintInspection(
      'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      { HELIUS_API_KEY: 'test-helius-token' },
      { fetchFn: fetchMock as unknown as typeof fetch },
    );
    const usdc = await fetchSolanaMintInspection(
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      { HELIUS_API_KEY: 'test-helius-token' },
      { fetchFn: fetchMock as unknown as typeof fetch },
    );

    expect(seenBodies[0]).toEqual({
      jsonrpc: '2.0',
      id: 1,
      method: 'getAccountInfo',
      params: ['DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', { encoding: 'jsonParsed', commitment: 'confirmed' }],
    });
    expect(seenBodies[1]?.method).toBe('getAccountInfo');

    expect(bonk).toMatchObject({
      status: 'ok',
      program: 'spl-token',
      mintAuthority: null,
      freezeAuthority: null,
      decimals: 5,
      supply: '8799426358599240575',
    });
    expect(usdc).toMatchObject({
      status: 'ok',
      program: 'spl-token',
      mintAuthority: 'BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG',
      freezeAuthority: '7dGbd2QZcCKcTndnHcTL8q7SMVXAkp688NTQYwrRCrar',
      decimals: 6,
      supply: '7782017152641677',
    });
  });

  it('uses keyed Helius endpoints on both mainnet-beta and devnet and honors explicit RPC URLs (B2)', async () => {
    expect(resolveRpcEndpoint({ HELIUS_API_KEY: 'test-helius-token' }, 'mainnet-beta')).toBe(
      'https://mainnet.helius-rpc.com/?api-key=test-helius-token',
    );
    expect(resolveRpcEndpoint({ HELIUS_API_KEY: 'test-helius-token' }, 'devnet')).toBe(
      'https://devnet.helius-rpc.com/?api-key=test-helius-token',
    );
    expect(
      resolveRpcEndpoint(
        { HELIUS_API_KEY: 'test-helius-token', SOLANA_RPC_URL: 'https://custom.mainnet.rpc' },
        'mainnet-beta',
      ),
    ).toBe('https://custom.mainnet.rpc');
    expect(
      resolveRpcEndpoint(
        { HELIUS_API_KEY: 'test-helius-token', SOLANA_DEVNET_RPC_URL: 'https://custom.devnet.rpc' },
        'devnet',
      ),
    ).toBe('https://custom.devnet.rpc');

    const blocked403 = vi.fn(async () => new Response('Your IP or provider is blocked', { status: 403 }));
    const blockedRes = await fetchSolanaMintInspection(
      'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      { HELIUS_API_KEY: 'test-helius-token' },
      { fetchFn: blocked403 as unknown as typeof fetch },
    );
    expect(blockedRes).toEqual({ status: 'rpc_error', reason: 'rpc_http_403', cluster: 'mainnet-beta' });
    expect(JSON.stringify(blockedRes)).not.toContain('test-helius-token');
  });
});
