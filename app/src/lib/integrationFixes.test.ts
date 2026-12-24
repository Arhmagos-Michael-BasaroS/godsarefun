// G1 integration fixes (2026-12-11/12), each found by walking the real flow in a browser.
import { Keypair, PublicKey, SendTransactionError, SystemProgram, Transaction } from '@solana/web3.js';
import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { DEVNET_LIVE_SHRINES, DEVNET_LIVE_SPACES, DEVNET_LIVE_TEMPLES } from '../config/shrine';
import { devnetFaucetUrl } from '../config/solana';
import { normalizeAssetUri } from './cardMetadata';
import { formatShrineError, sendAndConfirm, deriveSpacePda } from './shrineClient';

describe('a transaction that lands but FAILS is reported as a failure', () => {
  const tx = () => new Transaction().add(SystemProgram.transfer({ fromPubkey: Keypair.generate().publicKey, toPubkey: Keypair.generate().publicKey, lamports: 1 }));
  const conn = (err: unknown) => ({
    getLatestBlockhash: vi.fn(async () => ({ blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 99 })),
    confirmTransaction: vi.fn(async () => ({ context: { slot: 1 }, value: { err } })),
  });

  it('throws with the on-chain error (confirmTransaction does not throw on its own)', async () => {
    const c = conn({ InstructionError: [1, { Custom: 6015 }] });
    await expect(sendAndConfirm(async () => 'sig', c as never, tx())).rejects.toThrow(/0x177f|6015|failed on-chain/i);
  });

  it('returns the signature on success, confirmed with the SAME blockhash the transaction carries', async () => {
    const c = conn(null);
    const t = tx();
    const send = vi.fn(async (sent: Transaction) => { expect(sent.recentBlockhash).toBe('11111111111111111111111111111111'); return 'sig'; });
    await expect(sendAndConfirm(send, c as never, t)).resolves.toBe('sig');
    expect(c.confirmTransaction).toHaveBeenCalledWith({ signature: 'sig', blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 99 }, 'confirmed');
  });

  it('a failed slippage check reads in plain words', async () => {
    const c = conn({ InstructionError: [2, { Custom: 6015 }] });
    const err = await sendAndConfirm(async () => 'sig', c as never, tx()).catch((e: unknown) => e);
    expect(formatShrineError(err)).toMatch(/slippage/i);
  });
});

describe('no answer in time is not a failure: nobody may pay twice', () => {
  const tx = () => new Transaction().add(SystemProgram.transfer({ fromPubkey: Keypair.generate().publicKey, toPubkey: Keypair.generate().publicKey, lamports: 1 }));
  /** web3.js gives up when the blockhash runs out, and never asks whether the payment is there. */
  const late = (seen: unknown) => ({
    getLatestBlockhash: async () => ({ blockhash: '11111111111111111111111111111111', lastValidBlockHeight: 99 }),
    confirmTransaction: async () => Promise.reject(new Error('Signature sig has expired: block height exceeded.')),
    getSignatureStatuses: vi.fn(async () => (seen instanceof Error ? Promise.reject(seen) : { context: { slot: 1 }, value: [seen] })),
  });
  const run = (seen: unknown) => sendAndConfirm(async () => 'sig', late(seen) as never, tx());

  it('a payment that landed unseen is a success', async () => {
    for (const confirmationStatus of ['confirmed', 'finalized']) await expect(run({ err: null, confirmationStatus })).resolves.toBe('sig');
    const c = late({ err: null, confirmationStatus: 'confirmed' });
    await sendAndConfirm(async () => 'sig', c as never, tx());
    expect(c.getSignatureStatuses).toHaveBeenCalledWith(['sig'], { searchTransactionHistory: true });
  });

  it('one that landed and failed says why', async () => {
    const err = await run({ err: { InstructionError: [2, { Custom: 6027 }] }, confirmationStatus: 'confirmed' }).catch((e: unknown) => e);
    expect(formatShrineError(err)).toMatch(/not on sale/i);
  });

  it('when nobody can tell, the page says exactly that, and never "failed" or "expired"', async () => {
    for (const seen of [null, { err: null, confirmationStatus: 'processed' }, new Error('503')]) {
      const said = formatShrineError(await run(seen).catch((e: unknown) => e));
      expect(said).toBe("We couldn't see whether this went through. Please look into Your wallet before You try again.");
    }
  });
});

describe('wallet errors with an empty message still say something useful', () => {
  it('names the wallet error and hints at the network', () => {
    const e = Object.assign(new Error(''), { name: 'WalletSendTransactionError' });
    expect(formatShrineError(e)).toMatch(/wallet/i);
    expect(formatShrineError(e)).toMatch(/devnet/i);
    expect(formatShrineError(e)).not.toBe('Transaction could not be completed.');
  });
});

