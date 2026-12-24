import { describe, expect, it } from 'vitest';
import { activePlace, navItems, sectionOfHash } from './siteNav';

const TEMPLE = '5vEQYBzGKSfbX475kZaun5LkDWEQKc49EKVXccNdfqxa';
const isTemple = (id: string) => id === TEMPLE;

describe('site navigation', () => {
  it('names the spaces, the God Arena, Magic Shop, Moments, the Guide, and the News', () => {
    expect(navItems().map((i) => [i.label, i.to])).toEqual([
      ['Temples', '/#temples'],
      ['Shrines', '/#shrines'],
      ['Arena', '/arena'],
      ['Magic Shop', '/shop'],
      ['Moments', '/m'],
      ['Altars', '/#altars'],
      ['Guide', '/guide'],
      ['News', '/news'],
    ]);
  });
  it('lights the section a visitor jumped to on the main page', () => {
    expect(activePlace('/', '#temples')).toBe('temples');
    expect(activePlace('/', '#shrines')).toBe('shrines');
    expect(activePlace('/', '#altars')).toBe('altars');
    expect(activePlace('/', '#how')).toBe('guide'); // the four steps on the main page are the Guide's beginning
    expect(activePlace('/guide')).toBe('guide');
    expect(activePlace('/news')).toBe('news');
    expect(activePlace('/')).toBeNull();
  });
  it('keeps a space page under its own kind and highlights /arena', () => {
    expect(activePlace('/s/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', '', isTemple)).toBe('shrines');
    expect(activePlace(`/s/${TEMPLE}`, '', isTemple)).toBe('temples');
    expect(activePlace('/s/x', '#how', isTemple)).toBe('shrines');
    expect(activePlace('/arena')).toBe('arena');
    expect(activePlace('/shop')).toBe('shop');
    expect(activePlace('/m')).toBe('moments');
    expect(activePlace('/m/nihilist-penguin')).toBe('moments');
    expect(activePlace('/a/demo')).toBe('altars');
    expect(activePlace('/a')).toBe('altars');
    expect(activePlace('/about')).toBeNull();
    expect(activePlace('/archive')).toBeNull();
  });
  it('scrolls only to sections that exist', () => {
    expect(sectionOfHash('#altars')).toBe('altars');
    expect(sectionOfHash('#how')).toBe('how');
    expect(sectionOfHash('#arena')).toBeNull();
    expect(sectionOfHash('#shop')).toBeNull();
    expect(sectionOfHash('#moments')).toBeNull();
    expect(sectionOfHash('#nowhere')).toBeNull();
    expect(sectionOfHash('')).toBeNull();
  });
});
