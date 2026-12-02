# godsarefun: Team Board

*The single source of task truth. Owners update their rows; the reviewer is always the other side of the dual team (Claude ↔ Gemini).
Status: ⏳ todo · 🔨 doing · 👀 in review · ✅ done · ⛔ blocked. Times are Kyiv (EET).*

## Gates
- **G1, Sat 5 Dec 22:00:** `oracle` on devnet + the temple renders + one prophecy round-trip (create → prophesy → resolve → claim). Fail → the Perps entry shrinks to what works.
- **Perps submit, Mon 7 Dec 22:00** (hard close Tue 8 Dec 23:00).
- **G2, Sun 13 Dec 22:00:** feature freeze for Long Tail.
- **Long Tail submit, Tue 15 Dec 18:00** (hard close Wed 16 Dec 01:59).
- **Colosseum Eternal sprint starts Wed 16 Dec.**

## Tasks

| ID | Task | Owner | Reviewer | Due | Status |
|---|---|---|---|---|---|
| T0 | Repo skeleton, architecture, board, Workshop spec, temple sketch | Thoth | Seshat | 2 Dec | ✅ |
| T1 | Toolchain: Rust, Agave CLI, Anchor 1.1.2 (`scripts/install_solana_minimal.sh`) | Arhmagos / Seshat | Guardian | 3 Dec | ⏳ |
| S1 | App scaffold: Vite + React + TS + r3f/drei + wallet adapter | Seshat | Gemini G3 | 3 Dec | ⏳ |
| S2 | Anchor `oracle` v0 + tests (all edge cases in ARCHITECTURE §3) | Seshat | Gemini G3 | 4 Dec | ⏳ |
| S3 | Core collections on devnet (fresh key) + mint-offering path (user signs, Worker co-signs) | Seshat | Gemini G3 | 4 Dec | ⏳ |
| S4 | Worker: `/api/cg/*` proxy + KV cache; `/api/mint/cosign` | Seshat | Gemini G3 | 5 Dec | ⏳ |
| S5 | Oracle UI at the altar; devnet deploy; e2e round-trip | Seshat + Cuserob | Guardian | 5 Dec | ⏳ |
| C1 | Temple scene v0 in r3f from the sketch (altar, slots, parallax, power visuals) | Cuserob | Gemini G3 | 4 Dec | ⏳ |
| C2 | FLUX item concepts: candle / talisman / furniture × 2 styles → cutout → depth | Cuserob | Thoth | 3 Dec | ⏳ |
| C3 | Seed item sets × 5 styles (2.5D sprites + 3 GLBs via Hunyuan3D) | Cuserob | Curator | 10 Dec | ⏳ |
| St1 | God-power formula + Pyth feed list live on devnet + odds/fee sanity | Stilgariel (fallback: Thoth's Strategist) | Seshat | 3 Dec | ⏳ |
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
