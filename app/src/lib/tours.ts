import { useSyncExternalStore } from 'react';

export type TourId = 'home' | 'sell';

export interface TourStop {
  /** The `data-tour` mark of the thing that stays lit. */
  at: string;
  /** One sentence or two, in plain words. */
  say: string;
  /** The same for a touch screen, where it differs. */
  touch?: string;
  /** Where that thing is. */
  path: string;
  /** A mark to press first when the thing isn't on the page yet (it opens the form). */
  open?: string;
  /** A mark to press first when it is there (it closes the form, which would lie over the thing). */
  shut?: string;
}

// The words are Mnemosyne's (23 Dec 2026); the first two stops of the form are Cuserob's.
const HOME: TourStop[] = [
  { at: 'search', path: '/', say: 'Paste the address of any Solana token here, and read its Omens.' },
  { at: 'temple', path: '/', say: 'Our own gods live here. Rest the mouse on a card, and it moves.', touch: 'Our own gods live here. Tap a card, and You step inside.' },
  { at: 'arena', path: '/', say: 'A scoreboard. It shows where the most is happening.' },
  { at: 'shrine', path: '/', say: 'Every token has its Shrine. Read the signs before You trust it.' },
  { at: 'altar', path: '/', say: 'An example of an Altar. Yours is empty, until You fill it.' },
  { at: 'faucet', path: '/', say: 'Start here if You want to take part. Test SOL is free.' },
  { at: 'stage', path: '/shop', say: 'Offerings and relics. Some can be bought, others are previews.' },
];

const field = (at: string, say: string): TourStop => ({ at, say, path: '/shop', open: 'list-your-own' });
const SELL: TourStop[] = [
  { at: 'list-your-own', path: '/shop', shut: 'form-close', say: 'Here You put Your own work on the shelf. Press Next, and the form opens.' },
  field('form-presets', 'Would You like to try it first? Each of these fills in the whole form.'),
  field('form-space', 'Choose the Temple or Shrine where Your work will stand.'),
  field('form-kind', 'An offering is something to give. A relic is something to keep.'),
  field('form-title', 'At most 32 characters. No brands and no real people.'),
  field('form-cost', 'In dollars. The buyer pays the same amount in test SOL.'),
  field('form-link', 'Where Your image is stored. It starts with https, ar or ipfs.'),
  field('form-shares', 'Here You see what You receive from every sale.'),
  field('form-publish', 'Your wallet signs, and Your work is listed on devnet.'),
];

export const TOURS: Record<TourId, readonly TourStop[]> = { home: HOME, sell: SELL };

/** Which walk is on, and at which stop. */
export interface TourState {
  id: TourId;
  at: number;
  /** The way the visitor goes: a stop that isn't there (a button hidden on a phone) is passed in the same direction. */
  way: 1 | -1;
}

let state: TourState | null = null;
const listeners = new Set<() => void>();
const set = (next: TourState | null) => {
  state = next;
  listeners.forEach((hear) => hear());
};

export const isTourId = (id: unknown): id is TourId => typeof id === 'string' && Object.hasOwn(TOURS, id);
/** Starts a walk from anywhere on the site. `from`: the first stop, for whoever already stands in the middle of it. */
export function startTour(id: TourId, from = 0): void {
  set({ id, at: from, way: 1 });
}
export function endTour(): void {
  if (state) set(null);
}
/** One stop on or back. After the last one the walk is over; before the first one there is nothing. */
export function stepTour(way: 1 | -1): void {
  if (!state) return;
  const at = state.at + way;
  if (at >= TOURS[state.id].length) set(null);
  else if (at >= 0) set({ ...state, at, way });
  else if (state.way === -1) set({ ...state, way: 1 }); // the first stop isn't there: turn round
}
export const currentTour = (): TourState | null => state;
export function useTour(): TourState | null {
  return useSyncExternalStore(
    (hear) => {
      listeners.add(hear);
      return () => listeners.delete(hear);
    },
    currentTour,
    () => null,
  );
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The lit part of the screen: the thing with a little air round it, never beyond the window. */
export function litBox(thing: Box, view: { width: number; height: number }, air = 8): Box {
  const [left, top] = [Math.max(6, thing.x - air), Math.max(6, thing.y - air)];
  const [right, bottom] = [Math.min(view.width - 6, thing.x + thing.width + air), Math.min(view.height - 6, thing.y + thing.height + air)];
  return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/** Where the card goes: below the light, or above, or beside it; when nothing is free, over its lower end. */
export function placeCard(lit: Box, card: { width: number; height: number }, view: { width: number; height: number }, gap = 14): { x: number; y: number } {
  const edge = 12;
  const inside = (v: number, size: number, room: number) => Math.min(Math.max(v, edge), Math.max(edge, room - size - edge));
  const x = inside(lit.x + lit.width / 2 - card.width / 2, card.width, view.width);
  const y = inside(lit.y + lit.height / 2 - card.height / 2, card.height, view.height);
  const below = lit.y + lit.height + gap;
  if (below + card.height <= view.height - edge) return { x, y: below };
  const above = lit.y - gap - card.height;
  if (above >= edge) return { x, y: above };
  const right = lit.x + lit.width + gap;
  if (right + card.width <= view.width - edge) return { x: right, y };
  const left = lit.x - gap - card.width;
  if (left >= edge) return { x: left, y };
  return { x, y: view.height - card.height - edge };
}

/** On a phone the card is a strip at the lower edge, unless the thing itself is down there: then it goes to the top. */
export function stripTop(lit: Box, card: number, view: number): number {
  const down = view - card - 12;
  return lit.y + lit.height > down - 6 && lit.y > card + 24 ? 12 : down;
}

/** How much of its way the light goes in `ms`. By time, not by picture: on a slow computer it takes longer steps. */
export const glideShare = (ms: number): number => 1 - Math.exp(-Math.max(0, ms) / 75);
