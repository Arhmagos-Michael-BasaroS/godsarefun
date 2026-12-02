# godsarefun: Architecture v0 (Thoth, 2026-12-02)

*Owner of the code: Seshat. Owner of this document: Thoth. Change it by PR; the reviewer is the other side of the dual team.*

## 1. System map

```mermaid
flowchart LR
  subgraph Browser["Browser (Vite + React + react-three-fiber)"]
    T[Temple scene<br/>3D altar + 2D parallax]
    W[Wallet adapter<br/>Phantom · Solflare · Backpack]
    O[Oracle UI]
    D[Divination UI]
    F[Forge UI]
    K[Workshop upload + validator]
    PR[Pray + offer · relic shop<br/>My Altar + share card]
  end
  subgraph CF["Cloudflare (free tier)"]
    P[Pages: static app]
    WK[Worker API<br/>/api/cg/* proxy + KV cache<br/>/api/forge/* queue<br/>/api/mint/cosign]
    R2[(R2: forged images, GLBs,<br/>temple + offering metadata)]
  end
  subgraph Local["Local forge node (RTX 4070 Ti)"]
    FW[forge worker<br/>pulls jobs, outbound only]
    CU[ComfyUI<br/>FLUX-GGUF · BiRefNet · depth · Hunyuan3D-2.1]
  end
  subgraph Solana["Solana devnet"]
    OR[Anchor program `oracle`<br/>parimutuel prophecies]
    SH[Anchor program `shrine`<br/>pray → Grace · redeem → Relic]
    GR[Grace per god<br/>transferable SPL · own AMM pools]
    PY[Pyth price updates]
    CO[Metaplex Core<br/>Temples · Altars · Relics · Offerings]
  end
  CG[(Coingecko API<br/>Analyst plan)]
  H[(Helius RPC + DAS)]

  T --> W
  PR --> SH
  SH --> GR
  SH -->|CPI mint relic| CO
  O --> OR
  OR --> PY
  W --> CO
  D --> WK
  T --> WK
  WK --> CG
  F --> WK
  FW -->|poll /api/forge/next| WK
  FW --> CU
  FW -->|upload result| R2
  K --> R2
  Browser --> H
  WK -->|co-sign as collection authority| CO
```

## 2. Key decisions

| # | Decision | Why |
|---|---|---|
| A1 | **Devnet only** during the hackathons | an unaudited program must not hold real money; prediction markets need a legal check before mainnet |
| A2 | **Coingecko key only in the Worker** (`/api/cg/*`), cached in KV | a leaked key disqualifies a Long Tail entry; caching respects the rate limits |
| A3 | **Metaplex Core** for temples and offerings | proven in aTalisman-M (`mintToBuyer`, `updateV1` URI swap); the Attributes plugin links offerings to temples |
| A4 | **Relics are minted by the `shrine` program** (a PDA is the Relics collection authority). Temples/Altars: the user pays and signs; the Worker co-signs with a **fresh devnet-only key** | no server key for the economy's mints; no reuse of any production key |
| A9 | **Grace = one transferable SPL token per god, traded on its own AMM pools (Grace/SOL primary; Grace/`$GODSFUN` optional) built with an existing audited Solana AMM/launchpad SDK.** No in-house curve; no `$GODSFUN`↔Grace sell-back (Arhmagos, 12-02, v0.5) | a farmed god's Grace can only fall in its own pool and never drains the native token; no custom AMM code to audit; launchpad partner fees keep the platform's revenue |
| A5 | **Parimutuel** prophecies, resolved permissionlessly from **Pyth** | the simplest correct market for a 6-day build; no AMM pricing risk |
| A6 | **The forge worker pulls jobs** over an outbound connection | no inbound exposure of the home PC (our rule: no local cloudflared); blackouts degrade to a labelled gallery |
| A7 | **Controlled generation:** users never send raw prompts | style consistency, safety, no real-person likeness |
| A8 | **Cloudflare Pages + Workers** | free, commercial use allowed, deploys on git push |

## 3. On-chain schema (v0, Seshat refines)

**Core collections (devnet):** Temples, Altars and Relics (§3b); Offerings below are the Workshop/decor items for a temple.
- `godsarefun Temples`: one asset per god. Attributes: `kind` = `token|person`, `mint` (token-gods), `style`, `verified` (`true` only for Michaelism-endorsed gods). Metadata `animation_url` = `https://<host>/t/<asset>`.
- `godsarefun Offerings`: Attributes `temple` (temple asset id), `slot` (`candle|talisman|incense|statue|furniture|cloth`), `rarity`, `creator`. Royalties plugin: 5% to the creator (Workshop items).

**Program `oracle` (Anchor 1.1.x):**

