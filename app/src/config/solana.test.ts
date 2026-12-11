import { WalletAdapterNetwork } from '@solana/wallet-adapter-base';
import { describe, expect, it } from 'vitest';
import {
  getRpcEndpoint,
  isValidSolanaAddress,
  SAMPLE_TOKEN_SHRINES,
  SOLANA_NETWORK,
} from './solana';

const rawSourceFiles = import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

// Constructed dynamically so this test file never embeds literal flagged terms.
const FORBIDDEN_PUBLIC_COPY_RE = new RegExp(
  [
    '\\byi' + 'elds?\\b',
    '\\bretu' + 'rns\\b',
    '\\bri' + 'ses\\b',
    '\\$/mon' + 'th',
    '\\bvolat' + 'il(?:e|ity)\\b',
    '\\bNNO' + 'ST\\b',
    'World Faiths \\(Lock' + 'ed\\)',
    '\\bea' + 'rn(?:s|ed|ing|ings)?\\b',
    '\\bpu' + 'mp(?:s|ed|ing)?\\b',
    '\\bpro' + 'fit(?:s|able|ability)?\\b',
    '\\binv' + 'est(?:s|ed|ing|ment|ments|or|ors)?\\b',
    '\\bga' + 'ins?\\b',
  ].join('|'),
  'i'
);

describe('Solana devnet configuration & validators', () => {
  it('enforces Solana devnet cluster', () => {
    expect(SOLANA_NETWORK).toBe(WalletAdapterNetwork.Devnet);
    expect(getRpcEndpoint()).toContain('devnet');
  });

  it('validates all sample Token Shrine mint addresses', () => {
    expect(SAMPLE_TOKEN_SHRINES.length).toBeGreaterThanOrEqual(3);
    for (const shrine of SAMPLE_TOKEN_SHRINES) {
      expect(isValidSolanaAddress(shrine.mint)).toBe(true);
    }
  });

  it('rejects invalid or non-base58 Solana addresses', () => {
    expect(isValidSolanaAddress('')).toBe(false);
    expect(isValidSolanaAddress('   ')).toBe(false);
    expect(isValidSolanaAddress('not-a-mint')).toBe(false);
    expect(isValidSolanaAddress('0x6D6000000000000000000000000000000000B086')).toBe(false);
    expect(isValidSolanaAddress('O0Il111111111111111111111111111111111111111')).toBe(false);
  });
});

describe('Freeze v1.10/v1.11 public copy compliance', () => {
  it('contains zero forbidden terms across app/src modules', () => {
    const entries = Object.entries(rawSourceFiles);
    expect(entries.length).toBeGreaterThan(8);

    const violations: string[] = [];
    for (const [filePath, source] of entries) {
      const match = FORBIDDEN_PUBLIC_COPY_RE.exec(source);
      if (match) {
        violations.push(`${filePath}: matched "${match[0]}"`);
      }
    }
    expect(violations).toEqual([]);
  });
});
