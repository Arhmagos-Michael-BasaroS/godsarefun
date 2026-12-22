import type { NftCardData, OfferingDesign, CompatibilityMode, RenderAppearance, SpaceKind } from './types';
import { evaluateNftCompatibility, SPACE_CONFIGS } from './styles';
import { DEMO_ROW_LENGTH, demoCatalogIdFor, designFromCatalog, getOfferingCatalogItem } from './offerings';

export type TierKey = 'upper' | 'mid' | 'front';
export type TierMotionMode = 'procession' | 'current' | 'orbit';
export type TierDisplayMode = 'stream' | 'all';

export const MAX_SHOW_ALL_PER_TIER = 18;

export interface TierDisplaySetting {
  displayMode: TierDisplayMode;
  visibleSlots: number;
}

export type TierDisplayConfig = Record<TierKey, TierDisplaySetting>;

export function createDefaultTierDisplayConfig(): TierDisplayConfig {
  return {
    upper: { displayMode: 'stream', visibleSlots: 5 },
    mid: { displayMode: 'stream', visibleSlots: 6 },
    front: { displayMode: 'stream', visibleSlots: 7 },
  };
}

export interface RingTierState {
  key: TierKey;
  label: string;
  mode: TierMotionMode;
  displayMode: TierDisplayMode;
  items: OfferingDesign[];
  headPos: number;
  dir: 1 | -1;
  visibleSlots: number;
  baseSpeed: number;
  dragVel: number;
  isDragging: boolean;
  isHovered: boolean;
  idleTimer: number;
  yOffset: number;
  zOffset: number;
  halfWidth: number;
  scaleBase: number;
}

export interface ShelfSlotState {
  id: string;
  side: 'left' | 'right';
  row: 0 | 1 | 2;
  col: 0 | 1;
  itemIdx: number;
  periodSec: number;
  timerSec: number;
  fadeAlpha: number;
  phase: 'idle' | 'out' | 'in';
}

export type FixedDecorSlotKey = 'centralIcon' | 'roofCrest' | 'bannerLeft' | 'bannerRight';
export type FixedPedestalSlotKey = 'pedestalLeft' | 'pedestalRight';

export interface RingBufferState {
  tiers: Record<TierKey, RingTierState>;
  shelfQueue: NftCardData[];
  shelfPtr: number;
  shelfSlots: ShelfSlotState[];
  /** null = an empty place. */
  pedestals: Record<FixedPedestalSlotKey, NftCardData | null>;
  decor: Record<FixedDecorSlotKey, NftCardData | null>;
}

/** The demo collection: painted by Arhmagos (Nano Banana), one picture each in public/cards. */
export const DEMO_CARDS: ReadonlyArray<{ name: string; imageUri: string }> = (
  [
    ['Jade Circuit Lotus', 'jade_circuit_lotus'],
    ['Golden Astrolabe', 'golden_astrolabe'],
    ['Obsidian Relic Blade', 'obsidian_relic_blade'],
    ['Emerald Mandala Seal', 'emerald_mandala_seal'],
    ['Moss Spirit Lantern', 'moss_spirit_lantern'],
    ['Celestial Scroll', 'celestial_scroll'],
    ['Sapphire Horizon Coin', 'sapphire_horizon_coin'],
    ['Sakura Prism Orb', 'sakura_prism_orb'],
    ['Ancient Bell Relic', 'ancient_bell_relic'],
    ['Solar Crest Medallion', 'solar_crest_medallion'],
    ['Silver Gear-Heart', 'silver_gear_heart'],
    ['Violet Crystal Crown', 'violet_crystal_crown'],
  ] as const
).map(([name, file]) => ({ name, imageUri: `/cards/${file}.webp` }));

const ART_STYLES: Array<'photoreal' | 'anime' | 'pixel' | 'illustrated_25d'> = [
  'photoreal',
  'anime',
  'pixel',
  'illustrated_25d',
];

const TIERS: NftCardData['tier'][] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
  'sovereign',
  'cosmic',
  'mythic',
];

const FOILS: NftCardData['foil'][] = [
  'none',
  'spectrum',
  'stellar',
  'aureum',
  'radiant',
  'crosshatch',
];

const OWNERS = [
  '@ForestKeeper',
  '@MossWeaver',
  '@PrismArchitect',
  '@SakuraScribe',
  '@JadeOracle',
  '@CedarPilgrim',
  '@AetherVoyager',
  '@StarHarbor',
];

