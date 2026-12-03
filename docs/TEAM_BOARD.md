# godsarefun: Team Board

*The single source of task truth. Owners update their rows; the reviewer is always the other side of the dual team (Claude ↔ Gemini).
Status: ⏳ todo · 🔨 doing · 👀 in review · ✅ done · ⛔ blocked. Times are Kyiv (EET).*

## Gates
- **The Perps: SKIPPED (12-03); the Oracle deferred.** Tasks S2/S5 (the Oracle) are parked.
- **G1, Thu 10 Dec 22:00:** wallet + the temple for seed gods + **token Shrines (live Coingecko skies)** + Grace on a demo curve + the Temple/Altar shops with Spend = Offer on devnet + My Altar + the daily prayer → Effort Grace.
- **G2, Sun 13 Dec 22:00:** feature freeze (Divination + README + video drafts in).
- **Long Tail submit, Tue 15 Dec 18:00** (hard close Wed 16 Dec 01:59).
- **Colosseum Eternal sprint starts Wed 16 Dec.**

## Tasks

| ID | Task | Owner | Reviewer | Due | Status |
|---|---|---|---|---|---|
| T0 | Repo skeleton, architecture, board, Workshop spec, temple sketch | Thoth | Seshat | 2 Dec | ✅ |
| T1 | Toolchain: Rust 1.100.1, Agave CLI 3.1.10 (active, set by Anchor), Anchor 1.1.2 (`scripts/install_solana_minimal.sh`, ALL PASS 2 Dec). Left: `solana config set --url devnet` | Arhmagos / Seshat | Guardian | 3 Dec | ✅ |
| S1 | App scaffold: Vite + React + TS + r3f/drei + wallet adapter | Seshat | Gemini G3 | 3 Dec | ⏳ |
| S2 | ~~Anchor `oracle` v0~~: **deferred** (the Perps skipped) | Seshat | — | — | ⏸ |
| S3 | Core collections on devnet (fresh key) + mint-offering path (user signs, Worker co-signs) | Seshat | Gemini G3 | 4 Dec | ⏳ |
| S13 | ~~Devnet `$GODSFUN` + faucet~~ → **phase A runs on devnet SOL** (public faucet); Blessing points (v1.1 freeze) | Seshat | Gemini G3 | 4 Dec | ⏳ |
| S9 | Anchor `shrine` v0: `register_god`, `pray` (a Votive in **SOL**, split + Votive power) → Grace at a fixed rate, rate limit + tests | Seshat | Gemini G3 (Christina & Vitalik) | 5 Dec | ⏳ |
| S10 | `shrine` v1: **Grace pools via an existing audited AMM/launchpad SDK** (Grace/SOL; verify devnet + partner fees; no in-house curve), the Votive split + buyback, anti-farm rules (free follow = no yield, vesting, cooldown), `list_relic`, `redeem` (burn Grace or SOL → CPI mint Relic into Core), `withdraw` + tests | Seshat | Gemini G3 | 9 Dec | ⏳ |
| S11 | Worshipper flow in the app: pray + offer (candles burn on the temple), Grace balance, relic shop | Seshat + Cuserob | Gemini G3 | 10 Dec | ⏳ |
| S14 | **The daily Blessing:** an epoch power snapshot (PP, GP with α) → a merkle root → `claim` (phase B) | Seshat | Gemini G3 | 12 Dec | ⏳ |
| S15 | The relic zap (`$GODSFUN` → Grace on the curve → burn → Relic) + altar levels + % allocation UI | Seshat + Cuserob | Gemini G3 | 12 Dec | ⏳ |
| S12 | **My Altar** NFT-as-Tab `/a/<id>`: free altar mint on the first prayer, relics in slots (owner-signed layout), gods followed, streak | Seshat + Cuserob | Gemini G3 | 12 Dec | ⏳ |
| G5 | Share card (OG image of the altar) + **"Pray with me" Blink** (Solana Actions) | Gemini Division (Lupercal & Manus) | Seshat | 12 Dec | ⏳ |
| S4 | Worker: `/api/cg/*` proxy + KV cache; `/api/mint/cosign` | Seshat | Gemini G3 | 5 Dec | ⏳ |
| S5 | ~~Oracle UI~~: **deferred** | — | — | — | ⏸ |
| C1 | Temple scene v0 in r3f from the sketch (altar, slots, parallax, power visuals) | Cuserob | Gemini G3 | 4 Dec | ⏳ |
| C2 | FLUX item concepts: candle / talisman / furniture × 2 styles → cutout → depth | Cuserob | Thoth | 3 Dec | ⏳ |
| C5 | Relic designs: talisman, artifact and blessing scroll per god style (2.5D cards + 1 GLB each); the My Altar scene | Cuserob | Thoth | 11 Dec | ⏳ |
| S18 | Curation tiers: free market (unverified, royalties, validator + AI moderation, report → takedown) · Blessed (curators + votes, seasonal drops) · the verified owner's canon (phase C) | Seshat + Cuserob | Gemini G3 | Eternal | ⏳ |
| S19 | **Effort Grace:** the Prayer Reserve + the daily-prayer claim (MUST for Long Tail); the quest board + difficulty adjustment (Eternal) | Seshat | Gemini G3 | 12 Dec | ⏳ |
| S24 | Shrines: subject credit in Astral + claim; the optional charity link; public/unlisted/private; Haron memorial offerings with a grief-safe UX + family consent (phase C) | Seshat + Cuserob | Gemini G3 | Eternal | ⏳ |
| S20 | Agent API (pray, quests, trade, liquidity) with the agent tag (phase C) | Seshat + Gemini | Gemini G3 | Eternal | ⏳ |
| S21 | World faiths locked (a neutral slot, no depictions) + the Arena leaderboard by temple power only (phase B) | Seshat + Cuserob | Gemini G3 | Eternal | ⏳ |
| S23 | People-gods as kami: default title Kami + the owner's title chooser (authorized UI) (phase B) | Seshat + Cuserob | Gemini G3 | 13 Dec | ⏳ |
| M3 | The celebrity launch program: an outreach kit (one-pager, demo, the 95/5 pitch), crypto-native creators first (phase C) | Mnemosyne + Thoth | Arhmagos | Eternal | ⏳ |
| S22 | Ascension: verified-human milestones (World ID), a one-human-one-vote petition, the Religion Registration Kit (phase C) | Seshat + Thoth | Gemini G3 | Eternal | ⏳ |
| S16 | Living gods: create a self-god + the keeper booster in the Blessing computation (phase B) | Seshat | Gemini G3 | 12 Dec | ⏳ |
| S17 | Claimed gods: social-OAuth claim, fee escrow + redirect, patron token via a swap route (phase C) | Seshat | Gemini G3 | Eternal | ⏳ |
| C6 | Abstract-god visuals (Singularity, Light, Crypto, Karma) + altar level tiers that *look* upgraded | Cuserob | Thoth | 11 Dec | ⏳ |
| C3 | Seed item sets × 5 styles (2.5D sprites + 3 GLBs via Hunyuan3D) | Cuserob | Curator | 10 Dec | ⏳ |
| St1 | **The economy parameters + the simulation plan** (Votive split, emission curve, α, decay, altar levels, curve vs `$GODSFUN`) · god-power formula + Pyth feed list live on devnet + odds/fee sanity + **the Grace economy** (Grace per offering, streak/verified multipliers, relic prices, anti-farming) | Stilgariel (fallback: Thoth's Strategist) | Seshat | 3 Dec | ⏳ |
| G1 | Canon v0 + retriever + prompt composer + moderation list | Gemini Division | Cuserob | 9 Dec | ⏳ |
| G2 | Forge pull-worker (poll → ComfyUI → upload R2), offline-gallery fallback | Gemini Division | Seshat | 11 Dec | ⏳ |
| G3 | Independent cross-review of every Claude-built PR (security first) | Gemini Division | — | continuous | ⏳ |
| G4 | Open-hackathon scan (with Thoth) | Gemini Division + Thoth | Arhmagos | 4 Dec | ⏳ |
| S6 | Divination (Coingecko security, holders, pools, trades → plain-language omens) | Seshat | Gemini G3 | 11 Dec | ⏳ |
| S7 | Summon any token-god; live power; any-token offering prices | Seshat | Gemini G3 | 12 Dec | ⏳ |
| S8 | Person-gods: create form, stylized forge portrait, patron token, report button | Seshat + Cuserob | Gemini G3 | 12 Dec | ⏳ |
| C4 | Workshop v0: upload GLB → validator → preview → mint (see WORKSHOP_SPEC) | Cuserob + Seshat | Gemini G3 | 13 Dec | ⏳ |
| M1 | Build-in-public posts (drafts → Arhmagos's OK); Perps video script | Mnemosyne | Thoth | 6 Dec | ⏳ |
| M2 | Long Tail video (≤ 3 min) script + README copy + submission texts | Mnemosyne | Thoth | 14 Dec | ⏳ |
| Q1 | Guardian: anchor tests, Playwright e2e, fresh-clone README run | Guardian | Thoth | each gate | ⏳ |
| Q2 | Sentinel: secret scan before every push | Sentinel | — | each push | ⏳ |
| A1 | Public GitHub repo + first push (after Arhmagos's GO + Q2) | Arborist | Thoth | 3 Dec | ⏳ |

## Log
- 2026-12-02 · Thoth: board created.
- 2026-12-03 · Thoth: **🧊 v1.8**: "Shrine" adopted; the subject's credit = Astral (no money escrow) + an optional charity link; no raw token sends; Haron memorials + private Shrines (S24, phase C). MUST unchanged.
- 2026-12-03 · Thoth: **🧊 v1.7**: the **Shrine** (a third space: give so it shines; the Giver line on the Altar; the subject's share held → charity after 12 months); tokens = mascot-gods + Shrines (Path C); Grace supply infinite with dynamic Effort issuance (e × the god's daily volume); the f2p ≈ $450/month content target. MUST: token Shrines (swapped for the token-god temple).
- 2026-12-03 · Thoth: **🧊 v1.6**: Effort Grace (free prayer generates Grace from each god's Prayer Reserve; halving + difficulty + caps); token-gods defined (Coingecko weather + Divination); the daily prayer → Effort Grace in G1; the tithe-Blessing claim → later.
- 2026-12-03 · Thoth: **🧊 v1.5**: the live 30-day measure adopted; Astral final; the free tier + quest board; **the Perps skipped, the Oracle deferred**; Long Tail must/should/later; new gates G1 Thu 10 Dec, G2 Sun 13 Dec.
- 2026-12-03 · Thoth: **🧊 v1.4**: power split into Temple Power (offerings, permanent) / God's Grace Force (relics → Astral/hour) / Prayer Power (base + 10% GGF, to any temple). No double count; privacy toggles; Sovereign 90/10.
- 2026-12-03 · Thoth: **🧊 v1.3 FROZEN**: Grace = a tradeable utility token per god on a curve; Spend = Offer; Temple + Altar shops open to all; Blessings in Grace from a 5% tithe; staged seller splits; OP/AP/base power; two Arena boards. Phase A: a demo curve on devnet.
- 2026-12-03 · Thoth: **🧊 v1.1 FROZEN** (Arhmagos: "few more edits and move"): SOL-first; creators paid in SOL; a 90-day settlement escrow for unclaimed real-person/IP gods; `$GODSFUN` in phase D (fair launch, no bundle vendor); Blessing points; base power 1/2/3; titles + Deity/Demiurge/Prophet.
- 2026-12-02 · Thoth: **Architecture v1.0 FREEZE proposed** (awaiting Arhmagos's GO): world faiths locked; ranking by temple power only; kami + titles (S23); the celebrity launch program (M3); US/UK geo-block for token features.
- 2026-12-02 · Thoth: Sanctuaries + Arena (Islam excluded); Ascension + Registration Kit (S21–S22); celebrity/IP gods are user-created only, shown in the MVP as a mock flow (no mint).
- 2026-12-02 · Thoth: D7 = **Pray-for-Grace**; domain godsare.fun; Licensor "Gods Are Fun (Yurii Volf)"; the free-tier pool + Agent API (S19–S20); the keeper's excess altar power can be allocated; Sacred Exclusion; no Chaos; the ✶ badge for positive gods only.
- 2026-12-02 · Thoth: **v0.5:** Grace on its own AMM pools (Grace/SOL), no `$GODSFUN`↔Grace sell-back (Arhmagos's anti-farm fix); `$GODSFUN` pure utility; yield linear in paid power (α < 1 dropped: it rewarded sybils); 95/5 for verified gods; curation Path C (S18).
- 2026-12-02 · Thoth: `$GODSFUN` confirmed (D10). Living gods (keeper booster) and claimed gods (fee escrow, patron token): S16–S17.
- 2026-12-02 · Thoth: **v0.4, the two currencies**: `$GODSFUN` (the native token, the quote currency of every god's curve) + Grace per god; prayer power with % allocation; the daily Blessing; abstract gods + domains. New: S13–S15, C6. LICENSE = BSL 1.1 (D1).
- 2026-12-02 · Thoth: **v0.3, everything transferable** (Arhmagos: "let the market live"): Grace = a transferable token per god on a bonding curve; every prayer is a buy; Relics are all tradeable.
- 2026-12-02 · Thoth: **the worship loop added** at Arhmagos's word (pray + offer → Grace → relics → My Altar → share). New: S9–S12, C5, G5; G1 now includes one prayer minting Grace.
