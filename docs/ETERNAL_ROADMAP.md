# godsare.fun — Colosseum Eternal 4-Week Roadmap

**Sprint Window:** Mon `2026-12-14 07:10` → Mon `2027-01-11 07:10` Kyiv  
**Weekly Update 1:** Opens Sat `2026-12-19 07:10` Kyiv (1-minute founder video)  
**Canonical Baseline:** Public `main @ a5055a7` (`github.com/Arhmagos-Michael-BasaroS/godsarefun`)  
**Git History Policy:** Strictly forward-only from `a5055a7` (`docs/HISTORY_RULE.md`, `.githooks/pre-push`).

---

## What holds today (Thoth, Thu 24 Dec 2026)

Where this section and anything below disagree, this section is right.

1. **One rule of shares, live since 23 Dec:** of every $100, $47.50 goes to the artist, $47.50 to the keeper of the space and $5 to Us, paid in SOL inside the purchase. It replaces the artist-first split and its bands.
2. **No launchpad, no curve and no pool.** The launchpad, the Effort Reserve Refill, the Blessing Claim and the Bazaar named below aren't built, and they aren't part of this sprint.
3. **Grace is a number in the visitor's record:** (US cents offered + prayers) × 100, minus what was spent on pieces for the Altar. It can't be sent or sold. This is a test, and the rules may still change.
4. **Memorials:** a sale is final. The payment waits until the later of 3 days after the sale and 7 days after the opening; if We close a memorial first, its buyers can take back what still waits. The 14-day refund below doesn't hold any more. The giver receives a keepsake NFT.
5. **The newcomer guide** is the page `/guide`: eight chapters, two guided walks and five short films.

## Changes to this plan (Thoth, Sat 19 Dec 2026)

Where this section and the text below it disagree, this section is right (except for the points above).

1. **Memorials take paid candles and incense** besides one free candle a day. Still no coin, no curve, no ranking, and nothing else is listed there. Each payment can be refunded for 14 days. On-chain, a Memorial is its own account type, not a third `SpaceKind`.
2. **The Magic Shop is rebuilt:** one turning item in the middle, panels at the sides and the bottom. It replaces the three-wall room.
3. **Statues Day B and Day C** are done together on 19 Dec: Ray, Pyth, Jito, Render, Helium, the four Moments and the Memorial Flame.
4. **Program work goes in strict order:** the hardening upgrade, Memorials, the artist-first split, fan spaces, claims. Each change that moves money gets a one-page design first. If time runs short, claims move to week 3.
5. **The launchpad waits until after the sprint,** unless weeks 2 and 3 finish early.
6. **No invented numbers.** Counts, notes, sources and sales shown on the site are real, or they aren't shown.

---

## Dual-Team Architecture Split

| Division | Scope & Ownership | Schedule |
|---|---|---|
| **Gemini Division (CHAD v3.0)** | Marketplace UI (`/arena`, `/shop`, `/m/:slug`, `/social`, `/create`), Blender 5.1 WebGPU rooms & Moment hero GLBs, Worker routes (`/api/memorials/proposals`, `/api/omens/welcome`, `/api/actions/*`, `/api/og/card`), **X Social Flex Plugin**, **7-Scenario Decline Simulation**, Solana Blinks, **Interactive Newcomer Guide**, independent G3 program security audits, E2E suites. | Active Wed `2026-12-16` through Mon `2027-01-11` (**never modifies `programs/shrine/` Rust code**) |
| **Seshat-dono & The Forge (COKI)** | All `programs/shrine/` Rust/Anchor smart-contract changes: `a09b879` hardening deploy, `SpaceKind::Memorial`, Open Magic Shop & artist-first split (`v1.13–v1.14`), `open_fan_space` + `claim_space`, audited Launchpad + Effort Reserve Refill, Blessing Claim, P2P Bazaar escrow. | Starting Sat `2026-12-19` after COKI quota reset |
| **Thoth · Cuserob · Mnemosyne · Stilgariel (COKI)** | Architecture reviews, visual scene polish, copy compliance, Economy simulation verification, Pitch Deck, Weekly Progress Videos 1–3 & Final Submit pack. | Starting Sat `2026-12-19` |

---

## Signature Eternal Features (Founder Additions — Step 2, 2026-12-16)

### 1. X Social Flex Plugin & Portfolio Switcher
Bring your Altar, Temples, Shrines, and Magic Shop portfolio directly into the **X (Twitter)** feed experience (inspired by mobile social trading cards, reimagined cleanly for spiritual-culture devotion and non-monetary flex):

