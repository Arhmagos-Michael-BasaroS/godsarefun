import type { RenderAppearance, StyleId } from '../scene/types';
import type { FloorMode, HeroKind } from '../scene/hero';

/** The three kinds of space; each draws its own 3D scene. */
export type SpaceKindName = 'temple' | 'shrine' | 'altar';

export const STYLE_IDS: readonly StyleId[] = [
  's1_forest', 's2_ivory', 's3_obsidian', 's4_crimson', 's5_lagoon', 's6_cyber_violet',
  's7_cyber_blue', 's8_cogforge', 's9_circuiticus', 's10_voxel', 's11_liberty',
];

/** Looks a space may get by itself; photoreal most often. (Museum is for galleries, so it is chosen only by hand.) */
const LOOK_WEIGHTS: ReadonlyArray<readonly [RenderAppearance, number]> = [
  ['photoreal', 55],
  ['universal_arcane', 15],
  ['anime', 12],
  ['illustrated_25d', 10],
  ['pixel_hd2d', 8],
];

export interface SpaceLook {
  styleId: StyleId;
  renderAppearance: RenderAppearance;
  floorMode: FloorMode;
  hero: HeroKind;
}

/**
 * Spaces whose style is chosen, not drawn by lot, so the devnet spaces show all eleven styles side by side
 * (BONK, the video's Shrine, keeps the forest). Every other token draws its style from its address.
 */
const CHOSEN: Record<string, Partial<SpaceLook>> = {
  // Temples
  '5vEQYBzGKSfbX475kZaun5LkDWEQKc49EKVXccNdfqxa': { styleId: 's9_circuiticus' }, // Singularity
  H4RgCmTh1oJKohCyWvoX2oqaUn5Fa4wgVfXNHVnWR49L: { styleId: 's2_ivory' }, // Light
  '55N5YiHTakekNrcU7fiiRm935JkCUfPmb5sHahhRX9UK': { styleId: 's4_crimson' }, // Victory
  '6BZqJBYCcgNqytbfDRMHgFnSKYbkXykfuhxckSggh91h': { styleId: 's8_cogforge' }, // Michaelism
  // Shrines
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { styleId: 's1_forest', renderAppearance: 'photoreal' }, // BONK
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: { styleId: 's10_voxel' }, // WIF
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { styleId: 's7_cyber_blue' }, // JUP
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: { styleId: 's3_obsidian' }, // PYTH
  jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: { styleId: 's2_ivory' }, // JTO
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R': { styleId: 's6_cyber_violet' }, // RAY
  orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE: { styleId: 's5_lagoon' }, // ORCA
  rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof: { styleId: 's8_cogforge' }, // RENDER
  hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux: { styleId: 's9_circuiticus' }, // HNT
  '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr': { styleId: 's4_crimson' }, // POPCAT
  '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv': { styleId: 's11_liberty' }, // PENGU
  MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5: { styleId: 's5_lagoon', floorMode: 'grass' }, // MEW
  // The demo Altar
  'altar:demo': { styleId: 's1_forest', renderAppearance: 'photoreal' },
};

/** FNV-1a: the same address always gives the same number, on every machine. */
export function hashOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** A space's own look: fixed by its address, so every visitor sees the same Shrine. */
export function ownLook(spaceId: string): SpaceLook {
  const h = hashOf(spaceId);
  const total = LOOK_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let pick = (h >>> 8) % total;
  let renderAppearance: RenderAppearance = 'photoreal';
  for (const [look, w] of LOOK_WEIGHTS) {
    if (pick < w) {
      renderAppearance = look;
      break;
    }
    pick -= w;
  }
  return {
    styleId: STYLE_IDS[h % STYLE_IDS.length],
    renderAppearance,
    floorMode: (h >>> 20) % 4 === 0 ? 'grass' : 'water',
    hero: 'icon',
    ...CHOSEN[spaceId],
  };
}

const KEY = 'gaf.look.';

/** What this visitor chose for this space, if anything (only on their own screen). */
export function readChosenLook(spaceId: string, storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Partial<SpaceLook> {
  try {
    const raw = storage?.getItem(KEY + spaceId);
    const parsed = raw ? (JSON.parse(raw) as Partial<SpaceLook>) : {};
    return {
      ...(STYLE_IDS.includes(parsed.styleId as StyleId) ? { styleId: parsed.styleId } : {}),
      ...(LOOKS.includes(parsed.renderAppearance as RenderAppearance) ? { renderAppearance: parsed.renderAppearance } : {}),
      ...(parsed.floorMode === 'grass' || parsed.floorMode === 'water' ? { floorMode: parsed.floorMode } : {}),
      ...(['icon', 'nft', 'statue', 'name'].includes(parsed.hero as string) ? { hero: parsed.hero } : {}),
    };
  } catch {
    return {};
  }
}

export function saveChosenLook(spaceId: string, look: Partial<SpaceLook> | null, storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = globalThis.localStorage): void {
  try {
    if (look === null) storage?.removeItem(KEY + spaceId);
    else storage?.setItem(KEY + spaceId, JSON.stringify(look));
  } catch {
    // A private window may refuse storage; the look still changes for this visit.
  }
}

export const LOOKS: readonly RenderAppearance[] = ['photoreal', 'universal_arcane', 'anime', 'illustrated_25d', 'pixel_hd2d', 'universal_museum'];

/** The picture of a space in its style, for cards (rendered from the real scenes: app/public/previews/). */
export function previewUri(kind: SpaceKindName, styleId: StyleId): string {
  return `/previews/${kind}_${styleId}.webp`;
}

/** Altars Our team dressed, to show what an Altar can be. Labelled "showcase" wherever they appear. */
export const SHOWCASE_ALTARS: ReadonlyArray<{ id: string; styleId: StyleId }> = [
  { id: 'showcase-circuit', styleId: 's9_circuiticus' },
  { id: 'showcase-crimson', styleId: 's4_crimson' },
  { id: 'showcase-liberty', styleId: 's11_liberty' },
  { id: 'showcase-violet', styleId: 's6_cyber_violet' },
  { id: 'showcase-voxel', styleId: 's10_voxel' },
];
