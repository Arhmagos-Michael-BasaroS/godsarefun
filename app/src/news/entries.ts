/**
 * The news of godsare.fun (/news). Words: Mnemosyne; the rules for notices: Harviel (24 Dec 2026).
 *
 * A new day is one block at the top of NEWS, written on the day it goes live:
 *   at most five lines, the most important one first; only what a visitor can notice, no plans; if We closed a gap, say what
 *   works now and never how it could have been used. A quiet day has no block.
 *
 * This file is public and its history is never rewritten. So nothing in it names a wallet, a person who wrote to Us, or a
 * commit. entries.test.ts refuses what it can recognise; the rest is Our care.
 */
export type Sort = 'New' | 'Better' | 'Fixed';

export interface NewsLine {
  sort?: Sort;
  /** The first words, set bold, if the line has a headline. */
  head?: string;
  say: string;
  link?: { to: string; label: string };
}

export interface NewsDay {
  /** The day We built it, as YYYY-MM-DD. */
  day: string;
  /** Where it reached visitors later than that. */
  liveSince?: string;
  /** A memorial's block: no sorts, no pictures. It never stands among other lines. */
  quiet?: boolean;
  /** Works in the shop to show beside the day: their ids there. */
  works?: readonly string[];
  lines: readonly NewsLine[];
}

/** The day this page went live. Everything before it was written afterwards, and the page says so. */
export const OPENED = '2026-12-24';

export const NEWS: readonly NewsDay[] = [
  {
    day: '2026-12-24',
    works: ['relic-starlight_orb', 'relic-cog_heart', 'relic-laurel_wreath', 'relic-light_prism', 'relic-victory_torch', 'relic-ember_stone'],
    lines: [
      { sort: 'New', say: 'Nine new relics to look at in the shop, from a Starlight Orb to an Ember Stone. They came as previews, and You can try them on the demo Altar.' },
      { sort: 'New', say: "Look up SOL, SAMO, PONKE or six other tokens: each one shows a statue of its own now. Their Shrines aren't open on devnet." },
      { sort: 'Better', say: "POPCAT's Shrine has a cat of its own now." },
    ],
  },
  {
    day: '2026-12-24',
    works: ['relic-moon_medallion', 'relic-sun_disc', 'relic-golden_beetle', 'relic-crystal_cluster', 'relic-brass_compass', 'relic-winged_key'],
    lines: [
      {
        sort: 'New',
        say: 'The shelf "For Your Altar" stands in Temples and Shrines. Its pieces cost Grace or Embers, not SOL. You receive them there for offerings and prayers. This is a test, and the rules may still change.',
      },
      { sort: 'New', say: 'Artists can make pieces for the Altar. They receive no SOL for them.' },
      { sort: 'New', say: 'Eleven new pieces for the Altar and eight new offerings are no longer previews.' },
      { sort: 'Better', say: 'Every offering goes to a Temple or a Shrine now. Pieces for Your Altar have their own shelf.' },
      { sort: 'Better', say: "Six of Our older seals and talismans aren't sold for SOL any more. What people already hold stays theirs." },
    ],
  },
  {
    day: '2026-12-24',
    lines: [
      { sort: 'New', say: 'The Guide explains the site in eight chapters, with five short films.', link: { to: '/guide', label: 'Open the Guide' } },
      { sort: 'New', say: 'Two walks show You around: one through the site, one through the form for artists.' },
      { sort: 'Better', say: 'The Magic Shop fills big screens now, and some shelves have tabs. If You liked the smaller one better, choose "Compact".' },
      { sort: 'Better', say: 'When something is missing, for example test SOL, the page says so in plain words.' },
    ],
  },
  { day: '2026-12-24', quiet: true, lines: [{ say: "At Punch's memorial, You can also give a paid candle or incense now. The free candle is enough.", link: { to: '/m/punch-vigil', label: 'Visit it' } }] },
  {
    day: '2026-12-23',
    works: ['offer-red_roses', 'relic-phoenix_feather', 'relic-hourglass', 'offer-sunflower_basket', 'relic-owl_figurine', 'offer-paper_cranes'],
    lines: [
      {
        sort: 'New',
        head: 'One rule for every sale.',
        say: 'Of every $100, the artist receives $47.50, the keeper of the space $47.50, and We $5. At the moment We keep all open spaces.',
        link: { to: '/fees', label: 'What We take' },
      },
      { sort: 'New', say: 'Twenty-two new pieces to look at in the shop, from red roses to a phoenix feather. They came as previews, not for sale yet.' },
      { sort: 'New', say: 'Your proposal for a Moment or a memorial reaches Us now. Older ones stayed in Your own browser, so please send them again.' },
      { sort: 'Better', say: 'In Chrome on Windows, the 3D rooms no longer freeze while they load.' },
      { sort: 'Fixed', say: 'When the network answered late, a payment that had arrived could look failed. Now the page looks it up on the chain first.' },
    ],
  },
  {
    day: '2026-12-22',
    liveSince: '2026-12-23',
    works: ['offer-vigil_candles', 'offer-floating_lotus_lamp', 'offer-paper_lantern_round', 'offer-jade_oil_lamp', 'offer-amber_chalice', 'offer-peach_fruit_bowl'],
    lines: [
      { sort: 'New', say: 'Choose the colors of the whole site, in the header or in the phone menu.' },
      { sort: 'New', say: 'Ten new offerings to look at in the shop, and a flame burns on every wick. They came as previews, not for sale yet.' },
      { sort: 'New', say: 'aTalisman-M Keys have a shelf of their own. We only show them here.' },
      { sort: 'Better', say: 'Sixteen of Our seventeen open spaces show a statue of their own.' },
      { sort: 'Fixed', say: "In the God Arena, prayers counted too much. Now they add at most 15% on top of a space's sales." },
    ],
  },
  { day: '2026-12-21', quiet: true, lines: [{ say: 'Punch has a statue of his own on his memorial page.' }] },
];

/** The only sentences a notice may use. Nothing in it judges the maker, and nobody learns who wrote to Us. */
export const DID = { shelf: 'We took it off the shelf.', sale: 'We took it off sale.' } as const;
export const REASON = {
  work: 'Somebody told Us that it is their work.',
  ours: 'It looked as if it came from Us.',
  keepsake: 'It looked like a keepsake of a memorial.',
  brand: 'It uses a brand name.',
  person: 'It shows a real person.',
} as const;
export const STANDS = { open: "We haven't decided yet.", down: 'It stays down.', back: "It's back. We were wrong." } as const;

export interface Notice {
  day: string;
  space: string;
  /** `null` when the title itself is the problem. */
  title: string | null;
  /** Its number on the chain, in that space. */
  number: number;
  kind: 'offering' | 'altar';
  did: keyof typeof DID;
  reason: keyof typeof REASON;
  stands: keyof typeof STANDS;
}

/** Newest first. If a court or an authority wrote to Us: nothing here before a lawyer has read the letter. */
export const NOTICES: readonly Notice[] = [];

export const noticeTitle = (n: Pick<Notice, 'title' | 'number' | 'kind'>): string =>
  `${n.title === null ? (n.kind === 'altar' ? 'A piece for the Altar' : 'An offering') : `"${n.title}"`}, number ${n.number}`;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** 2026-12-23 -> "Wednesday, 23 December" */
export function dayName(day: string, form: 'weekday' | 'short' | 'year' = 'weekday'): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = `${d} ${MONTHS[m - 1]}`;
  if (form === 'short') return date;
  return form === 'year' ? `${date} ${y}` : `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${date}`;
}
