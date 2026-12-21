import { Keypair, PublicKey } from '@solana/web3.js';
import { describe, expect, it } from 'vitest';
import {
  DEVNET_COLLECTION_AUTHORITY_PDA,
  DEVNET_CONFIG_PDA,
  DEVNET_LIVE_SPACES,
  DEVNET_QUOTE_SIGNER,
  DEVNET_RELICS_COLLECTION,
  SHRINE_PROGRAM_ID,
} from '../config/shrine';
import {
  buildBuyTx,
  buildListItemIx,
  buildOpenAndPrayTx,
  buildQuoteMessage,
  computeBuyMaxLamports,
  decodeConfigAccount,
  decodeCoreAssetV1,
  decodeItemAccount,
  decodeSpaceStateAccount,
  decodeWorshipperAccount,
  deriveAssociatedTokenAddress,
  deriveAuthorityPda,
  deriveConfigPda,
  deriveSpacePda,
  feeOnLamports,
  formatShrineError,
  usdCentsToLamports,
  validateListItemInput,
  type DecodedConfig,
  type DecodedItem,
  type DecodedSpaceState,
} from './shrineClient';

function encodeBorshStr(text: string): Uint8Array {
  const raw = new TextEncoder().encode(text);
  const out = new Uint8Array(4 + raw.length);
  new DataView(out.buffer).setUint32(0, raw.length, true);
  out.set(raw, 4);
  return out;
}

function concatAll(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function u64Le(v: bigint): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, v, true);
  return b;
}

function i64Le(v: bigint): Uint8Array {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigInt64(0, v, true);
  return b;
}

function u16Le(v: number): Uint8Array {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, v, true);
  return b;
}

describe('PDA derivations match live devnet deploy record', () => {
  it('derives Config, Collection Authority, and Demo Spaces identically to devnet', () => {
    expect(deriveConfigPda().equals(DEVNET_CONFIG_PDA)).toBe(true);
    expect(deriveAuthorityPda().equals(DEVNET_COLLECTION_AUTHORITY_PDA)).toBe(true);

    for (const entry of DEVNET_LIVE_SPACES) {
      const derived = deriveSpacePda(new PublicKey(entry.spaceId));
      expect(derived.toBase58()).toBe(entry.spacePda);
    }
  });
});

describe('St1 curve math & quote layout', () => {
  it('rounds USD cents -> lamports up and computes floored 1% fee', () => {
    // $1.00 (100 cents) at $200.00/SOL (200_000_000 micro-USD) = 0.005 SOL = 5_000_000 lamports
    const val = usdCentsToLamports(100n, 200_000_000n);
    expect(val).toBe(5_000_000n);
    expect(feeOnLamports(val, 100)).toBe(50_000n);
    // 1.5% slippage above 5_050_000 = 5_125_750
    expect(computeBuyMaxLamports(100n, 200_000_000n, 100, 150)).toBe(5_125_750n);
  });

  it('builds exact 36-byte Ed25519 quote message matching quote.rs', () => {
    const msg = buildQuoteMessage(185_000_000n, 1_796_400_000n);
    expect(msg.length).toBe(36);
    expect(new TextDecoder().decode(msg.subarray(0, 20))).toBe('godsarefun:solusd:v1');
    const view = new DataView(msg.buffer);
    expect(view.getBigUint64(20, true)).toBe(185_000_000n);
    expect(view.getBigInt64(28, true)).toBe(1_796_400_000n);
  });
});

