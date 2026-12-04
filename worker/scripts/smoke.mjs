// Live smoke test of a running Worker (wrangler dev, or a deployed URL) against the real Coingecko API.
// Usage: node scripts/smoke.mjs [baseUrl=http://localhost:8787] [path/to/.env, to assert the key never leaks]
// Prints PASS/FAIL per check and exits 1 on any failure. Never prints the key.
import { readFileSync } from 'node:fs';

const base = (process.argv[2] ?? 'http://localhost:8787').replace(/\/+$/, '');
let key = null;
if (process.argv[3]) {
  const line = readFileSync(process.argv[3], 'utf8').split('\n').find((l) => l.startsWith('COINGECKO_API_KEY='));
  key = line ? line.slice('COINGECKO_API_KEY='.length).trim() || null : null;
}
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
let failures = 0;
let total = 0;

async function get(path, init) {
  const t0 = Date.now();
  const res = await fetch(base + path, init);
  const text = await res.text();
  const ms = Date.now() - t0;
  if (key && (text.includes(key) || JSON.stringify([...res.headers]).includes(key))) throw new Error('KEY LEAKED in response');
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { res, json, ms };
}

function check(name, ok, detail = '') {
  total += 1;
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

const h = await get('/api/health');
check('health ok', h.res.status === 200 && h.json?.ok === true, JSON.stringify(h.json));

const live = [
  ['sol-usd', '/api/cg/sol-usd', (d) => typeof d?.solana?.usd === 'number'],
  ['trending pools', '/api/cg/pools/trending', (d) => Array.isArray(d?.data) && d.data.length > 0],
  ['new pools', '/api/cg/pools/new', (d) => Array.isArray(d?.data) && d.data.length > 0],
  ['token', `/api/cg/token/${BONK}`, (d) => d?.data?.attributes?.symbol === 'Bonk'],
  ['token info (authorities for Omens)', `/api/cg/token/${BONK}/info`, (d) => d?.data?.attributes && 'mint_authority' in d.data.attributes && 'freeze_authority' in d.data.attributes],
  ['token holders', `/api/cg/token/${BONK}/holders`, (d) => Array.isArray(d?.data?.attributes?.holders)],
  ['token pools', `/api/cg/token/${BONK}/pools`, (d) => Array.isArray(d?.data) && d.data.length > 0],
  ['token trades', `/api/cg/token/${BONK}/trades`, (d) => Array.isArray(d?.data)],
];
let pool = null;
for (const [name, path, shape] of live) {
  const a = await get(path);
  check(`${name}: 200 + shape + badge meta`, a.res.status === 200 && shape(a.json?.data) && a.json?.meta?.source === 'CoinGecko' && typeof a.json?.meta?.fetched_at === 'string', `${a.res.status} ${a.json?.meta?.cache} ${a.ms} ms`);
  if (name === 'token pools') pool = a.json?.data?.data?.[0]?.attributes?.address ?? null;
  const b = await get(path);
  check(`${name}: second call is a cache hit`, b.json?.meta?.cache === 'hit', `${b.json?.meta?.cache} ${b.ms} ms`);
}
if (pool) {
  const o = await get(`/api/cg/pool/${pool}/ohlcv/hour?limit=24`);
  const list = o.json?.data?.data?.attributes?.ohlcv_list;
  check('pool OHLCV hour (the Shrine sky)', o.res.status === 200 && Array.isArray(list) && list.length > 0 && list[0].length === 6, `${list?.length} candles`);
  const t = await get(`/api/cg/pool/${pool}/trades`);
  check('pool trades', t.res.status === 200 && Array.isArray(t.json?.data?.data), `${t.json?.data?.data?.length} trades`);
} else {
  check('found a pool for the OHLCV check', false);
}

const bad = await get('/api/cg/token/not-a-mint');
check('bad address → 400', bad.res.status === 400);
const unk = await get('/api/cg/simple/price');
check('unknown route → 404 (no open proxy)', unk.res.status === 404);
const post = await get('/api/cg/sol-usd', { method: 'POST' });
check('POST → 405', post.res.status === 405);
const cors = await get('/api/cg/sol-usd', { headers: { Origin: 'http://localhost:5173' } });
check('CORS for the Vite dev origin', cors.res.headers.get('access-control-allow-origin') === 'http://localhost:5173');

console.log(`\n${failures === 0 ? 'ALL PASS' : 'FAILED'}: ${total - failures}/${total}${key ? ' · key-leak check ON' : ' · key-leak check OFF (no .env given)'}`);
process.exit(failures === 0 ? 0 : 1);
