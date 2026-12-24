import { createHash } from 'node:crypto';
import { Keypair, PublicKey, SYSVAR_CLOCK_PUBKEY, type Transaction } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import { MEMORIALS, SHRINE_PROGRAM_ID } from '../config/shrine';
import { findMomentBySlug } from './moments';
import {
  anyMemorialOpen,
  buildMemorialOfferTx,
  buildMemorialRefundTx,
  decodeMemorial,
  decodeMemorialConfig,
  decodeMemorialReceipt,
  deriveMemorialConfigPda,
  deriveMemorialEscrowPda,
  deriveMemorialPda,
  deriveMemorialReceiptPda,
  fetchMemorialOnChain,
  fetchMemorialReceipts,
  buildKeeperClaimTx,
  fetchOfferingCosts,
  finalSaleNotice,
  offeringCostLine,
  receiptState,
  type DecodedMemorial,
  type DecodedMemorialConfig,
  type DecodedMemorialReceipt,
} from './memorialClient';
import { deriveConfigPda, formatShrineError, type DecodedConfig } from './shrineClient';

const key = () => Keypair.generate().publicKey;
const [buyer, memorialId, asset, quoteSigner, collection] = Array.from({ length: 5 }, key);
const address = deriveMemorialPda(memorialId);
const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
const i64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigInt64LE(n); return b; };
const text = (t: string) => { const b = Buffer.alloc(4); b.writeUInt32LE(Buffer.byteLength(t)); return Buffer.concat([b, Buffer.from(t)]); };
const PAID = 1_800_000_000n;
const FROM = PAID + 3n * 86_400n;

const receiptData = (who = buyer) =>
  Buffer.concat([Buffer.from([188, 131, 78, 191, 36, 240, 162, 198]), Buffer.from([254]), address.toBuffer(), asset.toBuffer(), who.toBuffer(), Buffer.from([1]), u64(20_000_000n), i64(PAID), i64(FROM)]);
const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const keeper = key();
const memorialData = (voided: boolean, salesOpen: boolean, kept = true) =>
  Buffer.concat([
    Buffer.from([134, 156, 52, 135, 103, 21, 93, 66]), Buffer.from([253]), memorialId.toBuffer(), Buffer.from([0]), Buffer.from([voided ? 1 : 0]),
    voided ? Buffer.from([1, 0]) : Buffer.from([0]), Buffer.alloc(32, 7), Buffer.from([salesOpen ? 1 : 0]), i64(PAID), u64(3n), u64(2n), u64(40_000_000n), u64(1n),
    Buffer.alloc(34), ...(kept ? [keeper.toBuffer(), u16(4_750), u64(9_500_000n), Buffer.alloc(22)] : [Buffer.alloc(64)]),
  ]);
const configData = Buffer.concat([
  Buffer.from([84, 222, 168, 225, 131, 96, 134, 174]), Buffer.from([255]), u64(100n), text('Vigil Wax Candle'), text('https://godsare.fun/relics/memorial/{id}/candle.json'),
  u64(300n), text('Cedar Incense'), text('https://godsare.fun/relics/memorial/{id}/incense.json'), Buffer.alloc(64),
]);

