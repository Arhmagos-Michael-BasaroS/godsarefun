import type { OfferingDesign } from './types';

/**
 * The sculpted offerings (Step 14). Models and thumbnails come from tools/blender_build_offerings.py.
 * `powerWeight` and `decayDays` are demo values for the studio HUD, not the economy's numbers.
 */
export interface OfferingCatalogItem {
  id: string;
  name: string;
  shortName: string;
  kind: OfferingDesign['kind'];
  glbUri: string;
  thumbUri: string;
  /** Size in the candle's own units (a candle is 0.16): the height, or the width for flat things. */
  sizeM: number;
  fit: 'height' | 'width';
  powerWeight: number;
  decayDays: number;
  /** Colour of the halo (and of the smoke, for incense and food). */
  tint: string;
  summary: string;
  /** Scanned or generated elsewhere (Hi3D) and reduced by tools/blender_import_offering.py: allowed to be heavier. */
  imported?: boolean;
  /** Petals, thin glass, folded paper: such a piece may take up to 14,000 triangles and 1 MB. Few of them, please. */
  fine?: boolean;
}

const item = (
  id: string,
  shortName: string,
  name: string,
  rest: Omit<OfferingCatalogItem, 'id' | 'name' | 'shortName' | 'glbUri' | 'thumbUri'>,
): OfferingCatalogItem => ({
  id,
  name,
  shortName,
  glbUri: `/models/offerings/offer_${id}.glb`,
  thumbUri: `/thumbs/thumb_offer_${id}.jpg`,
  ...rest,
});

