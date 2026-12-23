import {
  ComputeBudgetProgram,
  Ed25519Program,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  type Connection,
} from '@solana/web3.js';
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  DEVNET_RELICS_COLLECTION,
  HIDDEN_LISTINGS,
  INSTRUCTIONS_SYSVAR_ID,
  MPL_CORE_PROGRAM_ID,
  SHRINE_PROGRAM_ID,
  SPL_TOKEN_2022_PROGRAM_ID,
  SPL_TOKEN_PROGRAM_ID,
  devnetExplorerUrl,
} from '../config/shrine';
import type { AltarRelicItem } from '../scene/types';
import {
  cardFromMetadata,
  cardTierToValue,
  fetchCoreJsonMetadata,
  normalizeAssetUri,
} from './cardMetadata';
import type { SignedSolUsdQuote } from './workerApi';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const SEED_CONFIG = textEncoder.encode('config');
const SEED_AUTHORITY = textEncoder.encode('authority');
const SEED_SPACE = textEncoder.encode('space');
const SEED_GRACE = textEncoder.encode('grace');
const SEED_CURVE_VAULT = textEncoder.encode('curve_vault');
const SEED_RESERVE_VAULT = textEncoder.encode('reserve_vault');
const SEED_TITHE_VAULT = textEncoder.encode('tithe_vault');
const SEED_ITEM = textEncoder.encode('item');
const SEED_CREATOR = textEncoder.encode('creator');
const SEED_WORSHIPPER = textEncoder.encode('worshipper');

const QUOTE_DOMAIN = textEncoder.encode('godsarefun:solusd:v1');

const IX_DISC_OPEN_SHRINE = Uint8Array.from([48, 250, 59, 145, 58, 100, 207, 1]);
const IX_DISC_PRAY = Uint8Array.from([88, 246, 56, 141, 43, 59, 70, 148]);
const IX_DISC_LIST_ITEM = Uint8Array.from([174, 245, 22, 211, 228, 103, 121, 13]);
const IX_DISC_BUY = Uint8Array.from([102, 6, 61, 18, 1, 218, 235, 234]);

const ACC_DISC_CONFIG = [155, 12, 170, 224, 30, 250, 204, 130];
const ACC_DISC_SPACE_STATE = [99, 165, 59, 158, 149, 129, 101, 195];
const ACC_DISC_ITEM = [92, 157, 163, 130, 72, 254, 86, 216];
const ACC_DISC_WORSHIPPER = [189, 99, 73, 228, 125, 113, 70, 103];

const BPS = 10_000n;
const LAMPORTS_PER_SOL_BIGINT = 1_000_000_000n;
const SECONDS_PER_DAY = 86_400;
/** One getMultipleAccountsInfo call reads at most 100 accounts: the newest 100 items are shown. */
const MAX_ITEMS_SCAN = 100;

export type ShrineItemKind = 'Offering' | 'Relic';
export type ShrineDestination = 'Keep' | 'Offer' | 'Gift';

export interface DecodedCurveConfig {
  supplyRaw: bigint;
  reserveBps: number;
  curveTokens: bigint;
  reserveTokens: bigint;
  vSol0: bigint;
  vTok0: bigint;
  feeBps: number;
}

export interface DecodedParams {
  burnBps: number;
  titheBps: number;
  keeperBps: number;
  effortPerPrayer: bigint;
  dailyEffortCap: bigint;
  astralPerPrayerMilli: bigint;
  prayerPowerCents: bigint;
}

export interface DecodedConfig {
  admin: PublicKey;
  treasury: PublicKey;
  quoteSigner: PublicKey;
  collection: PublicKey;
  curve: DecodedCurveConfig;
  params: DecodedParams;
  bump: number;
  authorityBump: number;
}

export interface DecodedRing30 {
  day: bigint;
  buckets: bigint[];
}

export interface DecodedSpaceState {
  address: PublicKey;
  opened: boolean;
  bump: number;
  kind: 'Temple' | 'Shrine';
  keeper: PublicKey;
  spaceId: PublicKey;
  graceMint: PublicKey;
  symbol: string;
  curve: DecodedCurveConfig;
  params: DecodedParams;
  vSol: bigint;
  vTok: bigint;
  solReserve: bigint;
  tokensSold: bigint;
  reserveCommitted: bigint;
  effortDay: bigint;
  effortToday: bigint;
  nextItemId: bigint;
  tpCents: bigint;
  paidCentsTotal: bigint;
  prayersTotal: bigint;
  burnedRaw: bigint;
  paid30d: DecodedRing30;
  prayerCents30d: DecodedRing30;
}

export interface DecodedItem {
  address: PublicKey;
  bump: number;
  space: PublicKey;
  itemId: bigint;
  kind: ShrineItemKind;
  usdCents: bigint;
  creator: PublicKey;
  name: string;
  uri: string;
  sold: bigint;
  active: boolean;
}

export interface DecodedWorshipper {
  address: PublicKey;
  bump: number;
  space: PublicKey;
  wallet: PublicKey;
  lastPrayerDay: bigint;
  prayers: bigint;
  unvestedEffort: bigint;
  astralMilli: bigint;
  paidCentsTotal: bigint;
  paid30d: DecodedRing30;
}

export interface DecodedCoreAsset {
  pubkey: PublicKey;
  owner: PublicKey;
  collection: PublicKey | null;
  name: string;
  uri: string;
}

export interface AltarHoldingEntry {
  asset: DecodedCoreAsset;
  explorerUrl: string;
  item: AltarRelicItem;
}

export interface OnChainSpaceBundle {
  config: DecodedConfig | null;
  space: DecodedSpaceState | null;
  isTokenMintOnDevnet: boolean;
  items: DecodedItem[];
  worshipper: DecodedWorshipper | null;
  spaceHoldings: AltarHoldingEntry[];
}

