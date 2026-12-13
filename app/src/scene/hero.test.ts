import { describe, expect, it } from 'vitest';
import { altarCentre, heroChoice, sharperIconUri } from './hero';

describe('the centre of a space', () => {
  it('prefers the real picture of the app over the showcase one', () => {
    expect(heroChoice('icon', { iconUri: 'https://x/icon.png' }).uri).toBe('https://x/icon.png');
    expect(heroChoice('nft', { nftUri: 'https://x/nft.png' }).uri).toBe('https://x/nft.png');
    expect(heroChoice('icon').uri).toMatch(/^\/cards\//);
  });
  it('needs no picture for a name', () => {
    expect(heroChoice('name', { iconUri: 'https://x/icon.png' }).uri).toBeUndefined();
  });
});

describe('token pictures', () => {
  it('ask Coingecko for the large size', () => {
    expect(sharperIconUri('https://coin-images.coingecko.com/coins/images/28600/small/bonk.jpg?1')).toBe('https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg?1');
    expect(sharperIconUri('https://coin-images.coingecko.com/coins/images/28600/thumb/bonk.jpg')).toContain('/large/');
    expect(sharperIconUri('https://coin-images.coingecko.com/coins/images/28600/large/bonk.jpg')).toContain('/large/');
    expect(sharperIconUri('https://example.com/x.png')).toBe('https://example.com/x.png');
    expect(sharperIconUri(undefined)).toBeUndefined();
  });
});

describe('the centre statue', () => {
  it('is the jade Shiba, the eagle in Stars & Stripes, or the frog by the lagoon', () => {
    expect(heroChoice('statue').uri).toBe('/models/heroes/hero_dog.glb');
    expect(heroChoice('statue', undefined, 's11_liberty').uri).toBe('/models/heroes/hero_eagle.glb');
    expect(heroChoice('statue', undefined, 's5_lagoon').uri).toBe('/models/heroes/hero_frog.glb');
    expect(heroChoice('icon', undefined, 's11_liberty').uri).toMatch(/^\/cards\//);
  });
});

describe("a Temple's own statue", () => {
  it('wins over the style, and may turn', () => {
    expect(heroChoice('statue', undefined, 's8_cogforge', { uri: '/models/heroes/hero_michaelism_coin.glb', spin: true })).toEqual({
      kind: 'statue',
      uri: '/models/heroes/hero_michaelism_coin.glb',
      spin: true,
    });
    expect(heroChoice('icon', { iconUri: 'https://x/i.png' }, 's8_cogforge', { uri: '/models/heroes/hero_light.glb' }).uri).toBe('https://x/i.png');
  });
});

describe('the centre of a showcase Altar', () => {
  it('is a gold medallion that suits its style', () => {
    expect(altarCentre('demo', 's11_liberty')).toEqual({ kind: 'nft', uri: '/cards/medallion_eagle.webp' });
    expect(altarCentre('demo', 's6_cyber_violet')?.uri).toBe('/cards/medallion_cat.webp');
    expect(altarCentre('demo', 's10_voxel')?.uri).toBe('/cards/medallion_dog.webp');
    expect(altarCentre('demo', 's9_circuiticus')?.uri).toBe('/cards/medallion_frog.webp');
    expect(altarCentre('demo', 's4_crimson')?.uri).toBe('/cards/medallion_lion.webp');
  });
  it("leaves a real wallet's Altar to its own name", () => {
    expect(altarCentre('7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr', 's11_liberty')).toBeUndefined();
  });
});
