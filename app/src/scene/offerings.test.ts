/// <reference types="node" />
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  OFFERING_CATALOG,
  demoCatalogIdFor,
  designFromCatalog,
  getOfferingCatalogItem,
  meanOfferingPower,
  offeringLabel,
} from './offerings';
import { buildRealRingBuffer } from './realItems';
import { createInitialRingBuffer, makeDemoOffering } from './ringBuffer';

const PUBLIC_DIR = resolve(__dirname, '../../public');

interface GlbJson {
  extensionsRequired?: string[];
  nodes: Array<{ name?: string }>;
  materials: unknown[];
  meshes: Array<{ primitives: Array<{ indices: number; attributes: Record<string, number> }> }>;
  accessors: Array<{ count: number; min?: number[]; max?: number[] }>;
}

function readGlb(path: string): GlbJson {
  const b = readFileSync(path);
  expect(b.toString('ascii', 0, 4)).toBe('glTF');
  const len = b.readUInt32LE(12);
  return JSON.parse(b.toString('utf8', 20, 20 + len)) as GlbJson;
}

describe('offering catalog', () => {
  it('has unique ids, names and positive weights', () => {
    expect(OFFERING_CATALOG.length).toBeGreaterThanOrEqual(8);
    expect(new Set(OFFERING_CATALOG.map((o) => o.id)).size).toBe(OFFERING_CATALOG.length);
    for (const o of OFFERING_CATALOG) {
      expect(o.name.length).toBeGreaterThan(4);
      expect(o.powerWeight).toBeGreaterThan(0);
      expect(o.sizeM).toBeGreaterThan(0);
    }
  });

  it.each(OFFERING_CATALOG.map((o) => [o.id, o] as const))('%s: the model is light, plain glTF and sits on its base', (_id, o) => {
    const path = `${PUBLIC_DIR}${o.glbUri}`;
    expect(statSync(path).size).toBeLessThanOrEqual((o.fine ? 1000 : o.imported ? 600 : 300) * 1024);
    const g = readGlb(path);
    // No decoder may be needed: a missing Draco decoder fails silently in the browser.
    // (WebP pictures are fine: every browser reads them without one.)
    expect((g.extensionsRequired ?? []).filter((e) => e !== 'EXT_texture_webp')).toEqual([]);
    expect(g.materials.length).toBeLessThanOrEqual(3);
    let tris = 0;
    let minY = Infinity;
    for (const m of g.meshes) {
      for (const p of m.primitives) {
        expect(Object.keys(p.attributes)).toEqual(expect.arrayContaining(['POSITION', 'NORMAL', 'TEXCOORD_0', ...(o.imported ? [] : ['COLOR_0'])]));
        tris += g.accessors[p.indices].count / 3;
        minY = Math.min(minY, g.accessors[p.attributes.POSITION].min?.[1] ?? Infinity);
      }
    }
    expect(tris).toBeLessThanOrEqual(o.fine ? 14000 : o.imported ? 8000 : 4500);
    expect(Math.abs(minY)).toBeLessThan(0.01);
    expect(g.nodes.some((n) => n.name?.startsWith('FX_'))).toBe(true);
    expect(statSync(`${PUBLIC_DIR}${o.thumbUri}`).size).toBeGreaterThan(1000);
  });

  it('returns undefined for an unknown id', () => {
    expect(getOfferingCatalogItem('nope')).toBeUndefined();
    expect(getOfferingCatalogItem(undefined)).toBeUndefined();
  });

  it('builds a design that carries the model, the name and the weight', () => {
    const item = OFFERING_CATALOG[0];
    const d = designFromCatalog(item, 'x-1');
    expect(d).toMatchObject({ id: 'x-1', catalogId: item.id, displayName: item.name, powerWeight: item.powerWeight });
  });

  it('labels offerings by name, and plain ones by kind', () => {
    expect(offeringLabel(designFromCatalog(OFFERING_CATALOG[3], 'a'), 8)).toBe(`${OFFERING_CATALOG[3].name} #9`);
    expect(offeringLabel({ id: 'b', kind: 'candle' }, 0)).toBe('Vigil Candle #1');
  });
});

describe('demo pool', () => {
  it('shows every offering, with candles between, and never the same model side by side', () => {
    const ids = Array.from({ length: 60 }, (_, i) => demoCatalogIdFor(i));
    expect(new Set(ids.filter(Boolean))).toEqual(new Set(OFFERING_CATALOG.map((o) => o.id)));
    const candles = ids.filter((i) => i === undefined).length / ids.length;
    expect(candles).toBeGreaterThan(0.15);
    expect(candles).toBeLessThan(0.4);
    for (let i = 1; i < ids.length; i++) if (ids[i]) expect(ids[i]).not.toBe(ids[i - 1]);
  });

  it('is deterministic per id', () => {
    expect(makeDemoOffering(4, 'Front')).toEqual(makeDemoOffering(4, 'Front'));
    const items = createInitialRingBuffer('shrine').tiers.front.items;
    expect(items.filter((i) => i.catalogId).length).toBeGreaterThan(60);
  });

  it('the three steps of a room never carry the same sculpted piece in one column', () => {
    const { upper, mid, front } = createInitialRingBuffer('shrine').tiers;
    for (let i = 0; i < 60; i += 1) {
      const column = [upper, mid, front].map((step) => step.items[i].catalogId).filter(Boolean);
      expect(new Set(column).size, `place ${i}`).toBe(column.length);
    }
  });

  it('a step never shows the same sculpted piece twice, not even where the line starts over', () => {
    const real = buildRealRingBuffer('shrine', { offerings: [], relics: [], fill: true });
    for (const buf of [createInitialRingBuffer('shrine'), createInitialRingBuffer('temple'), real]) {
      for (const { items, visibleSlots } of Object.values(buf.tiers)) {
        for (let first = 0; first < items.length; first += 1) {
          const view = Array.from({ length: visibleSlots + 2 }, (_, i) => items[(first + i) % items.length].catalogId).filter(Boolean);
          expect(new Set(view).size, `from place ${first}`).toBe(view.length);
        }
      }
    }
  });

  it('averages the weight of a tier, so the power does not flicker as the line moves', () => {
    expect(meanOfferingPower([])).toBe(0);
    expect(meanOfferingPower([{ id: 'a', kind: 'candle' }])).toBe(12);
    expect(meanOfferingPower([{ id: 'a', kind: 'candle', powerWeight: 20 }, { id: 'b', kind: 'candle', powerWeight: 10 }])).toBe(15);
  });
});
