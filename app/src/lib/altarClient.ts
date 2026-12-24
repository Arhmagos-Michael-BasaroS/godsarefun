import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction, type Connection } from '@solana/web3.js';
import { MPL_CORE_PROGRAM_ID, SHRINE_PROGRAM_ID } from '../config/shrine';
import { CORE_ASSET_FEE, SIGNATURE_FEE } from './memorialClient';
import {
  BorshReader,
  buildRentTopUpIx,
  concatBytes,
  decodeWorshipperAccount,
  deriveAuthorityPda,
  deriveConfigPda,
  deriveItemPda,
  deriveWorshipperPda,
  encodeBorshString,
  itemIdsToScan,
  toIxData,
  u32LeBytes,
  u64LeBytes,
  validateNameAndUri,
  type DecodedConfig,
  type DecodedSpaceState,
  type DecodedWorshipper,
} from './shrineClient';

// The circle (freeze v1.17): an offering or a prayer brings Grace in that space, and Grace buys pieces for one's own Altar.
// Grace is a number, not a coin: what the visitor's record counts, minus what their purse has spent. It can't be sent, and it
// counts only in the space that gave it. In a Shrine the site calls it Embers; the numbers are the same.

/** For one cent of offerings, and for one prayer. The program's own number (`GRACE_PER_CENT`). */
export const GRACE_PER_CENT = 100n;
export const MIN_ALTAR_COST = 10_000n;
export const MAX_ALTAR_LIMIT = 10_000;

export interface AltarPiece {
  address: PublicKey;
  space: PublicKey;
  id: bigint;
  creator: PublicKey;
  name: string;
  uri: string;
  /** In whole Grace. */
  cost: bigint;
  /** How many there will ever be, and how many are gone. */
  limit: number;
  taken: number;
  /** The maker offers it and We haven't taken it down. "All taken" is separate. */
  onSale: boolean;
  takenDown: boolean;
  /** What the visitor pays the network for it, in lamports. */
  network: bigint;
}

export interface AltarShelf {
  pieces: AltarPiece[];
  /** What the visitor has here, in whole Grace; null without a wallet. */
  has: bigint | null;
}

export interface Purse {
  spentPaid: bigint;
  spentPrayer: bigint;
}

const seed = (text: string) => new TextEncoder().encode(text);
const pda = (seeds: Uint8Array[], programId: PublicKey) => PublicKey.findProgramAddressSync(seeds, programId)[0];

export const deriveAltarPiecePda = (space: PublicKey, id: bigint, programId = SHRINE_PROGRAM_ID) => pda([seed('altar_piece'), space.toBytes(), u64LeBytes(id)], programId);
export const derivePursePda = (space: PublicKey, wallet: PublicKey, programId = SHRINE_PROGRAM_ID) => pda([seed('purse'), space.toBytes(), wallet.toBytes()], programId);
export const derivePullPda = (space: PublicKey, maker: PublicKey, programId = SHRINE_PROGRAM_ID) => pda([seed('pull'), space.toBytes(), maker.toBytes()], programId);

export function decodeAltarPiece(address: PublicKey, data: Uint8Array): Omit<AltarPiece, 'network'> {
  const r = new BorshReader(data);
  r.expectDiscriminator([94, 140, 237, 109, 241, 4, 60, 79], 'AltarPiece');
  r.readU8(); // bump
  const [space, id, creator, cost, limit, taken] = [r.readPubkey(), r.readU64(), r.readPubkey(), r.readU64(), r.readU32(), r.readU32()];
  const [active, blocked] = [r.readBool(), r.readBool()];
  r.readU8(); // tier: reserved for rarity
  return { address, space, id, creator, name: r.readString(), uri: r.readString(), cost, limit, taken, onSale: active && !blocked, takenDown: blocked };
}

export function decodePurse(data: Uint8Array): Purse {
  const r = new BorshReader(data);
  r.expectDiscriminator([227, 125, 157, 224, 2, 72, 116, 91], 'Purse');
  r.readU8(); // bump
  r.readPubkey(); // the space
  r.readPubkey(); // the wallet
  return { spentPaid: r.readU64(), spentPrayer: r.readU64() };
}

const notBelowZero = (n: bigint) => (n > 0n ? n : 0n);

/** What a visitor has in one space. No record = nothing offered or prayed there yet; no purse = nothing spent yet. */
export function graceLeft(record: Pick<DecodedWorshipper, 'paidCentsTotal' | 'prayers'> | null, purse: Purse | null): bigint {
  if (!record) return 0n;
  return (
    notBelowZero(record.paidCentsTotal * GRACE_PER_CENT - (purse?.spentPaid ?? 0n)) +
    notBelowZero(record.prayers * GRACE_PER_CENT - (purse?.spentPrayer ?? 0n))
  );
}

export const missingGrace = (cost: bigint, has: bigint) => notBelowZero(cost - has);