describe('the devnet faucet (the RPC airdrop is closed on devnet: 410)', () => {
  it('links to faucet.solana.com with the wallet address prefilled', () => {
    const a = Keypair.generate().publicKey.toBase58();
    expect(devnetFaucetUrl(a)).toBe(`https://faucet.solana.com/?walletAddress=${a}&cluster=devnet`);
    expect(devnetFaucetUrl()).toBe('https://faucet.solana.com/?cluster=devnet');
  });
});

describe('relic metadata on our own hosts loads from the app itself (any host: localhost, workers.dev, godsare.fun)', () => {
  it.each([
    ['https://gods.michaelism.org/relics/bonk-talisman.json', '/relics/bonk-talisman.json'],
    ['https://godsare.fun/relics/vigil-candle.svg', '/relics/vigil-candle.svg'],
    ['https://www.godsare.fun/relics/vigil-candle.json', '/relics/vigil-candle.json'],
  ])('%s → %s', (uri, local) => expect(normalizeAssetUri(uri)).toBe(local));

  it('only our relic folder is rewritten; other paths and other hosts stay as they are', () => {
    expect(normalizeAssetUri('https://godsare.fun/other/x.json')).toBe('https://godsare.fun/other/x.json');
    expect(normalizeAssetUri('https://gods.michaelism.org.evil.example/relics/x.json')).toBe('https://gods.michaelism.org.evil.example/relics/x.json');
    expect(normalizeAssetUri('https://example.com/relics/x.json')).toBe('https://example.com/relics/x.json');
  });
});

describe('the devnet showcase spaces are the ones opened on-chain (open-devnet-shrines.mjs)', () => {
  it('lists the Token Shrines at their real mints and the house Temples, each with the right space PDA', () => {
    expect(DEVNET_LIVE_SHRINES.map((s) => s.symbol)).toEqual([
      'BONK', 'WIF', 'JUP', 'PYTH', 'JTO', 'RAY', 'ORCA', 'RENDER', 'HNT', 'POPCAT', 'PENGU', 'MEW',
    ]);
    expect(DEVNET_LIVE_TEMPLES.map((s) => s.symbol)).toEqual(['SING', 'LIGHT', 'VICTR', 'MCHLM', 'STSHI']);
    expect(DEVNET_LIVE_SPACES).toHaveLength(DEVNET_LIVE_SHRINES.length + DEVNET_LIVE_TEMPLES.length);
    expect(DEVNET_LIVE_SPACES[0].spaceId).toBe('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263');
    expect(new Set(DEVNET_LIVE_SPACES.map((s) => s.spaceId)).size).toBe(DEVNET_LIVE_SPACES.length);
    for (const s of DEVNET_LIVE_SPACES) {
      expect(deriveSpacePda(new PublicKey(s.spaceId)).toBase58()).toBe(s.spacePda);
      expect(new TextEncoder().encode(s.symbol).length).toBeLessThanOrEqual(10); // MAX_SYMBOL_LEN
    }
  });

  it("a Temple's space_id is sha256(\"godsare.fun/temple/<slug>\"), so anyone can derive it again", () => {
    const slugs = ['singularity', 'light', 'victory', 'michaelism', 'satoshi'];
    expect(DEVNET_LIVE_TEMPLES.map((t) => t.spaceId)).toEqual(
      slugs.map((slug) => new PublicKey(createHash('sha256').update(`godsare.fun/temple/${slug}`).digest()).toBase58())
    );
    for (const t of DEVNET_LIVE_TEMPLES) expect(t.tagline).toBeTruthy();
  });

  it('never uses MICH (our real ERC-20) or a real coin/unit name (SATS, SAT, BTC, SATOSHI) as a Grace symbol', () => {
    for (const bad of ['MICH', 'SATS', 'SAT', 'BTC', 'SATOSHI']) expect(DEVNET_LIVE_SPACES.some((s) => s.symbol === bad)).toBe(false);
  });

  it('the Temple of Satoshi carries its small print (an idea, not an identity)', () => {
    const t = DEVNET_LIVE_TEMPLES.find((x) => x.symbol === 'STSHI');
    expect(t?.smallPrint).toMatch(/honors an idea, not an identity/);
    expect(t?.smallPrint).toMatch(/affiliated with no person or project/);
  });
});

// ---- the money-path review, 2026-12-12 ----
import { itemIdsToScan } from './shrineClient';