describe('Reading memorials from the chain', () => {
  it('reads the two goods, a memorial and a receipt', () => {
    const goods = decodeMemorialConfig(configData);
    expect([goods.candle.usdCents, goods.incense.usdCents, goods.incense.name]).toEqual([100n, 300n, 'Cedar Incense']);
    const m = decodeMemorial(address, memorialData(false, true));
    expect([m.voided, m.salesOpen, m.offeringsHeld, m.heldLamports, m.memorialId.equals(memorialId)]).toEqual([false, true, 2n, 40_000_000n, true]);
    const r = decodeMemorialReceipt(receiptData());
    expect([r.kind, r.lamports, r.releaseFrom, r.buyer.equals(buyer), r.asset.equals(asset), r.memorial.equals(address)]).toEqual(['Incense', 20_000_000n, FROM, true, true, true]);
  });

  it('reads the keeper, the share and what is due; empty bytes mean nobody keeps it', () => {
    const m = decodeMemorial(address, memorialData(false, true));
    expect([m.keeper?.equals(keeper), m.keeperBps, m.keeperDue]).toEqual([true, 4_750, 9_500_000n]);
    expect(decodeMemorial(address, memorialData(false, true, false))).toMatchObject({ keeper: null, keeperBps: 0, keeperDue: 0n });
    expect(decodeMemorial(address, memorialData(true, false)).keeperDue).toBe(9_500_000n);
  });

  it('reads the fields behind the optional closing reason of a closed memorial', () => {
    const m = decodeMemorial(address, memorialData(true, false));
    expect([m.voided, m.salesOpen, m.offeringsHeld]).toEqual([true, false, 2n]);
  });

  it("lists one visitor's receipts, and skips anything that isn't a receipt", async () => {
    let asked: unknown;
    const connection = {
      getProgramAccounts: async (_: PublicKey, options: unknown) => {
        asked = options;
        return [receiptData(), Buffer.alloc(130)].map((data) => ({ pubkey: key(), account: { data } }));
      },
    };
    const found = await fetchMemorialReceipts(connection as never, buyer);
    expect(found.map((r) => r.lamports)).toEqual([20_000_000n]);
    expect(asked).toMatchObject({ filters: [{ dataSize: 130 }, { memcmp: { offset: 73, bytes: buyer.toBase58() } }] });
  });
});

describe('Is this memorial open?', () => {
  const settings = Buffer.concat([Buffer.from([155, 12, 170, 224, 30, 250, 204, 130]), Buffer.alloc(212)]);
  const clock = Buffer.concat([Buffer.alloc(32), i64(FROM)]);
  const own = (data: Buffer, owner = SHRINE_PROGRAM_ID) => ({ data, owner });
  const all = () => [own(settings), own(configData), own(memorialData(false, true)), own(clock, key())] as (ReturnType<typeof own> | null)[];
  const chain = (answer: unknown[]) => {
    const asked: string[][] = [];
    return { asked, getMultipleAccountsInfo: async (keys: PublicKey[]) => { asked.push(keys.map(String)); return answer; } };
  };

  it("reads the goods, the memorial and the chain's clock in one request", async () => {
    const connection = chain(all());
    const found = await fetchMemorialOnChain(connection as never, memorialId);
    expect(connection.asked).toEqual([[deriveConfigPda(), deriveMemorialConfigPda(), address, SYSVAR_CLOCK_PUBKEY].map(String)]);
    expect([found?.goods.incense.usdCents, found?.memorial.salesOpen, found?.chainSeconds]).toEqual([300n, true, FROM]);
    // The link as the program will write it into the NFT: the costs shown before paying depend on its length.
    const start = Buffer.from(memorialId.toBytes().slice(0, 8)).toString('hex');
    expect(found?.goods.candle.uri).toBe(`https://godsare.fun/relics/memorial/${start}/candle.json`);
  });

  it('answers "not open" only when the chain says so', async () => {
    const closed = (i: number, account: unknown) => all().map((a, n) => (n === i ? account : a));
    expect(await fetchMemorialOnChain(chain(closed(2, null)) as never, memorialId)).toBeNull();
    expect(await fetchMemorialOnChain(chain(closed(2, own(memorialData(false, true), key()))) as never, memorialId)).toBeNull(); // not ours
    for (const i of [0, 1, 3]) await expect(fetchMemorialOnChain(chain(closed(i, null)) as never, memorialId)).rejects.toThrow(/could not be read/i);
    await expect(fetchMemorialOnChain({ getMultipleAccountsInfo: async () => Promise.reject(new Error('503')) } as never, memorialId)).rejects.toThrow('503');
  });

  it('is asked for all of Our memorials at once: one that sells is enough', async () => {
    const answer = async (...accounts: unknown[]) => {
      const connection = chain(accounts);
      const open = await anyMemorialOpen(connection as never);
      expect(connection.asked).toEqual([Object.values(MEMORIALS).map((m) => String(deriveMemorialPda(new PublicKey(m.id))))]);
      return open;
    };
    expect(await answer(own(memorialData(false, true)))).toBe(true);
    expect(await answer(null)).toBe(false); // no memorial there yet
    expect(await answer(own(memorialData(true, true)))).toBe(false); // closed
    expect(await answer(own(memorialData(false, false)))).toBe(false); // paused
    expect(await answer(own(memorialData(false, true), key()))).toBe(false); // not ours
  });

  it('is asked under the address of its page, and only for quiet memorials', () => {
    expect(Object.keys(MEMORIALS).length).toBeGreaterThan(0);
    for (const [slug, { id, inMemoryOf }] of Object.entries(MEMORIALS)) {
      expect(findMomentBySlug(slug)?.title).toContain(inMemoryOf);
      expect(id).toBe(new PublicKey(createHash('sha256').update(`godsare.fun/memorial/${slug}`).digest()).toBase58());
      expect(findMomentBySlug(slug)?.mode).toBe('memorial');
    }
  });
});

