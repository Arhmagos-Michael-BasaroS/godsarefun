/// <reference types="node" />
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEMO_CARDS,
  MAX_SHOW_ALL_PER_TIER,
  applyTierDisplayConfig,
  createDefaultTierDisplayConfig,
  createInitialRingBuffer,
  getTierPortalEndpoints,
  getTotalPoolSize,
  injectCardToShelfQueue,
  injectOfferingAtNext,
  makeDemoCard,
  makeDemoOffering,
  nextInLine,
  sampleVisibleTierSlots,
  stepRingBuffer,
  wrapIndex,
} from './ringBuffer';

describe('ringBuffer 366-NFT pool', () => {
  it('initializes exactly 366 virtualized items across tiers, shelves, pedestals, and decor', () => {
    const buf = createInitialRingBuffer('shrine');
    expect(getTotalPoolSize(buf)).toBe(366);
    expect(buf.tiers.upper.items).toHaveLength(100);
    expect(buf.tiers.mid.items).toHaveLength(100);
    expect(buf.tiers.front.items).toHaveLength(100);
    expect(buf.shelfQueue).toHaveLength(60);
    expect(buf.shelfSlots).toHaveLength(12);
  });

  it('wraps indices safely for negative and overflowing values', () => {
    expect(wrapIndex(-1, 100)).toBe(99);
    expect(wrapIndex(105, 100)).toBe(5);
    expect(wrapIndex(0, 0)).toBe(0);
  });

  it('injects a custom offering at headPos + 1 and updates visible slots', () => {
    const buf = createInitialRingBuffer('shrine');
    buf.tiers.front.headPos = 10;
    const insertedAt = injectOfferingAtNext(
      buf,
      'front',
      makeDemoOffering(999, 'CustomTest'),
    );
    expect(insertedAt).toBe(11);
    expect(buf.tiers.front.items).toHaveLength(101);
    expect(buf.tiers.front.items[11].id).toContain('customtest-999');

    const visible = sampleVisibleTierSlots(buf.tiers.front, 'photoreal', 'universal');
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.length).toBeLessThanOrEqual(buf.tiers.front.visibleSlots);
  });

  it('names the pieces just outside a moving line, on both sides, so their models can load before they show', () => {
    const { front } = createInitialRingBuffer('shrine').tiers;
    front.headPos = 0.4;
    const seen = sampleVisibleTierSlots(front, 'photoreal', 'universal').map((slot) => slot.itemIndex);
    const next = nextInLine(front, 2).map((o) => front.items.indexOf(o));
    expect(next.sort((x, y) => x - y)).toEqual([front.visibleSlots, front.visibleSlots + 1, 98, 99]);
    expect(next.filter((i) => seen.includes(i))).toEqual([]);

    // Wherever the line goes in the next second, each new piece was named before.
    const named = new Set([...seen, ...next]);
    front.headPos = 1.4;
    for (const slot of sampleVisibleTierSlots(front, 'photoreal', 'universal')) expect(named.has(slot.itemIndex)).toBe(true);
    front.items = [];
    expect(nextInLine(front)).toEqual([]);
  });

  it('pauses tier motion when hovered and advances shelf prime timers', () => {
    const buf = createInitialRingBuffer('shrine');
    const before = buf.tiers.upper.headPos;
    buf.tiers.upper.isHovered = true;
    stepRingBuffer(buf, 1.0, false, 'universal_museum', 'universal');
    expect(buf.tiers.upper.headPos).toBe(before);

    buf.shelfSlots[0].timerSec = buf.shelfSlots[0].periodSec;
    stepRingBuffer(buf, 0.5, false, 'universal_museum', 'universal');
    expect(['out', 'in']).toContain(buf.shelfSlots[0].phase);

    injectCardToShelfQueue(buf, makeDemoCard(777, 'Injected'));
    expect(buf.shelfQueue).toHaveLength(61);
  });

  it('pauses drift and renders up to MAX_SHOW_ALL_PER_TIER at alpha=1 when displayMode is all', () => {
    const buf = createInitialRingBuffer('altar');
    const cfg = createDefaultTierDisplayConfig();
    cfg.upper = { displayMode: 'all', visibleSlots: 99 }; // clamped cleanly
    cfg.mid = { displayMode: 'stream', visibleSlots: 8 };
    applyTierDisplayConfig(buf, cfg);

    expect(buf.tiers.upper.visibleSlots).toBe(12);
    expect(buf.tiers.mid.visibleSlots).toBe(8);

    const beforeHead = buf.tiers.upper.headPos;
    stepRingBuffer(buf, 1.5, false, 'universal_museum', 'universal');
    expect(buf.tiers.upper.headPos).toBe(beforeHead);

    const allSlots = sampleVisibleTierSlots(buf.tiers.upper, 'universal_museum', 'universal');
    expect(allSlots).toHaveLength(MAX_SHOW_ALL_PER_TIER);
    for (const s of allSlots) {
      expect(s.alpha).toBe(1);
      expect(Math.abs(s.worldX)).toBeLessThanOrEqual(buf.tiers.upper.halfWidth + 1e-6);
    }

    const portals = getTierPortalEndpoints(buf.tiers.upper);
    expect(portals.left).toEqual([-buf.tiers.upper.halfWidth, 0.811, -0.6]);
    expect(portals.right).toEqual([buf.tiers.upper.halfWidth, 0.811, -0.6]);
  });

  it('reports exact physical surface heights on portal endpoints and attenuated stream edges', () => {
    const shrineBuf = createInitialRingBuffer('shrine');
    const templeBuf = createInitialRingBuffer('temple');
    expect(getTierPortalEndpoints(templeBuf.tiers.mid).left[1]).toBe(1.04);
    expect(getTierPortalEndpoints(templeBuf.tiers.front).left[1]).toBe(0.48);
    expect(shrineBuf.tiers.upper.yOffset).toBeCloseTo(0.905 * 1.38, 4);

    shrineBuf.tiers.front.headPos += 0.35;
    const streamSlots = sampleVisibleTierSlots(shrineBuf.tiers.front, 'photoreal', 'universal');
    expect(streamSlots.length).toBeGreaterThan(0);
    for (const s of streamSlots) {
      expect(Math.abs(s.worldX)).toBeLessThanOrEqual(shrineBuf.tiers.front.halfWidth + 1e-6);
    }
    const edgeMinAlpha = Math.min(...streamSlots.map((s) => s.alpha));
    expect(edgeMinAlpha).toBeLessThan(1);
  });
});

describe('placing an offering where the eye is', () => {
  it('puts it in the middle of the visible line', () => {
    const buf = createInitialRingBuffer('shrine');
    const tier = buf.tiers.front;
    tier.headPos = 10.4;
    const idx = injectOfferingAtNext(buf, 'front', { id: 'mine', kind: 'candle' }, Math.floor(tier.visibleSlots / 2));
    const seen = sampleVisibleTierSlots(tier, 'photoreal', 'universal').find((v) => v.item.id === 'mine');
    expect(tier.items[idx].id).toBe('mine');
    expect(seen?.alpha).toBeGreaterThan(0.9);
    expect(Math.abs((seen?.u ?? 0) - 0.5)).toBeLessThan(0.15);
  });
});

describe('the demo collection', () => {
  it('has a picture for every card', () => {
    for (const c of DEMO_CARDS) expect(existsSync(resolve(__dirname, `../../public${c.imageUri}`)), c.name).toBe(true);
    for (let id = 1; id < 70; id++) expect(makeDemoCard(id, 'x').imageUri).toMatch(/^\/cards\//);
  });
});
