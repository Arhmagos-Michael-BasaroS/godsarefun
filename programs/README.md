# godsare.fun program `shrine` (P1, devnet)

Owner: Seshat (The Forge) · Reviewer: Gemini (Christina & Vitalik, G3) · Spec: `docs/ARCHITECTURE.md` §3–§6 (freeze v1.11) + St1 (Stilgariel).
**Program id (devnet):** `BdEJT5Mpzuohn79vMoivnUQGDhPAP9nf1GbkC69Fgjur`. The program keypair is NOT in the repo; it lives in the deployer's `~/.config/godsarefun/keys/`.
**IDL:** `programs/idl/shrine.json` (regenerate after any change: `anchor idl build -p shrine -o idl/shrine.json`).

## Build and test (WSL: read this first)

Files on `/mnt/g` get mtimes **~84 s behind the WSL clock**, so cargo silently runs stale binaries after an edit. Always build from a native copy:

```bash
~/.cache/godsarefun-build/sync-p1.sh          # copy programs/ to native disk + re-stamp (or: rsync + touch)
cd ~/.cache/godsarefun-build/p1-src && export CARGO_TARGET_DIR=~/.cache/godsarefun-target/p1
cargo build-sbf --arch v0 --manifest-path shrine/Cargo.toml --sbf-out-dir $CARGO_TARGET_DIR/deploy   # the twin for LiteSVM
solana program dump CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d shrine/tests/fixtures/mpl_core.so --url devnet   # once; git-ignored
cargo test -p shrine          # 16 unit (St1 vectors, quote cross-language) + 3 vector tests (freeze v1.16) + 61 LiteSVM (real mpl-core + ed25519), 26 of them memorials and 17 purchases
```

**What is deployed is SBPF v3.** Devnet refuses new v0, v1 and v2 programs (SIMD-0500, December 2026). LiteSVM 0.10 can't load v3, so the logic tests run on a v0 twin of the same source, and `scripts/deploy-devnet.sh` checks the v3 build itself on a real validator (`--localnet`) before any deploy.

The SBF build reports three mpl-core functions over the 4 KB stack frame (`hooked::…deserialize`, `registry_records_to_plugin_list`). They are **never called** by `shrine` (S0-3: CPI builders only). Any OTHER stack warning is a bug.

## Instructions

| Instruction | Who | What |
|---|---|---|
| `init_config(treasury, quote_signer, curve, params)` | **the program's upgrade authority only** (checked via its ProgramData) | the one whitelisted `CURVE` (anything else → `NonDefaultCurve`), the St1 params (burn ≥ 5%) |
| `update_config(treasury, quote_signer, params)` | admin | rotate the treasury or the Worker quote key; params apply to NEW spaces |
| `init_collection(name, uri)` | admin | the Core "godsarefun Relics" collection; update authority = PDA `[b"authority"]` |
| `init_space(space_id, kind, symbol, keeper)` | admin (G1) | a Temple (or non-token Shrine): Grace mint + vaults, 800M on the curve + 200M Effort Reserve, **mint authority → None** |
| `open_shrine()` | anyone | a Token Shrine for `token_mint` (SPL Token / Token-2022 mint), no keeper; **idempotent**: prepend it to the first Pray/buy |
| `list_item(kind, usd_cents, name, uri)` | anyone | an offering or relic at `item_id = space.next_item_id`; https/ar/ipfs URIs only |
| `set_item_active(active)` | admin | the takedown: an item off sale, or back on. What was sold stays with its owners |
| `buy(item_id, destination, sol_usd_micro, quote_expires_at, max_lamports)` | worshipper | see "The buy transaction" |
| `purchase(item_id, destination, sol_usd_micro, quote_expires_at, max_lamports)` | worshipper | freeze v1.16: everyone paid in SOL at once, see "The purchase transaction". Replaces `buy` once the app has switched |
| `sell(grace_in, min_lamports)` | Grace holder | back to the curve; **F1**: never more than the curve sold. The 1% stays in the curve |
| `pray()` | anyone | once per UTC day per space: Effort (daily cap, never beyond the reserve) + Astral + a `Prayed` event |
| `set_memorial_goods(candle, incense)` | admin | the only two things a memorial sells: name, URI, USD price |
| `open_memorial(memorial_id, mode, record_hash, keeper, keeper_bps)` | admin | an event or a public figure, after two sources are checked off-chain; on sale from the first day. The keeper and the share (at most 5,000) are fixed for good; no keeper = the default address and 0 |
| `set_memorial(sales_open?, record_hash?)` | admin | the takedown switch for sales; a correction to the record |
| `void_memorial(reason)` | admin | closes it for good: what still waits goes back to its buyers, with no deadline; what is booked for the keeper stays the keeper's |
| `light_candle()` | anyone | free, once per UTC day per memorial; `payer` may differ from `wallet` |
| `offer_at_memorial(kind, sol_usd_micro, quote_expires_at, max_lamports)` | anyone | a candle or incense: the price waits in escrow, and the memorial owns the NFT |
| `refund_offering()` | the buyer | only once the memorial is closed: burns the NFT and returns the price |
| `release_offering()` | anyone | from the receipt's `release_from`: books the keeper's share, pays the treasury the rest |
| `claim_keeper_share()` | the keeper | collects everything booked so far, also after a closing |

