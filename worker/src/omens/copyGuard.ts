/**
 * Freeze v1.10 public copy compliance guard & display-string sanitizer.
 *
 * Enforces that no user-facing Omen text contains yield, return, price-speculation,
 * volatility, or internal-only terminology.
 */

import type { OmensResponse } from './types';

export interface ForbiddenCopyRule {
  name: string;
  pattern: RegExp;
}

export const FORBIDDEN_COPY_RULES: readonly ForbiddenCopyRule[] = [
  { name: 'yield', pattern: /\byields?\b/i },
  { name: 'returns', pattern: /\breturns?\b/i },
  { name: 'rises', pattern: /\b(rises?|rising)\b/i },
  { name: 'price', pattern: /\bpric(?:e|es|ed|ing)\b/i },
  { name: 'per_month_dollars', pattern: /\$\s*[\d,.]*\s*\/\s*(mo|month)\b/i },
  { name: 'volatility', pattern: /\bvolatil(e|ity)\b/i },
  { name: 'nnost', pattern: /\bNNOST\b/i },
  { name: 'world_faiths_locked', pattern: /world\s+faiths\s*\(locked\)/i },
  { name: 'yield_acronyms', pattern: /\b(apy|apr|roi)\b/i },
  { name: 'financial_advice', pattern: /\b(guaranteed|financial\s+advice)\b/i },
];

/**
 * Returns the rule names of any forbidden copy terms found in `text`.
 */
export function findForbiddenCopyTerms(text: string): string[] {
  const matches: string[] = [];
  for (const rule of FORBIDDEN_COPY_RULES) {
    if (rule.pattern.test(text)) {
      matches.push(rule.name);
    }
  }
  return matches;
}

/**
 * Asserts that all user-facing copy in an `OmensResponse` complies with Freeze v1.10 rules.
 */
export function assertPublicCopySafe(response: OmensResponse): void {
  const violations: string[] = [];

  const check = (location: string, value: string) => {
    const found = findForbiddenCopyTerms(value);
    if (found.length > 0) {
      violations.push(`${location}: [${found.join(', ')}] in "${value}"`);
    }
  };

  for (const card of response.cards) {
    check(`cards.${card.id}.title`, card.title);
    check(`cards.${card.id}.headline`, card.headline);
    card.details.forEach((detail, idx) => {
      check(`cards.${card.id}.details[${idx}]`, detail);
    });
  }
  check('attribution.label', response.attribution.label);

  if (violations.length > 0) {
    throw new Error(`Public copy compliance violation(s): ${violations.join('; ')}`);
  }
}

/**
 * Strips control characters, collapses whitespace, and bounds display text length.
 */
export function sanitizeDisplayString(input: unknown, maxLen = 64): string | null {
  if (typeof input !== 'string') return null;
  const cleaned = input
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length === 0) return null;
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 1)}…` : cleaned;
}