// ---------------------------------------------------------------------------
// PDA derivations
// ---------------------------------------------------------------------------

function u64LeBytes(value: bigint): Uint8Array {
  const buf = new Uint8Array(8);
  new DataView(buf.buffer).setBigUint64(0, value, true);
  return buf;
}

function i64LeBytes(value: bigint): Uint8Array {
  const buf = new Uint8Array(8);
  new DataView(buf.buffer).setBigInt64(0, value, true);
  return buf;
}

export function deriveConfigPda(programId: PublicKey = SHRINE_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([SEED_CONFIG], programId)[0];
}

export function deriveAuthorityPda(programId: PublicKey = SHRINE_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([SEED_AUTHORITY], programId)[0];
}

export function deriveSpacePda(
  spaceId: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): PublicKey {
  return PublicKey.findProgramAddressSync([SEED_SPACE, spaceId.toBytes()], programId)[0];
}

export function deriveGraceMintPda(
  spacePda: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): PublicKey {
  return PublicKey.findProgramAddressSync([SEED_GRACE, spacePda.toBytes()], programId)[0];
}

export function deriveCurveVaultPda(
  spacePda: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): PublicKey {
  return PublicKey.findProgramAddressSync([SEED_CURVE_VAULT, spacePda.toBytes()], programId)[0];
}

export function deriveReserveVaultPda(
  spacePda: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): PublicKey {
  return PublicKey.findProgramAddressSync([SEED_RESERVE_VAULT, spacePda.toBytes()], programId)[0];
}

export function deriveTitheVaultPda(
  spacePda: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): PublicKey {
  return PublicKey.findProgramAddressSync([SEED_TITHE_VAULT, spacePda.toBytes()], programId)[0];
}

export function deriveItemPda(
  spacePda: PublicKey,
  itemId: bigint,
  programId: PublicKey = SHRINE_PROGRAM_ID
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [SEED_ITEM, spacePda.toBytes(), u64LeBytes(itemId)],
    programId
  )[0];
}

export function deriveCreatorPda(
  creatorWallet: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): PublicKey {
  return PublicKey.findProgramAddressSync([SEED_CREATOR, creatorWallet.toBytes()], programId)[0];
}

export function deriveWorshipperPda(
  spacePda: PublicKey,
  wallet: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [SEED_WORSHIPPER, spacePda.toBytes(), wallet.toBytes()],
    programId
  )[0];
}

export function deriveAssociatedTokenAddress(owner: PublicKey, mint: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [owner.toBytes(), SPL_TOKEN_PROGRAM_ID.toBytes(), mint.toBytes()],
    ASSOCIATED_TOKEN_PROGRAM_ID
  )[0];
}

// ---------------------------------------------------------------------------
// Borsh reader & writer
// ---------------------------------------------------------------------------

class BorshReader {
  private readonly view: DataView;
  private readonly bytes: Uint8Array;
  private offset = 0;

  constructor(data: Uint8Array) {
    this.bytes = data;
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }

  get remaining(): number {
    return this.bytes.length - this.offset;
  }

  expectDiscriminator(expected: readonly number[], label: string): void {
    if (this.remaining < 8) {
      throw new Error(`${label} account is too short`);
    }
    for (let i = 0; i < 8; i += 1) {
      if (this.bytes[this.offset + i] !== expected[i]) {
        throw new Error(`Invalid ${label} account discriminator`);
      }
    }
    this.offset += 8;
  }

  readU8(): number {
    this.ensure(1);
    const val = this.view.getUint8(this.offset);
    this.offset += 1;
    return val;
  }

  readBool(): boolean {
    return this.readU8() !== 0;
  }

  readU16(): number {
    this.ensure(2);
    const val = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return val;
  }

  readU32(): number {
    this.ensure(4);
    const val = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return val;
  }

  readU64(): bigint {
    this.ensure(8);
    const val = this.view.getBigUint64(this.offset, true);
    this.offset += 8;
    return val;
  }

  readI64(): bigint {
    this.ensure(8);
    const val = this.view.getBigInt64(this.offset, true);
    this.offset += 8;
    return val;
  }

  readPubkey(): PublicKey {
    this.ensure(32);
    const slice = this.bytes.subarray(this.offset, this.offset + 32);
    this.offset += 32;
    return new PublicKey(slice);
  }

  readString(): string {
    const len = this.readU32();
    this.ensure(len);
    const slice = this.bytes.subarray(this.offset, this.offset + len);
    this.offset += len;
    return textDecoder.decode(slice);
  }

  private ensure(needed: number): void {
    if (this.offset + needed > this.bytes.length) {
      throw new Error(`Unexpected EOF reading ${needed} bytes at offset ${this.offset}`);
    }
  }
}

function readCurveConfig(r: BorshReader): DecodedCurveConfig {
  return {
    supplyRaw: r.readU64(),
    reserveBps: r.readU16(),
    curveTokens: r.readU64(),
    reserveTokens: r.readU64(),
    vSol0: r.readU64(),
    vTok0: r.readU64(),
    feeBps: r.readU16(),
  };
}

function readParams(r: BorshReader): DecodedParams {
  return {
    burnBps: r.readU16(),
    titheBps: r.readU16(),
    keeperBps: r.readU16(),
    effortPerPrayer: r.readU64(),
    dailyEffortCap: r.readU64(),
    astralPerPrayerMilli: r.readU64(),
    prayerPowerCents: r.readU64(),
  };
}

function readRing30(r: BorshReader): DecodedRing30 {
  const day = r.readI64();
  const buckets: bigint[] = [];
  for (let i = 0; i < 30; i += 1) {
    buckets.push(r.readU64());
  }
  return { day, buckets };
}

