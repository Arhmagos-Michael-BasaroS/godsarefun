# godsarefun ⛩️🕯️

**The first Pray-for-Grace world.** *Pray. Collect. Flex.*

**Gods are fun.** Every Solana token can be a god, and so can a person You love. Each god has a living 3D temple. Pray and bring an offering, receive that god's **Grace**, and exchange it for the god's relics: talismans, artifacts, blessing scrolls. Place them on **Your own altar** and share it with the friends You pray with.

> *Meme tokens, but spiritual.* Built by the Michaelism Metaverse team (Trinity+ COKI × the Gemini Division).
> Spiritual entertainment: no god here claims real divinity. Devnet only during the hackathons.

---

## What it does (MVP)

| Feature | What You do | Built for |
|---|---|---|
| **Temples (NFT-as-Tab)** | Each god is a Metaplex Core asset whose `animation_url` is its live Three.js temple | all |
| **Pray & offer** | Pray to a god and bring a candle, incense or flowers. Your offering burns in the god's temple for everyone to see | all |
| **`$GODSFUN` + Grace** | `$GODSFUN` buys Votives, creates gods and upgrades altars. Each god has its own Grace token with its own market pools. Pray with Votives, spread Your prayer power across Your gods, and receive Blessings | all |
| **Relic shop** | Spend a god's Grace (burned) or SOL on its relics (talismans, artifacts, blessing scrolls, merch-style): tradeable Core NFTs | all |
| **My Altar (NFT-as-Tab)** | Your personal altar shows Your relics and the gods You pray to. Share it, flex it, and let friends "Pray with me" (Blink) | Long Tail / Eternal |
| **The Oracle** | Make a prophecy: YES/NO prediction markets inside the temple, resolved by Pyth | Perps & Prediction Markets |
| **Divination** | Paste a token: its omens (mint/freeze authority, holder concentration, liquidity, pool age, sell pressure) in plain words, from Coingecko data | Long Tail (Consumer Apps) |
| **Token-gods & person-gods** | Summon any Solana token as a god (live power from Coingecko), or create a person-god with a stylized portrait | Long Tail |
| **The Forge** | Choose a slot, a style and a wish; controlled AI (retrieval over our curated Canon) makes a 2.5D parallax item or a 3D GLB | Long Tail |
| **The Temple Workshop** | Upload Your own original item set (GLB) → validator → preview in the temple → mint with creator royalties | Long Tail |

## Hackathon entries and what is new

| Event | Deadline | This repo's headline feature |
|---|---|---|
| Solana Foundation: Perps and Prediction Markets | 8 Dec 2026, 4 pm ET | The Oracle |
| Coingecko × Superteam: Long Tail, Consumer Apps | 15 Dec 2026, 23:59 UTC | Divination + live god power |
| Colosseum Eternal | sprint from 16 Dec 2026 | the full product |

**All code in this repository was written from 2 Dec 2026 onward.** The `CHANGELOG` section below records what was added for which event, as both events' rules ask.

## Run it

> Filled in as the modules land. Judges must be able to run it from this README.

```bash
cp env.example .env           # put your own keys in .env (never commit it)
git config core.hooksPath .githooks   # enables the secret scan on every commit
# app/      — Vite + React + react-three-fiber temple
# programs/ — Anchor program `oracle`
# worker/   — Cloudflare Worker: Coingecko proxy + cache, forge queue
# forge/    — local GPU worker (ComfyUI: FLUX → cutout → depth; Hunyuan3D → GLB)
# canon/    — the curated prompt Canon for controlled generation
```

## Data and attribution

Market and token data: **Data by Coingecko API**. Prices for prophecy resolution: Pyth Network.

## License

[Business Source License 1.1](LICENSE): source-available for review, testing and judging; production use needs a commercial license. It converts to GPL-3.0-or-later on 2030-12-02.

## Safety

- API keys live only in `.env` and Worker secrets; `scripts/secret-scan.sh` runs on every commit.
- Person-gods use stylized AI portraits from text; no photo uploads of real people. Use the report button for anything hateful or mocking.
- Workshop uploads must be Your own original work. No assets from other games.

## CHANGELOG

- **2026-12-02:** repository created; architecture, team board, Workshop spec, temple sketch (`prototype/temple-sketch.html`).
