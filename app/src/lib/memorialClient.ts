import { ComputeBudgetProgram, Ed25519Program, Keypair, PublicKey, SystemProgram, SYSVAR_CLOCK_PUBKEY, Transaction, TransactionInstruction, type Connection } from '@solana/web3.js';
import { INSTRUCTIONS_SYSVAR_ID, MEMORIALS, MPL_CORE_PROGRAM_ID, SHRINE_PROGRAM_ID } from '../config/shrine';
import {
  BorshReader,
  buildQuoteMessage,
  concatBytes,
  decodeConfigAccount,
  deriveAuthorityPda,
  deriveConfigPda,
  i64LeBytes,
  toIxData,
  u64LeBytes,
  usdCentsToLamports,
  type DecodedConfig,
} from './shrineClient';
import { deriveMemorialPda, keepsakeLink } from './keepsake';
import { MEMORIAL_WAIT_DAYS } from './shares';
import type { SignedSolUsdQuote } from './workerApi';

// Memorials: a paid candle or incense, final sale. The price waits in the memorial's escrow for 3 days, and through the memorial's first week; then anyone can
// release it to the keeper (who collects it) and the treasury. Only when We close the memorial does what still waits go
// back to its buyers (the NFT is burned).
// The program's free daily candle (`light_candle`) is left out on purpose: /m already has one shared, free count, and two
// counts must never stand side by side or be added together.

export type MemorialOfferingKind = 'Candle' | 'Incense';

export interface DecodedMemorialGood {
  usdCents: bigint;
  name: string;
  uri: string;
}

export interface DecodedMemorialConfig {
  candle: DecodedMemorialGood;
  incense: DecodedMemorialGood;
}

export interface DecodedMemorial {
  address: PublicKey;
  memorialId: PublicKey;
  voided: boolean;
  salesOpen: boolean;
  offeringsHeld: bigint;
  heldLamports: bigint;
  offeringsReleased: bigint;
  /** Who looks after the page; null when nobody does. */
  keeper: PublicKey | null;
  keeperBps: number;
  /** Booked for the keeper, not collected yet. */
  keeperDue: bigint;
}

export interface DecodedMemorialReceipt {
  memorial: PublicKey;
  asset: PublicKey;
  buyer: PublicKey;
  kind: MemorialOfferingKind;
  lamports: bigint;
  paidAt: bigint;
  /** Chain time, in seconds: from here on the payment can be released. */
  releaseFrom: bigint;
}

const seed = (text: string) => new TextEncoder().encode(text);
const pda = (seeds: Uint8Array[], programId: PublicKey) => PublicKey.findProgramAddressSync(seeds, programId)[0];

export const deriveMemorialConfigPda = (programId = SHRINE_PROGRAM_ID) => pda([seed('memorial_config')], programId);
export { deriveMemorialPda };
export const deriveMemorialEscrowPda = (memorial: PublicKey, programId = SHRINE_PROGRAM_ID) => pda([seed('memorial_escrow'), memorial.toBytes()], programId);
export const deriveMemorialReceiptPda = (asset: PublicKey, programId = SHRINE_PROGRAM_ID) => pda([seed('memorial_receipt'), asset.toBytes()], programId);

const readGood = (r: BorshReader): DecodedMemorialGood => ({ usdCents: r.readU64(), name: r.readString(), uri: r.readString() });

export function decodeMemorialConfig(data: Uint8Array): DecodedMemorialConfig {
  const r = new BorshReader(data);
  r.expectDiscriminator([84, 222, 168, 225, 131, 96, 134, 174], 'MemorialConfig');
  r.readU8(); // bump
  return { candle: readGood(r), incense: readGood(r) };
}

export function decodeMemorial(address: PublicKey, data: Uint8Array): DecodedMemorial {
  const r = new BorshReader(data);
  r.expectDiscriminator([134, 156, 52, 135, 103, 21, 93, 66], 'Memorial');
  r.readU8(); // bump
  const memorialId = r.readPubkey();
  r.readU8(); // mode
  const voided = r.readU8() === 1;
  if (r.readBool()) r.readU8(); // the reason it was closed
  r.readPubkey(); // record_hash, 32 bytes
  const salesOpen = r.readBool();
  r.readI64(); // opened_at
  r.readU64(); // candles_free: not shown, see the note at the top
  const [offeringsHeld, heldLamports, offeringsReleased] = [r.readU64(), r.readU64(), r.readU64()];
  r.readPubkey(); // charity and its share: reserved, always empty
  r.readU16();
  const keeper = r.readPubkey();
  const [keeperBps, keeperDue] = [r.readU16(), r.readU64()];
  return {
    address, memorialId, voided, salesOpen, offeringsHeld, heldLamports, offeringsReleased,
    keeper: keeper.equals(PublicKey.default) ? null : keeper, keeperBps, keeperDue,
  };
}