export function decodeConfigAccount(data: Uint8Array): DecodedConfig {
  const r = new BorshReader(data);
  r.expectDiscriminator(ACC_DISC_CONFIG, 'Config');
  return {
    admin: r.readPubkey(),
    treasury: r.readPubkey(),
    quoteSigner: r.readPubkey(),
    collection: r.readPubkey(),
    curve: readCurveConfig(r),
    params: readParams(r),
    bump: r.readU8(),
    authorityBump: r.readU8(),
  };
}

export function decodeSpaceStateAccount(address: PublicKey, data: Uint8Array): DecodedSpaceState {
  const r = new BorshReader(data);
  r.expectDiscriminator(ACC_DISC_SPACE_STATE, 'SpaceState');
  const opened = r.readBool();
  const bump = r.readU8();
  const kindByte = r.readU8();
  const kind = kindByte === 0 ? 'Temple' : 'Shrine';
  return {
    address,
    opened,
    bump,
    kind,
    keeper: r.readPubkey(),
    spaceId: r.readPubkey(),
    graceMint: r.readPubkey(),
    symbol: r.readString(),
    curve: readCurveConfig(r),
    params: readParams(r),
    vSol: r.readU64(),
    vTok: r.readU64(),
    solReserve: r.readU64(),
    tokensSold: r.readU64(),
    reserveCommitted: r.readU64(),
    effortDay: r.readI64(),
    effortToday: r.readU64(),
    nextItemId: r.readU64(),
    tpCents: r.readU64(),
    paidCentsTotal: r.readU64(),
    prayersTotal: r.readU64(),
    burnedRaw: r.readU64(),
    paid30d: readRing30(r),
    prayerCents30d: readRing30(r),
  };
}

export function decodeItemAccount(address: PublicKey, data: Uint8Array): DecodedItem {
  const r = new BorshReader(data);
  r.expectDiscriminator(ACC_DISC_ITEM, 'Item');
  const bump = r.readU8();
  const space = r.readPubkey();
  const itemId = r.readU64();
  const kindByte = r.readU8();
  return {
    address,
    bump,
    space,
    itemId,
    kind: kindByte === 0 ? 'Offering' : 'Relic',
    usdCents: r.readU64(),
    creator: r.readPubkey(),
    name: r.readString(),
    uri: r.readString(),
    sold: r.readU64(),
    active: r.readBool(),
  };
}

export function decodeWorshipperAccount(address: PublicKey, data: Uint8Array): DecodedWorshipper {
  const r = new BorshReader(data);
  r.expectDiscriminator(ACC_DISC_WORSHIPPER, 'Worshipper');
  return {
    address,
    bump: r.readU8(),
    space: r.readPubkey(),
    wallet: r.readPubkey(),
    lastPrayerDay: r.readI64(),
    prayers: r.readU64(),
    unvestedEffort: r.readU64(),
    astralMilli: r.readU64(),
    paidCentsTotal: r.readU64(),
    paid30d: readRing30(r),
  };
}

export function decodeCoreAssetV1(pubkey: PublicKey, data: Uint8Array): DecodedCoreAsset | null {
  if (data.length < 75 || data[0] !== 1) {
    return null;
  }
  const owner = new PublicKey(data.subarray(1, 33));
  const uaTag = data[33];
  let offset = 34;
  let collection: PublicKey | null = null;
  if (uaTag === 1 || uaTag === 2) {
    if (offset + 32 > data.length) return null;
    if (uaTag === 2) {
      collection = new PublicKey(data.subarray(offset, offset + 32));
    }
    offset += 32;
  }
  if (offset + 4 > data.length) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const nameLen = view.getUint32(offset, true);
  offset += 4;
  if (offset + nameLen + 4 > data.length) return null;
  const name = textDecoder.decode(data.subarray(offset, offset + nameLen));
  offset += nameLen;
  const uriLen = view.getUint32(offset, true);
  offset += 4;
  if (offset + uriLen > data.length) return null;
  const uri = textDecoder.decode(data.subarray(offset, offset + uriLen));
  return { pubkey, owner, collection, name, uri };
}

/**
 * Matches `spaces.rs::is_token_mint`: SPL Token 82B or Token-2022 mint account.
 */