## PDAs

| Account | Seeds |
|---|---|
| Config | `[b"config"]` |
| Collection authority | `[b"authority"]` |
| SpaceState | `[b"space", space_id]` (Token Shrine: `space_id` = the token mint) |
| Grace mint · vaults | `[b"grace", space]` · `[b"curve_vault", space]` · `[b"reserve_vault", space]` · `[b"tithe_vault", space]` |
| Item | `[b"item", space, item_id u64 LE]` (items are `0..space.next_item_id`) |
| Creator (lifetime band) | `[b"creator", wallet]` |
| Worshipper | `[b"worshipper", space, wallet]` |
| MemorialConfig · Memorial | `[b"memorial_config"]` · `[b"memorial", memorial_id]` |
| Memorial escrow · vigil | `[b"memorial_escrow", memorial]` · `[b"vigil", memorial, wallet]` |
| Memorial receipt | `[b"memorial_receipt", asset]` |

## The buy transaction (client contract for I1/F2)

In this order, in one transaction:
1. `ComputeBudget::set_compute_unit_limit(300_000)`: `buy` measures **178,577 CU** in LiteSVM (Core mint into a collection + 5 token CPIs + 3 ATA derivations).
2. Idempotent ATA creates for the recipients that get a share (keeper, item creator, treasury) on the space's Grace mint.
3. **The Ed25519 quote instruction, DIRECTLY before `buy`:** signed by `config.quote_signer` (the Worker), message (36 bytes) = `b"godsarefun:solusd:v1"` ‖ `sol_usd_micro` u64 LE ‖ `expires_at` i64 LE. Rate within $1–$100,000; `now ≤ expires_at ≤ now + 300 s`. **The Worker must never sign a stale rate** (G3 W1-1: not from `meta.cache = "stale"` or `age_s > 60`).
4. `buy`, with `remaining_accounts` = `[ATA(keeper), ATA(item.creator), ATA(treasury)]` (writable, in this order; for a Token Shrine with no keeper pass any writable account in slot 0). They are outside the struct to keep `try_accounts` under the SBF frame, and may be the same account.

Signers: the buyer, and a fresh `asset` keypair. Price: `ceil(usd_cents · 10^13 / sol_usd_micro)` lamports + a 1% fee on top; set `max_lamports` to that total (+ a margin if the quote may refresh).

**Destinations:** offerings → `Keep` | `Offer`; relics → `Keep` | `Gift`. The NFT owner is derived on-chain (Keep → buyer; Offer/Gift → the space PDA), never passed by the client (S0-2).

## The purchase transaction (`purchase`, freeze v1.16)

Compute budget (it measures about 54,000 CU) → optional rent top-up of the visitor's record → the Ed25519 quote → `purchase`. No coin accounts and no preparation step: with a top-up it is about 945 bytes. Signers: the buyer and a fresh `asset` keypair.

| Of the price | Who |
|---|---|
| 5% + the dust | We |
| the rest, in two equal parts | the artist and the keeper: 47.50 / 47.50 of 100, in every Temple and every Shrine |

- **Every space has a keeper.** A space that names none on-chain is looked after by Us, so the keeper's part goes to the treasury. For Our own items We are the artist.
- **The price is the whole price.** `max_lamports` = the price; no fee on top. The stored `fee_bps` is only what `sell` leaves in the curve.
- **No coin part.** A purchase never reads or writes the space's coin, its curve or its vaults, whatever state they are in.
- **All or nobody.** The parts are added up per wallet. If a wallet would end below today's rent minimum, the purchase is refused (`WalletCannotReceive`) and nobody is paid. It takes an empty wallet and an item under about 4 cents. A missing or wrong address refuses it too.
- The artist or the keeper buying earns no Power, and it doesn't count in `paid_cents_total`. The wallets that are paid decide: where We are the keeper or the artist, that is the treasury.
- `keeper` is optional: pass the program id when the space names none.
- `paid_cents_total` and `prayers` in the visitor's record keep counting: Grace for visitors will be given from them later. Nothing gives out Grace today.

## Memorials

A memorial has no Grace coin, no curve and no ranking. It is its own account type, not a kind of Space, so `buy`, `sell`, `pray` and `list_item` refuse it by type. No name or title is stored on-chain, only `record_hash`: a family can ask for a page to be taken down, and the chain forgets nothing. **Salt the record before hashing it:** add a long random value, keep it with the record off-chain and never put it on-chain. Without it, anyone can hash a known title and its two links and match `record_hash`, even after a takedown, because the event stays.

**An offering.** Put the Ed25519 quote instruction directly before `offer_at_memorial`, as for `buy`. The price is `ceil(usd_cents · 10^13 / sol_usd_micro)` lamports, with no fee on top. The signers are the buyer and a fresh `asset` keypair.

