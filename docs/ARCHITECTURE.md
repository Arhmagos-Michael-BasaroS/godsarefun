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
| A4 | **Grace is for using, not for speculating** (freeze v1.16): no automatic pool and no curve behind any coin; people trade person to person. On devnet every space still opens with a fixed supply, a demo curve and an **Effort Reserve PDA**; no purchase touches them, and `sell` stays so that old test coins keep their way out | nobody can drain what doesn't exist; a coin can never stop a sale |
| A5 | **USD prices**, paid and shared out in SOL in one transaction (freeze v1.16; before it, every sale was settled in Grace). **Power is computed from the USD settled value** | no spot-price manipulation of power |
| A6 | **Two kinds of piece, both Core NFTs** (freeze v1.17): offerings and relics cost SOL and stand in the space (`purchase`); pieces for the Altar cost only Grace of that space (`take_for_altar`) | a reason to come back; hundreds of offering designs are collectible. Mainnet: compressed NFTs for cheap offerings (rent) |
| A7 | **One rule for every space, in SOL** (§4): the artist and the keeper get the same, godsare.fun 5%; no fee on top | everyone sees what they get |
| A8 | **Self-dealing is excluded** from Effort issuance, power and the keeper booster | every loop is EV-negative for self-dealing |
| A9 | **Relics via an `mpl-core` CPI**; fallback: an on-chain receipt PDA + the Worker co-sign, **which validates every instruction, program id, fee payer and authority before signing** | Anchor 1.1.2 + mpl-core alignment risk (Day-1 spike) |

## 3. Program `shrine` (Anchor 1.2.x, built **SBPF v3**): the G1 instruction set

> **Toolchain rule (2026-12-04):** devnet enforces **SIMD-0500** (active since slot 528,768,000, read from feature account `B8JJXCy5amZyWG9r7EnUYLwzXSXTxG7GZ1qZ1qggo83g`): new deploys must be **SBPF v3**; v0/v1/v2 are refused, while already-deployed programs (e.g. mpl-core) keep running. Build with `cargo build-sbf --arch v3` (platform-tools ≥ 1.56, cargo-build-sbf ≥ 4.2) or Anchor ≥ 1.2.0, and deploy with an Agave ≥ 4.3 CLI. The toolchain is **isolated** under `~/.cache/godsarefun-toolchain`, so the global Solana CLI that Arhmagos's aTalisman mainnet tools use is untouched. **G3 S0-4 is amended:** pin `anchor-lang` to an exact 1.2.x (not 1.1.2) + a committed `Cargo.lock`. Check features by reading the feature account, not with an older CLI's `feature status`.

