import { describe, expect, it } from 'vitest';
import { emptyCoingeckoOmensData } from '../../src/omens/coingecko';
import { assertPublicCopySafe, findForbiddenCopyTerms } from '../../src/omens/copyGuard';
import { buildOmensResponse } from '../../src/omens/scoring';
import { emptyToken2022Extensions } from '../../src/omens/solanaRpc';
import type { NormalizedCoingeckoOmensData, SolanaMintInspection } from '../../src/omens/types';

const NOW = Date.parse('2026-12-04T00:00:00Z');
const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

function okRpc(overrides: Partial<Extract<SolanaMintInspection, { status: 'ok' }>> = {}): SolanaMintInspection {
  return {
    status: 'ok',
    program: 'spl-token',
    mintAuthority: null,
    freezeAuthority: null,
    decimals: 6,
    supply: '1000000000',
    isInitialized: true,
    extensions: emptyToken2022Extensions(),
    cluster: 'mainnet-beta',
    ...overrides,
  };
}

function healthyCg(overrides: Partial<NormalizedCoingeckoOmensData> = {}): NormalizedCoingeckoOmensData {
  return {
    name: 'Healthy Coin',
    symbol: 'HLTH',
    gtScore: 82,
    isHoneypot: false,
    holderCount: 14500,
    top10Pct: 22.5,
    devHoldingPct: 1.2,
    topHolders: [
      { rank: 1, address: 'Pool1111111111111111111111111111111111111111', label: 'Raydium Pool', percentage: 11.0, isPoolOrProgram: true },
      { rank: 2, address: 'Wallet21111111111111111111111111111111111111', label: null, percentage: 3.1, isPoolOrProgram: false },
    ],
    pools: [
      {
        address: 'PoolAddr1',
        name: 'HLTH / SOL',
        liquidityUsd: 420_000,
        volume24hUsd: 185_000,
        createdAtIso: '2026-10-01T00:00:00Z',
        buys24h: 820,
        sells24h: 680,
        buyers24h: 310,
        sellers24h: 290,
      },
    ],
    fallbackTradeBuys: null,
    fallbackTradeSells: null,
    cgMintAuthority: { status: 'unknown', value: null },
    cgFreezeAuthority: { status: 'unknown', value: null },
    dataAvailable: true,
    oldestFetchedAtMs: null,
    partialErrors: [],
    ...overrides,
  };
}

