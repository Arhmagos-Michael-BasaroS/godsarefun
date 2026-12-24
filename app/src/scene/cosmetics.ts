import type { SpaceKind, StyleId } from './types';

export type ArtifactSlotId = 'artifactLeft' | 'artifactRight';
export type PropSlotId = 'lanterns' | 'sideProps' | 'heroFrame' | 'trimFinish' | ArtifactSlotId;
export type CosmeticTier = 'free' | 'collectible_nft';

export interface CosmeticItem {
  id: string;
  slot: PropSlotId;
  name: string;
  tier: CosmeticTier;
  badge: string;
  swatch: string;
  summary: string;
  glbUri?: string;
  thumbUri?: string;
}

export type CosmeticLoadout = Record<PropSlotId, string>;

export const PROP_SLOT_LABELS: Record<PropSlotId, string> = {
  lanterns: 'Sanctuary Lanterns',
  sideProps: 'Courtyard Sculptures',
  heroFrame: 'Central Icon Halo',
  trimFinish: 'Sanctuary Trim Finish',
  artifactLeft: 'Altar Artifact, Left',
  artifactRight: 'Altar Artifact, Right',
};

export const PROP_SLOT_ORDER: PropSlotId[] = [
  'lanterns',
  'sideProps',
  'heroFrame',
  'trimFinish',
  'artifactLeft',
  'artifactRight',
];

/** Artifacts stand on the desk of an Altar; every other slot exists in all three spaces. */
export function isSlotInSpace(slot: PropSlotId, spaceKind: SpaceKind): boolean {
  return spaceKind === 'altar' || (slot !== 'artifactLeft' && slot !== 'artifactRight');
}

/** Relics for the desk of an Altar, sculpted by Arhmagos and made light by Cuserob's intake line. */
function artifacts(slot: ArtifactSlotId): CosmeticItem[] {
  const relic = (id: string, name: string, swatch: string, summary: string, badge = 'Relic'): CosmeticItem => ({
    id, slot, name, tier: 'collectible_nft', badge, swatch, summary,
    glbUri: `/models/artifacts/artifact_${id}.glb`,
    thumbUri: `/thumbs/thumb_artifact_${id}.jpg`,
  });
  return [
    { id: 'none', slot, name: 'Empty Place', tier: 'free', badge: 'Free', swatch: '#334155', summary: 'Leaves this corner of the desk free.' },
    relic('talisman_templar', 'Templar Talisman', '#e5e7eb', 'An aTalisman-M sculpt on its own pedestal.', 'aTalisman-M'),
    relic('talisman_wolf', 'Wolfpaw Talisman', '#94a3b8', 'An aTalisman-M sculpt on its own pedestal.', 'aTalisman-M'),
    relic('talisman_crimson', 'Crimson Vow Talisman', '#dc2626', 'An aTalisman-M sculpt on its own pedestal.', 'aTalisman-M'),
    relic('phoenix_feather', 'Phoenix Feather', '#f97316', 'An ember-orange feather with a gold quill, held by black crystal.'),
    relic('winged_key', 'Winged Key', '#c8a24a', 'An old brass key with two white wings, on a velvet cushion.'),
    relic('filigree_key', 'Filigree Key', '#8a6a4a', 'A bronze key with an open filigree bow and small wings, on a carved plinth.'),
    relic('hourglass', 'Golden Hourglass', '#e0a83c', 'Golden sand between twisted pillars of walnut and brass.'),
    relic('moon_medallion', 'Moon Medallion', '#aab4c4', 'A silver medallion with the phases of the moon around a moonstone, on a small easel.'),
    relic('sun_disc', 'Sun Disc', '#e3b65c', 'Golden rays around a citrine, tilted to the light on a black stand.'),
    relic('dragon_scale', 'Dragon Scale', '#4fb5a8', 'One great scale, teal and violet like mother-of-pearl, in a carved stone cradle.'),
    relic('owl_figurine', 'Quartz Owl', '#7c6a5c', 'A wise little owl of smoky quartz on three leather books.'),
    relic('brass_compass', 'Brass Compass', '#9a7b3c', 'An old brass compass with a blue needle, its lid open on a wooden base.'),
    relic('meteorite_shard', 'Meteorite Shard', '#3fb6d8', 'Dark iron from the sky with blue light in its cracks, on a steel stand.'),
    relic('crystal_cluster', 'Amethyst Geode', '#a78bfa', 'Clear quartz with violet tips, growing from a ring of rough stone.'),
    relic('golden_beetle', 'Golden Beetle', '#d4a83c', 'A golden beetle with lapis-blue wings, ready to fly from its marble block.'),
    relic('starlight_orb', 'Starlight Orb', '#3f6fd8', 'A deep blue sphere with a galaxy turning inside, on a three-armed bronze stand.'),
    relic('laurel_wreath', 'Laurel Wreath', '#c9a24a', 'A wreath of golden leaves, resting on a cushion of white marble.'),
    relic('singularity_orb', 'Ringed Sphere', '#8b5cf6', 'A black sphere in a tilted violet ring, on a dark steel tripod.'),
    relic('light_prism', 'Light Prism', '#e6dcf5', 'A crystal prism that throws a fan of pale rainbow over white stone.'),
    relic('victory_torch', 'Winged Torch', '#d4a83c', 'A golden torch with two wings and a sculpted flame, on marble steps.'),
    relic('genesis_cube', 'Genesis Cube', '#b8863c', 'A matte gold cube with fine circuit lines and a warm core, on black stone.'),
    relic('cog_heart', 'Heart of Cogs', '#9a6b3c', 'A brass heart full of cogwheels around one red stone, on an iron base.'),
    relic('sunburst_mirror', 'Sunburst Mirror', '#7a6a3c', 'A round bronze mirror with a sun on its back, in a carved wooden stand.'),
    relic('ember_stone', 'Ember Stone', '#f97316', 'A dark stone with glowing cracks, in an iron bowl of pale ash.'),
  ];
}

