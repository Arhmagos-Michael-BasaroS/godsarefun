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
import { keepsakeText } from './keepsake';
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
const IX_DISC_PURCHASE = Uint8Array.from([21, 93, 113, 154, 193, 160, 242, 168]);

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
/** Where a purchase goes: always into the space (freeze v1.17). */
export type ShrineDestination = 'Offer' | 'Gift';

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

export function u64LeBytes(value: bigint): Uint8Array {
  const buf = new Uint8Array(8);
  new DataView(buf.buffer).setBigUint64(0, value, true);
  return buf;
}

export function u32LeBytes(value: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value, true);
  return out;
}

export function i64LeBytes(value: bigint): Uint8Array {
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

// ---------------------------------------------------------------------------
// Borsh reader & writer
// ---------------------------------------------------------------------------

export class BorshReader {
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

/** The most a purchase may cost: the price at the signed rate, and a little room if the rate is read again. */
export function purchaseMaxLamports(usdCents: bigint, solUsdMicro: bigint, slippageBps = 150): bigint {
  const price = usdCentsToLamports(usdCents, solUsdMicro);
  return price + (price * BigInt(slippageBps)) / BPS;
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

/** The program's rules for the name and the link of anything that is listed. */
export function validateNameAndUri(name: string, uri: string): string | null {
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
  return null;
}

export function validateListItemInput(
  name: string,
  uri: string,
  usdCents: bigint
): string | null {
  const wrong = validateNameAndUri(name, uri);
  if (wrong) return wrong;
  if (usdCents <= 0n || usdCents > 100_000_000n) {
    return 'USD cost must be between $0.01 and $1,000,000.';
  }
  return null;
}

export function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function encodeBorshString(value: string): Uint8Array {
  const raw = textEncoder.encode(value);
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, raw.length, true);
  return concatBytes([len, raw]);
}

// ---------------------------------------------------------------------------
// Instruction & transaction builders
// ---------------------------------------------------------------------------

type IxData = NonNullable<ConstructorParameters<typeof TransactionInstruction>[0]['data']>;

export function toIxData(bytes: Uint8Array): IxData {
  const g = globalThis as { Buffer?: { from(input: Uint8Array): unknown } };
  return (g.Buffer ? g.Buffer.from(bytes) : bytes) as IxData;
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
  if (kind === 'Offering' && destination === 'Offer') return 1;
  if (kind === 'Relic' && destination === 'Gift') return 2;
  throw new Error('An offering is offered into the space, and a relic is gifted to it.');
}

/**
 * One purchase, one transaction: everyone is paid in SOL inside it (freeze v1.16), so no seller needs a coin account and
 * there is no preparation step. Order: compute budget, the rent top-up, the signed quote (which must directly precede
 * `purchase`), the purchase.
 */
export function buildPurchaseTx(params: {
  buyer: PublicKey;
  config: Pick<DecodedConfig, 'treasury' | 'quoteSigner' | 'collection'>;
  space: Pick<DecodedSpaceState, 'address' | 'keeper'>;
  item: Pick<DecodedItem, 'address' | 'itemId' | 'kind' | 'usdCents' | 'creator'>;
  destination: ShrineDestination;
  quote: SignedSolUsdQuote;
  /** From `buildRentTopUpIx` for the buyer's record at this space. Required, so that no page can forget it. */
  rentTopUp: TransactionInstruction | null;
  assetKeypair?: Keypair;
  programId?: PublicKey;
}): { transaction: Transaction; assetKeypair: Keypair; maxLamports: bigint } {
  const programId = params.programId ?? SHRINE_PROGRAM_ID;
  const assetKeypair = params.assetKeypair ?? Keypair.generate();
  const { buyer, config, space, item, quote } = params;
  if (quote.quoteSigner !== config.quoteSigner.toBase58()) {
    throw new Error('Quote signer key does not match on-chain shrine config.');
  }
  const maxLamports = purchaseMaxLamports(item.usdCents, quote.solUsdMicro);
  const hasKeeper = !space.keeper.equals(PublicKey.default);

  const purchaseIx = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: buyer, isSigner: true, isWritable: true },
      { pubkey: deriveConfigPda(programId), isSigner: false, isWritable: false },
      { pubkey: space.address, isSigner: false, isWritable: true },
      { pubkey: item.address, isSigner: false, isWritable: true },
      { pubkey: deriveWorshipperPda(space.address, buyer, programId), isSigner: false, isWritable: true },
      { pubkey: item.creator, isSigner: false, isWritable: true },
      // No keeper named = the program's own id in this place (Anchor's way to leave an account out). We look after such a
      // space, and the program pays that part to the treasury.
      hasKeeper
        ? { pubkey: space.keeper, isSigner: false, isWritable: true }
        : { pubkey: programId, isSigner: false, isWritable: false },
      { pubkey: config.treasury, isSigner: false, isWritable: true },
      { pubkey: assetKeypair.publicKey, isSigner: true, isWritable: true },
      { pubkey: config.collection, isSigner: false, isWritable: true },
      { pubkey: deriveAuthorityPda(programId), isSigner: false, isWritable: false },
      { pubkey: INSTRUCTIONS_SYSVAR_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: MPL_CORE_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: toIxData(
      concatBytes([
        IX_DISC_PURCHASE,
        u64LeBytes(item.itemId),
        Uint8Array.from([destinationByte(item.kind, params.destination)]),
        u64LeBytes(quote.solUsdMicro),
        i64LeBytes(quote.expiresAt),
        u64LeBytes(maxLamports),
      ])
    ),
  });

  const transaction = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 })); // it measures 54,000
  if (params.rentTopUp) transaction.add(params.rentTopUp);
  transaction.add(
    Ed25519Program.createInstructionWithPublicKey({
      publicKey: config.quoteSigner.toBytes(),
      message: buildQuoteMessage(quote.solUsdMicro, quote.expiresAt),
      signature: quote.signature,
    }),
    purchaseIx
  );
  transaction.feePayer = buyer;
  return { transaction, assetKeypair, maxLamports };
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

