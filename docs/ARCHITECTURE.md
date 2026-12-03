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

**Currencies and shops** (v1.3 freeze):
- **Three spaces:** the Temple (a god's: pray to receive) · the Altar (the worshipper's, with a **Giver** line) · the **Shrine** (an object's: a token, a celebrity, a cause, a memorial: give so it shines). An unclaimed subject is credited **Astral** (non-convertible; givers are told so); on claim, the subject gets that Astral + a stage share of future revenue; an optional verified charity link with a shown %. Offerings and relics only, no raw token sends. Visibility: public / unlisted / private (UI-level; memorial data off-chain behind access control, a hash on-chain). Haron memorial offerings (phase C): a religious offering, a grief-safe UX, family consent for real people. Tokens appear as mascot-gods (original characters) and/or Shrines whose sky follows the real market via Coingecko. A space's Grace is its own coin; giving never buys the real token.
- **Grace of <god>:** the god's tradeable utility token (one SPL mint per god; no fixed supply: minted by curve buys and by verified effort; a vested keeper share at launch), launched on a **bonding curve paired with SOL** via an existing audited launchpad (a partner fee on every trade). Phase A uses a demo curve inside our program, devnet only.
- **Two shops per god:** Temple (offering NFTs, decaying) and Altar (Relics). Anyone lists at any price. Prices are in Grace; the UI shows SOL/USD; paying with SOL swaps through the curve in one transaction, so **every purchase is a buy of the god's Grace**. Sellers are paid in Grace.
- **Spend = Offer:** every $1 spent in a god's shops = 1 offering power for that god; the buyer receives the items 1:1.
- **Seller splits** (after a 5% Blessing tithe): third-party creators by Steam-style marginal bands on lifetime sales (55/45 → 70/30 → 80/20 → 90/10); verified celebrities take their stage share first (Claimed 50% · Partner 75% · Sovereign 90%); platform items 100% platform.
- **`$GODSFUN` comes in phase D** (a fair launch; utility for exclusive offerings and services).
- Unverified real-person temples: name + a stylized symbol, generic and approved items only; real-person relics require the owner's verification and approval.
- At creation, the god's symbol is checked against Coingecko, so it never collides with a real ticker.

**Power** (v1.4: three quantities, no double count):
```
TP(g)  Temple Power  = Σ offerings in g's shops (permanent) + Σ_u alloc(u,g)·PP(u) + min(β·PP(keeper), 0.2·TP_others(g))
GGF(u) Grace Force   = Σ purchase value of the relics on u's altar → accrues Astral/hour by tier (0.1 · 0.2 · 0.4 · 0.8 · 2.5)
PP(u)  Prayer Power  = base (wallet 1 · social login 10 · World ID 30) + 10% · GGF(u); allocated by % to any temples
```
- Astral is a final, non-convertible resource (levels, altar tiers, titles, keys). Worshippers can hide offering history, GGF, Astral and allocations; relics on the altar are always visible (UI privacy; on-chain data stays public).
- The live measure (the offerings of the last 30 days) drives weekly God Wars and the daily Blessing split; the displayed Temple Power is permanent.
- **Effort Grace:** Grace has no fixed supply. Each god mints Effort Grace daily = e × its own daily volume, shared among verified prayer actions (the daily prayer, quests, a friend's first prayer) by actions × the human weight (wallet 1 · social 10 · World ID 30), with per-human caps. It is spendable in shops at once and unlocks for withdrawal gradually. Each verified daily prayer adds +1 to the god's live measure. About 104 quests a month; quests also grant a little Astral.
- **The Oracle (prediction markets) is deferred** (the Perps hackathon skipped).
- The God Arena has two boards: **Power** and **Followers** (verified humans). Never ranked by token value.
- **Living gods:** any user can create a god of themselves; the keeper booster above is capped at 20% of the power from other worshippers (0 followers → 0 boost); the excess altar power goes to other gods.
- Abstract **NNOST** gods (the Essence of a phenomenon) and domains (Pantheon prayers). World faiths are locked; Islam is excluded; positive gods only for the ✶ badge.

**Yield (Blessings, in Grace):**
- Each god's Blessing pool = the 5% tithe on every sale in its shops + its launch-reserve stream. Released daily and split by each worshipper's contribution to that temple (their offerings there + the PP they send there); free users earn Effort Grace instead. Blessings vest over 7 days with a claim cooldown.
- **Holding Grace earns nothing; only devotion does.** No APY is shown and nothing is promised. The claim is feature-gated where counsel requires it.
- **Anti-farm rules:** free follows earn only capped, weighted Effort Grace; paid Blessings are linear in paid contribution; vesting + gradual unlock; rate limits; the World ID weight.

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