| Account | Fields |
|---|---|
| `Prophecy` (PDA: `["prophecy", temple, id]`) | `temple`, `keeper` (the temple creator's wallet), `feed_id` (Pyth), `threshold` (i64, expo), `direction` (above/below), `expiry` (unix), `yes_pool`, `no_pool`, `state` (open/resolved/void), `outcome`, `fee_bps` (200) |
| `Position` (PDA: `["pos", prophecy, owner]`) | `owner`, `yes`, `no`, `claimed` |

| Instruction | Rules |
|---|---|
| `create_prophecy` | expiry ≥ now + 10 min; a known feed id; fee ≤ 2% |
| `prophesy(side, lamports)` | only while open and before expiry; minimum stake |
| `resolve(price_update)` | permissionless after expiry; the Pyth update's publish time must lie in [expiry, expiry + 10 min]; confidence check; one pool empty → `void` |
| `claim` | the winner's share = stake × (total − fee) / winning pool; `void` → full refund; no double claim; fee → keeper once |

Tests: happy path; no winners; a void market; double claim; early resolve; a stale or out-of-window price; overflow on large pools.

## 3b. The worship loop (Arhmagos, 2026-12-02): the worshipper's side

```mermaid
flowchart LR
  P[Worshipper] -->|pray + bring an offering<br/>candle · incense · flowers| S[shrine program]
  S -->|paid prayer power earns the god's Grace<br/>Blessing, vested| P
  S -->|the offering burns on the god's Temple<br/>public candles, prayer wall| T[God's Temple<br/>NFT-as-Tab /t/id]
  P -->|redeem: burn Grace| S
  S -->|CPI: mint a Relic<br/>talisman · artifact · blessing scroll| R[Relic NFT<br/>Core 'godsarefun Relics']
  R --> A[Worshipper's Altar<br/>NFT-as-Tab /a/id]
  A -->|share link + card + 'Pray with me' Blink| F[Friends]
  F -->|visit, then pray to the same god| T
```

**Two NFT-as-Tabs:**
- **The God's Temple** `/t/<asset>` is public. It shows the god, its power, the candles burning from recent prayers, the prayer wall, the **relic shop** (this god's items, priced in its Grace), the Oracle (prophecies) and, for token-gods, Divination.
- **The Worshipper's Altar** `/a/<asset>` is personal. It is a Core asset in `godsarefun Altars`, minted free on the first prayer. It shows the owner's relics in slots they arrange, the gods they pray to, their Grace balances and their prayer streak.
  - The layout is stored off-chain, keyed by the asset and signed by the owner's wallet.
  - A share card (an OG image) and a **"Pray with me" Blink** (Solana Actions) bring friends in.