describe('Omen scoring matrix and Freeze v1.10 public copy compliance', () => {
  it('produces 3 clear cards for a mature, revoked, well-distributed token', () => {
    const res = buildOmensResponse({
      mint: MINT,
      rpc: okRpc(),
      cg: healthyCg(),
      nowMs: NOW,
    });

    expect(res.cards.map((c) => c.id)).toEqual(['authorities', 'holders', 'market_health']);
    expect(res.cards.map((c) => c.severity)).toEqual(['clear', 'clear', 'clear']);
    expect(res.attribution.label).toBe('Data by Coingecko API');
    assertPublicCopySafe(res);
  });

  it('flags active authorities and risky Token-2022 extensions', () => {
    const permDel = buildOmensResponse({
      mint: MINT,
      rpc: okRpc({
        program: 'spl-token-2022',
        extensions: {
          ...emptyToken2022Extensions(),
          permanentDelegate: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
        },
      }),
      cg: healthyCg(),
      nowMs: NOW,
    });
    expect(permDel.cards[0].severity).toBe('warning');
    expect(permDel.cards[0].headline).toContain('permanent delegate');
    assertPublicCopySafe(permDel);

    const feeOnly = buildOmensResponse({
      mint: MINT,
      rpc: okRpc({
        program: 'spl-token-2022',
        extensions: {
          ...emptyToken2022Extensions(),
          transferFeeBps: 150,
        },
      }),
      cg: healthyCg(),
      nowMs: NOW,
    });
    expect(feeOnly.cards[0].severity).toBe('caution');
    expect(feeOnly.cards[0].details.join(' ')).toContain('1.5%');
    assertPublicCopySafe(feeOnly);
  });

  it('excludes labeled AMM/pool wallets when checking top-1 non-pool whale concentration', () => {
    // Rank 1 is a 35% Raydium pool (ignored for top-1 non-pool warning), top-10 sum is 42% (caution), top non-pool is 4%
    const res = buildOmensResponse({
      mint: MINT,
      rpc: okRpc(),
      cg: healthyCg({
        top10Pct: 42,
        topHolders: [
          { rank: 1, address: 'Pool1111111111111111111111111111111111111111', label: 'Raydium CLMM Vault', percentage: 35, isPoolOrProgram: true },
          { rank: 2, address: 'Wal2111111111111111111111111111111111111111', label: null, percentage: 4, isPoolOrProgram: false },
        ],
      }),
      nowMs: NOW,
    });
    expect(res.cards[1].severity).toBe('caution');
    expect(res.cards[1].details.join(' ')).toContain('Largest non-pool holder (#2): 4%');
    assertPublicCopySafe(res);

    // Non-pool rank 2 holding 26% triggers warning
    const whale = buildOmensResponse({
      mint: MINT,
      rpc: okRpc(),
      cg: healthyCg({
        top10Pct: 48,
        topHolders: [
          { rank: 1, address: 'Pool1111111111111111111111111111111111111111', label: 'Orca Whirlpool', percentage: 18, isPoolOrProgram: true },
          { rank: 2, address: 'Whale111111111111111111111111111111111111111', label: null, percentage: 26, isPoolOrProgram: false },
        ],
      }),
      nowMs: NOW,
    });
    expect(whale.cards[1].severity).toBe('warning');
    expect(whale.cards[1].headline).toContain('26%');
    assertPublicCopySafe(whale);
  });

  it('flags thin pools, freshly created pools, heavy sell pressure, and empty CoinGecko data safely', () => {
    const freshThin = buildOmensResponse({
      mint: MINT,
      rpc: okRpc(),
      cg: healthyCg({
        gtScore: 34,
        pools: [
          {
            address: 'NewPool1',
            name: 'NEW / SOL',
            liquidityUsd: 4_200,
            volume24hUsd: 1_800,
            createdAtIso: '2026-12-03T18:00:00Z', // 6 hours old
            buys24h: 12,
            sells24h: 58,
            buyers24h: 8,
            sellers24h: 41,
          },
        ],
      }),
      nowMs: NOW,
    });
    expect(freshThin.cards[2].severity).toBe('warning');
    assertPublicCopySafe(freshThin);

    const emptyAll = buildOmensResponse({
      mint: MINT,
      rpc: { status: 'rpc_error', reason: 'rpc_timeout', cluster: 'mainnet-beta' },
      cg: emptyCoingeckoOmensData(),
      nowMs: NOW,
    });
    expect(emptyAll.cards[0].severity).toBe('caution');
    expect(emptyAll.cards[1].severity).toBe('caution');
    expect(emptyAll.cards[2].severity).toBe('warning');
    assertPublicCopySafe(emptyAll);
  });

  it('sanitizes external pool names containing forbidden copy words and detects forbidden terms in guard', () => {
    const hostileExternal = buildOmensResponse({
      mint: MINT,
      rpc: okRpc(),
      cg: healthyCg({
        topHolders: [
          { rank: 1, address: 'Addr1111111111111111111111111111111111111111', label: 'Guaranteed Yield Vault', percentage: 15, isPoolOrProgram: true },
        ],
        pools: [
          {
            address: 'Pool1',
            name: 'HIGH YIELD / PRICE',
            liquidityUsd: 120_000,
            volume24hUsd: 50_000,
            createdAtIso: '2026-10-01T00:00:00Z',
            buys24h: 50,
            sells24h: 40,
            buyers24h: 25,
            sellers24h: 20,
          },
        ],
      }),
      nowMs: NOW,
    });
    assertPublicCopySafe(hostileExternal);

    expect(findForbiddenCopyTerms('Earn 12% yield and steady returns')).toEqual(['yield', 'returns']);
    expect(findForbiddenCopyTerms('Token price rises with low volatility')).toEqual(['rises', 'price', 'volatility']);
    expect(findForbiddenCopyTerms('Offered and priced in USD')).toEqual(['price']);
    expect(findForbiddenCopyTerms('Target $450/month from NNOST World Faiths (Locked)')).toEqual([
      'per_month_dollars',
      'nnost',
      'world_faiths_locked',
    ]);
  });

  it('implements M1 hybrid authority order (RPC -> CoinGecko -> unknown) and never marks unknown as safe', () => {
    const rpcErr: SolanaMintInspection = { status: 'rpc_error', reason: 'rpc_http_403', cluster: 'mainnet-beta' };

    // 1) RPC failed + CG reports both revoked -> ok / coingecko / clear
    const cgBothRevoked = buildOmensResponse({
      mint: MINT,
      rpc: rpcErr,
      cg: healthyCg({
        cgMintAuthority: { status: 'ok', value: null },
        cgFreezeAuthority: { status: 'ok', value: null },
      }),
      nowMs: NOW,
    });
    expect(cgBothRevoked.authorities).toEqual({
      status: 'ok',
      mintAuthority: null,
      freezeAuthority: null,
      source: 'coingecko',
      mint: { value: null, status: 'ok', source: 'coingecko' },
      freeze: { value: null, status: 'ok', source: 'coingecko' },
    });
    expect(cgBothRevoked.cards[0].severity).toBe('clear');
    expect(cgBothRevoked.cards[0].source).toBe('coingecko');
    assertPublicCopySafe(cgBothRevoked);

    // 2) RPC failed + CG has mint revoked & freeze null (unknown) -> status=unknown, severity=caution (NEVER clear!)
    const cgPartialUnknown = buildOmensResponse({
      mint: MINT,
      rpc: rpcErr,
      cg: healthyCg({
        cgMintAuthority: { status: 'ok', value: null },
        cgFreezeAuthority: { status: 'unknown', value: null },
      }),
      nowMs: NOW,
    });
    expect(cgPartialUnknown.authorities).toEqual({
      status: 'unknown',
      mintAuthority: null,
      freezeAuthority: null,
      source: 'coingecko',
      mint: { value: null, status: 'ok', source: 'coingecko' },
      freeze: { value: null, status: 'unknown', source: 'unknown' },
    });
    expect(cgPartialUnknown.cards[0].severity).toBe('caution');
    expect(cgPartialUnknown.cards[0].details.join(' ')).toContain('could not be verified');
    assertPublicCopySafe(cgPartialUnknown);

    // 3) RPC failed + CG reports active mint authority -> warning
    const cgMintActive = buildOmensResponse({
      mint: MINT,
      rpc: rpcErr,
      cg: healthyCg({
        cgMintAuthority: { status: 'ok', value: 'active' },
        cgFreezeAuthority: { status: 'unknown', value: null },
      }),
      nowMs: NOW,
    });
    expect(cgMintActive.cards[0].severity).toBe('warning');
    expect(cgMintActive.cards[0].headline).toContain('Mint authority is still active');
    assertPublicCopySafe(cgMintActive);

    // 4) RPC failed + CG also unknown -> status=unknown, source=unknown, card.source=unknown, severity=caution
    const bothUnknown = buildOmensResponse({
      mint: MINT,
      rpc: rpcErr,
      cg: emptyCoingeckoOmensData(['coingecko:not_configured']),
      nowMs: NOW,
    });
    expect(bothUnknown.authorities).toEqual({
      status: 'unknown',
      mintAuthority: null,
      freezeAuthority: null,
      source: 'unknown',
      mint: { value: null, status: 'unknown', source: 'unknown' },
      freeze: { value: null, status: 'unknown', source: 'unknown' },
    });
    expect(bothUnknown.cards[0].severity).toBe('caution');
    expect(bothUnknown.cards[0].source).toBe('unknown');
    assertPublicCopySafe(bothUnknown);
  });
});
