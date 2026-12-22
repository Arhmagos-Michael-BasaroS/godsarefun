import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MOMENTS_CATALOG,
  momentPictureUri,
  findMomentBySlug,
  readMomentVigilState,
  saveMomentVigilState,
  verifyMemorialProposal,
} from './moments';
import { ownLoopUri } from './spaceLook';

describe('Moments & Event Memorials v1.15', () => {
  it('ships all 4 Wave-1 Cultural Moments and the Punch Quiet Memorial with verified hero GLBs', () => {
    expect(MOMENTS_CATALOG.length).toBe(5);
    const slugs = new Set(MOMENTS_CATALOG.map((m) => m.slug));
    expect(slugs.size).toBe(5);

    const punch = findMomentBySlug('punch-vigil');
    expect(punch).toBeDefined();
    expect(punch?.mode).toBe('memorial');
    expect(punch?.quietListLocked).toBe(true);
    expect(punch?.sources.length).toBeGreaterThanOrEqual(2);
    // A source is an article about the event, never a news site's front page or section.
    for (const { url } of punch!.sources) {
      expect(new URL(url).pathname.length).toBeGreaterThan(20);
    }
    expect(new Set(punch!.sources.map((s) => new URL(s.url).hostname)).size).toBe(punch!.sources.length);

    const publicDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../public');
    for (const item of MOMENTS_CATALOG) {
      expect(item.statueUri.startsWith('/models/heroes/')).toBe(true);
      expect(existsSync(resolve(publicDir, item.statueUri.slice(1)))).toBe(true);
    }
  });

  it('requires >= 2 distinct https domains for Quiet Event Memorials', () => {
    const valid = verifyMemorialProposal({
      title: 'Community Dog Tribute',
      summary: 'Holding a peaceful still vigil lantern in remembrance across our community sanctuary.',
      mode: 'memorial',
      sourceUrls: ['https://reuters.com/world/story', 'https://www.apnews.com/article/story'],
    });
    expect(valid.valid).toBe(true);
    expect(valid.distinctHosts).toEqual(['reuters.com', 'apnews.com']);

    const sameHost = verifyMemorialProposal({
      title: 'Community Dog Tribute',
      summary: 'Holding a peaceful still vigil lantern in remembrance across our community sanctuary.',
      mode: 'memorial',
      sourceUrls: ['https://reuters.com/story-1', 'https://www.reuters.com/story-2'],
    });
    expect(sameHost.valid).toBe(false);
    expect(sameHost.distinctHosts.length).toBe(1);

    const singleUrl = verifyMemorialProposal({
      title: 'Single Source',
      summary: 'Attempted memorial with just one outside reference url.',
      mode: 'memorial',
      sourceUrls: ['https://apnews.com/one'],
    });
    expect(singleUrl.valid).toBe(false);
  });

  it('enforces Sacred Exclusion and Quiet List inside Cultural Moments', () => {
    expect(
      verifyMemorialProposal({
        title: 'Punch Celebration Day',
        summary: 'Tried putting a Quiet List memorial subject into cultural moment mode.',
        mode: 'moment',
        sourceUrls: [],
      }).valid
    ).toBe(false);

    expect(
      verifyMemorialProposal({
        title: 'Elon Sanctuary Moment',
        summary: 'Trying to slip a living celebrity figure into regular moments.',
        mode: 'moment',
        sourceUrls: [],
      }).valid
    ).toBe(false);
  });

  it('persists local vigil candles and notes safely', () => {
    const mem = new Map<string, string>();
    const store = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    };
    saveMomentVigilState('nihilist-penguin', { candlesAdded: 3, notes: ['Peace'], userProposals: [] }, store);
    const loaded = readMomentVigilState('nihilist-penguin', store);
    expect(loaded.candlesAdded).toBe(3);
    expect(loaded.notes).toEqual(['Peace']);
  });

  it('carries no counts and no visitor notes of its own: those come only from visitors', () => {
    for (const m of MOMENTS_CATALOG) {
      const own = Object.entries(m).filter(([, v]) => typeof v === 'number').map(([k]) => k);
      expect(own, m.slug).toEqual([]);
      expect(Object.keys(m).filter((k) => /vigil|candle|tribute|note/i.test(k)), m.slug).toEqual([]);
    }
  });

  it("refuses a news site's front page as a source", () => {
    const res = verifyMemorialProposal({
      title: 'A quiet event',
      summary: 'A memorial proposal with two front pages instead of articles.',
      mode: 'memorial',
      sourceUrls: ['https://www.reuters.com/', 'https://apnews.com/'],
    });
    expect(res.valid).toBe(false);
    expect(res.distinctHosts).toEqual([]);
  });
});

describe('the cards on /m', () => {
  it('the Worker names the same statues as the site', () => {
    const worker = readFileSync('../worker/src/eternal.ts', 'utf8');
    for (const m of MOMENTS_CATALOG) expect(worker, m.slug).toContain(`'${m.statueUri}'`);
  });

  it('every light Moment has its own loop on disk; a memorial has none, it stays still', () => {
    for (const m of MOMENTS_CATALOG) expect(existsSync(`public${ownLoopUri(momentPictureUri(m.slug))}`), m.slug).toBe(m.mode !== 'memorial');
  });

  it('every Moment has its own picture on disk, and no two share one', () => {
    const pictures = MOMENTS_CATALOG.map((m) => readFileSync(`public${momentPictureUri(m.slug)}`).toString('base64'));
    expect(new Set(pictures).size).toBe(MOMENTS_CATALOG.length);
  });
});