const config = { quoteSigner, collection, treasury: key() } as DecodedConfig;
const goods = { candle: { usdCents: 100n }, incense: { usdCents: 300n } } as DecodedMemorialConfig;
const open = { address, voided: false, salesOpen: true } as DecodedMemorial;
const quote = { solUsdMicro: 200_000_000n, expiresAt: 1_800_000_060n, signature: new Uint8Array(64).fill(9), quoteSigner: quoteSigner.toBase58() };
const bytes = (tx: Transaction) => { tx.recentBlockhash = PublicKey.default.toBase58(); return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).length; };

describe('Offering at a memorial', () => {
  const build = (over = {}) => buildMemorialOfferTx({ buyer, config, goods, memorial: open, kind: 'Incense', quote, ...over });

  it('puts the signed price directly before the offering, and fits in one transaction', () => {
    const { transaction, assetKeypair } = build();
    const ids = transaction.instructions.map((ix) => ix.programId.toBase58());
    expect(ids[ids.length - 2]).toBe('Ed25519SigVerify111111111111111111111111111');
    expect(ids[ids.length - 1]).toBe(SHRINE_PROGRAM_ID.toBase58());
    const ix = transaction.instructions[transaction.instructions.length - 1];
    expect(Array.from(ix.data.subarray(0, 9))).toEqual([3, 114, 137, 183, 148, 88, 35, 122, 1]);
    expect(ix.keys.filter((k) => k.isSigner).map((k) => k.pubkey.toBase58())).toEqual([buyer.toBase58(), assetKeypair.publicKey.toBase58()]);
    expect(ix.keys[4].pubkey.equals(deriveMemorialEscrowPda(address))).toBe(true);
    expect(ix.keys[5].pubkey.equals(deriveMemorialReceiptPda(assetKeypair.publicKey))).toBe(true);
    expect(bytes(transaction)).toBeLessThanOrEqual(1232);
  });

  it('never lets the price go more than 1.5% above what was shown', () => {
    const { priceLamports, maxLamports, transaction } = build();
    expect(priceLamports).toBe(15_000_000n); // $3 at $200
    expect(maxLamports).toBe(15_225_000n);
    const data = transaction.instructions[transaction.instructions.length - 1].data;
    expect(new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(25, true)).toBe(maxLamports);
  });

  it('refuses before the wallet opens when offerings are closed or the price has another signer', () => {
    expect(() => build({ memorial: { ...open, salesOpen: false } })).toThrow(/not on sale/i);
    expect(() => build({ memorial: { ...open, voided: true } })).toThrow(/closed/i);
    expect(() => build({ quote: { ...quote, quoteSigner: key().toBase58() } })).toThrow(/quote signer/i);
  });
});

