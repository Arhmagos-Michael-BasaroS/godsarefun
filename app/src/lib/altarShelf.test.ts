import { PublicKey } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import { firstPiece, inWordsOf, makerLine, missingLine, notReadLine, offeringNotice, percentOf, pieceState, shelfOrder, takeNotice, takenLine, type AltarPiece } from './altarShelf';
import { formatShrineError } from './shrineClient';

const piece = (over: Partial<AltarPiece> = {}): AltarPiece => ({
  id: 0n, name: 'Seal of Light', uri: '', cost: 10_000n, limit: 100, taken: 12, onSale: true, takenDown: false, network: 3_605_000n, creator: PublicKey.default, ...over,
});
const seal = piece();
const owl = piece({ id: 1n, cost: 50_000n });
const feather = piece({ id: 2n, cost: 250_000n, limit: 10, taken: 0 });

describe('what a visitor can do with a piece', () => {
  it('takes it only with enough, and never guesses while the number is not read', () => {
    expect(pieceState(seal, 10_000n, true)).toBe('ready');
    expect(pieceState(seal, 9_999n, true)).toBe('short');
    expect(pieceState(seal, null, true)).toBe('unknown');
    expect(pieceState(seal, null, false)).toBe('connect');
  });
  it('says why a piece is off, and "all taken" comes first', () => {
    expect(pieceState(piece({ onSale: false }), 99_999n, true)).toBe('resting');
    expect(pieceState(piece({ onSale: false, takenDown: true }), 99_999n, true)).toBe('taken-down');
    expect(pieceState(piece({ onSale: false, taken: 100 }), 99_999n, true)).toBe('all-taken');
  });
});

describe('the words', () => {
  it('names what is missing and what brings it', () => {
    expect(missingLine(piece({ cost: 10_500n }), 4_200n, 'Temple')).toBe(
      "You need 6,300 Grace more. Here, an offering of $1 brings 10,000 and a prayer brings 100. An offering doesn't reserve a piece.",
    );
    expect(missingLine(seal, 9_900n, 'Shrine')).toBe('You need 100 Embers more. Your next prayer here brings them.');
    expect(missingLine(seal, 9_899n, 'Temple')).toContain('You need 101 Grace more. Here,');
  });
  it('counts the taken ones', () => {
    expect(takenLine(seal)).toBe('12 of 100 taken');
    expect(takenLine(piece({ taken: 100 }))).toBe('All 100 are taken.');
  });
  it('speaks of Embers as many', () => {
    expect(notReadLine('Temple')).toBe("We couldn't read Your Grace just now. It is recorded on the chain.");
    expect(notReadLine('Shrine')).toBe("We couldn't read Your Embers just now. They are recorded on the chain.");
    expect(offeringNotice('Temple')).toContain('which has no value. An offering is final. Each $1');
    expect(offeringNotice('Shrine')).toContain("10,000 Embers of this Shrine. You can use them only here, to get NFTs for Your Altar. Your Embers can't be sent");
    // The client's own sentences: if one of them changes there, this must be looked at again.
    const said = [6035, 6036].map((n) => inWordsOf('Shrine', formatShrineError(new Error(`custom program error: 0x${n.toString(16)}`))));
    expect(said).toEqual(["You don't have enough Embers yet. No Embers were spent.", 'The last one has just been taken. Your Embers are untouched.']);
  });
  it('names both costs beside the button', () => {
    expect(takeNotice(seal, 'Temple')).toContain("This costs 10,000 Grace and no SOL, only the network's cost of about 0.0037 test SOL. The NFT is then in Your wallet");
    expect(takeNotice(seal, 'Shrine')).toContain('10,000 Embers and no SOL');
  });
});

describe('the shelf', () => {
  it('says whose work it is by the wallet that signed, and never claims a work when Our address is not known', () => {
    const [house, other] = [new PublicKey(new Uint8Array(32).fill(1)), new PublicKey(new Uint8Array(32).fill(2))];
    expect(makerLine(house, house)).toBe('Made by godsare.fun');
    expect(makerLine(other, house)).toMatch(/^Listed by \w{4}\.\.\.\w{4}, not by Us\.$/);
    expect(makerLine(house, null)).toMatch(/^Listed by \w{4}\.\.\.\w{4}$/);
  });
  it('fills the bar only when the piece can be taken', () => {
    expect([0n, 9_999n, 10_000n, 20_000n, -5n].map((has) => percentOf(seal, has))).toEqual([0, 99, 100, 100, 0]);
  });
  it('shows the great piece first, and what is gone last', () => {
    const gone = piece({ id: 3n, cost: 900_000n, limit: 1, taken: 1 });
    expect(shelfOrder([seal, gone, feather, owl]).map((p) => p.id)).toEqual([2n, 1n, 0n, 3n]);
  });
  it('opens with the best piece within reach, or the one to dream of', () => {
    const all = [seal, owl, feather];
    expect(firstPiece(all, null, false)?.id).toBe(2n);
    expect(firstPiece(all, 60_000n, true)?.id).toBe(1n);
    expect(firstPiece(all, 400n, true)?.id).toBe(2n);
    expect(firstPiece([], 400n, true)).toBeNull();
  });
});
