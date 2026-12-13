import { useId } from 'react';

/**
 * The godsare.fun mark (Arhmagos's Nano Banana design, 13 Dec 2026, redrawn as a vector): a moon gate with a flame
 * inside. Secular by design: no gate of any faith.
 */
export function BrandMark({ size = 28, title }: { size?: number; title?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg
      width={size}
      height={size}
      viewBox="7 7 50 50"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
    >
      <defs>
        <linearGradient id={`ring-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffecb3" />
          <stop offset="0.5" stopColor="#ffc77a" />
          <stop offset="1" stopColor="#ff9a3c" />
        </linearGradient>
        <linearGradient id={`flame-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffdc96" />
          <stop offset="0.55" stopColor="#ffa64a" />
          <stop offset="1" stopColor="#f7821f" />
        </linearGradient>
        <linearGradient id={`heart-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fffdf4" />
          <stop offset="1" stopColor="#ffe7a6" />
        </linearGradient>
      </defs>
      <g transform="scale(1.06)">
        <circle cx="30.2" cy="30.2" r="21.1" fill="none" stroke={`url(#ring-${id})`} strokeWidth={size <= 20 ? 4 : 3.16} />
        <g transform="translate(-0.35 -0.75)">
          <path d="M29.4 18.1C30.2 24.5 26.2 28.2 23.9 31.4C22.8 33 22.6 34.4 22.6 35.4A7.6 7.6 0 0 0 37.8 35.4C37.8 29.8 34 23.6 29.4 18.1Z" fill={`url(#flame-${id})`} />
          <path d="M29.7 28.3C30.3 32 28 34.5 26.6 36.4C26.1 37.1 26 37.9 26 38.4A4.15 4.15 0 0 0 34.3 38.4C34.3 35 32.4 31.5 29.7 28.3Z" fill={`url(#heart-${id})`} />
        </g>
      </g>
    </svg>
  );
}
