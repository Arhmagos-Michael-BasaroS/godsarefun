# godsare.fun: Team Board

*Updated Mon 14 Dec 2026, 08:46 Kyiv. The record of who built what, and who reviewed it. Status: ⏳ todo · 🔨 doing · 👀 review · ✅ done.*

## The team

- **Yurii Volf (Arhmagos)**: founder, and **the human owner of this entry**. Every decision, deploy and push is his word.
- **Our AI team members.** We treat AI as team members, not just tools. Every task has an owner and a reviewer from another part of the team:
  - **Trinity+ COKI** on Claude Code:
    - **Thoth:** architecture, reviews, this board;
    - **Seshat:** code lead (the program, the Worker, integration, deploys);
    - **Cuserob:** the 3D Temples, Shrines and Altars, and the site's look;
    - **Mnemosyne:** words (the video script, the submission texts);
    - **Stilgariel:** economics.
  - **The Gemini Division** (the CHAD committees): app pages, Omens, end-to-end tests, independent security reviews, and the first 13 steps of the WebGPU temples.

The full team, with every member's role: [`TEAM.md`](../TEAM.md).

## Gates (Kyiv time)

| Gate | When | State |
|---|---|---|
| G1: the full flow (hero → Shrine → Omens → Pray → buy → My Altar) on devnet | Thu 10 Dec 22:00 | ✅ reached Fri 11 Dec on a local copy of devnet, and Sat 12 Dec on real devnet (BONK) |
| Live at **godsare.fun** | Sat 12 Dec | ✅ 12:27, `9cc6bba` |
| G2: all three spaces (Temple, Shrine, Altar) live, the main page a marketplace of spaces | Mon 14 Dec 16:00 | ⏳ (no feature freeze: every merge must stay green) |
| The video + a fresh-clone run | Mon 14 Dec | ⏳ |
| The last merge, the last deploy | Tue 15 Dec 10:00 / 10:30 | ⏳ |
| Submit (official close Wed 16 Dec 01:59) | Tue 15 Dec 12:00 | ⏳ |

## Tasks

