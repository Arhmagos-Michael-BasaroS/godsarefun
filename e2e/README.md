# Q1 Playwright E2E Suite & Devnet Test Plan (`godsare.fun`)

**Owners:** Christina & Vitalik (`CHADs-3`, Committee 8) + Guardian (`COKI`)  
**Target Gate:** **G1 — Thu 10 Dec 22:00 Kyiv**  
**Scope:** Freeze v1.10 MUST user flow + Freeze §1/§10 regulatory copy & devnet cluster hygiene.

---

## 1. Quick Start (Own Chromium, Zero Browser Download)

The local workstation already caches Playwright Chromium (`~/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome`). `playwright.config.ts` auto-detects that binary and enables SwiftShader WebGL flags so `@react-three/fiber` scenes run headless.

```bash
cd e2e
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install
npm run typecheck
npm run test:list

# In another terminal, start the Vite app (plus Worker on :8787 for devnet mode)
# cd ../app && npm run dev

# Fast deterministic mock run (F1/F2 UI + network/copy guards)
npm run test:mock

# Full devnet run once W1, W2, P1, F2, and I1 are live
E2E_MODE=devnet npm run test:devnet
```

Override browser binary path if running in CI or another host:
```bash
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/path/to/chrome npm run test:mock
```

---

## 2. Covered G1 MUST Flow & Invariants

| Spec | Assertions |
|---|---|
| `tests/g1-must-journey.spec.ts` | Browse-first Hero (`/`) without wallet gate · `DEVNET ONLY` badge · paste CA validation & navigation to `/s/:mint` · 3 plain-English Omen cards (`authorities`, `holders`, `market_health`) · `"Data by Coingecko API"` badge · 4 primary public pillars (`Omens`, `Pray`, `Offer / Relics`, `My Altar`) · Pray vigil lantern + devnet wallet modal + faucet link · Unified Shop `Keep` vs `Offer / Gift` disposition · `"Temple mechanics ?"` drawer open/Escape · `/a/:wallet` My Altar preview · gated F2/I1 live API verification |
| `tests/copy-compliance-dom.spec.ts` | Rendered `document.body.innerText` sweep across `/`, `/s/:mint`, `/a/demo`, and open `"Temple mechanics ?"` drawer asserting **zero** Freeze v1.10 forbidden words · network guard asserting **zero** `mainnet-beta` RPC calls, **zero** direct browser calls to `coingecko.com`, and **zero** leaked key patterns |

---

## 3. Recommended `data-testid` Contract for `F2` & `I1`

Current specs work cleanly against F1's accessible roles/IDs (`#token-mint-input`, `#prayer-note-input`, `[role="tab"]`, `[role="dialog"]`, `.omen-card`, `.shrine-stage`). As `CHAD-1` (`F2`/`I1`) and `Cuserob` (`C1`) wire live state, adding these optional `data-testid` attributes stabilizes devnet integration checks:

| Component | Recommended `data-testid` | Purpose |
|---|---|---|
| Wallet Modal | `wallet-modal`, `wallet-devnet-badge`, `wallet-faucet-btn` | Verify devnet network switch & 1-click faucet helper |
| Prayer Action | `pray-submit-btn`, `pray-daily-cap-banner`, `effort-grace-balance`, `astral-balance` | Verify on-chain `pray`, Effort increment, and UTC daily cap error |
| Unified Shop | `disposition-keep`, `disposition-gift`, `buy-item-<id>`, `sol-usd-quote-badge` | Verify USD→SOL conversion + SOL-zap `buy` transaction |
| Omen Cards | `omen-card-authorities`, `omen-card-holders`, `omen-card-market_health` | Direct assertion on hybrid Divination severities |
| Altar Relics | `altar-relic-list`, `altar-relic-card` | Verify real Core NFTs indexed on `/a/:wallet` |

---

## 4. Guardian + Sentinel Pre-Gate Checklist (Thu 10 Dec)

1. `node ../scripts/copy-lint.mjs --strict` exits **0** with **0 errors, 0 warnings**.
2. `bash ../scripts/secret-scan.sh` outputs **PASS - 0 findings**.
3. `npm run typecheck` inside `e2e/` exits **0**.
4. `E2E_MODE=devnet npm run test:devnet` passes against live `app` + `worker` + devnet `shrine` program with zero `mainnet-beta` or secret-leak violations.
