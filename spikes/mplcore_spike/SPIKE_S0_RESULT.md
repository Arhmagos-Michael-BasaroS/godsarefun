# Spike S0: Metaplex Core CPI from Anchor 1.x (2026-12-04, Thoth)

**Verdict: ✅ the direct CPI works.** An Anchor 1.x program mints a Metaplex Core asset via `mpl_core::instructions::CreateV2CpiBuilder`. Proven at runtime in LiteSVM against the **real mpl-core program** (dumped from devnet). **The receipt-PDA + Worker co-sign fallback is not needed.**

| Check | Result |
|---|---|
| `anchor build` (anchor-cli 1.1.2; anchor-lang resolved 1.2.2; Rust 1.89) | ✅ exit 0, `mplcore_spike.so` 218 KB |
| `cargo test --test test_mint_relic` | ✅ 2/2 (mint to a "Keep" wallet; an empty name rejected) |
| Compute units for one mint | **13,994 CU** |
| The Core asset account | **134 bytes, 3,323,520 lamports rent (≈ 0.0033 SOL)** |
| The asset's owner field | = the chosen owner (Keep → wallet; Offer/Gift → pass the space PDA) |

## Rules for `shrine` (P1)

1. **Depend on `mpl-core = "0.12.1"` with DEFAULT features. Do NOT enable the `anchor` feature:** it pins anchor-lang 0.31/0.32 + solana-program 2.x, which is incompatible with Anchor 1.x. The default build uses solana-program 3.0 (a shared `AccountInfo` 3.2), so the CPI builders compile.
2. **Write the Core program id with Anchor's own macro:** `pubkey!("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d")`. Two `solana-pubkey` versions coexist in the tree (3.0 and 4.4); compare by bytes when crossing crates.
3. **Use mpl-core ONLY for its CPI builders. Never deserialize Core assets on-chain with its `hooked` types.** The SBF build warns that `Asset::deserialize`, `Collection::deserialize` and `registry_records_to_plugin_list` exceed the 4 KB stack frame (by 8–144 bytes): undefined behavior *if executed*. If on-chain reads are needed, read raw bytes: `data[0] = Key (AssetV1 = 1)`, `data[1..33] = owner`.
4. **Pin the Anchor versions consistently:** either `anchor-lang = "=1.1.2"` with CLI 1.1.2, or upgrade the CLI to 1.2.x. Today's build mixed CLI 1.1.2 + lang 1.2.2 (it worked, but keep them aligned).
5. **Mainnet economics:** ≈ 0.0033 SOL rent per Core asset, so cheap offerings go to **compressed NFTs** (Bubblegum) in phase C; devnet doesn't care.

## Reproduce

```bash
cd spikes/mplcore_spike
solana program dump CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d tests/fixtures/mpl_core.so --url devnet   # the fixture is not committed (855 KB binary)
anchor build && cargo test -p mplcore_spike --test test_mint_relic -- --nocapture
```
Build tip (WSL): copy the workspace to the native Linux filesystem (e.g. `~/.cache/…`) to build; drvfs is slow.
