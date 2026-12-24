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
    const button = page.getByRole('button', { name: 'Colors' });
    await button.click();
    await expect(page.getByRole('radio')).toHaveCount(7);
    await expect(page.getByRole('radio', { name: 'Vigil Gold' })).toBeChecked();
    await page.keyboard.press('ArrowRight');
    await expect(html).toHaveAttribute('data-palette', 'ember');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('radio')).toHaveCount(0);
    await expect(button).toBeFocused();
    await page.goto('/m');
    await expect(html).toHaveAttribute('data-palette', 'ember');
  });

  test('the moving lights and the living background can be turned off, and stay off', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    const backdrop = page.locator('.backdrop');
    const lights = () => page.locator('.space-card').first().evaluate((card) => getComputedStyle(card, '::before').content);
    await expect(backdrop).toBeVisible();
    await expect.poll(lights).not.toBe('none'); // a card lights up once the browser has seen it on the screen
    await page.getByRole('button', { name: 'Colors' }).click();
    await page.getByRole('switch', { name: 'Moving lights' }).click();
    await page.getByRole('switch', { name: 'Living background' }).click();
    await expect(backdrop).toBeHidden();
    await expect.poll(lights).toBe('none');
    await page.goto('/m');
    await expect(page.locator('html')).toHaveAttribute('data-off', 'lights backdrop');
    await page.getByRole('button', { name: 'Colors' }).click();
    await expect(page.getByRole('switch', { name: 'Moving lights' })).not.toBeChecked();
    await page.getByRole('switch', { name: 'Living background' }).click();
    await expect(page.locator('.backdrop')).toBeVisible();
  });

  test('on a phone the list is in the menu', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/arena');
    await expect(page.getByRole('button', { name: 'Colors' })).toBeHidden();
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByText('Ember', { exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'ember');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test('the header fits its row at every width', async ({ page }) => {
    await page.goto('/arena');
    for (const width of [320, 360, 390, 599, 600, 1024, 1264, 1265, 1280, 1366, 1440, 1500, 1501, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      const over = await page.locator('.site-header__inner').evaluate((row) => {
        const end = row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight);
        return row.querySelector('.site-header__actions')!.getBoundingClientRect().right - end;
      });
      expect(over, `${width} px`).toBeLessThanOrEqual(0.5);
      // The way to free test SOL is there at every width: as a button, or in the menu.
      const way = page.getByRole('button', { name: /^(Devnet guide|Open menu)/ });
      await expect(way.first(), `${width} px`).toBeVisible();
    }
  });
});
