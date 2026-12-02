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
    PY[Pyth price updates]
    CO[Metaplex Core<br/>Temples + Offerings collections]
  end
  CG[(Coingecko API<br/>Analyst plan)]
  H[(Helius RPC + DAS)]

  T --> W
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
| A4 | **The user pays and signs; the Worker co-signs** as the collection authority with a **fresh devnet-only key** | no reuse of any production key; no server-held user funds |
| A5 | **Parimutuel** prophecies, resolved permissionlessly from **Pyth** | the simplest correct market for a 6-day build; no AMM pricing risk |
| A6 | **The forge worker pulls jobs** over an outbound connection | no inbound exposure of the home PC (our rule: no local cloudflared); blackouts degrade to a labelled gallery |
| A7 | **Controlled generation:** users never send raw prompts | style consistency, safety, no real-person likeness |
| A8 | **Cloudflare Pages + Workers** | free, commercial use allowed, deploys on git push |

## 3. On-chain schema (v0, Seshat refines)

**Core collections (devnet):**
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

## 4. God power (Stilgariel designs; v0 placeholder)

`power = clamp(0..100, 40·momentum + 25·liquidity + 15·holders + 20·offerings)`, each term normalized 0..1 from Coingecko data (token-gods) or from offerings alone (person-gods without a patron token). Power drives candle brightness, aura radius, particle count and the sky.

## 5. Coingecko usage (verify the exact paths with the Coingecko Docs MCP)

- Token-god power: on-chain token price and 24h change, pool liquidity, holders.
- Divination: token info (security: mint/freeze authority), top holders, the token's top pools (age, liquidity), recent trades (sell pressure).
- Offerings priced in fiat, payable in any token: simple price across currencies + on-chain token price.
- Attribution "Data by Coingecko API" wherever the data appears (brand.coingecko.com attribution guide).
