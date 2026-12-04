# godsare.fun ⛩️🏮

**The first Pray-for-Grace world.** *Pray. Collect. Flex.*

Every token has a **Shrine**. Before You buy, open its Shrine and **read the Omens**: plain-language signs drawn from live market data. Watch its sky change with the market. Light a lantern, make an offering, and keep a relic on **Your own Altar**.

> Spiritual-culture entertainment. **Devnet only** during the hackathons, with no real money. Nothing here is financial advice, and no space's coin is the real token it honors.

---

## What You can do (Long Tail build)

| You | What happens |
|---|---|
| **Browse** | Live Token Shrines from Solana's trending and new pools, or paste any token address |
| **Read the Omens** | Three plain cards: can more tokens still be minted or wallets be frozen, who holds the supply, how old and deep the pools are, and whether people are buying or selling |
| **Pray** | Once a day per Shrine: light a lantern and receive a little Grace and Astral |
| **Offer** | Buy an offering or a relic (priced in USD, paid in devnet SOL). Keep a relic on Your Altar or gift it to the Shrine |
| **My Altar** | Your relics in one place, to share with friends |

## Built for

| Event | Deadline | Focus |
|---|---|---|
| Coingecko × Superteam, **Long Tail: Consumer Apps** | 15 Dec 2026, 23:59 UTC | Token Shrines + Omens, driven by Coingecko data |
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

Market and token data: **Data by Coingecko API**. Mint and freeze authority are read directly from Solana.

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
