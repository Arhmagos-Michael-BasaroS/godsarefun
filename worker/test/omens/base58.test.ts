import { describe, expect, it } from 'vitest';
import {
  decodeBase58,
  encodeBase58,
  isValidSolanaMint,
  shortenAddress,
} from '../../src/omens/base58';

describe('base58 codec and Solana mint validator', () => {
  it('accepts canonical 32-byte Solana mint addresses', () => {
    const valid = [
      'So11111111111111111111111111111111111111112',
      'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      '11111111111111111111111111111111',
    ];
    for (const mint of valid) {
      expect(isValidSolanaMint(mint)).toBe(true);
    }
  });

  it('rejects invalid base58 characters and wrong byte lengths', () => {
    expect(isValidSolanaMint('')).toBe(false);
    expect(isValidSolanaMint('not-a-mint')).toBe(false);
    // Forbidden Base58 chars: 0, O, I, l
    expect(isValidSolanaMint('0o11111111111111111111111111111111111111112')).toBe(false);
    expect(isValidSolanaMint('SoO1111111111111111111111111111111111111112')).toBe(false);
    expect(isValidSolanaMint('SoI1111111111111111111111111111111111111112')).toBe(false);
    expect(isValidSolanaMint('Sol1111111111111111111111111111111111111112')).toBe(false);
    // 31-byte key (31 '1's) and 33-byte key (33 '1's)
    expect(isValidSolanaMint('1'.repeat(31))).toBe(false);
    expect(isValidSolanaMint('1'.repeat(33))).toBe(false);
    // 33-byte encoded pubkey (45 chars valid base58)
    const thirtyThree = new Uint8Array(33).fill(0xff);
    expect(isValidSolanaMint(encodeBase58(thirtyThree))).toBe(false);
  });

  it('round-trips arbitrary 32-byte keys including leading zeros', () => {
    const key = new Uint8Array(32);
    key[0] = 0;
    key[1] = 0;
    for (let i = 2; i < 32; i++) key[i] = (i * 19 + 7) & 0xff;
    const encoded = encodeBase58(key);
    const decoded = decodeBase58(encoded);
    expect(decoded).not.toBeNull();
    expect(Array.from(decoded!)).toEqual(Array.from(key));
    expect(isValidSolanaMint(encoded)).toBe(true);
  });

  it('shortens public keys without truncating short strings', () => {
    expect(shortenAddress('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')).toBe('DezX…B263');
    expect(shortenAddress('short')).toBe('short');
  });
});
