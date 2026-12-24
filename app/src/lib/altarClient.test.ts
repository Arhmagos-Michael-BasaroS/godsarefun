import { createHash } from 'node:crypto';
import { Keypair, PublicKey, SystemProgram, type AccountMeta, type Transaction } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import { MPL_CORE_PROGRAM_ID, SHRINE_PROGRAM_ID } from '../config/shrine';
import {
  afterTaking,
  decodeAltarPiece,
  decodePurse,
  deriveAltarPiecePda,
  derivePullPda,
  derivePursePda,
  fetchAltarShelf,
  fetchAltarShelves,
  graceLeft,
  missingGrace,
  prepareListAltarPieceTx,
  prepareSetAltarPieceTx,
  prepareTakeForAltarTx,
  rentByLine,
  validateAltarPiece,
  type AltarPiece,
} from './altarClient';
import { deriveAuthorityPda, deriveConfigPda, deriveItemPda, deriveWorshipperPda, formatShrineError } from './shrineClient';

const key = () => Keypair.generate().publicKey;
const [space, visitor, maker, collection] = Array.from({ length: 4 }, key);
const disc = (name: string) => createHash('sha256').update(name).digest().subarray(0, 8);
const u8 = (...n: number[]) => Buffer.from(n);
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
const text = (t: string) => Buffer.concat([u32(Buffer.byteLength(t)), Buffer.from(t)]);

const pieceData = (id: bigint, over: { taken?: number; active?: boolean; blocked?: boolean; cost?: bigint; name?: string } = {}) =>
  Buffer.concat([
    disc('account:AltarPiece'), u8(254), space.toBuffer(), u64(id), maker.toBuffer(), u64(over.cost ?? 10_500n), u32(50), u32(over.taken ?? 12),
    u8(over.active === false ? 0 : 1, over.blocked ? 1 : 0, 0), text(over.name ?? 'Marble Owl'), text('https://godsare.fun/relics/owl.json'), Buffer.alloc(32),
  ]);
const purseData = (paid: bigint, prayer: bigint) => Buffer.concat([disc('account:Purse'), u8(255), space.toBuffer(), visitor.toBuffer(), u64(paid), u64(prayer), Buffer.alloc(32)]);
const recordData = (cents: bigint, prayers: bigint) =>
  Buffer.concat([disc('account:Worshipper'), u8(255), space.toBuffer(), visitor.toBuffer(), Buffer.alloc(8), u64(prayers), u64(0n), u64(0n), u64(cents), Buffer.alloc(8 + 30 * 8)]);

describe('Reading the shelf for the Altar', () => {
  it('reads a piece and a purse', () => {
    const p = decodeAltarPiece(key(), pieceData(7n));
    expect(p).toMatchObject({ id: 7n, cost: 10_500n, limit: 50, taken: 12, onSale: true, name: 'Marble Owl', uri: 'https://godsare.fun/relics/owl.json' });
    expect([p.space.equals(space), p.creator.equals(maker)]).toEqual([true, true]);
    expect(decodePurse(purseData(9_700n, 300n))).toEqual({ spentPaid: 9_700n, spentPrayer: 300n });
    expect(() => decodePurse(pieceData(1n))).toThrow();
  });

  it('is on sale only while the maker and We both say so', () => {
    const onSale = (active: boolean, blocked: boolean) => decodeAltarPiece(key(), pieceData(1n, { active, blocked }));
    expect(onSale(true, false).onSale).toBe(true);
    expect(onSale(false, false)).toMatchObject({ onSale: false, takenDown: false });
    expect(onSale(true, true)).toMatchObject({ onSale: false, takenDown: true });
    expect(onSale(false, true)).toMatchObject({ onSale: false, takenDown: true });
  });

  it('counts what a visitor has exactly as the program does', () => {
    const left = (cents: bigint, prayers: bigint, spentPaid = 0n, spentPrayer = 0n) => graceLeft({ paidCentsTotal: cents, prayers }, { spentPaid, spentPrayer });
    expect(left(100n, 5n)).toBe(10_500n);
    expect(left(500n, 3n, 9_700n, 300n)).toBe(40_300n);
    expect(graceLeft({ paidCentsTotal: 100n, prayers: 0n }, null)).toBe(10_000n); // nothing spent yet, so no purse
    expect(graceLeft(null, null)).toBe(0n);
  });

  it('says what is missing for a piece', () => {
    expect(missingGrace(10_500n, 4_200n)).toBe(6_300n);
    expect(missingGrace(10_500n, 10_500n)).toBe(0n);
    expect(missingGrace(10_500n, 99_999n)).toBe(0n);
  });
});

