import { expect, test } from '@playwright/test';
import { installMockApi } from '../fixtures/mock-api.js';

test.describe('The palette switch', () => {
  test.beforeEach(async ({ page }) => {
    await installMockApi(page);
  });

  test('a choice paints the page at once and is remembered', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/arena');
    const html = page.locator('html');
    await expect(html).not.toHaveAttribute('data-palette', /./);
    const button = page.getByRole('button', { name: 'Palette' });
    await button.click();
    await expect(page.getByRole('radio')).toHaveCount(8);
    await expect(page.getByRole('radio', { name: 'Vigil Gold' })).toBeChecked();
    await page.keyboard.press('ArrowRight');
    await expect(html).toHaveAttribute('data-palette', 'ember');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('radio')).toHaveCount(0);
    await expect(button).toBeFocused();
    await page.goto('/m');
    await expect(html).toHaveAttribute('data-palette', 'ember');
  });

  test('on a phone the list is in the menu', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/arena');
    await expect(page.getByRole('button', { name: 'Palette' })).toBeHidden();
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByText('Marble', { exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'marble');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
