import { EACH_PERCENT, US_PERCENT, ofHundred } from '../lib/shares';

// Every word of the Guide (/guide): Mnemosyne's, 23 Dec 2026. The amounts come from lib/shares.ts.

const EACH = ofHundred(EACH_PERCENT);
const US = ofHundred(US_PERCENT);

export type FilmId = 'what' | 'omens' | 'offering' | 'money' | 'sell';

export const FILM_WORDS: Readonly<Record<FilmId, { title: string; says: readonly string[] }>> = {
  what: {
    title: 'What is godsare.fun?',
    says: [
      'Fans love their icons. We built a place for that love.',
      'Every Solana token has a Shrine, with signs You can read first.',
      'Our own gods live in Temples. Light a lantern there each day.',
      'In the Magic Shop, artists list their offerings and relics.',
      'Your own Altar is a room in 3D, for the pieces You love.',
      'It runs on Solana devnet, so You can try it with test SOL.',
    ],
  },
  omens: {
    title: 'What do the Omens tell me?',
    says: [
      "Paste the address of any Solana token. You don't need a wallet.",
      'First sign: can someone still make more of it, or freeze Yours?',
      'Second sign: who holds it? A few wallets, or many?',
      'Third sign: how deep are its pools, and are people buying or selling?',
      "If We can't check something, the Omen says so. It never guesses.",
      'Omens are signs, not advice. The decision is Yours.',
    ],
  },
  offering: {
    title: 'How do I make my first offering?',
    says: [
      'Open the Devnet guide. It shows You how to set up a wallet.',
      'Get free test SOL from the official Solana faucet.',
      'In the Magic Shop, choose the Vigil Wax Candle.',
      'Press "Offer it" and choose a place. Every visitor sees it there.',
      'Check the amount in Your wallet, and approve it.',
      "That's it. Your offering has found its place.",
    ],
  },
  money: {
    title: 'Where does my money go?',
    says: [
      "Imagine an artist's work sells for $100.",
      `${EACH} goes to the artist who made it.`,
      `${EACH} goes to the keeper, who looks after the space.`,
      `${US} comes to Us. We add nothing on top.`,
      'The program on Solana splits every sale by itself, in the same moment.',
      "Today We keep every open space, so the keeper's part is Ours too.",
    ],
  },
  sell: {
    title: 'How do I sell my own work?',
    says: [
      'In the Magic Shop, choose "List Your own".',
      "Choose the space, and say if it's an offering or a relic.",
      'Add a title, a cost in dollars, and a link to its image.',
      'Two rules keep the shop open for everyone: no brands, no real people.',
      'Your wallet signs, and Your work is listed on devnet.',
      'When it sells, Your part arrives in the same moment, in test SOL.',
    ],
  },
};

export const GUIDE_TOP = 'A marketplace on Solana where fans light lanterns, make offerings and keep relics on their own 3D Altar.';

export interface Chapter {
  id: string;
  title: string;
  text: string;
  /** The moving picture beside it: one scene of a film, over and over. */
  picture: { film: FilmId | 'arena' | 'circle'; scene: number };
  /** Arhmagos's frame (24 Dec 2026), step by step; `today` says whether a step already works. */
  steps?: ReadonlyArray<{ do: string; rest: string; today: boolean }>;
  /** Where a visitor can try it at once. */
  go?: { to: string; label: string };
  /** Or a film that shows it. */
  watch?: FilmId;
}

