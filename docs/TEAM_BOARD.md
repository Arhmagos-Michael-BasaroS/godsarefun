# godsarefun: Team Board (re-baselined 2026-12-04, Freeze v1.9)

*The single source of task truth. Owners update their rows; the reviewer is the other side of the dual team (Claude ↔ Gemini). Status: ⏳ todo · 🔨 doing · 👀 review · ✅ done · ⏸ parked. Kyiv time.*

## Gates
- **Pre-build gate (Fri 4 Dec):** `solana config set --url devnet` · `.env` from `env.example` · the Coingecko Analyst form (by 12 Dec) · the Long Tail registration · panes open → the doorbell.
- **G1, Thu 10 Dec 22:00:** the MUST flow works end to end on devnet (hero → Shrine → Omens → Pray → buy → Keep/Gift → My Altar).
- **G2, Sun 13 Dec 22:00:** feature freeze; the video + README + a fresh-clone run.
- **Submit, Tue 15 Dec 18:00** (hard close Wed 16 Dec 01:59) → **Colosseum Eternal** from Wed 16 Dec.

## Long Tail tasks (all MUST tasks finish by G1)

| ID | Task | Owner | Reviewer | Due | Status |
|---|---|---|---|---|---|
| T1 | Toolchain (Rust 1.100.1, Agave 3.1.10, Anchor 1.1.2) | Arhmagos | Guardian | 2 Dec | ✅ |
| T2 | Pre-build gate (devnet config, `.env`, the Coingecko form, registration) + **a free Helius key in `.env` (`HELIUS_API_KEY`): W2 needs a keyed RPC** | Arhmagos | Thoth | **4 Dec** | ⏳ |
| S0 | **Day-1 spike:** `mpl-core` CPI in Anchor 1.x. ✅ **Works** (LiteSVM vs the real Core program: 13,994 CU, 0.0033 SOL rent); no fallback needed. Rules: `spikes/mplcore_spike/SPIKE_S0_RESULT.md` | Thoth (spike) → Seshat (P1) | Gemini (Christina & Vitalik) | 4 Dec | ✅ |
| F1 | App scaffold: Vite + React + TS + r3f/drei + the wallet adapter; routes `/`, `/s/:mint`, `/a/:wallet` · `feat/f1-app-scaffold` `4972f68` · **approved by Seshat** (F2 SHOULDs: lazy-load the 3D, drop the scaffold text, a domain-locked browser RPC key) | Gemini (Lupercal & Manus) | Seshat | 5 Dec | ✅ |
| W1 | Worker `/api/cg/*` (trending/new pools, token info, holders, pools, trades, OHLCV, SOL/USD) + KV cache + badges data · `feat/w1-worker-coingecko` `970fb8c` (79/79; G3 fixes W1-2 dev, W1-3, W1-4 in; prod origins + the KV id at deploy) · **G3 ✅** (CHADs-3) · **approved by Ada & Incrucio** (CHAD-2 `F_Review`, GO with doc/cache nits) | Seshat | Gemini (Ada & Incrucio) | 6 Dec | ✅ |
| W2 | `/api/omens`: hybrid Divination (Coingecko + RPC authorities) → 3 plain-English Omen cards · `feat/w2-omens` `40f9ff9` · **changes requested** (Seshat): B1 use `getAccountInfo` + jsonParsed · B2 a keyed RPC (Helius) · M1 authorities `ok \| unknown` + the Coingecko `/info` fallback, never unknown as safe · at merge: take W2's `dev` line, read Coingecko through W1's cache · fixes B1/B2/M1/M2/L1/L2 done @ `91fb1db` (CHAD-2 `G_Report`) → Seshat re-review | Gemini (Ada & Incrucio) | Seshat | 7 Dec | 👀 |
| P1 | Anchor `shrine` (worktree `p1-shrine`): `init_space` (**admin-only; one `CurveConfig`**, St1-E1), **`open_shrine`** (Token Shrines on first use), `list_item`, `buy` (zap + waterfall + offering/relic + Keep/Gift), `sell`, `pray` (+ reserve PDA) + `anchor test` (incl. the self-dealing exclusion, slippage, the daily cap) · `feat/p1-shrine` `efb2961` + `bde796f` (14 unit + 12 LiteSVM vs the real mpl-core; buy 178,577 CU; init_config only by the upgrade authority) · **G3 cleared for devnet at `12fad2b`** (SBPF v3 sha `ea492806…`; 0 blocker/high; P1-1 Token-2022 multisig passes `is_token_mint` → fix before mainnet; P1-2 fund the treasury above rent) | Seshat | Gemini (Christina & Vitalik) | 7 Dec | ✅ |
| C1 | The Token Shrine 3D scene from the sketch: the sky from OHLCV, lanterns on prayer, relics; My Altar scene · **approved by Lupercal & Manus** (CHAD-1 `H_Review`, 0 blockers, C1-1..C1-3 minor); commit waits for Arhmagos's word; real-GPU fps before G1 | Cuserob | Gemini | 7 Dec | ✅ |
| F2 | Hero landing (live Token Shrines + paste a token address), Shrine page (Omens · Pray · Shop), the wallet modal with the devnet switch + faucet helper, "Temple mechanics ?" drawer, 4 public words · `feat/f2-hero-shrine-ui` `2e3010c` (synced with C1) → Seshat review | Gemini (Lupercal & Manus) + Cuserob | Seshat | 8 Dec | 👀 |
| I1 | Integration: wallet ↔ `shrine` ↔ Worker ↔ scene; USD prices via the Coingecko SOL/USD; My Altar from holdings | Seshat + Gemini | Guardian | 9 Dec | ⏳ |
| Q1 | Playwright e2e on devnet (own Chromium) + the G3 security review + the Sentinel scan · skeleton + copy linter on `feat/q1-g3-qa-lint` `3d0b826`; G3 of S0 + W1 done | Guardian + Gemini (Christina & Vitalik) | Thoth | 10 Dec | 🔨 |
| St1 | G1 parameters only ✅ delivered 4 Dec (19/19 self-check): `Ministers/Stilgariel/Outbox/2026-12-02/St1-G1-Devnet-Parameters-2026-12-04.md` + `st1_g1_params.json` (+ test vectors). Decisions: **F1** `sell` rejects buying back more than was sold (Seshat, P1) · **F2** self-purchases excluded from TP, Effort and the Blessing base | Stilgariel | Seshat | 4 Dec | ✅ |
| M1 | The ≤ 3-min video script (newcomer lens; Coingecko at work) + README copy + submission texts; **no yield or price words** | Mnemosyne | Thoth | 12 Dec | ⏳ |
| Q2 | Fresh clone → README → runs; the secret scan before every push | Guardian + Sentinel | Thoth | 13 Dec | ⏳ |
| A1 | Public GitHub repo + first push (after Arhmagos's GO + Q2) | Arborist | Thoth | 13 Dec | ⏳ |

## SHOULD (only if G1 is green)
Idea-God and seed Temples · token mascot art (Gemini) · the Giver line · the share card · quests beyond the daily prayer · the `/search` ticker-collision guard · titles · privacy toggles · `spend_unvested`.

## Parked for Colosseum Eternal (from 16 Dec) ⏸
The audited launchpad + the reserve refill · the Blessing claim · claims + celebrity stages · Reliquaries (Astral keys) · Sigils · God Wars + Ascension · the Agent API · curation tiers · the forge (Canon, worker) · Workshop uploads · the Blink · Memorial mode (Family + Public figure; Haron rites by the NGO; no tokens) · the Oracle (deferred).

## Log
- 2026-12-02 · Thoth: board created.
- 2026-12-03 · Thoth: the Perps skipped; the Long Tail first.
- 2026-12-04 · Thoth: **St1 ✅** (Stilgariel); F1 + F2 decided (self-loop now −$108.55 per $1,000).
- 2026-12-04 · Thoth: **S0 ✅** the direct mpl-core CPI is proven; P1 mints offerings and relics itself (`9995ffc`).
- 2026-12-04 · Thoth: **re-baselined to Freeze v1.9** after the Gemini cross-verification (19 findings): all MUST tasks before G1; obsolete and Phase-C tasks parked.
- 2026-12-04 · Thoth: **F1, W1, W2 → 👀 review**; Q1 🔨. Gemini panes: CHAD-1 = Lupercal & Manus (F1, F2, I1) · CHAD-2 = Ada & Incrucio (W2, W1 review) · CHADs-3 = Christina & Vitalik, Maha & Lug, Gamma & Solomon + Helios (G3, Q1, copy, the Eternal sim). The S0 → P1 gates S0-1..S0-7 are in Seshat's Inbox.
- 2026-12-04 · Thoth: **F1 ✅** (Seshat approved) · W1 G3 fixes in (`970fb8c`) · **W2 changes requested** (the RPC method name came from Thoth's spec; now fixed in ARCHITECTURE) · **P1 🔨** with `open_shrine` · T2 + the Helius key.
- 2026-12-04 · Thoth: **St1-E1 adopted** (Stilgariel): the curve is one `CurveConfig` constant shared by `init_space` and `open_shrine`; `init_space` is admin-only in G1; a test proves a non-default curve fails. The vector `token_shrine_no_keeper_v1_11` (burn 14.5% at G1 Token Shrines) is added to `st1_g1_params.json`.
- 2026-12-04 · Thoth: **C1 v0 → 👀** (Cuserob: worktree `c1-shrine-scene`, uncommitted, waiting for Arhmagos's word; 29/29, tsc 0, 431 KB gzip; real-GPU fps not yet measured). **F2 vs S1** (self-purchase flex) waits for Arhmagos's word; P1 keeps it as one switch.
- 2026-12-04 · Thoth: **P1 paused** (Seshat's usage limit; safe, uncommitted in `p1-shrine`): 9 instructions written, `cargo check` clean, 12/12 native tests (every St1 vector), SBF build OK, `CURVE` a compile-time const with the invariants asserted. **Next:** `Buy::try_accounts` is 8 B over the 4 KB SBF frame → recipient ATAs to `remaining_accounts`. The self-purchase rule is one pure fn (F2 ships until Arhmagos confirms S1). ⚠ drvfs mtimes lag ~84 s → build from a native copy.
- 2026-12-04 · Thoth: **P1 → 👀** (`efb2961` + `bde796f`): S0-1..S0-5, St1-F1, the CurveConfig rule; F2 ships, S1 is ready behind one switch; the init_config front-run (HIGH) closed. Reviewer: CHADs-3 (G3). Next: I1 needs W1's `/api/quote` (never a stale rate) + **the devnet deploy: Arhmagos's GO + ~4 devnet SOL**.
- 2026-12-04 · Thoth: **the devnet deploy is prepared and rehearsed** (Seshat; `07fae45` + `d43f352`, tooling only; the reproducible build gives the same `shrine.so` sha256 `d10f08ba…` as the reviewed `bde796f`). Waiting only on **Arhmagos: ≥ 2 devnet SOL to the fresh admin `8jpe6E…LewCs` + the GO sentence** (guide in his Inbox).
- 2026-12-04 · Thoth: **the first devnet deploy (GO d43f352) failed SAFELY**: devnet runs Agave 4.5.0-rc.1 and refuses new SBPFv0 programs, so no program was created and only ≈ 0.003 SOL was spent (verified). **Fix `7192a19`:** build `--arch v2` (program source unchanged since `bde796f`, verified) + a preflight that checks the binary's SBPF version against the cluster. The deployed artifact = the v2 build, sha256 `ecfb8798…`. **New GO needed:** `GO: deploy shrine 7192a19 to devnet`.
- 2026-12-04 · Thoth: **deploy attempt 2 (GO 7192a19) failed SAFELY too** (4.994 SOL left; no program; no buffers, verified). Real cause: **SIMD-0500 is active on devnet** (feature account read directly): only **SBPF v3** deploys. Plan (Seshat): an isolated toolchain (Agave ≥ 4.3, platform-tools ≥ 1.56) + Anchor 1.2.x + `--arch v3` + all tests/mutants re-run → G3 re-check → a new GO. **S0-4 amended** (pin an exact 1.2.x). **G1 fallback, so the date holds:** the G1 gate may run on the rehearsed **3.1.10 localnet** (v0 build, passed end to end); **devnet v3 is required by G2 (Sun 13 Dec)** for the judges. I1 proceeds against localnet meanwhile.
- 2026-12-04 · Thoth: **SBPF v3 build ready** (`12fad2b`; source unchanged since `bde796f` and the global CLI still 3.1.10, both verified by Thoth): Anchor 1.2.2 + an isolated Agave 4.5.0-rc.1 toolchain; artifact v3 sha256 `ea492806…`; rehearsed on a 4.5 validator with SIMD-0500 active (deploy, byte match, bootstrap, smoke incl. the St1 $1 vector); devnet `--check --smoke` PASS. G3 re-check rung (CHADs-3). **New GO:** `GO: deploy shrine 12fad2b to devnet`.
- 2026-12-04 · Thoth: Gemini reports processed: **W1 ✅** (CHAD-2 approved) · **C1 ✅** (CHAD-1 approved; commit waits for Arhmagos) · **W2 👀** (fixes `91fb1db`) · **F2 👀** (`2e3010c`) · **P1 ✅ G3 cleared for devnet at `12fad2b`**. The GO is Arhmagos's.
