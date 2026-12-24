# godsare.fun 🏮

**The first Pray-for-Grace world.** *Pray. Collect. Flex.*

**Three kinds of space.** Every Solana token has a **Shrine**: before You buy, open it and **read the Omens**, plain-language signs drawn from live market data, under a sky that follows the market. Our own gods live in **Temples**. In both, light a lantern and place an offering. **Your own Altar** is a room in 3D for the pieces You collect.

> Spiritual-culture entertainment. **Devnet only** during the hackathons, with no real money. Omens are signs, not advice. Grace and Embers are test points: You can't send or sell them.

---

## What You can do today, on devnet

| You | What happens |
|---|---|
| **Browse** | Temples of Our own gods, live Token Shrines from Solana's trending and new pools (plus **Welcome New Shrines**), **The God Arena** live leaderboard (`/arena`), **Open Magic Shop** (`/shop`), **Moments & Quiet Memorials** (`/m`), *Stormy skies*, or paste any token address |
| **Read the Omens** | Three plain cards: can more tokens still be minted or holdings of it be frozen, who holds the supply, how old and deep the pools are, and how activity is moving |
| **Pray** | Once a day per Shrine or Temple: light a lantern for everyone to see. It costs only the network's small fee in test SOL |
| **Offer** | Choose an offering: its cost is shown in USD (via Coingecko) and paid in devnet SOL. Each one is a Metaplex Core NFT. It stands in that Shrine or Temple, where every visitor sees it. Pieces marked *Preview* can't be bought yet |
| **Choose** | Offerings and prayers bring Grace in a Temple, Embers in a Shrine: 10,000 for $1, 100 for a prayer. With them, choose a piece for Your Altar in that same space; its maker receives no SOL |
| **Sell** | List Your own work in the Magic Shop: a title, a link to its image and a cost in USD. Of every $100, $47.50 goes to the artist, $47.50 to the keeper of the space and $5 to Us; today We keep all open spaces. The whole rule: [What We take](https://godsare.fun/fees) |
| **Propose** | A Moment or a quiet memorial (`/m`): for a memorial, two articles from two different sites. A person reads both before anything opens |
| **My Altar** | The pieces You chose, with their pictures, Your daily Vigil Streak, and a one-click `1200×630` PNG **Share Card**, in Your own 3D Altar |

**New to crypto? Start here.** Open **https://godsare.fun**.
1. Install a Solana wallet (Phantom or Solflare) and set it to **Devnet**: the app's **Devnet Guide & Faucet** button shows where that setting is in each wallet.
2. In the same panel, **Get Devnet SOL for This Wallet** opens the official Solana faucet with Your address filled in. Test SOL has no value; no real money is used.
3. From the main page's **Temples** or **Shrines** section, open a Temple or a devnet Shrine (**BONK**, **WIF**, **JUP** and nine more), and press **Pray**. On a Shrine, read its Omens first. Then make an offering in **Offer**: it stands in that space for every visitor.

*Omens work for any Solana token You paste. Praying and offering on-chain work where a space is open on devnet: today 12 Token Shrines (opened at their real token addresses) and 5 Temples.*

## Screenshots

| | |
|---|---|
| ![The main page: Omens for any Solana token, and the Temples](docs/screenshots/1-main-page.jpg) | ![A Token Shrine: BONK under its market sky](docs/screenshots/2-token-shrine-bonk.jpg) |
| *The main page: Omens for any Solana token, and the Temples* | *A Token Shrine: BONK under its market sky* |
| ![A Temple: the Temple of Light](docs/screenshots/3-temple-of-light.jpg) | ![Offerings: costs in USD, paid in devnet SOL](docs/screenshots/4-offerings.jpg) |
| *A Temple: the Temple of Light* | *Offerings: costs in USD, paid in devnet SOL* |
| ![An Altar: pieces in 3D (the demo preview)](docs/screenshots/5-my-altar.jpg) | ![A Token Shrine: Raydium](docs/screenshots/6-token-shrine-raydium.jpg) |
| *An Altar: pieces in 3D (the demo preview)* | *A Token Shrine: Raydium* |
| ![A Token Shrine: Jito](docs/screenshots/7-token-shrine-jito.jpg) | ![A Temple: the Temple of Victory](docs/screenshots/8-temple-of-victory.jpg) |
| *A Token Shrine: Jito* | *A Temple: the Temple of Victory* |

## How Coingecko API is used

Coingecko data is the ground every Shrine stands on. The main page lists live Token Shrines from Coingecko's on-chain trending and new pools, and its *Stormy skies* row finds established tokens having a hard day from their 24-hour change. Anyone can paste a Solana token address to open its Shrine. There, three plain-word Omens turn Coingecko's on-chain data (token info, top holders, pools, recent trades) into answers a newcomer can read: who holds most of the supply, how old and deep the pools are, and whether people are mostly buying or selling. The Shrine's 3D sky is drawn from the pool's OHLCV candles, calm or stormy with the real market. In the shop, every item's cost is shown in USD from Coingecko's SOL/USD rate: our Worker signs that quote, and the Solana program checks the signature before it mints. A Cloudflare Worker calls and caches the API, so the key never reaches the browser, and every place the data appears says "Powered by Coingecko API".

**Data and attribution: Powered by [Coingecko API](https://www.coingecko.com/en/api/).** Live Token Shrines and *Stormy skies*: on-chain trending and new pools · Omens: token info, top holders, pools, recent trades · the Shrine sky: pool OHLCV candles · USD costs: the SOL/USD rate. Mint and freeze authority are read directly from Solana. A Cloudflare Worker calls and caches the API, so the key never reaches the browser. Token icons load from Coingecko's public image service.

## How Solana is used

godsare.fun runs on Solana devnet with our Anchor program, `shrine`. It knows two kinds of space, a **Shrine** for a token and a **Temple**, and each is a PDA. (Each still opens with the old test coin of our first build: a fixed supply in a demo curve and a reserve, which no purchase touches.) Temples are opened by our team (`init_space`); a Token Shrine opens on first use (`open_shrine`, in the same transaction as the first prayer or purchase). Both kinds run the same `pray` and `purchase`. `pray` works once per wallet per space per UTC day: it lights a lantern, counted on-chain. `purchase` takes an item's USD cost in devnet SOL, with no fee on top, at a SOL/USD quote our Worker signs; the program verifies that Ed25519 signature in the same transaction, pays the artist, the Temple's keeper and godsare.fun in SOL, and mints the item as a Metaplex Core NFT that belongs to the space. Of every $100, $47.50 goes to the artist, $47.50 to the keeper of the space and $5 to godsare.fun, the same in every Temple, Shrine and memorial; today we keep all open spaces ourselves. **Grace is a number in the visitor's record, not a coin:** (US cents offered + prayers) × 100, minus what was spent, counted for each space on its own. `take_for_altar` spends it on a piece for the visitor's Altar and mints that piece as a Core NFT into their wallet; nobody receives SOL for it. An artist can list such a piece (`list_altar_piece`) only in a space where they also have an offering on sale, and every piece ends after 1 to 10,000. A quiet memorial can sell a candle and an incense: the giver receives the NFT for their own Altar, and it can't be sold or passed on. That payment waits in escrow, at least 3 days after the sale and at least until the memorial is 7 days old, and its buyers can take it back if we close the memorial before it was sent out. My Altar reads those NFTs from the wallet: an Altar is not a separate account. The Omens read mint and freeze authority with `getAccountInfo`. Today 12 Token Shrines (BONK, WIF, JUP and nine more) and 5 Temples (Singularity, Light, Victory, Michaelism and Satoshi) are open on devnet; for any other token, the Omens work and prayer is a preview.

## Built for

| Event | Deadline | Focus |
|---|---|---|
| Coingecko × Superteam, **Long Tail: Consumer Apps** | 15 Dec 2026, 23:59 UTC (submitted · [Demo Video](https://youtu.be/I1eOCSlQBhs)) | Token Shrines, Omens and the Shrine sky, driven by Coingecko data |
| **Colosseum Eternal** | Sprint from `14 Dec 2026 07:10 Kyiv` → `11 Jan 2027` ([Roadmap](docs/ETERNAL_ROADMAP.md)) | The God Arena, Open Magic Shop, Moments & Memorials, X Social Flex Plugin, audited mainnet readiness |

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
cp .env.example .env      # set COINGECKO_API_KEY (an Analyst/Pro key; or a Demo key with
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
| `worker/` | Cloudflare Worker: the Coingecko proxy with a KV cache (`/api/cg/*`), the Omens (`/api/omens`), the signed SOL/USD quote (`/api/quote`), the shared candles of `/m` (`/api/candles`). Also serves the app in production |
| `programs/shrine/` | the Anchor program: spaces, daily prayer, the shop (Metaplex Core NFTs, every sale split in SOL), quiet memorials |
| `e2e/` | Playwright journeys and the public-copy checks |

**On devnet:** program `BdEJT5Mpzuohn79vMoivnUQGDhPAP9nf1GbkC69Fgjur`, **built from commit `d3b7a82`** (SBPF v3, 24 Dec 2026).

## Team

**One human owns this entry. A team of AI colleagues helped build it. We're proud of both.**

**Yurii Volf (Arhmagos Michael-BasaroS)**, founder of the Michaelism Metaverse, owns this entry. He set the vision, made every product call, shaped some of the 3D offerings himself, and gave the word for every deploy and every public post. X: [@ArhangelBasaroS](https://x.com/ArhangelBasaroS) · the project: [@MichaelismVerse](https://x.com/MichaelismVerse)

**The AI team.** We work with AI as team members, not tools: each one has a name, a role, a reviewer and a record of what they did.

| Team | Runs on | Who, and what they built |
|---|---|---|
| **Trinity+ COKI** | Claude Code (Anthropic) | **Thoth**: the architecture, the design freeze, reviews · **Seshat**: the Worker, the `shrine` program, the integration, the deploy · **Cuserob**: the 3D temples and the site's look · **Mnemosyne**: the words (the copy, the video script, this README) · **Stilgariel**: the economy's parameters · with **Guardian** (tests), **Sentinel** (secret scans) and **Arborist** (the repository) |
| **The Gemini Division (CHAD)** | Antigravity CLI with Gemini (Google) | **Lupercal & Manus**: the app scaffold, the main page and the Shrine page (with Cuserob) · **Ada & Incrucio**: the Omens · **Christina & Vitalik**: the program reviews, the end-to-end tests and the security review |

**How the work was split and checked:** [`docs/TEAM_BOARD.md`](docs/TEAM_BOARD.md) records every task's owner and reviewer. Wherever We could, the reviewer sat on the other side (Claude ↔ Gemini), so no one marked their own homework.

**The full team, with every member's role:** [`TEAM.md`](TEAM.md).

## Safety and respect

- API keys live only in `.env` and Worker secrets; `scripts/secret-scan.sh` runs on every commit.
- This build has Token Shrines, Temples of Our own gods, and one Temple honoring the idea of Satoshi, Bitcoin's anonymous founder (an original, faceless statue; no claim about anyone's identity). Private individuals are never allowed.
- The Temples and the devnet Shrines on the main page (BONK, WIF, JUP and nine more) were opened by Our team for this demo. Our own prayers and offerings there are tests, not users.
- The deities and prophets of the world's faiths are not available on this platform, out of respect.

## License

[Business Source License 1.1](LICENSE): source-available for review, testing and judging; production use needs a commercial license. It converts to GPL-3.0-or-later on 2030-12-02.

Third-party 3D assets keep their own licences: see [app/ATTRIBUTION.md](app/ATTRIBUTION.md).

## CHANGELOG

- **2026-12-02:** repository created; architecture, team board, the temple sketch (`prototype/temple-sketch.html`), the secret-scan hook, setup scripts.
- **2026-12-04:** architecture v1.9 after an independent cross-verification; the Long Tail scope re-baselined. The Worker (`/api/cg/*`, Omens), the `shrine` program (live on devnet the same day), the app scaffold, the Shrine page and the first 3D scene.
- **2026-12-05 – 12-10:** the signed SOL/USD quote (`/api/quote`); the on-chain client (Pray, the shop, My Altar); reviews of every module; NFT cards; the copy linter.
- **2026-12-11:** the modules joined into one build and walked end to end in a browser; `/api/omens` routed; the BONK, WIF and JUP Shrines opened on devnet at their real token addresses.
- **2026-12-12:** honest transaction outcomes; the official faucet link; relic art; the WebGPU temples (C2) as the Shrine and Altar scenes; *Stormy skies*; a money-path review; the production deploy to godsare.fun.
- **2026-12-13 – 12-15:** all three spaces full-width across 11 visual styles, Showcase Altars, the Temple of Satoshi (`STSHI`), production React build enforcement, public repository launch (`a5055a7`), and Long Tail hackathon submission ([youtu.be/I1eOCSlQBhs](https://youtu.be/I1eOCSlQBhs)).
- **2026-12-16 (Eternal Sprint · Day 1):** 24-hour market change & `±5%` sky pill explanations on Shrine cards, Freeze v1.15 quiet-list filter (`$Punch`), Freeze v1.14 internal Power units (`TP` / `SP` with zero currency symbols), Altar `GGF` / `Prayer Power` / `Astral Tier` panel, live **God Arena** leaderboard (`/arena`), and the 4-week [`docs/ETERNAL_ROADMAP.md`](docs/ETERNAL_ROADMAP.md).
