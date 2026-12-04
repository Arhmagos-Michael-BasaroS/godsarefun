/**
 * Hybrid Divination scoring & plain-English Omen card formatter.
 *
 * Produces exactly 3 cards (`authorities`, `holders`, `market_health`) strictly
 * compliant with Freeze v1.10 public copy rules.
 */

import { shortenAddress } from './base58';
import { findForbiddenCopyTerms, sanitizeDisplayString } from './copyGuard';

function safeExternalLabel(input: unknown, maxLen: number): string | null {
  const cleaned = sanitizeDisplayString(input, maxLen);
  if (!cleaned) return null;
  return findForbiddenCopyTerms(cleaned).length === 0 ? cleaned : null;
}
import type {
  AuthorityCheck,
  NormalizedCoingeckoOmensData,
  OmenCard,
  OmenSeverity,
  OmensAuthorities,
  OmensResponse,
  SolanaMintInspection,
} from './types';

export function formatInt(n: number): string {
  const rounded = Math.round(n);
  const sign = rounded < 0 ? '-' : '';
  const digits = Math.abs(rounded).toString();
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0';
  if (amount >= 1_000_000_000) return `$${(amount / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (amount >= 10_000) return `$${(amount / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  if (amount >= 1) return `$${formatInt(amount)}`;
  return '< $1';
}

export function formatPct(pct: number): string {
  if (!Number.isFinite(pct) || pct <= 0) return '0%';
  if (pct < 0.1) return '< 0.1%';
  if (pct >= 99.95) return '100%';
  return `${pct.toFixed(1).replace(/\.0$/, '')}%`;
}

export function formatAgeDays(ageDays: number): string {
  if (!Number.isFinite(ageDays) || ageDays < 0) return 'unknown age';
  const hours = ageDays * 24;
  if (hours < 1) return '< 1 hour';
  if (hours < 48) {
    const h = Math.round(hours);
    return h === 1 ? '1 hour' : `${h} hours`;
  }
  const days = Math.round(ageDays);
  if (days < 60) {
    return days === 1 ? '1 day' : `${days} days`;
  }
  const months = Math.round(days / 30);
  if (months < 24) {
    return months === 1 ? '1 month' : `${months} months`;
  }
  const years = Math.round(days / 365);
  return years === 1 ? '1 year' : `${years} years`;
}

/**
 * Resolves token authorities following Architecture A3 order:
 * keyed Solana RPC `getAccountInfo` -> CoinGecko `/info` -> `unknown` (never assumed safe).
 */
export function resolveAuthorities(
  rpc: SolanaMintInspection,
  cg?: NormalizedCoingeckoOmensData,
): OmensAuthorities {
  if (rpc.status === 'ok') {
    return {
      status: 'ok',
      mintAuthority: rpc.mintAuthority,
      freezeAuthority: rpc.freezeAuthority,
      source: 'solana-rpc',
      mint: { value: rpc.mintAuthority, status: 'ok', source: 'solana-rpc' },
      freeze: { value: rpc.freezeAuthority, status: 'ok', source: 'solana-rpc' },
    };
  }

  if (rpc.status === 'not_found' || rpc.status === 'not_a_mint') {
    return {
      status: 'unknown',
      mintAuthority: null,
      freezeAuthority: null,
      source: 'unknown',
      mint: { value: null, status: 'unknown', source: 'unknown' },
      freeze: { value: null, status: 'unknown', source: 'unknown' },
    };
  }

  const cgMint = cg?.cgMintAuthority ?? { status: 'unknown', value: null };
  const cgFreeze = cg?.cgFreezeAuthority ?? { status: 'unknown', value: null };
  const anyKnown = cgMint.status === 'ok' || cgFreeze.status === 'ok';
  const bothKnown = cgMint.status === 'ok' && cgFreeze.status === 'ok';

  const mintCheck: AuthorityCheck = {
    value: cgMint.value,
    status: cgMint.status,
    source: cgMint.status === 'ok' ? 'coingecko' : 'unknown',
  };
  const freezeCheck: AuthorityCheck = {
    value: cgFreeze.value,
    status: cgFreeze.status,
    source: cgFreeze.status === 'ok' ? 'coingecko' : 'unknown',
  };

  return {
    status: bothKnown ? 'ok' : 'unknown',
    mintAuthority: cgMint.value,
    freezeAuthority: cgFreeze.value,
    source: anyKnown ? 'coingecko' : 'unknown',
    mint: mintCheck,
    freeze: freezeCheck,
  };
}

/**
 * Card 1: Authorities (deterministic Solana RPC `getAccountInfo`, with CoinGecko `/info` fallback).
 */
export function scoreAuthoritiesCard(
  rpc: SolanaMintInspection,
  cg?: NormalizedCoingeckoOmensData,
): OmenCard {
  if (rpc.status === 'rpc_error') {
    const auth = resolveAuthorities(rpc, cg);
    if (auth.source === 'unknown') {
      return {
        id: 'authorities',
        title: 'Authorities',
        severity: 'caution',
        headline: 'Authorities could not be checked right now',
        details: [
          'Live Solana RPC and Coingecko fallback could not verify authorities.',
          'Do not assume mint or freeze authorities are revoked until verified.',
        ],
        source: 'unknown',
      };
    }

    const mintStatus = auth.mint?.status ?? auth.status;
    const freezeStatus = auth.freeze?.status ?? auth.status;
    const mintActive = mintStatus === 'ok' && auth.mintAuthority !== null;
    const freezeActive = freezeStatus === 'ok' && auth.freezeAuthority !== null;
    const mintUnknown = mintStatus === 'unknown';
    const freezeUnknown = freezeStatus === 'unknown';

    let severity: OmenSeverity = 'clear';
    if (mintActive || freezeActive) {
      severity = 'warning';
    } else if (mintUnknown || freezeUnknown) {
      severity = 'caution';
    }

    let headline: string;
    if (mintActive && freezeActive) {
      headline = 'Mint and freeze authorities are active';
    } else if (mintActive) {
      headline = 'Mint authority is still active';
    } else if (freezeActive) {
      headline = 'Freeze authority is still active';
    } else if (mintUnknown || freezeUnknown) {
      headline = 'Authorities are only partially verified';
    } else {
      headline = 'Mint and freeze authorities are reported revoked';
    }

    const details: string[] = [
      mintUnknown
        ? 'Mint authority: could not be verified (do not assume revoked).'
        : mintActive
          ? auth.mintAuthority === 'active'
            ? 'Mint authority: active (additional tokens can be minted).'
            : `Mint authority: ${shortenAddress(auth.mintAuthority!)} (additional tokens can be minted).`
          : 'Mint authority: reported revoked (fixed supply).',
      freezeUnknown
        ? 'Freeze authority: could not be verified (do not assume revoked).'
        : freezeActive
          ? auth.freezeAuthority === 'active'
            ? 'Freeze authority: active (holdings of this token can be frozen).'
            : `Freeze authority: ${shortenAddress(auth.freezeAuthority!)} (holdings of this token can be frozen).`
          : 'Freeze authority: reported revoked (holdings of this token cannot be frozen).',
      'Fallback from Coingecko token info while live Solana RPC was unavailable.',
    ];

    return {
      id: 'authorities',
      title: 'Authorities',
      severity,
      headline,
      details,
      source: 'coingecko',
    };
  }

  if (rpc.status === 'not_found') {
    return {
      id: 'authorities',
      title: 'Authorities',
      severity: 'warning',
      headline: 'Token mint was not found on Solana',
      details: [`No account exists at this address on ${rpc.cluster}.`],
      source: 'solana-rpc',
    };
  }

  if (rpc.status === 'not_a_mint') {
    return {
      id: 'authorities',
      title: 'Authorities',
      severity: 'warning',
      headline: 'Address is not an SPL token mint',
      details: [
        rpc.owner
          ? `Account belongs to program ${shortenAddress(rpc.owner)}.`
          : 'Account is not owned by the SPL Token or Token-2022 program.',
      ],
      source: 'solana-rpc',
    };
  }

  const mintActive = rpc.mintAuthority !== null;
  const freezeActive = rpc.freezeAuthority !== null;
  const ext = rpc.extensions;
  const hasPermDelegate = ext.permanentDelegate !== null;
  const hasFrozenDefault = ext.defaultAccountState === 'frozen';
  const hasTransferFee = ext.transferFeeBps !== null && ext.transferFeeBps > 0;
  const hasTransferHook = ext.transferHookProgram !== null;
  const hasCloseAuth = ext.mintCloseAuthority !== null;

  let severity: OmenSeverity = 'clear';
  if (mintActive || freezeActive || hasPermDelegate || hasFrozenDefault) {
    severity = 'warning';
  } else if (hasTransferFee || hasTransferHook || hasCloseAuth) {
    severity = 'caution';
  }

  let headline: string;
  if (mintActive && freezeActive) {
    headline = 'Mint and freeze authorities are active';
  } else if (mintActive) {
    headline = 'Mint authority is still active';
  } else if (freezeActive) {
    headline = 'Freeze authority is still active';
  } else if (hasPermDelegate) {
    headline = 'Mint & freeze revoked, but a permanent delegate is set';
  } else if (hasFrozenDefault) {
    headline = 'Mint & freeze revoked, but new token accounts start frozen';
  } else if (hasTransferFee || hasTransferHook || hasCloseAuth) {
    headline = 'Mint & freeze revoked, with Token-2022 transfer rules';
  } else {
    headline = 'Mint and freeze authorities are revoked';
  }

  const details: string[] = [
    rpc.mintAuthority
      ? `Mint authority: ${shortenAddress(rpc.mintAuthority)} (additional tokens can be minted).`
      : 'Mint authority: revoked (fixed supply on-chain).',
    rpc.freezeAuthority
      ? `Freeze authority: ${shortenAddress(rpc.freezeAuthority)} (holdings of this token can be frozen).`
      : 'Freeze authority: revoked (holdings of this token cannot be frozen).',
  ];

  if (hasPermDelegate && ext.permanentDelegate) {
    details.push(`Token-2022 permanent delegate is active (${shortenAddress(ext.permanentDelegate)}).`);
  }
  if (hasFrozenDefault) {
    details.push('Token-2022 default account state is frozen.');
  }
  if (hasTransferFee && ext.transferFeeBps !== null) {
    const pct = (ext.transferFeeBps / 100).toFixed(2).replace(/\.?0+$/, '');
    details.push(`Token-2022 transfer fee is set to ${pct}% (${ext.transferFeeBps} bps).`);
  }
  if (hasTransferHook && ext.transferHookProgram) {
    details.push(`Token-2022 transfer hook program is active (${shortenAddress(ext.transferHookProgram)}).`);
  }
  if (hasCloseAuth && ext.mintCloseAuthority) {
    details.push(`Token-2022 mint close authority is active (${shortenAddress(ext.mintCloseAuthority)}).`);
  }
  if (
    rpc.program === 'spl-token-2022' &&
    !hasPermDelegate &&
    !hasFrozenDefault &&
    !hasTransferFee &&
    !hasTransferHook &&
    !hasCloseAuth
  ) {
    details.push('Token program: SPL Token-2022 (no risky extensions detected).');
  }

  return {
    id: 'authorities',
    title: 'Authorities',
    severity,
    headline,
    details,
    source: 'solana-rpc',
  };
}

/**
 * Card 2: Holders & Supply (CoinGecko Onchain token info + top_holders).
 */
export function scoreHoldersCard(cg: NormalizedCoingeckoOmensData): OmenCard {
  const hasAnyMetric =
    cg.top10Pct !== null ||
    cg.holderCount !== null ||
    cg.topHolders.length > 0 ||
    cg.devHoldingPct !== null;

  if (!hasAnyMetric) {
    return {
      id: 'holders',
      title: 'Holders & Supply',
      severity: 'caution',
      headline: 'Holder distribution data is not yet indexed',
      details: [
        'Coingecko has not indexed holder distribution for this token yet.',
        'Review pool depth and authorities carefully before interacting.',
      ],
      source: 'coingecko',
    };
  }

  const top1NonPool = cg.topHolders.find((h) => !h.isPoolOrProgram && h.percentage !== null) ?? null;
  const top1Overall = cg.topHolders.find((h) => h.percentage !== null) ?? null;
  const top1NonPoolPct = top1NonPool?.percentage ?? null;
  const top10Pct = cg.top10Pct;
  const devPct = cg.devHoldingPct;
  const holderCount = cg.holderCount;

  let severity: OmenSeverity = 'clear';
  if (
    (top10Pct !== null && top10Pct >= 50) ||
    (top1NonPoolPct !== null && top1NonPoolPct >= 20) ||
    (devPct !== null && devPct >= 15) ||
    (holderCount !== null && holderCount < 50)
  ) {
    severity = 'warning';
  } else if (
    (top10Pct !== null && top10Pct >= 30) ||
    (top1NonPoolPct !== null && top1NonPoolPct >= 10) ||
    (devPct !== null && devPct >= 5) ||
    (holderCount !== null && holderCount < 250) ||
    top10Pct === null
  ) {
    severity = 'caution';
  }

  let headline: string;
  if (severity === 'warning') {
    if (top1NonPoolPct !== null && top1NonPoolPct >= 20) {
      headline = `Largest non-pool wallet holds ${formatPct(top1NonPoolPct)} of supply`;
    } else if (top10Pct !== null && top10Pct >= 50) {
      headline = `Top 10 holders control ${formatPct(top10Pct)} of supply`;
    } else if (devPct !== null && devPct >= 15) {
      headline = `Creator wallet holds ${formatPct(devPct)} of supply`;
    } else {
      headline = `Very few indexed holders (${formatInt(holderCount ?? 0)})`;
    }
  } else if (severity === 'caution') {
    if (top10Pct !== null) {
      headline = `Top 10 holders own ${formatPct(top10Pct)} of supply`;
    } else if (holderCount !== null) {
      headline = `${formatInt(holderCount)} holders indexed (top-10 share unindexed)`;
    } else {
      headline = 'Partial holder metrics available';
    }
  } else {
    headline =
      holderCount !== null
        ? `Top 10 holders own ${formatPct(top10Pct!)} across ${formatInt(holderCount)} holders`
        : `Top 10 holders own ${formatPct(top10Pct!)} of supply`;
  }

  const details: string[] = [];
  if (top10Pct !== null) {
    details.push(`Top 10 wallets hold ${formatPct(top10Pct)} of total supply.`);
  }
  if (holderCount !== null) {
    details.push(`Total holders tracked: ${formatInt(holderCount)}.`);
  }
  if (top1NonPool && top1NonPool.percentage !== null) {
    details.push(
      `Largest non-pool holder (#${top1NonPool.rank}): ${formatPct(top1NonPool.percentage)} (${shortenAddress(top1NonPool.address)}).`,
    );
  } else if (top1Overall && top1Overall.percentage !== null) {
    const cleanLabel = safeExternalLabel(top1Overall.label, 32);
    const labelSuffix = cleanLabel ? `, ${cleanLabel}` : '';
    details.push(`Top ranked holder (#${top1Overall.rank}${labelSuffix}): ${formatPct(top1Overall.percentage)}.`);
  }
  if (devPct !== null) {
    details.push(`Developer holding share: ${formatPct(devPct)}.`);
  }
  if (details.length === 0) {
    details.push('Holder breakdown is partially available from Coingecko.');
  }

  return {
    id: 'holders',
    title: 'Holders & Supply',
    severity,
    headline,
    details,
    source: 'coingecko',
  };
}

/**
 * Card 3: Pools & Activity (CoinGecko Onchain pools, trades, and GT Score).
 */
export function scoreMarketHealthCard(cg: NormalizedCoingeckoOmensData, nowMs: number): OmenCard {
  const primaryPool = cg.pools[0] ?? null;

  if (!primaryPool) {
    return {
      id: 'market_health',
      title: 'Pools & Activity',
      severity: 'warning',
      headline: cg.isHoneypot
        ? 'Coingecko flags honeypot transfer risk'
        : 'No active Solana liquidity pools found',
      details: cg.isHoneypot
        ? [
            'Coingecko on-chain security flags possible honeypot transfer restrictions.',
            'No active Solana liquidity pools were returned.',
          ]
        : [
            'No tracked DEX pools were returned by Coingecko for this mint.',
            'Without indexed pool liquidity, swaps may fail or settle poorly.',
          ],
      source: 'coingecko',
    };
  }

  const liquidityValues = cg.pools
    .map((p) => p.liquidityUsd)
    .filter((v): v is number => v !== null);
  const totalLiquidityUsd =
    liquidityValues.length > 0 ? liquidityValues.reduce((sum, v) => sum + v, 0) : null;

  const createdMs = primaryPool.createdAtIso ? Date.parse(primaryPool.createdAtIso) : NaN;
  const poolAgeDays = Number.isFinite(createdMs) ? Math.max(0, (nowMs - createdMs) / 86_400_000) : null;

  const usingFallbackTrades =
    primaryPool.buys24h === null &&
    primaryPool.sells24h === null &&
    (cg.fallbackTradeBuys !== null || cg.fallbackTradeSells !== null);
  const buys = primaryPool.buys24h ?? cg.fallbackTradeBuys;
  const sells = primaryPool.sells24h ?? cg.fallbackTradeSells;
  const totalTx = buys !== null && sells !== null ? buys + sells : null;
  const buySharePct = totalTx !== null && totalTx > 0 && buys !== null ? (buys / totalTx) * 100 : null;

  let severity: OmenSeverity = 'clear';
  if (
    cg.isHoneypot ||
    (totalLiquidityUsd !== null && totalLiquidityUsd < 10_000) ||
    (poolAgeDays !== null && poolAgeDays < 1) ||
    (cg.gtScore !== null && cg.gtScore < 40) ||
    (totalTx !== null && totalTx >= 20 && buySharePct !== null && buySharePct <= 25)
  ) {
    severity = 'warning';
  } else if (
    (totalLiquidityUsd !== null && totalLiquidityUsd < 50_000) ||
    (poolAgeDays !== null && poolAgeDays < 7) ||
    (cg.gtScore !== null && cg.gtScore < 65) ||
    (totalTx !== null && totalTx < 10) ||
    (totalTx !== null && totalTx >= 20 && buySharePct !== null && buySharePct < 40) ||
    totalLiquidityUsd === null
  ) {
    severity = 'caution';
  }

  let headline: string;
  if (cg.isHoneypot) {
    headline = 'Coingecko flags honeypot transfer risk';
  } else if (severity === 'warning') {
    if (totalLiquidityUsd !== null && totalLiquidityUsd < 10_000) {
      headline = `Very shallow pool liquidity (${formatUsd(totalLiquidityUsd)})`;
    } else if (poolAgeDays !== null && poolAgeDays < 1) {
      headline = `Newly created pool (${formatAgeDays(poolAgeDays)} old)`;
    } else if (totalTx !== null && totalTx >= 20 && buySharePct !== null && buySharePct <= 25) {
      headline = `Heavy 24h sell pressure (${Math.round(100 - buySharePct)}% sells)`;
    } else {
      headline = `Low Coingecko market health score (${Math.round(cg.gtScore ?? 0)}/100)`;
    }
  } else if (severity === 'caution') {
    if (totalLiquidityUsd !== null) {
      headline = `Pool liquidity is ${formatUsd(totalLiquidityUsd)}${poolAgeDays !== null ? ` · ${formatAgeDays(poolAgeDays)} old` : ''}`;
    } else {
      headline = 'Pool liquidity metrics are partially indexed';
    }
  } else {
    headline = `${formatUsd(totalLiquidityUsd!)} pool liquidity${poolAgeDays !== null ? ` · ${formatAgeDays(poolAgeDays)} old` : ''}`;
  }

  const details: string[] = [];
  if (totalLiquidityUsd !== null) {
    const cleanPoolName = safeExternalLabel(primaryPool.name, 36);
    const poolLabel = cleanPoolName ? ` (primary: ${cleanPoolName})` : '';
    const plural = cg.pools.length === 1 ? 'pool' : 'pools';
    details.push(`Combined pool liquidity: ${formatUsd(totalLiquidityUsd)} across ${cg.pools.length} ${plural}${poolLabel}.`);
  }
  if (poolAgeDays !== null) {
    details.push(`Primary pool age: ${formatAgeDays(poolAgeDays)}.`);
  }
  if (primaryPool.volume24hUsd !== null) {
    details.push(`24h trading volume: ${formatUsd(primaryPool.volume24hUsd)}.`);
  }
  if (buys !== null && sells !== null && totalTx !== null && totalTx > 0) {
    const buyPctRounded = Math.round((buys / totalTx) * 100);
    if (usingFallbackTrades) {
      details.push(`Recent sampled trades: ${formatInt(buys)} buys vs ${formatInt(sells)} sells (${buyPctRounded}% buys).`);
    } else {
      details.push(`24h activity: ${formatInt(buys)} buys vs ${formatInt(sells)} sells (${buyPctRounded}% buys).`);
    }
  }
  if (cg.gtScore !== null) {
    details.push(`GeckoTerminal score: ${Math.round(cg.gtScore)}/100.`);
  }
  if (details.length === 0) {
    details.push('Primary pool exists, though detailed volume and depth metrics are still updating.');
  }

  return {
    id: 'market_health',
    title: 'Pools & Activity',
    severity,
    headline,
    details,
    source: 'coingecko',
  };
}

/**
 * Builds the canonical `OmensResponse` combining Solana RPC authorities and CoinGecko data.
 */
export function buildOmensResponse(input: {
  mint: string;
  rpc: SolanaMintInspection;
  cg: NormalizedCoingeckoOmensData;
  nowMs?: number;
}): OmensResponse {
  const nowMs = input.nowMs ?? Date.now();
  const updatedAtMs =
    input.cg.oldestFetchedAtMs !== null && Number.isFinite(input.cg.oldestFetchedAtMs)
      ? Math.min(nowMs, input.cg.oldestFetchedAtMs)
      : nowMs;
  const extName = input.rpc.status === 'ok' ? input.rpc.extensions.metadataName : null;
  const extSymbol = input.rpc.status === 'ok' ? input.rpc.extensions.metadataSymbol : null;

  return {
    mint: input.mint,
    symbol: sanitizeDisplayString(input.cg.symbol ?? extSymbol, 24),
    name: sanitizeDisplayString(input.cg.name ?? extName, 64),
    authorities: resolveAuthorities(input.rpc, input.cg),
    cards: [
      scoreAuthoritiesCard(input.rpc, input.cg),
      scoreHoldersCard(input.cg),
      scoreMarketHealthCard(input.cg, nowMs),
    ],
    attribution: {
      label: 'Data by Coingecko API',
      updatedAtIso: new Date(updatedAtMs).toISOString(),
    },
  };
}