export function isValidDevnetMintAccount(owner: PublicKey, data: Uint8Array): boolean {
  if (owner.equals(SPL_TOKEN_PROGRAM_ID)) {
    return data.length === 82 && data[45] === 1;
  }
  if (owner.equals(SPL_TOKEN_2022_PROGRAM_ID)) {
    return (data.length === 82 || (data.length > 165 && data[165] === 1)) && data[45] === 1;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Math, validation & quote message helpers
// ---------------------------------------------------------------------------

/**
 * Matches `math.rs::usd_cents_to_lamports`: rounded up so seller side receives full list value.
 */
export function usdCentsToLamports(usdCents: bigint, solUsdMicro: bigint): bigint {
  if (usdCents <= 0n || solUsdMicro <= 0n) {
    throw new Error('Invalid USD cents or SOL/USD rate');
  }
  const num = usdCents * 10_000n * LAMPORTS_PER_SOL_BIGINT;
  return (num + solUsdMicro - 1n) / solUsdMicro;
}

/**
 * Matches `math.rs::fee_on`: floored curve fee on top of item value.
 */
export function feeOnLamports(valueLamports: bigint, feeBps: number): bigint {
  return (valueLamports * BigInt(feeBps)) / BPS;
}

export function computeBuyMaxLamports(
  usdCents: bigint,
  solUsdMicro: bigint,
  feeBps: number,
  slippageBps = 100
): bigint {
  const value = usdCentsToLamports(usdCents, solUsdMicro);
  const fee = feeOnLamports(value, feeBps);
  const total = value + fee;
  return total + (total * BigInt(slippageBps)) / BPS;
}

export function buildQuoteMessage(solUsdMicro: bigint, expiresAt: bigint): Uint8Array {
  const out = new Uint8Array(36);
  out.set(QUOTE_DOMAIN, 0);
  const view = new DataView(out.buffer);
  view.setBigUint64(20, solUsdMicro, true);
  view.setBigInt64(28, expiresAt, true);
  return out;
}

export function currentUtcDay(nowMs: number = Date.now()): bigint {
  return BigInt(Math.floor(nowMs / 1000 / SECONDS_PER_DAY));
}

export function validateListItemInput(
  name: string,
  uri: string,
  usdCents: bigint
): string | null {
  const trimmedName = name.trim();
  if (!trimmedName || textEncoder.encode(name).length > 32) {
    return 'Name must be 1–32 bytes.';
  }
  if (
    !uri ||
    textEncoder.encode(uri).length > 200 ||
    /\s/.test(uri) ||
    !['https://', 'ar://', 'ipfs://'].some((p) => uri.startsWith(p) && uri.length > p.length)
  ) {
    return 'URI must start with https://, ar://, or ipfs:// (1–200 chars, no spaces).';
  }
  if (usdCents <= 0n || usdCents > 100_000_000n) {
    return 'USD cost must be between $0.01 and $1,000,000.';
  }
  return null;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function encodeBorshString(value: string): Uint8Array {
  const raw = textEncoder.encode(value);
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, raw.length, true);
  return concatBytes([len, raw]);
}

// ---------------------------------------------------------------------------
// Instruction & transaction builders
// ---------------------------------------------------------------------------

type IxData = NonNullable<ConstructorParameters<typeof TransactionInstruction>[0]['data']>;

function toIxData(bytes: Uint8Array): IxData {
  const g = globalThis as { Buffer?: { from(input: Uint8Array): unknown } };
  return (g.Buffer ? g.Buffer.from(bytes) : bytes) as IxData;
}

export function createAssociatedTokenAccountIdempotentIx(
  payer: PublicKey,
  owner: PublicKey,
  mint: PublicKey
): TransactionInstruction {
  const ata = deriveAssociatedTokenAddress(owner, mint);
  return new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SPL_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: toIxData(Uint8Array.from([1])),
  });
}

export function buildOpenShrineIx(
  payer: PublicKey,
  tokenMint: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): TransactionInstruction {
  const config = deriveConfigPda(programId);
  const spaceState = deriveSpacePda(tokenMint, programId);
  const graceMint = deriveGraceMintPda(spaceState, programId);
  const curveVault = deriveCurveVaultPda(spaceState, programId);
  const reserveVault = deriveReserveVaultPda(spaceState, programId);
  const titheVault = deriveTitheVaultPda(spaceState, programId);

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: config, isSigner: false, isWritable: false },
      { pubkey: tokenMint, isSigner: false, isWritable: false },
      { pubkey: spaceState, isSigner: false, isWritable: true },
      { pubkey: graceMint, isSigner: false, isWritable: true },
      { pubkey: curveVault, isSigner: false, isWritable: true },
      { pubkey: reserveVault, isSigner: false, isWritable: true },
      { pubkey: titheVault, isSigner: false, isWritable: true },
      { pubkey: SPL_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: toIxData(IX_DISC_OPEN_SHRINE),
  });
}

export function buildPrayIx(
  wallet: PublicKey,
  spaceId: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): TransactionInstruction {
  const spaceState = deriveSpacePda(spaceId, programId);
  const worshipper = deriveWorshipperPda(spaceState, wallet, programId);

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: wallet, isSigner: true, isWritable: true },
      { pubkey: spaceState, isSigner: false, isWritable: true },
      { pubkey: worshipper, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: toIxData(IX_DISC_PRAY),
  });
}

export function buildOpenAndPrayTx(params: {
  wallet: PublicKey;
  spaceId: PublicKey;
  spaceAlreadyOpen: boolean;
  rentTopUp?: TransactionInstruction | null;
  programId?: PublicKey;
}): Transaction {
  const programId = params.programId ?? SHRINE_PROGRAM_ID;
  const tx = new Transaction();
  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: params.spaceAlreadyOpen ? 100_000 : 280_000 }));
  if (!params.spaceAlreadyOpen) {
    tx.add(buildOpenShrineIx(params.wallet, params.spaceId, programId));
  }
  if (params.rentTopUp) tx.add(params.rentTopUp);
  tx.add(buildPrayIx(params.wallet, params.spaceId, programId));
  tx.feePayer = params.wallet;
  return tx;
}

type RentReader = Pick<Connection, 'getAccountInfo' | 'getMinimumBalanceForRentExemption'>;

/**
 * The transfer that brings a program account up to today's rent, or null when it needs none.
 *
 * Solana's rent moves (6,960 -> 2,575 lamports per byte in Dec 2026, and SIMD-0438 is the network's prepared way back).
 * The program re-checks it on every use of an `init_if_needed` account, so once rent goes up, an account made while it
 * was lower is refused (Anchor 2005, ConstraintRentExempt) and its owner is locked out. A plain transfer in front, in
 * the same transaction, is enough. It must be the whole gap: one lamport less and the program still refuses.
 *
 * When the rent can't be read it answers null: the action goes out without a top-up instead of being stopped here.
 */
export async function buildRentTopUpIx(
  connection: RentReader,
  payer: PublicKey,
  account: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): Promise<TransactionInstruction | null> {
  try {
    const info = await connection.getAccountInfo(account, 'confirmed');
    // Not created yet: the program creates it at the current rent.
    if (!info || !info.owner.equals(programId)) return null;
    const gap = (await connection.getMinimumBalanceForRentExemption(info.data.length, 'confirmed')) - info.lamports;
    return gap > 0 ? SystemProgram.transfer({ fromPubkey: payer, toPubkey: account, lamports: gap }) : null;
  } catch {
    return null;
  }
}