const RECEIPT_BYTES = 130;

export function decodeMemorialReceipt(data: Uint8Array): DecodedMemorialReceipt {
  const r = new BorshReader(data);
  r.expectDiscriminator([188, 131, 78, 191, 36, 240, 162, 198], 'MemorialReceipt');
  r.readU8(); // bump
  return {
    memorial: r.readPubkey(),
    asset: r.readPubkey(),
    buyer: r.readPubkey(),
    kind: r.readU8() === 0 ? 'Candle' : 'Incense',
    lamports: r.readU64(),
    paidAt: r.readI64(),
    releaseFrom: r.readI64(),
  };
}

export interface MemorialOnChain {
  config: DecodedConfig;
  goods: DecodedMemorialConfig;
  memorial: DecodedMemorial;
  /** The chain's own clock, in seconds. */
  chainSeconds: bigint;
}

/**
 * Everything the page shows, read in ONE request, so all of it is from the same moment. `null` only when the chain says
 * this memorial isn't open. A failed or incomplete answer throws: "not open" and "couldn't be read" must never look alike
 * to someone whose payment waits here.
 */
export async function fetchMemorialOnChain(
  connection: Pick<Connection, 'getMultipleAccountsInfo'>,
  memorialId: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): Promise<MemorialOnChain | null> {
  const address = deriveMemorialPda(memorialId, programId);
  const [config, goods, memorial, clock] = await connection.getMultipleAccountsInfo(
    [deriveConfigPda(programId), deriveMemorialConfigPda(programId), address, SYSVAR_CLOCK_PUBKEY],
    'confirmed'
  );
  if (!memorial || !memorial.owner.equals(programId)) return null;
  if (!config || !goods || !clock) throw new Error('This memorial could not be read completely. Please try again.');
  const { candle, incense } = decodeMemorialConfig(goods.data);
  const own = (good: DecodedMemorialGood) => ({ ...good, uri: keepsakeLink(good.uri, memorialId) });
  return {
    config: decodeConfigAccount(config.data),
    goods: { candle: own(candle), incense: own(incense) },
    memorial: decodeMemorial(address, memorial.data),
    chainSeconds: new DataView(clock.data.buffer, clock.data.byteOffset, clock.data.byteLength).getBigInt64(32, true),
  };
}

/** Does any of Our memorials sell offerings right now? */
export async function anyMemorialOpen(
  connection: Pick<Connection, 'getMultipleAccountsInfo'>,
  programId: PublicKey = SHRINE_PROGRAM_ID
): Promise<boolean> {
  const addresses = Object.values(MEMORIALS).map((m) => deriveMemorialPda(new PublicKey(m.id), programId));
  const found = await connection.getMultipleAccountsInfo(addresses, 'confirmed');
  return found.some((account, i) => {
    if (!account?.owner.equals(programId)) return false;
    const { salesOpen, voided } = decodeMemorial(addresses[i], account.data);
    return salesOpen && !voided;
  });
}

/** The open receipts of one visitor, or everybody's (to see which prices are due for release). */
export async function fetchMemorialReceipts(
  connection: Pick<Connection, 'getProgramAccounts'>,
  buyer?: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): Promise<DecodedMemorialReceipt[]> {
  const found = await connection.getProgramAccounts(programId, {
    commitment: 'confirmed',
    filters: [{ dataSize: RECEIPT_BYTES }, ...(buyer ? [{ memcmp: { offset: 73, bytes: buyer.toBase58() } }] : [])],
  });
  return found.flatMap(({ account }) => {
    try {
      return [decodeMemorialReceipt(account.data)];
    } catch {
      return []; // another account type of the same size
    }
  });
}

const SLIPPAGE_BPS = 150n;
const CLAIM_KEEPER_SHARE = [190, 219, 254, 134, 58, 250, 234, 16];

