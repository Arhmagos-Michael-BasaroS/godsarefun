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
cargo test -p shrine          # 10 unit + 3 vector tests (freeze v1.16) + 56 LiteSVM (real mpl-core + ed25519), 29 of them memorials and 17 purchases
```

**What is deployed is SBPF v3.** Devnet refuses new v0, v1 and v2 programs (SIMD-0500, December 2026). LiteSVM 0.10 can't load v3, so the logic tests run on a v0 twin of the same source, and `scripts/deploy-devnet.sh` checks the v3 build itself on a real validator (`--localnet`) before any deploy.

The SBF build reports three mpl-core functions over the 4 KB stack frame (`hooked::…deserialize`, `registry_records_to_plugin_list`). They are **never called** by `shrine` (S0-3: CPI builders only). Any OTHER stack warning is a bug.

## Instructions

| Instruction | Who | What |
|---|---|---|
| `init_config(treasury, quote_signer, curve, params)` | **the program's upgrade authority only** (checked via its ProgramData) | the one whitelisted `CURVE` (anything else → `NonDefaultCurve`), the St1 params (burn ≥ 5%) |
| `update_config(treasury, quote_signer, params)` | admin | rotate the treasury or the Worker quote key; params apply to NEW spaces |
| `init_collection(name, uri)` | admin | the Core "godsarefun Relics" collection; update authority = PDA `[b"authority"]` |
| `init_space(space_id, kind, symbol, keeper)` | admin (G1) | a Temple (or non-token Shrine): the old test coin's mint + vaults, 800M on the curve + 200M Effort Reserve, **mint authority → None** |
| `open_shrine()` | anyone | a Token Shrine for `token_mint` (SPL Token / Token-2022 mint), no keeper; **idempotent**: prepend it to the first Pray/buy |
| `list_item(kind, usd_cents, name, uri)` | anyone | an offering or relic at `item_id = space.next_item_id`; https/ar/ipfs URIs only |
| `set_item_active(active)` | admin | the takedown: an item off sale, or back on. What was sold stays with its owners |
| `purchase(item_id, destination, sol_usd_micro, quote_expires_at, max_lamports)` | worshipper | freeze v1.16: everyone paid in SOL at once, see "The purchase transaction" |
| `list_altar_piece(cost, limit, name, uri)` | an artist who also has an item on sale in that space | freeze v1.17: a piece for the Altar at `id = space.next_item_id`; it costs Grace, no SOL, see "The circle" |
| `take_for_altar()` | a visitor with enough Grace there | spends the Grace; the piece goes into the visitor's wallet as a Core NFT. Nobody is paid |
| `set_altar_piece_active(active)` | its maker, or the admin | two switches: the maker's (`active`) and the admin's for a takedown (`blocked`). It can be taken only while both allow it |
| `sell(grace_in, min_lamports)` | holder of the old test coin (not the Grace of "The circle") | back to the curve; **F1**: never more than the curve sold. Nobody can buy this coin any more. The 1% stays in the curve |
| `pray()` | anyone | once per UTC day per space: Effort (daily cap, never beyond the reserve) + Astral + a `Prayed` event |
| `set_memorial_goods(candle, incense)` | admin | the only two things a memorial sells: a neutral name, USD price, and a link that must hold `{id}`, where each offering puts the start of its memorial's id |
| `open_memorial(memorial_id, mode, record_hash, keeper, keeper_bps)` | admin | an event or a public figure, after two sources are checked off-chain; on sale from the first day. The keeper and the share (at most 5,000) are fixed for good; no keeper = the default address and 0 |
| `set_memorial(sales_open?, record_hash?)` | admin | the takedown switch for sales; a correction to the record |
| `void_memorial(reason)` | admin | closes it for good: what still waits goes back to its buyers, with no deadline; what is booked for the keeper stays the keeper's |
| `light_candle()` | anyone | free, once per UTC day per memorial; `payer` may differ from `wallet` |
| `offer_at_memorial(kind, sol_usd_micro, quote_expires_at, max_lamports)` | anyone | a candle or incense: the price waits in escrow, and the giver receives the NFT, bound to that wallet |
| `refund_offering()` | the buyer | only once the memorial is closed: burns the NFT and returns the price |
| `release_offering()` | anyone | from the receipt's `release_from`: books the keeper's share, pays the treasury the rest |
| `claim_keeper_share()` | the keeper | collects everything booked so far, also after a closing |

## PDAs

| Account | Seeds |
|---|---|
| Config | `[b"config"]` |
| Collection authority | `[b"authority"]` |
| SpaceState | `[b"space", space_id]` (Token Shrine: `space_id` = the token mint) |
| The old test coin's mint · vaults | `[b"grace", space]` · `[b"curve_vault", space]` · `[b"reserve_vault", space]` · `[b"tithe_vault", space]` |
| Item · piece for the Altar | `[b"item", space, id u64 LE]` · `[b"altar_piece", space, id u64 LE]` (both take their ids from `0..space.next_item_id`; each id is exactly one of the two) |
| Purse · pull | `[b"purse", space, wallet]` · `[b"pull", space, maker]` |
| Creator (lifetime band) | `[b"creator", wallet]` |
| Worshipper | `[b"worshipper", space, wallet]` |
| MemorialConfig · Memorial | `[b"memorial_config"]` · `[b"memorial", memorial_id]` |
| Memorial escrow · vigil | `[b"memorial_escrow", memorial]` · `[b"vigil", memorial, wallet]` |
| Memorial receipt | `[b"memorial_receipt", asset]` |

## The purchase transaction (`purchase`, freeze v1.16)

In this order, in one transaction:
1. `ComputeBudget::set_compute_unit_limit(200_000)`: `purchase` measures about 54,000 CU.
2. Optional: the rent top-up of the visitor's record.
3. **The Ed25519 quote instruction, DIRECTLY before `purchase`:** signed by `config.quote_signer` (the Worker), message (36 bytes) = `b"godsarefun:solusd:v1"` ‖ `sol_usd_micro` u64 LE ‖ `expires_at` i64 LE. Rate within $1–$100,000; `now ≤ expires_at ≤ now + 300 s`. **The Worker must never sign a stale rate** (G3 W1-1: not from `meta.cache = "stale"` or `age_s > 60`).
4. `purchase`. The price is `ceil(usd_cents · 10^13 / sol_usd_micro)` lamports.

**Destinations:** offerings → `Offer`; relics → `Gift`. The NFT's owner is always the space's PDA, never passed by the client (S0-2). Since freeze v1.17 `Keep` is refused (`InvalidDestination`); its number stays taken.
No coin accounts and no preparation step: with a top-up it is about 945 bytes. Signers: the buyer and a fresh `asset` keypair.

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
- `paid_cents_total` and `prayers` in the visitor's record are what Grace is counted from, see the next section.

## The circle (freeze v1.17)

An offering or a prayer brings Grace in that space, and Grace brings pieces for one's own Altar. Nothing is bought for the Altar with SOL.

**Grace is a number, not a coin:** `(paid_cents_total + prayers) · 100`, minus what the visitor's `Purse` has spent there. $1 of offerings brings 10,000, a prayer 100. It can't be sent, and it counts only in the space that gave it. The site calls it Embers in a Shrine; the numbers are the same. It has nothing to do with the token mint that every space still opens with.

- **Prayers first.** `take_for_altar` uses up Grace from prayers before Grace from offerings, and `Purse` and `Pull` count the two apart: prayers cost almost nothing, so they must never move money.
- **A purse can't be closed.** That would bring all the spent Grace back.
- **One's own offerings bring no Grace,** nor do a keeper's purchases in their own space: they never reach `paid_cents_total`.
- **The makers of these pieces receive no SOL.** A piece is a reason to place offerings. So it can be listed only where the same maker has an active item, at a cost of at least 10,000, and with an end: 1 to 10,000 pieces, which nobody can raise later.
- **`Pull`** counts how much Grace other people spent on one maker's pieces in one space. Nothing reads it yet.
- `take_for_altar` needs the visitor's `Worshipper` record: whoever never offered or prayed there gets Anchor's 3012. Signers: the visitor and a fresh `asset` keypair. The client tops up the `Purse`'s rent when the network has raised it.

## Memorials

A memorial has no coin, no Grace, no curve and no ranking. It is its own account type, not a kind of Space, so `purchase`, `sell`, `pray` and `list_item` refuse it by type. No name or title is stored on-chain, only `record_hash`: a family can ask for a page to be taken down, and the chain forgets nothing. **Salt the record before hashing it:** add a long random value, keep it with the record off-chain and never put it on-chain. Without it, anyone can hash a known title and its two links and match `record_hash`, even after a takedown, because the event stays.

**An offering.** Put the Ed25519 quote instruction directly before `offer_at_memorial`, as for `purchase`. The price is `ceil(usd_cents · 10^13 / sol_usd_micro)` lamports, with no fee on top. The signers are the buyer and a fresh `asset` keypair.

**The NFT is the giver's,** for their own Altar. The giver can't pass it on, burn it or unfreeze it. Today no instruction of the program changes or unfreezes it either, and only a refund burns it; that can change with an upgrade of the program. It is minted with Core's `PermanentFreezeDelegate` (frozen) and `PermanentBurnDelegate`, both held by the memorial's address, which signs only in `refund_offering`. A memory is not for trade; and since a refund burns the NFT, no third person can have bought it in the meantime. Permanent rights can only be given at the mint.

**No name on the chain, not even in the NFT.** Its name is neutral ("Memorial Candle"), and its link holds the first 8 bytes of the memorial's id in hex. The file behind the link says whose memory it keeps, and we host it: `app/public/relics/memorial/<id>/candle.json` and `incense.json`. **When a family asks:** replace both files and their pictures with the neutral version (name "A memorial keepsake", description "Given at a memorial on godsare.fun. It stays with the giver and can't be sold or passed on."), take the memorial out of `MEMORIALS` in `app/src/config/shrine.ts`, and deploy. The NFT then leads to no name. Wallets and marketplaces may still show copies of their own for a while.

**The money rules**, each with a test in `shrine/tests/memorial`:
- The escrow holds at least its own base (0.01 SOL, ours, never paid out) plus `held_lamports` plus `keeper_due`. `held_lamports` is the sum of the open receipts, `keeper_due` what the keeper hasn't collected.
- A payout is the amount on the receipt, never a balance. Anyone can send lamports to the escrow; they stay there and change nothing.
- **A sale is final.** A receipt pays once: by a release from `release_from` on (the later of the purchase + 3 days and the memorial's opening + 7 days) while the memorial is open, or by a refund once it is closed. A later change of price or settings never moves a receipt.
- A release books the keeper's share (rounded down) and pays the treasury the rest. The keeper collects it with `claim_keeper_share`, so no wallet can block a release. A closed memorial books nothing new.
- **Who shares is fixed at the moment of the sale.** `MemorialReceipt` stores no parties, because here the keeper and the share are set once at opening. A version in which parties can change (claims) must write a new receipt type that stores them, and keep releasing the old receipts under the old rule. Our own part always goes to the treasury address the config names at the release, so a rotated treasury wallet still receives it.
- The keeper and the share never change, not even by the admin. A lost keeper wallet's share stays in the escrow.
- No instruction lets the admin take the money early. After `void_memorial` only refunds and the keeper's claim work. What was released before stays released.

**What a refund needs:** almost nothing in the wallet. The program pays the price first. If rent rose since the purchase, Core's burn needs the NFT's account brought up to today's rent; that comes out of the price and returns in the same burn. (With rent back at 6,960 per byte and Core's fee already swept, a $1 candle covers this up to about $700 per SOL. Above that, an empty wallet needs a little more SOL first.)

**What a refund returns:** the price, to the lamport, and the receipt's rent. The network's own costs don't come back: the transaction fees, Metaplex Core's 0.0015 SOL, and the rent of the 1-byte account that a burned NFT leaves behind. If rent fell between the purchase and the refund, the older, higher rent of the NFT's account stays behind too: 1,696,608 lamports for a 259-byte NFT when rent goes from 6,960 to 2,576 per byte (calculated; the rule was measured on a 139-byte one). The app must say so before the purchase and compute the figure from the current rent.

**Limits, stated plainly:**
- `candles_free` counts candles, not people: one person can use many wallets.
- The upgrade authority can still change this program.
- Before anyone sponsors `light_candle` for visitors, the sponsor needs a limit of its own.

## Economics in the code

- **The curve:** `CURVE` const in `constants.rs` with compile-time asserts (`curve + reserve = supply`, `v_tok0 ≥ curve`, reserve ≤ 30%, burn ≥ 5%).
- **The split (freeze v1.16, `purchase`):** `math::split_price`; every vector of `one_rule_vectors.json` (Stilgariel, 23 Dec 2026) is a test: the sales, the edge prices and the old curve in `shrine/tests/v116_vectors.rs`, the six wallet cases in `shrine/tests/purchase`. New spaces still take `CURVE` at their opening, but no purchase uses it; `sell` stays, so that the test coins of the older spaces keep their way out.

## Mainnet gates (from G3, 2026-12-04; not needed on devnet)

- **A person as the keeper of a Shrine** needs a deliberate step, a rule against bots, and an instruction to change a keeper after a claim. Today `open_shrine` names none.
- **P1-2:** keep `config.treasury` above the rent floor (≥ 0.01 SOL). An empty treasury would refuse small purchases. On devnet, treasury = admin is funded.
- **P1-5:** before any burn-from-reserve (`spend_unvested`) or an Eternal refill, `pray` must read the live `reserve_vault.amount`, not the static `curve.reserve_tokens`.
- **P1-6:** use separate `quote_signer` keys per cluster, and add the cluster/program id to the quote domain (`…:v2`) before mainnet.
- **§6.3-5:** run the full negative / Token Shrine / Offer-Gift / fuzz suite directly against the deployed SBPF v3 binary once a v3-capable harness (LiteSVM ≥ 4.x line, Mollusk, or a validator harness) is in place.

## Known G1 limits (by design or for later)

- **The admin = the upgrade authority at `init_config`.** Nobody can front-run the deploy (a LiteSVM test proves it). Deploy with the intended admin wallet as the upgrade authority; making the program immutable before `init_config` would leave it uninitializable (by design).
- **The old test coin's mint has no Metaplex metadata:** wallets show "Unknown token". The app shows names from the Space.
- **Effort Grace is only an old record** (`unvested_effort`, `reserve_committed`): each prayer still adds to it, and nothing pays it out. What a prayer brings is counted from `prayers` ("The circle").
- **Not yet on-chain:** charity links and verified-owner stages (always 0 in G1), the keeper booster, LM/GGF/PP reads (computed client-side from the stored rings and holdings).
- **Before freeze v1.16 there was `buy`:** it paid everyone in the space's coin, with 1% on top, and stopped when a coin was sold out. It is gone, and with it its event. To read old transactions: `Offered`, discriminator `[79, 127, 13, 217, 178, 234, 1, 56]`, then these Borsh fields in order: `space` pubkey, `item_id` u64, `buyer` pubkey, `asset` pubkey, `usd_cents` u64, `lamports_paid` u64, `fee_lamports` u64, `grace_out` u64, `burned` u64, `destination` u8 (0 = Keep, 1 = Offer, 2 = Gift), `self_purchase` bool. `CurveComplete` keeps its error number.
