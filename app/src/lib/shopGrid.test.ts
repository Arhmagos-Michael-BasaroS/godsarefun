import { describe, expect, it } from 'vitest';
import { neighbourTile, type TileBox } from './shopGrid';

const box = (left: number, top: number, w = 60, h = 60): TileBox => ({ left, top, right: left + w, bottom: top + h });

describe('arrow keys between the shop tiles', () => {
  // Left panel 2 × 2, right panel 1 × 2, a shelf of two wide tiles below.
  const tiles = [box(0, 0), box(70, 0), box(0, 70), box(70, 70), box(900, 0), box(900, 70), box(0, 400, 400), box(410, 400, 400)];

  it('moves inside a panel', () => {
    expect(neighbourTile(tiles, 0, 'ArrowRight')).toBe(1);
    expect(neighbourTile(tiles, 0, 'ArrowDown')).toBe(2);
    expect(neighbourTile(tiles, 3, 'ArrowUp')).toBe(1);
    expect(neighbourTile(tiles, 3, 'ArrowLeft')).toBe(2);
  });

  it('crosses to the panel on the same line, not to the shelf below', () => {
    expect(neighbourTile(tiles, 3, 'ArrowRight')).toBe(5);
    expect(neighbourTile(tiles, 5, 'ArrowLeft')).toBe(3);
    expect(neighbourTile(tiles, 2, 'ArrowDown')).toBe(6);
  });

  it('stays when there is nothing that way', () => {
    expect(neighbourTile(tiles, 0, 'ArrowUp')).toBe(-1);
    expect(neighbourTile(tiles, 0, 'ArrowLeft')).toBe(-1);
    expect(neighbourTile(tiles, -1, 'ArrowLeft')).toBe(-1);
  });
});
