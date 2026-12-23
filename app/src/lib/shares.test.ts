import { describe, expect, it } from 'vitest';
import { EACH_PERCENT, MEMORIAL_FIRST_DAYS, MEMORIAL_WAIT_DAYS, US_PERCENT, ofHundred } from './shares';

/** The program's own numbers (Stilgariel's one_rule_vectors.json): the price in lamports, each of the two parties, We. */
const VECTORS: readonly (readonly [bigint, bigint, bigint])[] = [
  [1000000000n, 475000000n, 50000000n],
  [1000000000000000n, 475000000000000n, 50000000000000n],
  [17325018n, 8229384n, 866250n],
  [17325017325018n, 8229383229384n, 866250866250n],
  [6666667n, 3166667n, 333333n],
  [6666666666667n, 3166666666667n, 333333333333n],
  [4000000n, 1900000n, 200000n],
  [4000000000000n, 1900000000000n, 200000000000n],
  [10000n, 4750n, 500n],
  [10000000000n, 4750000000n, 500000000n],
  [1n, 0n, 1n],
  [2n, 1n, 0n],
  [3n, 1n, 1n],
  [19n, 9n, 1n],
  [20n, 9n, 2n],
  [21n, 10n, 1n],
  [39n, 19n, 1n],
  [40n, 19n, 2n],
  [41n, 19n, 3n],
  [173251n, 82294n, 8663n],
  [17325018n, 8229384n, 866250n],
  [1000000007n, 475000003n, 50000001n],
];

describe('Who gets what from a sale (one rule for every space)', () => {
  it('names the shares the program pays, to the lamport', () => {
    for (const [price, each, us] of VECTORS) {
      expect((price - (price * BigInt(US_PERCENT)) / 100n) / 2n, `${price}`).toBe(each);
      expect(each * 2n + us, `${price}`).toBe(price);
      expect(Math.abs(Number(each) - (Number(price) * EACH_PERCENT) / 100)).toBeLessThanOrEqual(1);
    }
    expect(2 * EACH_PERCENT + US_PERCENT).toBe(100);
  });

  it('says them the way people read money', () => {
    expect([EACH_PERCENT, US_PERCENT, 2 * EACH_PERCENT, EACH_PERCENT + US_PERCENT].map(ofHundred)).toEqual(['$47.50', '$5', '$95', '$52.50']);
  });

  it('names the waiting times of the program', () => {
    expect([MEMORIAL_WAIT_DAYS, MEMORIAL_FIRST_DAYS]).toEqual([3, 7]);
  });
});
