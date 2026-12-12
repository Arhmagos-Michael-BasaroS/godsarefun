#!/usr/bin/env node
// Open the showcase Token Shrines on DEVNET at their real (mainnet) token addresses, so one page has
// live Omens AND on-chain Pray / buy. `init_space` (admin only) takes any space_id, so this needs no
// program change. One ATOMIC transaction per Shrine: init_space + its items. Idempotent: an open
// Shrine is skipped. Items are permanent on-chain (the program has no edit), so check URIs first.
//   node programs/scripts/open-devnet-shrines.mjs <admin_keypair.json>            simulate only
//   node programs/scripts/open-devnet-shrines.mjs <admin_keypair.json> --send     send, then verify
// Options: --rpc <url> --any-cluster (a local validator). Never prints a secret key.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction, sendAndConfirmTransaction } =
  createRequire(process.env.APP_PKG ?? new URL('../../app/package.json', import.meta.url))('@solana/web3.js');

const args = process.argv.slice(2);
const SEND = args.includes('--send');
const RPC = args.includes('--rpc') ? args[args.indexOf('--rpc') + 1] : 'https://api.devnet.solana.com';
const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const PROGRAM = new PublicKey('BdEJT5Mpzuohn79vMoivnUQGDhPAP9nf1GbkC69Fgjur');
const TOKEN = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const URI = 'https://gods.michaelism.org/relics/';
const OFFERING = 0, RELIC = 1, SHRINE = 1;
// "No brand before claim" (Arhmagos, 12-12): no paid relic named after a COMPANY (JUP = Jupiter) until it claims.
// JUP's talisman was listed on 11 Dec before this rule; the app hides it (app/src/config/shrine.ts HIDDEN_LISTINGS).
const COMPANY_BRANDS = new Set(['JUP']);
const items = (sym) => [
  { kind: OFFERING, cents: 100n, name: 'Vigil Wax Candle', uri: `${URI}vigil-candle.json` },
  ...(COMPANY_BRANDS.has(sym) ? [] : [{ kind: RELIC, cents: 300n, name: `${sym} Fan Talisman`, uri: `${URI}${sym.toLowerCase()}-talisman.json` }]),
];
const SHRINES = [
  ['DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', 'BONK'],
  ['EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', 'WIF'],
  ['JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 'JUP'],
];

const fail = (m) => { console.log('FAIL  ' + m); process.exit(1); };
const pass = (m) => console.log('PASS  ' + m);
const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds.map((s) => (typeof s === 'string' ? Buffer.from(s) : s)), PROGRAM)[0];
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const str = (s) => { const b = Buffer.from(s); const l = Buffer.alloc(4); l.writeUInt32LE(b.length); return Buffer.concat([l, b]); };
const k = (pubkey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });

const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(args[0], 'utf8'))));
const c = new Connection(RPC, 'confirmed');
const genesis = await c.getGenesisHash();
if (genesis !== DEVNET_GENESIS && !args.includes('--any-cluster')) fail(`not devnet (genesis ${genesis})`);
const config = pda('config');
const cfg = await c.getAccountInfo(config);
if (!cfg?.owner.equals(PROGRAM)) fail('config not found');
if (!new PublicKey(cfg.data.subarray(8, 40)).equals(admin.publicKey)) fail('this key is not the config admin');
pass(`${genesis === DEVNET_GENESIS ? 'devnet' : 'local'}, config admin ${admin.publicKey.toBase58()}, ${(await c.getBalance(admin.publicKey)) / 1e9} SOL`);

for (const [mintStr, sym] of SHRINES) {
  const mint = new PublicKey(mintStr);
  const space = pda('space', mint.toBuffer());
  const list = items(sym);
  if (await c.getAccountInfo(space)) { pass(`${sym} is already open  (${space.toBase58()})`); }
  else {
    const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 600_000 }));
    tx.add(new TransactionInstruction({ programId: PROGRAM,
      keys: [k(admin.publicKey, true, true), k(config), k(space, true), k(pda('grace', space.toBuffer()), true), k(pda('curve_vault', space.toBuffer()), true),
        k(pda('reserve_vault', space.toBuffer()), true), k(pda('tithe_vault', space.toBuffer()), true), k(TOKEN), k(SystemProgram.programId)],
      // keeper = the default key: no keeper, as for every Token Shrine opened by a visitor
      data: Buffer.concat([Buffer.from([104, 197, 57, 232, 132, 239, 95, 20]), mint.toBuffer(), Buffer.from([SHRINE]), str(sym), PublicKey.default.toBuffer()]) }));
    list.forEach((it, i) => {
      if (Buffer.byteLength(it.name) > 32 || Buffer.byteLength(it.uri) > 200) fail(`${sym} item ${i}: name or URI too long`);
      tx.add(new TransactionInstruction({ programId: PROGRAM,
        keys: [k(admin.publicKey, true, true), k(space, true), k(pda('item', space.toBuffer(), u64(i)), true), k(pda('creator', admin.publicKey.toBuffer()), true), k(SystemProgram.programId)],
        data: Buffer.concat([Buffer.from([174, 245, 22, 211, 228, 103, 121, 13]), Buffer.from([it.kind]), u64(it.cents), str(it.name), str(it.uri)]) }));
    });
    tx.feePayer = admin.publicKey;
    tx.recentBlockhash = (await c.getLatestBlockhash()).blockhash;
    const sim = await c.simulateTransaction(tx, [admin]);
    if (sim.value.err) { console.log((sim.value.logs ?? []).slice(-8).join('\n')); fail(`${sym} simulation: ${JSON.stringify(sim.value.err)}`); }
    pass(`${sym} simulates  (${sim.value.unitsConsumed} CU)`);
    if (!SEND) continue;
    console.log(`SENT  ${sym}  ${await sendAndConfirmTransaction(c, tx, [admin], { commitment: 'confirmed' })}`);
  }
  // Verify by reading the chain back, never from the send result.
  const s = await c.getAccountInfo(space);
  if (!s?.owner.equals(PROGRAM)) fail(`${sym} space missing`);
  const at = 8 + 3; // discriminator, then opened / bump / kind
  if (s.data[8] !== 1 || s.data[10] !== SHRINE) fail(`${sym} is not an open Shrine`);
  if (!new PublicKey(s.data.subarray(at, at + 32)).equals(PublicKey.default)) fail(`${sym} has a keeper`);
  if (!new PublicKey(s.data.subarray(at + 32, at + 64)).equals(mint)) fail(`${sym} space_id mismatch`);
  for (const [i, it] of list.entries()) {
    const a = await c.getAccountInfo(pda('item', space.toBuffer(), u64(i)));
    if (!a?.data.includes(Buffer.from(it.name)) || !a.data.includes(Buffer.from(it.uri)) || a.data[8 + 1 + 32 + 8] !== it.kind || a.data.readBigUInt64LE(8 + 1 + 32 + 8 + 1) !== it.cents) fail(`${sym} item ${i} differs`);
  }
  pass(`${sym} Shrine open, no keeper, ${list.length} items verified on-chain  (space ${space.toBase58()})`);
}
console.log(`${SEND ? 'DONE' : 'DRY RUN'}  admin ${(await c.getBalance(admin.publicKey)) / 1e9} SOL`);