export const CHAPTERS: readonly Chapter[] = [
  {
    id: 'what',
    title: 'What this is',
    text: "godsare.fun is a marketplace first. Temples belong to Our own gods, Shrines to Solana tokens. Artists list offerings and relics. Fans light a lantern, place an offering, and fill their own Altar. Everything runs on devnet, Solana's test network, where test SOL has no value.",
    picture: { film: 'what', scene: 0 },
    watch: 'what',
  },
  {
    id: 'omens',
    title: 'The Omens',
    text: "Every Solana token has a Shrine. Paste its address and read three signs: who can still make more of it or freeze it, who holds it, and how its pools move. You need no wallet. If We can't check something, the Omen says so.",
    picture: { film: 'omens', scene: 5 },
    go: { to: '/', label: 'Try an address' },
    watch: 'omens',
  },
  {
    id: 'lanterns',
    title: 'Lanterns and prayers',
    text: "Once a day in each open Temple or Shrine, You can light a lantern. It costs only the network's small fee in test SOL, and every visitor sees it. Quiet memorials have a free candle, with no coin and no ranking.",
    picture: { film: 'what', scene: 2 },
    go: { to: '/#temples', label: 'Visit a Temple' },
  },
  {
    id: 'offerings',
    title: 'Offerings and relics',
    steps: [
      { do: 'Place an offering', rest: 'in a Temple or Shrine. It stays there.', today: true },
      { do: 'Receive Grace', rest: 'for offerings.', today: false },
      { do: 'Choose an NFT for Your Altar', rest: 'with Your Grace.', today: false },
    ],
    text: "Please don't buy for Grace: nobody receives it today. You can also buy some pieces directly.",
    picture: { film: 'circle', scene: 0 },
    go: { to: '/shop', label: 'Enter the Magic Shop' },
    watch: 'offering',
  },
  {
    id: 'altar',
    title: 'Your Altar',
    text: 'Your Altar is Your own room, in 3D. The pieces on it are NFTs, digital items in Your own wallet, so they stay Yours. Your share card shows the Altar to Your friends.',
    picture: { film: 'what', scene: 4 },
    go: { to: '/a/demo', label: 'See an example' },
  },
  {
    id: 'arena',
    title: 'The Arena',
    text: "The God Arena shows where the most is happening. A space's Power grows with purchases, and a little with prayers. It's only a scoreboard: no money moves there, and a token's market cap plays no part.",
    picture: { film: 'arena', scene: 0 },
    go: { to: '/arena', label: 'Open the Arena' },
  },
  {
    id: 'shares',
    title: 'Who gets what',
    text: `Of every $100, ${EACH} goes to the artist, ${EACH} to the keeper who looks after the space, and ${US} to Us. The program on Solana splits each sale by itself. Today We keep all open spaces, so the keeper's part comes to Us.`,
    picture: { film: 'money', scene: 4 },
    go: { to: '/fees', label: 'What We take' },
    watch: 'money',
  },
  {
    id: 'make',
    title: 'Make Your own',
    text: 'List Your own work: a title, a link to its image and a cost in dollars. No brands and no real people. Opening a space of Your own comes later.',
    picture: { film: 'sell', scene: 2 },
    watch: 'sell',
  },
];

export const TODAY: readonly string[] = [
  'Read the Omens of any Solana token, without a wallet',
  'Visit Our Temples and Token Shrines in 3D',
  'Light a lantern once a day in each open space',
  'Buy an offering and place it in a Temple or Shrine',
  'List Your own work, and be paid in test SOL when it sells',
  'See which spaces are the liveliest, in the Arena',
  'Propose a Moment or a quiet memorial',
];

/** Stands under "later" until the chain says that a memorial sells offerings, then under "today". */
export const MEMORIAL_OFFERINGS = 'Paid offerings in quiet memorials, with a keepsake for the giver';

export const LATER: readonly string[] = [
  'Planned: receive Grace for offerings, and choose an NFT for Your Altar with it',
  'Open a space of Your own and be its keeper',
  'More pieces that You can buy, not only look at',
  "Real SOL, on Solana's main network",
];

export const GRACE_NOTE = "You may see the word Grace on some pages. We're still working on it.";

export interface Question {
  ask: string;
  answer: string;
  film?: FilmId;
}

export const QUESTIONS: readonly Question[] = [
  {
    ask: 'What is godsare.fun?',
    answer: 'A marketplace with a heart for fans. Artists list their pieces, and You place offerings in Temples and Shrines and fill Your own 3D Altar.',
    film: 'what',
  },
  {
    ask: 'What do the Omens tell me?',
    answer: 'Three things anyone should know about a token: who can still make more of it or freeze it, who holds it, and how its pools move. They are signs, not advice.',
    film: 'omens',
  },
  {
    ask: 'How do I make my first offering?',
    answer: 'Set up a wallet for devnet, get free test SOL, choose a listed piece in the Magic Shop, and approve it in Your wallet. The Devnet guide helps with the first two steps.',
    film: 'offering',
  },
  {
    ask: 'Where does my money go?',
    answer: `Of every $100, ${EACH} goes to the artist, ${EACH} to the keeper of the space, and ${US} to Us. Today We keep all open spaces.`,
    film: 'money',
  },
  {
    ask: 'How do I sell my own work?',
    answer: 'Choose "List Your own" in the Magic Shop and fill in the form. When a piece sells, Your part arrives in Your wallet in the same moment.',
    film: 'sell',
  },
  { ask: 'Do I need real money?', answer: 'No. Everything runs on Solana devnet. Test SOL is free and has no value.' },
  { ask: 'Do I need a wallet?', answer: 'Not to look around or to read Omens. You need one to light a lantern, to buy, or to list Your own work.' },
  {
    ask: 'Is it safe to connect my wallet?',
    answer: 'Connecting only shows Us Your address. Nothing moves until You approve it in Your wallet. We never ask for Your secret words, and nobody from Us will.',
  },
  {
    ask: 'Does a good Omen mean I should buy?',
    answer: "No. An Omen shows what can be read on the chain today. It can't see tomorrow, and it isn't advice.",
  },
  { ask: 'What is Grace?', answer: "It's Our plan: You receive it for offerings, and choose NFTs for Your Altar with it. It isn't open and it may still change, so please don't buy for it." },
  {
    ask: 'Who is behind this?',
    answer: 'One founder, Yurii Volf from Odesa, Ukraine, with a team of named AI colleagues. The code is public, and so is the list of who did what.',
  },
];