export const OFFERING_CATALOG: readonly OfferingCatalogItem[] = [
  item('bol_filigree_gold', 'Gilded Beacon', 'Gilded Filigree Beacon', {
    kind: 'candle', sizeM: 0.25, fit: 'height', powerWeight: 18, decayDays: 7, tint: '#ffb04a',
    summary: 'A Beacon of Light in gold lattice, with a warm lantern crown.',
  }),
  item('bol_runic_violet', 'Violet Beacon', 'Runic Violet Beacon', {
    kind: 'candle', sizeM: 0.25, fit: 'height', powerWeight: 16, decayDays: 7, tint: '#8b5cf6',
    summary: 'A dark basalt Beacon of Light, carved with glowing constellation marks.',
  }),
  item('bol_winged_seraph', 'Winged Beacon', 'Winged Marble Beacon', {
    kind: 'candle', sizeM: 0.28, fit: 'height', powerWeight: 24, decayDays: 14, tint: '#ffd9a0',
    summary: 'A white marble Beacon of Light with two raised wings.',
  }),
  item('food_sushi_platter', 'Sushi Platter', 'Artisan Sushi Platter', {
    kind: 'food', sizeM: 0.27, fit: 'width', powerWeight: 12, decayDays: 3, tint: '#cfd8dc',
    summary: 'Nigiri, maki and warm tea on a lacquered tray.',
  }),
  item('incense_senko_censer', 'Incense Censer', 'Bronze Incense Censer', {
    kind: 'incense', sizeM: 0.21, fit: 'height', powerWeight: 10, decayDays: 1, tint: '#b8a894',
    summary: 'Three glowing sandalwood sticks in a footed bronze bowl.',
  }),
  item('bol_cog_copper', 'Copper Beacon', 'Riveted Copper Beacon', {
    kind: 'candle', sizeM: 0.25, fit: 'height', powerWeight: 18, decayDays: 7, tint: '#ff9a3c',
    summary: 'A Beacon of Light in riveted orange plate and copper pipes.',
  }),
  item('bol_amethyst_crystal', 'Amethyst Beacon', 'Amethyst Crystal Beacon', {
    kind: 'candle', sizeM: 0.26, fit: 'height', powerWeight: 22, decayDays: 14, tint: '#a06bff',
    summary: 'A crystal Beacon of Light with a constellation sleeping inside.',
  }),
  item('rin_bell_scroll', 'Bell & Scroll', 'Singing Bell & Blessing Scroll', {
    kind: 'relic', sizeM: 0.27, fit: 'width', powerWeight: 28, decayDays: 30, tint: '#ffd27a',
    summary: 'A bronze singing bell on its cushion, with a sealed blessing.',
  }),
  // Painted by Arhmagos (Nano Banana), sculpted in Hunyuan, baked by tools/blender_import_offering.py.
  item('hc_circuit_arcana', 'Circuit Arcana', 'Circuit Arcana Candle', {
    kind: 'candle', sizeM: 0.24, fit: 'height', powerWeight: 40, decayDays: 30, tint: '#ffa552', imported: true,
    summary: 'Gold orbits and violet circuits on black, under melted bronze wax.',
  }),
  item('hc_cog_forge', 'Cog Forge Candle', 'Cog Forge Candle', {
    kind: 'candle', sizeM: 0.19, fit: 'height', powerWeight: 32, decayDays: 30, tint: '#ffa552', imported: true,
    summary: 'Ivory wax in a riveted corset of iron, brass and turning gears.',
  }),
  item('hc_moon_sakura', 'Moon Sakura', 'Moon Sakura Candle', {
    kind: 'candle', sizeM: 0.17, fit: 'height', powerWeight: 32, decayDays: 30, tint: '#ffb877', imported: true,
    summary: 'Pale jade wax with rose-gold blossoms and a crescent moon.',
  }),
  item('lotus_blossom_bowl', 'Lotus Bowl', 'Jade Lotus Bowl', {
    kind: 'flower', sizeM: 0.2, fit: 'width', powerWeight: 14, decayDays: 3, tint: '#ffc6dc', imported: true,
    summary: 'An open lotus resting in a jade bowl.',
  }),
  item('golden_cat_cushion', 'Golden Cat', 'Golden Cat on a Cushion', {
    kind: 'relic', sizeM: 0.22, fit: 'width', powerWeight: 26, decayDays: 30, tint: '#ffd27a', imported: true,
    summary: 'A round cat of polished gold, asleep on a violet cushion with gold tassels.',
  }),
  item('singularity_artifact', 'Singularity Orb', 'Artifact of the Singularity', {
    kind: 'relic', sizeM: 0.24, fit: 'height', powerWeight: 30, decayDays: 30, tint: '#7fe8ff', imported: true,
    summary: 'A cracked obsidian sphere with light in its seams, held over a marble base by curved gold arms.',
  }),
  item('tea_matcha_set', 'Matcha Set', 'Ceremonial Matcha Set', {
    kind: 'food', sizeM: 0.22, fit: 'width', powerWeight: 11, decayDays: 2, tint: '#d6e6c8', imported: true,
    summary: 'Frothy matcha, a bamboo whisk and a scoop on black lacquer.',
  }),
  // Sculpted by Arhmagos in Hunyuan 3.1, 22 Dec; made light and lit by Cuserob's intake line. A living flame burns on each wick.
  item('vigil_candles', 'Vigil Candles', 'Vigil Candles on Brass', {
    kind: 'candle', sizeM: 0.24, fit: 'width', powerWeight: 20, decayDays: 7, tint: '#ffcf8a', imported: true,
    summary: 'Four ivory candles with fresh wax tears, on a hammered brass tray.',
  }),
  item('beeswax_tapers', 'Beeswax Tapers', 'Twin Beeswax Tapers', {
    kind: 'candle', sizeM: 0.22, fit: 'height', powerWeight: 16, decayDays: 7, tint: '#ffb347', imported: true,
    summary: 'Two honey-gold tapers dripping over a holder of carved oak.',
  }),
  item('floating_lotus_lamp', 'Lotus Lamp', 'Floating Lotus Lamp', {
    kind: 'candle', sizeM: 0.24, fit: 'width', powerWeight: 18, decayDays: 7, tint: '#ffc3d8', imported: true,
    summary: 'A porcelain lotus with a small flame at its heart, afloat on a jade dish.',
  }),
  item('paper_lantern_round', 'Paper Lantern', 'Crimson Paper Lantern', {
    kind: 'candle', sizeM: 0.27, fit: 'height', powerWeight: 18, decayDays: 7, tint: '#ff7a4a', imported: true,
    summary: 'A round paper lantern with bamboo ribs, a bent bamboo handle and a long tassel.',
  }),
  item('incense_coil', 'Incense Coil', 'Hanging Incense Coil', {
    kind: 'incense', sizeM: 0.25, fit: 'height', powerWeight: 12, decayDays: 3, tint: '#c2ad94', imported: true,
    summary: 'A slow spiral of incense on a curved bronze hanger, over its ash dish.',
  }),
  item('incense_celadon_vase', 'Celadon Incense', 'Celadon Incense Vase', {
    kind: 'incense', sizeM: 0.24, fit: 'height', powerWeight: 10, decayDays: 1, tint: '#b9c9c2', imported: true,
    summary: 'Six incense sticks smoking in a pale sea-green vase.',
  }),
  item('amber_chalice', 'Amber Chalice', 'Amber Glass Chalice', {
    kind: 'relic', sizeM: 0.25, fit: 'height', powerWeight: 24, decayDays: 30, tint: '#ffb24d', imported: true,
    summary: 'Dark amber glass under gold lace, on a carved gold stem and a black stone base.',
  }),
  item('jade_oil_lamp', 'Jade Oil Lamp', 'Leaf-Shaped Jade Oil Lamp', {
    kind: 'candle', sizeM: 0.24, fit: 'width', powerWeight: 16, decayDays: 7, tint: '#d8f0a8', imported: true,
    summary: 'A folded jade leaf full of pale oil, with one flame in the middle.',
  }),
  item('gongfu_tea_set', 'Clay Tea Set', 'Clay Tea Set on Bamboo', {
    kind: 'food', sizeM: 0.24, fit: 'width', powerWeight: 11, decayDays: 2, tint: '#e2d3bf', imported: true,
    summary: 'A small clay teapot and two steaming cups on a slatted bamboo tray.',
  }),
  item('peach_fruit_bowl', 'Fruit Bowl', 'Peaches & Pomegranate', {
    kind: 'food', sizeM: 0.21, fit: 'width', powerWeight: 12, decayDays: 3, tint: '#ffd0b8', imported: true,
    summary: 'Ripe peaches, dark plums and a split pomegranate, heaped in a glazed bowl.',
  }),
  item('honey_cakes', 'Honey Cakes', 'Three Honey Cakes', {
    kind: 'food', sizeM: 0.2, fit: 'width', powerWeight: 11, decayDays: 3, tint: '#ffe0a8', imported: true,
    summary: 'Three golden honey cakes with an almond on top, on a carved plate.',
  }),
  item('white_chrysanthemums', 'Chrysanthemums', 'White Chrysanthemums', {
    kind: 'flower', sizeM: 0.24, fit: 'width', powerWeight: 12, decayDays: 3, tint: '#eef0ff', imported: true, fine: true,
    summary: 'A bouquet of white chrysanthemums with a pale ribbon, laid on slate.',
  }),
  item('red_roses', 'Red Roses', 'Red Roses in Kraft Paper', {
    kind: 'flower', sizeM: 0.26, fit: 'height', powerWeight: 13, decayDays: 3, tint: '#ffa3a3', imported: true, fine: true,
    summary: 'Deep red roses in kraft paper and twine, on a block of white marble.',
  }),
  item('sunflower_basket', 'Sunflowers', 'Basket of Sunflowers', {
    kind: 'flower', sizeM: 0.25, fit: 'height', powerWeight: 13, decayDays: 3, tint: '#ffd98a', imported: true, fine: true,
    summary: 'Sunflowers in full bloom, gathered in a woven basket.',
  }),
  item('bronze_singing_bowl', 'Singing Bowl', 'Bronze Singing Bowl', {
    kind: 'relic', sizeM: 0.24, fit: 'width', powerWeight: 22, decayDays: 30, tint: '#ffd27a', imported: true,
    summary: 'A hammered bronze bowl on a red cushion, its wooden striker across the rim.',
  }),
  item('glass_wind_chime', 'Glass Chime', 'Glass Wind Chime', {
    kind: 'relic', sizeM: 0.26, fit: 'height', powerWeight: 20, decayDays: 30, tint: '#dff4ff', imported: true, fine: true,
    summary: 'Seven frosted glass tubes between two pieces of driftwood.',
  }),
  item('honey_jar', 'Honey Jar', 'Jar of Golden Honey', {
    kind: 'food', sizeM: 0.19, fit: 'height', powerWeight: 12, decayDays: 7, tint: '#ffb84d', imported: true,
    summary: 'Amber honey with a piece of comb, under a wooden lid with its spoon.',
  }),
  item('rustic_bread', 'Rustic Bread', 'Fresh Rustic Bread', {
    kind: 'food', sizeM: 0.25, fit: 'width', powerWeight: 10, decayDays: 2, tint: '#ffe9cf', imported: true,
    summary: 'A round loaf with a scored crust and two ears of wheat, on linen and a wooden board.',
  }),
  item('paper_cranes', 'Paper Cranes', 'A Flight of Paper Cranes', {
    kind: 'relic', sizeM: 0.23, fit: 'width', powerWeight: 20, decayDays: 14, tint: '#e6ecff', imported: true, fine: true,
    summary: 'Folded cranes in soft colours, gathered on a round white stone.',
  }),
  item('tin_star_lantern', 'Star Lantern', 'Tin Star Lantern', {
    kind: 'candle', sizeM: 0.25, fit: 'height', powerWeight: 18, decayDays: 7, tint: '#ffb45a', imported: true,
    summary: 'A star of worn tin on iron feet, with warm light behind small star windows.',
  }),
];

