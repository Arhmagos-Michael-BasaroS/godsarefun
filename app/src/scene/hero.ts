/** What stands in the centre of a space: the token's icon, an NFT, a statue, or just its name. */
export type HeroKind = 'icon' | 'nft' | 'statue' | 'name';
export interface HeroChoice {
  kind: HeroKind;
  /** A picture (icon, nft) or a .glb (statue). */
  uri?: string;
  /** A statue that turns slowly (a coin with two faces); it stands still for visitors who ask for less motion. */
  spin?: boolean;
}

/** A space's own statue (each Temple has one), which wins over the statue of its style. */
export interface StatuePick {
  uri: string;
  spin?: boolean;
}
export const HERO_LABELS: Record<HeroKind, string> = { icon: 'Token icon', nft: 'My NFT', statue: 'Statue', name: 'Name' };
export const HERO_KINDS = Object.keys(HERO_LABELS) as HeroKind[];
/** Showcase pictures, until the app hands over the real ones. */
const SHOWCASE: Record<HeroKind, string | undefined> = {
  icon: '/cards/solar_crest_medallion.webp',
  nft: '/cards/sakura_prism_orb.webp',
  statue: '/models/heroes/hero_dog.glb',
  name: undefined,
};

/** Coingecko keeps each coin picture in three sizes (thumb, small, large): always ask for the large one. */
export function sharperIconUri(uri: string | undefined): string | undefined {
  return uri?.replace(/(coin-images\.coingecko\.com\/coins\/images\/\d+\/)(thumb|small)\//, '$1large/');
}

/** Statues follow the style, not the token: the eagle in Stars & Stripes, the frog by the lagoon, the jade Shiba elsewhere. */
const STATUE_BY_STYLE: Readonly<Record<string, string>> = { s11_liberty: 'eagle', s5_lagoon: 'frog' };

/** Arhmagos's gold medallions (13 Dec): the talisman in the centre of the showcase Altars, chosen by style. */
const MEDALLION_BY_STYLE: Readonly<Record<string, string>> = {
  s11_liberty: 'eagle',
  s4_crimson: 'lion',
  s6_cyber_violet: 'cat',
  s10_voxel: 'dog',
  s1_forest: 'dog',
  s9_circuiticus: 'frog',
  s5_lagoon: 'frog',
};

/**
 * The centre of an Altar: the showcase and demo Altars (wallet "demo") hold a medallion that suits their style; a
 * real wallet's Altar keeps its own name until it picks an NFT.
 */
export function altarCentre(wallet: string, styleId?: string): HeroChoice | undefined {
  if (wallet !== 'demo') return undefined;
  const medallion = styleId ? MEDALLION_BY_STYLE[styleId] : undefined;
  return { kind: 'nft', uri: medallion ? `/cards/medallion_${medallion}.webp` : SHOWCASE.nft };
}

export function heroChoice(
  kind: HeroKind,
  real?: { iconUri?: string; nftUri?: string },
  styleId?: string,
  own?: StatuePick,
  ownIconUri?: string,
): HeroChoice {
  if (kind === 'statue' && own) return { kind, uri: own.uri, ...(own.spin ? { spin: true } : {}) };
  if (kind === 'statue') return { kind, uri: `/models/heroes/hero_${(styleId && STATUE_BY_STYLE[styleId]) || 'dog'}.glb` };
  const uri = (kind === 'icon' ? (sharperIconUri(real?.iconUri) ?? ownIconUri) : kind === 'nft' ? real?.nftUri : undefined) ?? SHOWCASE[kind];
  return { kind, uri };
}

export type FloorMode = 'water' | 'grass';
