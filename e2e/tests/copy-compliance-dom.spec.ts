import { expect, test } from '@playwright/test';
import {
  attachNetworkGuards,
  installMockApi,
  SAMPLE_MINTS,
} from '../fixtures/mock-api.js';

const IS_DEVNET = process.env.E2E_MODE === 'devnet';

// Constructed dynamically so copy-lint does not match this assertion definition as copy.
const FORBIDDEN_DOM_RULES: Array<{ id: string; pattern: RegExp }> = [
  { id: 'no-yield', pattern: new RegExp('\\byields?\\b', 'i') },
  {
    id: 'no-returns',
    pattern: new RegExp(
      '\\b(?:returns|financial\\s+returns?|investment\\s+returns?|roi|apy|apr)\\b',
      'i'
    ),
  },
  {
    id: 'no-rises',
    pattern: new RegExp(
      '\\b(?:rises|rising\\s+(?:token|coin|price|value)|to\\s+the\\s+moon|100x|10x)\\b',
      'i'
    ),
  },
  {
    id: 'no-dollar-per-month',
    pattern: new RegExp(
      '\\$\\s*(?:/\\s*(?:mo|month|week|day|yr|year)|\\d[\\d,.]*\\s*(?:/|per\\s+)(?:mo|month|week|day|yr|year))\\b',
      'i'
    ),
  },
  { id: 'no-volatility', pattern: new RegExp('\\bvolatil(?:e|ity)\\b', 'i') },
  { id: 'no-nnost', pattern: new RegExp('\\bnnost\\b', 'i') },
  {
    id: 'no-world-faiths-locked',
    pattern: new RegExp('world\\s+faiths?\\s*\\(\\s*locked\\s*\\)', 'i'),
  },
  {
    id: 'no-price-talk',
    pattern: new RegExp(
      '\\b(?:pric(?:e|es|ed|ing)|buy\\s+low|sell\\s+high)\\b',
      'i'
    ),
  },
  { id: 'no-earn', pattern: new RegExp('\\bearn(?:s|ed|ing|ings)?\\b', 'i') },
  { id: 'no-pump', pattern: new RegExp('\\bpump(?:s|ed|ing)?\\b', 'i') },
  {
    id: 'no-profit',
    pattern: new RegExp('(?<!non-|not-for-)\\bprofit(?:s|able|ability)?\\b', 'i'),
  },
  {
    id: 'no-invest',
    pattern: new RegExp(
      '\\binvest(?:s|ed|ing|ment|ments|or|ors)?\\b',
      'i'
    ),
  },
  { id: 'no-gains', pattern: new RegExp('\\bgains?\\b', 'i') },
  {
    id: 'no-financial-promises',
    pattern: new RegExp(
      '\\b(?:guaranteed\\s+(?:payout|income|upside)|passive\\s+income|get\\s+rich)\\b',
      'i'
    ),
  },
];

const ROUTES_TO_AUDIT = [
  '/',
  '/arena',
  '/shop',
  '/fees',
  '/guide',
  '/news',
  '/m',
  '/m/nihilist-penguin',
  '/m/punch-vigil',
  `/s/${SAMPLE_MINTS.BONK}`,
  '/a/demo',
];

test.describe('Freeze v1.10 Public Copy & Network Hygiene DOM Sweep', () => {
  test.beforeEach(async ({ page }) => {
    if (!IS_DEVNET) {
      await installMockApi(page);
    }
  });

  test('rendered DOM across /, /s/:mint, /a/demo, and drawer contains zero forbidden terms or leaked secrets', async ({
    page,
  }) => {
    // Four pages, their 3D drawn in software: 25 to 39 s on a quiet machine (Cuserob, 22 Dec 2026). With the suite's
    // 45 s a busy machine turned it red without a forbidden word.
    test.setTimeout(120_000);
    const violations = attachNetworkGuards(page);

    for (const route of ROUTES_TO_AUDIT) {
      await page.goto(route);
      await page.waitForLoadState('domcontentloaded');

      const bodyText = await page.evaluate(() => document.body.innerText);
      for (const rule of FORBIDDEN_DOM_RULES) {
        const match = rule.pattern.exec(bodyText);
        expect(
          match,
          `Route ${route} triggered forbidden DOM rule ${rule.id}: ${match?.[0] ?? ''}`
        ).toBeNull();
      }
    }

    // Also audit inside the open "Temple mechanics ?" drawer on Shrine page
    await page.goto(`/s/${SAMPLE_MINTS.BONK}`);
    await page.getByRole('button', { name: /Temple mechanics \?/i }).first().click();
    const drawerText = await page.getByRole('dialog').innerText();
    for (const rule of FORBIDDEN_DOM_RULES) {
      const match = rule.pattern.exec(drawerText);
      expect(
        match,
        `Mechanics drawer triggered forbidden DOM rule ${rule.id}: ${match?.[0] ?? ''}`
      ).toBeNull();
    }

    expect(violations).toEqual([]);
  });
});
