import { describe, expect, it } from 'vitest';
import { buildRealRingBuffer, cardFromRelic, catalogIdFor } from './realItems';
import { sampleVisibleTierSlots, stepRingBuffer, type TierKey } from './ringBuffer';
import type { AltarRelicItem, ShrineOffering } from './types';

const offering = (n: number, extra: Partial<ShrineOffering['design']> = {}): ShrineOffering => ({
  id: `real-${n}`, design: { id: 'wax-candle', kind: 'candle', ...extra }, giver: `pilgrim${n}`, litAtMs: 1000 + n, lifetimeSec: 60,
});
const relic = (n: number, extra: Partial<AltarRelicItem> = {}): AltarRelicItem => ({ id: `relic-${n}`, name: `Relic ${n}`, slot: 'talisman', tierValue: 10, ...extra });
const TIERS: TierKey[] = ['upper', 'mid', 'front'];
const visible = (buf: ReturnType<typeof buildRealRingBuffer>) =>
  TIERS.flatMap((t) => sampleVisibleTierSlots(buf.tiers[t], 'photoreal', 'universal').map((v) => v.item));

describe('catalogIdFor', () => {
  it('keeps a known model, gives incense its censer, and leaves candles as candles', () => {
    expect(catalogIdFor({ id: 'x', kind: 'candle', catalogId: 'bol_cog_copper' })).toBe('bol_cog_copper');
    expect(catalogIdFor({ id: 'x', kind: 'candle', catalogId: 'made-up' })).toBeUndefined();
    expect(catalogIdFor({ id: 'x', kind: 'incense' })).toBe('incense_senko_censer');
    expect(catalogIdFor({ id: 'wax-candle', kind: 'candle' })).toBeUndefined();
  });
});

describe('cardFromRelic', () => {
  it('uses the NFT card when there is one, and makes one when there is not', () => {
    const card = { id: 'c', name: 'Card', tier: 'epic' as const, foil: 'spectrum' as const };
    expect(cardFromRelic(relic(1, { card }))).toMatchObject(card);
    expect(cardFromRelic(relic(2, { imageUri: 'https://x/y.png' }))).toMatchObject({ id: 'relic-2', name: 'Relic 2', imageUri: 'https://x/y.png' });
  });
});

describe('buildRealRingBuffer', () => {
  it('shows what people really gave, with the giver and the burn time', () => {
    const buf = buildRealRingBuffer('shrine', { offerings: [offering(1), offering(2)], relics: [], fill: true });
    const mine = visible(buf).filter((i) => !i.showcase);
    expect(mine.map((i) => i.id).sort()).toEqual(['real-1', 'real-2']);
    expect(mine[0]).toMatchObject({ giver: expect.stringMatching(/^pilgrim/), lifetimeSec: 60 });
  });

  it('marks every filler as showcase, so nothing pretends to be real', () => {
    const buf = buildRealRingBuffer('shrine', { offerings: [offering(1)], relics: [relic(1)], fill: true });
    for (const t of TIERS) for (const i of buf.tiers[t].items) expect(Boolean(i.showcase)).toBe(i.id !== 'real-1');
    expect(buf.pedestals.pedestalLeft).toMatchObject({ id: 'relic-1' });
    expect(buf.pedestals.pedestalLeft?.showcase).toBeFalsy();
    expect(buf.pedestals.pedestalRight?.showcase).toBe(true);
    expect(buf.shelfQueue.every((c) => c.showcase)).toBe(true);
  });

  it('without fill, an empty place stays empty', () => {
    const buf = buildRealRingBuffer('altar', { offerings: [], relics: [relic(1), relic(2), relic(3)], fill: false });
    expect(visible(buf)).toEqual([]);
    expect(buf.decor.roofCrest).toBeNull();
    expect(buf.shelfQueue.map((c) => c.id)).toEqual(['relic-3']);
    expect(buf.shelfSlots.filter((s) => s.itemIdx >= 0)).toHaveLength(1);
  });

  it('never shows one real offering twice, even when there are few', () => {
    const buf = buildRealRingBuffer('shrine', { offerings: [offering(1), offering(2), offering(3)], relics: [], fill: false });
    for (let f = 0; f < 200; f++) {
      stepRingBuffer(buf, 0.1, false);
      const ids = visible(buf).map((i) => i.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).toHaveLength(3);
    }
  });

  it('puts kept candles on the altar steps and other relics on cards', () => {
    const buf = buildRealRingBuffer('altar', { relics: [relic(1, { slot: 'candle', name: 'My Candle' }), relic(2)], fill: false });
    expect(visible(buf).map((i) => i.displayName)).toEqual(['My Candle']);
    expect(buf.pedestals.pedestalLeft?.id).toBe('relic-2');
  });

  it('stands a relic with its own model on the steps, like an offering', () => {
    const artifact = relic(3, { slot: 'relic', name: 'Artifact of the Singularity', design: { id: 'relic-3', kind: 'relic', catalogId: 'singularity_artifact' } });
    const buf = buildRealRingBuffer('altar', { relics: [artifact, relic(4)], fill: false });
    expect(visible(buf).map((i) => i.displayName)).toEqual(['Artifact of the Singularity']);
    expect(buf.pedestals.pedestalLeft?.id).toBe('relic-4');
  });

  it('the newest offerings stand in front', () => {
    const many = Array.from({ length: 20 }, (_, i) => offering(i));
    const buf = buildRealRingBuffer('shrine', { offerings: many, relics: [], fill: false });
    expect(buf.tiers.front.items.map((i) => i.id)).toContain('real-19');
    expect(buf.tiers.upper.items.map((i) => i.id)).toContain('real-0');
    expect(TIERS.reduce((n, t) => n + buf.tiers[t].items.length, 0)).toBe(20);
  });
});
