import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildKeyShelf } from './atalismanKeys';
import { buildStaticShopCatalog } from './magicShop';
import { PALETTES, parsePalette, readPalette } from './palettes';

const css = readFileSync('src/styles/palettes.css', 'utf8');
const block = (selector: string) => {
  const body = css.split(`\n${selector} {`)[1]?.split('\n}')[0] ?? '';
  return Object.fromEntries([...body.matchAll(/--c-([a-z-]+): (\d+ \d+ \d+);/g)].map((m) => [m[1], m[2].split(' ').map(Number)]));
};
const base = block(':root');
const palettes = PALETTES.map(({ id }) => ({ id, c: { ...base, ...(id === 'vigil' ? {} : block(`:root[data-palette='${id}']`)) } }));

const light = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('palettes', () => {
  it('every palette in the list has its colours, and no colours lack a name in the list', () => {
    const inCss = new Set([...css.matchAll(/data-palette='([a-z]+)'/g)].map((m) => m[1]));
    expect([...inCss].sort()).toEqual(PALETTES.map((p) => p.id).filter((id) => id !== 'vigil').sort());
    for (const { id } of PALETTES.slice(1)) expect(Object.keys(block(`:root[data-palette='${id}']`)).filter((k) => !(k in base)), id).toEqual([]);
  });

  it.each(palettes)('$id: text is readable on every surface', ({ c }) => {
    for (const on of ['deep', 'well', 'panel', 'raised', 'glow']) {
      for (const ink of ['text', 'soft', 'muted', 'accent', 'bright-text', 'title', 'good-text', 'info', 'info-text', 'bad-text', 'violet-text']) {
        expect(contrast(c[ink], c[on]), `${ink} on ${on}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const end of ['fill', 'bright', 'second']) {
      expect(contrast(c['on-accent'], c[end]), `button text on ${end}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(c['good-text'], c['good-deep']), 'good chip').toBeGreaterThanOrEqual(4.5);
  });

  it('no style file writes a colour by hand, except labels that lie on photographs', () => {
    const LABELS = /#(7c3aed|c026d3|0d9488|0e7490|ecfeff|f3e8ff|fbbf24|160e1d)\b|rgba\((70, 52, 20|91, 33, 182), /g;
    for (const f of readdirSync('src/styles').filter((n) => n.endsWith('.css') && n !== 'palettes.css')) {
      const left = readFileSync(`src/styles/${f}`, 'utf8').replace(LABELS, '').match(/#[0-9a-fA-F]{3,8}\b(?=[;,)\s])|rgba?\(\s*\d[^)]*\)/g);
      expect(left, f).toBeNull();
    }
  });

  it('dark button text never lies on the accent itself, which is ink in the light palette', () => {
    for (const f of ['global', 'shell', 'shop']) {
      for (const [, rule] of readFileSync(`src/styles/${f}.css`, 'utf8').matchAll(/\{([^{}]*)\}/g)) {
        if (/[^-]color: rgb\(var\(--c-on-accent\)\)/.test(rule)) expect(rule, f).not.toMatch(/background[^;]*(--accent-gold|--c-accent\)\))/);
      }
    }
  });

  it('every studio picture also exists cut out, so the palette shows behind it', () => {
    for (const { pictureUri } of [...buildStaticShopCatalog(), ...buildKeyShelf()]) {
      const cut = pictureUri!.replace(/^\/thumbs\/(thumb_\w+)\.jpg$/, '/thumbs/cut/$1.webp');
      expect(cut).toMatch(/\.webp$/);
      expect(existsSync(`public${cut}`), cut).toBe(true);
    }
  });

  it('remembers a choice, and falls back to Vigil Gold', () => {
    expect(readPalette({ getItem: () => 'jade' })).toBe('jade');
    for (const raw of [null, '', 'toString', '<x>']) expect(parsePalette(raw)).toBe('vigil');
    expect(readPalette({ getItem: () => { throw new Error('blocked'); } })).toBe('vigil');
    expect(readFileSync('index.html', 'utf8')).toContain("getItem('gaf.palette')");
  });
});