/** The prayer as the page sends it: with the visitor's own record brought up to today's rent when it is short. */
export async function preparePrayTx(
  connection: RentReader,
  params: { wallet: PublicKey; spaceId: PublicKey; spaceAlreadyOpen: boolean; programId?: PublicKey }
): Promise<Transaction> {
  const programId = params.programId ?? SHRINE_PROGRAM_ID;
  const worshipper = deriveWorshipperPda(deriveSpacePda(params.spaceId, programId), params.wallet, programId);
  const rentTopUp = await buildRentTopUpIx(connection, params.wallet, worshipper, programId);
  return buildOpenAndPrayTx({ ...params, rentTopUp });
}

export function buildListItemIx(params: {
  creator: PublicKey;
  spaceId: PublicKey;
  nextItemId: bigint;
  kind: ShrineItemKind;
  usdCents: bigint;
  name: string;
  uri: string;
  programId?: PublicKey;
}): TransactionInstruction {
  const err = validateListItemInput(params.name, params.uri, params.usdCents);
  if (err) {
    throw new Error(err);
  }
  const programId = params.programId ?? SHRINE_PROGRAM_ID;
  const spaceState = deriveSpacePda(params.spaceId, programId);
  const item = deriveItemPda(spaceState, params.nextItemId, programId);
  const creatorStats = deriveCreatorPda(params.creator, programId);

  const kindByte = Uint8Array.from([params.kind === 'Offering' ? 0 : 1]);
  const data = concatBytes([
    IX_DISC_LIST_ITEM,
    kindByte,
    u64LeBytes(params.usdCents),
    encodeBorshString(params.name),
    encodeBorshString(params.uri),
  ]);

  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: params.creator, isSigner: true, isWritable: true },
      { pubkey: spaceState, isSigner: false, isWritable: true },
      { pubkey: item, isSigner: false, isWritable: true },
      { pubkey: creatorStats, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: toIxData(data),
  });
}

/** The listing as the pages send it: with the creator's own record brought up to today's rent when it is short. */
export async function prepareListItemTx(
  connection: RentReader,
  params: Parameters<typeof buildListItemIx>[0]
): Promise<Transaction> {
  const programId = params.programId ?? SHRINE_PROGRAM_ID;
  const listIx = buildListItemIx(params);
  const rentTopUp = await buildRentTopUpIx(connection, params.creator, deriveCreatorPda(params.creator, programId), programId);
  const tx = new Transaction();
  if (rentTopUp) tx.add(rentTopUp);
  tx.add(listIx);
  tx.feePayer = params.creator;
  return tx;
}

function destinationByte(kind: ShrineItemKind, destination: ShrineDestination): number {
  if (destination === 'Keep') return 0;
  if (kind === 'Offering' && destination === 'Offer') return 1;
  if (kind === 'Relic' && destination === 'Gift') return 2;
  throw new Error('Offerings can be Kept or Offered; Relics can be Kept or Gifted.');
}

const MAX_LEGACY_TX_BYTES = 1232;

function fitsLegacyTxMtu(tx: Transaction): boolean {
  const prevBlockhash = tx.recentBlockhash;
  try {
    tx.recentBlockhash = PublicKey.default.toBase58();
    const serialized = tx.serialize({
      requireAllSignatures: false,
      verifySignatures: false,
    });
    return serialized.length <= MAX_LEGACY_TX_BYTES;
  } catch {
    return false;
  } finally {
    tx.recentBlockhash = prevBlockhash;
  }
}

/** The Grace token accounts a buy pays: the keeper (the treasury when there is none), the creator, the treasury. */
export function recipientAtaKeys(
  config: Pick<DecodedConfig, 'treasury'>,
  space: Pick<DecodedSpaceState, 'keeper' | 'graceMint'>,
  item: Pick<DecodedItem, 'creator'>
): PublicKey[] {
  const hasKeeper = !space.keeper.equals(PublicKey.default);
  const keeperOwner = hasKeeper ? space.keeper : config.treasury;
  const unique = new Map<string, PublicKey>();
  for (const owner of [keeperOwner, item.creator, config.treasury]) {
    const ata = deriveAssociatedTokenAddress(owner, space.graceMint);
    unique.set(ata.toBase58(), ata);
  }
  return Array.from(unique.values());
}

export async function fetchExistingRecipientAtas(
  connection: Connection,
  config: DecodedConfig,
  space: DecodedSpaceState,
  item: DecodedItem
): Promise<Set<string>> {
  const keys = recipientAtaKeys(config, space, item);
  const infos = await connection.getMultipleAccountsInfo(keys, 'confirmed');
  const existing = new Set<string>();
  for (let i = 0; i < keys.length; i += 1) {
    if (infos[i]) {
      existing.add(keys[i].toBase58());
    }
  }
  return existing;
}