const LORES = [
  'May the moss grow softly and the signal stay pure.',
  'Calm lantern light over clear courtyard water.',
  'Crafted in honor of enduring stone and clean code.',
  'Shared freely beneath drifting sakura petals.',
  'A quiet token relic kept for brighter seasons.',
  'Steady harmony across shifting market skies.',
];

const EFFECTS = [
  'flame.gold',
  'flame.jade+sparkle.gold',
  'flame.azure+halo.azure',
  'smoke.lotus+petals.blossom',
  'flame.violet+embers.azure',
  'smoke.sandalwood+sparkle.silver',
];

const COLORS = [
  '#34d399',
  '#fbbf24',
  '#38bdf8',
  '#c084fc',
  '#f472b6',
  '#a3e635',
  '#f59e0b',
  '#5eead4',
];

const SHELF_PRIMES = [7, 11, 13, 17, 19, 23];

/** `null` = a plain candle; without a third argument the demo row decides. */
export function makeDemoOffering(id: number, labelPrefix: string, catalogId: string | null = demoCatalogIdFor(id - 1) ?? null): OfferingDesign {
  const designId = `${labelPrefix.toLowerCase()}-${String(id).padStart(3, '0')}`;
  const sculpted = getOfferingCatalogItem(catalogId ?? undefined);
  if (sculpted) return designFromCatalog(sculpted, designId);
  return {
    id: designId,
    kind: 'candle',
    effect: EFFECTS[id % EFFECTS.length],
    heightM: 0.16,
    tint: COLORS[id % COLORS.length],
    artStyle: ART_STYLES[id % ART_STYLES.length],
  };
}

export function makeDemoCard(id: number, collection: string, artOverride?: NftCardData['artStyle']): NftCardData {
  const tierIdx = id % 19 === 0 ? 7 : id % 13 === 0 ? 6 : id % 7 === 0 ? 5 : id % 4 === 0 ? 4 : (id % 4);
  const tier = TIERS[Math.min(TIERS.length - 1, tierIdx)];
  const foil = tier === 'common' ? 'none' : FOILS[1 + (id % (FOILS.length - 1))];
  return {
    id: `nft-${collection.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${String(id).padStart(3, '0')}`,
    ...DEMO_CARDS[id % DEMO_CARDS.length],
    tier,
    foil,
    artStyle: artOverride ?? ART_STYLES[id % ART_STYLES.length],
    ownerHandle: `${OWNERS[id % OWNERS.length]}_${String((id * 7) % 89 + 10)}`,
    collection,
    lore: LORES[id % LORES.length],
  };
}

