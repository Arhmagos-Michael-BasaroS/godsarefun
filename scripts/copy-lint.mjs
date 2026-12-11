#!/usr/bin/env node
/**
 * Freeze v1.10 Public Copy Compliance Linter for godsare.fun
 *
 * Scans public-facing copy in README.md, app/src/, worker/src/, and optional custom paths
 * for forbidden terminology defined in Freeze v1.10 §10 / Rule #11:
 *   no "yield", "returns", "rises", "$/month", "volatility", "price" talk,
 *   "NNOST" (publicly "Idea God"), or "World Faiths (Locked)".
 *
 * Also flags pending ⏳A Decision B ("Kami" as default unclaimed living-person title)
 * as a warning (use `--strict` to promote warnings to errors).
 *
 * Zero external dependencies — runs natively on Node.js v24 ESM.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_TARGET_PATHS = ['README.md', 'app/src', 'worker/src'];

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mts', '.mjs', '.cts', '.cjs']);
const JSX_EXTENSIONS = new Set(['.tsx', '.jsx']);
const PROSE_EXTENSIONS = new Set(['.md', '.txt', '.html', '.htm']);

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.wrangler',
  'target',
  '.anchor',
  'test-ledger',
  'test-results',
  'playwright-report',
  'blob-report',
  'fixtures',
]);

const SKIP_FILE_PATTERNS = [
  /\.test\.[cm]?[jt]sx?$/i,
  /\.spec\.[cm]?[jt]sx?$/i,
  /\.d\.ts$/i,
  /(?:^|\/)copy-lint(?:\.test)?\.mjs$/i,
  /(?:^|\/)copyGuard\.[cm]?[jt]s$/i,
];

const ALLOWLISTED_STRING_PATTERNS = [
  /^(?:https?:\/\/[^/]+)?\/?(?:api\/cg\/simple\/price|api\/v\d+\/simple\/price|simple\/price)(?:[/?#].*)?$/i,
];

/**
 * Freeze v1.10 public copy compliance rules.
 * `pattern` is always cloned with non-global matching or reset before each segment check.
 */