/** An mpl-core NFT in a collection, without its name and link (measured with the real Core program on 23 Dec 2026). */
const NFT_BYTES = 75;
const PURSE_BYTES = 121;

type ShelfReader = Pick<Connection, 'getMultipleAccountsInfo' | 'getMinimumBalanceForRentExemption'>;
type ShelfSpace = Pick<DecodedSpaceState, 'address' | 'nextItemId'>;

const ACCOUNTS_PER_REQUEST = 100;
const FAR_SIZE = 1_000;

/**
 * Today's rent for an account of any size. It grows in a straight line with the size, so two answers are enough for all of
 * them, and the chain is only asked once somebody needs a cost. Throws without a true answer: web3.js turns an error into 0,
 * and a cost that is too low must never show.
 */
export function rentByLine(connection: Pick<Connection, 'getMinimumBalanceForRentExemption'>): (bytes: number) => Promise<bigint> {
  let line: Promise<number[]> | undefined;
  return async (bytes) => {
    line ??= Promise.all([0, FAR_SIZE].map((size) => connection.getMinimumBalanceForRentExemption(size, 'confirmed')));
    const [empty, far] = await line;
    if (!(empty > 0 && far > empty)) throw new Error("Today's rent could not be read. Please try again.");
    return BigInt(empty) + (BigInt(far - empty) * BigInt(bytes)) / BigInt(FAR_SIZE);
  };
}

/**
 * The shelves of many spaces and what the visitor has in each, by the space's address. All of it is asked together, 100
 * addresses at a time. Throws when the chain gives no answer: "nothing here" and "not read" must not look alike.
 */
export async function fetchAltarShelves(
  connection: ShelfReader,
  spaces: readonly ShelfSpace[],
  wallet?: PublicKey,
  programId: PublicKey = SHRINE_PROGRAM_ID
): Promise<Map<string, AltarShelf>> {
  const mine = (space: PublicKey) => (wallet ? [deriveWorshipperPda(space, wallet, programId), derivePursePda(space, wallet, programId)] : []);
  // Offerings and pieces take their numbers from one counter, so some of these addresses are empty.
  const pieces = (s: ShelfSpace) => itemIdsToScan(s.nextItemId).map((id) => deriveAltarPiecePda(s.address, id, programId));
  // The visitor's pairs stand first, so that a record and its purse always come from one answer: 100 is an even number.
  const wanted = [...spaces.flatMap((s) => mine(s.address)), ...spaces.flatMap(pieces)];
  const requests = Array.from({ length: Math.ceil(wanted.length / ACCOUNTS_PER_REQUEST) }, (_, i) =>
    wanted.slice(i * ACCOUNTS_PER_REQUEST, (i + 1) * ACCOUNTS_PER_REQUEST)
  );
  const answers = await Promise.all(requests.map((keys) => connection.getMultipleAccountsInfo(keys, 'confirmed')));
  const data = new Map<string, Uint8Array>();
  answers.flat().forEach((account, i) => account?.owner.equals(programId) && data.set(wanted[i].toBase58(), account.data));

  const rent = rentByLine(connection);
  const length = (text: string) => new TextEncoder().encode(text).length;
  const shelf = async (s: ShelfSpace): Promise<AltarShelf> => {
    const [record, purse] = mine(s.address).map((address) => ({ address, data: data.get(address.toBase58()) }));
    const network = async (p: { name: string; uri: string }) =>
      (await rent(NFT_BYTES + length(p.name) + length(p.uri))) + (purse?.data ? 0n : await rent(PURSE_BYTES)) + CORE_ASSET_FEE + 2n * SIGNATURE_FEE;
    const found = pieces(s).flatMap((address) => {
      const bytes = data.get(address.toBase58());
      return bytes ? [decodeAltarPiece(address, bytes)] : [];
    });
    return {
      pieces: await Promise.all(found.map(async (p) => ({ ...p, network: await network(p) }))),
      has: wallet ? graceLeft(record.data ? decodeWorshipperAccount(record.address, record.data) : null, purse.data ? decodePurse(purse.data) : null) : null,
    };
  };
  return new Map(await Promise.all(spaces.map(async (s): Promise<[string, AltarShelf]> => [s.address.toBase58(), await shelf(s)])));
}

/** The shelf of one space, and what the visitor has there. */
export async function fetchAltarShelf(connection: ShelfReader, space: ShelfSpace, wallet?: PublicKey, programId?: PublicKey): Promise<AltarShelf> {
  return (await fetchAltarShelves(connection, [space], wallet, programId)).get(space.address.toBase58())!;
}

/** The shelf as it is right after a piece was taken: a server may need some seconds until it knows. */
export function afterTaking(shelf: AltarShelf, id: bigint): AltarShelf {
  const piece = shelf.pieces.find((p) => p.id === id);
  if (!piece) return shelf;
  return {
    pieces: shelf.pieces.map((p) => (p === piece ? { ...p, taken: p.taken + 1 } : p)),
    has: shelf.has === null ? null : notBelowZero(shelf.has - piece.cost),
  };
}