| Instruction | What it does | Key checks |
|---|---|---|
| `init_space(kind, symbol)` **(admin-only in G1)** | creates a Space PDA (kind = `Shrine` \| `Temple`), its Grace mint (**fixed supply**), the demo curve state and the **Effort Reserve PDA**. Supply, curve and reserve all come from **one `CurveConfig` constant** in the program (1B supply, 800M on the curve, reserve 20%, 1% on `sell`; since freeze v1.16 v_sol0 is 300 SOL and v_tok0 800M; the spaces opened before keep theirs, 30 SOL and 1.1B), shared with `open_shrine` | the admin signs; the symbol is non-empty; **no caller-chosen curve numbers** (St1-E1: a launcher-chosen v_sol0 of 0.01 SOL lets the first buyer take 77.2% of the next buyer's SOL; the default makes the same move lose 1.9%); anchor test: a non-default curve fails |
| `open_shrine(token_mint)` | **a Token Shrine opens on first use:** creates the Space (kind = `Shrine`) for that mint with its Grace mint, curve and reserve. Idempotent: a no-op when already open (`init_if_needed` + an `opened` flag). The client prepends it to the first visitor's Pray or buy in the same transaction, or sends it alone if the transaction is too big. Omens and the sky need no on-chain account | seeds `[b"space", token_mint]` (one Shrine per mint); `token_mint` owned by SPL Token or Token-2022; the visitor pays the rent (test SOL on devnet); never re-initializes an open Shrine; it names no keeper: we look after it, whoever opened it |
| `list_item(space, item_id, kind, usd_price, uri, creator)` | lists an offering (event) or a relic (Core) at a USD price | price > 0; the creator signs |
| `purchase(destination, quote, max_lamports)` | pays the shares (§4) straight to the wallets in SOL, all or nobody; it never touches the space's coin; mints the item as a Core NFT (offering or relic) via the mpl-core CPI, always into the space PDA; `Keep` is refused since freeze v1.17 (an offering then burns for its lifetime and stays as an ember); TP += USD value and the buyer's paid_offerings_30d += USD, **unless buyer = the item's creator or the space's keeper/owner** (self-purchases earn no TP, Effort or Blessing base) | slippage (`max_lamports`); the price oracle (devnet: a signed Worker quote of the Coingecko SOL/USD rate, with expiry; **the Worker never signs a stale rate**: refuse when the cache is stale or older than 60 s, per G3 W1-1); **buyer ≠ creator/keeper → else no Effort eligibility** |
| `list_altar_piece(cost, limit, name, uri)` | a piece for the Altar: it costs Grace of this space and brings its maker no SOL | the maker has an active item in the same space; cost ≥ 10,000; limit 1 to 10,000, fixed for good |
| `take_for_altar()` | Grace → the piece into the visitor's wallet. Grace is a number, not a coin: (paid cents + prayers) × 100 − spent, prayers used up first | enough Grace in this very space; the limit; both switches on; `Purse` can never be closed |
| `sell(space, amount, min_sol)` | sells Grace back to the demo curve; its 1% stays in the curve | curve invariant; slippage; **reject if it would buy back more Grace than the curve has sold** (`vt + dy > v_tok0`), so reserve Grace can never drain the SOL vault (St1-F1); Anchor-tested, no UI in G1 |
| `pray(space)` | one per wallet per space per day: lights a lantern (event), adds unvested Effort Grace from the reserve (devnet fixed rate × the human weight) and Astral | the daily cap; the reserve balance; the free-prayer cap on the live measure (≤ 15% of paid 30d) |
| `spend_unvested(space, item_id)` *(SHOULD)* | buys a **burn-only** item (candle, altar upgrade) with unvested Effort Grace, 100% burned | the item is burn-only |

> **Effort Grace, the curve and the reserve belong to the old test coin** of our first build. It isn't the Grace visitors use today: that is the number behind `take_for_altar`.

**Parameters (St1, devnet), one `CurveConfig` constant, never caller input (St1-E1); its invariants are asserted once (a const assert or a unit test): `curve_tokens + reserve == supply`, `v_tok0 >= curve_tokens`, `burn_bps >= 500`, `reserve_bps <= 3000`:** constant product on virtual reserves (v_sol0 300 SOL, v_tok0 800M; 800M real on the curve; 1% of a sell stays in the curve; u128 floor math; spaces opened before freeze v1.16: 30 SOL, 1.1B) · reserve 20% of 1B · Effort 1,000 Grace per daily prayer × weight, cap 200k per space per UTC day · the shares of a sale: §4 · Astral 5 per prayer × weight. Source: `st1_g1_params.json`.

**Accounts:** `Space` · `Item` · `Worshipper(space, wallet)` (last_prayer_day, unvested_effort, astral, paid_offerings buckets) · `CurveState` · `EffortReserve`.

## 4. Who gets what from a sale (freeze v1.16, settled in SOL inside the purchase)

| Of every $100, in every Temple, Shrine and memorial | |
|---|---|
| The artist | $47.50 |
| The keeper of the space | $47.50 |
| godsare.fun | $5 |

- **Every space has a keeper.** A space that names none on-chain is looked after by us, so that part is ours. Today that is every open space. Later a person becomes a keeper by a deliberate step, never by accident with a first prayer.
- Who is both the artist and the keeper gets $95. For our own items we are the artist.
- The price is the whole price: no fee on top. The parts are rounded down, and the rest of a lamport goes to godsare.fun.
- All or nobody: when a wallet can't receive its part (it would end below the rent minimum), the sale is refused and nobody is paid.
- No coin part. What a visitor offers and prays is counted in their record, and Grace is that number × 100, minus what they spent on pieces for their Altar (freeze v1.17, `programs/README.md` "The circle").
- **A memorial's NFT is the giver's,** for their own Altar, and it can't be sold or passed on: Core's permanent freeze. Today only a refund burns it, signed by the memorial's own address. It names nobody on the chain, and it adds no Power to an Altar.
- **A memorial's payment waits in escrow** until the later of two moments: 3 days after the sale, and 7 days after the memorial opened. Then anyone can release it. If we close the memorial first, its buyers can take back what still waits.
- In the code: `split_price` in `programs/shrine/src/math.rs`; the app's one copy is `app/src/lib/shares.ts`. Before v1.16 every sale was settled in Grace, with a 5% burn, a 5% tithe and artist bands of 55 to 90%. Vectors: `one_rule_vectors.json` (Stilgariel, 23 Dec 2026).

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
- **Grace and Embers for visitors:** how they are given is open. The rule of v1.15 (one pot for the last 30 days) must not be built, see freeze v1.16 §4.
- **Astral:** final, non-convertible (levels, altar tiers, titles, Reliquary keys).

## 7. Coingecko usage (verify the exact paths with the Coingecko Docs MCP)

- **Hero:** on-chain `trending_pools` / `new_pools` on Solana.
- **The Shrine sky:** pool OHLCV (momentum → weather; liquidity → aura).
- **Omens:** token info (incl. GT score), top holders, pools (age, liquidity), recent trades (24h buy/sell pressure); RPC `getAccountInfo` with `encoding: jsonParsed` for mint/freeze authority (`getParsedAccountInfo` is only the web3.js wrapper, not an RPC method).
- **Prices:** `simple/price` SOL/USD for USD price tags.
- **Attribution:** "Data by Coingecko API · updated Xs ago" on every sky, Omen card and price.