export const RULES = [
  {
    id: 'no-yield',
    severity: 'error',
    pattern: /\byields?\b/i,
    message: 'Forbidden public copy term "yield" (use "Blessings", "Devotion Rewards", or "Effort rewards").',
  },
  {
    id: 'no-returns',
    severity: 'error',
    pattern: /\b(?:returns|financial\s+returns?|investment\s+returns?|guaranteed\s+returns?|expected\s+returns?|returns?\s+on|roi|apy|apr)\b/i,
    message: 'Forbidden public financial-return phrasing (returns/ROI/APY/APR).',
  },
  {
    id: 'no-rises',
    severity: 'error',
    pattern: /\b(?:rises|rising\s+(?:token|coin|price|value)|goes?\s+up\s+in\s+value|to\s+the\s+moon|moonshot|100x|10x)\b/i,
    message: 'Forbidden appreciation/price-rise hype phrasing.',
  },
  {
    id: 'no-dollar-per-month',
    severity: 'error',
    pattern: /\$\s*(?:\/\s*(?:mo|month|week|day|yr|year)|\d[\d,.]*\s*(?:\/|per\s+)(?:mo|month|week|day|yr|year))\b/i,
    message: 'Forbidden "$/month" or dollar-rate target phrasing in public copy.',
  },
  {
    id: 'no-volatility',
    severity: 'error',
    pattern: /\bvolatil(?:e|ity)\b/i,
    message: 'Forbidden public term "volatility" / "volatile".',
  },
  {
    id: 'no-nnost',
    severity: 'error',
    pattern: /\bnnost\b/i,
    message: 'Internal term "NNOST" must not appear in public copy (use "Idea God").',
  },
  {
    id: 'no-world-faiths-locked',
    severity: 'error',
    pattern: /world\s+faiths?\s*\(\s*locked\s*\)|locked\s+world\s+faiths?/i,
    message: 'Forbidden "World Faiths (Locked)" UI framing (omit tile; state exclusion universally in ToS/FAQ).',
  },
  {
    id: 'no-price-talk',
    severity: 'error',
    pattern: /\b(?:pric(?:e|es|ed|ing)|buy\s+low|sell\s+high)\b/i,
    message: 'Forbidden "price" / "priced" / "pricing" or token-price speculation copy (use "cost in USD" / "costs shown in USD" / "activity").',
  },
  {
    id: 'no-earn',
    severity: 'error',
    pattern: /\bearn(?:s|ed|ing|ings)?\b/i,
    message: 'Say "receive" (Grace is received, never earned).',
  },
  {
    id: 'no-pump',
    severity: 'error',
    pattern: /\bpump(?:s|ed|ing)?\b/i,
    message: 'A Shrine "shines"; never "pump".',
  },
  {
    id: 'no-profit',
    severity: 'error',
    pattern: /(?<!non-|not-for-)\bprofit(?:s|able|ability)?\b/i,
    message: 'No profit language in public copy.',
  },
  {
    id: 'no-invest',
    severity: 'error',
    pattern: /\binvest(?:s|ed|ing|ment|ments|or|ors)?\b/i,
    message: 'No investment language in public copy.',
  },
  {
    id: 'no-gains',
    severity: 'error',
    pattern: /\bgains?\b/i,
    message: 'No gains language in public copy.',
  },
  {
    id: 'no-financial-promises',
    severity: 'error',
    pattern: /\b(?:guaranteed\s+(?:payout|income|upside)|passive\s+income|get\s+rich)\b/i,
    message: 'Forbidden financial promise / investment marketing phrasing.',
  },
  {
    id: 'warn-unclaimed-kami',
    severity: 'warn',
    pattern: /\bkami\b/i,
    message: 'Use "Icon" (not "Kami") for unclaimed living-person spaces pending Arhmagos Decision B (⏳A).',
  },
];

const REGEX_PRECEDING_WORDS = new Set([
  'return',
  'throw',
  'case',
  'default',
  'typeof',
  'void',
  'delete',
  'await',
  'yield',
  'in',
  'instanceof',
  'of',
  'new',
  'else',
  'do',
]);

const REGEX_PRECEDING_SINGLE_CHARS = new Set([
  '(',
  '[',
  '{',
  ',',
  ';',
  ':',
  '?',
  '=',
  '!',
  '&',
  '|',
  '^',
  '~',
  '+',
  '-',
  '*',
  '/',
  '%',
  '<',
  '>',
]);

function isIdentStart(ch) {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$';
}