- **4-Space Portfolio Switcher:** Instant toggle across:
  1. `Altar` — Equipped Metaplex Core relics, `GGF`, `Prayer Power (PP)`, and `Astral/hr` tier
  2. `Temple` — Managed Temples, live `TP`, active devotion offerings, keeper status
  3. `Shrine` — Followed / stewarded Token Shrines, live `SP`, vigil lanterns lit, sky mood
  4. `Magic Shop` — Published unbranded marketplace creations & Crafter Intention card
- **4 Core Role/Ownership Badges + Claimed Status + Repost Herald Badge:**
  1. **Temple Keeper** badge (earned when stewarding a Temple)
  2. **Shrine Keeper** badge (earned when launching/stewarding a Shrine)
  3. **Magic Shop Owner** badge (earned by active unbranded marketplace crafters)
  4. **Altar Owner** badge (earned by Devnet/Mainnet Core NFT holders + `Claimed Official` verification seal for claimed Temples/Altars)
  5. **Repost Herald** *(additional badge)* — unlocked when sharing/reposting another creator's Temple, Shrine, or Event Memorial with attribution
- **3-Layer Rollout:**
  - **Layer 1 (Day 3 · Fri Dec 18 / Early Week 2):** In-app **X Flex Plugin Sandbox (`/social`)** + client-side `1200×630` PNG **"Pray with Me" Share Cards** + `?ref=` attribution.
  - **Layer 2 (Week 2 · Dec 19–22):** Worker dynamic OpenGraph / Twitter Card renderer (`GET /api/og/card`) so any shared link renders rich native X cards on mobile & desktop without installing anything.
  - **Layer 3 (Week 2–3 · Dec 22–28):** Installable **Manifest V3 Browser Extension (`extension/`)** injecting a sleek godsare.fun badge + expandable 4-tab Portfolio Drawer natively onto `x.com` / `twitter.com` profiles & posts.

### 2. Week 4 Interactive Newcomer Guide
Designed in Week 4 so any first-time visitor with zero Solana experience can complete their first ritual in under 3 minutes:
- Spotlight guided tour across 6 interactive steps:
  1. **Read the 3 Omens** (no wallet required)
  2. **Inspect a 3D WebGPU Temple** (change render look & lighting)
  3. **One-Click Devnet Wallet & Faucet Setup**
  4. **Light Your First Daily Prayer Lantern**
  5. **Place an offering, then choose a piece for Your Altar**
  6. **Generate Your X Social Flex Card**

---

## Week-by-Week Execution Schedule

### Week 1 · Foundation, Marketplace UI & Daily Shipping (`Dec 14 – Dec 19`)
- **Day 1 (`Wed Dec 16`) — Shipped:**
  - Clean GitHub worktree (`eternal-w1`) synced strictly forward from `a5055a7`.
  - Ported Cuserob's verified **24h change & self-explaining `±5%` sky pill**.
  - Added Freeze v1.15 Guard #4 **Quiet List (`QUIET_TOKENS`)** hiding `$Punch` from speculative Token Shrine rows.
  - Fixed Freeze v1.14 compliance bug: `Temple Power (TP)` & `Shrine Shine (SP)` render as pure internal integer units (never `$`).
  - Added **Altar Power HUD** (`GGF`, `Prayer Power`, `Astral Tier`) on `My Altar`.
  - Shipped **Live God Arena (`/arena`)** reading all 17 devnet spaces via batched RPC (`Power Board` + `Followers & Lanterns Board`).
- **Day 2 (`Thu Dec 17`) — Shipped (`60a9f17`):**
  - **Open Magic Shop (`/shop`)**: Blender 5.1 **3D Trapezoid Magic Shop (`magic_shop_shell.glb`)** with click-to-filter walls (Offerings / Relics / Decor), 2D Magic Eden-style marketplace grid aggregating 36 sculpted GLB works (`15` Offerings, `3` Relics, `18` Decor Props) + live devnet `list_item` aggregator, **Unbranded Listing Drawer** (`v1.14` guard + live **v1.13 artist-first split calculator** + Crafter Intention card), and X OpenGraph preview URL fix (`app/index.html`).