describe('Taking a refund', () => {
  const receipt = { memorial: address, asset, buyer, lamports: 15_000_000n, releaseFrom: FROM } as DecodedMemorialReceipt;

  it('names exactly the accounts of this receipt', () => {
    const tx = buildMemorialRefundTx({ config, receipt });
    const ix = tx.instructions[tx.instructions.length - 1];
    expect(Array.from(ix.data)).toEqual([193, 10, 246, 199, 165, 15, 34, 166]);
    expect(ix.keys.slice(0, 1).map((k) => [k.pubkey.equals(buyer), k.isSigner])).toEqual([[true, true]]);
    expect([ix.keys[2], ix.keys[3], ix.keys[4], ix.keys[5]].map((k) => k.pubkey.toBase58())).toEqual(
      [address, deriveMemorialEscrowPda(address), deriveMemorialReceiptPda(asset), asset].map(String)
    );
    expect(tx.feePayer?.equals(buyer)).toBe(true);
  });

  it('needs a closed memorial, never a date; a release needs the date', () => {
    expect(receiptState(receipt, open, FROM - 1n)).toBe('waiting');
    expect(receiptState(receipt, open, FROM)).toBe('due');
    for (const now of [PAID, FROM + 1_000_000n]) expect(receiptState(receipt, { ...open, voided: true }, now)).toBe('refundable');
  });
});

describe("Collecting the keeper's share", () => {
  it('is signed and paid for by the keeper, from this memorial alone', () => {
    const tx = buildKeeperClaimTx({ address, keeper });
    const ix = tx.instructions[tx.instructions.length - 1];
    expect(ix.keys.map((k) => [k.pubkey.toBase58(), k.isSigner])).toEqual([[keeper.toBase58(), true], [address.toBase58(), false], [deriveMemorialEscrowPda(address).toBase58(), false]]);
    expect(tx.feePayer?.equals(keeper)).toBe(true);
    expect(() => buildKeeperClaimTx({ address, keeper: null })).toThrow(/no keeper/i);
  });
});

describe('What the visitor reads before paying', () => {
  const chain = (perByte: number) => ({ getMinimumBalanceForRentExemption: async (size: number) => (size + 128) * perByte });
  const good = { name: 'Vigil Wax Candle', uri: 'https://godsare.fun/relics/vigil-wax-candle.json' }; // a 244-byte NFT

  it("adds up the network's costs at today's rent", async () => {
    expect(await fetchOfferingCosts(chain(2_575), good)).toEqual({ network: 3_137_250n, comesBack: 664_350n, keptOnReturn: 1_852_175n });
    expect((await fetchOfferingCosts(chain(2_575), { ...good, name: 'Vigil Wax Candlé' })).network).toBe(3_137_250n + 2_575n); // bytes, not letters
  });

  it('never shows a figure it could not read', async () => {
    await expect(fetchOfferingCosts({ getMinimumBalanceForRentExemption: async () => Promise.reject(new Error('503')) }, good)).rejects.toThrow();
    await expect(fetchOfferingCosts({ getMinimumBalanceForRentExemption: async () => 0 }, good)).rejects.toThrow(/rent/i); // web3.js answers 0 on an error
  });

  it('shows the whole cost beside the button', () => {
    expect(offeringCostLine(100n, 57.72, 2_866_875n)).toBe('$1.00, about 0.0174 test SOL, plus about 0.0029 test SOL in network costs.');
  });

  it('leaves the SOL amount out while the rate is unknown', () => {
    expect(offeringCostLine(300n, null, 2_866_875n)).toBe('$3.00, plus about 0.0029 test SOL in network costs.');
  });

  it('says that it is final, where the payment goes, and what happens if We close the memorial', () => {
    const said = finalSaleNotice({ keeper }, 1_852_175n);
    for (const part of [/final/, /at least 3 days/, /keeper of this memorial and to godsare\.fun/, /isn't a donation/, /0\.0019 test SOL/]) expect(said).toMatch(part);
    expect(finalSaleNotice({ keeper: null }, 1n)).not.toMatch(/keeper/);
  });

  it("explains the program's refusals in plain words", () => {
    for (const [code, words] of [[6026, /closed/i], [6027, /not on sale/i], [6029, /final/i], [6030, /still waiting/i], [6033, /nothing to collect/i]] as const) {
      expect(formatShrineError(new Error(`custom program error: 0x${code.toString(16)}`))).toMatch(words);
    }
  });
});