function isIdentPart(ch) {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function isAllowlistedString(text) {
  const trimmed = text.trim();
  if (!trimmed) return true;
  return ALLOWLISTED_STRING_PATTERNS.some((re) => re.test(trimmed));
}

function parseIgnoreDirective(commentText, line, ignoresByLine) {
  const match = /copy-lint-ignore(?:\s*:\s*([^\n*]+))?/i.exec(commentText);
  if (!match) return;

  const rawRules = match[1]?.trim();
  const rules = rawRules
    ? new Set(
        rawRules
          .split(/[,\s]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    : null; // null => ignore all rules

  for (const targetLine of [line, line + 1]) {
    const existing = ignoresByLine.get(targetLine);
    if (existing === null) continue;
    if (rules === null) {
      ignoresByLine.set(targetLine, null);
    } else if (existing) {
      for (const r of rules) existing.add(r);
    } else {
      ignoresByLine.set(targetLine, new Set(rules));
    }
  }
}

function isRuleIgnored(ruleId, line, ignoresByLine) {
  if (!ignoresByLine.has(line)) return false;
  const entry = ignoresByLine.get(line);
  return entry === null || entry.has(ruleId);
}

function pushLineSplitSegments(text, startLine, kind, segments) {
  if (!text) return;
  const parts = text.split('\n');
  for (let idx = 0; idx < parts.length; idx += 1) {
    const piece = parts[idx];
    if (piece.trim().length > 0) {
      segments.push({ text: piece, line: startLine + idx, kind });
    }
  }
}

/**
 * Extracts user-facing / scannable text segments from prose (.md/.html/.txt)
 * or JS/TS/JSX/TSX source files while stripping comments, regex literals,
 * and import/export module specifiers.
 */
export function extractScannableSegments(content, filePath = '') {
  const ext = path.extname(filePath).toLowerCase();
  const ignoresByLine = new Map();
  const segments = [];

  if (!CODE_EXTENSIONS.has(ext)) {
    const lines = content.split(/\r?\n/);
    let inHtmlComment = false;
    for (let idx = 0; idx < lines.length; idx += 1) {
      const lineNum = idx + 1;
      let line = lines[idx];

      // Handle HTML comments while preserving ignore directives
      let cleaned = '';
      let pos = 0;
      while (pos < line.length) {
        if (inHtmlComment) {
          const endIdx = line.indexOf('-->', pos);
          if (endIdx === -1) {
            parseIgnoreDirective(line.slice(pos), lineNum, ignoresByLine);
            pos = line.length;
          } else {
            parseIgnoreDirective(line.slice(pos, endIdx), lineNum, ignoresByLine);
            inHtmlComment = false;
            pos = endIdx + 3;
          }
        } else {
          const startIdx = line.indexOf('<!--', pos);
          if (startIdx === -1) {
            cleaned += line.slice(pos);
            pos = line.length;
          } else {
            cleaned += line.slice(pos, startIdx);
            const endIdx = line.indexOf('-->', startIdx + 4);
            if (endIdx === -1) {
              parseIgnoreDirective(line.slice(startIdx + 4), lineNum, ignoresByLine);
              inHtmlComment = true;
              pos = line.length;
            } else {
              parseIgnoreDirective(line.slice(startIdx + 4, endIdx), lineNum, ignoresByLine);
              pos = endIdx + 3;
            }
          }
        }
      }

      if (cleaned.trim().length > 0) {
        segments.push({ text: cleaned, line: lineNum, kind: PROSE_EXTENSIONS.has(ext) ? 'prose' : 'text' });
      }
    }
    return { segments, ignoresByLine };
  }

  const allowJsx = JSX_EXTENSIONS.has(ext);
  const len = content.length;
  let i = 0;
  let line = 1;
  let canPrecedeRegex = true;
  let prevWord = '';
  let prevPrevWord = '';
  let inImportOrExportStatement = false;
  let importParensDepth = 0;

  // Stack for template literals and JSX elements/expressions:
  // { type: 'template', braceDepth: 0 }
  // { type: 'jsx-open', tagName: string }
  // { type: 'jsx-children', tagName: string }
  // { type: 'jsx-expr', braceDepth: 1 }
  const modeStack = [];

  const topMode = () => (modeStack.length > 0 ? modeStack[modeStack.length - 1] : null);

  function recordWord(word) {
    prevPrevWord = prevWord;
    prevWord = word;
    if (word === 'import' || word === 'export') {
      inImportOrExportStatement = true;
    }
    canPrecedeRegex = REGEX_PRECEDING_WORDS.has(word);
  }

  function advanceChar() {
    const ch = content[i];
    if (ch === '\n') line += 1;
    i += 1;
    return ch;
  }

  function readTemplateQuasi() {
    const startLine = line;
    let buf = '';
    while (i < len) {
      const ch = content[i];
      if (ch === '\\') {
        advanceChar();
        if (i < len) {
          const escaped = advanceChar();
          buf += escaped === 'n' ? '\n' : escaped;
        }
        continue;
      }
      if (ch === '`') {
        advanceChar();
        pushLineSplitSegments(buf, startLine, 'template', segments);
        canPrecedeRegex = false;
        prevWord = '';
        return;
      }
      if (ch === '$' && content[i + 1] === '{') {
        advanceChar();
        advanceChar();
        pushLineSplitSegments(buf, startLine, 'template', segments);
        modeStack.push({ type: 'template', braceDepth: 1 });
        canPrecedeRegex = true;
        prevWord = '';
        return;
      }
      buf += advanceChar();
    }
    pushLineSplitSegments(buf, startLine, 'template', segments);
  }

  while (i < len) {
    const currentMode = topMode();

    // Inside JSX children: extract plain text until '<' or '{'
    if (currentMode && currentMode.type === 'jsx-children') {
      const startLine = line;
      let textBuf = '';
      while (i < len && content[i] !== '<' && content[i] !== '{') {
        textBuf += advanceChar();
      }
      pushLineSplitSegments(textBuf, startLine, 'jsx', segments);
      if (i >= len) break;

      if (content[i] === '{') {
        advanceChar();
        modeStack.push({ type: 'jsx-expr', braceDepth: 1 });
        canPrecedeRegex = true;
        prevWord = '';
        continue;
      }

      // content[i] === '<'
      if (content[i + 1] === '/') {
        // Closing JSX tag: </Tag> or </>
        advanceChar(); // <
        advanceChar(); // /
        while (i < len && content[i] !== '>') {
          advanceChar();
        }
        if (i < len && content[i] === '>') advanceChar();
        modeStack.pop();
        canPrecedeRegex = false;
        prevWord = '';
        continue;
      }

      if (content[i + 1] === '>') {
        // Nested Fragment <>
        advanceChar();
        advanceChar();
        modeStack.push({ type: 'jsx-children', tagName: '' });
        continue;
      }

      if (isIdentStart(content[i + 1] ?? '')) {
        advanceChar(); // <
        let tagName = '';
        while (i < len && (isIdentPart(content[i]) || content[i] === '.')) {
          tagName += advanceChar();
        }
        modeStack.push({ type: 'jsx-open', tagName });
        canPrecedeRegex = true;
        prevWord = '';
        continue;
      }

      // Literal '<' character inside JSX text
      advanceChar();
      continue;
    }

    const ch = content[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      advanceChar();
      continue;
    }

    // Line comment
    if (ch === '/' && content[i + 1] === '/') {
      const commentLine = line;
      advanceChar();
      advanceChar();
      let comment = '';
      while (i < len && content[i] !== '\n') {
        comment += advanceChar();
      }
      parseIgnoreDirective(comment, commentLine, ignoresByLine);
      continue;
    }

    // Block comment
    if (ch === '/' && content[i + 1] === '*') {
      const commentLine = line;
      advanceChar();
      advanceChar();
      let comment = '';
      while (i < len && !(content[i] === '*' && content[i + 1] === '/')) {
        comment += advanceChar();
      }
      if (i < len) {
        advanceChar();
        advanceChar();
      }
      parseIgnoreDirective(comment, commentLine, ignoresByLine);
      continue;
    }

    // String literal ('...' or "...")
    if (ch === '\'' || ch === '"') {
      const quote = advanceChar();
      const startLine = line;
      let str = '';
      while (i < len) {
        const c = content[i];
        if (c === '\\') {
          advanceChar();
          if (i < len) {
            const esc = advanceChar();
            str += esc === 'n' ? '\n' : esc;
          }
          continue;
        }
        if (c === quote) {
          advanceChar();
          break;
        }
        str += advanceChar();
      }

      const isModuleSpecifier =
        (inImportOrExportStatement && (prevWord === 'from' || prevWord === 'import')) ||
        (prevWord === '(' && prevPrevWord === 'import');

      if (!isModuleSpecifier && !isAllowlistedString(str)) {
        pushLineSplitSegments(str, startLine, 'string', segments);
      }
      canPrecedeRegex = false;
      prevWord = '';
      if (inImportOrExportStatement && importParensDepth === 0 && (prevWord === '' || prevWord === 'from')) {
        // Statement ends on semicolon or newline below
      }
      continue;
    }

    // Template literal
    if (ch === '`') {
      advanceChar();
      readTemplateQuasi();
      continue;
    }

    // Regex literal
    if (ch === '/' && canPrecedeRegex && !(currentMode && currentMode.type === 'jsx-open')) {
      advanceChar();
      let inCharClass = false;
      while (i < len) {
        const c = content[i];
        if (c === '\\') {
          advanceChar();
          if (i < len) advanceChar();
          continue;
        }
        if (c === '[') {
          inCharClass = true;
          advanceChar();
          continue;
        }
        if (c === ']' && inCharClass) {
          inCharClass = false;
          advanceChar();
          continue;
        }
        if (c === '/' && !inCharClass) {
          advanceChar();
          break;
        }
        if (c === '\n') break;
        advanceChar();
      }
      while (i < len && ((content[i] >= 'a' && content[i] <= 'z') || (content[i] >= 'A' && content[i] <= 'Z'))) {
        advanceChar();
      }
      canPrecedeRegex = false;
      prevWord = '';
      continue;
    }

    // Inside JSX opening tag (<Tag ... > or <Tag ... />)
    if (currentMode && currentMode.type === 'jsx-open') {
      if (ch === '/' && content[i + 1] === '>') {
        advanceChar();
        advanceChar();
        modeStack.pop();
        canPrecedeRegex = false;
        prevWord = '';
        continue;
      }
      if (ch === '>') {
        advanceChar();
        const tag = modeStack.pop();
        modeStack.push({ type: 'jsx-children', tagName: tag.tagName });
        continue;
      }
      if (ch === '{') {
        advanceChar();
        modeStack.push({ type: 'jsx-expr', braceDepth: 1 });
        canPrecedeRegex = true;
        prevWord = '';
        continue;
      }
    }

    // JSX Opening tag start from normal JS / JSX expression
    if (allowJsx && ch === '<' && canPrecedeRegex) {
      if (content[i + 1] === '>') {
        advanceChar();
        advanceChar();
        modeStack.push({ type: 'jsx-children', tagName: '' });
        continue;
      }
      if (isIdentStart(content[i + 1] ?? '')) {
        // Confirm tag delimiter is whitespace, '>', '/', or newline (never '<T,>' generic)
        let look = i + 1;
        while (look < len && (isIdentPart(content[look]) || content[look] === '.')) {
          look += 1;
        }
        const afterTag = content[look] ?? '';
        const isSelfClosingOrSpace =
          afterTag === ' ' ||
          afterTag === '\t' ||
          afterTag === '\r' ||
          afterTag === '\n' ||
          afterTag === '>' ||
          afterTag === '/';
        if (isSelfClosingOrSpace) {
          advanceChar(); // <
          let tagName = '';
          while (i < len && (isIdentPart(content[i]) || content[i] === '.')) {
            tagName += advanceChar();
          }
          modeStack.push({ type: 'jsx-open', tagName });
          canPrecedeRegex = true;
          prevWord = '';
          continue;
        }
      }
    }

    // Braces for template interpolation or JSX expression
    if (ch === '{') {
      advanceChar();
      if (currentMode && (currentMode.type === 'template' || currentMode.type === 'jsx-expr')) {
        currentMode.braceDepth += 1;
      }
      canPrecedeRegex = true;
      prevWord = '';
      continue;
    }

    if (ch === '}') {
      advanceChar();
      if (currentMode && (currentMode.type === 'template' || currentMode.type === 'jsx-expr')) {
        currentMode.braceDepth -= 1;
        if (currentMode.braceDepth === 0) {
          const popped = modeStack.pop();
          if (popped.type === 'template') {
            readTemplateQuasi();
          } else {
            canPrecedeRegex = false;
            prevWord = '';
          }
          continue;
        }
      }
      canPrecedeRegex = false;
      prevWord = '';
      continue;
    }

    // Identifiers / keywords
    if (isIdentStart(ch)) {
      let word = '';
      while (i < len && isIdentPart(content[i])) {
        word += advanceChar();
      }
      recordWord(word);
      continue;
    }

    // Numbers
    if (ch >= '0' && ch <= '9') {
      while (i < len && (isIdentPart(content[i]) || content[i] === '.')) {
        advanceChar();
      }
      canPrecedeRegex = false;
      prevWord = '';
      continue;
    }

    // Operators & punctuation
    if (ch === '=' && content[i + 1] === '>') {
      advanceChar();
      advanceChar();
      canPrecedeRegex = true;
      prevWord = '=>';
      continue;
    }

    if (ch === '+' && content[i + 1] === '+') {
      advanceChar();
      advanceChar();
      canPrecedeRegex = false;
      prevWord = '';
      continue;
    }
    if (ch === '-' && content[i + 1] === '-') {
      advanceChar();
      advanceChar();
      canPrecedeRegex = false;
      prevWord = '';
      continue;
    }

    if (inImportOrExportStatement) {
      if (ch === '(') importParensDepth += 1;
      else if (ch === ')' && importParensDepth > 0) importParensDepth -= 1;
      else if (ch === ';') inImportOrExportStatement = false;
    }

    if (ch === '(') {
      prevPrevWord = prevWord;
      prevWord = '(';
    } else {
      prevWord = '';
    }
    canPrecedeRegex = REGEX_PRECEDING_SINGLE_CHARS.has(ch);
    advanceChar();
  }

  return { segments, ignoresByLine };
}

/**
 * Lints a single file's content against Freeze v1.10 rules.
 * @returns {Array<{file: string, line: number, column: number, ruleId: string, severity: 'error'|'warn', match: string, message: string, excerpt: string}>}
 */
export function lintContent(content, filePath = '<inline>') {
  const { segments, ignoresByLine } = extractScannableSegments(content, filePath);
  const findings = [];
  const seen = new Set();

  for (const seg of segments) {
    for (const rule of RULES) {
      if (isRuleIgnored(rule.id, seg.line, ignoresByLine)) {
        continue;
      }
      const globalRe = new RegExp(rule.pattern.source, rule.pattern.flags.includes('g') ? rule.pattern.flags : `${rule.pattern.flags}g`);
      let m;
      while ((m = globalRe.exec(seg.text)) !== null) {
        const col = m.index + 1;
        const dedupKey = `${filePath}:${seg.line}:${rule.id}:${col}`;
        if (!seen.has(dedupKey)) {
          seen.add(dedupKey);
          findings.push({
            file: filePath,
            line: seg.line,
            column: col,
            ruleId: rule.id,
            severity: rule.severity,
            match: m[0],
            message: rule.message,
            excerpt: seg.text.trim().slice(0, 140),
          });
        }
        if (m[0].length === 0) {
          globalRe.lastIndex += 1;
        }
      }
    }
  }

  findings.sort((a, b) => a.line - b.line || a.column - b.column || a.ruleId.localeCompare(b.ruleId));
  return findings;
}

function shouldSkipFile(relPath) {
  const normalized = relPath.replace(/\\/g, '/');
  return SKIP_FILE_PATTERNS.some((re) => re.test(normalized));
}

function walkDir(dirPath, rootDir, outFiles) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkDir(full, rootDir, outFiles);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!CODE_EXTENSIONS.has(ext) && !PROSE_EXTENSIONS.has(ext)) continue;
      const rel = path.relative(rootDir, full);
      if (!shouldSkipFile(rel)) {
        outFiles.push(full);
      }
    }
  }
}

