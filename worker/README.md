# godsare.fun Worker: `/api/cg/*` (W1)

A Cloudflare Worker that proxies a **fixed set** of Coingecko endpoints for the app, with a KV cache.
**The Coingecko key lives only here**, as a Worker secret. The browser never sees it (a leaked key disqualifies a Long Tail entry).

Owner: Seshat (The Forge) · Reviewer: Gemini (Ada & Incrucio) · Consumers: F1/F2 (the app), W2 (`/api/omens`).

## Run it

```bash
cd worker
npm ci
npm test                       # 89 unit tests (fake KV + stubbed fetch, no network)
npm run typecheck
npx wrangler dev --env-file /mnt/g/Chas_Ars/godsarefun/.env --ip 127.0.0.1 --port 8787
node scripts/smoke.mjs http://127.0.0.1:8787 /mnt/g/Chas_Ars/godsarefun/.env   # 23 live checks + the key-leak check
```

`--env-file` reads the git-ignored repo `.env` in place (`COINGECKO_API_KEY`, `COINGECKO_API_BASE`), so the key is never copied. Local KV and the rate limiter are simulated by wrangler.

**Deploy (only on Arhmagos's GO, in his Cloudflare account):**
1. `npx wrangler kv namespace create CG_CACHE` → put the id in `wrangler.toml`.
2. `npx wrangler secret put COINGECKO_API_KEY`.
3. Set `ALLOWED_ORIGINS` to the real app origins.
4. `npx wrangler deploy`, then `node scripts/smoke.mjs https://<worker-url>`.

## The contract

All routes are `GET`. Solana addresses are base58, 32–44 characters. Unknown routes answer **404**; this is not an open proxy.
Parameters not listed here are **dropped** (never forwarded).

### Success envelope

```json
{
  "meta": { "source": "CoinGecko", "fetched_at": "2026-12-04T00:39:54.000Z", "age_s": 12, "cache": "hit" },
  "data": { "...": "the Coingecko JSON, unchanged" }
}
```

- `data` is Coingecko's body as is. The on-chain routes use JSON:API (`data` / `included` / `relationships`), so the app reads `body.data.data…`.
- **The badge** "Data by CoinGecko API · updated Xs ago": `X = meta.age_s + seconds since the response arrived` (or compute it from `meta.fetched_at`).
- `meta.cache`:
  - `miss`: fresh from Coingecko;
  - `hit`: served from KV inside the route's freshness window;
  - `stale`: Coingecko failed (429 / 5xx / timeout / auth), so this is the last good answer, up to 1 h old. Show its real age.
- Headers: `X-Cache` mirrors `meta.cache`. `Cache-Control: public, max-age=<freshness left>` (0 when stale).

### Routes

| Route | Params (default) | Coingecko path | Fresh for |
|---|---|---|---|
| `/api/cg/sol-usd` | — | `/simple/price?ids=solana&vs_currencies=usd&include_last_updated_at=true` | 30 s |
| `/api/cg/pools/trending` | `duration` 5m\|1h\|6h\|**24h** · `page` **1**–10 | `/onchain/networks/solana/trending_pools?include=base_token,quote_token` | 60 s |
| `/api/cg/pools/new` | `page` **1**–10 | `/onchain/networks/solana/new_pools?include=base_token,quote_token` | 60 s |
| `/api/cg/token/:mint` | — | `/onchain/networks/solana/tokens/:mint` | 60 s |
| `/api/cg/token/:mint/info` | — | `…/tokens/:mint/info` | 10 min |
| `/api/cg/token/:mint/holders` | — | `…/tokens/:mint/top_holders` | 5 min |
| `/api/cg/token/:mint/pools` | `page` **1**–10 | `…/tokens/:mint/pools?include=base_token,quote_token` | 2 min |
| `/api/cg/token/:mint/trades` | — | `…/tokens/:mint/trades` (last 24 h, up to 300) | 30 s |
| `/api/cg/pool/:pool/trades` | — | `…/pools/:pool/trades` | 30 s |
| `/api/cg/pool/:pool/ohlcv/:tf` | `tf` day\|hour\|minute · `aggregate` day: **1** · hour: **1**\|4\|12 · minute: **1**\|5\|15 · `limit` 1–1000 (**100**) · `token` **base**\|quote | `…/pools/:pool/ohlcv/:tf?…&currency=usd` | minute 60 s · hour 5 min · day 30 min |
| `/api/health` | — | — (`{ ok, upstream, cache }`; never the key) | — |
| **`/api/quote`** | — | signs `simple/price` SOL/USD (via the cache) | never cached (`no-store`) |

Every path was verified live on 2026-12-04 with the Analyst key (12/12 → 200).

### `/api/candles` (the shared candles of `/m`)

- `GET /api/candles` → `{ candles: { "<page>": n } }`. A page nobody has lit a candle on isn't in the list.
- `POST /api/candles/<page>` lights one → `{ slug, counted, candles }`. Only from a page of the same address or an allowed origin (else 403); an unknown page is 404; 429 with `counted: false` once one network address has lit 20 on that page that day. An IPv6 address counts by its /64 (`src/clientKey.ts`), the same key the rate limits use.
- The numbers are **candles, not people**: a browser lights one per page and UTC day, and nothing stops someone from using several.
- They live in one Durable Object (`src/candles.ts`), so candles lit at the same moment are all counted. A visitor's network address is never stored: only a hash with a random salt, and both are deleted when the next day's first candle is lit.
- **Keep Cloudflare's "Pseudo IPv4" off, or on "Add header" only.** On "Overwrite headers", `CF-Connecting-IP` becomes a made-up IPv4 address, and the /64 rule can no longer see IPv6.
- **Rollback:** the first deploy with this store runs a migration, and `wrangler rollback` can't go back past it. To undo, deploy older app code with the `CANDLE_BOOK` binding and the migration kept.

### `/api/memorials/proposals` (what visitors propose on `/m`)

- `POST` `{ mode, title, summary, sources, wallet, symbol }` keeps a proposal → 201 `{ received, first }`. `first` is true when nobody sent one of these articles before; the time is ours. Same origin rule as the candles; at most 5 a day per network address (429), 200 a day from everyone together (503 `queue_full`) and 4 KB (413).
- `symbol` is the sign the visitor wishes for a memorial, an id from `app/src/lib/memorialSymbols.ts`. Only its shape is checked: a wish We can't read becomes `null` and never costs the proposal.
- A memorial needs two articles from two different sites. The server checks this itself; the app checks it before sending.
- `GET …/inbox` with `Authorization: Bearer <PROPOSALS_READ_KEY>` lists them, oldest first, 200 at a time (`?after=<the last id>` for the next ones; the script below reads them all). Without the right key it answers 404. Set the key once: `wrangler secret put PROPOSALS_READ_KEY` (32+ characters). Read them with `node scripts/read-proposals.mjs`.
- **They are private.** A proposal may name someone it shouldn't, so nothing here is shown on the site before a person has checked it. After 180 days a proposal is deleted.
- They live in the same Durable Object class as the candles, in an object of their own, so no new migration is needed.
- `GET /api/memorials/proposals` (without `/inbox`) is still the public list of our own pages.

### `GET /api/quote` (I1: the signed SOL/USD quote for `shrine::buy`)

```json
{ "meta": { "source": "CoinGecko", "fetched_at": "…", "age_s": 4, "cache": "hit" },
  "data": { "sol_usd_micro": "69340000", "expires_at": 1796345120,
            "quote_signer": "7oocVEXgd2NALhgU7ZWy2hgNHQp77UN17R9RFsDm8kH7",
            "signature_hex": "<128 hex>", "message_hex": "<72 hex>" } }
```

- **The message** (36 bytes, the program checks it byte for byte): `b"godsarefun:solusd:v1"` ‖ `sol_usd_micro` u64 LE ‖ `expires_at` i64 LE.
- **The client** puts an Ed25519 precompile instruction (signature, `quote_signer`, message) **directly before** `buy`, and passes the same `sol_usd_micro` + `expires_at`. Proven compatible: the Rust `quote_message` and a Solana `Keypair` signature equal this Worker's vector and its WebCrypto signature byte for byte (`programs/shrine/src/quote.rs` tests).
- **Never stale (G3 W1-1):**
  - refused if the rate is `stale` in our cache, > 60 s old here, or CoinGecko's own `last_updated_at` is > 5 min old (→ 503 `rate_stale`);
  - refused outside $1–$100k (→ 502 `rate_out_of_range`).
  - `expires_at` = now + 120 s (the program allows ≤ 300 s).
- **The key:** Worker secret `QUOTE_SIGNER_KEYPAIR` = the devnet quote key's Solana keypair JSON (64 bytes). `npx wrangler secret put QUOTE_SIGNER_KEYPAIR < ~/.config/godsarefun/keys/devnet-quote-signer.json`. Never a `[var]`, never in git.
  - On load, a sign/verify self-check proves the public half matches the seed; a mismatch → 500 `misconfigured`.
  - Locally: `--env-file` a mode-600 file outside the repo that holds `QUOTE_SIGNER_KEYPAIR=[…]`.

### Errors

Errors are JSON, with `Cache-Control: no-store`. The upstream body is never echoed.

| Status | `error` | Meaning |
|---|---|---|
| 400 | `bad_request` (+ `detail`) | a bad address or parameter (validated before any upstream call) |
| 400 | `upstream_rejected_params` | Coingecko answered 400/422 |
| 404 | `not_found` | an unknown route, or Coingecko doesn't know the token/pool (negative-cached for 60 s) |
| 405 | `method_not_allowed` | only `GET` (and CORS `OPTIONS`) |
| 429 | `rate_limited` | over 120 requests/min from one IP (`Retry-After: 60`). If the limiter binding itself fails, requests pass (fail open, logged) |
| 500 | `misconfigured` | no key, or a base URL that isn't the official Coingecko API |
| 502 | `upstream_unavailable` · `upstream_auth` · `upstream_bad_response` | Coingecko failed (or sent a 200 that isn't a JSON object) and there was no stale copy |
| 503 | `upstream_rate_limited` | Coingecko answered 429 and there was no stale copy (`Retry-After`: Coingecko's value clamped to 1–300 s, else 30) |

## Notes for the consumers

**W2 (`/api/omens`, hybrid Divination):**
- `/info` carries `mint_authority`, `freeze_authority`, `gt_score` (+ `gt_score_details`), `holders`, `is_honeypot`, `developer_holding_percentage`, `categories`.
  - When an authority field is `null` (fresh tokens), fall back to the RPC `getParsedAccountInfo` (ARCHITECTURE A3).
- 24 h buy/sell pressure: `/token/:mint/trades` rows carry `kind` (buy/sell), `volume_in_usd` and `is_anomalous`. Skip anomalous rows.
- Pool age and liquidity: `/token/:mint/pools`, `attributes.pool_created_at` and `reserve_in_usd`.

**F2 (hero + the Shrine sky):**
- In trending/new pools, a token's `relationships.base_token.data.id` is `solana_<mint>`. Its name, symbol and image are in `included[]`.
- An OHLCV row is `[unix_ts, open, high, low, close, volume_usd]`, newest first (`body.data.data.attributes.ohlcv_list`).
- For a Token Shrine, take the token's top pool from `/token/:mint/pools`, then that pool's OHLCV with `token=base` when the token is the pool's base.
- USD tags: `body.data.solana.usd` from `/sol-usd`.

## Security choices (for the reviewer)

1. **A route table, not a pass-through.** One public route = one upstream path. The query string is rebuilt from validated values (enums, bounded integers, base58), so a client can't reach other Coingecko endpoints, inject `include=` or forge cache keys.
2. **The key goes in a header only, and only to `pro-api.coingecko.com` or `api.coingecko.com`.** Any other base URL makes the Worker answer 500 without calling out. A unit test asserts the key never appears in any response body or header, and the live smoke run checks the same.
3. **Quota protection:**
   - the per-IP limiter (120/min);
   - the KV cache with per-route freshness;
   - 404s negative-cached for 60 s (random-address spam costs one call a minute);
   - stale-if-error when Coingecko throttles us.
4. **The entry module exports only the handler.** workerd treats any other named export of `src/index.ts` as an entrypoint and won't start. The first real `wrangler dev` run caught this; a unit test now guards it.

**Known limits (fine for the Long Tail, revisit for Eternal):**
- No request coalescing: a cold key under a burst can make a few parallel upstream calls (bounded by the limiter and the 500/min plan).
- KV is eventually consistent across PoPs, so another region may refetch within its window.
- The KV id in `wrangler.toml` is a placeholder until the deploy.