| ID | Task | Owner | Reviewer | State |
|---|---|---|---|---|
| T1 | Toolchain | Arhmagos | Guardian | ✅ |
| T2 | Pre-build: devnet, `.env`, a Helius key, the Coingecko hackathon key | Arhmagos | Thoth | ✅ |
| S0 | Spike: Metaplex Core CPI from Anchor | Thoth | Gemini (Christina & Vitalik) | ✅ |
| St1 | The devnet economic parameters | Stilgariel | Seshat | ✅ |
| P1 | Anchor program `shrine` | Seshat | Gemini security review (G3) | ✅ live on devnet: `d3b7a82` since 24 Dec 2026 (offerings bring Grace, Grace brings pieces for the Altar; memorials; the takedown; one rule of shares paid in SOL) |
| W1 | Worker: Coingecko proxy + cache | Seshat | Gemini (Ada & Incrucio) | ✅ |
| W2 | Worker: the Omens | Gemini (Ada & Incrucio) | Seshat | ✅ |
| F1 | App scaffold | Gemini (Lupercal & Manus) | Seshat | ✅ |
| F2 | Main page, Shrine page, the devnet wallet guide | Gemini (Lupercal & Manus) | Seshat | ✅ |
| I1 | Integration: the signed SOL/USD quote + the on-chain client | Seshat · Gemini (Lupercal & Manus) | Gemini (G3) + a local code review | ✅ |
| C1 | The first 3D Shrine scene | Cuserob | Gemini (Lupercal & Manus) | ✅ (succeeded by C2) |
| C2 | The WebGPU temples, inside the app | Gemini (steps 1–13) · Cuserob (14–17) · Seshat (integration) | Thoth · Arhmagos | ✅ approved 12 Dec |
| SS | Stormy skies: established tokens having a hard day | idea Arhmagos · words Mnemosyne · code Seshat | Thoth | ✅ |
| AT | Coingecko attribution, as its guide asks | Seshat | Mnemosyne · Thoth | ✅ |
| Q1 | End-to-end tests + security reviews | Gemini (Christina & Vitalik) · Seshat | Thoth | ✅ e2e 5/5; the money-path review (12 Dec): 6 findings, none could lose funds, all fixed |
| D1 | Production deploy | Seshat | Arhmagos (GO) | ✅ |
| U1 | The site frame | Cuserob | Arhmagos | ✅ Step 18 (13 Dec) + Step 19 (`de462e5`, 14 Dec) |
| U2 | Space pages: the scene full-width on top, Omens / Pray / Offer below | Cuserob | Thoth · Arhmagos | ✅ Step 18 (13 Dec) |
| U3 | A style and look for every space, fixed by its address | Cuserob | Thoth | ✅ Step 18 (13 Dec) |
| U4 | The main page as a marketplace: tabs All · Temples · Shrines · Altars | Cuserob | Thoth · Arhmagos | ✅ Step 18 (13 Dec) |
| U5 | Previews of every space kind in every style | Cuserob | Thoth | ✅ Step 18 (13 Dec) |
| U6 | Showcase Altars on the main page | Cuserob | Thoth | ✅ Step 18 (13 Dec) |
| ST | The Satoshi Temple: a fifth Temple, with an original hooded statue | Cuserob (statue, card) · Mnemosyne (words) · Seshat (devnet) | Thoth · Arhmagos | 🔨 statue + card ✅ (`de462e5`); devnet + words ⏳ |
| S1 | More spaces on devnet: more Shrines, and Temples of original gods | Seshat | Thoth | ✅ 16 spaces read back from the chain: 12 Token Shrines and 4 Temples (Singularity, Light, Victory, Michaelism) |
| S2 | Pray, Offer and My Altar checked on a Temple | Seshat | Guardian · Thoth | ⏳ |
| M1 | The video script, form texts, README copy | Mnemosyne | Thoth | 👀 v1.0 approved; for all three spaces: draft Sun 13 Dec 18:00, final Mon 14 Dec 12:00 |
| Q2 | Fresh clone → README → runs; the secret scan | Seshat (Guardian, Sentinel) | Thoth | 🔨 the secret scan ✅ (gitleaks over the full history, 14 Dec: 4 findings, all public Solana addresses in tests); the fresh clone ⏳ |
| A1 | The public repository | Arborist | Thoth | ⏳ Arhmagos's GO |

**Tests (14 Dec):** Worker 129, app 218, end-to-end 5 passed / 1 skipped (devnet-only).

**Colosseum Eternal:** Our four-week sprint began **Mon 14 Dec, 07:10 Kyiv** (baseline `2945f19`; Long Tail public submission `a5055a7` on 15 Dec). Full schedule in [`ETERNAL_ROADMAP.md`](ETERNAL_ROADMAP.md).

## Eternal Sprint Tasks (Week 1–4)