type RentReader = Parameters<typeof buildRentTopUpIx>[0];

const asTransaction = (payer: PublicKey, instructions: (TransactionInstruction | null)[]) => {
  const tx = new Transaction().add(...instructions.filter((ix) => ix !== null));
  tx.feePayer = payer;
  return tx;
};

/** Grace → a piece in the visitor's own wallet. Nobody is paid; the visitor pays only the network. */
export async function prepareTakeForAltarTx(
  connection: RentReader,
  params: { visitor: PublicKey; config: Pick<DecodedConfig, 'collection'>; piece: Pick<AltarPiece, 'address' | 'space' | 'creator'>; programId?: PublicKey }
): Promise<{ transaction: Transaction; assetKeypair: Keypair }> {
  const { visitor, config, piece, programId = SHRINE_PROGRAM_ID } = params;
  const assetKeypair = Keypair.generate();
  const purse = derivePursePda(piece.space, visitor, programId);
  const take = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: visitor, isSigner: true, isWritable: true },
      { pubkey: deriveConfigPda(programId), isSigner: false, isWritable: false },
      { pubkey: deriveWorshipperPda(piece.space, visitor, programId), isSigner: false, isWritable: false },
      { pubkey: purse, isSigner: false, isWritable: true },
      { pubkey: piece.address, isSigner: false, isWritable: true },
      { pubkey: derivePullPda(piece.space, piece.creator, programId), isSigner: false, isWritable: true },
      { pubkey: assetKeypair.publicKey, isSigner: true, isWritable: true },
      { pubkey: config.collection, isSigner: false, isWritable: true },
      { pubkey: deriveAuthorityPda(programId), isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: MPL_CORE_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: toIxData(Uint8Array.from([244, 194, 132, 50, 170, 128, 208, 2])),
  });
  const topUp = await buildRentTopUpIx(connection, visitor, purse, programId);
  return { transaction: asTransaction(visitor, [ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }), topUp, take]), assetKeypair };
}

export interface NewAltarPiece {
  cost: bigint;
  limit: number;
  name: string;
  uri: string;
}

/** What the program would refuse, in plain words; null when the piece can be listed. */
export function validateAltarPiece({ cost, limit, name, uri }: NewAltarPiece): string | null {
  if (cost < MIN_ALTAR_COST) return 'A piece for the Altar costs at least 10,000 Grace.';
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_ALTAR_LIMIT) return 'Say how many there will be: 1 to 10,000.';
  return validateNameAndUri(name, uri);
}

/** `offeringId`: something of the maker's that is on sale for SOL in the same space. */
export async function prepareListAltarPieceTx(
  connection: RentReader,
  params: NewAltarPiece & { maker: PublicKey; space: PublicKey; nextItemId: bigint; offeringId: bigint; programId?: PublicKey }
): Promise<Transaction> {
  const wrong = validateAltarPiece(params);
  if (wrong) throw new Error(wrong);
  const { maker, space, programId = SHRINE_PROGRAM_ID } = params;
  const pull = derivePullPda(space, maker, programId);
  const list = new TransactionInstruction({
    programId,
    keys: [
      { pubkey: maker, isSigner: true, isWritable: true },
      { pubkey: space, isSigner: false, isWritable: true },
      { pubkey: deriveItemPda(space, params.offeringId, programId), isSigner: false, isWritable: false },
      { pubkey: deriveAltarPiecePda(space, params.nextItemId, programId), isSigner: false, isWritable: true },
      { pubkey: pull, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: toIxData(
      concatBytes([
        Uint8Array.from([53, 209, 218, 177, 24, 222, 203, 56]),
        u64LeBytes(params.cost),
        u32LeBytes(params.limit),
        encodeBorshString(params.name),
        encodeBorshString(params.uri),
      ])
    ),
  });
  return asTransaction(maker, [await buildRentTopUpIx(connection, maker, pull, programId), list]);
}

/** The maker's own switch, or Ours for a takedown. Pieces already taken stay with their owners. */
export function prepareSetAltarPieceTx(params: { signer: PublicKey; piece: Pick<AltarPiece, 'address'>; active: boolean; programId?: PublicKey }): Transaction {
  const { signer, piece, active, programId = SHRINE_PROGRAM_ID } = params;
  return asTransaction(signer, [
    new TransactionInstruction({
      programId,
      keys: [
        { pubkey: signer, isSigner: true, isWritable: false },
        { pubkey: deriveConfigPda(programId), isSigner: false, isWritable: false },
        { pubkey: piece.address, isSigner: false, isWritable: true },
      ],
      data: toIxData(Uint8Array.from([29, 34, 64, 162, 32, 77, 72, 224, active ? 1 : 0])),
    }),
  ]);
}