describe('Instruction & transaction builders', () => {
  it('builds open_shrine + pray when space is not yet open, or pray-only when open', () => {
    const wallet = Keypair.generate().publicKey;
    const mint = new PublicKey(DEVNET_LIVE_SPACES[1].spaceId);

    const openTx = buildOpenAndPrayTx({ wallet, spaceId: mint, spaceAlreadyOpen: false });
    expect(openTx.instructions).toHaveLength(3);
    expect(openTx.instructions[1].programId.equals(SHRINE_PROGRAM_ID)).toBe(true);
    expect(Array.from(openTx.instructions[1].data.subarray(0, 8))).toEqual([
      48, 250, 59, 145, 58, 100, 207, 1,
    ]);
    expect(openTx.instructions[2].keys).toHaveLength(4);
    openTx.recentBlockhash = PublicKey.default.toBase58();
    expect(openTx.serialize({ requireAllSignatures: false, verifySignatures: false }).length).toBeGreaterThan(0);

    const openOnlyTx = buildOpenAndPrayTx({ wallet, spaceId: mint, spaceAlreadyOpen: true });
    expect(openOnlyTx.instructions).toHaveLength(2);
  });

  it('builds ComputeBudget -> unique ATAs -> Ed25519 -> buy in exact order', () => {
    const buyer = Keypair.generate().publicKey;
    const keeper = Keypair.generate().publicKey;
    const creator = Keypair.generate().publicKey;
    const treasury = Keypair.generate().publicKey;
    const spaceId = Keypair.generate().publicKey;
    const spacePda = deriveSpacePda(spaceId);
    const graceMint = Keypair.generate().publicKey;

    const config: DecodedConfig = {
      admin: treasury,
      treasury,
      quoteSigner: DEVNET_QUOTE_SIGNER,
      collection: DEVNET_RELICS_COLLECTION,
      curve: {
        supplyRaw: 1_000_000_000_000_000n,
        reserveBps: 2000,
        curveTokens: 800_000_000_000_000n,
        reserveTokens: 200_000_000_000_000n,
        vSol0: 30_000_000_000n,
        vTok0: 1_100_000_000_000_000n,
        feeBps: 100,
      },
      params: {
        burnBps: 500,
        titheBps: 500,
        keeperBps: 500,
        effortPerPrayer: 1_000_000_000n,
        dailyEffortCap: 200_000_000_000n,
        astralPerPrayerMilli: 5_000n,
        prayerPowerCents: 10n,
      },
      bump: 255,
      authorityBump: 255,
    };

    const space: DecodedSpaceState = {
      address: spacePda,
      opened: true,
      bump: 255,
      kind: 'Temple',
      keeper,
      spaceId,
      graceMint,
      symbol: 'SMOKE',
      curve: config.curve,
      params: config.params,
      vSol: config.curve.vSol0,
      vTok: config.curve.vTok0,
      solReserve: 0n,
      tokensSold: 0n,
      reserveCommitted: 0n,
      effortDay: 20791n,
      effortToday: 0n,
      nextItemId: 1n,
      tpCents: 0n,
      paidCentsTotal: 0n,
      prayersTotal: 0n,
      burnedRaw: 0n,
      paid30d: { day: 0n, buckets: Array(30).fill(0n) },
      prayerCents30d: { day: 0n, buckets: Array(30).fill(0n) },
    };

    const item: DecodedItem = {
      address: Keypair.generate().publicKey,
      bump: 254,
      space: spacePda,
      itemId: 0n,
      kind: 'Relic',
      usdCents: 100n,
      creator,
      name: 'Smoke Candle',
      uri: 'https://godsare.fun/relics/smoke.json',
      sold: 0n,
      active: true,
    };

    const quotePayload = {
      solUsdMicro: 200_000_000n,
      expiresAt: 1_800_000_000n,
      signature: new Uint8Array(64).fill(9),
      quoteSigner: DEVNET_QUOTE_SIGNER.toBase58(),
    };

    // Path 1: At least keeper ATA already exists -> fits inside single 1232-byte legacy transaction
    const keeperAta = deriveAssociatedTokenAddress(keeper, graceMint);
    const single = buildBuyTx({
      buyer,
      config,
      space,
      item,
      destination: 'Keep',
      quote: quotePayload,
      rentTopUp: null,
      existingAtas: new Set([keeperAta.toBase58()]),
    });

    expect(single.prepTransaction).toBeNull();
    // 1 ComputeBudget + 2 remaining ATAs (creator, treasury) + 1 Ed25519 + 1 buy = 5
    expect(single.transaction.instructions).toHaveLength(5);
    const edIx = single.transaction.instructions[3];
    expect(edIx.programId.toBase58()).toBe('Ed25519SigVerify111111111111111111111111111');
    const edView = new DataView(edIx.data.buffer, edIx.data.byteOffset, edIx.data.byteLength);
    expect(edView.getUint16(12, true)).toBe(36); // msg_len
    expect(edView.getUint16(14, true)).toBe(65535); // msg_ix = u16::MAX

    const buyIx = single.transaction.instructions[4];
    expect(buyIx.programId.equals(SHRINE_PROGRAM_ID)).toBe(true);
    expect(buyIx.keys).toHaveLength(20); // 17 named + 3 remaining_accounts
    expect(buyIx.keys[10].pubkey.equals(single.assetKeypair.publicKey)).toBe(true);
    expect(buyIx.keys[10].isSigner).toBe(true);

    single.transaction.recentBlockhash = PublicKey.default.toBase58();
    const singleBytes = single.transaction.serialize({
      requireAllSignatures: false,
      verifySignatures: false,
    });
    expect(singleBytes.length).toBeLessThanOrEqual(1232);

    // Path 2: All 3 distinct non-treasury ATAs uninitialized -> auto-splits prep ATA tx to obey 1232B MTU
    const split = buildBuyTx({
      buyer,
      config,
      space,
      item,
      destination: 'Keep',
      quote: quotePayload,
      rentTopUp: null,
    });

    expect(split.prepTransaction).not.toBeNull();
    expect(split.prepTransaction!.instructions).toHaveLength(3);
    split.prepTransaction!.recentBlockhash = PublicKey.default.toBase58();
    expect(
      split.prepTransaction!.serialize({
        requireAllSignatures: false,
        verifySignatures: false,
      }).length
    ).toBeLessThanOrEqual(1232);

    expect(split.transaction.instructions).toHaveLength(3); // ComputeBudget -> Ed25519 -> buy
    expect(split.transaction.instructions[1].programId.toBase58()).toBe(
      'Ed25519SigVerify111111111111111111111111111'
    );
    split.transaction.recentBlockhash = PublicKey.default.toBase58();
    expect(
      split.transaction.serialize({
        requireAllSignatures: false,
        verifySignatures: false,
      }).length
    ).toBeLessThanOrEqual(1232);
  });

  it('validates list_item inputs and encodes Borsh args cleanly', () => {
    const creator = Keypair.generate().publicKey;
    const spaceId = Keypair.generate().publicKey;
    expect(validateListItemInput('Candle', 'javascript:alert(1)', 100n)).not.toBeNull();
    expect(validateListItemInput('', 'https://godsare.fun/a.json', 100n)).not.toBeNull();

    const ix = buildListItemIx({
      creator,
      spaceId,
      nextItemId: 2n,
      kind: 'Offering',
      usdCents: 250n,
      name: 'Amber Candle',
      uri: 'https://godsare.fun/relics/amber.json',
    });
    expect(Array.from(ix.data.subarray(0, 8))).toEqual([174, 245, 22, 211, 228, 103, 121, 13]);
    expect(ix.data[8]).toBe(0);
    expect(new DataView(ix.data.buffer, ix.data.byteOffset, ix.data.byteLength).getBigUint64(9, true)).toBe(250n);
  });
});

