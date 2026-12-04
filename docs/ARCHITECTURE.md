# godsarefun: Architecture (code view) v1.9

*Owner of the code: Seshat. Owner of this document: Thoth. Change it by PR; the reviewer is the other side of the dual team (Claude ↔ Gemini). Matches the private Architecture Freeze v1.9 (2026-12-04). Numbers marked (t) are tunable.*

## 1. System map (the Long Tail build, devnet)

```mermaid
flowchart LR
  subgraph Browser["Browser · Vite + React + react-three-fiber"]
    H[Hero: live Token Shrines<br/>+ paste any token address]
    S[Shrine page /s/mint<br/>3D sky · Omens · Pray · Shop]
    A[My Altar /a/wallet<br/>relics from holdings]
    W[Wallet modal<br/>devnet switch + faucet helper]
  end
  subgraph CF["Cloudflare Worker + KV"]
    CG[/api/cg/*: Coingecko proxy + cache/]
    OM[/api/omens: hybrid Divination/]
    CS[/api/mint/cosign: fallback only/]
  end
  subgraph Sol["Solana devnet"]
    SH[Anchor program `shrine`<br/>spaces · demo curve · shop · pray]
    RV[Effort Reserve PDA<br/>pre-minted Grace]
    CORE[Metaplex Core<br/>Relics collection]
    RPC[(keyed RPC getAccountInfo jsonParsed<br/>mint/freeze authority)]
  end
  CGAPI[(Coingecko API<br/>onchain + simple/price)]
  H --> CG
  S --> OM
  OM --> CG
  OM --> RPC
  CG --> CGAPI
  S --> SH
  SH --> RV
  SH -->|CPI or receipt + cosign| CORE
  A --> CORE
  W --> S
```

## 2. Key decisions

| # | Decision | Why |
|---|---|---|
| A1 | **Devnet only** | no real money until the simulation, an audit and counsel |
| A2 | **The Coingecko key lives only in the Worker** (`/api/cg/*`), cached in KV | a leaked key disqualifies a Long Tail entry; the cache respects rate limits |
| A3 | **Hybrid Divination:** Coingecko on-chain data + the Solana RPC for mint/freeze authority. The method is `getAccountInfo` (jsonParsed) on a **keyed RPC** (Helius), because the public RPCs answer 403 to Workers. Order: the RPC → Coingecko `/info` → **unknown**. An Omen never shows unknown as safe | Coingecko can return null authority fields for fresh tokens; the RPC is deterministic; "couldn't check" must never read as "revoked" |
| A4 | **Grace: a fixed supply per space**, sold on a curve paired with SOL (a demo curve in our program on devnet; an audited launchpad later) + a pre-minted **Effort Reserve PDA** | a fixed supply keeps the curve solvent; effort rewards are never unbacked mints |
| A5 | **USD prices**, paid in SOL (swapped through the curve in the same transaction) or in Grace. **Power is computed from the USD settled value** | no spot-price manipulation of power |
| A6 | **One unified shop instruction; offerings and relics are both Core NFTs** (Keep / Offer / Gift) | one mint path for both; hundreds of offering designs are collectible. Mainnet: compressed NFTs for cheap offerings (rent) |
| A7 | **A mandatory seller-side waterfall with a 5% burn** | no structural sell pressure; the buyer still gets list value 1:1 |
| A8 | **Self-dealing is excluded** from Effort issuance, power and the keeper booster | every loop is EV-negative for self-dealing |
| A9 | **Relics via an `mpl-core` CPI**; fallback: an on-chain receipt PDA + the Worker co-sign, **which validates every instruction, program id, fee payer and authority before signing** | Anchor 1.1.2 + mpl-core alignment risk (Day-1 spike) |

## 3. Program `shrine` (Anchor 1.2.x, built **SBPF v3**): the G1 instruction set

> **Toolchain rule (2026-12-04):** devnet enforces **SIMD-0500** (active since slot 528,768,000, read from feature account `B8JJXCy5amZyWG9r7EnUYLwzXSXTxG7GZ1qZ1qggo83g`): new deploys must be **SBPF v3**; v0/v1/v2 are refused, while already-deployed programs (e.g. mpl-core) keep running. Build with `cargo build-sbf --arch v3` (platform-tools ≥ 1.56, cargo-build-sbf ≥ 4.2) or Anchor ≥ 1.2.0, and deploy with an Agave ≥ 4.3 CLI. The toolchain is **isolated** under `~/.cache/godsarefun-toolchain`, so the global Solana CLI that Arhmagos's aTalisman mainnet tools use is untouched. **G3 S0-4 is amended:** pin `anchor-lang` to an exact 1.2.x (not 1.1.2) + a committed `Cargo.lock`. Check features by reading the feature account, not with an older CLI's `feature status`.

