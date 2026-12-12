import { describe, expect, it } from 'vitest';
import { heroChoice } from './hero';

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
