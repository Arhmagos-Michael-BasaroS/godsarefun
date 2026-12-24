import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { DEVNET_LIVE_SPACES } from '../config/shrine';
import { fileURLToPath } from 'node:url';
import { SHOWCASE_ALTARS, STYLE_IDS, canPlayLoops, hashOf, loopUri, ownLook, ownLoopUri, ownPictureUri, previewUri, readChosenLook, saveChosenLook } from './spaceLook';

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
  it('gives the devnet spaces every one of the eleven styles, and every Temple its own', () => {
    expect(new Set(DEVNET_LIVE_SPACES.map((s) => ownLook(s.spaceId).styleId)).size).toBe(STYLE_IDS.length);
    const templeIds = DEVNET_LIVE_SPACES.filter((s) => s.kind === 'Temple').map((s) => s.spaceId);
    expect(new Set(templeIds.map((id) => ownLook(id).styleId)).size).toBe(templeIds.length);
  });
  it('opens half the devnet Shrines on grass, half on water (Arhmagos, 13 Dec)', () => {
    const shrines = DEVNET_LIVE_SPACES.filter((s) => s.kind === 'Shrine');
    const grass = shrines.filter((s) => ownLook(s.spaceId).floorMode === 'grass').map((s) => s.symbol);
    expect(grass.sort()).toEqual(['BONK', 'MEW', 'PENGU', 'POPCAT', 'RAY', 'WIF']);
    expect(shrines.length - grass.length).toBe(grass.length);
  });
  it('keeps the BONK Shrine of the video in the forest', () => {
    expect(ownLook('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')).toMatchObject({ styleId: 's1_forest', renderAppearance: 'photoreal' });
  });
});

describe('the Temples', () => {
  const temples = DEVNET_LIVE_SPACES.filter((s) => s.kind === 'Temple');
  it('open photoreal, like their card pictures (Satoshi drew pixel art by lot, 14 Dec)', () => {
    for (const t of temples) expect([t.name, ownLook(t.spaceId).renderAppearance]).toEqual([t.name, 'photoreal']);
  });
  it('each stand their own centre statue (Arhmagos, 13 Dec)', () => {
    const statues = temples.map((t) => ownLook(t.spaceId));
    expect(statues.every((l) => l.hero === 'statue')).toBe(true);
    expect(new Set(statues.map((l) => l.statue?.uri)).size).toBe(temples.length);
    for (const l of statues) expect(existsSync(fileURLToPath(new URL(`../../public${l.statue?.uri}`, import.meta.url)))).toBe(true);
  });
  it('turn the Michaelism coin, so both of its sides are seen', () => {
    const michaelism = temples.find((t) => /Michaelism/.test(t.name));
    expect(ownLook(michaelism!.spaceId).statue).toEqual({ uri: '/models/heroes/hero_michaelism_coin.glb', spin: true });
  });
  it('keep their statue whatever a visitor saves', () => {
    const m = memory();
    m.setItem('gaf.look.' + temples[0].spaceId, JSON.stringify({ statue: { uri: '/evil.glb' } }));
    expect(readChosenLook(temples[0].spaceId, m).statue).toBeUndefined();
  });
});

describe('the cat Shrines', () => {
  const byName = (re: RegExp) => DEVNET_LIVE_SPACES.find((s) => re.test(s.name))!.spaceId;
  it('POPCAT stands the cat statue; MEW keeps its icon but its statue is the cat too', () => {
    expect(ownLook(byName(/POPCAT/i))).toMatchObject({ hero: 'statue', statue: { uri: '/models/heroes/hero_popcat.glb' } });
    expect(ownLook(byName(/MEW|cat in a dogs world/i))).toMatchObject({ hero: 'icon', statue: { uri: '/models/heroes/hero_cat.glb' } });
  });
});

describe('every Coin Shrine stands its own statue', () => {
  const bySym = (sym: string) => DEVNET_LIVE_SPACES.find((s) => s.symbol === sym)!.spaceId;
  it.each([
    ['ORCA', '/models/heroes/hero_orca.glb'],
    ['PENGU', '/models/heroes/hero_pengu.glb'],
    ['WIF', '/models/heroes/hero_wif.glb'],
    ['BONK', '/models/heroes/hero_bonk.glb'],
    ['JUP', '/models/heroes/hero_jup.glb'],
    ['RAY', '/models/heroes/hero_ray.glb'],
    ['PYTH', '/models/heroes/hero_pyth.glb'],
    ['JTO', '/models/heroes/hero_jto.glb'],
    ['RENDER', '/models/heroes/hero_render.glb'],
    ['HNT', '/models/heroes/hero_hnt.glb'],
  ])('mounts bespoke %s statue at %s under 1 MB', (sym, expectedUri) => {
    const look = ownLook(bySym(sym));
    expect(look).toMatchObject({ hero: 'statue', statue: { uri: expectedUri } });
    const filePath = fileURLToPath(new URL(`../../public${expectedUri}`, import.meta.url));
    expect(existsSync(filePath)).toBe(true);
    expect(statSync(filePath).size).toBeLessThanOrEqual(1024 * 1024);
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
  it('remembers decor tried on, and only decor that exists', () => {
    const s = memory();
    saveChosenLook('A', { decor: { lanterns: 'cyber_hex' } }, s);
    expect(readChosenLook('A', s)).toEqual({ decor: { lanterns: 'cyber_hex' } });
    s.setItem('gaf.look.A', JSON.stringify({ decor: { lanterns: 'no_such_lantern', heroFrame: 'gold_astrolabe' } }));
    expect(readChosenLook('A', s)).toEqual({ decor: { heroFrame: 'gold_astrolabe' } });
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

describe('hover loops', () => {
  const env = (hover: boolean, calm: boolean, saveData = false) => ({
    saveData,
    matchMedia: (q: string) => ({ matches: q.includes('reduced-motion') ? calm : hover }),
  });
  it('play only with a mouse, normal motion and no data saver', () => {
    expect(canPlayLoops(env(true, false))).toBe(true);
    expect(canPlayLoops(env(false, false))).toBe(false); // a phone or a tablet
    expect(canPlayLoops(env(true, true))).toBe(false); // less motion, please
    expect(canPlayLoops(env(true, false, true))).toBe(false); // data saver
    expect(canPlayLoops(undefined)).toBe(false);
  });
  it('sit beside the stills', () => {
    expect(loopUri('temple', 's9_circuiticus')).toBe('/previews/loops/temple_s9_circuiticus.mp4');
  });
});

describe('the picture of one space', () => {
  it('every open space with a statue has its own photograph, and no two share one', () => {
    const withStatue = DEVNET_LIVE_SPACES.filter((s) => ownLook(s.spaceId).hero === 'statue');
    const uris = withStatue.map((s) => ownPictureUri(s.spaceId)!);
    expect(new Set(uris).size).toBe(withStatue.length);
    for (const uri of [...uris, ...uris.map(ownLoopUri)]) expect(existsSync(fileURLToPath(new URL(`../../public${uri}`, import.meta.url))), uri).toBe(true);
  });

  it('a space without a statue, any other token and an Altar show the picture of their style', () => {
    const without = DEVNET_LIVE_SPACES.filter((s) => ownLook(s.spaceId).hero !== 'statue').map((s) => s.spaceId);
    for (const id of [...without, 'So11111111111111111111111111111111111111112', 'my-altar', undefined]) expect(ownPictureUri(id)).toBeUndefined();
  });
});