export function buildBuyTx(params: {
  buyer: PublicKey;
  config: DecodedConfig;
  space: DecodedSpaceState;
  item: DecodedItem;
  destination: ShrineDestination;
  quote: SignedSolUsdQuote;
  /** From `buildRentTopUpIx` for the buyer's record at this space. Required, so that no page can forget it. */
  rentTopUp: TransactionInstruction | null;
  existingAtas?: ReadonlySet<string>;
  assetKeypair?: Keypair;
  slippageBps?: number;
  programId?: PublicKey;
}): {
  prepTransaction: Transaction | null;
  transaction: Transaction;
  assetKeypair: Keypair;
  maxLamports: bigint;
} {
  const programId = params.programId ?? SHRINE_PROGRAM_ID;
  const assetKeypair = params.assetKeypair ?? Keypair.generate();

  if (params.quote.quoteSigner !== params.config.quoteSigner.toBase58()) {
    throw new Error('Quote signer key does not match on-chain shrine config.');
  }

  const dest = destinationByte(params.item.kind, params.destination);
  const maxLamports = computeBuyMaxLamports(
    params.item.usdCents,
    params.quote.solUsdMicro,
    params.space.curve.feeBps,
    params.slippageBps ?? 150
  );

  const configPda = deriveConfigPda(programId);
  const authorityPda = deriveAuthorityPda(programId);
  const spacePda = params.space.address;
  const itemPda = params.item.address;
  const creatorStatsPda = deriveCreatorPda(params.item.creator, programId);
  const worshipperPda = deriveWorshipperPda(spacePda, params.buyer, programId);
  const curveVaultPda = deriveCurveVaultPda(spacePda, programId);
  const titheVaultPda = deriveTitheVaultPda(spacePda, programId);

  const hasKeeper = !params.space.keeper.equals(PublicKey.default);
  const keeperOwner = hasKeeper ? params.space.keeper : params.config.treasury;

  const keeperAta = deriveAssociatedTokenAddress(keeperOwner, params.space.graceMint);
  const creatorAta = deriveAssociatedTokenAddress(params.item.creator, params.space.graceMint);
  const treasuryAta = deriveAssociatedTokenAddress(params.config.treasury, params.space.graceMint);

  const uniqueMissingOwners = new Map<string, PublicKey>();
  for (const owner of [keeperOwner, params.item.creator, params.config.treasury]) {
    const ataKey = deriveAssociatedTokenAddress(owner, params.space.graceMint).toBase58();
    if (!params.existingAtas?.has(ataKey)) {
      uniqueMissingOwners.set(owner.toBase58(), owner);
    }
  }

  const missingAtaIxs = Array.from(uniqueMissingOwners.values()).map((owner) =>
    createAssociatedTokenAccountIdempotentIx(params.buyer, owner, params.space.graceMint)
  );

  const computeIx = ComputeBudgetProgram.setComputeUnitLimit({ units: 300_000 });

  // Ed25519 quote verification instruction MUST directly precede `buy`.
  const message = buildQuoteMessage(params.quote.solUsdMicro, params.quote.expiresAt);
  const ed25519Ix = Ed25519Program.createInstructionWithPublicKey({
    publicKey: params.config.quoteSigner.toBytes(),
    message,
    signature: params.quote.signature,
  });

  const buyData = concatBytes([
    IX_DISC_BUY,
    u64LeBytes(params.item.itemId),
    Uint8Array.from([dest]),
    u64LeBytes(params.quote.solUsdMicro),
    i64LeBytes(params.quote.expiresAt),
    u64LeBytes(maxLamports),
  ]);

  const buyIx = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: params.buyer, isSigner: true, isWritable: true },
      { pubkey: configPda, isSigner: false, isWritable: false },
      { pubkey: spacePda, isSigner: false, isWritable: true },
      { pubkey: itemPda, isSigner: false, isWritable: true },
      { pubkey: creatorStatsPda, isSigner: false, isWritable: true },
      { pubkey: worshipperPda, isSigner: false, isWritable: true },
      { pubkey: params.space.graceMint, isSigner: false, isWritable: true },
      { pubkey: curveVaultPda, isSigner: false, isWritable: true },
      { pubkey: titheVaultPda, isSigner: false, isWritable: true },
      { pubkey: params.config.treasury, isSigner: false, isWritable: true },
      { pubkey: assetKeypair.publicKey, isSigner: true, isWritable: true },
      { pubkey: params.config.collection, isSigner: false, isWritable: true },
      { pubkey: authorityPda, isSigner: false, isWritable: false },
      { pubkey: INSTRUCTIONS_SYSVAR_ID, isSigner: false, isWritable: false },
      { pubkey: SPL_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: MPL_CORE_PROGRAM_ID, isSigner: false, isWritable: false },
      // remaining_accounts in exact order: [keeperATA, creatorATA, treasuryATA]
      { pubkey: keeperAta, isSigner: false, isWritable: true },
      { pubkey: creatorAta, isSigner: false, isWritable: true },
      { pubkey: treasuryAta, isSigner: false, isWritable: true },
    ],
    data: toIxData(buyData),
  });

  // In front of the quote (which must directly precede `buy`), and always in the purchase itself, never in the
  // preparation step: a visitor who stops halfway has paid nothing extra.
  const topUpIxs = params.rentTopUp ? [params.rentTopUp] : [];
  const combinedTx = new Transaction();
  combinedTx.add(computeIx, ...topUpIxs, ...missingAtaIxs, ed25519Ix, buyIx);
  combinedTx.feePayer = params.buyer;

  if (missingAtaIxs.length === 0 || fitsLegacyTxMtu(combinedTx)) {
    return { prepTransaction: null, transaction: combinedTx, assetKeypair, maxLamports };
  }

  const prepTransaction = new Transaction();
  prepTransaction.add(...missingAtaIxs);
  prepTransaction.feePayer = params.buyer;

  const buyOnlyTx = new Transaction();
  buyOnlyTx.add(computeIx, ...topUpIxs, ed25519Ix, buyIx);
  buyOnlyTx.feePayer = params.buyer;

  return { prepTransaction, transaction: buyOnlyTx, assetKeypair, maxLamports };
}

// ---------------------------------------------------------------------------
// Live Devnet RPC fetchers
// ---------------------------------------------------------------------------

function inferSlotFromAssetName(name: string): AltarRelicItem['slot'] {
  const lower = name.toLowerCase();
  if (lower.includes('candle')) return 'candle';
  if (lower.includes('incense')) return 'incense';
  if (lower.includes('talisman')) return 'talisman';
  if (lower.includes('statue')) return 'statue';
  if (lower.includes('lantern')) return 'furniture';
  if (lower.includes('cloth')) return 'cloth';
  return 'relic';
}

