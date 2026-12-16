import type { Page, Request, Response } from '@playwright/test';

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

export const SAMPLE_MINTS = {
  BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  WIF: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  /** Mainnet USDC: no devnet Shrine exists at this address, so the Pray tab offers the local lantern preview. */
  MAINNET_ONLY: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
} as const;

export function buildMockOmens(mint: string): OmensResponse {
  return {
    mint,
    symbol: mint === SAMPLE_MINTS.BONK ? 'BONK' : 'TOKEN',
    name: mint === SAMPLE_MINTS.BONK ? 'Bonk' : 'Sample Token Shrine',
    authorities: {
      mintAuthority: null,
      freezeAuthority: null,
      source: 'solana-rpc',
    },
    cards: [
      {
        id: 'authorities',
        title: 'Mint & Freeze Authorities',
        severity: 'clear',
        headline: 'Mint and freeze authorities are both revoked.',
        details: [
          'No new supply can be minted by an admin key.',
          'Wallets cannot be frozen by a token authority.',
          'Verified directly via Solana RPC getParsedAccountInfo.',
        ],
        source: 'solana-rpc',
      },
      {
        id: 'holders',
        title: 'Holders & Supply',
        severity: 'clear',
        headline: 'Top 10 holders account for 24.5% of circulating supply.',
        details: [
          'Tracked across active token accounts on Solana.',
          'Data by Coingecko API.',
        ],
        source: 'coingecko',
      },
      {
        id: 'market_health',
        title: 'Pools & 24h Activity',
        severity: 'clear',
        headline: 'Primary pool is 180 days old with steady 24h activity.',
        details: [
          'Pool depth supports normal devnet test offerings.',
          '24h buys 54% / sells 46%.',
        ],
        source: 'hybrid',
      },
    ],
    attribution: {
      label: 'Data by Coingecko API',
      updatedAtIso: new Date().toISOString(),
    },
  };
}

function makeCgMeta(cache: 'hit' | 'miss' | 'stale' = 'hit') {
  return {
    source: 'CoinGecko',
    fetched_at: new Date().toISOString(),
    age_s: cache === 'miss' ? 0 : 12,
    cache,
  };
}

export const MOCK_HEALTH_RESPONSE = {
  ok: true,
  upstream: 'pro-api.coingecko.com',
  cache: true,
};

export const MOCK_POOLS_RESPONSE = {
  meta: makeCgMeta('hit'),
  data: {
    data: [
      {
        id: 'solana_8QaXeHBrShJTdtN1rWHbp3pDTG6Q6x4Q8jQ2k1rJpump',
        type: 'pool',
        attributes: {
          name: 'BONK / SOL',
          address: '8QaXeHBrShJTdtN1rWHbp3pDTG6Q6x4Q8jQ2k1rJpump',
          reserve_in_usd: '4250000',
          pool_created_at: '2024-01-01T00:00:00Z',
        },
        relationships: {
          base_token: { data: { id: `solana_${SAMPLE_MINTS.BONK}`, type: 'token' } },
          quote_token: {
            data: { id: 'solana_So11111111111111111111111111111111111111112', type: 'token' },
          },
        },
      },
      {
        id: 'solana_EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKbd22b18A4eN',
        type: 'pool',
        attributes: {
          name: 'WIF / SOL',
          address: 'EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKbd22b18A4eN',
          reserve_in_usd: '3100000',
          pool_created_at: '2024-02-01T00:00:00Z',
        },
        relationships: {
          base_token: { data: { id: `solana_${SAMPLE_MINTS.WIF}`, type: 'token' } },
          quote_token: {
            data: { id: 'solana_So11111111111111111111111111111111111111112', type: 'token' },
          },
        },
      },
    ],
    included: [
      {
        id: `solana_${SAMPLE_MINTS.BONK}`,
        type: 'token',
        attributes: { address: SAMPLE_MINTS.BONK, name: 'Bonk', symbol: 'BONK' },
      },
      {
        id: `solana_${SAMPLE_MINTS.WIF}`,
        type: 'token',
        attributes: { address: SAMPLE_MINTS.WIF, name: 'dogwifhat', symbol: 'WIF' },
      },
    ],
  },
};

export const MOCK_SOL_USD_QUOTE = {
  meta: makeCgMeta('hit'),
  data: {
    solana: {
      usd: 185.42,
      last_updated_at: Math.floor(Date.now() / 1000),
    },
  },
};

