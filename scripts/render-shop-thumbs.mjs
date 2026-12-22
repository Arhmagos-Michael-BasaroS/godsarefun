#!/usr/bin/env node
// Renders the Magic Shop's icon pictures from the real models: node scripts/render-shop-thumbs.mjs [first letters of the ids]
// Without letters: all 44 (36 studio works, 8 aTalisman-M Keys). With `key-`: only the Keys.
// Needs the dependencies of app/ and e2e/. Writes app/public/thumbs/*.jpg at the paths the catalog names, and the same
// pictures cut out (no background) to app/public/thumbs/cut/*.webp.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(path.join(root, 'e2e/package.json'))('@playwright/test');
// A free port: on a fixed one, another worktree's server could answer and We would photograph its models.
const PORT = await new Promise((resolve) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});
const url = `http://127.0.0.1:${PORT}/tools/shop-thumbs.html`;

const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', `${PORT}`, '--strictPort'], {
  cwd: path.join(root, 'app'),
  stdio: 'inherit',
});
let browser;
try {
  for (;;) {
    if (vite.exitCode !== null) throw new Error('Vite stopped');
    if ((await fetch(url).catch(() => null))?.ok) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox'],
  });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.goto(url);
  await page.waitForFunction(() => 'shootShopThumbs' in window, null, { timeout: 120_000 });
  page.setDefaultTimeout(0);
  const prefix = process.argv[2] ?? '';
  const shots = await page.evaluate((p) => window.shootShopThumbs(p), prefix);
  if (prefix ? shots.length === 0 : shots.length !== 44) throw new Error(`Expected ${prefix ? 'some' : 44} pictures, got ${shots.length}`);
  mkdirSync(path.join(root, 'app/public/thumbs/cut'), { recursive: true });
  for (const { file, jpeg, cut, fill } of shots) {
    // The same picture without a background, for the shop's own tiles.
    writeFileSync(path.join(root, 'app/public', file.replace(/^\/thumbs\/(\w+)\.jpg$/, 'thumbs/cut/$1.webp')), Buffer.from(cut.split(',')[1], 'base64'));
    const bytes = Buffer.from(jpeg.split(',')[1], 'base64');
    writeFileSync(path.join(root, 'app/public', file), bytes);
    console.log(`${file}  ${(bytes.length / 1024).toFixed(1)} KB  fills ${(fill * 100).toFixed(0)}%`);
  }
} finally {
  await browser?.close();
  vite.kill();
}
