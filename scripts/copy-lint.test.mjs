import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { lintContent, lintTargets } from './copy-lint.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKTREE_ROOT = path.resolve(__dirname, '..');

test('passes clean Freeze v1.10 README and public UI copy', () => {
  const sampleMarkdown = [
    '# godsare.fun',
    'Browse live Token Shrines, read 3 plain-English Omens, Pray daily, Offer or collect Relics on My Altar.',
    'Offerings and relics are priced in USD and settled in devnet SOL via Coingecko SOL/USD.',
    'Data by Coingecko API · Authorities via Solana RPC.',
  ].join('\n');

  const findings = lintContent(sampleMarkdown, 'README.md');
  assert.equal(findings.length, 0);

  const liveReadmePath = path.join(WORKTREE_ROOT, 'README.md');
  const readmeFindings = lintContent(fs.readFileSync(liveReadmePath, 'utf8'), 'README.md');
  assert.equal(readmeFindings.filter((f) => f.severity === 'error').length, 0);
});

test('catches every Freeze v1.10 forbidden public copy rule with accurate lines', () => {
  const badCopy = [
    'Earn daily yield from your shrine.',
    'Expected returns of 5% every cycle.',
    'A popular token rises with real spending.',
    'Target $450/month for free users.',
    'Protected from market volatility.',
    'Powered by NNOST Idea Gods.',
    'Check World Faiths (Locked) in the sidebar.',
    'Token price: $0.04 today.',
    'Guaranteed profit for all.',
  ].join('\n');

  const findings = lintContent(badCopy, 'bad.md');
  const ruleIds = findings.map((f) => f.ruleId);

  assert.deepEqual(ruleIds, [
    'no-yield',
    'no-returns',
    'no-rises',
    'no-dollar-per-month',
    'no-volatility',
    'no-nnost',
    'no-world-faiths-locked',
    'no-price-talk',
    'no-financial-promises',
  ]);
  assert.deepEqual(
    findings.map((f) => f.line),
    [1, 2, 3, 4, 5, 6, 7, 8, 9]
  );
});

test('eliminates false positives on JS/TS code syntax, comments, regexes, imports, and API paths', () => {
  const tsCode = `
    import { getSolUsd } from './price-service';
    import type { YieldCheck } from '../types/yield-rules';
    // Internal comment: old yield / volatility / NNOST notes are ignored here
    /*
     * Block comment: returns, rises, $450/month, World Faiths (Locked)
     */
    const FORBIDDEN = /\\b(yield|returns|rises|volatility|nnost)\\b/i;

    export async function fetchSolUsd(baseUrl: string) {
      const endpoint = '/api/cg/simple/price?ids=solana&vs_currencies=usd';
      const fallbackPath = 'simple/price';
      const data = await fetch(baseUrl + endpoint);
      if (!data.ok) {
        return null;
      }
      const prices = await data.json();
      return prices ? 150 : 0;
    }
  `;

  const findings = lintContent(tsCode, 'worker/src/quotes.ts');
  assert.equal(findings.length, 0);
});

test('scans TSX JSX children, template literals, and string attributes accurately', () => {
  const tsxCode = `
    export function BadCard({ symbol }: { symbol: string }) {
      const badge = \`\${symbol} rises fast today\`;
      return (
        <section aria-label="Token price overview">
          <p>Earn {badge} yield on your relics</p>
          <span>NNOST temple</span>
        </section>
      );
    }
  `;

  const findings = lintContent(tsxCode, 'app/src/BadCard.tsx');
  const byRule = findings.map((f) => `${f.line}:${f.ruleId}`);

  assert.deepEqual(byRule, [
    '3:no-rises',
    '5:no-price-talk',
    '6:no-yield',
    '7:no-nnost',
  ]);
});

test('respects same-line, previous-line, and rule-scoped copy-lint-ignore directives', () => {
  const code = `
    // copy-lint-ignore: no-price-talk
    const labelA = "Check list price";
    const labelB = "Check yield here"; // copy-lint-ignore
    // copy-lint-ignore: no-price-talk
    const labelC = "Check list price and yield";
  `;

  const findings = lintContent(code, 'app/src/IgnoreTest.ts');
  assert.equal(findings.length, 1);
  assert.equal(findings[0].ruleId, 'no-yield');
  assert.equal(findings[0].line, 6);
});

test('flags Kami as warning by default (exit 0) and fails under --strict (exit 1)', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-lint-test-'));
  try {
    const sampleFile = path.join(tmpDir, 'copy.md');
    fs.writeFileSync(sampleFile, 'Unclaimed public figure: Kami\n', 'utf8');

    const report = lintTargets({ paths: [sampleFile], rootDir: tmpDir });
    assert.equal(report.errorCount, 0);
    assert.equal(report.warningCount, 1);
    assert.equal(report.findings[0].ruleId, 'warn-unclaimed-kami');

    const jsonOut = execFileSync(process.execPath, [path.join(__dirname, 'copy-lint.mjs'), '--json', '--paths', sampleFile, '--root', tmpDir], {
      encoding: 'utf8',
    });
    const parsed = JSON.parse(jsonOut);
    assert.equal(parsed.passed, true);
    assert.equal(parsed.warningCount, 1);

    let strictExit = 0;
    try {
      execFileSync(process.execPath, [path.join(__dirname, 'copy-lint.mjs'), '--strict', '--paths', sampleFile, '--root', tmpDir], {
        encoding: 'utf8',
      });
    } catch (err) {
      strictExit = err.status ?? 1;
    }
    assert.equal(strictExit, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('exits 1 via CLI when error findings exist and 0 when clean', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-lint-cli-'));
  try {
    const cleanFile = path.join(tmpDir, 'clean.md');
    const badFile = path.join(tmpDir, 'bad.md');
    fs.writeFileSync(cleanFile, 'Pray. Collect. Flex. Idea God Shrine.\n', 'utf8');
    fs.writeFileSync(badFile, 'Guaranteed passive income and $450/month yield.\n', 'utf8');

    execFileSync(process.execPath, [path.join(__dirname, 'copy-lint.mjs'), '--paths', cleanFile, '--root', tmpDir], {
      encoding: 'utf8',
    });

    let errStatus = 0;
    try {
      execFileSync(process.execPath, [path.join(__dirname, 'copy-lint.mjs'), '--paths', badFile, '--root', tmpDir], {
        encoding: 'utf8',
      });
    } catch (err) {
      errStatus = err.status ?? 1;
    }
    assert.equal(errStatus, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('skips copyGuard.ts definition files while still linting sibling source files', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-lint-guard-'));
  try {
    const omensDir = path.join(tmpDir, 'worker/src/omens');
    fs.mkdirSync(omensDir, { recursive: true });
    fs.writeFileSync(
      path.join(omensDir, 'copyGuard.ts'),
      "export const RULES = [{ name: 'yield', pattern: /yield/i }];\n",
      'utf8'
    );
    fs.writeFileSync(
      path.join(omensDir, 'handler.ts'),
      "export const banner = 'Pray. Collect. Flex.';\n",
      'utf8'
    );

    const report = lintTargets({ paths: ['worker/src'], rootDir: tmpDir });
    assert.equal(report.filesScanned, 1);
    assert.equal(report.errorCount, 0);
    assert.deepEqual(report.files, ['worker/src/omens/handler.ts']);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
