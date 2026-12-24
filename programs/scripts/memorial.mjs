#!/usr/bin/env node
// Punch's memorial on DEVNET: open it for paid offerings, and send out the payments whose waiting time is over.
//   node programs/scripts/memorial.mjs --new-record <file.json>                                  1. the private record
//   node programs/scripts/memorial.mjs <admin_keypair.json> --record <file.json> [--send]        2. goods + opening
//   node programs/scripts/memorial.mjs <payer_keypair.json> --release --book <file.jsonl> [--send]   3. every second day
// Without --send it only simulates. Options: --keeper <address> (then the share is 47.50%; without a keeper it is 0; both
// are fixed at opening), --rpc <url>, --any-cluster (a local validator). Never prints a secret key or the record's salt.
//
// The record (title, two sources, a 256-bit salt) stays OUTSIDE this public repository; only its sha256 goes on-chain. The
// hash covers the file byte by byte, so keep the file exactly as it was written.
//
// The book (also outside the repository) says who gave what. A receipt disappears once its payment has gone out, and anyone
// may release a payment that is due, so every run first writes down every open receipt it sees, also those still waiting.
// A receipt lives at least 3 days: with a run every second day the book is complete, whoever releases.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { appendFileSync, existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
const { ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, SYSVAR_CLOCK_PUBKEY, Transaction, TransactionInstruction, sendAndConfirmTransaction } =
  createRequire(process.env.APP_PKG ?? new URL('../../app/package.json', import.meta.url))('@solana/web3.js');

const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const SEND = args.includes('--send');
const RPC = option('--rpc') ?? 'https://api.devnet.solana.com';
const DEVNET_GENESIS = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG';
const PROGRAM = new PublicKey('BdEJT5Mpzuohn79vMoivnUQGDhPAP9nf1GbkC69Fgjur');
const KEEPER_BPS = 4_750; // the freeze: 47.50 / 47.50 / 5; the artist's half and the 5 are Ours
const EVENT_MODE = 0;

const PUNCH = {
  slug: 'punch-vigil', // the page: /m/punch-vigil
  title: 'Punch: a quiet candle',
  sources: [
    'https://abcnews.com/International/punch-monkey-dies-japan-zoo-treated-suspected-parasitic/story?id=138841153',
    'https://metropolisjapan.com/punch-the-monkey-dies/',
  ],
};
// One pair for every memorial, and no name on the chain: the giver can't remove the NFT, so a name in it could never be taken
// back. The program puts the start of the memorial's id in the place of {id}, and the file there says whose memory it keeps.
const GOODS = [
  { cents: 100n, name: 'Memorial Candle', uri: 'https://godsare.fun/relics/memorial/{id}/candle.json' },
  { cents: 300n, name: 'Memorial Incense', uri: 'https://godsare.fun/relics/memorial/{id}/incense.json' },
];

const fail = (m) => { console.log('FAIL  ' + m); process.exit(1); };
const pass = (m) => console.log('PASS  ' + m);
/** Neither the salt nor the book may ever reach a repository: this one, one of its many worktrees, or any other. */
const outsideRepo = (file) => {
  const folder = dirname(resolve(file));
  if (!existsSync(folder)) fail(`no such folder: ${folder}`);
  // Only git's own "not a git repository" counts. A plain environment: English answers, and no GIT_DIR that points elsewhere.
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, LC_ALL: 'C' };
  const git = spawnSync('git', ['-C', realpathSync(folder), 'rev-parse', '--git-dir'], { encoding: 'utf8', env });
  if (git.error) fail('git is needed to see whether this folder belongs to a repository');
  if (git.status === 0) fail('the record and the book must stay outside every repository');
  if (!git.stderr.includes('not a git repository')) fail(`git can't tell whether this folder belongs to a repository: ${git.stderr.trim()}`);
  return resolve(file);
};

