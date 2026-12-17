import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MOMENTS_CATALOG,
  findMomentBySlug,
  readMomentVigilState,
  saveMomentVigilState,
  verifyMemorialProposal,
} from './moments';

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
});
