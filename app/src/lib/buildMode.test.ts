import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 14 Dec 2026: this machine's shell exports NODE_ENV=development (~/.bashrc), and Vite honours it, so every build,
// Deploy 2 included, shipped React's DEVELOPMENT bundle: 26 % heavier, and StrictMode mounted each page twice
// (28 API calls per home view, 14 of them aborted). The build script must say production itself.
describe('the app build', () => {
  it('always builds React for production, whatever the shell says', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    expect(pkg.scripts.build).toMatch(/NODE_ENV=production vite build/);
  });
});
