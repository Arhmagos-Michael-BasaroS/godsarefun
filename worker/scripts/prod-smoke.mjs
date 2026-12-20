// The production smoke: node scripts/prod-smoke.mjs <base_url> [env_file]
// The app pages (static + SPA fallback), the API (health, Coingecko, Omens, a SIGNED quote that matches the on-chain
// quote key and verifies), the shared candles (read only: it never lights one), the 404 boundary, and no secret in
// any body or header. Exits 1 on any failure.
import { readFileSync } from 'node:fs';

const base = (process.argv[2] ?? '').replace(/\/+$/, '');
if (!/^https?:\/\//.test(base)) { console.log('usage: prod-smoke.mjs <base_url> [env_file]'); process.exit(2); }
const SECRETS = [];
if (process.argv[3]) for (const line of readFileSync(process.argv[3], 'utf8').split(/\r?\n/)) {
  const m = /^(COINGECKO_API_KEY|HELIUS_API_KEY|QUOTE_SIGNER_KEYPAIR)=(.+)$/.exec(line);
  if (m && m[2].trim().length >= 8) SECRETS.push([m[1], m[2].trim()]);
}
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const CONFIG_PDA = 'DRWZePZVxRYJM6FhM7KgffC9gGQEbP5jjB5vGt75NCbA';
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const b58 = (bytes) => { let n = 0n; for (const b of bytes) n = (n << 8n) | BigInt(b); let s = ''; while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; } for (const b of bytes) { if (b) break; s = '1' + s; } return s; };
const unb58 = (s) => { let n = 0n; for (const c of s) n = n * 58n + BigInt(B58.indexOf(c)); const out = []; while (n > 0n) { out.unshift(Number(n & 255n)); n >>= 8n; } for (const c of s) { if (c !== '1') break; out.unshift(0); } return Uint8Array.from(out); };
const hex = (h) => Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16)));

let total = 0, failed = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
async function get(path, init = {}) {
  const res = await fetch(base + path, { redirect: 'manual', signal: AbortSignal.timeout(20000), ...init });
  const text = await res.text();
  const all = text + JSON.stringify([...res.headers]);
  for (const [name, value] of SECRETS) if (all.includes(value)) { console.log(`FAIL  SECRET LEAKED: ${name} in ${path}`); process.exit(1); }
  let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { res, text, json };
}

const home = await get('/');
check('the app shell loads', home.res.status === 200 && home.text.includes('id="root"'), String(home.res.status));
const js = /src="(\/assets\/index-[^"]+\.js)"/.exec(home.text)?.[1];
const bundle = js ? await get(js) : null;
check('the app bundle loads', bundle?.res.status === 200 && bundle.text.length > 100_000, js ?? 'no script tag');
const deep = await get(`/s/${BONK}`);
check('a deep link (/s/<mint>) gets the app, not a 404', deep.res.status === 200 && deep.text.includes('id="root"'), String(deep.res.status));

const health = await get('/api/health');
check('/api/health', health.json?.ok === true && health.json?.cache === true, health.text.slice(0, 80));
const sol = await get('/api/cg/sol-usd');
check('/api/cg/sol-usd (Coingecko through the cache)', sol.res.status === 200 && sol.json?.meta?.source === 'CoinGecko' && sol.json?.data?.solana?.usd > 0, `$${sol.json?.data?.solana?.usd}`);
const omens = await get(`/api/omens/${BONK}`);
check('/api/omens/<BONK>: 3 cards, authorities read', omens.res.status === 200 && omens.json?.cards?.length === 3 && omens.json?.authorities?.status === 'ok', omens.json?.cards?.[0]?.headline ?? omens.text.slice(0, 80));

const q = await get('/api/quote');
const d = q.json?.data;
check('/api/quote answers', q.res.status === 200 && !!d?.signature_hex, q.text.slice(0, 80));
if (d?.signature_hex) {
  const rpc = await fetch('https://api.devnet.solana.com', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [CONFIG_PDA, { encoding: 'base64' }] }) }).then((r) => r.json());
  const cfg = Buffer.from(rpc.result.value.data[0], 'base64');
  const onChainSigner = b58(cfg.subarray(8 + 64, 8 + 96)); // discriminator, admin, treasury, quote_signer
  check('the quote signer = the on-chain quote key', d.quote_signer === onChainSigner, onChainSigner);
  const msg = hex(d.message_hex);
  const expectMsg = new Uint8Array(36); expectMsg.set(new TextEncoder().encode('godsarefun:solusd:v1'));
  new DataView(expectMsg.buffer).setBigUint64(20, BigInt(d.sol_usd_micro), true); new DataView(expectMsg.buffer).setBigInt64(28, BigInt(d.expires_at), true);
  check('the signed message is the exact 36 bytes the program checks', Buffer.compare(Buffer.from(msg), Buffer.from(expectMsg)) === 0);
  const key = await crypto.subtle.importKey('raw', unb58(onChainSigner), { name: 'Ed25519' }, false, ['verify']);
  check('the signature verifies with the on-chain key', await crypto.subtle.verify({ name: 'Ed25519' }, key, hex(d.signature_hex), msg));
  const ttl = Number(d.expires_at) - Math.floor(Date.now() / 1000);
  check('the quote expires within the program window (≤ 300 s)', ttl > 30 && ttl <= 300, `${ttl} s`);
}
check('an unknown API path is a 404 (no open proxy)', (await get('/api/cg/nope')).res.status === 404);

// The shared candles. Read only: the smoke never lights a candle, so it never changes a count anyone sees.
const candles = await get('/api/candles');
check('/api/candles: the shared counts answer', candles.res.status === 200 && !!candles.json?.candles && typeof candles.json.candles === 'object', candles.text.slice(0, 80));
const foreign = await get('/api/candles/punch-vigil', { method: 'POST', headers: { Origin: 'https://not-godsare.example' } });
check('a candle sent from another site is refused (403), so nothing is counted', foreign.res.status === 403, String(foreign.res.status));
console.log(`\n${failed ? 'FAILED' : 'ALL PASS'}: ${total - failed}/${total}${SECRETS.length ? ` · key-leak check ON (${SECRETS.length} secrets)` : ' · key-leak check OFF (no env file)'}`);
process.exit(failed ? 1 : 0);