describe('The shelf of one space, read from the chain', () => {
  const own = (data: Buffer, owner = SHRINE_PROGRAM_ID) => ({ data, owner, lamports: 1 });
  const rent = async (bytes: number) => (bytes + 128) * 1_000;
  const chain = (byAddress: Map<string, unknown>) => {
    const asked: string[][] = [];
    return {
      asked,
      getMinimumBalanceForRentExemption: rent,
      getMultipleAccountsInfo: async (keys: PublicKey[]) => { asked.push(keys.map(String)); return keys.map((k) => byAddress.get(String(k)) ?? null); },
    };
  };
  const pieceAt = (id: bigint) => String(deriveAltarPiecePda(space, id));

  it('shows the pieces and what the visitor has', async () => {
    const c = chain(new Map<string, unknown>([
      [pieceAt(1n), own(pieceData(1n))],
      [pieceAt(3n), own(pieceData(3n, { blocked: true }))],
      [String(deriveWorshipperPda(space, visitor)), own(recordData(100n, 5n))],
      [String(derivePursePda(space, visitor)), own(purseData(1_000n, 500n))],
    ]));
    const shelf = await fetchAltarShelf(c as never, { address: space, nextItemId: 5n }, visitor);
    // Numbers 0, 2 and 4 are offerings: the two share one row of numbers.
    expect(shelf.pieces.map((p) => [p.id, p.onSale])).toEqual([[1n, true], [3n, false]]);
    expect(shelf.has).toBe(9_000n);
    // Both halves of "what the visitor has" come from one answer, so they are from the same moment.
    expect(c.asked[0].slice(0, 2)).toEqual([deriveWorshipperPda(space, visitor), derivePursePda(space, visitor)].map(String));
  });

  it("knows no number without a wallet, and 0 for someone who hasn't been here yet", async () => {
    const c = chain(new Map([[pieceAt(0n), own(pieceData(0n))]]));
    expect((await fetchAltarShelf(c as never, { address: space, nextItemId: 1n })).has).toBeNull();
    expect((await fetchAltarShelf(c as never, { address: space, nextItemId: 1n }, visitor)).has).toBe(0n);
  });

  it('throws when the chain gives no answer: "nothing here" and "not read" must not look alike', async () => {
    const c = { getMinimumBalanceForRentExemption: rent, getMultipleAccountsInfo: async () => Promise.reject(new Error('503')) };
    await expect(fetchAltarShelf(c as never, { address: space, nextItemId: 1n }, visitor)).rejects.toThrow('503');
  });

  it("doesn't trust an account that isn't Ours", async () => {
    const c = chain(new Map([[pieceAt(0n), own(pieceData(0n), key())]]));
    expect((await fetchAltarShelf(c as never, { address: space, nextItemId: 1n })).pieces).toEqual([]);
  });

  it('names the network cost, with the purse only the first time', async () => {
    const accounts = new Map<string, unknown>([[pieceAt(0n), own(pieceData(0n))]]);
    const first = (await fetchAltarShelf(chain(accounts) as never, { address: space, nextItemId: 1n }, visitor)).pieces[0].network;
    accounts.set(String(derivePursePda(space, visitor)), own(purseData(0n, 0n)));
    const later = (await fetchAltarShelf(chain(accounts) as never, { address: space, nextItemId: 1n }, visitor)).pieces[0].network;
    const nft = 75 + 'Marble Owl'.length + 'https://godsare.fun/relics/owl.json'.length;
    expect(later).toBe(BigInt((nft + 128) * 1_000 + 1_500_000 + 2 * 5_000));
    expect(first - later).toBe(BigInt((purseData(0n, 0n).length + 128) * 1_000));
  });

  it('computes the rent exactly as devnet and mainnet answered on 24 Dec 2026', async () => {
    const answered = new Map([[0, 329_600], [1, 332_175], [100, 587_100], [200, 844_600], [367, 1_274_625], [400, 1_359_600], [1_000, 2_904_600], [10_000, 26_079_600]]);
    const rentOf = rentByLine({ getMinimumBalanceForRentExemption: async (bytes) => answered.get(bytes)! });
    for (const [bytes, lamports] of answered) expect(await rentOf(bytes)).toBe(BigInt(lamports));
  });

  it('never shows a cost without the rent: web3.js answers 0 when the chain gives an error', async () => {
    const c = { ...chain(new Map([[pieceAt(0n), own(pieceData(0n))]])), getMinimumBalanceForRentExemption: async () => 0 };
    await expect(fetchAltarShelf(c as never, { address: space, nextItemId: 1n })).rejects.toThrow(/rent/i);
  });
});