describe('Borsh decoders & error formatting', () => {
  it('decodes Config (220B), SpaceState, Item, Worshipper, and Core AssetV1', () => {
    const admin = Keypair.generate().publicKey;
    const treasury = Keypair.generate().publicKey;
    const curveBytes = concatAll([
      u64Le(1_000_000_000_000_000n),
      u16Le(2000),
      u64Le(800_000_000_000_000n),
      u64Le(200_000_000_000_000n),
      u64Le(30_000_000_000n),
      u64Le(1_100_000_000_000_000n),
      u16Le(100),
    ]);
    expect(curveBytes.length).toBe(44);
    const paramsBytes = concatAll([
      u16Le(500),
      u16Le(500),
      u16Le(500),
      u64Le(1_000_000_000n),
      u64Le(200_000_000_000n),
      u64Le(5_000n),
      u64Le(10n),
    ]);
    expect(paramsBytes.length).toBe(38);

    const configBuf = concatAll([
      Uint8Array.from([155, 12, 170, 224, 30, 250, 204, 130]),
      admin.toBytes(),
      treasury.toBytes(),
      DEVNET_QUOTE_SIGNER.toBytes(),
      DEVNET_RELICS_COLLECTION.toBytes(),
      curveBytes,
      paramsBytes,
      Uint8Array.from([255, 255]),
    ]);
    expect(configBuf.length).toBe(220);
    const decodedCfg = decodeConfigAccount(configBuf);
    expect(decodedCfg.quoteSigner.equals(DEVNET_QUOTE_SIGNER)).toBe(true);
    expect(decodedCfg.collection.equals(DEVNET_RELICS_COLLECTION)).toBe(true);

    const ringBytes = concatAll([i64Le(20791n), ...Array.from({ length: 30 }, () => u64Le(0n))]);
    const spaceId = Keypair.generate().publicKey;
    const graceMint = Keypair.generate().publicKey;
    const spaceBuf = concatAll([
      Uint8Array.from([99, 165, 59, 158, 149, 129, 101, 195]),
      Uint8Array.from([1, 255, 0]),
      admin.toBytes(),
      spaceId.toBytes(),
      graceMint.toBytes(),
      encodeBorshStr('SMOKE'),
      curveBytes,
      paramsBytes,
      u64Le(30_000_000_000n),
      u64Le(1_100_000_000_000_000n),
      u64Le(0n),
      u64Le(0n),
      u64Le(0n),
      i64Le(20791n),
      u64Le(1_000_000_000n),
      u64Le(1n),
      u64Le(110n),
      u64Le(100n),
      u64Le(1n),
      u64Le(500n),
      ringBytes,
      ringBytes,
    ]);
    const decodedSpace = decodeSpaceStateAccount(deriveSpacePda(spaceId), spaceBuf);
    expect(decodedSpace.symbol).toBe('SMOKE');
    expect(decodedSpace.tpCents).toBe(110n);
    expect(decodedSpace.nextItemId).toBe(1n);

    const itemAddr = Keypair.generate().publicKey;
    const itemBuf = concatAll([
      Uint8Array.from([92, 157, 163, 130, 72, 254, 86, 216]),
      Uint8Array.from([253]),
      decodedSpace.address.toBytes(),
      u64Le(0n),
      Uint8Array.from([1]),
      u64Le(100n),
      admin.toBytes(),
      encodeBorshStr('Smoke Candle'),
      encodeBorshStr('https://godsare.fun/relics/smoke.json'),
      u64Le(1n),
      Uint8Array.from([1]),
    ]);
    const decodedItem = decodeItemAccount(itemAddr, itemBuf);
    expect(decodedItem.kind).toBe('Relic');
    expect(decodedItem.name).toBe('Smoke Candle');
    expect(decodedItem.active).toBe(true);

    const wAddr = Keypair.generate().publicKey;
    const wBuf = concatAll([
      Uint8Array.from([189, 99, 73, 228, 125, 113, 70, 103]),
      Uint8Array.from([252]),
      decodedSpace.address.toBytes(),
      admin.toBytes(),
      i64Le(20791n),
      u64Le(2n),
      u64Le(2_000_000_000n),
      u64Le(10_000n),
      u64Le(100n),
      ringBytes,
    ]);
    const decodedW = decodeWorshipperAccount(wAddr, wBuf);
    expect(decodedW.prayers).toBe(2n);
    expect(decodedW.astralMilli).toBe(10_000n);

    const corePub = Keypair.generate().publicKey;
    const coreBuf = concatAll([
      Uint8Array.from([1]),
      admin.toBytes(),
      Uint8Array.from([2]),
      DEVNET_RELICS_COLLECTION.toBytes(),
      encodeBorshStr('Smoke Candle'),
      encodeBorshStr('https://godsare.fun/relics/smoke.json'),
    ]);
    const decodedCore = decodeCoreAssetV1(corePub, coreBuf);
    expect(decodedCore?.name).toBe('Smoke Candle');
    expect(decodedCore?.collection?.equals(DEVNET_RELICS_COLLECTION)).toBe(true);
  });

  it('formats Anchor error codes cleanly without violating public copy rules', () => {
    expect(formatShrineError(new Error('custom program error: 0x1784'))).toContain('Already lit');
    expect(formatShrineError(new Error('User rejected the request.'))).toContain('cancelled');
  });
});
