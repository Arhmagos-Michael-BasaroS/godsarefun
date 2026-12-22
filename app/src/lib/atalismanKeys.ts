import type { ShopItem } from './magicShop';

/**
 * aTalisman-M is another project of Ours: its Keys are Solana mainnet NFTs, sold on its own site for real money.
 * Here they are only shown, on a shelf of their own. Nothing on that shelf can be bought in this shop.
 *
 * Only designs that are wholly Ours stand here: none that names another company's world, none with a sign of a faith.
 */
export const KEY_LABEL = 'Solana mainnet · real money';
export const KEY_NOTE = 'A Key from aTalisman-M, another project of Ours. This shop only shows it: the button opens a new site.';

const KEYS = [
  { n: 1, title: 'Palace of Rain', tint: '#4ade80', summary: 'Green light falls through a plate of aged copper.' },
  { n: 2, title: 'Lord of Gold', tint: '#fbbf24', summary: 'White marble in a gold frame, with a bright amber heart.' },
  { n: 4, title: 'Place for Rest', tint: '#f59e0b', summary: 'Dark bark, moss and thorns around a ring of warm light.' },
  { n: 6, title: 'Palace of Wind', tint: '#5eead4', summary: 'Two bronze wings over brushed steel and turquoise lines.' },
  { n: 8, title: 'Palace of Sun', tint: '#c084fc', summary: 'Three golden dials, brass gears and violet crystals.' },
  { n: 21, title: 'Talisman of the Sun', tint: '#fb923c', summary: 'An amber wheel on black stone, held by steel cables.' },
  { n: 46, title: 'Celestial Star Canopy', tint: '#60a5fa', summary: 'Deep blue lapis, set with sapphires and topaz.' },
  { n: 100, title: 'Moonlight Star-Conduit', tint: '#22d3ee', summary: 'A crescent of cold light over cracked lava, guarded by dragons.' },
] as const;

export function buildKeyShelf(): ShopItem[] {
  return KEYS.map(({ n, title, tint, summary }) => {
    const file = `key_${String(n).padStart(3, '0')}`;
    return {
      id: `key-${n}`,
      title,
      category: 'key',
      summary,
      pictureUri: `/thumbs/thumb_${file}.jpg`,
      plateUri: `/keys/${file}.webp`,
      usdCents: null,
      soldElsewhere: { label: KEY_LABEL, href: `https://atalisman-m.michaelism.org/vault.html?id=${n}` },
      powerWeight: 0,
      lifetimeLabel: 'Permanent',
      tint,
      crafter: { name: 'aTalisman-M', discipline: 'Digital Talismans', intention: summary },
      isLiveOnChain: false,
    };
  });
}
