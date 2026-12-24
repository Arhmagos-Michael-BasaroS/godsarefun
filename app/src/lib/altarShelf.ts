import type { PublicKey } from '@solana/web3.js';
import { GRACE_PER_CENT, type AltarPiece as ChainPiece } from './altarClient';
import { testSol } from './memorialClient';

/**
 * The shelf "For Your Altar": pieces that cost Grace (Temples) or Embers (Shrines), never SOL.
 * Plain rules and words only; lib/altarClient.ts talks to the chain, components/AltarShelf.tsx draws.
 */

export type SpaceWord = 'Temple' | 'Shrine';
export type Coin = 'Grace' | 'Embers';
export const coinOf = (space: SpaceWord): Coin => (space === 'Temple' ? 'Grace' : 'Embers');
/** Grace is one word, Embers are many. */
const it = (space: SpaceWord) => (space === 'Temple' ? 'it' : 'them');

/** The same in every space: $1 of offerings, and one prayer. */
export const PER_DOLLAR = GRACE_PER_CENT * 100n;
export const PER_PRAYER = GRACE_PER_CENT;

/** What the shelf needs to know about a piece; lib/altarClient.ts reads it from the chain. */
export type AltarPiece = Pick<ChainPiece, 'id' | 'name' | 'uri' | 'cost' | 'limit' | 'taken' | 'onSale' | 'takenDown' | 'network' | 'creator'>;

/** What the visitor can do with a piece. `unknown` = what they have here isn't read yet, which is not the same as nothing. */
export type PieceState = 'resting' | 'taken-down' | 'all-taken' | 'connect' | 'unknown' | 'short' | 'ready';

export const allTaken = (piece: Pick<AltarPiece, 'limit' | 'taken'>): boolean => piece.taken >= piece.limit;

export function pieceState(piece: AltarPiece, has: bigint | null, connected: boolean): PieceState {
  if (allTaken(piece)) return 'all-taken';
  if (!piece.onSale) return piece.takenDown ? 'taken-down' : 'resting';
  if (!connected) return 'connect';
  if (has === null) return 'unknown';
  return has >= piece.cost ? 'ready' : 'short';
}

export const shortAddress = (key: PublicKey): string => `${key.toBase58().slice(0, 4)}...${key.toBase58().slice(-4)}`;

/**
 * Whose work it is (words by Harviel). Only what Our own wallet signed is Ours: anybody can copy a name, or link to Our
 * picture. While Our address isn't known, the line says neither that it is Ours nor that it isn't.
 */
export const makerLine = (creator: PublicKey, house: PublicKey | null | undefined): string => {
  if (house?.equals(creator)) return 'Made by godsare.fun';
  return `Listed by ${shortAddress(creator)}${house ? ', not by Us.' : ''}`;
};

/** 10500n -> "10,500" */
export const amount = (n: bigint | number): string => n.toLocaleString('en-US');

export const missingFor = (piece: Pick<AltarPiece, 'cost'>, has: bigint): bigint => (piece.cost > has ? piece.cost - has : 0n);

/** How far the visitor is, 0 to 100, rounded down: the bar is full only when the piece can really be taken. */
export const percentOf = (piece: Pick<AltarPiece, 'cost'>, has: bigint): number =>
  piece.cost <= 0n || has >= piece.cost ? 100 : has <= 0n ? 0 : Number((has * 100n) / piece.cost);

/** What is missing, and what brings it (words by Mnemosyne and Harviel). The last sentence protects people: an offering is final. */
export function missingLine(piece: Pick<AltarPiece, 'cost'>, has: bigint, space: SpaceWord): string {
  const missing = missingFor(piece, has);
  const need = `You need ${amount(missing)} ${coinOf(space)} more.`;
  if (missing <= PER_PRAYER) return `${need} Your next prayer here brings ${it(space)}.`;
  return `${need} Here, an offering of $1 brings ${amount(PER_DOLLAR)} and a prayer brings ${amount(PER_PRAYER)}. An offering doesn't reserve a piece.`;
}

export const takenLine = (piece: Pick<AltarPiece, 'limit' | 'taken'>): string =>
  allTaken(piece) ? `All ${amount(piece.limit)} are taken.` : `${amount(piece.taken)} of ${amount(piece.limit)} taken`;

/** Beside every offering button, and in its place for the maker and the keeper (Harviel's words, in full). */
export const offeringNotice = (space: SpaceWord): string =>
  `This is a test with test SOL, which has no value. An offering is final. Each $1 You offer here brings You ${amount(PER_DOLLAR)} ${coinOf(space)} of this ${space}. ` +
  `You can use ${it(space)} only here, to get NFTs for Your Altar. Your ${coinOf(space)} can't be sent, sold or exchanged for money. ` +
  'The rules may still change, and nothing here is a promise for later.';
export const ownWorkLine = (coin: Coin): string => `Your own work, and offerings in a space You keep, bring You no ${coin}.`;

/** Beside the button that takes a piece (Harviel's words). */
export const takeNotice = (piece: Pick<AltarPiece, 'cost' | 'network'>, space: SpaceWord): string =>
  `This costs ${amount(piece.cost)} ${coinOf(space)} and no SOL, only the network's cost of about ${testSol(piece.network)}. ` +
  "The NFT is then in Your wallet, and You can keep it or pass it on. We don't promise that it will be worth anything.";

export const notReadLine = (space: SpaceWord): string =>
  `We couldn't read Your ${coinOf(space)} just now. ${space === 'Temple' ? 'It is' : 'They are'} recorded on the chain.`;

/** The client speaks of Grace. In a Shrine the same sentences are about Embers. */
export function inWordsOf(space: SpaceWord, note: string): string {
  if (space === 'Temple') return note;
  return note
    .replace("That isn't enough Grace yet.", "You don't have enough Embers yet.")
    .replace('No Grace was spent.', 'No Embers were spent.')
    .replace('Your Grace is untouched.', 'Your Embers are untouched.')
    .replace(/\bGrace\b/g, 'Embers');
}

/** The great piece first, down to the one a first visit reaches. What can't be had any more stands at the end. */
export function shelfOrder(pieces: readonly AltarPiece[]): AltarPiece[] {
  const gone = (p: AltarPiece) => (allTaken(p) || !p.onSale ? 1 : 0);
  return [...pieces].sort((a, b) => gone(a) - gone(b) || (a.cost === b.cost ? Number(a.id - b.id) : a.cost > b.cost ? -1 : 1));
}

/** What stands large before the visitor chooses: the best piece within reach, or else the great one to dream of. */
export function firstPiece(pieces: readonly AltarPiece[], has: bigint | null, connected: boolean): AltarPiece | null {
  const order = shelfOrder(pieces);
  return order.find((p) => pieceState(p, has, connected) === 'ready') ?? order[0] ?? null;
}
