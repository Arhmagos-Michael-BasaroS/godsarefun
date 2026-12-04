// Live smoke test for /api/omens against a running Worker (wrangler dev or deployed URL).
// Usage: node scripts/omens-smoke.mjs [baseUrl=http://127.0.0.1:8787] [path/to/.env]
// Checks Helius mainnet + devnet getAccountInfo (jsonParsed), CoinGecko Omens cards,
// KV caching, validation/CORS/405 guards, Freeze v1.10 copy compliance, and zero key leaks.
import { readFileSync } from 'node:fs';

const base = (process.argv[2] ?? 'http://127.0.0.1:8787').replace(/\/+$/, '');
const envPath = process.argv[3];

const secrets = [];
if (envPath) {
  const lines = readFileSync(envPath, 'utf8').split('\n');
  for (const keyName of ['COINGECKO_API_KEY', 'HELIUS_API_KEY']) {
    const line = lines.find((l) => l.startsWith(`${keyName}=`));
    const value = line ? line.slice(keyName.length + 1).trim() : '';
    if (value) secrets.push({ name: keyName, value });
  }
}

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const WSOL = 'So11111111111111111111111111111111111111112';

const FORBIDDEN_PATTERNS = [
  /\byields?\b/i,
  /\breturns?\b/i,
  /\b(rises?|rising)\b/i,
  /\bpric(?:e|es|ed|ing)\b/i,
  /\$\s*[\d,.]*\s*\/\s*(mo|month)\b/i,
  /\bvolatil(e|ity)\b/i,
  /\bNNOST\b/i,
];

let total = 0;
let failures = 0;

function check(name, ok, detail = '') {
  total += 1;
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

async function call(path, init) {
  const t0 = Date.now();
  const res = await fetch(base + path, init);
  const text = await res.text();
  const ms = Date.now() - t0;
  const serializedHeaders = JSON.stringify([...res.headers]);

  for (const s of secrets) {
    if (text.includes(s.value) || serializedHeaders.includes(s.value)) {
      throw new Error(`SECRET LEAKED (${s.name}) in response for ${path}`);
    }
  }

  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON */
  }
  return { res, json, ms };
}

function collectCardText(body) {
  const texts = [];
  if (Array.isArray(body?.cards)) {
    for (const card of body.cards) {
      if (typeof card?.title === 'string') texts.push(card.title);
      if (typeof card?.headline === 'string') texts.push(card.headline);
      if (Array.isArray(card?.details)) {
        for (const d of card.details) {
          if (typeof d === 'string') texts.push(d);
        }
      }
    }
  }
  return texts;
}

const bonk1 = await call(`/api/omens/${BONK}`);
const b1 = bonk1.json;
check(
  'BONK mainnet live: 200 + revoked authorities via solana-rpc + 3 cards + attribution',
  bonk1.res.status === 200 &&
    b1?.mint === BONK &&
    b1?.authorities?.status === 'ok' &&
    b1?.authorities?.source === 'solana-rpc' &&
    b1?.authorities?.mintAuthority === null &&
    b1?.authorities?.freezeAuthority === null &&
    Array.isArray(b1?.cards) &&
    b1.cards.length === 3 &&
    b1.cards[0]?.severity === 'clear' &&
    b1?.attribution?.label === 'Data by Coingecko API',
  `${bonk1.res.status} ${bonk1.res.headers.get('x-cache')} ${bonk1.ms} ms · ${b1?.cards?.[0]?.headline}`,
);

const bonk2 = await call(`/api/omens?mint=${BONK}`);
const b2 = bonk2.json;
check(
  'BONK second call (?mint=): cache HIT preserving updatedAtIso',
  bonk2.res.status === 200 &&
    bonk2.res.headers.get('x-cache') === 'HIT' &&
    typeof b1?.attribution?.updatedAtIso === 'string' &&
    b2?.attribution?.updatedAtIso === b1?.attribution?.updatedAtIso,
  `${bonk2.res.headers.get('x-cache')} ${bonk2.ms} ms`,
);

const usdc = await call(`/api/omens/${USDC}`);
const u1 = usdc.json;
check(
  'USDC mainnet live: 200 + active mint/freeze authorities via solana-rpc + warning card',
  usdc.res.status === 200 &&
    u1?.authorities?.status === 'ok' &&
    u1?.authorities?.source === 'solana-rpc' &&
    u1?.authorities?.mintAuthority === 'BJE5MMbqXjVwjAF7oxwPYXnTXDyspzZyt4vwenNw5ruG' &&
    u1?.authorities?.freezeAuthority === '7dGbd2QZcCKcTndnHcTL8q7SMVXAkp688NTQYwrRCrar' &&
    u1?.cards?.[0]?.severity === 'warning',
  `${usdc.res.status} ${usdc.ms} ms · ${u1?.cards?.[0]?.headline}`,
);

const wsolDevnet = await call(`/api/omens/${WSOL}?cluster=devnet`);
const w1 = wsolDevnet.json;
check(
  'wSOL devnet live: 200 + authorities.status=ok via helius devnet solana-rpc',
  wsolDevnet.res.status === 200 &&
    w1?.authorities?.status === 'ok' &&
    w1?.authorities?.source === 'solana-rpc',
  `${wsolDevnet.res.status} ${wsolDevnet.ms} ms · ${w1?.cards?.[0]?.headline}`,
);

const badMint = await call('/api/omens/not-a-mint');
check('invalid mint -> 400', badMint.res.status === 400, `${badMint.res.status}`);

const malformedUri = await call('/api/omens/%E0%A4%A');
check('malformed URI percent-encoding (L1) -> 400', malformedUri.res.status === 400, `${malformedUri.res.status}`);

const postMethod = await call(`/api/omens/${BONK}`, { method: 'POST' });
check('POST -> 405', postMethod.res.status === 405, `${postMethod.res.status}`);

const corsLoopback = await call(`/api/omens/${BONK}`, {
  headers: { Origin: 'http://127.0.0.1:5173' },
});
check(
  'CORS echoes http://127.0.0.1:5173 dev origin',
  corsLoopback.res.headers.get('access-control-allow-origin') === 'http://127.0.0.1:5173',
);

const allCardTexts = [
  ...collectCardText(b1),
  ...collectCardText(u1),
  ...collectCardText(w1),
];
const copyHits = allCardTexts.filter((line) => FORBIDDEN_PATTERNS.some((rx) => rx.test(line)));
check(
  'Freeze v1.10 public copy check across all live card texts',
  allCardTexts.length > 0 && copyHits.length === 0,
  `${allCardTexts.length} lines scanned, ${copyHits.length} hits`,
);

console.log(
  `\n${failures === 0 ? 'ALL PASS' : 'FAILED'}: ${total - failures}/${total}${
    secrets.length > 0 ? ` · key-leak check ON (${secrets.length} keys)` : ' · key-leak check OFF'
  }`,
);
process.exit(failures === 0 ? 0 : 1);
