import { explainCardSky, formatChange24h } from '../lib/workerApi';

/** A Token Shrine card's sky pill that explains itself: hover shows the words, screen readers hear them once. */
export function CardSkyPill({
  label,
  className,
  change24hPct,
}: {
  label: string;
  className: string;
  change24hPct: number | null;
}) {
  const words = explainCardSky(label, change24hPct);
  return (
    <span className={`pill ${className}`} title={words}>
      <span aria-hidden="true">{label}</span>
      <span className="sr-only">{words}</span>
    </span>
  );
}

/** "24h: ▲ +7.2%": the number that sets a card's sky, with the arrow and the sign (never colour alone). */
export function Change24hMetric({ change24hPct }: { change24hPct: number | null }) {
  const text = formatChange24h(change24hPct);
  const direction = text.startsWith('▲') ? 'up' : text.startsWith('▼') ? 'down' : 'flat';
  return <span className={`shrine-metrics__change shrine-metrics__change--${direction}`}>24h: {text}</span>;
}