/**
 * Resolves target files/directories relative to `rootDir`, silently skipping
 * default targets that have not yet been scaffolded on the current branch.
 */
export function collectFiles(targetPaths = DEFAULT_TARGET_PATHS, rootDir = process.cwd()) {
  const files = [];
  const seen = new Set();

  for (const rawTarget of targetPaths) {
    const resolved = path.isAbsolute(rawTarget) ? rawTarget : path.resolve(rootDir, rawTarget);
    if (!fs.existsSync(resolved)) continue;
    const stat = fs.statSync(resolved);
    if (stat.isFile()) {
      const rel = path.relative(rootDir, resolved);
      if (!shouldSkipFile(rel) && !seen.has(resolved)) {
        seen.add(resolved);
        files.push(resolved);
      }
    } else if (stat.isDirectory()) {
      const collected = [];
      walkDir(resolved, rootDir, collected);
      for (const f of collected) {
        if (!seen.has(f)) {
          seen.add(f);
          files.push(f);
        }
      }
    }
  }

  files.sort();
  return files;
}

export function lintTargets({
  paths = DEFAULT_TARGET_PATHS,
  rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'),
} = {}) {
  const files = collectFiles(paths, rootDir);
  const findings = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const displayPath = path.relative(rootDir, file).startsWith('..') ? file : path.relative(rootDir, file);
    findings.push(...lintContent(content, displayPath));
  }

  const errors = findings.filter((f) => f.severity === 'error');
  const warnings = findings.filter((f) => f.severity === 'warn');

  return {
    rootDir,
    filesScanned: files.length,
    files: files.map((f) => (path.relative(rootDir, f).startsWith('..') ? f : path.relative(rootDir, f))),
    findings,
    errorCount: errors.length,
    warningCount: warnings.length,
  };
}