describe('items: the newest are always read (a Shrine past 32 listings hid its new items)', () => {
  it('reads every id while there are at most 100', () => {
    expect(itemIdsToScan(0n)).toEqual([]);
    expect(itemIdsToScan(2n)).toEqual([0n, 1n]);
    expect(itemIdsToScan(100n)).toHaveLength(100);
  });
  it('past 100 it reads the newest 100 (one getMultipleAccountsInfo call)', () => {
    const ids = itemIdsToScan(150n);
    expect(ids).toHaveLength(100);
    expect(ids[0]).toBe(50n);
    expect(ids[ids.length - 1]).toBe(149n);
  });
});

describe('a listing that raced another one reads in plain words', () => {
  it('maps Anchor ConstraintSeeds (2006) to "someone just listed, try again"', () => {
    expect(formatShrineError(new Error('failed: custom program error: 0x7d6'))).toMatch(/just listed|try again/i);
  });
});

describe("a coin that is sold out in the program's old version", () => {
  it('asks for a reload too', () => {
    expect(formatShrineError(new Error('failed on-chain: custom program error: 0x1780'))).toMatch(/reload/i);
  });
});

// ---- "no brand before claim" (Arhmagos, 12-12): a company-named paid relic is hidden from the shop ----
import { visibleShopItems } from './shrineClient';
import { HIDDEN_LISTINGS } from '../config/shrine';

describe('hidden listings', () => {
  const item = (spaceId: string, itemId: bigint) =>
    ({ space: deriveSpacePda(new PublicKey(spaceId)), itemId, name: `item ${itemId}` }) as never;
  const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
  const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';

  it('hides the JUP Fan Talisman (JUP item 1) and nothing else', () => {
    expect(HIDDEN_LISTINGS).toEqual([expect.objectContaining({ spaceId: JUP, itemId: 1n })]);
    const shown = visibleShopItems([item(JUP, 0n), item(JUP, 1n), item(BONK, 1n)]) as unknown as { itemId: bigint }[];
    expect(shown.map((i) => i.itemId)).toEqual([0n, 1n]);
    expect(visibleShopItems([item(JUP, 1n)])).toEqual([]);
  });
});

describe('a page older than the program', () => {
  it('asks for a reload instead of showing a code', () => {
    const wallet = 'Simulation failed. Message: Transaction simulation failed: Error processing Instruction 3: custom program error: 0x65. Logs: [...]';
    for (const said of ['failed on-chain: custom program error: 0x65', wallet]) {
      expect(formatShrineError(new Error(said))).toBe("This page is out of date, so this didn't go through. Please reload it and try again.");
    }
  });
});

describe('a wallet without enough test SOL', () => {
  const plain = "Your wallet doesn't hold enough test SOL for this. “Devnet guide”, at the top or in the menu, shows how to get more.";
  const simulated = (transactionMessage: string, logs: string[] = []) =>
    new SendTransactionError({ action: 'simulate', signature: '', transactionMessage, logs });

  it('reads the same in every way Solana says it', () => {
    for (const said of [
      simulated('Transaction simulation failed: Error processing Instruction 2: custom program error: 0x1', [
        'Program log: Instruction: Purchase',
        'Transfer: insufficient lamports 4990000, need 47500000',
      ]),
      simulated('Transaction simulation failed: Attempt to debit an account but found no record of a prior credit.'),
      simulated('Transaction simulation failed: Insufficient funds for fee'),
      simulated('Transaction simulation failed: Transaction results in an account (0) with insufficient funds for rent'),
      new Error('Transaction sig failed on-chain: custom program error: 0x1'),
      new Error('Transaction sig failed on-chain: {"InsufficientFundsForRent":{"account_index":0}}'),
      new Error('Transaction sig failed on-chain: "InsufficientFundsForFee"'),
    ]) {
      expect(formatShrineError(said)).toBe(plain);
    }
  });

  it("doesn't blame the wallet for another account or another code", () => {
    for (const said of [
      'Transaction results in an account (4) with insufficient funds for rent',
      'custom program error: 0x10',
      '{"InsufficientFundsForRent":{"account_index":4}}',
    ]) {
      expect(formatShrineError(new Error(said))).not.toBe(plain);
    }
  });
});

describe('an error nobody has a sentence for', () => {
  it('shows what happened, without the logs and the hint for programmers', () => {
    const wall = (action: 'send' | 'simulate') =>
      formatShrineError(
        new SendTransactionError({
          action,
          signature: 'sig',
          transactionMessage: 'Transaction simulation failed: Blockhash not found',
          logs: ['Program 11111111111111111111111111111111 invoke [1]', 'Program log: Instruction: Purchase'],
        })
      );
    expect(wall('simulate')).toBe('Transaction simulation failed: Blockhash not found.');
    expect(wall('send')).toBe('Transaction sig resulted in an error. Transaction simulation failed: Blockhash not found.');
  });

  it('leaves an ordinary message as it is', () => {
    expect(formatShrineError(new Error('The live rate could not be read.'))).toBe('The live rate could not be read.');
  });
});
