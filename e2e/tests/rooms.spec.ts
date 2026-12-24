import { expect, test } from '@playwright/test';
import { SAMPLE_MINTS, installMockApi } from '../fixtures/mock-api.js';

test.describe('Entering a room', () => {
  test('the loading curtain hangs until the room is drawn, then goes away by itself', async ({ page }) => {
    test.slow(); // a CPU renderer draws the first picture
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await installMockApi(page);
    await page.goto(`/s/${SAMPLE_MINTS.BONK}`);
    const curtain = page.locator('.room-loading');
    await expect(curtain).toContainText('Preparing the Shrine');
    expect(await page.evaluate(() => '__c2perf' in window)).toBe(false);
    // The room's name and buttons lie over the curtain: nobody has to wait to read what a Shrine is.
    await page.locator('.shrine-stage').getByRole('button', { name: 'Temple mechanics ?' }).click({ timeout: 30_000 }); // three CPU-drawn pages at once can hold this one for more than 10 s
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(curtain).toBeVisible();
    await expect(curtain).toHaveCount(0, { timeout: 90_000 });
    expect(await page.evaluate(() => '__c2perf' in window)).toBe(true); // the scene reports from its first frame on
    expect(errors).toEqual([]);
  });
});
