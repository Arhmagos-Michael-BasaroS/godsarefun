/**
 * Hero discovery display filter enforcing Sacred Exclusion (world-faith names,
 * religious titles/institutions) and living public-figure / celebrity exclusion
 * on token lists surfaced in Hero feeds.
 */

export interface DiscoverableTokenFields {
  mint?: string | null;
  symbol?: string | null;
  name?: string | null;
  poolName?: string | null;
}

export interface QuietTokenEntry {
  mint?: string;
  symbol?: string;
  reason: string;
  until: string;
}

/**
 * Freeze v1.15 Guard #4 quiet list: tokens named after active memorial subjects are kept
 * out of Live Token Shrines and Stormy skies until their review date passes.
 */
export const QUIET_TOKENS: readonly QuietTokenEntry[] = [
  {
    symbol: 'PUNCH',
    reason: 'Event memorial subject (Punch, 11 Dec 2026) — kept off regular token rows per Freeze v1.15 Guard #4',
    until: '2027-01-20',
  },
];

const EXACT_EXCLUDED_TICKERS = new Set([
  'JESUS',
  'CHRIST',
  'ALLAH',
  'GOD',
  'GODS',
  'BUDDHA',
  'SHIVA',
  'KRISHNA',
  'TRUMP',
  'MELANIA',
  'ELON',
  'MUSK',
  'VITALIK',
  'YE',
  'CZ',
  'BIDEN',
  'OBAMA',
  'PUTIN',
  'POPE',
  'SATAN',
]);

const EXCLUDED_WORDS = [
  'jesus',
  'christ',
  'yeshua',
  'messiah',
  'allah',
  'muhammad',
  'mohammed',
  'mohammad',
  'quran',
  'koran',
  'buddha',
  'siddhartha',
  'shiva',
  'vishnu',
  'krishna',
  'rama',
  'ganesh',
  'ganesha',
  'brahma',
  'hanuman',
  'kali',
  'durga',
  'lakshmi',
  'yahweh',
  'jehovah',
  'torah',
  'bible',
  'gospel',
  'moses',
  'abraham',
  'pope',
  'vatican',
  'mecca',
  'church',
  'mosque',
  'synagogue',
  'god',
  'gods',
  'satan',
  'lucifer',
  'devil',
  'antichrist',
  'trump',
  'melania',
  'barron',
  'biden',
  'obama',
  'putin',
  'zelensky',
  'zelenskyy',
  'elon',
  'musk',
  'bezos',
  'zuckerberg',
  'vitalik',
  'buterin',
  'anatoly',
  'toly',
  'kanye',
  'drake',
  'kendrick',
  'tate',
  'mrbeast',
  'pewdiepie',
  'kardashian',
  'snoop',
  'eminem',
  'messi',
  'ronaldo',
  'lebron',
  'oprah',
  'epstein',
  'hitler',
  'stalin',
] as const;

const EXCLUDED_PHRASES = [
  'virgin mary',
  'dalai lama',
  'guru nanak',
  'ahura mazda',
  'taylor swift',
  'andrew tate',
  'kim kardashian',
  'donald trump',
  'elon musk',
  'holy spirit',
  'mother mary',
] as const;

const EXCLUDED_COMPOUNDS = [
  'jesus',
  'christ',
  'allah',
  'muhammad',
  'mohammed',
  'buddha',
  'yahweh',
  'jehovah',
  'krishna',
  'ganesha',
  'trump',
  'melania',
  'putin',
  'zelensky',
  'vitalik',
  'buterin',
  'kardashian',
  'epstein',
  'hitler',
  'stalin',
  'antichrist',
  'lucifer',
] as const;

const EXCLUDED_WORD_RE = new RegExp(`\\b(?:${EXCLUDED_WORDS.join('|')})\\b`, 'i');

function hasExcludedContent(raw: string): boolean {
  const spaced = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!spaced) return false;

  if (EXCLUDED_WORD_RE.test(spaced)) {
    return true;
  }

  for (const phrase of EXCLUDED_PHRASES) {
    if (spaced.includes(phrase)) {
      return true;
    }
  }

  const compact = spaced.replace(/\s+/g, '');
  for (const compound of EXCLUDED_COMPOUNDS) {
    if (compact.includes(compound)) {
      return true;
    }
  }

  return false;
}

function normalizeTicker(raw: string | null | undefined): string {
  return (raw ?? '')
    .trim()
    .replace(/^\$+/, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function isQuietListedToken(
  entry: DiscoverableTokenFields,
  nowIso: string = new Date().toISOString().slice(0, 10)
): boolean {
  const today = nowIso.slice(0, 10);
  const mint = (entry.mint ?? '').trim();
  const tickerUpper = normalizeTicker(entry.symbol);

  return QUIET_TOKENS.some((q) => {
    if (today >= q.until) return false;
    if (q.mint && mint && q.mint === mint) return true;
    if (q.symbol && tickerUpper && q.symbol.toUpperCase() === tickerUpper) return true;
    return false;
  });
}

export function isExcludedFromHeroDiscovery(entry: DiscoverableTokenFields): boolean {
  if (isQuietListedToken(entry)) {
    return true;
  }

  const tickerUpper = normalizeTicker(entry.symbol);

  if (tickerUpper && EXACT_EXCLUDED_TICKERS.has(tickerUpper)) {
    return true;
  }

  for (const field of [entry.symbol, entry.name, entry.poolName]) {
    if (typeof field === 'string' && field.trim() && hasExcludedContent(field)) {
      return true;
    }
  }

  return false;
}

export function filterDiscoverableShrines<T extends DiscoverableTokenFields>(
  items: readonly T[]
): T[] {
  return items.filter((item) => !isExcludedFromHeroDiscovery(item));
}
