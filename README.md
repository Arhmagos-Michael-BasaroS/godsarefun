# godsare.fun ⛩️🏮

**The first Pray-for-Grace world.** *Pray. Collect. Flex.*

Every token has a **Shrine**. Before You buy, open its Shrine and **read the Omens**: plain-language signs drawn from live market data. Watch its sky change with the market. Light a lantern, make an offering, and keep a relic on **Your own Altar**.

> Spiritual-culture entertainment. **Devnet only** during the hackathons, with no real money. Omens are signs, not advice, and no Shrine's coin is the real token it honors.

---

## What You can do (Long Tail build)

| You | What happens |
|---|---|
| **Browse** | Live Token Shrines from Solana's trending and new pools, or paste any token address |
| **Read the Omens** | Three plain cards: can more tokens still be minted or holdings of it be frozen, who holds the supply, how old and deep the pools are, and whether people are buying or selling |
| **Pray** | Once a day per Shrine: light a lantern for everyone to see, and receive a little Grace (the Shrine's own coin) and Astral |
| **Offer** | Choose an offering or a relic: its cost is shown in USD (via Coingecko) and paid in devnet SOL. Each one is a Metaplex Core NFT: keep it on Your Altar, or gift it to the Shrine |
| **My Altar** | Your relics in one place, to share with friends |

**New to crypto? Start here.** Open **https://godsare.fun**.
1. Install a Solana wallet (Phantom or Solflare) and set it to **Devnet**: the app's **Devnet Guide & Faucet** button shows where that setting is in each wallet.
2. In the same panel, **Get Devnet SOL for This Wallet** opens the official Solana faucet with Your address filled in. Test SOL has no value; no real money is used.
3. Open the **BONK**, **WIF** or **JUP** Shrine (under *Live on Solana Devnet*), read its Omens, and press **Pray**. Then make an offering in **Offer / Relics** and find it on **My Altar**.

*Omens work for any Solana token You paste. Praying and offering on-chain work where a devnet Shrine exists: today BONK, WIF and JUP, opened at their real token addresses.*

## Built for

| Event | Deadline | Focus |
|---|---|---|
| Coingecko × Superteam, **Long Tail: Consumer Apps** | 15 Dec 2026, 23:59 UTC | Token Shrines, Omens and the Shrine sky, driven by Coingecko data |
| **Colosseum Eternal** | sprint from 16 Dec 2026 | the full product |

**All code in this repository was written from 2 Dec 2026 onward.** The CHANGELOG below records what was built when.

## Run it

**The live app:** https://godsare.fun (Solana devnet). Nothing to install but a wallet.

### The app on Your machine, with no keys (3 commands)
The app talks to Our live API (the Worker), so You need no Coingecko key, no RPC key and no signer:
```bash
git clone <this repository> godsarefun && cd godsarefun/app
npm ci
VITE_API_BASE_URL=https://godsare.fun npm run dev     # then open http://localhost:5173
```
Requires Node.js 22 or newer (tested on 24). Everything works, buying included.

### Everything on Your machine
```bash
cp env.example .env       # set COINGECKO_API_KEY (an Analyst/Pro key; or a Demo key with
                          #   COINGECKO_API_BASE=https://api.coingecko.com/api/v3) and HELIUS_API_KEY
                          #   (free plan: the Omens read mint/freeze authority with it; public RPCs refuse Workers)
git config core.hooksPath .githooks          # secret scan on every commit
cd worker && npm ci && npm run dev           # the Worker on http://127.0.0.1:8787 (reads ../.env)
cd ../app && npm ci && npm run dev           # the app on http://localhost:5173 (/api goes to the Worker)
```
Buying needs a SOL/USD quote signed by the devnet quote key, which only the live Worker holds. On Your own Worker the shop says the quote is unavailable; Omens, Pray and My Altar work fully.

### Tests
```bash
cd worker && npm test                        # the Worker: routes, cache, Omens, the signed quote
cd app && npm test && npm run typecheck      # the app: the on-chain client, quotes, scenes, copy rules
cd e2e && npm ci && npm run test:mock        # browser journeys (Playwright, mocked API)
cd programs && cargo test                    # the Anchor program (LiteSVM against the real Metaplex Core)
```

### What is where
| Folder | What |
|---|---|
| `app/` | Vite + React + three.js (WebGPU, with a WebGL2 fallback): the hero, Shrines, Omens, Pray, the shop, My Altar |
| `worker/` | Cloudflare Worker: the Coingecko proxy with a KV cache (`/api/cg/*`), the Omens (`/api/omens`), the signed SOL/USD quote (`/api/quote`). Also serves the app in production |
| `programs/shrine/` | the Anchor program: Spaces, Grace on its curve, the shop (Metaplex Core NFTs), daily prayer |
| `e2e/` | Playwright journeys and the public-copy checks |

**On devnet:** program `BdEJT5Mpzuohn79vMoivnUQGDhPAP9nf1GbkC69Fgjur`, **built from commit `12fad2b`** (SBPF v3). The source here also carries reviewed follow-ups (commit `a09b879`) that are not yet deployed to devnet.

## Data and attribution

**Powered by [Coingecko API](https://www.coingecko.com/en/api/).** Live Token Shrines and *Stormy skies*: on-chain trending and new pools · Omens: token info, top holders, pools, recent trades · the Shrine sky: pool OHLCV candles · USD costs: the SOL/USD rate. Mint and freeze authority are read directly from Solana. A Cloudflare Worker calls and caches the API, so the key never reaches the browser. Token icons load from Coingecko's public image service.

## Safety and respect

- API keys live only in `.env` and Worker secrets; `scripts/secret-scan.sh` runs on every commit.
- Fan spaces of public figures show a name and a symbol, never a likeness, and say plainly that no money reaches the person unless they claim the space. Private individuals are not allowed.
- The deities and prophets of the world's faiths are not available on this platform, out of respect.
- Creators upload only their own original work.

## License

[Business Source License 1.1](LICENSE): source-available for review, testing and judging; production use needs a commercial license. It converts to GPL-3.0-or-later on 2030-12-02.

## CHANGELOG

- **2026-12-02:** repository created; architecture, team board, the temple sketch (`prototype/temple-sketch.html`), the secret-scan hook, setup scripts.
- **2026-12-04:** architecture v1.9 after an independent cross-verification; the Long Tail scope re-baselined. The Worker (`/api/cg/*`, Omens), the `shrine` program (live on devnet the same day), the app scaffold, the Shrine page and the first 3D scene.
- **2026-12-05 – 12-10:** the signed SOL/USD quote (`/api/quote`); the on-chain client (Pray, the shop, My Altar); reviews of every module; NFT cards; the copy linter.
- **2026-12-11:** the modules joined into one build and walked end to end in a browser; `/api/omens` routed; the BONK, WIF and JUP Shrines opened on devnet at their real token addresses.
- **2026-12-12:** honest transaction outcomes; the official faucet link; relic art; the WebGPU temples (C2) as the Shrine and Altar scenes; *Stormy skies*; a money-path review; the production deploy to godsare.fun.
