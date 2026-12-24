import type { RenderAppearance, StyleId } from '../scene/types';
import type { FloorMode, HeroKind, StatuePick } from '../scene/hero';
import { PROP_SLOT_ORDER, isKnownCosmeticId, type PropSlotId } from '../scene/cosmetics';
import { DEVNET_LIVE_SPACES } from '../config/shrine';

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
  /** The space's own statue (the Temples): set by Our team, never by a visitor. */
  statue?: StatuePick;
  /** The token's own picture when no market source has one (a Temple's Grace coin): set by Our team. */
  iconUri?: string;
  /** Decor this visitor tried on (only on their screen). */
  decor?: Partial<Record<PropSlotId, string>>;
}

/**
 * Spaces whose style is chosen, not drawn by lot, so the devnet spaces show all eleven styles side by side
 * (BONK, the video's Shrine, keeps the forest). Every other token draws its style from its address.
 */
const CHOSEN: Record<string, Partial<SpaceLook>> = {
  // Temples (each stands its own centre statue, made by Arhmagos on 13 Dec), always photoreal like their card pictures
  '5vEQYBzGKSfbX475kZaun5LkDWEQKc49EKVXccNdfqxa': { styleId: 's9_circuiticus', renderAppearance: 'photoreal', hero: 'statue', statue: { uri: '/models/heroes/hero_singularity.glb' } }, // Singularity
  H4RgCmTh1oJKohCyWvoX2oqaUn5Fa4wgVfXNHVnWR49L: { styleId: 's2_ivory', renderAppearance: 'photoreal', hero: 'statue', statue: { uri: '/models/heroes/hero_light.glb' } }, // Light
  '55N5YiHTakekNrcU7fiiRm935JkCUfPmb5sHahhRX9UK': { styleId: 's4_crimson', renderAppearance: 'photoreal', hero: 'statue', statue: { uri: '/models/heroes/hero_victory.glb' } }, // Victory
  '6BZqJBYCcgNqytbfDRMHgFnSKYbkXykfuhxckSggh91h': { styleId: 's8_cogforge', renderAppearance: 'photoreal', hero: 'statue', statue: { uri: '/models/heroes/hero_michaelism_coin.glb', spin: true }, iconUri: '/cards/token_michaelism.webp' }, // Michaelism: the coin turns
  // Photoreal, like his card picture (without it the address drew pixel art by lot).
  '7RjYD4NbSaBZj6oYpUdUBGC1CZ4hjFm586mNkBQVbRAj': { styleId: 's3_obsidian', renderAppearance: 'photoreal', hero: 'statue', statue: { uri: '/models/heroes/hero_satoshi.glb' } }, // Satoshi
  // Shrines, each with its own statue by Arhmagos (batch 1 on 17 Dec, batch 2 on 19 Dec)
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { styleId: 's1_forest', renderAppearance: 'photoreal', floorMode: 'grass', hero: 'statue', statue: { uri: '/models/heroes/hero_bonk.glb' } }, // BONK
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: { styleId: 's10_voxel', floorMode: 'grass', hero: 'statue', statue: { uri: '/models/heroes/hero_wif.glb' } }, // WIF
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { styleId: 's7_cyber_blue', floorMode: 'water', hero: 'statue', statue: { uri: '/models/heroes/hero_jup.glb' } }, // JUP
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: { styleId: 's3_obsidian', floorMode: 'water', hero: 'statue', statue: { uri: '/models/heroes/hero_pyth.glb' } }, // PYTH
  jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: { styleId: 's3_obsidian', floorMode: 'water', hero: 'statue', statue: { uri: '/models/heroes/hero_jto.glb' } }, // JTO (its ivory obelisk vanished against the ivory wall)
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R': { styleId: 's6_cyber_violet', floorMode: 'grass', hero: 'statue', statue: { uri: '/models/heroes/hero_ray.glb' } }, // RAY
  orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE: { styleId: 's5_lagoon', floorMode: 'water', hero: 'statue', statue: { uri: '/models/heroes/hero_orca.glb' } }, // ORCA
  rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof: { styleId: 's8_cogforge', renderAppearance: 'photoreal', floorMode: 'water', hero: 'statue', statue: { uri: '/models/heroes/hero_render.glb' } }, // RENDER (its address drew pixel art, which hid the statue)
  hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux: { styleId: 's9_circuiticus', floorMode: 'water', hero: 'statue', statue: { uri: '/models/heroes/hero_hnt.glb' } }, // HNT
  '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr': { styleId: 's4_crimson', floorMode: 'grass', hero: 'statue', statue: { uri: '/models/heroes/hero_popcat.glb' } }, // POPCAT
  '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv': { styleId: 's11_liberty', floorMode: 'grass', hero: 'statue', statue: { uri: '/models/heroes/hero_pengu.glb' } }, // PENGU
  MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5: { styleId: 's5_lagoon', floorMode: 'grass', statue: { uri: '/models/heroes/hero_cat.glb' } }, // MEW (its statue is the cat)
  // Tokens whose Shrine isn't open on devnet yet: their statue is ready, in a style that suits it. Addresses from Coingecko's list, 24 Dec 2026, never from memory.
  So11111111111111111111111111111111111111112: { styleId: 's6_cyber_violet', floorMode: 'water', hero: 'statue', statue: { uri: '/models/heroes/hero_sol.glb' } }, // SOL (wrapped)
  '85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ': { hero: 'statue', statue: { uri: '/models/heroes/hero_w.glb' } }, // W (Wormhole)
  TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6: { hero: 'statue', statue: { uri: '/models/heroes/hero_tnsr.glb' } }, // TNSR (Tensor)
  DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7: { styleId: 's5_lagoon', floorMode: 'water', hero: 'statue', statue: { uri: '/models/heroes/hero_drift.glb' } }, // DRIFT
  CLoUDKc4Ane7HeQcPpE3YHnznRxhMimJ4MyaUqyHFzAu: { styleId: 's7_cyber_blue', renderAppearance: 'photoreal', floorMode: 'water', hero: 'statue', statue: { uri: '/models/heroes/hero_cloud.glb' } }, // SANC, formerly CLOUD (Sanctum)
  MEFNBXixkEbait3xn9bkm8WsJzXtVsaJEn4c8Sam21u: { hero: 'statue', statue: { uri: '/models/heroes/hero_me.glb' } }, // ME (Magic Eden)
  '4vMsoUT2BWatFweudnQM1xedRLfJgJ7hswhcpz4xgBTy': { hero: 'statue', statue: { uri: '/models/heroes/hero_honey.glb' } }, // HONEY (Hivemapper)
  '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU': { hero: 'statue', statue: { uri: '/models/heroes/hero_samo.glb' } }, // SAMO
  '5z3EqYQo9HiCEs3R84RCDMu2n7anpDMxRhdK8PSWmrRC': { styleId: 's1_forest', renderAppearance: 'photoreal', floorMode: 'grass', hero: 'statue', statue: { uri: '/models/heroes/hero_ponke.glb' } }, // PONKE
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
      ...(parsed.decor && typeof parsed.decor === 'object'
        ? (() => {
            const decor = Object.fromEntries(
              PROP_SLOT_ORDER.filter((slot) => isKnownCosmeticId(slot, (parsed.decor as Record<string, unknown>)[slot] as string)).map((slot) => [slot, (parsed.decor as Record<string, string>)[slot]]),
            );
            return Object.keys(decor).length ? { decor } : {};
          })()
        : {}),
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

/** A short loop of the same space, played only while a pointer rests on its card. */
/**
 * The photograph of one space open on devnet, with its own statue. Any other token's Shrine has none and shows its style.
 */
export function ownPictureUri(spaceId: string | undefined): string | undefined {
  const space = DEVNET_LIVE_SPACES.find((s) => s.spaceId === spaceId);
  // Without a statue in its centre a space looks like every other one of its style, and the style's picture is right.
  if (!space || ownLook(space.spaceId).hero !== 'statue') return undefined;
  return `/previews/space_${space.symbol.toLowerCase()}.webp`;
}

/** The short loop that belongs to a space's or a Moment's own picture. */
export function ownLoopUri(pictureUri: string): string {
  return pictureUri.replace('/previews/', '/previews/loops/').replace(/\.webp$/, '.mp4');
}

export function loopUri(kind: SpaceKindName, styleId: StyleId): string {
  return `/previews/loops/${kind}_${styleId}.mp4`;
}

/**
 * Loops play only where they cost nothing to the visitor: a mouse (not a phone or a tablet), no wish for less
 * motion, and no data saver.
 */
export function canPlayLoops(env: { matchMedia?: (q: string) => { matches: boolean }; saveData?: boolean } | undefined): boolean {
  if (!env?.matchMedia || env.saveData) return false;
  return env.matchMedia('(hover: hover) and (pointer: fine)').matches && !env.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Altars Our team dressed, to show what an Altar can be. Labelled "showcase" wherever they appear. */
export const SHOWCASE_ALTARS: ReadonlyArray<{ id: string; styleId: StyleId }> = [
  { id: 'showcase-obsidian', styleId: 's3_obsidian' }, // Arhmagos, 13 Dec: "insanely cool"
  { id: 'showcase-circuit', styleId: 's9_circuiticus' },
  { id: 'showcase-crimson', styleId: 's4_crimson' },
  { id: 'showcase-liberty', styleId: 's11_liberty' },
  { id: 'showcase-violet', styleId: 's6_cyber_violet' },
  { id: 'showcase-voxel', styleId: 's10_voxel' },
];
