/** What stands in the centre of a space: the token's icon, an NFT, a statue, or just its name. */
export type HeroKind = 'icon' | 'nft' | 'statue' | 'name';
export interface HeroChoice {
  kind: HeroKind;
  /** A picture (icon, nft) or a .glb (statue). */
  uri?: string;
}
export const HERO_LABELS: Record<HeroKind, string> = { icon: 'Token icon', nft: 'My NFT', statue: 'Statue', name: 'Name' };
export const HERO_KINDS = Object.keys(HERO_LABELS) as HeroKind[];
/** Showcase pictures, until the app hands over the real ones. */
const SHOWCASE: Record<HeroKind, string | undefined> = {
  icon: '/cards/solar_crest_medallion.webp',
  nft: '/cards/sakura_prism_orb.webp',
  statue: '/models/artifacts/artifact_talisman_crimson.glb',
  name: undefined,
};

export function heroChoice(kind: HeroKind, real?: { iconUri?: string; nftUri?: string }): HeroChoice {
  const uri = (kind === 'icon' ? real?.iconUri : kind === 'nft' ? real?.nftUri : undefined) ?? SHOWCASE[kind];
  return { kind, uri };
}

export type FloorMode = 'water' | 'grass';