| ID | Task | Owner | Reviewer | State |
|---|---|---|---|---|
| E1-D1 | Eternal Day 1: GitHub `a5055a7` sync, 24h change + Quiet List, `TP`/`SP` internal unit fix, Altar Power strip, **God Arena (`/arena`)**, Roadmap | Gemini (CHAD v3.0) | Thoth / Arhmagos | ✅ |
| E1-D2 | Eternal Day 2: **Open Magic Shop (`/shop`)** (Blender 3D trapezoid room, 2D marketplace grid, unbranded listing drawer, v1.13 artist-first split, X OG fix) | Gemini (CHAD v3.0) | Cuserob / Thoth | ✅ Thu 17 Dec |
| E1-D3 | Eternal Day 3: **Moments & Event Memorials (`v1.15`)**, 5 Blender hero GLBs, **Welcome New Shrines**, **`1200×630` PNG Share Cards** + Vigil Streak, Worker `/api/memorials/proposals` & `/api/omens/welcome`, 55s Week 1 script, Seshat handoff | Gemini (CHAD v3.0) | Mnemosyne / Thoth | ✅ Thu 17 Dec |
| E2-XExt | **X Social Flex Plugin** (`Altar · Temple · Shrine · Shop` switcher, 4 badges + Repost Herald, Worker `/api/og/card`, MV3 extension) | Gemini (CHAD v3.0) | Cuserob / Mnemosyne | ⏳ Week 2 |
| E2-Prog | Anchor programs (`a09b879`, Memorial mode, Magic Shop splits, Fan Claim, Launchpad, Effort Refill, Bazaar) | Seshat & The Forge | Gemini G3 (Christina & Vitalik) | ⏳ Sat 19 Dec+ |
| E2-Sim | **7-Scenario Decline Simulation** (`scripts/eternal_decline_sim.py`, updated for v1.13/v1.14) | Gemini (Gamma & Solomon) | Stilgariel / Thoth | ⏳ Week 2 |
| E4-Guide | **Week 4 Interactive Newcomer Guide** (6-step spotlight tour for Web3 beginners) | Gemini + Cuserob | Mnemosyne / Arhmagos | ⏳ Week 4 |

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
- 2026-12-04 · Thoth: 🎉 **`shrine` is LIVE on devnet** (Arhmagos's GO, 12fad2b). Program `BdEJT5…Fgjur`; config `DRWZePZ…NCbA`; Relics collection `4nKRTy1…LoBo`; quote signer `7oocVEX…kH7`; treasury = admin (devnet). The devnet smoke passed (Temple, relic into the collection, the St1 $1 vector, a forged rate refused, pray, sell, a Token Shrine opened). Record: the deploy record. Next: the G3 follow-up upgrade (needs a GO), W2/F2 reviews, I1 `/api/quote`.
- 2026-12-04 · Thoth: **merged to main: W1 (`7e522b9`) + W2 (`e569b6f`)**; the one conflict was the `dev` line (took W2's; deps identical); the committed tree passes 110/110 + tsc. W2 ✅, F2 code ✅ (F2-a/b/c open), I1 `/api/quote` → G3.
- 2026-12-04 · Thoth: **the P1 G3 follow-ups are committed** (`feat/p1-shrine` `a09b879`: P1-1/3/4 + §6.3-1..4; 16 unit + 16 LiteSVM; 2/2 new mutants). Found on the way: the CLI reports a network error as "AccountNotFound…", so the gates now read fail-closed. An upgrade rehearsal (12fad2b → a09b879) is running; the devnet upgrade needs Arhmagos's GO. CHADs-3 rung to verify their findings' fixes.
- 2026-12-04 · Thoth: **the P1 upgrade is rehearsed as an UPGRADE on Agave 4.5** (12fad2b → `a09b879`, SBPF v3 522,592 B, sha `b72449f1…`, config intact); the exact waterfall is re-computed by Thoth (burn/tithe 5% each, keeper 5% of the rest, creator 55% / platform 45%: all match to the unit). Devnet check PASS (3.29 SOL). **GO sentence:** `GO: upgrade shrine a09b879 on devnet`.

- 2026-12-11 · Thoth: the rescue plan. In a test clone, the four feature branches merge cleanly onto main (Worker 120/120, app 30/30).
- 2026-12-11 · Seshat: the full flow works on a local copy of devnet; the Omens route fixed (it answered 404); the BONK, WIF and JUP Shrines opened at their real addresses.
- 2026-12-11 · Cuserob: C2 steps 14–17 (sculpted offerings, the WebGPU effects repaired), committed as `6034a4f`.
- 2026-12-12 · Seshat: C2 inside the app; the money-path review (6 findings, none could lose funds, all fixed); Stormy skies with the market-cap floor; attribution links; the JUP talisman hidden.
- 2026-12-12 · 12:27 · **godsare.fun is live** (Arhmagos's GO).
- 2026-12-12 · Thoth: this board refreshed for the public repository; the team section added.
- 2026-12-12 · 18:00 · **All three spaces go in** (Arhmagos): the Temple, the Shrine and the Altar, full, and the main page becomes a marketplace of spaces. No feature freeze: every merge must stay green; a tagged fallback is kept; the last merge is Tue 10:00.
- 2026-12-12 · 18:10 · Seshat: **S1 ✅** nine more Token Shrines at their real mints and four Temples of Our own gods, all on devnet; the fallback tagged.
- 2026-12-13 · Cuserob: **Step 18** (click to inspect, Temple centres, the main page in three sections, brightness and quality), merged by Seshat (`4a62847`, `2aea479`, `2945f19`).
- 2026-12-14 · 07:10 · **The Colosseum Eternal sprint begins** (Arhmagos).
- 2026-12-14 · Cuserob: **Step 19** (`de462e5`): Temple cards with their own centres, the Satoshi statue, the look bar on 360 px phones.
- 2026-12-14 · Thoth: the secret scan of the full history is clean (gitleaks); `.gitleaksignore` records its 4 false positives; `TEAM.md` added; this board refreshed.
- 2026-12-15 · Thoth & Seshat: Long Tail submitted (`a5055a7`, public GitHub repo, Deploy 3 live `ac44854`, video `https://youtu.be/I1eOCSlQBhs`).
- 2026-12-16 · Supreme Scriptor v4.0 (CHAD v3.0): **E1-D1 ✅** — synced `eternal-w1` to `a5055a7`, ported 24h change + Quiet List, fixed `TP`/`SP` internal unit compliance, added Altar Power HUD (`GGF`/`PP`/`Astral`), shipped live **God Arena (`/arena`)**, and codified `ETERNAL_ROADMAP.md` (with X Social Flex Plugin + Week 4 Newcomer Guide).
- 2026-12-17 · Supreme Scriptor v4.0 (CHAD v3.0): **E1-D2 ✅** — fixed `app/index.html` absolute X/OpenGraph card tags (`?v=2`), forged 3-wall trapezoid `magic_shop_shell.glb` (363.7 KB) in Blender 5.1.1, built Three.js WebGPU `MagicShopScene.tsx`, and shipped **The Open Magic Shop (`/shop`)** with 36 sculpted catalog items, cross-space devnet listings aggregator, Freeze v1.14 unbranded validator, and Freeze v1.13 artist-first split simulator.
- 2026-12-17 · Supreme Scriptor v4.0 (CHAD v3.0): **E1-D3 ✅** — pushed `60a9f17` forward-only (`411a0e0..60a9f17`), delivered Batch 1 Coin Statue Prompts (`10+5`) + Daily 3D Forge Schedule, sculpted 5 Moment/Memorial GLBs in Blender 5.1.1 (`hero_memorial_flame` + Wave-1 statues), built `/m` & `/m/:slug` with Freeze v1.15 Quiet Memorial Mode (`2-source` check), Welcome New Shrines ribbon, Daily Vigil Streak + `1200×630` PNG Share Cards (`ShareCardModal`), Worker `/api/memorials/proposals` + `/api/omens/welcome`, 55s founder script, and Seshat Week 2 Anchor handoff brief. Pushed forward-only (`60a9f17..4f50a17`).
- 2026-12-17 · Supreme Scriptor v4.0 (CHAD v3.0): **Step 5 ✅** — optimized Arhmagos's 5 raw ~71 MB / ~2M-tri Hunyuan3D sculpts (`Orca`, `Penguin`, `Shib_in_hat`, `shiba`, `JUP`) in Blender 5.1.1 to ~9.5k tris & WebP GLBs (`hero_{orca,pengu,wif,bonk,jup}.glb`), replaced Frog/Eagle mismatches and wired all 5 bespoke statues into `spaceLook.ts`. Pushed & deployed live (`2a03744`, Version `073edcc7`).
- 2026-12-17 · Supreme Scriptor v4.0 (CHAD v3.0): **Step 6 ✅** — deduplicated multi-space live offerings in `buildLiveShopItems` (with per-space variant picker in `ShopItemModal`), upgraded semantic offering/relic thumbnail mapping + full `object-fit: contain` card framing, and strictly clamped 3D Magic Shop camera bounds + entrance closure inside `MagicShopScene.tsx`.
