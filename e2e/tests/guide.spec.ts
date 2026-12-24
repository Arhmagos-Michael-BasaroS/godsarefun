import { expect, test } from '@playwright/test';
import { installMockApi } from '../fixtures/mock-api.js';

const IS_DEVNET = process.env.E2E_MODE === 'devnet';

test('the Guide: a film plays with its sentences, and a chapter can be reached by its name', async ({ page }) => {
  if (!IS_DEVNET) await installMockApi(page);
  await page.goto('/guide');
  await expect(page.getByRole('heading', { level: 1, name: 'Guide' })).toBeVisible();
  await expect(page).toHaveTitle('Guide · godsare.fun');
  await expect(page.getByRole('link', { name: 'Guide' }).first()).toHaveAttribute('aria-current', 'page');

  await page.getByRole('button', { name: 'Watch the first film' }).click();
  const film = page.locator('details[data-film="what"]');
  await expect(film.locator('.film__clock')).toContainText('0:02', { timeout: 15_000 });
  await film.locator('.film__steps button').nth(3).click();
  await expect(film.locator('.film__steps button').nth(3)).toHaveAttribute('aria-current', 'step');
  await expect(film.locator('.film__frame')).toHaveAttribute('aria-label', /In the Magic Shop/);
  await film.getByRole('button', { name: /^Pause/ }).click();
  const stopped = await film.locator('.film__clock').textContent();
  await page.waitForTimeout(700);
  expect(await film.locator('.film__clock').textContent()).toBe(stopped);

  await page.goto('/guide#shares');
  await expect(page.locator('#shares')).toBeInViewport();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `at ${width}`).toBeLessThanOrEqual(0);
  }
});