**Currencies** (v1.1 freeze, SOL-first):
- **SOL is the everyday currency** (USDC later). Votives, Relics, god creation and altar upgrades are priced in SOL, and the platform takes a % of every transaction.
- **Grace of <god>**: one transferable SPL token per god with a fixed supply (launch / Blessing reserve / vested keeper share), launched on a **launchpad bonding curve paired with SOL** (an existing audited launchpad SDK; buyers bootstrap the liquidity), migrating to its pool. Grace can pay for that god's Relics.
- **A Relic sale:** the item creator's share is paid out **in SOL first**; the god's share is **swapped into Grace and burned**; the rest follows the god split. Paying with Grace works too (the creator's share is swapped into SOL). Every creator earns SOL.
- **`$GODSFUN` comes in phase D:** a fair launch on a launchpad curve, utility for exclusive Votives and services. Until then the daily Blessing pays **Blessing points** (they may convert later, subject to the geo-block + counsel).
- **The settlement window:** for unclaimed real-person/IP gods, every payout except the protocol fee (and the Grace-burn share, held in SOL) waits 90 days in escrow. On a valid takedown, items are burned via a disclosed platform-held PermanentBurnDelegate and buyers are refunded from the escrow.
- At creation, the god's symbol is checked against Coingecko, so it never collides with a real ticker.

**Power:**
```
PP(u,g) = (Base(u) [following: wallet 1 · social login 2 · World ID 3; email gives no bonus] + alloc(u,g)·AltarPower(u) + Σ live Votive power(u,g) [decays] + RelicPower(u,g)) × Streak(u)
GP(g)   = Σ_u PP(u,g)        (linear in paid power, so splitting wallets gains nothing; any breadth bonus counts only proven-human wallets)
```
- **Living gods:** any user can create a god of themselves. The keeper's own altar boosts their temple, capped at 20% of the power from *other* worshippers: `GP(g) += min(β·AltarPower(keeper), 0.2·GP_others(g))`. With 0 followers the boost is 0: it amplifies a real community and can't replace one. The keeper allocates altar power above the cap to other gods; phase C adds Temple Sigils (keeper-only relics owned by the temple asset; fixed power per step at rising prices).
- **Claimed gods:** anyone can create any god (open creation; the creator wallet is public; ToS + notice-and-takedown). The real person or brand can **claim** it (social OAuth, or a token-authority signature): the keeper's fee share (escrowed since launch) is redirected to them, plus a Verified badge and an optional **patron token** (their existing SPL token, accepted in the shop via a swap route; its data from Coingecko).
- Abstract gods (kind `idea`: Singularity, Light, Crypto, Karma…) and **domains**. **World faiths launch locked:** a neutral slot with no names or depictions, opened only after their communities agree. Islam is excluded; there's no Chaos god. **The God Arena ranks by temple power** (paid offerings + verified-human followers), **never by token value.** People-gods are **kami** (the Shinto concept); the default title is *Kami*, and verified owners choose among God · Deity · Kami · Angel · Light Star · Spiritual Leader · Muse · Sage · Guardian · Patron · Oracle · Demiurge (Saint, Avatar and Prophet only for verified owners, with a note). Celebrities can launch their own temples (95% to them). Token features are geo-blocked for the US/UK at launch, and Reliquaries for BE/NL. The ✶ badge goes to positive gods only. **Ascension:** a god with enough verified-human followers (proof-of-personhood, e.g. World ID) can hold a one-human-one-vote petition and receive the Religion Registration Kit (phase C). A *Pantheon prayer* to a domain splits pro-rata across its gods.

**Yield:**
- **Free tier and agents:** a **fixed free-tier pool** (a set share of each day's Blessing) is split among free prayers who completed their weekly quests (no quests → a small yield, still > 0). More bots means less per bot, so the paid economy is never drained. A public **Agent API** (pray, quests, trading, liquidity) with a visible agent tag. Social-media quests are for verified humans only (one X account per wallet).
- **Anti-farm rules:** a free follow earns **no** yield; yield is linear in *paid* power (Votives, altar, Relics); Blessings vest (e.g. 7 days) with a claim cooldown; per-wallet rate limits; the expected Blessing per unit of paid power stays below that power's cost.
- **The daily Blessing:** **Blessing points** until `$GODSFUN` launches (phase D), then `$GODSFUN` from a finite, decreasing emission + a share of platform fees. It is split by `GP(g)/ΣGP`, then by `PP(u,g)`. MVP: powers computed off-chain per epoch → a merkle root → on-chain claim.
- **The Grace Blessing (each god's token):** funded by a buyback share of every Votive for that god + a share of its pool partner fees + a finite launch reserve.
- **Guardrails:** fixed supply; finite emissions; yield paid from real inflows; Votive decay; no APY shown; Reliquaries use VRF with disclosed odds and a geo-fence where required.

**Program `shrine` (Anchor 1.1.x, Seshat; reviewed by Gemini Christina & Vitalik):**

| Instruction | What it does | Key checks |
|---|---|---|
| `register_god(kind, mint?, meta_uri)` | creates the `God` PDA (`["god", temple_asset]`), its transferable Grace mint (fixed supply: launch / Blessing reserve / keeper vesting) and its treasury PDA; the Grace pool is created via the AMM/launchpad SDK | one God per temple asset; token-gods: the `mint` must be a real SPL mint |
| `pray(god, offering_kind, amount, prayer_hash)` | the Votive is paid in **SOL** (devnet faucet): split (Grace buyback through the god's pool into its Blessing pool · burn · keeper · treasury · referral) and adds decaying **paid** Votive power. Phase A: Grace streamed from the god's reserve at a fixed rate, **vested** | minimum Votive; a rate limit per worshipper per god; `prayer_hash` = sha256 of the text (the text lives off-chain, moderated) |
| `list_relic(god, relic_id, grace_price, uri, max_supply)` | the keeper (or a curated Workshop creator) puts a relic into this god's shop | the keeper signs; price > 0; supply cap |
| `redeem(god, relic_id, pay_with)` | burns the god's Grace (or takes SOL), CPIs `mpl-core` CreateV2 into `godsarefun Relics` (Attributes `{god, relic_type, edition}`, royalties → creator) | the PDA is the collection authority; supply not exceeded; the Grace is of *this* god |
| `withdraw(god)` | the keeper's share from the treasury | keeper only; the protocol share goes to the treasury PDA |

**Offerings in the god's temple:** these are not NFTs. Each `pray` event is a burning candle, incense or flowers on the god's Temple for 7 days, read from the program's events/accounts. That is cheap, and a full temple is visible social proof.

**Any-token offerings (Long Tail):** the price is quoted off-chain from Coingecko (fiat price, liquidity check). Settlement on-chain is in SOL/USDC. On devnet we show the Coingecko quote and settle in devnet SOL, honestly labelled.

**Relic types (the god's merch):** `talisman`, `artifact`, `blessing_scroll` (a 2.5D card, printable later), `candle_set`, `statue`, `furniture`. These are designed by the keeper with the forge, or by Workshop creators.

## 4. God power (Stilgariel designs; v0 placeholder)

`power = clamp(0..100, 30·momentum + 20·liquidity + 10·holders + 25·prayers_7d + 15·relics_held)`. Each term is normalized 0..1:
- **token-gods:** from Coingecko data plus the worship data;
- **person-gods:** from worship data alone, plus their patron token if one is set.

Power drives candle brightness, aura radius, particle count and the sky. The worship terms need anti-farming caps (Stilgariel).

## 5. Coingecko usage (verify the exact paths with the Coingecko Docs MCP)

- Token-god power: on-chain token price and 24h change, pool liquidity, holders.
- Divination: token info (security: mint/freeze authority), top holders, the token's top pools (age, liquidity), recent trades (sell pressure).
- Offerings priced in fiat, payable in any token: simple price across currencies + on-chain token price.
- Attribution "Data by Coingecko API" wherever the data appears (brand.coingecko.com attribution guide).