if (args.includes('--new-record')) {
  const file = outsideRepo(option('--new-record') ?? fail('--new-record needs a file name'));
  if (existsSync(file)) fail(`${file} exists already; a record is never overwritten`);
  writeFileSync(file, JSON.stringify({ memorial: PUNCH.slug, title: PUNCH.title, sources: PUNCH.sources, salt: randomBytes(32).toString('hex') }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  pass(`record written: ${file}  sha256 ${createHash('sha256').update(readFileSync(file)).digest('hex')}`);
  process.exit(0);
}

const address = (text) => {
  try {
    const key = new PublicKey(text);
    if (text && !key.equals(PublicKey.default)) return key;
  } catch { /* said below */ }
  return fail(`--keeper needs a valid address, and got "${text ?? ''}"`);
};
const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds.map((s) => (typeof s === 'string' ? Buffer.from(s) : s)), PROGRAM)[0];
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const str = (s) => { const b = Buffer.from(s); const l = Buffer.alloc(4); l.writeUInt32LE(b.length); return Buffer.concat([l, b]); };
const k = (pubkey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });
/** Anchor's instruction code: the first 8 bytes of sha256("global:<name>"). */
const code = (name) => createHash('sha256').update(`global:${name}`).digest().subarray(0, 8);
const goodsBytes = Buffer.concat(GOODS.flatMap((g) => [u64(g.cents), str(g.name), str(g.uri)]));

if (!args[0] || args[0].startsWith('--')) fail('the first argument is a keypair file');
const signer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(args[0], 'utf8'))));
const c = new Connection(RPC, 'confirmed');
const genesis = await c.getGenesisHash();
if (genesis !== DEVNET_GENESIS && !args.includes('--any-cluster')) fail(`not devnet (genesis ${genesis})`);
const config = pda('config');
const memorialConfig = pda('memorial_config');
const cfg = await c.getAccountInfo(config);
if (!cfg?.owner.equals(PROGRAM)) fail('config not found');
const treasury = new PublicKey(cfg.data.subarray(40, 72));
pass(`${genesis === DEVNET_GENESIS ? 'devnet' : 'local'}, signer ${signer.publicKey.toBase58()}, ${(await c.getBalance(signer.publicKey)) / 1e9} SOL`);

/** Simulates, and with --send also sends. Throws when either fails. */
async function run(what, instructions) {
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }), ...instructions);
  tx.feePayer = signer.publicKey;
  tx.recentBlockhash = (await c.getLatestBlockhash()).blockhash;
  const sim = await c.simulateTransaction(tx, [signer]);
  if (sim.value.err) { console.log((sim.value.logs ?? []).slice(-8).join('\n')); throw new Error(`${what}: ${JSON.stringify(sim.value.err)}`); }
  pass(`${what} simulates  (${sim.value.unitsConsumed} CU)`);
  if (SEND) console.log(`SENT  ${what}  ${await sendAndConfirmTransaction(c, tx, [signer], { commitment: 'confirmed' })}`);
}

/** The fields this script needs. The optional closing reason moves everything behind it, so it is read in order. */
function readMemorial(data) {
  let at = 9; // discriminator, bump
  const take = (n) => data.subarray(at, (at += n));
  const m = { id: new PublicKey(take(32)), mode: take(1)[0], voided: take(1)[0] === 1 };
  if (take(1)[0] === 1) take(1);
  m.recordHash = Buffer.from(take(32));
  m.salesOpen = take(1)[0] === 1;
  take(8 + 8 + 8 + 8 + 8 + 32 + 2); // opened_at, the counts, the reserved charity fields
  m.keeper = new PublicKey(take(32));
  m.keeperBps = take(2).readUInt16LE(0);
  return m;
}

