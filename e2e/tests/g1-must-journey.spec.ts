import { expect, test } from '@playwright/test';
import {
  attachNetworkGuards,
  installMockApi,
  SAMPLE_MINTS,
} from '../fixtures/mock-api.js';

const IS_DEVNET = process.env.E2E_MODE === 'devnet';
const FULL_F2_ENABLED = process.env.E2E_TARGET === 'f2' || IS_DEVNET;

test.describe('Q1 G1 MUST User Journey', () => {
  test.beforeEach(async ({ page }) => {
    if (!IS_DEVNET) {
      await installMockApi(page);
    }
  });

  test('browse-first hero loads without wallet gate, validates invalid CA, and opens a Token Shrine', async ({
    page,
  }) => {
    const runtimeErrors: string[] = [];
    page.on('pageerror', (err) => runtimeErrors.push(err.message));
    const violations = attachNetworkGuards(page);

    await page.goto('/');

    await expect(page.getByText('DEVNET ONLY', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Shrine/i);
    await expect(page.getByRole('link', { name: /Powered by Coingecko API/i }).first()).toBeVisible();

    // Invalid Solana address triggers validation alert without navigating away
    const mintInput = page.locator('#token-mint-input');
    await mintInput.fill('not-a-valid-solana-mint');
    await page.getByRole('button', { name: /Open Shrine/i }).click();
    await expect(page.getByRole('alert')).toBeVisible();

    // Valid token address navigates directly to /s/:mint without wallet connection
    await mintInput.fill(SAMPLE_MINTS.BONK);
    await page.getByRole('button', { name: /Open Shrine/i }).click();
    await expect(page).toHaveURL(new RegExp(`/s/${SAMPLE_MINTS.BONK}$`));

    expect(runtimeErrors).toEqual([]);
    expect(violations).toEqual([]);
  });

  test('Shrine page renders 3D canvas, 3 plain-English Omen cards, Coingecko badge, and 4 pillars', async ({
    page,
  }) => {
    const runtimeErrors: string[] = [];
    page.on('pageerror', (err) => runtimeErrors.push(err.message));
    const violations = attachNetworkGuards(page);

    await page.goto(`/s/${SAMPLE_MINTS.BONK}`);

    // 4 primary public pillars visible across nav + Shrine tabs
    await expect(page.getByRole('tab', { name: /^Omens$/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /^Pray$/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Offer\s*\/\s*Relics/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /My Altar/i }).first()).toBeVisible();

    // Three plain-English Omen cards + Coingecko attribution
    const omenCards = page.locator('.omen-card');
    await expect(omenCards).toHaveCount(3);
    await expect(page.getByRole('link', { name: /Powered by Coingecko API/i }).first()).toBeVisible();

    // 3D scene stage renders cleanly (or SceneErrorBoundary fallback without page crash)
    await expect(page.locator('.shrine-stage')).toBeVisible();

    expect(runtimeErrors).toEqual([]);
    expect(violations).toEqual([]);
  });

  test('Pray tab: the local lantern preview, the on-chain prayer path, and the devnet wallet + faucet helper', async ({
    page,
  }) => {
    // Two full 3D Shrine scenes on a CPU renderer (no GPU in CI): measured 40.8–44.9 s on 14 Dec against the 45 s
    // budget, the same on 2945f19 and 4872769, so the budget was the edge, not the app. slow() triples it; no assertion
    // changes.
    test.slow();
    const violations = attachNetworkGuards(page);

    // A token with no devnet Shrine: the lantern is a local preview and the page points to the live devnet Shrines.
    await page.goto(`/s/${SAMPLE_MINTS.MAINNET_ONLY}`);
    await page.getByRole('tab', { name: /^Pray$/i }).click();
    await page.locator('#prayer-note-input').fill('May the long tail shine brightly.');
    await page.getByRole('button', { name: /Light Local Lantern Preview/i }).click();
    await expect(page.getByText(/Preview lanterns lit: 1/i)).toBeVisible();
    await expect(page.getByRole('link', { name: /BONK \(Shrine\)/i })).toBeVisible();

    // BONK has a devnet Shrine (opened at its real address): praying is an on-chain transaction behind a wallet.
    await page.goto(`/s/${SAMPLE_MINTS.BONK}`);
    await page.getByRole('tab', { name: /^Pray$/i }).click();
    await expect(page.getByText(/Vigil lanterns lit:/i)).toBeVisible();
    const connect = page.getByRole('button', { name: /Connect Devnet Wallet to Pray On-Chain/i });
    await expect(connect).toBeVisible({ timeout: 20_000 });

    // The wallet helper: the official faucet (devnet's RPC airdrop is closed) and the wallet chooser.
    await connect.click();
    await expect(page.getByRole('link', { name: /Official Solana Faucet/i })).toHaveAttribute('href', /faucet\.solana\.com\/\?cluster=devnet/);
    await page.getByRole('button', { name: /Choose Solana Wallet/i }).click();
    await expect(page.locator('.wallet-adapter-modal-wrapper, [data-testid="wallet-modal"]')).toBeVisible();

    expect(violations).toEqual([]);
  });

  test('Offer / Relics tab enforces Keep vs Offer/Gift disposition and opens My Altar + Temple mechanics drawer', async ({
    page,
  }) => {
    test.slow();
    const violations = attachNetworkGuards(page);
    await page.goto(`/s/${SAMPLE_MINTS.BONK}`);

    await page.getByRole('tab', { name: /Offer\s*\/\s*Relics/i }).click();
    await expect(page.getByRole('button', { name: /Keep on My Altar/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Offer \/ Gift to Shrine/i })).toBeVisible();

    // Toggle Keep -> Offer/Gift updates action labels cleanly
    await page.getByRole('button', { name: /Offer \/ Gift to Shrine/i }).click();
    await expect(page.getByRole('button', { name: /^Offer$/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^Gift$/i }).first()).toBeVisible();

    // Open and close "Temple mechanics ?" progressive-disclosure drawer
    await page.getByRole('button', { name: /Temple mechanics \?/i }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/Temple Power \(TP\)/i);
    await expect(dialog).toContainText(/God's Grace Force \(GGF\)/i);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Navigate to My Altar preview
    await page.getByRole('link', { name: /View My Altar/i }).click();
    await expect(page).toHaveURL(/\/a\/demo$/);
    await expect(page.getByRole('heading', { name: /Collected Offerings & Relics/i })).toBeVisible();

    expect(violations).toEqual([]);
  });

  test('F2/I1 live integration assertions: live Omens API, devnet quote checkout, and daily prayer cap', async ({
    page,
  }) => {
    test.skip(
      !FULL_F2_ENABLED,
      'F2/I1 live API + Anchor devnet hooks connect after W1/W2/P1 land (run with E2E_TARGET=f2 or E2E_MODE=devnet).'
    );

    const violations = attachNetworkGuards(page);
    const omensPromise = page.waitForResponse(
      (res) => res.url().includes('/api/omens') && res.status() === 200
    );

    await page.goto(`/s/${SAMPLE_MINTS.BONK}`);
    const omensResponse = await omensPromise;
    const payload = await omensResponse.json();

    expect(payload.authorities?.source).toBe('solana-rpc');
    expect(Array.isArray(payload.cards)).toBe(true);
    expect(payload.cards).toHaveLength(3);
    expect(payload.attribution?.label).toBe('Data by Coingecko API');

    expect(violations).toEqual([]);
  });
});
