import { Keypair, PublicKey, SystemInstruction, SystemProgram, type AccountInfo, type Transaction } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import { ASSOCIATED_TOKEN_PROGRAM_ID, SHRINE_PROGRAM_ID } from '../config/shrine';
import {
  buildBuyTx,
  buildRentTopUpIx,
  deriveCreatorPda,
  deriveSpacePda,
  deriveWorshipperPda,
  formatShrineError,
  prepareListItemTx,
  preparePrayTx,
  recipientAtaKeys,
  type DecodedConfig,
  type DecodedItem,
  type DecodedSpaceState,
} from './shrineClient';

const key = () => Keypair.generate().publicKey;
const [buyer, spaceId, keeper, creator, treasury, quoteSigner] = Array.from({ length: 6 }, key);
const address = deriveSpacePda(spaceId);
// The buyer's own record: `buy` names it already, so the top-up adds 17 bytes and not another 32-byte address.
const record = deriveWorshipperPda(address, buyer);
const RISEN = 6_960;
const minimum = (size: number) => (size + 128) * RISEN;

const config = { treasury, quoteSigner, collection: key() } as DecodedConfig;
const space = { address, keeper, graceMint: key(), curve: { feeBps: 100 } } as DecodedSpaceState;
const item = { address: key(), itemId: 0n, kind: 'Relic', usdCents: 100n, creator } as DecodedItem;
const quote = { solUsdMicro: 200_000_000n, expiresAt: 1_800_000_000n, signature: new Uint8Array(64).fill(9), quoteSigner: quoteSigner.toBase58() };
const topUp = SystemProgram.transfer({ fromPubkey: buyer, toPubkey: record, lamports: 2_144_265 });
const atas = recipientAtaKeys(config, space, item).map((k) => k.toBase58());

const buy = (rentTopUp: typeof topUp | null, existing: number) =>
  buildBuyTx({ buyer, config, space, item, destination: 'Keep', quote, rentTopUp, existingAtas: new Set(atas.slice(0, existing)) });

const NAMES: Record<string, string> = {
  ComputeBudget111111111111111111111111111111: 'compute',
  [SystemProgram.programId.toBase58()]: 'top-up',
  [ASSOCIATED_TOKEN_PROGRAM_ID.toBase58()]: 'account',
  Ed25519SigVerify111111111111111111111111111: 'price',
  [SHRINE_PROGRAM_ID.toBase58()]: 'program',
};
const steps = (tx: Transaction) => tx.instructions.map((ix) => NAMES[ix.programId.toBase58()]);
function bytes(tx: Transaction): number {
  tx.recentBlockhash = PublicKey.default.toBase58();
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).length;
}

describe("Buying after Solana's rent has gone up", () => {
  it('tops the record up first and keeps the signed price directly before the purchase', () => {
    const { prepTransaction, transaction } = buy(topUp, 3);
    expect(prepTransaction).toBeNull();
    expect(steps(transaction)).toEqual(['compute', 'top-up', 'price', 'program']);
  });

  it('still fits in one transaction when two token accounts are missing', () => {
    const { prepTransaction, transaction } = buy(topUp, 1);
    expect(prepTransaction).toBeNull();
    expect(steps(transaction)).toEqual(['compute', 'top-up', 'account', 'account', 'price', 'program']);
    expect(bytes(transaction)).toBeLessThanOrEqual(1232);
  });

  it('pays the top-up with the purchase, never in the preparation step', () => {
    const { prepTransaction, transaction } = buy(topUp, 0);
    expect(steps(prepTransaction!)).toEqual(['account', 'account', 'account']);
    expect(steps(transaction)).toEqual(['compute', 'top-up', 'price', 'program']);
    expect(bytes(transaction)).toBeLessThanOrEqual(1232);
  });

  it('changes nothing when no top-up is needed', () => {
    expect(steps(buy(null, 3).transaction)).toEqual(['compute', 'price', 'program']);
  });
});

/** A chain where `account` is a program record of `size` bytes, one lamport short of the minimum. */
const shortAt = (account: PublicKey, size: number) => ({
  getAccountInfo: async (at: PublicKey): Promise<AccountInfo<Buffer> | null> =>
    at.equals(account) ? { lamports: minimum(size) - 1, owner: SHRINE_PROGRAM_ID, data: Buffer.alloc(size), executable: false } : null,
  getMinimumBalanceForRentExemption: async (bytesHeld: number) => minimum(bytesHeld),
});
const listing = { creator, spaceId, nextItemId: 2n, kind: 'Offering', usdCents: 250n, name: 'Amber Candle', uri: 'https://godsare.fun/relics/amber.json' } as const;

describe("Listing an item after Solana's rent has gone up", () => {
  it("tops up the creator's own record right before the listing", async () => {
    const stats = deriveCreatorPda(creator);
    const tx = await prepareListItemTx(shortAt(stats, 49), listing);
    expect(steps(tx)).toEqual(['top-up', 'program']);
    const paid = SystemInstruction.decodeTransfer(tx.instructions[0]);
    expect([paid.fromPubkey.equals(creator), paid.toPubkey.equals(stats), paid.lamports]).toEqual([true, true, 1n]);
    expect(tx.feePayer?.equals(creator)).toBe(true);
  });

  it('is the listing alone for a first-time creator', async () => {
    expect(steps(await prepareListItemTx(shortAt(key(), 49), listing))).toEqual(['program']);
  });
});

describe('When the rent cannot be read', () => {
  const down = (what: 'getAccountInfo' | 'getMinimumBalanceForRentExemption') => ({
    ...shortAt(record, 361),
    [what]: async () => Promise.reject(new Error('503 Service Unavailable')),
  });

  it.each(['getAccountInfo', 'getMinimumBalanceForRentExemption'] as const)('a failed %s never stops the visitor', async (what) => {
    expect(await buildRentTopUpIx(down(what), buyer, record)).toBeNull();
    expect(steps(await preparePrayTx(down(what), { wallet: buyer, spaceId, spaceAlreadyOpen: true }))).toEqual(['compute', 'program']);
  });

  it('explains a record that is short, in plain words', () => {
    expect(formatShrineError(new Error('failed on-chain: custom program error: 0x7d5'))).toMatch(/deposit.*try again/i);
  });
});