function inferImageFromUri(uri: string): string | undefined {
  const clean = uri.split('?')[0].toLowerCase();
  if (/\.(png|jpe?g|webp|gif)$/.test(clean)) {
    return uri;
  }
  return undefined;
}

export async function fetchShrineConfig(
  connection: Connection,
  programId: PublicKey = SHRINE_PROGRAM_ID
): Promise<DecodedConfig | null> {
  const info = await connection.getAccountInfo(deriveConfigPda(programId), 'confirmed');
  if (!info || !info.owner.equals(programId)) {
    return null;
  }
  return decodeConfigAccount(info.data);
}

const MAX_CORE_METADATA_FETCH = 16;

export async function fetchCoreAssetsByOwner(
  connection: Connection,
  owner: PublicKey,
  collection: PublicKey = DEVNET_RELICS_COLLECTION,
  options?: { fetchMetadata?: boolean }
): Promise<AltarHoldingEntry[]> {
  const accounts = await connection.getProgramAccounts(MPL_CORE_PROGRAM_ID, {
    commitment: 'confirmed',
    filters: [
      { memcmp: { offset: 0, bytes: '2' } }, // AssetV1 (0x01)
      { memcmp: { offset: 1, bytes: owner.toBase58() } },
      { memcmp: { offset: 33, bytes: '3' } }, // UpdateAuthority::Collection (0x02)
      { memcmp: { offset: 34, bytes: collection.toBase58() } },
    ],
  });

  const decodedRows: DecodedCoreAsset[] = [];
  for (const row of accounts) {
    const decoded = decodeCoreAssetV1(row.pubkey, row.account.data);
    if (decoded) decodedRows.push(decoded);
  }

  const shouldFetchMeta = options?.fetchMetadata !== false;
  const metaResults = shouldFetchMeta
    ? await Promise.all(
        decodedRows.map((asset, index) =>
          index < MAX_CORE_METADATA_FETCH
            ? fetchCoreJsonMetadata(asset.uri).catch(() => null)
            : Promise.resolve(null)
        )
      )
    : decodedRows.map(() => null);

  return decodedRows.map((decoded, index) => {
    const id = decoded.pubkey.toBase58();
    const slot = inferSlotFromAssetName(decoded.name);
    const normalizedUri = normalizeAssetUri(decoded.uri) ?? '';
    const directImageUri = inferImageFromUri(normalizedUri);
    const metaJson = metaResults[index];
    const card = cardFromMetadata(id, metaJson, decoded.name, directImageUri);
    const imageUri = card.imageUri ?? directImageUri;

    return {
      asset: decoded,
      explorerUrl: devnetExplorerUrl('address', id),
      item: {
        id,
        name: card.name,
        slot,
        tierValue: cardTierToValue(card.tier),
        imageUri,
        relicType: slot === 'talisman' ? 'talisman' : 'artifact',
        card,
      },
    };
  });
}

/** The shop's items minus HIDDEN_LISTINGS ("no brand before claim"). */
export function visibleShopItems<T extends Pick<DecodedItem, 'space' | 'itemId'>>(items: readonly T[]): T[] {
  return items.filter(
    (it) =>
      !HIDDEN_LISTINGS.some(
        (h) => it.itemId === h.itemId && it.space.equals(deriveSpacePda(new PublicKey(h.spaceId)))
      )
  );
}

/** The item ids to read: all of them up to 100, else the newest 100 (listing never hides a new item). */
export function itemIdsToScan(nextItemId: bigint): bigint[] {
  const first = nextItemId > BigInt(MAX_ITEMS_SCAN) ? nextItemId - BigInt(MAX_ITEMS_SCAN) : 0n;
  const ids: bigint[] = [];
  for (let id = first; id < nextItemId; id += 1n) ids.push(id);
  return ids;
}

/** The live space account alone (fast): e.g. the next item id right before a listing. */
export async function fetchSpaceState(
  connection: Connection,
  spaceId: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): Promise<DecodedSpaceState | null> {
  const spacePda = deriveSpacePda(spaceId, programId);
  const info = await connection.getAccountInfo(spacePda, 'confirmed');
  return info && info.owner.equals(programId) ? decodeSpaceStateAccount(spacePda, info.data) : null;
}

export async function fetchOnChainSpaceBundle(
  connection: Connection,
  spaceId: PublicKey,
  wallet?: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): Promise<OnChainSpaceBundle> {
  const configPda = deriveConfigPda(programId);
  const spacePda = deriveSpacePda(spaceId, programId);

  const keys: PublicKey[] = [configPda, spacePda, spaceId];
  const worshipperPda = wallet ? deriveWorshipperPda(spacePda, wallet, programId) : null;
  if (worshipperPda) {
    keys.push(worshipperPda);
  }

  const accounts = await connection.getMultipleAccountsInfo(keys, 'confirmed');
  const configInfo = accounts[0];
  const spaceInfo = accounts[1];
  const mintInfo = accounts[2];
  const worshipperInfo = worshipperPda ? accounts[3] : null;

  const config =
    configInfo && configInfo.owner.equals(programId) ? decodeConfigAccount(configInfo.data) : null;
  const space =
    spaceInfo && spaceInfo.owner.equals(programId)
      ? decodeSpaceStateAccount(spacePda, spaceInfo.data)
      : null;
  const isTokenMintOnDevnet = mintInfo
    ? isValidDevnetMintAccount(mintInfo.owner, mintInfo.data)
    : false;
  const worshipper =
    worshipperInfo && worshipperPda && worshipperInfo.owner.equals(programId)
      ? decodeWorshipperAccount(worshipperPda, worshipperInfo.data)
      : null;

  const items: DecodedItem[] = [];
  if (space && space.nextItemId > 0n) {
    const itemKeys = itemIdsToScan(space.nextItemId).map((id) => deriveItemPda(spacePda, id, programId));
    const itemInfos = await connection.getMultipleAccountsInfo(itemKeys, 'confirmed');
    for (let i = 0; i < itemInfos.length; i += 1) {
      const info = itemInfos[i];
      if (!info || !info.owner.equals(programId)) continue;
      const decoded = decodeItemAccount(itemKeys[i], info.data);
      if (decoded.active && visibleShopItems([decoded]).length === 1) {
        items.push(decoded);
      }
    }
  }

  let spaceHoldings: AltarHoldingEntry[] = [];
  if (space?.opened) {
    try {
      const collection = config?.collection ?? DEVNET_RELICS_COLLECTION;
      spaceHoldings = await fetchCoreAssetsByOwner(connection, spacePda, collection);
    } catch {
      spaceHoldings = [];
    }
  }

  return {
    config,
    space,
    isTokenMintOnDevnet,
    items,
    worshipper,
    spaceHoldings,
  };
}