export const COSMETIC_CATALOG: Record<PropSlotId, CosmeticItem[]> = {
  artifactLeft: artifacts('artifactLeft'),
  artifactRight: artifacts('artifactRight'),
  lanterns: [
    {
      id: 'toro_granite',
      slot: 'lanterns',
      name: 'Mossy Granite Toro',
      tier: 'free',
      badge: 'Starter · Free',
      swatch: '#849482',
      summary: 'Carved mossy stone garden lantern with warm flickering firelight.',
      glbUri: '/models/props/prop_toro_granite.glb',
      thumbUri: '/thumbs/thumb_toro_granite.jpg',
    },
    {
      id: 'cyber_hex',
      slot: 'lanterns',
      name: 'Cyber-Jade Hex Lantern',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#ef4444',
      summary: 'Vermilion lacquer and brass hexagonal lantern with emerald lattice panes.',
      glbUri: '/models/props/prop_cyber_hex.glb',
      thumbUri: '/thumbs/thumb_cyber_hex.jpg',
    },
    {
      id: 'bronze_candelabra',
      slot: 'lanterns',
      name: 'Antique Brass Candelabra',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#c29b52',
      summary: 'Three-pillar brushed bronze vigil candelabra with carved ivory taper flames.',
      glbUri: '/models/props/prop_bronze_candelabra.glb',
      thumbUri: '/thumbs/thumb_bronze_candelabra.jpg',
    },
    {
      id: 'marble_urn',
      slot: 'lanterns',
      name: 'Carrara Cyan Brazier Urn',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#5eead4',
      summary: 'Fluted cream marble and gold pedestal urn with a luminous cyan collar.',
      glbUri: '/models/props/prop_marble_urn.glb',
      thumbUri: '/thumbs/thumb_marble_urn.jpg',
    },
    {
      id: 'neon_holo_pylon',
      slot: 'lanterns',
      name: 'Neon Holo-Stabilizer Pylon',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#38bdf8',
      summary: 'Brushed dark-titanium hexagonal beacon housing a suspended neon plasma core.',
      glbUri: '/models/props/prop_neon_holo_pylon.glb',
      thumbUri: '/thumbs/thumb_neon_holo_pylon.jpg',
    },
    {
      id: 'cog_brazier',
      slot: 'lanterns',
      name: 'Iron Cog Forge Brazier',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#f59e0b',
      summary: 'Riveted forged-iron brazier ringed by an antique brass cog collar and ember core.',
      glbUri: '/models/props/prop_cog_brazier.glb',
      thumbUri: '/thumbs/thumb_cog_brazier.jpg',
    },
    {
      id: 'voxel_lantern',
      slot: 'lanterns',
      name: 'Voxel Block Lantern',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#fde047',
      summary: 'Stepped cobblestone post and oak bracket holding a glowing golden pixel block lamp.',
      glbUri: '/models/props/prop_voxel_lantern.glb',
      thumbUri: '/thumbs/thumb_voxel_lantern.jpg',
    },
  ],
  sideProps: [
    {
      id: 'guardian_shiba',
      slot: 'sideProps',
      name: 'Moss Stone Shiba Guardians',
      tier: 'free',
      badge: 'Starter · Free',
      swatch: '#7d8b6c',
      summary: 'Cheerful stone Shibas with moss on their backs, keeping watch beside the Shrine.',
      glbUri: '/models/props/prop_guardian_shiba.glb',
      thumbUri: '/thumbs/thumb_prop_guardian_shiba.jpg',
    },
    {
      id: 'moss_boulders',
      slot: 'sideProps',
      name: 'Mossy Granite Clusters',
      tier: 'free',
      badge: 'Starter · Free',
      swatch: '#5d6b58',
      summary: 'Weathered forest boulders anchored with emerald moss and woodland ferns.',
      glbUri: '/models/props/prop_moss_boulders.glb',
      thumbUri: '/thumbs/thumb_moss_boulders.jpg',
    },
    {
      id: 'crystal_prisms',
      slot: 'sideProps',
      name: 'Lavender Quartz Prisms',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#d8b4fe',
      summary: 'Faceted pearl-lavender crystal spires mounted on rose-gold hexagonal plinths.',
      glbUri: '/models/props/prop_crystal_prisms.glb',
      thumbUri: '/thumbs/thumb_crystal_prisms.jpg',
    },
    {
      id: 'coral_travertine',
      slot: 'sideProps',
      name: 'Travertine Coral Outcrops',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#fb7185',
      summary: 'Tide-carved coastal limestone outcrops accented by living pink coral fans.',
      glbUri: '/models/props/prop_coral_travertine.glb',
      thumbUri: '/thumbs/thumb_coral_travertine.jpg',
    },
    {
      id: 'obsidian_monoliths',
      slot: 'sideProps',
      name: 'Basalt Circuit Monoliths',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#38bdf8',
      summary: 'Honed dark obsidian stone spires lined with glowing turquoise channel seams.',
      glbUri: '/models/props/prop_obsidian_monoliths.glb',
      thumbUri: '/thumbs/thumb_obsidian_monoliths.jpg',
    },
  ],
  heroFrame: [
    {
      id: 'arch_stone',
      slot: 'heroFrame',
      name: 'Classic Sanctuary Halo',
      tier: 'free',
      badge: 'Starter · Free',
      swatch: '#94a38f',
      summary: 'Clean luminous ring framed directly inside the central portal arch.',
    },
    {
      id: 'gold_astrolabe',
      slot: 'heroFrame',
      name: 'Champagne Gold Astrolabe',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#fbbf24',
      summary: 'Counter-rotating brushed antique-gold and cyan celestial rings.',
      glbUri: '/models/props/prop_gold_astrolabe.glb',
      thumbUri: '/thumbs/thumb_gold_astrolabe.jpg',
    },
    {
      id: 'jade_mandala',
      slot: 'heroFrame',
      name: 'Vermilion Jade Mandala',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#34d399',
      summary: 'Secular circular red lacquer portal framing an emerald geometric mandala.',
      glbUri: '/models/props/prop_jade_mandala.glb',
      thumbUri: '/thumbs/thumb_jade_mandala.jpg',
    },
    {
      id: 'prism_halo',
      slot: 'heroFrame',
      name: 'Pearlescent Prism Ring',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#e9d5ff',
      summary: 'Iridescent quartz ring flanked by twin levitating crystal octahedrons.',
      glbUri: '/models/props/prop_prism_halo.glb',
      thumbUri: '/thumbs/thumb_prism_halo.jpg',
    },
    {
      id: 'cyber_data_ring',
      slot: 'heroFrame',
      name: 'Cyber Orbital Data Ring',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#e879f9',
      summary: 'Precision orbital telemetry ring with glowing segmented arc emitters.',
      glbUri: '/models/props/prop_cyber_data_ring.glb',
      thumbUri: '/thumbs/thumb_cyber_data_ring.jpg',
    },
    {
      id: 'circuit_astrolabe',
      slot: 'heroFrame',
      name: 'Circuiticus Sovereign Astrolabe',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#22d3ee',
      summary: 'Counter-rotating sacred-gold compass ring and octagonal cyan PCB vector halo.',
      glbUri: '/models/props/prop_circuit_astrolabe.glb',
      thumbUri: '/thumbs/thumb_circuit_astrolabe.jpg',
    },
    {
      id: 'voxel_halo',
      slot: 'heroFrame',
      name: 'Voxel Emerald Halo',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#34d399',
      summary: 'Stepped pixelated gold ring paired with counter-spinning emerald voxel cubes.',
      glbUri: '/models/props/prop_voxel_halo.glb',
      thumbUri: '/thumbs/thumb_voxel_halo.jpg',
    },
  ],
  trimFinish: [
    {
      id: 'native_theme',
      slot: 'trimFinish',
      name: 'Native Theme Material',
      tier: 'free',
      badge: 'Starter · Free',
      swatch: '#6ee7b7',
      summary: 'Matches the active architectural sanctuary material finish.',
    },
    {
      id: 'vermilion_imperial',
      slot: 'trimFinish',
      name: 'Imperial Vermilion & Gold',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#dc2626',
      summary: 'Clads cornice and structural trims in crimson lacquer with brushed gold.',
    },
    {
      id: 'ivory_gilded',
      slot: 'trimFinish',
      name: 'Carrara Ivory & Gold',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#f5ebd6',
      summary: 'Swaps framing pillars and lintels to warm veined ivory marble.',
    },
    {
      id: 'obsidian_gilded',
      slot: 'trimFinish',
      name: 'Obsidian & Antique Brass',
      tier: 'collectible_nft',
      badge: 'Relic NFT',
      swatch: '#334155',
      summary: 'Applies honed dark basalt stonework with brushed antique bronze rails.',
    },
  ],
};