function parseCliArgs(argv) {
  const paths = [];
  let json = false;
  let strict = false;
  let quiet = false;
  let rootDir;

  for (let idx = 0; idx < argv.length; idx += 1) {
    const arg = argv[idx];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--strict') {
      strict = true;
    } else if (arg === '--quiet') {
      quiet = true;
    } else if (arg === '--paths' && idx + 1 < argv.length) {
      idx += 1;
      for (const p of argv[idx].split(',')) {
        if (p.trim()) paths.push(p.trim());
      }
    } else if (arg.startsWith('--paths=')) {
      for (const p of arg.slice('--paths='.length).split(',')) {
        if (p.trim()) paths.push(p.trim());
      }
    } else if (arg === '--root' && idx + 1 < argv.length) {
      idx += 1;
      rootDir = path.resolve(argv[idx]);
    } else if (!arg.startsWith('-')) {
      paths.push(arg);
    }
  }

  const hasExplicitPaths = paths.length > 0;
  return {
    paths: hasExplicitPaths ? paths : DEFAULT_TARGET_PATHS,
    json,
    strict,
    quiet,
    rootDir: rootDir ?? (hasExplicitPaths ? process.cwd() : undefined),
  };
}

export function runCli(argv = process.argv.slice(2)) {
  const opts = parseCliArgs(argv);
  const report = lintTargets({
    paths: opts.paths,
    ...(opts.rootDir ? { rootDir: opts.rootDir } : {}),
  });
  const failed = report.errorCount > 0 || (opts.strict && report.warningCount > 0);

  if (opts.json) {
    process.stdout.write(`${JSON.stringify({ ...report, strict: opts.strict, passed: !failed }, null, 2)}\n`);
  } else if (!opts.quiet || failed || report.warningCount > 0) {
    for (const f of report.findings) {
      const level = f.severity === 'error' ? 'ERROR' : 'WARN ';
      process.stdout.write(`[${level}] ${f.file}:${f.line}:${f.column} (${f.ruleId}) "${f.match}" — ${f.message}\n`);
    }
    const status = failed ? 'FAIL' : 'PASS';
    process.stdout.write(
      `[copy-lint] ${status}: ${report.filesScanned} file(s) scanned, ${report.errorCount} error(s), ${report.warningCount} warning(s).\n`
    );
  }

  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = runCli();
}
