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

  test('on a phone one shelf shows at a time and nothing runs off the side', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(CANDLE);
    await expect(page.locator('[data-tile="offer-hc_moon_sakura"]')).toBeVisible();
    await page.getByRole('group', { name: 'Shelves' }).getByRole('button', { name: 'Relics' }).click();
    await expect(page.locator('[data-tile="relic-talisman_wolf"]')).toBeVisible();
    await expect(page.locator('[data-tile="offer-hc_moon_sakura"]')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