describe('The shelves of many spaces', () => {
  const spaces = Array.from({ length: 17 }, (_, i) => ({ address: key(), nextItemId: BigInt(i === 3 ? 150 : 9) }));
  const reader = (answers = new Map<string, unknown>()) => {
    const asked: string[][] = [], sizes: number[] = [];
    return {
      asked, sizes,
      getMinimumBalanceForRentExemption: async (bytes: number) => { sizes.push(bytes); return 329_600 + 2_575 * bytes; },
      getMultipleAccountsInfo: async (keys: PublicKey[]) => { asked.push(keys.map(String)); return keys.map((k) => answers.get(String(k)) ?? null); },
    };
  };
  const own = (data: Buffer) => ({ data, owner: SHRINE_PROGRAM_ID, lamports: 1 });

  it('are read together, 100 addresses at a time, and two answers are enough for the rent of every size', async () => {
    const answers = new Map<string, unknown>();
    // Every name has a length of its own, so the 17 pieces have 17 different sizes.
    spaces.forEach((s, i) => answers.set(String(deriveAltarPiecePda(s.address, s.nextItemId - 1n)), own(pieceData(s.nextItemId - 1n, { name: 'O'.repeat(i + 1) }))));
    const c = reader(answers);
    const shelves = await fetchAltarShelves(c as never, spaces, visitor);
    // 16 spaces with 9 numbers, one with its newest 100, and a record and a purse for each: 278 addresses.
    expect(c.asked.map((a) => a.length)).toEqual([100, 100, 78]);
    expect(new Set(c.asked.flat()).size).toBe(278);
    expect(c.sizes.length).toBe(2);
    expect([...shelves.keys()]).toEqual(spaces.map((s) => s.address.toBase58()));
    for (const s of spaces) expect(shelves.get(s.address.toBase58())?.pieces.map((p) => p.id)).toEqual([s.nextItemId - 1n]);
  });

  it("never splits a visitor's record and purse over two answers", async () => {
    const c = reader();
    await fetchAltarShelves(c as never, spaces, visitor);
    for (const s of spaces) {
      const [record, purse] = [deriveWorshipperPda(s.address, visitor), derivePursePda(s.address, visitor)].map(String);
      expect(c.asked.some((a) => a.includes(record) && a.includes(purse))).toBe(true);
    }
  });

  it("keeps each space's Grace to itself", async () => {
    const [a, b] = spaces;
    const c = reader(new Map([[String(deriveWorshipperPda(a.address, visitor)), own(recordData(100n, 0n))], [String(derivePursePda(b.address, visitor)), own(purseData(5n, 0n))]]));
    const shelves = await fetchAltarShelves(c as never, [a, b], visitor);
    expect([a, b].map((s) => shelves.get(s.address.toBase58())?.has)).toEqual([10_000n, 0n]);
  });

  it('asks nothing when there is nothing to ask', async () => {
    const c = reader();
    expect((await fetchAltarShelves(c as never, [])).size).toBe(0);
    expect((await fetchAltarShelves(c as never, [{ address: key(), nextItemId: 0n }])).size).toBe(1);
    expect([c.asked, c.sizes]).toEqual([[], []]);
  });
});

it('shows at once what taking a piece changed, before the chain is read again', () => {
  const piece = (id: bigint): AltarPiece => ({ ...decodeAltarPiece(key(), pieceData(id)), network: 5n });
  const shelf = { pieces: [piece(1n), piece(2n)], has: 11_000n };
  const after = afterTaking(shelf, 2n);
  expect(after.has).toBe(500n);
  expect(after.pieces.map((p) => p.taken)).toEqual([12, 13]);
  expect(shelf.pieces.map((p) => p.taken)).toEqual([12, 12]); // the old one is untouched
  expect(afterTaking(shelf, 9n)).toEqual(shelf);
});

