import { useEffect, useState } from 'react';
import { COINGECKO_ATTRIBUTION_URL } from '../config/solana';
import type { WorkerMeta } from '../types/api';

interface AttributionBadgeProps {
  meta?: WorkerMeta | null;
  updatedAtIso?: string | null;
  /** What follows the credit before the data has arrived (e.g. "live sky", "SOL/USD"). */
  pendingDetail?: string;
}

/** The credit itself: the guide's words, linked to Coingecko's API page. */
export function CoingeckoCredit() {
  return (
    <a href={COINGECKO_ATTRIBUTION_URL} target="_blank" rel="noopener noreferrer">
      Powered by Coingecko API
    </a>
  );
}

function formatAgeLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}s ago`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  return `${hours}h ago`;
}

/**
 * The mandatory Coingecko attribution (a link, per the guide) with the data's live freshness age.
 */
export function AttributionBadge({
  meta,
  updatedAtIso,
  pendingDetail = 'syncing',
}: AttributionBadgeProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const timestampIso = meta?.fetched_at ?? updatedAtIso ?? null;

  useEffect(() => {
    if (!timestampIso) return undefined;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 5000);
    return () => window.clearInterval(timer);
  }, [timestampIso]);

  if (!timestampIso) {
    return (
      <span className="attribution-badge">
        <CoingeckoCredit /> · {pendingDetail}
      </span>
    );
  }

  const parsedMs = Date.parse(timestampIso);
  const ageSeconds = Number.isFinite(parsedMs)
    ? Math.max(0, Math.floor((nowMs - parsedMs) / 1000))
    : Math.max(0, Math.floor(meta?.age_s ?? 0));

  const staleTag = meta?.cache === 'stale' ? ' (cached)' : '';

  return (
    <span className="attribution-badge">
      <CoingeckoCredit /> · updated {formatAgeLabel(ageSeconds)}
      {staleTag}
    </span>
  );
}