export function buildMemorialOfferTx(params: {
  buyer: PublicKey;
  config: Pick<DecodedConfig, 'quoteSigner' | 'collection'>;
  goods: DecodedMemorialConfig;
  memorial: Pick<DecodedMemorial, 'address' | 'voided' | 'salesOpen'>;
  kind: MemorialOfferingKind;
  quote: SignedSolUsdQuote;
  assetKeypair?: Keypair;
  programId?: PublicKey;
}): { transaction: Transaction; assetKeypair: Keypair; priceLamports: bigint; maxLamports: bigint } {
  const { buyer, config, memorial, quote } = params;
  if (memorial.voided) throw new Error('This memorial is closed.');
  if (!memorial.salesOpen) throw new Error('Offerings are not on sale at this memorial.');
  if (quote.quoteSigner !== config.quoteSigner.toBase58()) throw new Error('Quote signer key does not match on-chain shrine config.');

  const programId = params.programId ?? SHRINE_PROGRAM_ID;
  const assetKeypair = params.assetKeypair ?? Keypair.generate();
  const good = params.kind === 'Candle' ? params.goods.candle : params.goods.incense;
  const priceLamports = usdCentsToLamports(good.usdCents, quote.solUsdMicro);
  const maxLamports = (priceLamports * (10_000n + SLIPPAGE_BPS)) / 10_000n;

  const offerIx = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: buyer, isSigner: true, isWritable: true },
      { pubkey: deriveConfigPda(programId), isSigner: false, isWritable: false },
      { pubkey: deriveMemorialConfigPda(programId), isSigner: false, isWritable: false },
      { pubkey: memorial.address, isSigner: false, isWritable: true },
      { pubkey: deriveMemorialEscrowPda(memorial.address, programId), isSigner: false, isWritable: true },
      { pubkey: deriveMemorialReceiptPda(assetKeypair.publicKey, programId), isSigner: false, isWritable: true },
      { pubkey: assetKeypair.publicKey, isSigner: true, isWritable: true },
      { pubkey: config.collection, isSigner: false, isWritable: true },
      { pubkey: deriveAuthorityPda(programId), isSigner: false, isWritable: false },
      { pubkey: INSTRUCTIONS_SYSVAR_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: MPL_CORE_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: toIxData(
      concatBytes([
        Uint8Array.from([3, 114, 137, 183, 148, 88, 35, 122, params.kind === 'Candle' ? 0 : 1]),
        u64LeBytes(quote.solUsdMicro),
        i64LeBytes(quote.expiresAt),
        u64LeBytes(maxLamports),
      ])
    ),
  });

  const transaction = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 120_000 }), // the most measured is 48,539
    // The signed price MUST directly precede the offering.
    Ed25519Program.createInstructionWithPublicKey({
      publicKey: config.quoteSigner.toBytes(),
      message: buildQuoteMessage(quote.solUsdMicro, quote.expiresAt),
      signature: quote.signature,
    }),
    offerIx
  );
  transaction.feePayer = buyer;
  return { transaction, assetKeypair, priceLamports, maxLamports };
}

export function buildMemorialRefundTx(params: {
  config: Pick<DecodedConfig, 'collection'>;
  receipt: Pick<DecodedMemorialReceipt, 'memorial' | 'asset' | 'buyer'>;
  programId?: PublicKey;
}): Transaction {
  const programId = params.programId ?? SHRINE_PROGRAM_ID;
  const { memorial, asset, buyer } = params.receipt;
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 80_000 }), // the most measured is 26,841
    new TransactionInstruction({
      programId,
      keys: [
        { pubkey: buyer, isSigner: true, isWritable: true },
        { pubkey: deriveConfigPda(programId), isSigner: false, isWritable: false },
        { pubkey: memorial, isSigner: false, isWritable: true },
        { pubkey: deriveMemorialEscrowPda(memorial, programId), isSigner: false, isWritable: true },
        { pubkey: deriveMemorialReceiptPda(asset, programId), isSigner: false, isWritable: true },
        { pubkey: asset, isSigner: false, isWritable: true },
        { pubkey: params.config.collection, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: MPL_CORE_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: toIxData(Uint8Array.from([193, 10, 246, 199, 165, 15, 34, 166])),
    })
  );
  tx.feePayer = buyer;
  return tx;
}

/** The keeper collects everything booked so far. The program refuses it when nothing is due. */
export function buildKeeperClaimTx(memorial: Pick<DecodedMemorial, 'address' | 'keeper'>, programId: PublicKey = SHRINE_PROGRAM_ID): Transaction {
  if (!memorial.keeper) throw new Error('This memorial has no keeper.');
  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 40_000 }),
    new TransactionInstruction({
      programId,
      keys: [
        { pubkey: memorial.keeper, isSigner: true, isWritable: true },
        { pubkey: memorial.address, isSigner: false, isWritable: true },
        { pubkey: deriveMemorialEscrowPda(memorial.address, programId), isSigner: false, isWritable: true },
      ],
      data: toIxData(Uint8Array.from(CLAIM_KEEPER_SHARE)),
    })
  );
  tx.feePayer = memorial.keeper;
  return tx;
}

