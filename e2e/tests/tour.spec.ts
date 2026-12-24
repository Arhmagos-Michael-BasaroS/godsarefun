import { expect, test, type Page } from '@playwright/test';
import { installMockApi } from '../fixtures/mock-api.js';

/** The middle of the light, once it has come to rest, and the thing under it. */
const lit = (page: Page) =>
  page.evaluate(() => {
    const light = document.querySelector('.tour__light')!.getBoundingClientRect();
    const [x, y] = [light.x + light.width / 2, light.y + light.height / 2];
    return document.elementsFromPoint(x, y).map((e) => e.closest('[data-tour]')?.getAttribute('data-tour')).find(Boolean) ?? null;
  });
const HOME = ['search', 'temple', 'arena', 'shrine', 'altar', 'faucet', 'stage'];
const SELL = ['list-your-own', 'form-presets', 'form-space', 'form-kind', 'form-title', 'form-cost', 'form-link', 'form-shares', 'form-publish'];

test.describe('The guided walk', () => {
  test.beforeEach(async ({ page }) => {
    await installMockApi(page);
  });

  for (const [name, width, height] of [['a computer', 1440, 900], ['a phone', 390, 844]] as const) {
    test(`leads through the site and the listing form on ${name}`, async ({ page }) => {
      test.slow(); // the shop's 3D stage, drawn by the CPU here, can hold the whole page for ten seconds
      await page.setViewportSize({ width, height });
      for (const [walk, stops] of [['home', HOME], ['sell', SELL]] as const) {
        await page.goto(`/?tour=${walk}`);
        for (const [i, stop] of stops.entries()) {
          const card = page.getByRole('dialog', { name: `Stop ${i + 1} of ${stops.length}` });
          await expect(card).toBeVisible({ timeout: 15_000 });
          await expect(card).toBeInViewport({ ratio: 0.99 });
          await expect.poll(() => lit(page), { message: `${walk}: ${stop}`, timeout: 30_000 }).toBe(stop);
          if (stop === 'temple' && name === 'a computer') await expect(page.locator('[data-tour="temple"] video')).toBeVisible();
          await card.getByRole('button', { name: i === stops.length - 1 ? 'Done' : 'Next' }).click();
        }
        await expect(page.locator('.tour')).toHaveCount(0);
        expect(page.url()).not.toContain('tour=');
      }
    });
  }

  test('listens to the keyboard, closes on Escape, and leaves the form open', async ({ page }) => {
    await page.goto('/shop');
    await page.getByRole('button', { name: /List Your own/ }).click();
    const form = page.getByRole('dialog', { name: /List an Unbranded/ });
    await form.getByRole('button', { name: 'Show me' }).click();
    const card = (n: number) => page.getByRole('dialog', { name: `Stop ${n} of 9` });
    await expect(card(2)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(card(3)).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(card(2)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('.tour')).toHaveCount(0);
    await expect(form).toBeVisible();
    await expect(form.getByRole('button', { name: 'Show me' })).toBeFocused();
  });
});
