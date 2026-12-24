import { expect, test } from '@playwright/test';
import { installMockApi } from '../fixtures/mock-api.js';

test('the News: reached from the header, its parts from three links, and a piece leads into the shop', async ({ page }) => {
  await installMockApi(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/fees');
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'News' }).click();
  await expect(page).toHaveURL(/\/news$/);
  await expect(page).toHaveTitle('News · godsare.fun');
  await expect(page.getByRole('heading', { name: 'Wednesday, 23 December', exact: true })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Notices for artists' }).click();
  const notices = page.getByRole('heading', { name: 'Notices for artists' });
  await expect(notices).toBeInViewport();
  // Not hidden under the header.
  expect((await notices.boundingBox())!.y).toBeGreaterThan(64);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.getByRole('link', { name: /^Golden Hourglass, in the shop/ }).click();
  await expect(page).toHaveURL(/\/shop\?item=relic-hourglass$/);
});