| Instruction | What it does | Key checks |
|---|---|---|
| `init_space(kind, symbol)` **(admin-only in G1)** | creates a Space PDA (kind = `Shrine` \| `Temple`), its Grace mint (**fixed supply**), the demo curve state and the **Effort Reserve PDA**. Supply, curve and reserve all come from **one `CurveConfig` constant** in the program (St1: 1B supply, v_sol0 30 SOL, v_tok0 1.1B, 800M on the curve, 1% fee, reserve 20%), shared with `open_shrine` | the admin signs; the symbol is non-empty; **no caller-chosen curve numbers** (St1-E1: a launcher-chosen v_sol0 of 0.01 SOL lets the first buyer take 77.2% of the next buyer's SOL; the default makes the same move lose 1.9%); anchor test: a non-default curve fails |
| `open_shrine(token_mint)` | **a Token Shrine opens on first use:** creates the Space (kind = `Shrine`) for that mint with its Grace mint, curve and reserve. Idempotent: a no-op when already open (`init_if_needed` + an `opened` flag). The client prepends it to the first visitor's Pray or buy in the same transaction, or sends it alone if the transaction is too big. Omens and the sky need no on-chain account | seeds `[b"space", token_mint]` (one Shrine per mint); `token_mint` owned by SPL Token or Token-2022; the visitor pays the rent (test SOL on devnet); never re-initializes an open Shrine; G1 Token Shrines have no keeper, so the keeper share burns (t) |
| `list_item(space, item_id, kind, usd_price, uri, creator)` | lists an offering (event) or a relic (Core) at a USD price | price > 0; the creator signs |
| `buy(space, item_id, max_sol, keep_or_gift)` | **the SOL zap:** buys Grace on the curve, then the **waterfall** (§4); mints the item as a Core NFT (offering or relic) via the mpl-core CPI; **Keep** → the buyer's wallet; **Offer/Gift** → the space PDA (an offering then burns for its lifetime and stays as an ember); TP += USD value and the buyer's paid_offerings_30d += USD, **unless buyer = the item's creator or the space's keeper/owner** (self-purchases earn no TP, Effort or Blessing base) | slippage (`max_sol`); the price oracle (devnet: a signed Worker quote of the Coingecko SOL/USD rate, with expiry; **the Worker never signs a stale rate**: refuse when the cache is stale or older than 60 s, per G3 W1-1); **buyer ≠ creator/keeper → else no Effort eligibility** |
| `sell(space, amount, min_sol)` | sells Grace back to the demo curve | curve invariant; slippage; **reject if it would buy back more Grace than the curve has sold** (`vt + dy > v_tok0`), so reserve Grace can never drain the SOL vault (St1-F1); Anchor-tested, no UI in G1 |
| `pray(space)` | one per wallet per space per day: lights a lantern (event), adds unvested Effort Grace from the reserve (devnet fixed rate × the human weight) and Astral | the daily cap; the reserve balance; the free-prayer cap on the live measure (≤ 15% of paid 30d) |
| `spend_unvested(space, item_id)` *(SHOULD)* | buys a **burn-only** item (candle, altar upgrade) with unvested Effort Grace, 100% burned | the item is burn-only |

**Parameters (St1, devnet), one `CurveConfig` constant, never caller input (St1-E1); its invariants are asserted once (a const assert or a unit test): `curve_tokens + reserve == supply`, `v_tok0 > curve_tokens`, `burn_bps >= 500`, `reserve_bps <= 3000`:** constant product on virtual reserves (v_sol0 30 SOL, v_tok0 1.1B; 800M real on the curve; a 1% SOL fee on buys and sells; u128 floor math) · reserve 20% of 1B · Effort 1,000 Grace per daily prayer × weight, cap 200k per space per UTC day · burn 5% / tithe 5% (Shrine: burn) / keeper 5% · Astral 5 per prayer × weight. Source: `st1_g1_params.json`.

**Accounts:** `Space` · `Item` · `Worshipper(space, wallet)` (last_prayer_day, unvested_effort, astral, paid_offerings buckets) · `CurveState` · `EffortReserve`.

## 4. The seller-side waterfall (each sale, settled in Grace)

1. **Burn 5%** (min 5%, t).
2. **Blessing tithe 5%** (Temples) / **burn** (Shrines).
3. **Charity link** (if set; a whitelisted wallet; ≤ 50% of the remainder).
4. **Keeper 5%** of the remainder (t).
5. **Verified owner** stage share of the remainder (50 / 75 / 90; phase C).
6. **Creator vs platform:** the creator's marginal tier on what's left (55/45 → 70/30 → 80/20 → 90/10 on platform-wide lifetime USD); platform items: 100% platform.

*The buyer always receives the item at list price.*

## 5. Power (G1 shows it in the "Temple mechanics ?" drawer)

```
TP(g)  = Σ paid offerings at g (USD settled; permanent for display) + prayers received + keeper booster
LM(g)  = paid offerings at g in the last 30 days + min(free prayers, 15% of those)
GGF(u) = Σ tier value at mint of the relics in u's wallet/altar          → Astral/hour by tier
PP(u)  = base (wallet 1 · social login 3 · proof-of-personhood 30) + 10% · GGF(u)   (7-day time-weighted allocation)
```

## 6. Rewards

- **Effort Grace (G1, devnet):** the daily prayer earns a fixed devnet rate × the human weight from the Effort Reserve.
  - Unvested Effort Grace buys burn-only items.
  - On mainnet, the daily budget = min(the reserve stream, e × net fresh-SOL non-self shop inflows) with e ≤ 5%, ≥ 10 unique verified buyers, activity-gated unlocks.
- **Blessings (phase C):** each god's 5% tithe goes only to paid contributors there, by paid offerings in the last 30 days (Prayer Power adds at most +25%). Nothing for holding Grace.
- **Astral:** final, non-convertible (levels, altar tiers, titles, Reliquary keys).

## 7. Coingecko usage (verify the exact paths with the Coingecko Docs MCP)

- **Hero:** on-chain `trending_pools` / `new_pools` on Solana.
- **The Shrine sky:** pool OHLCV (momentum → weather; liquidity → aura).
- **Omens:** token info (incl. GT score), top holders, pools (age, liquidity), recent trades (24h buy/sell pressure); RPC `getAccountInfo` with `encoding: jsonParsed` for mint/freeze authority (`getParsedAccountInfo` is only the web3.js wrapper, not an RPC method).
- **Prices:** `simple/price` SOL/USD for USD price tags.
- **Attribution:** "Data by Coingecko API · updated Xs ago" on every sky, Omen card and price.
