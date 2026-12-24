import { expect, test } from '@playwright/test';
import { attachNetworkGuards, installMockApi } from '../fixtures/mock-api.js';

const CANDLE = '/shop?item=offer-hc_moon_sakura';

test.describe('The Open Magic Shop: one item on the stage', () => {
  test.beforeEach(async ({ page }) => {
    await installMockApi(page);
  });

  test('a link opens its item; a click and the arrow keys reach the others', async ({ page }) => {
    test.slow(); // the stage draws rich models, here on a CPU: 27 s alone, over 45 s beside other work
    const violations = attachNetworkGuards(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(CANDLE);
    const stage = page.getByRole('region', { name: 'On the stage' });
    await expect(stage.getByRole('heading', { name: 'Moon Sakura Candle' })).toBeVisible();
    await expect(page.locator('.shop-view[data-standing="offer-hc_moon_sakura"], .shop-view[data-flat="yes"]')).toBeVisible({ timeout: 30_000 });

    // A studio work has no cost and nothing to press.
    await expect(stage.getByText('Preview · not listed yet')).toBeVisible();
    await expect(stage).not.toContainText('$');
    await expect(stage.getByRole('button', { name: /^(Get it|Connect)/ })).toHaveCount(0);

    await page.getByRole('button', { name: /^Jade Lotus Bowl/ }).click();
    await expect(page).toHaveURL(/item=offer-lotus_blossom_bowl$/);
    await expect(stage.getByRole('heading', { name: 'Jade Lotus Bowl' })).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-tile]:focus')).not.toHaveAttribute('data-tile', 'offer-lotus_blossom_bowl');
    await page.keyboard.press('Enter');
    await expect(stage.getByRole('heading', { name: 'Jade Lotus Bowl' })).toHaveCount(0);

    // One screen: nothing to scroll.
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
    expect(violations).toEqual([]);
  });

  test('"Try it on the demo Altar" takes the piece along', async ({ page }) => {
    await page.goto('/shop?item=relic-phoenix_feather');
    await page.getByRole('link', { name: 'Try it on the demo Altar' }).click();
    await expect(page).toHaveURL(/\/a\/demo\?try=artifactLeft\.phoenix_feather$/);
    await expect(page.getByText('Phoenix Feather takes its place on the demo Altar.')).toBeVisible();
    // It is this visitor's own look from now on, also without the link.
    const kept = () => page.evaluate(() => JSON.stringify({ ...localStorage }));
    await expect.poll(kept).toContain('phoenix_feather');
  });

  test('an aTalisman-M Key is shown, never sold here', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/shop?item=key-46');
    const stage = page.getByRole('region', { name: 'On the stage' });
    await expect(stage.getByRole('heading', { name: 'Celestial Star Canopy' })).toBeVisible();
    await expect(stage.getByText('Solana mainnet · real money')).toBeVisible();
    await expect(stage.getByRole('button', { name: /^(Get it|Connect)/ })).toHaveCount(0);
    const away = stage.getByRole('link', { name: /See this Key on aTalisman-M/ });
    await expect(away).toHaveAttribute('href', /^https:\/\/atalisman-m\.michaelism\.org\//);
    await expect(away).toHaveAttribute('target', '_blank');
  });

  test('right of the stage one shelf shows at a time; a search counts in every tab, a link opens the right one', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/shop?item=key-46');
    const tabs = page.getByRole('group', { name: 'Shelves beside the stage' });
    const [relic, key] = [page.locator('[data-tile="relic-talisman_wolf"]'), page.locator('[data-tile="key-46"]')];
    await expect(tabs.getByRole('button', { name: /^Keys/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(key).toBeVisible();
    await expect(relic).toBeHidden();
    await tabs.getByRole('button', { name: /^Altar/ }).click();
    await expect(relic).toBeVisible();
    await expect(key).toBeHidden();

    // Looking at an offering on the left leaves the right side as it was.
    await page.getByRole('button', { name: /^Jade Lotus Bowl/ }).click();
    await expect(relic).toBeVisible();

    await page.getByRole('searchbox').fill('Celestial Star Canopy');
    await expect(tabs.getByRole('button', { name: 'Keys, 1 of 8 match' })).toBeVisible();
    await expect(tabs.getByRole('button', { name: /^Altar, 0 of \d+ match$/ })).toBeVisible();
  });

  test('on a phone one shelf shows at a time and nothing runs off the side', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(CANDLE);
    await expect(page.locator('[data-tile="offer-hc_moon_sakura"]')).toBeVisible();
    await page.getByRole('group', { name: 'Shelves' }).getByRole('button', { name: 'Altar' }).click();
    await expect(page.locator('[data-tile="relic-talisman_wolf"]')).toBeVisible();
    await expect(page.locator('[data-tile="offer-hc_moon_sakura"]')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test("the makers' form has two sides: an offering for SOL, a piece for the Altar for Grace", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/shop?item=key-46');
    await page.getByRole('button', { name: /^List Your own/ }).click();
    const form = page.getByRole('dialog');
    await expect(form.getByLabel('Cost in dollars')).toBeVisible();
    await expect(form.getByText('We take', { exact: false }).first()).toBeVisible();
    await form.getByRole('button', { name: 'A piece for the Altar', exact: true }).click();
    await expect(form.getByRole('heading', { name: 'Make a piece for the Altar' })).toBeVisible();
    await expect(form.getByText('You receive no SOL for them.', { exact: false })).toBeVisible();
    await expect(form.getByLabel(/^Cost in Grace/)).toBeVisible();
    await expect(form.getByLabel('Cost in dollars')).toHaveCount(0);
  });

  test('the visitor chooses between the wide and the compact shop, and it is remembered', async ({ page }) => {
    test.slow(); // the stage is drawn by the CPU here, twice because of the reload
    await page.setViewportSize({ width: 2000, height: 850 });
    await page.goto('/shop?item=key-46');
    const size = page.getByRole('group', { name: 'Size of the shop' });
    const [tabs, shop] = [page.getByRole('group', { name: 'Shelves beside the stage' }), page.locator('.shop')];
    const width = () => shop.evaluate((e) => Math.round(e.getBoundingClientRect().width));
    const shelves = page.locator('.shop__side--right .shelf');
    await expect(size.getByRole('button', { name: 'Wide' })).toHaveAttribute('aria-pressed', 'true');
    await expect(tabs).toBeVisible();
    expect(await width()).toBeGreaterThan(1960);

    await size.getByRole('button', { name: 'Compact' }).click();
    await expect(tabs).toHaveCount(0);
    for (const n of [0, 1, 2]) await expect(shelves.nth(n)).toBeVisible();
    expect(await width()).toBe(1600);
    const left = (await shop.boundingBox())!.x;
    expect(Math.abs(left - (2000 - 1600) / 2)).toBeLessThan(12); // in the middle

    await page.reload();
    await expect(size.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'true');
    await size.getByRole('button', { name: 'Wide' }).click();
    await expect(tabs).toBeVisible();
    // A phone has one view and no toggle.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(size).toBeHidden();
  });
});
