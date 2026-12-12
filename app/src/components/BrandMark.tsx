import { useId } from 'react';

/** The godsare.fun mark: a moon gate with a flame inside. Secular by design (no gate of any faith). */
export function BrandMark({ size = 28, title }: { size?: number; title?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
    >
      <defs>
        <linearGradient id={`ring-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe6a8" />
          <stop offset="0.55" stopColor="#f0c475" />
          <stop offset="1" stopColor="#ff9f43" />
        </linearGradient>
        <linearGradient id={`flame-${id}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ff7a1a" />
          <stop offset="0.6" stopColor="#ffb547" />
          <stop offset="1" stopColor="#fff1c7" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="25" fill="none" stroke={`url(#ring-${id})`} strokeWidth="6" />
      <path d="M32 15c6 8.5 11 14.2 11 21.6a11 11 0 0 1-22 0C21 29.2 26 23.5 32 15Z" fill={`url(#flame-${id})`} />
      <path d="M32 29c2.6 3.6 4.6 6.1 4.6 9.1a4.6 4.6 0 0 1-9.2 0c0-3 2-5.5 4.6-9.1Z" fill="#fff6dd" />
    </svg>
  );
}