/** What can happen to a payment now. `chainSeconds` is the chain's clock: a visitor's own clock may be wrong. */
export function receiptState(
  receipt: Pick<DecodedMemorialReceipt, 'releaseFrom'>,
  memorial: Pick<DecodedMemorial, 'voided'>,
  chainSeconds: bigint
): 'waiting' | 'due' | 'refundable' {
  if (memorial.voided) return 'refundable';
  return chainSeconds < receipt.releaseFrom ? 'waiting' : 'due';
}

/** Metaplex Core's own fee per NFT, which stays with the network when the NFT is burned (measured 19 Dec 2026). */
export const CORE_ASSET_FEE = 1_500_000n;
export const SIGNATURE_FEE = 5_000n;
/**
 * An mpl-core NFT in a collection, without its name and link: 75 bytes, and 105 for the two permanent rights that bind it to
 * its giver (measured with the real Core program on 23 Dec 2026).
 */
const NFT_BASE_BYTES = 75 + 105;

export interface OfferingCosts {
  /** On top of the payment itself, at the moment of buying: the NFT, its receipt, Core's fee, three signatures. */
  network: bigint;
  /** The part of `network` that comes back to the buyer when the payment is released or returned (the receipt). */
  comesBack: bigint;
  /** What the network keeps when a closed memorial gives the payment back. */
  keptOnReturn: bigint;
}

/**
 * The network's costs at today's rent. Throws when the rent can't be read: the visitor never sees an invented figure. (If
 * rent goes down before a return, the older rent of the NFT's account stays behind too, so the texts say "about".)
 */
export async function fetchOfferingCosts(
  connection: Pick<Connection, 'getMinimumBalanceForRentExemption'>,
  good: Pick<DecodedMemorialGood, 'name' | 'uri'>
): Promise<OfferingCosts> {
  const text = new TextEncoder();
  const sizes = [NFT_BASE_BYTES + text.encode(good.name).length + text.encode(good.uri).length, RECEIPT_BYTES, 1];
  const rents = await Promise.all(sizes.map((size) => connection.getMinimumBalanceForRentExemption(size, 'confirmed')));
  if (!rents.every((r) => r > 0)) throw new Error("Today's rent could not be read. Please try again.");
  const [nft, receipt, stub] = rents.map(BigInt);
  return {
    network: nft + receipt + CORE_ASSET_FEE + 3n * SIGNATURE_FEE,
    comesBack: receipt,
    keptOnReturn: CORE_ASSET_FEE + 4n * SIGNATURE_FEE + stub, // three signatures to buy, one to take it back
  };
}

/**
 * To 0.0001: a cost is rounded up, money someone can collect is rounded down, so no text promises more than is true.
 * "test SOL" while the site runs on devnet.
 */
export const testSol = (lamports: bigint, round: 'up' | 'down' = 'up') =>
  `${(Number((lamports + (round === 'up' ? 99_999n : 0n)) / 100_000n) / 10_000).toFixed(4)} test SOL`;

/** Beside the button. While the SOL rate isn't known, the SOL amount is left out instead of guessed. */
export function offeringCostLine(usdCents: bigint, usdPerSol: number | null, network: bigint): string {
  const inSol = usdPerSol === null ? '' : ` about ${testSol(BigInt(Math.ceil((Number(usdCents) * 1e7) / usdPerSol)))},`;
  return `$${(Number(usdCents) / 100).toFixed(2)},${inSol} plus about ${testSol(network)} in network costs.`;
}

/** The text a visitor reads and agrees to BEFORE paying (the wording waits for Arhmagos). */
export function finalSaleNotice(memorial: Pick<DecodedMemorial, 'keeper'>, keptOnReturn: bigint): string {
  const to = memorial.keeper ? 'the keeper of this memorial and to godsare.fun' : 'godsare.fun';
  return (
    `This is final and can't be returned. Your payment waits at least ${MEMORIAL_WAIT_DAYS} days, then goes to ${to}. It isn't a donation. ` +
    `If We close this memorial before that, You can take Your payment back. If You do, the keepsake is burned, and the network keeps about ${testSol(keptOnReturn)}.`
  );
}
