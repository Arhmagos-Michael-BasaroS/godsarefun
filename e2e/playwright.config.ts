import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

/**
 * Resolves a locally installed Chromium binary without downloading browsers over the network.
 * Priority:
 *   1. PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
 *   2. ~/.cache/ms-playwright/chromium-<rev>/chrome-linux64/chrome (highest rev)
 *   3. System chromium / google-chrome binaries
 */
export function resolveChromiumExecutable(): string | undefined {
  const envOverride = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim();
  if (envOverride && fs.existsSync(envOverride)) {
    return envOverride;
  }

  const cacheRoot = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(cacheRoot)) {
    const candidates = fs
      .readdirSync(cacheRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^chromium-\d+$/.test(d.name))
      .sort((a, b) => {
        const revA = Number.parseInt(a.name.replace('chromium-', ''), 10);
        const revB = Number.parseInt(b.name.replace('chromium-', ''), 10);
        return revB - revA;
      });

    for (const dir of candidates) {
      const bin = path.join(cacheRoot, dir.name, 'chrome-linux64', 'chrome');
      if (fs.existsSync(bin)) {
        return bin;
      }
    }
  }

  for (const sysPath of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']) {
    if (fs.existsSync(sysPath)) {
      return sysPath;
    }
  }

  return undefined;
}

const executablePath = resolveChromiumExecutable();
const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:5173';
const devnetEnabled = process.env.E2E_MODE === 'devnet';

const sharedLaunchArgs = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
  '--no-sandbox',
];

export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: sharedLaunchArgs,
    },
  },
  projects: [
    {
      name: 'g1-mock',
      use: {
        browserName: 'chromium' as const,
      },
    },
    ...(devnetEnabled
      ? [
          {
            name: 'g1-devnet',
            timeout: 90_000,
            use: {
              browserName: 'chromium' as const,
            },
          },
        ]
      : []),
  ],
});
