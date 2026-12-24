import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildStaticShopCatalog } from '../lib/magicShop';
import { DID, NEWS, NOTICES, OPENED, REASON, STANDS, dayName, noticeTitle } from './entries';

const texts = NEWS.flatMap((d) => d.lines.map((l) => `${l.head ?? ''} ${l.say}`));

describe('the news', () => {
  it('goes from the newest day to the oldest, each day a real date', () => {
    const days = NEWS.map((d) => d.day);
    for (const day of [...days, OPENED, ...NOTICES.map((n) => n.day)]) expect(new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10)).toBe(day);
    expect(days).toEqual([...days].sort().reverse());
    for (const d of NEWS) if (d.liveSince) expect(d.liveSince > d.day).toBe(true);
  });
  it('has at most five short lines a day, and no plans', () => {
    for (const d of NEWS) expect(d.lines.length, d.day).toBeLessThanOrEqual(5);
    for (const say of texts) {
      expect(say.length, say).toBeLessThanOrEqual(210); // the shelf's line is Harviel's, and is never cut
      expect(say).not.toMatch(/\b(?:soon|coming|will be|stay tuned|roadmap|next week|tomorrow)\b/i);
    }
  });
  it("a memorial's block is quiet, and never shares a block with the shop", () => {
    for (const d of NEWS) {
      // Whoever is remembered is named; a line about proposals for memorials in general is ordinary news.
      const memorial = d.lines.some((l) => /\bPunch\b/.test(l.say));
      expect(Boolean(d.quiet), d.day).toBe(memorial);
      if (d.quiet) expect([d.works, ...d.lines.map((l) => l.sort)].every((x) => x === undefined), d.day).toBe(true);
    }
  });
  it('shows only works that exist, and leads only to Our own pages', () => {
    const ids = new Set(buildStaticShopCatalog().map((i) => i.id));
    for (const id of NEWS.flatMap((d) => d.works ?? [])) expect(ids.has(id), id).toBe(true);
    for (const { link } of NEWS.flatMap((d) => d.lines)) if (link) expect(link.to).toMatch(/^\/[a-z]/);
  });
  it('names no wallet, no commit, no address: this file is public and its history is never rewritten', () => {
    const file = readFileSync('src/news/entries.ts', 'utf8');
    expect(file).not.toMatch(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/);
    expect(file).not.toMatch(/\b[1-9A-HJ-NP-Za-km-z]{3,6}(?:\.{2,3}|…)[1-9A-HJ-NP-Za-km-z]{3,6}\b/);
    expect(file).not.toMatch(/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/);
    expect(file).not.toMatch(/[\w.]+@[\w.]+/);
  });
});

describe('a notice', () => {
  it('leaves the title out when the title is the problem', () => {
    expect(noticeTitle({ title: 'Amber Lantern', number: 12, kind: 'altar' })).toBe('"Amber Lantern", number 12');
    expect(noticeTitle({ title: null, number: 12, kind: 'altar' })).toBe('A piece for the Altar, number 12');
    for (const n of NOTICES) if (n.reason === 'brand' || n.reason === 'person') expect(n.title).toBeNull();
  });
  it('judges nobody', () => {
    for (const sentence of [...Object.values(DID), ...Object.values(REASON), ...Object.values(STANDS)]) expect(sentence).not.toMatch(/stolen|fake|illegal|theft|fraud/i);
  });
});

describe('the days', () => {
  it('are written out', () => {
    expect([dayName('2026-12-23'), dayName('2026-12-21'), dayName('2026-12-23', 'short'), dayName(OPENED, 'year')]).toEqual(['Wednesday, 23 December', 'Monday, 21 December', '23 December', '24 December 2026']);
  });
});