// ---------------------------------------------------------------------------
// Error formatter (user-friendly, public copy compliant)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Send + confirm (a landed-but-FAILED transaction must never read as a success)
// ---------------------------------------------------------------------------

type SendFn = (tx: Transaction, connection: Connection, options?: { signers?: Keypair[] }) => Promise<string>;

/** `custom program error: 0x…` for program errors, so `formatShrineError` can map the code. */
function describeTxError(err: unknown): string {
  const ie = (err as { InstructionError?: [number, unknown] } | null)?.InstructionError;
  const custom = (ie?.[1] as { Custom?: number } | undefined)?.Custom;
  if (typeof custom === 'number') return `custom program error: 0x${custom.toString(16)}`;
  return JSON.stringify(err);
}

/**
 * Send through the wallet, then confirm with the SAME blockhash the transaction carries, and throw when the
 * transaction landed but failed: `confirmTransaction` resolves (it does not throw) on an on-chain error.
 */
export async function sendAndConfirm(
  send: SendFn,
  connection: Pick<Connection, 'getLatestBlockhash' | 'confirmTransaction'>,
  tx: Transaction,
  options?: { signers?: Keypair[] }
): Promise<string> {
  const latest = await connection.getLatestBlockhash('confirmed');
  tx.recentBlockhash = latest.blockhash;
  const signature = await send(tx, connection as Connection, options);
  const result = await connection.confirmTransaction(
    { signature, blockhash: latest.blockhash, lastValidBlockHeight: latest.lastValidBlockHeight },
    'confirmed'
  );
  if (result.value.err) {
    throw new Error(`Transaction ${signature} failed on-chain: ${describeTxError(result.value.err)}`);
  }
  return signature;
}

const SHRINE_ERROR_MESSAGES: Record<number, string> = {
  // Anchor InstructionFallbackNotFound: this page is older than the program it talks to.
  101: "This page is out of date, so this didn't go through. Please reload it and try again.",
  // Anchor ConstraintRentExempt: the top-up was missing (the rent could not be read). A second try reads it again.
  2005: "Solana's storage deposit has changed and your record here needs a small top-up. Please try again.",
  6000: 'Only the G1 whitelisted curve config is allowed.',
  6003: 'Symbol must be 1–10 characters.',
  6004: 'Name must be 1–32 characters.',
  6005: 'URI must use https://, ar://, or ipfs:// (1–200 characters).',
  6006: 'The USD cost must be between $0.01 and $1,000,000.',
  6007: 'This mint is not an initialized SPL Token or Token-2022 mint on devnet.',
  6008: 'This Shrine has not been opened on devnet yet.',
  6009: 'This item is no longer active.',
  6010: 'Offerings can be Kept or Offered; Relics can be Kept or Gifted.',
  6011: 'Signed SOL/USD quote instruction is missing.',
  6012: 'The signed SOL/USD quote was rejected by the program.',
  6013: 'The signed SOL/USD quote expired. Please retry.',
  6014: 'The SOL/USD rate was outside allowed bounds.',
  6015: 'SOL/USD rate moved beyond the slippage guard. Please retry.',
  6016: 'This demo curve has reached its 800M Grace cap.',
  6019: 'Arithmetic overflow.',
  6020: 'Already lit a daily prayer lantern at this Shrine today (resets at 00:00 UTC).',
  6021: 'A recipient Grace token account did not match.',
  6023: 'The Relics collection is not initialized on config.',
  // Anchor ConstraintSeeds: the item id moved on (someone listed at the same moment).
  2006: 'Someone just listed an item in this Shrine. Please try again.',
};

export function formatShrineError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  if (/user rejected/i.test(msg) || /rejected the request/i.test(msg)) {
    return 'Transaction was cancelled in your wallet.';
  }
  const hexMatch = /custom program error:\s*0x([0-9a-f]+)/i.exec(msg);
  if (hexMatch) {
    const code = Number.parseInt(hexMatch[1], 16);
    if (SHRINE_ERROR_MESSAGES[code]) {
      return SHRINE_ERROR_MESSAGES[code];
    }
  }
  const decMatch = /Error Number:\s*(\d+)/i.exec(msg);
  if (decMatch) {
    const code = Number.parseInt(decMatch[1], 10);
    if (SHRINE_ERROR_MESSAGES[code]) {
      return SHRINE_ERROR_MESSAGES[code];
    }
  }
  if (!msg && error instanceof Error && /^Wallet/.test(error.name)) {
    // Wallet-adapter errors often carry an empty message: name the error and point at the usual cause.
    return `Your wallet could not complete this (${error.name}). Check that it is unlocked and set to Solana Devnet, then try again.`;
  }
  return msg || 'Transaction could not be completed.';
}