export function createInitialRingBuffer(spaceKind: SpaceKind = 'shrine'): RingBufferState {
  const s = SPACE_CONFIGS[spaceKind].scaleFactor;

  /** Each step begins elsewhere in the demo row: from one start, the same piece stood above itself on all three. */
  const makeBatch = (tag: string, start: number): OfferingDesign[] =>
    Array.from({ length: DEMO_ROW_LENGTH }, (_, i) => makeDemoOffering(i + 1, tag, demoCatalogIdFor(start + i) ?? null));

  const tierPos =
    spaceKind === 'temple'
      ? {
          upper: { yOffset: 1.22, zOffset: -0.82, halfWidth: 0.86, scaleBase: 0.86 },
          mid: { yOffset: 1.04, zOffset: -0.28, halfWidth: 0.98, scaleBase: 0.9 },
          front: { yOffset: 0.48, zOffset: 0.82, halfWidth: 1.12, scaleBase: 0.94 },
        }
      : spaceKind === 'altar'
        ? {
            upper: { yOffset: 0.811, zOffset: -0.6, halfWidth: 0.28, scaleBase: 0.28 },
            mid: { yOffset: 0.765, zOffset: -0.34, halfWidth: 0.34, scaleBase: 0.3 },
            front: { yOffset: 0.728, zOffset: -0.08, halfWidth: 0.35, scaleBase: 0.31 },
          }
        : {
            upper: { yOffset: 0.905 * s, zOffset: -0.32 * s, halfWidth: 1.36 * s, scaleBase: 0.88 * s },
            mid: { yOffset: 0.625 * s, zOffset: 0.32 * s, halfWidth: 1.54 * s, scaleBase: 0.92 * s },
            front: { yOffset: 0.345 * s, zOffset: 0.98 * s, halfWidth: 1.62 * s, scaleBase: 0.96 * s },
          };

  const tiers: Record<TierKey, RingTierState> = {
    upper: {
      key: 'upper',
      label: 'Upper Terrace (Procession)',
      mode: 'procession',
      displayMode: 'stream',
      items: makeBatch('Upper', 12),
      headPos: 0,
      dir: 1,
      visibleSlots: 5,
      baseSpeed: 0.22,
      dragVel: 0,
      isDragging: false,
      isHovered: false,
      idleTimer: 99,
      ...tierPos.upper,
    },
    mid: {
      key: 'mid',
      label: 'Middle Terrace (Current)',
      mode: 'current',
      displayMode: 'stream',
      items: makeBatch('Mid', 19),
      headPos: 31,
      dir: -1,
      visibleSlots: 6,
      baseSpeed: 0.26,
      dragVel: 0,
      isDragging: false,
      isHovered: false,
      idleTimer: 99,
      ...tierPos.mid,
    },
    front: {
      key: 'front',
      label: 'Front Terrace (Depth Orbit)',
      mode: 'orbit',
      displayMode: 'stream',
      items: makeBatch('Front', 4),
      headPos: 64,
      dir: 1,
      visibleSlots: 7,
      baseSpeed: 0.2,
      dragVel: 0,
      isDragging: false,
      isHovered: false,
      idleTimer: 99,
      ...tierPos.front,
    },
  };

  const shelfQueue: NftCardData[] = Array.from({ length: 60 }, (_, i) =>
    makeDemoCard(i + 1, 'Wall Shelf Gallery'),
  );

  const shelfSlots: ShelfSlotState[] = [];
  let idx = 0;
  for (let row = 0 as 0 | 1 | 2; row < 3; row = (row + 1) as 0 | 1 | 2) {
    for (let col = 0 as 0 | 1; col < 2; col = (col + 1) as 0 | 1) {
      shelfSlots.push({
        id: `L-${row}-${col}`,
        side: 'left',
        row,
        col,
        itemIdx: idx,
        periodSec: SHELF_PRIMES[row],
        timerSec: (idx * 2.1) % SHELF_PRIMES[row],
        fadeAlpha: 1,
        phase: 'idle',
      });
      idx++;
    }
    for (let col = 0 as 0 | 1; col < 2; col = (col + 1) as 0 | 1) {
      shelfSlots.push({
        id: `R-${row}-${col}`,
        side: 'right',
        row,
        col,
        itemIdx: idx,
        periodSec: SHELF_PRIMES[row + 3],
        timerSec: (idx * 2.9) % SHELF_PRIMES[row + 3],
        fadeAlpha: 1,
        phase: 'idle',
      });
      idx++;
    }
  }

  return {
    tiers,
    shelfQueue,
    shelfPtr: 12,
    shelfSlots,
    pedestals: {
      pedestalLeft: makeDemoCard(1, 'Left Pedestal', 'photoreal'),
      pedestalRight: makeDemoCard(2, 'Right Pedestal', 'anime'),
    },
    decor: {
      centralIcon: makeDemoCard(1, 'Hero Icon', 'photoreal'),
      roofCrest: makeDemoCard(3, 'Roof Crest', 'illustrated_25d'),
      bannerLeft: makeDemoCard(5, 'Left Banner', 'pixel'),
      bannerRight: makeDemoCard(7, 'Right Banner', 'anime'),
    },
  };
}

export function getTotalPoolSize(buf: RingBufferState): number {
  return (
    buf.tiers.upper.items.length +
    buf.tiers.mid.items.length +
    buf.tiers.front.items.length +
    buf.shelfQueue.length +
    Object.keys(buf.pedestals).length +
    Object.keys(buf.decor).length
  );
}

export function wrapIndex(idx: number, length: number): number {
  if (length <= 0) return 0;
  return ((idx % length) + length) % length;
}

export function injectOfferingAtNext(
  buf: RingBufferState,
  tierKey: TierKey,
  item: OfferingDesign,
  /** How many places into the visible line (1 = its left end). */
  offset = 1,
): number {
  const tier = buf.tiers[tierKey];
  const insertIdx = wrapIndex(Math.floor(tier.headPos) + offset, tier.items.length);
  tier.items.splice(insertIdx, 0, item);
  tier.idleTimer = 99;
  return insertIdx;
}

