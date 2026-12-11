# godsare.fun program `shrine` (P1, devnet)

Owner: Seshat (The Forge) · Reviewer: Gemini (Christina & Vitalik, G3) · Spec: `docs/ARCHITECTURE.md` §3–§6 (freeze v1.11) + St1 (Stilgariel).
**Program id (devnet):** `BdEJT5Mpzuohn79vMoivnUQGDhPAP9nf1GbkC69Fgjur`. The program keypair is NOT in the repo; it lives in the deployer's `~/.config/godsarefun/keys/`.
**IDL:** `programs/idl/shrine.json` (regenerate after any change: `anchor idl build -p shrine -o idl/shrine.json`).

## Build and test (WSL: read this first)

Files on `/mnt/g` get mtimes **~84 s behind the WSL clock**, so cargo silently runs stale binaries after an edit. Always build from a native copy:

```bash
~/.cache/godsarefun-build/sync-p1.sh          # copy programs/ to native disk + re-stamp (or: rsync + touch)
cd ~/.cache/godsarefun-build/p1-src && export CARGO_TARGET_DIR=~/.cache/godsarefun-target/p1
cargo build-sbf --arch v2 --manifest-path shrine/Cargo.toml --sbf-out-dir $CARGO_TARGET_DIR/deploy
solana program dump CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d shrine/tests/fixtures/mpl_core.so --url devnet   # once; git-ignored
cargo test -p shrine          # 16 unit (St1 vectors, quote cross-language) + 16 LiteSVM (real mpl-core + ed25519); build a v0 twin for LiteSVM
```

**Build for SBPF v2.** Devnet runs Agave 4.x, which refuses new SBPFv0 deployments (the build-sbf default; found on the first devnet deploy, 2026-12-04). v2 is the newest version devnet enables. The tests run against whichever `.so` you built, so test the v2 one.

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
| `buy(item_id, destination, sol_usd_micro, quote_expires_at, max_lamports)` | worshipper | see "The buy transaction" |
| `sell(grace_in, min_lamports)` | Grace holder | back to the curve; **F1**: never more than the curve sold |
| `pray()` | anyone | once per UTC day per space: Effort (daily cap, never beyond the reserve) + Astral + a `Prayed` event |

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

## The buy transaction (client contract for I1/F2)

In this order, in one transaction:
1. `ComputeBudget::set_compute_unit_limit(300_000)`: `buy` measures **178,577 CU** in LiteSVM (Core mint into a collection + 5 token CPIs + 3 ATA derivations).
2. Idempotent ATA creates for the recipients that get a share (keeper, item creator, treasury) on the space's Grace mint.
3. **The Ed25519 quote instruction, DIRECTLY before `buy`:** signed by `config.quote_signer` (the Worker), message (36 bytes) = `b"godsarefun:solusd:v1"` ‖ `sol_usd_micro` u64 LE ‖ `expires_at` i64 LE. Rate within $1–$100,000; `now ≤ expires_at ≤ now + 300 s`. **The Worker must never sign a stale rate** (G3 W1-1: not from `meta.cache = "stale"` or `age_s > 60`).
4. `buy`, with `remaining_accounts` = `[ATA(keeper), ATA(item.creator), ATA(treasury)]` (writable, in this order; for a Token Shrine with no keeper pass any writable account in slot 0). They are outside the struct to keep `try_accounts` under the SBF frame, and may be the same account.

Signers: the buyer, and a fresh `asset` keypair. Price: `ceil(usd_cents · 10^13 / sol_usd_micro)` lamports + a 1% fee on top; set `max_lamports` to that total (+ a margin if the quote may refresh).

**Destinations:** offerings → `Keep` | `Offer`; relics → `Keep` | `Gift`. The NFT owner is derived on-chain (Keep → buyer; Offer/Gift → the space PDA), never passed by the client (S0-2).

## Economics in the code

- **The curve:** `CURVE` const in `constants.rs` with compile-time asserts (`curve + reserve = supply`, `v_tok0 > curve`, reserve ≤ 30%, burn ≥ 5%).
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