export const MOCK_OHLCV_RESPONSE = {
  meta: makeCgMeta('hit'),
  data: {
    data: {
      id: 'solana_8QaXeHBrShJTdtN1rWHbp3pDTG6Q6x4Q8jQ2k1rJpump',
      type: 'pool',
      attributes: {
        ohlcv_list: [
          [1_764_803_600, 0.000022, 0.000024, 0.000021, 0.0000235, 145_000],
          [1_764_800_000, 0.000021, 0.000023, 0.000020, 0.000022, 120_000],
        ],
      },
    },
  },
};

export interface NetworkViolation {
  kind: 'mainnet-rpc' | 'direct-coingecko' | 'secret-leak';
  url: string;
  detail: string;
}

const SECRET_LEAK_PATTERNS = [
  /CG-[A-Za-z0-9]{20,}/,
  /api-key=[0-9a-f]{8}-[0-9a-f]{4}-/i,
  /sk-ant-[A-Za-z0-9_-]{20,}/,
];

/**
 * Installs deterministic Worker API mocks matching W1 (`worker/README.md`)
 * and W2 (`/api/omens`) when running `E2E_MODE=mock` against the local Vite app.
 */
export async function installMockApi(page: Page): Promise<void> {
  await page.route('**/api/health', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_HEALTH_RESPONSE),
    });
  });

  await page.route('**/api/cg/pools/trending*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_POOLS_RESPONSE),
    });
  });

  await page.route('**/api/cg/pools/new*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_POOLS_RESPONSE),
    });
  });

  await page.route('**/api/cg/sol-usd*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_SOL_USD_QUOTE),
    });
  });

  await page.route('**/api/cg/pool/*/ohlcv/*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_OHLCV_RESPONSE),
    });
  });

  await page.route('**/api/cg/token/*/pools*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_POOLS_RESPONSE),
    });
  });

  await page.route(/\/api\/omens(?:\/([^/?]+))?(?:\?.*)?$/, async (route) => {
    const reqUrl = new URL(route.request().url());
    const pathMatch = /\/api\/omens\/([^/?]+)/.exec(reqUrl.pathname);
    const mint = pathMatch?.[1]
      ? decodeURIComponent(pathMatch[1])
      : reqUrl.searchParams.get('mint') ?? SAMPLE_MINTS.BONK;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(buildMockOmens(mint)),
    });
  });
}

/**
 * Attaches security and cluster guards to verify:
 *  - Zero mainnet-beta RPC requests from browser
 *  - Zero direct browser calls to Coingecko (must proxy via Worker /api/cg/*)
 *  - Zero leaked API keys in URLs or JSON responses
 */
export function attachNetworkGuards(page: Page): NetworkViolation[] {
  const violations: NetworkViolation[] = [];

  page.on('request', (req: Request) => {
    const url = req.url();
    if (/mainnet-beta\.solana\.com/i.test(url)) {
      violations.push({
        kind: 'mainnet-rpc',
        url,
        detail: 'Browser attempted a mainnet-beta RPC request; devnet only is enforced.',
      });
    }
    // The API hosts only: the key and the quota must stay behind the Worker. Token pictures from Coingecko's public
    // image CDN (coin-images.coingecko.com, no key) are fine: the scene shows the token's icon from there.
    if (/^https?:\/\/(pro-api|api)\.coingecko\.com\//i.test(url)) {
      violations.push({
        kind: 'direct-coingecko',
        url,
        detail: 'Browser contacted Coingecko directly instead of Worker /api/cg/* proxy.',
      });
    }
    for (const pattern of SECRET_LEAK_PATTERNS) {
      if (pattern.test(url)) {
        violations.push({
          kind: 'secret-leak',
          url: '[redacted]',
          detail: `Secret pattern matched outbound request URL (${pattern.source}).`,
        });
      }
    }
  });

  page.on('response', async (res: Response) => {
    const url = res.url();
    if (!url.includes('/api/')) return;
    try {
      const contentType = res.headers()['content-type'] ?? '';
      if (!contentType.includes('json') && !contentType.includes('text')) return;
      const body = await res.text();
      for (const pattern of SECRET_LEAK_PATTERNS) {
        if (pattern.test(body)) {
          violations.push({
            kind: 'secret-leak',
            url,
            detail: `Secret pattern matched Worker response body (${pattern.source}).`,
          });
        }
      }
    } catch {
      // Ignore aborted or stream responses
    }
  });

  return violations;
}
