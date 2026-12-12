import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { DEVNET_LIVE_SPACES } from '../config/shrine';
import { fileURLToPath } from 'node:url';
import { SHOWCASE_ALTARS, STYLE_IDS, hashOf, ownLook, previewUri, readChosenLook, saveChosenLook } from './spaceLook';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('a space keeps its own look', () => {
  it('is the same every time, on every machine', () => {
    expect(hashOf('abc')).toBe(hashOf('abc'));
    expect(ownLook('7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU')).toEqual(ownLook('7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'));
  });
  it('spreads many Shrines over all eleven styles, photoreal most often', () => {
    const looks = Array.from({ length: 600 }, (_, i) => ownLook(`Mint${i}x${i * 7919}`));
    expect(new Set(looks.map((l) => l.styleId)).size).toBe(STYLE_IDS.length);
    const photoreal = looks.filter((l) => l.renderAppearance === 'photoreal').length / looks.length;
    expect(photoreal).toBeGreaterThan(0.4);
    expect(photoreal).toBeLessThan(0.7);
    expect(looks.some((l) => l.floorMode === 'grass')).toBe(true);
    expect(looks.some((l) => l.renderAppearance === 'universal_museum')).toBe(false);
  });
  it('gives the 16 devnet spaces every one of the eleven styles', () => {
    expect(new Set(DEVNET_LIVE_SPACES.map((s) => ownLook(s.spaceId).styleId)).size).toBe(STYLE_IDS.length);
    expect(new Set(DEVNET_LIVE_SPACES.filter((s) => s.kind === 'Temple').map((s) => ownLook(s.spaceId).styleId)).size).toBe(4);
  });
  it('keeps the BONK Shrine of the video in the forest', () => {
    expect(ownLook('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')).toMatchObject({ styleId: 's1_forest', renderAppearance: 'photoreal' });
  });
});

describe("a visitor's own choice", () => {
  it('is remembered for that space only', () => {
    const s = memory();
    saveChosenLook('A', { styleId: 's11_liberty', floorMode: 'grass' }, s);
    expect(readChosenLook('A', s)).toEqual({ styleId: 's11_liberty', floorMode: 'grass' });
    expect(readChosenLook('B', s)).toEqual({});
    saveChosenLook('A', null, s);
    expect(readChosenLook('A', s)).toEqual({});
  });
  it('ignores anything it does not know', () => {
    const s = memory();
    s.setItem('gaf.look.A', JSON.stringify({ styleId: 's99', renderAppearance: 'neon', floorMode: 'lava', hero: 'x' }));
    expect(readChosenLook('A', s)).toEqual({});
    s.setItem('gaf.look.A', '{not json');
    expect(readChosenLook('A', s)).toEqual({});
  });
});

describe('previews', () => {
  const files = new Set(readdirSync(fileURLToPath(new URL('../../public/previews', import.meta.url))));
  it('exist for every kind of space in every style', () => {
    for (const kind of ['temple', 'shrine', 'altar'] as const) {
      for (const style of STYLE_IDS) expect(files.has(previewUri(kind, style).replace('/previews/', '')), `${kind} ${style}`).toBe(true);
    }
  });
  it('showcase Altars use real styles', () => {
    for (const a of SHOWCASE_ALTARS) expect(STYLE_IDS).toContain(a.styleId);
  });
});
