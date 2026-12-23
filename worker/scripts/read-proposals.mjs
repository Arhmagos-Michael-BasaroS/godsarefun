// Reads the proposals visitors sent: node scripts/read-proposals.mjs [base_url] [env_file]
// The key is PROPOSALS_READ_KEY, from the environment or from the env file. It is never printed.
import { readFileSync } from 'node:fs';

const base = (process.argv[2] ?? 'https://godsare.fun').replace(/\/+$/, '');
let key = process.env.PROPOSALS_READ_KEY ?? '';
if (!key && process.argv[3]) key = /^PROPOSALS_READ_KEY=(.+)$/m.exec(readFileSync(process.argv[3], 'utf8'))?.[1].trim() ?? '';
if (key.length < 32) { console.log('No PROPOSALS_READ_KEY of 32+ characters. Give it in the environment, or name an env file.'); process.exit(2); }

const proposals = [];
for (;;) {
  const after = proposals.at(-1)?.id ?? 0;
  const res = await fetch(`${base}/api/memorials/proposals/inbox?after=${after}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20000) });
  if (res.status !== 200) { console.log(`The Worker answered ${res.status}. 404 means a wrong key, or none set on the Worker.`); process.exit(1); }
  const page = (await res.json()).proposals;
  if (page.length === 0) break;
  proposals.push(...page);
}
for (const p of proposals) {
  console.log(`\n#${p.id}  ${p.receivedAt}  ${p.mode}\n  ${p.title}\n  ${p.summary}`);
  for (const link of p.sources) console.log(`  - ${link}`);
  if (p.mode === 'memorial') console.log(`  symbol: ${p.symbol ?? 'no wish (the flame)'}`);
  console.log(`  wallet: ${p.wallet ?? 'none'}`);
}
console.log(`\n${proposals.length} proposal(s). They are private: check both articles before anything opens.`);