/** Different files, not pieces: thirty candles share one. */
const MAX_CORE_METADATA_FILES = 40;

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

  const decodedRows: (DecodedCoreAsset & { keepsake: string | null })[] = [];
  for (const row of accounts) {
    const decoded = decodeCoreAssetV1(row.pubkey, row.account.data);
    if (decoded) decodedRows.push({ ...decoded, keepsake: keepsakeText(row.account.data) });
  }

  const shouldFetchMeta = options?.fetchMetadata !== false;
  // Each file is read once. A keepsake's reading is its own: only a real one may speak with a memorial's file.
  const fileOf = (asset: (typeof decodedRows)[number]) => `${asset.keepsake !== null}|${asset.uri}`;
  const files = new Map<string, ReturnType<typeof fetchCoreJsonMetadata>>();
  if (shouldFetchMeta) {
    for (const asset of decodedRows) {
      if (files.has(fileOf(asset)) || files.size >= MAX_CORE_METADATA_FILES) continue;
      files.set(fileOf(asset), fetchCoreJsonMetadata(asset.uri, undefined, { keepsake: asset.keepsake !== null }).catch(() => null));
    }
  }
  const metaResults = await Promise.all(decodedRows.map((asset) => files.get(fileOf(asset)) ?? null));

  return decodedRows.map((decoded, index) => {
    const id = decoded.pubkey.toBase58();
    const slot = inferSlotFromAssetName(decoded.name);
    const normalizedUri = normalizeAssetUri(decoded.uri) ?? '';
    const metaJson = metaResults[index];
    // Only a real keepsake may speak with a memorial's file; for every other NFT its name on the chain is all it says.
    const card = cardFromMetadata(id, metaJson, decoded.name, inferImageFromUri(normalizedUri), { keepsake: decoded.keepsake !== null });
    const { imageUri } = card;

    return {
      asset: decoded,
      explorerUrl: devnetExplorerUrl('address', id),
      item: {
        id,
        name: card.name,
        slot,
        tierValue: cardTierToValue(card.tier),
        keepsake: decoded.keepsake ?? undefined,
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
  connection: Pick<Connection, 'getLatestBlockhash' | 'confirmTransaction' | 'getSignatureStatuses'>,
  tx: Transaction,
  options?: { signers?: Keypair[] }
): Promise<string> {
  const latest = await connection.getLatestBlockhash('confirmed');
  tx.recentBlockhash = latest.blockhash;
  const signature = await send(tx, connection as Connection, options);
  let failure: unknown;
  try {
    const { blockhash, lastValidBlockHeight } = latest;
    failure = (await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed')).value.err;
  } catch {
    // No answer in time isn't a failure. Ask for the payment itself, before anybody pays twice.
    const seen = await connection
      .getSignatureStatuses([signature], { searchTransactionHistory: true })
      .then((r) => r.value[0], () => null);
    if (!seen || seen.confirmationStatus === 'processed') {
      throw new Error("We couldn't see whether this went through. Please look into Your wallet before You try again.");
    }
    failure = seen.err;
  }
  if (failure) {
    throw new Error(`Transaction ${signature} failed on-chain: ${describeTxError(failure)}`);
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
  6010: 'Offerings are placed in a Temple or Shrine. Pieces for Your Altar stand on their own shelf.',
  6011: 'Signed SOL/USD quote instruction is missing.',
  6012: 'The signed SOL/USD quote was rejected by the program.',
  6013: 'The signed SOL/USD quote expired. Please retry.',
  6014: 'The SOL/USD rate was outside allowed bounds.',
  6015: 'SOL/USD rate moved beyond the slippage guard. Please retry.',
  // Only the program before freeze v1.16 answers this: today a coin never refuses a purchase.
  6016: "This space's coin is sold out in the old version. Please reload the page and try again.",
  6019: 'Arithmetic overflow.',
  6020: 'Already lit a daily prayer lantern at this Shrine today (resets at 00:00 UTC).',
  6021: 'A payment address did not match. Please reload the page.',
  6023: 'The Relics collection is not initialized on config.',
  6025: "This kind of memorial can't be opened yet.",
  6026: 'This memorial is closed. Offerings still waiting here can be refunded at any time.',
  6027: 'Offerings are not on sale at this memorial.',
  6028: 'You already lit a candle here today.',
  6029: 'An offering is final. It can go back only when this memorial is closed.',
  6030: 'This payment is still waiting. It is released at least 3 days after the sale.',
  6031: "The memorial's escrow holds less than it owes, so nothing was paid out.",
  6032: 'A keeper needs a share of at most half, and a share needs a keeper.',
  6033: 'There is nothing to collect yet.',
  6034: "A wallet that shares in this sale can't receive its part yet, so nothing was sold.",
  6035: "That isn't enough Grace yet. No Grace was spent.",
  6036: 'The last one has just been taken. Your Grace is untouched.',
  6037: 'You have no offering on sale here yet. List one first, then come back.',
  6038: 'A piece for the Altar costs at least 10,000 Grace.',
  6039: 'Say how many there will be: 1 to 10,000.',
  // Anchor ConstraintSeeds: the item id moved on (someone listed at the same moment).
  2006: 'Someone just listed an item in this Shrine. Please try again.',
};

// Every way Solana says that the paying wallet is short. Account 0 is the payer; another number is somebody else's account.
const NOT_ENOUGH_SOL =
  /custom program error:\s*0x1\b|insufficient lamports|no record of a prior credit|insufficient ?funds ?for ?fee|account \(0\) with insufficient funds for rent|"InsufficientFundsForRent":\{"account_index":0\}/i;

/** web3.js packs the program's logs and a hint for programmers into the message. Visitors get the message alone. */
const withoutLogs = (msg: string): string =>
  msg
    .replace(/\s*(Logs:\s*\[|Catch the `SendTransactionError`)[\s\S]*$/, '')
    .replace(/^Simulation failed\.\s*Message:\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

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
  if (NOT_ENOUGH_SOL.test(msg)) {
    return "Your wallet doesn't hold enough test SOL for this. “Devnet guide”, at the top or in the menu, shows how to get more.";
  }
  if (!msg && error instanceof Error && /^Wallet/.test(error.name)) {
    // Wallet-adapter errors often carry an empty message: name the error and point at the usual cause.
    return `Your wallet could not complete this (${error.name}). Check that it is unlocked and set to Solana Devnet, then try again.`;
  }
  return withoutLogs(msg) || 'Transaction could not be completed.';
}