describe('The three transactions', () => {
  const piece: AltarPiece = { ...decodeAltarPiece(deriveAltarPiecePda(space, 1n), pieceData(1n)), network: 0n };
  const connection = (purse: { data: Buffer; owner: PublicKey; lamports: number } | null = null) => ({
    getAccountInfo: async () => purse,
    getMinimumBalanceForRentExemption: async () => 900_000,
  });
  const shape = (m: AccountMeta) => [String(m.pubkey), m.isSigner, m.isWritable];
  const last = (tx: Transaction) => tx.instructions[tx.instructions.length - 1];

  it('takes a piece: one signature of the visitor, one of the new NFT, nobody is paid', async () => {
    const { transaction, assetKeypair } = await prepareTakeForAltarTx(connection() as never, { visitor, config: { collection }, piece });
    const ix = last(transaction);
    expect(hex(ix.data)).toBe(hex(disc('global:take_for_altar')));
    expect(ix.keys.map(shape)).toEqual([
      [String(visitor), true, true],
      [String(deriveConfigPda()), false, false],
      [String(deriveWorshipperPda(space, visitor)), false, false],
      [String(derivePursePda(space, visitor)), false, true],
      [String(piece.address), false, true],
      [String(derivePullPda(space, maker)), false, true],
      [String(assetKeypair.publicKey), true, true],
      [String(collection), false, true],
      [String(deriveAuthorityPda()), false, false],
      [String(SystemProgram.programId), false, false],
      [String(MPL_CORE_PROGRAM_ID), false, false],
    ]);
    expect(transaction.feePayer?.equals(visitor)).toBe(true);
    expect(transaction.instructions.some((i) => i.programId.equals(SystemProgram.programId))).toBe(false);
  });

  it("tops up the visitor's purse when the rent has gone up", async () => {
    const short = connection({ data: purseData(0n, 0n), owner: SHRINE_PROGRAM_ID, lamports: 800_000 });
    const { transaction } = await prepareTakeForAltarTx(short as never, { visitor, config: { collection }, piece });
    const top = transaction.instructions.find((i) => i.programId.equals(SystemProgram.programId));
    expect(top?.keys[1].pubkey.equals(derivePursePda(space, visitor))).toBe(true);
  });

  it('lists a piece beside an offering of the same maker', async () => {
    const tx = await prepareListAltarPieceTx(connection() as never, {
      maker, space, nextItemId: 4n, offeringId: 2n, cost: 10_500n, limit: 50, name: 'Marble Owl', uri: 'https://godsare.fun/relics/owl.json',
    });
    expect(hex(last(tx).data)).toBe(hex(Buffer.concat([disc('global:list_altar_piece'), u64(10_500n), u32(50), text('Marble Owl'), text('https://godsare.fun/relics/owl.json')])));
    expect(last(tx).keys.map(shape)).toEqual([
      [String(maker), true, true],
      [String(space), false, true],
      [String(deriveItemPda(space, 2n)), false, false],
      [String(deriveAltarPiecePda(space, 4n)), false, true],
      [String(derivePullPda(space, maker)), false, true],
      [String(SystemProgram.programId), false, false],
    ]);
  });

  it('refuses a listing the program would refuse, before anybody signs', async () => {
    const good = { cost: 10_000n, limit: 1, name: 'Owl', uri: 'ar://x' };
    expect(validateAltarPiece(good)).toBeNull();
    expect(validateAltarPiece({ ...good, limit: 10_000 })).toBeNull();
    for (const bad of [{ cost: 9_999n }, { limit: 0 }, { limit: 10_001 }, { limit: 1.5 }, { name: ' ' }, { name: 'n'.repeat(33) }, { uri: 'http://x' }]) {
      expect(validateAltarPiece({ ...good, ...bad })).toBeTruthy();
    }
    await expect(prepareListAltarPieceTx(connection() as never, { maker, space, nextItemId: 4n, offeringId: 2n, ...good, limit: 0 })).rejects.toThrow(/1 to 10,000/);
  });

  it('switches a piece off and on', () => {
    for (const active of [false, true]) {
      const tx = prepareSetAltarPieceTx({ signer: maker, piece, active });
      expect(hex(last(tx).data)).toBe(hex(Buffer.concat([disc('global:set_altar_piece_active'), u8(active ? 1 : 0)])));
      expect(last(tx).keys.map(shape)).toEqual([[String(maker), true, false], [String(deriveConfigPda()), false, false], [String(piece.address), false, true]]);
    }
  });
});

describe('The words when something goes wrong', () => {
  it.each([
    [6035, "That isn't enough Grace yet. No Grace was spent."],
    [6036, 'The last one has just been taken. Your Grace is untouched.'],
    [6037, 'You have no offering on sale here yet. List one first, then come back.'],
    [6010, 'Offerings are placed in a Temple or Shrine. Pieces for Your Altar stand on their own shelf.'],
  ])('%i', (code, words) => expect(formatShrineError(new Error(`custom program error: 0x${code.toString(16)}`))).toBe(words));

  it('has words for the maker too', () => {
    expect(formatShrineError(new Error('custom program error: 0x1796'))).toMatch(/at least 10,000/);
    expect(formatShrineError(new Error('custom program error: 0x1797'))).toMatch(/1 to 10,000/);
  });
});