if (args.includes('--release')) {
  const clock = await c.getAccountInfo(SYSVAR_CLOCK_PUBKEY);
  if (!clock) fail("the chain's clock could not be read");
  const now = clock.data.readBigInt64LE(32);
  const RECEIPT = [188, 131, 78, 191, 36, 240, 162, 198];
  const receipts = (await c.getProgramAccounts(PROGRAM, { filters: [{ dataSize: 130 }] })).filter((r) => Buffer.from(RECEIPT).equals(r.account.data.subarray(0, 8)));
  const memorials = new Map();
  const stateOf = async (memorial) => {
    const id = memorial.toBase58();
    if (!memorials.has(id)) memorials.set(id, readMemorial((await c.getAccountInfo(memorial)).data));
    return memorials.get(id);
  };

  // The book first, before anything is sent.
  const book = outsideRepo(option('--book') ?? fail('--release needs --book <file.jsonl>, the private list of who gave what'));
  const day = (seconds) => new Date(Number(seconds) * 1000).toISOString();
  const lines = existsSync(book) ? readFileSync(book, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  const [known, gone] = [new Map(lines.filter((l) => l.buyer).map((l) => [l.receipt, l])), new Set(lines.filter((l) => l.gone).map((l) => l.receipt))];
  const note = (line) => appendFileSync(book, JSON.stringify(line) + '\n', { mode: 0o600 });
  const open = new Set(receipts.map((r) => r.pubkey.toBase58()));
  let added = 0;
  for (const { pubkey, account: { data } } of receipts) {
    if (known.has(pubkey.toBase58())) continue;
    note({ receipt: pubkey.toBase58(), memorial: new PublicKey(data.subarray(9, 41)).toBase58(), nft: new PublicKey(data.subarray(41, 73)).toBase58(), buyer: new PublicKey(data.subarray(73, 105)).toBase58(),
      kind: data[105] === 0 ? 'candle' : 'incense', lamports: data.readBigUInt64LE(106).toString(), paid: day(data.readBigInt64LE(114)) });
    added++;
  }
  // Paid out, or taken back? A payment can only be taken back from a closed memorial. Each one is asked for by its address:
  // an incomplete list from the network must never look like payments that are gone.
  for (const l of [...known.values()].filter((x) => !open.has(x.receipt) && !gone.has(x.receipt))) {
    if (await c.getAccountInfo(new PublicKey(l.receipt))) continue;
    note({ receipt: l.receipt, gone: day(now), memorialClosed: (await stateOf(new PublicKey(l.memorial))).voided });
  }
  pass(`the book: ${known.size + added} payments, ${added} new  (${book})`);

  let [due, waiting, closed, failed] = [0, 0, 0, 0];
  for (const { pubkey, account: { data } } of receipts) {
    const [memorial, buyer] = [new PublicKey(data.subarray(9, 41)), new PublicKey(data.subarray(73, 105))];
    if ((await stateOf(memorial)).voided) { closed++; continue; } // these payments belong to their buyers now
    if (data.readBigInt64LE(122) > now) { waiting++; continue; }
    due++;
    await run(`release ${Number(data.readBigUInt64LE(106)) / 1e9} SOL (receipt ${pubkey.toBase58()})`, [new TransactionInstruction({ programId: PROGRAM,
      keys: [k(config), k(memorial, true), k(pda('memorial_escrow', memorial.toBuffer()), true), k(pubkey, true), k(buyer, true), k(treasury, true)],
      data: code('release_offering') })]).catch((e) => { failed++; console.log(`FAIL  ${String(e?.message ?? e).split('\n')[0]}`); }); // the next ones still go out
  }
  console.log(`${SEND ? 'DONE' : 'DRY RUN'}  ${due} due, ${waiting} still waiting, ${closed} at closed memorials (only their buyers can take those)${failed ? `, ${failed} FAILED` : ''}`);
  process.exit(failed ? 1 : 0);
}

// ---- open ----
if (!new PublicKey(cfg.data.subarray(8, 40)).equals(signer.publicKey)) fail('this key is not the config admin');
const file = outsideRepo(option('--record') ?? fail('--record <file.json> is needed (make it with --new-record)'));
const bytes = readFileSync(file);
const record = JSON.parse(bytes.toString('utf8'));
if (record.memorial !== PUNCH.slug) fail('this record belongs to another memorial');
if (!/^[0-9a-f]{64}$/.test(record.salt ?? '')) fail('the record has no 256-bit salt');
if (new Set((record.sources ?? []).map((s) => new URL(s).host)).size < 2) fail('a memorial needs two sources from two sites');
const recordHash = createHash('sha256').update(bytes).digest();
// Fixed for good at the opening, so an empty or a wrong value must never pass as "no keeper".
const keeper = args.includes('--keeper') ? address(option('--keeper')) : PublicKey.default;
const keeperBps = keeper.equals(PublicKey.default) ? 0 : KEEPER_BPS;

const memorialId = new PublicKey(createHash('sha256').update(`godsare.fun/memorial/${PUNCH.slug}`).digest());

// An NFT keeps its link for ever, so the files behind the links have to be online first.
if (genesis === DEVNET_GENESIS) for (const g of GOODS) {
  const link = g.uri.replace('{id}', memorialId.toBuffer().subarray(0, 8).toString('hex'));
  const page = await fetch(link).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!page?.name || !(await fetch(page.image).then((r) => r.ok, () => false))) fail(`${link} or its picture isn't online (deploy the site first)`);
}