**The money rules**, each with a test in `shrine/tests/memorial`:
- The escrow holds at least its own base (0.01 SOL, ours, never paid out) plus `held_lamports` plus `keeper_due`. `held_lamports` is the sum of the open receipts, `keeper_due` what the keeper hasn't collected.
- A payout is the amount on the receipt, never a balance. Anyone can send lamports to the escrow; they stay there and change nothing.
- **A sale is final.** A receipt pays once: by a release from `release_from` on (the later of the purchase + 3 days and the memorial's opening + 7 days) while the memorial is open, or by a refund once it is closed. A later change of price or settings never moves a receipt.
- A release books the keeper's share (rounded down) and pays the treasury the rest. The keeper collects it with `claim_keeper_share`, so no wallet can block a release. A closed memorial books nothing new.
- **Who shares is fixed at the moment of the sale.** `MemorialReceipt` stores no parties, because here the keeper and the share are set once at opening. A version in which parties can change (claims) must write a new receipt type that stores them, and keep releasing the old receipts under the old rule. Our own part always goes to the treasury address the config names at the release, so a rotated treasury wallet still receives it.
- The keeper and the share never change, not even by the admin. A lost keeper wallet's share stays in the escrow.
- No instruction lets the admin take the money early. After `void_memorial` only refunds and the keeper's claim work. What was released before stays released.

**What a refund needs:** almost nothing in the wallet. The program pays the price first. If rent rose since the purchase, Core's burn needs the NFT's account brought up to today's rent; that comes out of the price and returns in the same burn. (With rent back at 6,960 per byte and Core's fee already swept, a $1 candle covers this up to about $1,000 per SOL. Above that, an empty wallet needs a little more SOL first.)

**What a refund returns:** the price, to the lamport, and the receipt's rent. The network's own costs don't come back: the transaction fees, Metaplex Core's 0.0015 SOL, and the rent of the 1-byte account that a burned NFT leaves behind. If rent fell between the purchase and the refund, the older, higher rent of the NFT's account stays behind too: 1,170,528 lamports for a 139-byte NFT when rent goes from 6,960 to 2,576 per byte (measured). The app must say so before the purchase and compute the figure from the current rent.

**Limits, stated plainly:**
- `candles_free` counts candles, not people: one person can use many wallets.
- The upgrade authority can still change this program.
- Before anyone sponsors `light_candle` for visitors, the sponsor needs a limit of its own.

## Economics in the code

- **The curve:** `CURVE` const in `constants.rs` with compile-time asserts (`curve + reserve = supply`, `v_tok0 > curve`, reserve ≤ 30%, burn ≥ 5%).
- **The split (freeze v1.16, `purchase`):** `math::split_price`; every vector of `one_rule_vectors.json` (Stilgariel, 23 Dec 2026) is a test: the sales, the edge prices and the old curve in `shrine/tests/v116_vectors.rs`, the six wallet cases in `shrine/tests/purchase`. New spaces still take `CURVE` at their opening, but no purchase uses it; `sell` stays, so that the test coins of the older spaces keep their way out.
- **The waterfall:** `math::waterfall` (burn → tithe or Shrine-burn → charity → keeper (burns if no keeper) → owner → creator by marginal band → platform). Every St1 vector is a unit test.
- **Self-purchases:** ONE function, `math::apply_self_purchase`. The policy is the one-line switch `SELF_PURCHASE_POLICY`:
  - **F2** (shipping): no TP, no Blessing base, no band progress; shares unchanged.
  - **S1** (pending Arhmagos): counts for TP/base/ranks, but the buyer's own keeper/owner/creator shares burn.

## Mainnet gates (from G3, 2026-12-04; not needed on devnet)

- **P1-2:** pre-fund `config.treasury` above the rent floor (≥ 0.01 SOL). Otherwise the first small fee fails with `InsufficientFundsForRent`. On devnet, treasury = admin is funded.
- **P1-5:** before any burn-from-reserve (`spend_unvested`) or an Eternal refill, `pray` must read the live `reserve_vault.amount`, not the static `curve.reserve_tokens`.
- **P1-6:** use separate `quote_signer` keys per cluster, and add the cluster/program id to the quote domain (`…:v2`) before mainnet.
- **§6.3-5:** run the full negative / Token Shrine burn / Offer-Gift / fuzz suite directly against the deployed SBPF v3 binary once a v3-capable harness (LiteSVM ≥ 4.x line, Mollusk, or a validator harness) is in place.

## Known G1 limits (by design or for later)

- **The admin = the upgrade authority at `init_config`.** Nobody can front-run the deploy (a LiteSVM test proves it). Deploy with the intended admin wallet as the upgrade authority; making the program immutable before `init_config` would leave it uninitializable (by design).
- **The Grace mint has no Metaplex metadata:** wallets show "Unknown token". The app shows names from the Space.
- **Effort Grace is a promise** (`unvested_effort`, `reserve_committed`) and never leaves the reserve in G1. Burn-only spending is SHOULD; withdrawal is Eternal.
- **Not yet on-chain:** charity links and verified-owner stages (always 0 in G1), the keeper booster, LM/GGF/PP reads (computed client-side from the stored rings and holdings).
- **No graduation:** `buy` fails with `CurveComplete` after 800M are sold (80 SOL; devnet never gets there).