export function injectCardToShelfQueue(buf: RingBufferState, card: NftCardData): void {
  const idx = wrapIndex(buf.shelfPtr, buf.shelfQueue.length);
  buf.shelfQueue.splice(idx, 0, card);
  // Trigger immediate gentle manifest on first shelf slot
  if (buf.shelfSlots.length > 0) {
    buf.shelfSlots[0].timerSec = buf.shelfSlots[0].periodSec;
    buf.shelfSlots[0].phase = 'out';
  }
}

export function applyTierDisplayConfig(buf: RingBufferState, cfg: TierDisplayConfig): void {
  (['upper', 'mid', 'front'] as TierKey[]).forEach((tk) => {
    const setting = cfg[tk];
    if (!setting) return;
    const tier = buf.tiers[tk];
    tier.displayMode = setting.displayMode === 'all' ? 'all' : 'stream';
    const clamped = Math.max(3, Math.min(12, Math.round(setting.visibleSlots)));
    tier.visibleSlots = Number.isFinite(clamped) ? clamped : tier.visibleSlots;
    if (tier.displayMode === 'all') {
      tier.dragVel = 0;
    }
  });
}

export function getTierPortalEndpoints(tier: RingTierState): {
  left: [number, number, number];
  right: [number, number, number];
} {
  return {
    left: [-tier.halfWidth, tier.yOffset, tier.zOffset],
    right: [tier.halfWidth, tier.yOffset, tier.zOffset],
  };
}

/** A tier that does not run: "Keep All", or too few items to fill the line without repeating one. */
export function isStillTier(tier: RingTierState): boolean {
  return tier.displayMode === 'all' || tier.items.length <= tier.visibleSlots;
}

export function stepRingBuffer(
  buf: RingBufferState,
  dt: number,
  reducedMotion: boolean,
  appearance: RenderAppearance = 'universal_museum',
  compatibilityMode: CompatibilityMode = 'universal',
): void {
  const speedScale = reducedMotion ? 0 : 1;

  for (const tier of Object.values(buf.tiers)) {
    if (isStillTier(tier)) {
      tier.dragVel = 0;
      continue;
    }
    if (!tier.isDragging) {
      if (Math.abs(tier.dragVel) > 0.002) {
        tier.headPos += tier.dragVel * dt;
        tier.dragVel *= Math.exp(-3.4 * dt);
        tier.idleTimer = 0;
      } else {
        tier.dragVel = 0;
        tier.idleTimer += dt;
        if (!tier.isHovered && tier.idleTimer > 1.8) {
          tier.headPos += tier.dir * tier.baseSpeed * dt * speedScale;
        }
      }
    }
    tier.headPos = wrapIndex(tier.headPos, tier.items.length);
  }

  for (const slot of buf.shelfSlots) {
    // Nothing to rotate in: every card already has its own place.
    if (buf.shelfQueue.length <= buf.shelfSlots.length) break;
    slot.timerSec += dt * speedScale;
    if (slot.phase === 'idle' && slot.timerSec >= slot.periodSec) {
      slot.phase = 'out';
      slot.timerSec = 0;
    } else if (slot.phase === 'out') {
      slot.fadeAlpha = Math.max(0, slot.fadeAlpha - dt * 2.4);
      if (slot.fadeAlpha <= 0) {
        // Advance to next compatible item in the 60-card queue
        const qLen = buf.shelfQueue.length;
        for (let tries = 0; tries < qLen; tries++) {
          const candIdx = wrapIndex(buf.shelfPtr, qLen);
          buf.shelfPtr = (buf.shelfPtr + 1) % qLen;
          const verdict = evaluateNftCompatibility(
            buf.shelfQueue[candIdx].artStyle,
            appearance,
            compatibilityMode,
          );
          if (verdict !== 'filtered') {
            slot.itemIdx = candIdx;
            break;
          }
        }
        slot.phase = 'in';
      }
    } else if (slot.phase === 'in') {
      slot.fadeAlpha = Math.min(1, slot.fadeAlpha + dt * 2.4);
      if (slot.fadeAlpha >= 1) {
        slot.phase = 'idle';
      }
    }
  }
}

export interface VisibleTierSlot {
  slotIndex: number;
  itemIndex: number;
  item: OfferingDesign;
  u: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  scale: number;
  alpha: number;
}

/**
 * Gives ONLY the visible window (`visibleSlots`) out of the 100-item ring buffer
 * along with its horizontal procession / current / depth-orbit coordinates.
 */
