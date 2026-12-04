import { useEffect, useState } from 'react';
import type { WorkerMeta } from '../types/api';

interface AttributionBadgeProps {
  meta?: WorkerMeta | null;
  updatedAtIso?: string | null;
  pendingText?: string;
}

function formatAgeLabel(seconds: number): string {
  if (seconds < 60) return `${seconds}s ago`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  return `${hours}h ago`;
}

/**
 * Displays mandatory Coingecko attribution alongside live freshness age.
 */
export function AttributionBadge({
  meta,
  updatedAtIso,
  pendingText = 'Data by Coingecko API · syncing',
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
    return <span className="attribution-badge">{pendingText}</span>;
  }

  const parsedMs = Date.parse(timestampIso);
  const ageSeconds = Number.isFinite(parsedMs)
    ? Math.max(0, Math.floor((nowMs - parsedMs) / 1000))
    : Math.max(0, Math.floor(meta?.age_s ?? 0));

  const staleTag = meta?.cache === 'stale' ? ' (cached)' : '';

  return (
    <span className="attribution-badge">
      Data by Coingecko API · updated {formatAgeLabel(ageSeconds)}
      {staleTag}
    </span>
  );
}