const BY_ID = new Map(OFFERING_CATALOG.map((o) => [o.id, o]));

export const DEFAULT_OFFERING_POWER = 12;
/** Incense without its own model burns in this censer. */
export const DEFAULT_INCENSE_ID = 'incense_senko_censer';

export function getOfferingCatalogItem(id: string | undefined): OfferingCatalogItem | undefined {
  return id ? BY_ID.get(id) : undefined;
}

/** How many places a demo line has. The row below closes into a circle of exactly this length. */
export const DEMO_ROW_LENGTH = 100;
/** Every fifth place is a plain candle: the shrine stays a place of candlelight. */
const PLAIN_EVERY = 5;

/**
 * Which piece stands at each place of a demo line. Each place takes the piece that was shown longest ago, counted
 * around the whole circle, and prefers another kind than its neighbours. So a step never shows the same piece twice,
 * not even where the line starts over, and a new piece in the catalog finds its place by itself.
 */
function buildDemoRow(pieces: readonly OfferingCatalogItem[]): ReadonlyArray<string | undefined> {
  const row: Array<OfferingCatalogItem | undefined> = [];
  const places = new Map<string, number[]>(pieces.map((o) => [o.id, []]));
  for (let at = 0; at < DEMO_ROW_LENGTH; at += 1) {
    if (at % PLAIN_EVERY === 1) {
      row.push(undefined);
      continue;
    }
    const before = row.filter((o) => o !== undefined).slice(-2);
    let best: OfferingCatalogItem | undefined;
    let bestScore = -Infinity;
    for (const o of pieces) {
      const gaps = places.get(o.id)!.map((p) => Math.min(at - p, DEMO_ROW_LENGTH - at + p));
      const score = Math.min(DEMO_ROW_LENGTH / 2, ...gaps) - (before.at(-1)?.kind === o.kind ? 6 : 0) - (before.at(-2)?.kind === o.kind ? 2 : 0);
      if (score > bestScore) [best, bestScore] = [o, score];
    }
    if (best) places.get(best.id)!.push(at);
    row.push(best);
  }
  return row.map((o) => o?.id);
}