/** The pieces just outside the visible part of a moving line, on both sides: a visitor may drag it either way. */
export function nextInLine(tier: RingTierState, ahead = 2): OfferingDesign[] {
  const len = tier.items.length;
  if (len === 0 || isStillTier(tier)) return [];
  const first = Math.floor(tier.headPos);
  return Array.from({ length: ahead }, (_, i) => [first - 1 - i, first + tier.visibleSlots + i])
    .flat()
    .map((i) => tier.items[wrapIndex(i, len)]);
}

export function sampleVisibleTierSlots(
  tier: RingTierState,
  appearance: RenderAppearance,
  compatibilityMode: CompatibilityMode,
): VisibleTierSlot[] {
  const len = tier.items.length;
  if (len === 0) return [];
  const baseIdx = Math.floor(tier.headPos);
  const out: VisibleTierSlot[] = [];

  if (isStillTier(tier)) {
    const picked: Array<{ itemIndex: number; item: OfferingDesign }> = [];
    for (let offset = 0; offset < len && picked.length < MAX_SHOW_ALL_PER_TIER; offset++) {
      const itemIndex = wrapIndex(baseIdx + offset, len);
      const item = tier.items[itemIndex];
      const verdict = evaluateNftCompatibility(item.artStyle, appearance, compatibilityMode);
      if (verdict !== 'filtered') {
        picked.push({ itemIndex, item });
      }
    }
    const count = picked.length;
    if (count === 0) return [];
    const scaleFactor = count > 10 ? 0.8 : 0.92;
    const zSpan = Math.max(0.25, tier.halfWidth);
    for (let i = 0; i < count; i++) {
      const { itemIndex, item } = picked[i];
      let worldX = 0;
      let worldZ = tier.zOffset;
      let u = 0.5;
      if (count <= 9) {
        // A few offerings gather in the middle instead of spreading to the ends.
        const gap = Math.min((2 * tier.halfWidth) / 6, (2 * tier.halfWidth) / Math.max(1, count - 1));
        worldX = (i - (count - 1) / 2) * gap;
        u = 0.5 + worldX / (2 * tier.halfWidth);
      } else {
        const row = i % 2;
        const rowCount = row === 0 ? Math.ceil(count / 2) : Math.floor(count / 2);
        const colIdx = Math.floor(i / 2);
        const uBase = rowCount <= 1 ? 0.5 : colIdx / (rowCount - 1);
        u = clamp01(rowCount > 1 ? uBase + (row === 1 ? 0.025 : -0.025) : 0.5);
        worldX = (u - 0.5) * 2 * tier.halfWidth * 0.94;
        worldZ = tier.zOffset + (row === 0 ? -0.065 : 0.065) * zSpan;
      }
      out.push({
        slotIndex: i,
        itemIndex,
        item,
        u,
        worldX,
        worldY: tier.yOffset,
        worldZ,
        scale: tier.scaleBase * scaleFactor,
        alpha: 1.0,
      });
    }
    return out;
  }

  const frac = tier.headPos - baseIdx;
  for (let s = 0; s < tier.visibleSlots; s++) {
    const itemIndex = wrapIndex(baseIdx + s, len);
    const item = tier.items[itemIndex];
    const verdict = evaluateNftCompatibility(item.artStyle, appearance, compatibilityMode);
    if (verdict === 'filtered') continue;

    const u = clamp01((s - frac) / Math.max(1, tier.visibleSlots - 1));
    const edgeFade = smoothstep(0, 0.16, u) * smoothstep(1, 0.84, u);
    if (edgeFade <= 0.02) continue;

    const worldX = (u - 0.5) * 2 * tier.halfWidth;
    let worldZ = tier.zOffset;
    let scale = tier.scaleBase;
    const alpha = edgeFade;

    if (tier.mode === 'orbit') {
      worldZ = tier.zOffset + Math.sin(u * Math.PI) * (tier.halfWidth * 0.16);
      scale = tier.scaleBase * (0.88 + 0.12 * Math.sin(u * Math.PI));
    }

    out.push({
      slotIndex: s,
      itemIndex,
      item,
      u,
      worldX,
      worldY: tier.yOffset,
      worldZ,
      scale,
      alpha,
    });
  }
  return out;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const span = e1 - e0;
  const t = clamp01(span !== 0 ? (x - e0) / span : 0);
  return t * t * (3 - 2 * t);
}