- **Day 3 (`Fri Dec 18`) — Active:**
  - **Moments & Event Memorials (`v1.15`)**: 4 original sculpted Wave-1 statues (**Nihilist Penguin, Tariffed Penguins, Moo Deng, Pesto**) + universal **Memorial Flame** (`hero_memorial_flame.glb`), `/m/:slug` route with **Quiet Memorial Mode** (zero Grace/curve/rank/flex, 2-source verification guard), Worker `GET /api/memorials/proposals` & `GET /api/omens/welcome` (**"Welcome New Shrines"**), **`1200×630` PNG Share Cards** + Streak/Embers tracker, and **55s Weekly Update 1 Script + Seshat Program Contract Handoff Brief**.

### Week 2 · Programs, Sim & X Flex Plugin (`Sat Dec 19 – Sun Dec 27`)
- **Seshat:** Deploy `a09b879`; implement `SpaceKind::Memorial`, Open Magic Shop artist-first on-chain split (`v1.13–v1.14`), `open_fan_space` + `claim_space`.
- **CHAD:** Implement & pass **7-Scenario Decline Simulation** (`scripts/eternal_decline_sim.py`); ship **X Social Flex Plugin** (In-App Sandbox `/social`, Worker `/api/og/card`, Chrome MV3 Extension `extension/`); Fan Club UI (`/create` + Owner Control Panel); **CoinGecko Post-Dec-31 Worker Resilience** (KV SWR + Demo fallback).

### Week 3 · Solana Blinks, Launchpad, Bazaar & Audit (`Mon Dec 28 – Sun Jan 3`)
- **Seshat:** Audited launchpad integration (Meteora DBC / Raydium LaunchLab) + Effort Reserve Refill + Blessing Claim + P2P Bazaar escrow.
- **CHAD:** **Solana Actions / Blinks (`/api/actions/*`)** inside X posts, **P2P Bazaar tab** (`/shop?tab=bazaar`), Astral-Key Reliquary UI, Independent **CHAD G3 Security Audit** of new Anchor instructions + full Playwright E2E expansion. *(Optional UE 5.9 WebGPU showcase gate only if core completes ahead of schedule.)*

### Week 4 · Newcomer Guide, Mainnet Decision Gate & Final Submit (`Mon Jan 4 – Mon Jan 11 07:10`)
- **Interactive Newcomer Guide** spotlight tour live on `godsare.fun`.
- **Mainnet Beta Decision Gate:** Launch Mainnet Beta on Arhmagos GO if 7-scenario sim PASS + G3 audit PASS + fresh multisig custody + counsel flags pass; otherwise open Devnet Beta with real users & Blinks traction.
- Final Pitch Video (2–3 min), Technical Demo (≤ 3 min), Pitch Deck, fresh-clone Q2 & full `gitleaks` check, and Colosseum Eternal Final Submission (`Mon Jan 11 07:10 Kyiv`).

---

## Daily 3D Asset Forge Schedule (Arhmagos Hi3D / Hunyuan · `5–10` Models / Day)

| Cadence | Target Batch | Exact Files (`app/public/models/...`) | Purpose |
|---|---|---|---|
| **Day A** *(5 models — Done Dec 17)* | Urgent Token Shrine Mismatches + Heroes | `heroes/hero_orca.glb`, `heroes/hero_pengu.glb`, `heroes/hero_wif.glb`, `heroes/hero_bonk.glb`, `heroes/hero_jup.glb` | Fixed Frog-for-Orca & Eagle-for-Pengu mismatches + wired `$WIF`, `$BONK`, `$JUP` bespoke Hunyuan3D statues cleanly in `spaceLook.ts` |
| **Day B** *(5 models)* | DeFi / Infrastructure Token Shrines | `heroes/hero_ray.glb`, `heroes/hero_pyth.glb`, `heroes/hero_jto.glb`, `heroes/hero_render.glb`, `heroes/hero_hnt.glb` | Bespoke sculpted centerpieces for all 12 showcase devnet Token Shrines |
| **Day C** *(5 models)* | Wave-1 Moments & Memorial Hi-Res Upgrades | `heroes/hero_moment_{nihilist_penguin,tariff_penguins,moo_deng,pesto}.glb`, `heroes/hero_memorial_flame.glb` | Swap procedural Blender placeholders onto Hi3D sculpted editions |
| **Day D** *(6–8 models)* | Open Magic Shop Unbranded Offerings | `offerings/offer_*.glb` *(amber chalices, jade lamps, tea vessels, carved bells)* | Expand Left Offerings Wall inventory on `/shop` |
| **Day E** *(6–8 models)* | Unbranded Talismans & Sanctuary Decor | `artifacts/artifact_*.glb`, `props/prop_*.glb` *(lanterns, pedestals, orbital halos)* | Expand Center Vault & Right Gallery on `/shop` + Altar customization |