const STYLE_DEFAULT_LOADOUTS: Record<StyleId, Omit<CosmeticLoadout, ArtifactSlotId>> = {
  s1_forest: {
    lanterns: 'toro_granite',
    sideProps: 'guardian_shiba',
    heroFrame: 'arch_stone',
    trimFinish: 'native_theme',
  },
  s2_ivory: {
    lanterns: 'marble_urn',
    sideProps: 'crystal_prisms',
    heroFrame: 'gold_astrolabe',
    trimFinish: 'native_theme',
  },
  s11_liberty: {
    lanterns: 'marble_urn',
    sideProps: 'crystal_prisms',
    heroFrame: 'gold_astrolabe',
    trimFinish: 'native_theme',
  },
  s3_obsidian: {
    lanterns: 'bronze_candelabra',
    sideProps: 'obsidian_monoliths',
    heroFrame: 'arch_stone',
    trimFinish: 'native_theme',
  },
  s4_crimson: {
    lanterns: 'cyber_hex',
    sideProps: 'obsidian_monoliths',
    heroFrame: 'jade_mandala',
    trimFinish: 'native_theme',
  },
  s5_lagoon: {
    lanterns: 'marble_urn',
    sideProps: 'coral_travertine',
    heroFrame: 'prism_halo',
    trimFinish: 'native_theme',
  },
  s6_cyber_violet: {
    lanterns: 'neon_holo_pylon',
    sideProps: 'crystal_prisms',
    heroFrame: 'cyber_data_ring',
    trimFinish: 'native_theme',
  },
  s7_cyber_blue: {
    lanterns: 'neon_holo_pylon',
    sideProps: 'obsidian_monoliths',
    heroFrame: 'cyber_data_ring',
    trimFinish: 'native_theme',
  },
  s8_cogforge: {
    lanterns: 'cog_brazier',
    sideProps: 'obsidian_monoliths',
    heroFrame: 'gold_astrolabe',
    trimFinish: 'native_theme',
  },
  s9_circuiticus: {
    lanterns: 'neon_holo_pylon',
    sideProps: 'obsidian_monoliths',
    heroFrame: 'circuit_astrolabe',
    trimFinish: 'native_theme',
  },
  s10_voxel: {
    lanterns: 'voxel_lantern',
    sideProps: 'moss_boulders',
    heroFrame: 'voxel_halo',
    trimFinish: 'native_theme',
  },
};

export function getDefaultLoadoutForStyle(styleId: StyleId): CosmeticLoadout {
  return { ...STYLE_DEFAULT_LOADOUTS[styleId], artifactLeft: 'talisman_crimson', artifactRight: 'talisman_wolf' };
}

export function getCosmeticItem(slot: PropSlotId, id: string): CosmeticItem {
  const list = COSMETIC_CATALOG[slot];
  return list.find((item) => item.id === id) ?? list[0];
}

export function isKnownCosmeticId(slot: PropSlotId, id: string | null | undefined): id is string {
  if (!id) return false;
  return COSMETIC_CATALOG[slot].some((item) => item.id === id);
}

export function cycleCosmeticId(slot: PropSlotId, currentId: string): string {
  const list = COSMETIC_CATALOG[slot];
  const idx = list.findIndex((item) => item.id === currentId);
  if (idx < 0) return list[0].id;
  return list[(idx + 1) % list.length].id;
}