const step = (what, instructions) => run(what, instructions).catch((e) => fail(String(e?.message ?? e).split('\n')[0]));
// Only the program of the second upgrade gives the keepsake to the giver, with a link of its own. It is also the only one that
// refuses goods whose link has no {id}: so that is how We ask which program is live, before anything is opened for good.
{
  const plain = Buffer.concat(GOODS.flatMap((g) => [u64(g.cents), str(g.name), str(g.uri.replace('{id}', 'x'))]));
  const ask = new Transaction().add(new TransactionInstruction({ programId: PROGRAM,
    keys: [k(signer.publicKey, true, true), k(config), k(memorialConfig, true), k(SystemProgram.programId)], data: Buffer.concat([code('set_memorial_goods'), plain]) }));
  ask.feePayer = signer.publicKey;
  ask.recentBlockhash = (await c.getLatestBlockhash()).blockhash;
  const answer = await c.simulateTransaction(ask, [signer]);
  const refused = answer.value.err?.InstructionError?.[1]?.Custom;
  if (refused !== 6005) fail(`the second upgrade isn't live yet: goods without {id} should be refused with 6005, and got ${JSON.stringify(answer.value.err)}`);
  pass('the program is the one that gives the keepsake to its giver');
}

const inPlace = async () => (await c.getAccountInfo(memorialConfig))?.data.subarray(9, 9 + goodsBytes.length).equals(goodsBytes) === true;
if (await inPlace()) pass('the two goods are already in place');
else await step('set the two goods', [new TransactionInstruction({ programId: PROGRAM,
  keys: [k(signer.publicKey, true, true), k(config), k(memorialConfig, true), k(SystemProgram.programId)],
  data: Buffer.concat([code('set_memorial_goods'), goodsBytes]) })]);

const memorial = pda('memorial', memorialId.toBuffer());
if (await c.getAccountInfo(memorial)) pass('the memorial is already open');
else await step('open the memorial', [new TransactionInstruction({ programId: PROGRAM,
  keys: [k(signer.publicKey, true, true), k(config), k(memorial, true), k(pda('memorial_escrow', memorial.toBuffer()), true), k(SystemProgram.programId)],
  data: Buffer.concat([code('open_memorial'), memorialId.toBuffer(), Buffer.from([EVENT_MODE]), recordHash, keeper.toBuffer(), u16(keeperBps)]) })]);

// Verify by reading the chain back, never from the send result.
const account = await c.getAccountInfo(memorial);
if (!account) { if (SEND) fail('the memorial is missing'); console.log(`DRY RUN  id ${memorialId.toBase58()}, memorial ${memorial.toBase58()}, keeper ${keeperBps ? keeper.toBase58() : 'none'}`); process.exit(0); }
const m = readMemorial(account.data);
if (!account.owner.equals(PROGRAM) || !m.id.equals(memorialId) || m.mode !== EVENT_MODE) fail('the memorial on-chain is another one');
if (!m.recordHash.equals(recordHash)) fail('the hash on-chain is not the hash of this record');
if (!m.keeper.equals(keeper) || m.keeperBps !== keeperBps) fail(`the keeper on-chain is ${m.keeper.toBase58()} with ${m.keeperBps} bps`);
if (m.voided || !m.salesOpen) fail('the memorial is closed or its offerings are paused');
if (!(await inPlace())) fail('the goods on-chain differ');
pass(`open: id ${memorialId.toBase58()}, memorial ${memorial.toBase58()}, keeper ${keeperBps ? `${keeper.toBase58()} (${keeperBps} bps)` : 'none'}, record and goods verified on-chain`);
console.log(`DONE  signer ${(await c.getBalance(signer.publicKey)) / 1e9} SOL`);
