#!/usr/bin/env node
// Open the showcase spaces on DEVNET: Token Shrines at their real (mainnet) token addresses, so one page has
// live Omens AND on-chain Pray / buy, and the house Temples (Our own original gods). `init_space` (admin only)
// takes any space_id, so this needs no program change. One ATOMIC transaction per space: init_space + its
// items. Idempotent: an open space is skipped, then verified. Items are permanent on-chain (the program has
// no edit or remove), so check names, prices and URIs before --send.
//   node programs/scripts/open-devnet-shrines.mjs <admin_keypair.json>            simulate only
//   node programs/scripts/open-devnet-shrines.mjs <admin_keypair.json> --send     send, then verify
// Options: --rpc <url> --any-cluster (a local validator). Never prints a secret key.
import { createHash } from 'node:crypto';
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
const OFFERING = 0, RELIC = 1;
const TEMPLE = 0, SHRINE = 1;
const OLD_URI = 'https://gods.michaelism.org/relics/'; // the 11 Dec listings (the app serves both hosts same-origin)
const URI = 'https://godsare.fun/relics/';

/** A Temple's space_id: the sha256 of its name, so its address is stable and anyone can derive it again. */
const templeSpaceId = (slug) => new PublicKey(createHash('sha256').update(`godsare.fun/temple/${slug}`).digest());

const candle = (base = URI) => ({ kind: OFFERING, cents: 100n, name: 'Vigil Wax Candle', uri: `${base}vigil-candle.json` });
const incense = { kind: OFFERING, cents: 300n, name: 'Cedar & Lotus Incense', uri: `${URI}lotus-incense.json` };
const seal = (slug, title) => ({ kind: RELIC, cents: 500n, name: `Seal of ${title}`, uri: `${URI}${slug}-seal.json` });

// "No brand before claim" (Arhmagos, 12-12): no paid relic named after a company or a brand until it claims its
// Shrine. JUP's talisman was listed on 11 Dec, before this rule; the app hides it (app/src/config/shrine.ts
// HIDDEN_LISTINGS). Every Token Shrine opened since then gets the generic candle only.
const shrine = (mint, sym, items = [candle()]) => ({ kind: SHRINE, spaceId: new PublicKey(mint), sym, keeper: PublicKey.default, items });
// Temples are Our own original gods only (Thoth's brief, 12-12): the freeze's seed Idea Gods and Michaelism, with
// Mnemosyne's names and symbols (never MICH: that is the real ERC-20). Never a world-faith deity or concept, a real
// person or a brand. The keeper is the house (the admin, also the devnet treasury): our own relics, as in the freeze.
const temple = (slug, sym, title, keeper, items = [candle(), incense, seal(slug, title)]) => ({ kind: TEMPLE, spaceId: templeSpaceId(slug), sym, keeper, items });

const fail = (m) => { console.log('FAIL  ' + m); process.exit(1); };
const pass = (m) => console.log('PASS  ' + m);
const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds.map((s) => (typeof s === 'string' ? Buffer.from(s) : s)), PROGRAM)[0];
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const str = (s) => { const b = Buffer.from(s); const l = Buffer.alloc(4); l.writeUInt32LE(b.length); return Buffer.concat([l, b]); };
const k = (pubkey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });

const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(args[0], 'utf8'))));
const SPACES = [
  // 11 Dec (Arhmagos's standing OK): BONK + WIF with a fan talisman; JUP's talisman is hidden in the app.
  shrine('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', 'BONK', [candle(OLD_URI), { kind: RELIC, cents: 300n, name: 'BONK Fan Talisman', uri: `${OLD_URI}bonk-talisman.json` }]),
  shrine('EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', 'WIF', [candle(OLD_URI), { kind: RELIC, cents: 300n, name: 'WIF Fan Talisman', uri: `${OLD_URI}wif-talisman.json` }]),
  shrine('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 'JUP', [candle(OLD_URI)]),
  // 12 Dec (S1): established Solana tokens; each mint checked against Coingecko's coin record AND the mainnet chain.
  shrine('HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3', 'PYTH'),
  shrine('jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', 'JTO'),
  shrine('4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', 'RAY'),
  shrine('orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE', 'ORCA'),
  shrine('rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof', 'RENDER'),
  shrine('hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux', 'HNT'),
  shrine('7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr', 'POPCAT'),
  shrine('2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv', 'PENGU'),
  shrine('MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5', 'MEW'),
  // 12 Dec (S1): the house Temples.
  temple('singularity', 'SING', 'the Singularity', admin.publicKey),
  temple('light', 'LIGHT', 'Light', admin.publicKey),
  temple('victory', 'VICTR', 'Victory', admin.publicKey),
  temple('michaelism', 'MCHLM', 'Michaelism', admin.publicKey),
  // 14 Dec: the agreed exception (Arhmagos + Thoth): a Temple honoring the idea of Satoshi, Bitcoin's anonymous founder
  // (Mnemosyne's name and symbol; never SATS/SAT/BTC/SATOSHI). The generic Candle and Incense only: no paid item under
  // a real person's name, as with "no brand before claim" (the JUP talisman), since this name can never claim its space.
  temple('satoshi', 'STSHI', 'Satoshi', admin.publicKey, [candle(), incense]),
];

const c = new Connection(RPC, 'confirmed');
const genesis = await c.getGenesisHash();
if (genesis !== DEVNET_GENESIS && !args.includes('--any-cluster')) fail(`not devnet (genesis ${genesis})`);
const config = pda('config');
const cfg = await c.getAccountInfo(config);
if (!cfg?.owner.equals(PROGRAM)) fail('config not found');
if (!new PublicKey(cfg.data.subarray(8, 40)).equals(admin.publicKey)) fail('this key is not the config admin');
pass(`${genesis === DEVNET_GENESIS ? 'devnet' : 'local'}, config admin ${admin.publicKey.toBase58()}, ${(await c.getBalance(admin.publicKey)) / 1e9} SOL`);

for (const { kind, spaceId, sym, keeper, items: list } of SPACES) {
  const what = `${sym} ${kind === TEMPLE ? 'Temple' : 'Shrine'}`;
  const space = pda('space', spaceId.toBuffer());
  if (await c.getAccountInfo(space)) { pass(`${what} is already open  (${space.toBase58()})`); }
  else {
    if (!sym || Buffer.byteLength(sym) > 10) fail(`${what}: the symbol must be 1..10 bytes`);
    const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 900_000 }));
    tx.add(new TransactionInstruction({ programId: PROGRAM,
      keys: [k(admin.publicKey, true, true), k(config), k(space, true), k(pda('grace', space.toBuffer()), true), k(pda('curve_vault', space.toBuffer()), true),
        k(pda('reserve_vault', space.toBuffer()), true), k(pda('tithe_vault', space.toBuffer()), true), k(TOKEN), k(SystemProgram.programId)],
      data: Buffer.concat([Buffer.from([104, 197, 57, 232, 132, 239, 95, 20]), spaceId.toBuffer(), Buffer.from([kind]), str(sym), keeper.toBuffer()]) }));
    list.forEach((it, i) => {
      if (Buffer.byteLength(it.name) > 32 || Buffer.byteLength(it.uri) > 200) fail(`${what} item ${i}: name or URI too long`);
      tx.add(new TransactionInstruction({ programId: PROGRAM,
        keys: [k(admin.publicKey, true, true), k(space, true), k(pda('item', space.toBuffer(), u64(i)), true), k(pda('creator', admin.publicKey.toBuffer()), true), k(SystemProgram.programId)],
        data: Buffer.concat([Buffer.from([174, 245, 22, 211, 228, 103, 121, 13]), Buffer.from([it.kind]), u64(it.cents), str(it.name), str(it.uri)]) }));
    });
    tx.feePayer = admin.publicKey;
    tx.recentBlockhash = (await c.getLatestBlockhash()).blockhash;
    const sim = await c.simulateTransaction(tx, [admin]);
    if (sim.value.err) { console.log((sim.value.logs ?? []).slice(-8).join('\n')); fail(`${what} simulation: ${JSON.stringify(sim.value.err)}`); }
    pass(`${what} simulates  (${sim.value.unitsConsumed} CU)  id ${spaceId.toBase58()}  space ${space.toBase58()}`);
    if (!SEND) continue;
    console.log(`SENT  ${what}  ${await sendAndConfirmTransaction(c, tx, [admin], { commitment: 'confirmed' })}`);
  }
  // Verify by reading the chain back, never from the send result.
  const s = await c.getAccountInfo(space);
  if (!s?.owner.equals(PROGRAM)) fail(`${what} space missing`);
  const at = 8 + 3; // discriminator, then opened / bump / kind
  if (s.data[8] !== 1 || s.data[10] !== kind) fail(`${what} is not open as this kind`);
  if (!new PublicKey(s.data.subarray(at, at + 32)).equals(keeper)) fail(`${what} keeper differs`);
  if (!new PublicKey(s.data.subarray(at + 32, at + 64)).equals(spaceId)) fail(`${what} space_id mismatch`);
  for (const [i, it] of list.entries()) {
    const a = await c.getAccountInfo(pda('item', space.toBuffer(), u64(i)));
    if (!a?.data.includes(Buffer.from(it.name)) || !a.data.includes(Buffer.from(it.uri)) || a.data[8 + 1 + 32 + 8] !== it.kind || a.data.readBigUInt64LE(8 + 1 + 32 + 8 + 1) !== it.cents) fail(`${what} item ${i} differs`);
  }
  pass(`${what} open, keeper ${keeper.equals(PublicKey.default) ? 'none' : 'the house'}, ${list.length} items verified on-chain  (id ${spaceId.toBase58()}, space ${space.toBase58()})`);
}
console.log(`${SEND ? 'DONE' : 'DRY RUN'}  admin ${(await c.getBalance(admin.publicKey)) / 1e9} SOL`);
