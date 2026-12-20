export type ArrowKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';
export type TileBox = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/**
 * The tile an arrow key leads to: the nearest one in that direction, across all the panels. Tiles in the same row (or
 * column) come first, so Right at the edge of the left panel jumps to the right panel and not to the shelf below.
 * -1 = there is nothing that way.
 */
export function neighbourTile(tiles: readonly TileBox[], from: number, key: ArrowKey): number {
  const here = tiles[from];
  if (!here) return -1;
  const sideways = key === 'ArrowLeft' || key === 'ArrowRight';
  const sign = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
  const middle = (t: TileBox, x: boolean) => (x ? (t.left + t.right) / 2 : (t.top + t.bottom) / 2);
  let best = -1;
  let bestScore = Infinity;
  tiles.forEach((tile, i) => {
    const ahead = sign * (middle(tile, sideways) - middle(here, sideways));
    if (i === from || ahead <= 1) return;
    const inLine = sideways
      ? tile.top < here.bottom && tile.bottom > here.top
      : tile.left < here.right && tile.right > here.left;
    const aside = Math.abs(middle(tile, !sideways) - middle(here, !sideways));
    const score = (inLine ? 0 : 1e6) + ahead + aside * 2;
    if (score < bestScore) [best, bestScore] = [i, score];
  });
  return best;
}