/** The newest pieces take the first places, so a visitor meets them first. */
const DEMO_ROW = buildDemoRow([...OFFERING_CATALOG].reverse());

export function demoCatalogIdFor(index: number): string | undefined {
  const n = DEMO_ROW.length;
  return DEMO_ROW[((index % n) + n) % n];
}

export function designFromCatalog(o: OfferingCatalogItem, id: string): OfferingDesign {
  return {
    id,
    kind: o.kind,
    catalogId: o.id,
    displayName: o.name,
    glbUri: o.glbUri,
    thumbUri: o.thumbUri,
    heightM: o.sizeM,
    tint: o.tint,
    powerWeight: o.powerWeight,
    artStyle: 'photoreal',
    effect: o.kind === 'incense' ? 'smoke.sandalwood' : o.kind === 'food' ? 'smoke.steam' : 'flame.gold',
  };
}

export function offeringPower(o: OfferingDesign): number {
  return o.powerWeight ?? DEFAULT_OFFERING_POWER;
}

/** The mean weight of a whole tier: the power must not flicker while its visible window moves. */
export function meanOfferingPower(items: readonly OfferingDesign[]): number {
  if (items.length === 0) return 0;
  return items.reduce((sum, o) => sum + offeringPower(o), 0) / items.length;
}

export function offeringLabel(o: OfferingDesign, index: number): string {
  const name = o.displayName ?? (o.kind === 'incense' ? 'Sacred Incense' : 'Vigil Candle');
  return `${name} #${index + 1}`;
}
