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

**New to crypto? Start here.**
1. Install a Solana wallet (Phantom or Solflare).
2. In the app, press **Switch to devnet**, then **Get test SOL**: no real money is used.
3. Open any Shrine, read its Omens, and press **Pray**.
<!-- G2: confirm the button labels against the shipped UI (F2). -->

## Built for

| Event | Deadline | Focus |
|---|---|---|
| Coingecko × Superteam, **Long Tail: Consumer Apps** | 15 Dec 2026, 23:59 UTC | Token Shrines, Omens and the Shrine sky, driven by Coingecko data |
| **Colosseum Eternal** | sprint from 16 Dec 2026 | the full product |

**All code in this repository was written from 2 Dec 2026 onward.** The CHANGELOG below records what was built when.

## Run it

> Filled in as the modules land. Judges must be able to run it from this README.

```bash
cp env.example .env                    # Your own keys go in .env only (never commit it)
git config core.hooksPath .githooks    # secret scan on every commit
solana config set --url devnet
# app/      Vite + React + react-three-fiber
# programs/ Anchor program `shrine`
# worker/   Cloudflare Worker: Coingecko proxy + Omens
```

## Data and attribution

**Data by Coingecko API.** Live Token Shrines: on-chain trending and new pools · Omens: token info, top holders, pools, recent trades · the Shrine sky: pool OHLCV candles · USD costs: the SOL/USD rate. Mint and freeze authority are read directly from Solana. A Cloudflare Worker calls and caches the API, so the key never reaches the browser.
<!-- G2: confirm this endpoint list against what the Worker really calls (W1). -->

## Safety and respect

- API keys live only in `.env` and Worker secrets; `scripts/secret-scan.sh` runs on every commit.
- Fan spaces of public figures show a name and a symbol, never a likeness, and say plainly that no money reaches the person unless they claim the space. Private individuals are not allowed.
- The deities and prophets of the world's faiths are not available on this platform, out of respect.
- Creators upload only their own original work.

## License

[Business Source License 1.1](LICENSE): source-available for review, testing and judging; production use needs a commercial license. It converts to GPL-3.0-or-later on 2030-12-02.

## CHANGELOG

- **2026-12-02:** repository created; architecture, team board, the temple sketch (`prototype/temple-sketch.html`), the secret-scan hook, setup scripts.
- **2026-12-04:** architecture v1.9 after an independent cross-verification; the Long Tail scope re-baselined.
