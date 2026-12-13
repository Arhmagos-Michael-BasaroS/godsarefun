import type {
  BackdropPlateId,
  CameraPresetId,
  CompatibilityMode,
  NftArtStyle,
  RenderAppearance,
  SpaceKind,
  StyleId,
} from './types';

export interface StyleDefinition {
  id: StyleId;
  code: string;
  name: string;
  templeName: string;
  shrineName: string;
  altarName: string;
  tagline: string;
  primaryColor: string;
  secondaryColor: string;
  trimColor: string;
  accentGlow: string;
  waterColor: string;
  waterDeepColor: string;
  floorColor: string;
  fogColor: string;
  fogDensity: number;
  /** True uses wet-puddle masked cobblestone; false uses mirror pool / polished floor. */
  hasPuddleCourtyard: boolean;
  /** True draws surrounding forest birch/cedar trunks + sakura canopy; false draws coastal/desert/open sanctuary. */
  foliageMode: 'forest' | 'coastal' | 'desert' | 'minimal';
  archStyle: 'stone_niche' | 'marble_halo' | 'obsidian_halo' | 'moon_gate_cyber' | 'sea_glass_moon';
  pbrPrefix: string;
  defaultShellUri: string;
  defaultBackdropUrl: string;
  hdriUrl: string;
  envIntensity: number;
  /** Default lighting warmth (0 = cool cyan/moon, 1 = warm gold/amber). */
  warmth: number;
  floorRoughness: number;
  wallRoughness: number;
  trimMetalness: number;
  hasTierCandles: boolean;
  /** When true, runtime re-skins shared .glb shell meshes with procedural PBR + emissive accents. */
  skinLoadedShell?: boolean;
}

export const STYLES: Record<StyleId, StyleDefinition> = {
  s1_forest: {
    id: 's1_forest',
    code: 'S1',
    name: 'Ancient Forest Moss',
    templeName: 'Ancient Moss Cedar Pantheon',
    shrineName: 'Misty Cedar Garden Shrine',
    altarName: 'Mossy Bonsai Micro-Grotto',
    tagline: 'Mossy stone tiles, sakura canopy & mirror rainwater puddles',
    primaryColor: '#4c544f',
    secondaryColor: '#363b36',
    trimColor: '#7a6246',
    accentGlow: '#6ee7b7',
    waterColor: '#1f3632',
    waterDeepColor: '#0b1817',
    floorColor: '#39403a',
    fogColor: '#56686b',
    fogDensity: 0.022,
    hasPuddleCourtyard: true,
    foliageMode: 'forest',
    archStyle: 'stone_niche',
    pbrPrefix: 'moss_cobble',
    defaultShellUri: '/models/s1_shrine_shell.glb',
    defaultBackdropUrl: '/backgrounds/env_forest_dawn_pano.jpg',
    hdriUrl: '/hdri/misty_dawn_1k.hdr',
    envIntensity: 0.90,
    warmth: 0.65,
    floorRoughness: 0.86,
    wallRoughness: 0.88,
    trimMetalness: 0.25,
    hasTierCandles: false,
  },
  s2_ivory: {
    id: 's2_ivory',
    code: 'S2',
    name: 'Ivory Marble Circuit',
    templeName: 'Imperial Ivory Marble Pantheon',
    shrineName: 'Ivory Marble Circuit Shrine',
    altarName: 'Alabaster & Gold Reliquary',
    tagline: 'Carrara marble, brushed champagne gold & cyan seam inlays',
    primaryColor: '#ebe3d5',
    secondaryColor: '#d7cab7',
    trimColor: '#d4af37',
    accentGlow: '#5eead4',
    waterColor: '#3f6d75',
    waterDeepColor: '#16333b',
    floorColor: '#dcd2c2',
    fogColor: '#9fb4be',
    fogDensity: 0.011,
    hasPuddleCourtyard: false,
    foliageMode: 'minimal',
    archStyle: 'marble_halo',
    pbrPrefix: 'ivory_marble',
    defaultShellUri: '/models/s2_ivory_shell.glb',
    defaultBackdropUrl: '/backgrounds/env_celestial_gold_pano.jpg',
    hdriUrl: '/hdri/kiara_8_sunset_1k.hdr',
    envIntensity: 0.95,
    warmth: 0.58,
    floorRoughness: 0.22,
    wallRoughness: 0.34,
    trimMetalness: 0.88,
    hasTierCandles: false,
  },
  s3_obsidian: {
    id: 's3_obsidian',
    code: 'S3',
    name: 'Obsidian Vigil',
    templeName: 'Obsidian Sovereign Basilica',
    shrineName: 'Obsidian Vigil Shrine',
    altarName: 'Obsidian Collector Vault',
    tagline: 'Honed dark basalt, antique brass filigree & flickering wax vigils',
    primaryColor: '#252930',
    secondaryColor: '#181b21',
    trimColor: '#b9934c',
    accentGlow: '#67e8f9',
    waterColor: '#101920',
    waterDeepColor: '#05080b',
    floorColor: '#191d24',
    fogColor: '#0d121a',
    fogDensity: 0.016,
    hasPuddleCourtyard: false,
    foliageMode: 'minimal',
    archStyle: 'obsidian_halo',
    pbrPrefix: 'obsidian_slate',
    defaultShellUri: '/models/s3_obsidian_shell.glb',
    defaultBackdropUrl: '/backgrounds/BG3_starlit_obsidian_cosmos.jpg',
    hdriUrl: '/hdri/courtyard_night_1k.hdr',
    envIntensity: 0.78,
    warmth: 0.55,
    floorRoughness: 0.14,
    wallRoughness: 0.42,
    trimMetalness: 0.84,
    hasTierCandles: true,
  },
  s4_crimson: {
    id: 's4_crimson',
    code: 'S4',
    name: 'Vermilion Jade Cyber',
    templeName: 'Vermilion Imperial Rotunda',
    shrineName: 'Vermilion Jade Cyber-Shrine',
    altarName: 'Neon Lacquer Cyber-Desk',
    tagline: 'Vermilion lacquer, charred wood & emerald Moon-Gate mandala',
    primaryColor: '#9b231e',
    secondaryColor: '#281e1c',
    trimColor: '#c79e49',
    accentGlow: '#34d399',
    waterColor: '#0e2824',
    waterDeepColor: '#040e0d',
    floorColor: '#1b1d21',
    fogColor: '#111c1c',
    fogDensity: 0.015,
    hasPuddleCourtyard: true,
    foliageMode: 'minimal',
    archStyle: 'moon_gate_cyber',
    pbrPrefix: 'dark_wood',
    defaultShellUri: '/models/s4_crimson_shell.glb',
    defaultBackdropUrl: '/backgrounds/env_cyber_jade_night_pano.jpg',
    hdriUrl: '/hdri/courtyard_night_1k.hdr',
    envIntensity: 0.72,
    warmth: 0.48,
    floorRoughness: 0.18,
    wallRoughness: 0.36,
    trimMetalness: 0.72,
    hasTierCandles: false,
  },
  s5_lagoon: {
    id: 's5_lagoon',
    code: 'S5',
    name: 'Crystal Lagoon Island',
    templeName: 'Aegean Oasis Sun Pantheon',
    shrineName: 'Crystal Lagoon Island Shrine',
    altarName: 'Pastel Prism Cloud Altar',
    tagline: 'Sunlit limestone Moon-Gate, turquoise water & sparkling sun blinks',
    primaryColor: '#e4d8c3',
    secondaryColor: '#a69882',
    trimColor: '#56c8d8',
    accentGlow: '#38bdf8',
    waterColor: '#1696a6',
    waterDeepColor: '#07485b',
    floorColor: '#c9b89c',
    fogColor: '#8ec7d4',
    fogDensity: 0.009,
    hasPuddleCourtyard: false,
    foliageMode: 'coastal',
    archStyle: 'sea_glass_moon',
    pbrPrefix: 'weathered_stone',
    defaultShellUri: '/models/s5_lagoon_shell.glb',
    defaultBackdropUrl: '/backgrounds/BG5_astral_dune_oasis_sky.jpg',
    hdriUrl: '/hdri/umhlanga_sunrise_1k.hdr',
    envIntensity: 0.95,
    warmth: 0.92,
    floorRoughness: 0.45,
    wallRoughness: 0.56,
    trimMetalness: 0.65,
    hasTierCandles: false,
  },
  s6_cyber_violet: {
    id: 's6_cyber_violet',
    code: 'S6',
    name: 'Cyberpunk Violet Neon',
    templeName: 'Neon Synth-Violet Pantheon',
    shrineName: 'Cyberpunk Violet Grid Shrine',
    altarName: 'Synth-Violet Console Altar',
    tagline: 'Anodized obsidian steel, synth-violet neon conduits & wet mirror reflections',
    primaryColor: '#221833',
    secondaryColor: '#130d20',
    trimColor: '#c084fc',
    accentGlow: '#e879f9',
    waterColor: '#1a1030',
    waterDeepColor: '#090514',
    floorColor: '#161124',
    fogColor: '#120b24',
    fogDensity: 0.015,
    hasPuddleCourtyard: true,
    foliageMode: 'minimal',
    archStyle: 'moon_gate_cyber',
    pbrPrefix: 'cyber_violet',
    defaultShellUri: '/models/s6_cyber_violet_shell.glb',
    defaultBackdropUrl: '/backgrounds/BG7_cyber_violet_skyline.jpg',
    hdriUrl: '/hdri/courtyard_night_1k.hdr',
    envIntensity: 0.84,
    warmth: 0.28,
    floorRoughness: 0.14,
    wallRoughness: 0.28,
    trimMetalness: 0.86,
    hasTierCandles: false,
  },
  s7_cyber_blue: {
    id: 's7_cyber_blue',
    code: 'S7',
    name: 'Cyberpunk Holo-Blue',
    templeName: 'Holo-Blue Neon Megapantheon',
    shrineName: 'Cyber-Blue Decal Grid Shrine',
    altarName: 'Holo-Blue Telemetry Desk',
    tagline: 'Rain-slick cobalt steel, luminous cyan holo-decals & deep neon mist',
    primaryColor: '#122436',
    secondaryColor: '#0a1624',
    trimColor: '#38bdf8',
    accentGlow: '#38bdf8',
    waterColor: '#0b2238',
    waterDeepColor: '#040e1a',
    floorColor: '#0f1c2b',
    fogColor: '#091826',
    fogDensity: 0.016,
    hasPuddleCourtyard: true,
    foliageMode: 'minimal',
    archStyle: 'moon_gate_cyber',
    pbrPrefix: 'cyber_blue',
    defaultShellUri: '/models/s7_cyber_blue_shell.glb',
    defaultBackdropUrl: '/backgrounds/BG8_cyber_blue_holocity.jpg',
    hdriUrl: '/hdri/courtyard_night_1k.hdr',
    envIntensity: 0.86,
    warmth: 0.18,
    floorRoughness: 0.12,
    wallRoughness: 0.26,
    trimMetalness: 0.88,
    hasTierCandles: false,
  },
  s8_cogforge: {
    id: 's8_cogforge',
    code: 'S8',
    name: 'Iron Cog Forge-Vault',
    templeName: 'Iron Cog Forge-Cathedral',
    shrineName: 'Brass Gear Sanctum Shrine',
    altarName: 'Artificer Cogwork Altar',
    tagline: 'Riveted dark forge iron, antique brass cogwork, crimson enamel & furnace glow',
    primaryColor: '#2c2523',
    secondaryColor: '#1b1615',
    trimColor: '#c89442',
    accentGlow: '#f59e0b',
    waterColor: '#241814',
    waterDeepColor: '#0e0907',
    floorColor: '#211b19',
    fogColor: '#191210',
    fogDensity: 0.016,
    hasPuddleCourtyard: false,
    foliageMode: 'minimal',
    archStyle: 'obsidian_halo',
    pbrPrefix: 'iron_cogforge',
    defaultShellUri: '/models/s8_cogforge_shell.glb',
    defaultBackdropUrl: '/backgrounds/BG9_iron_cog_foundry.jpg',
    hdriUrl: '/hdri/courtyard_night_1k.hdr',
    envIntensity: 0.80,
    warmth: 0.88,
    floorRoughness: 0.26,
    wallRoughness: 0.42,
    trimMetalness: 0.90,
    hasTierCandles: true,
  },
  s9_circuiticus: {
    id: 's9_circuiticus',
    code: 'S9',
    name: 'Modern Circuiticus',
    templeName: 'Circuiticus Sovereign Pantheon',
    shrineName: 'Modern Circuiticus Shrine',
    altarName: 'Circuiticus Talisman Vault',
    tagline: 'Carbon-fiber weave, glowing cyan & sacred-gold PCB vector traces & gilded conduits',
    primaryColor: '#181e26',
    secondaryColor: '#0f141b',
    trimColor: '#eab308',
    accentGlow: '#22d3ee',
    waterColor: '#0d1d29',
    waterDeepColor: '#040a10',
    floorColor: '#141a22',
    fogColor: '#0b141e',
    fogDensity: 0.014,
    hasPuddleCourtyard: false,
    foliageMode: 'minimal',
    archStyle: 'obsidian_halo',
    pbrPrefix: 'circuiticus_carbon',
    defaultShellUri: '/models/s9_circuiticus_shell.glb',
    defaultBackdropUrl: '/backgrounds/BG10_circuiticus_nexus.jpg',
    hdriUrl: '/hdri/courtyard_night_1k.hdr',
    envIntensity: 0.86,
    warmth: 0.56,
    floorRoughness: 0.16,
    wallRoughness: 0.30,
    trimMetalness: 0.90,
    hasTierCandles: false,
  },
  s10_voxel: {
    id: 's10_voxel',
    code: 'S10',
    name: 'Voxel Block Citadel',
    templeName: 'Voxel Block Grand Citadel',
    shrineName: 'Voxel Stone Garden Shrine',
    altarName: 'Voxel Crafter Tabletop Altar',
    tagline: 'Crisp nearest-neighbor voxel stone bricks, oak planks & luminous block lanterns',
    primaryColor: '#7a847b',
    secondaryColor: '#566057',
    trimColor: '#d9a441',
    accentGlow: '#fde047',
    waterColor: '#2589bd',
    waterDeepColor: '#104973',
    floorColor: '#6b7569',
    fogColor: '#8ebcd4',
    fogDensity: 0.010,
    hasPuddleCourtyard: false,
    foliageMode: 'forest',
    archStyle: 'stone_niche',
    pbrPrefix: 'voxel_blocks',
    defaultShellUri: '/models/s10_voxel_shell.glb',
    defaultBackdropUrl: '/backgrounds/BG11_voxel_block_citadel.jpg',
    hdriUrl: '/hdri/misty_dawn_1k.hdr',
    envIntensity: 0.92,
    warmth: 0.78,
    floorRoughness: 0.78,
    wallRoughness: 0.82,
    trimMetalness: 0.28,
    hasTierCandles: false,
  },
  s11_liberty: {
    id: 's11_liberty',
    code: 'S11',
    name: 'Stars & Stripes',
    templeName: 'Hall of Stars & Stripes',
    shrineName: 'Stars & Stripes Shrine',
    altarName: 'Liberty Desk',
    tagline: 'White marble, waving flags, bunting & slow fireworks',
    primaryColor: '#f4f1ea',
    secondaryColor: '#1b2a52',
    trimColor: '#d4af37',
    accentGlow: '#7fb2ff',
    waterColor: '#1d3560',
    waterDeepColor: '#0a1430',
    floorColor: '#dcd2c2',
    fogColor: '#1a2340',
    fogDensity: 0.011,
    hasPuddleCourtyard: false,
    foliageMode: 'minimal',
    archStyle: 'marble_halo',
    pbrPrefix: 'ivory_marble',
    defaultShellUri: '/models/s2_ivory_shell.glb',
    defaultBackdropUrl: '/backgrounds/BG3_starlit_obsidian_cosmos.jpg',
    hdriUrl: '/hdri/courtyard_night_1k.hdr',
    envIntensity: 0.95,
    warmth: 0.5,
    floorRoughness: 0.22,
    wallRoughness: 0.34,
    trimMetalness: 0.88,
    hasTierCandles: false,
  },
};

export const STYLE_LIST: StyleDefinition[] = Object.values(STYLES);

export const BACKDROP_PLATES: Array<{ id: BackdropPlateId; label: string; url: string | null }> = [
  { id: 'auto', label: 'Vista: Auto Theme', url: null },
  { id: 'bg1', label: 'BG1: Cedar Sakura Forest', url: '/backgrounds/BG1_misty_cedar_sakura_forest.jpg' },
  { id: 'bg2', label: 'BG2: Celestial Ivory Hall', url: '/backgrounds/BG2_celestial_ivory_gallery.jpg' },
  { id: 'bg3', label: 'BG3: Starlit Obsidian Cosmos', url: '/backgrounds/BG3_starlit_obsidian_cosmos.jpg' },
  { id: 'bg4', label: 'BG4: Cyber-Jade Courtyard', url: '/backgrounds/BG4_rainy_cyber_jade_courtyard.jpg' },
  { id: 'bg5', label: 'BG5: Astral Dune Oasis', url: '/backgrounds/BG5_astral_dune_oasis_sky.jpg' },
  { id: 'bg6', label: 'BG6: Pastel Prism Horizon', url: '/backgrounds/BG6_pastel_prism_cloud_horizon.jpg' },
  { id: 'bg7', label: 'BG7: Cyber-Violet Skyline', url: '/backgrounds/BG7_cyber_violet_skyline.jpg' },
  { id: 'bg8', label: 'BG8: Holo-Blue Megacity', url: '/backgrounds/BG8_cyber_blue_holocity.jpg' },
  { id: 'bg9', label: 'BG9: Iron Cog Foundry', url: '/backgrounds/BG9_iron_cog_foundry.jpg' },
  { id: 'bg10', label: 'BG10: Circuiticus Nexus', url: '/backgrounds/BG10_circuiticus_nexus.jpg' },
  { id: 'bg11', label: 'BG11: Voxel Block Citadel', url: '/backgrounds/BG11_voxel_block_citadel.jpg' },
  { id: 'sky_only', label: 'Sky Dome Only', url: null },
];

export function resolveBackdropUrl(plateId: BackdropPlateId, styleId: StyleId): string | null {
  if (plateId === 'sky_only') return null;
  if (plateId === 'auto') return STYLES[styleId].defaultBackdropUrl;
  return BACKDROP_PLATES.find((b) => b.id === plateId)?.url ?? STYLES[styleId].defaultBackdropUrl;
}

export interface SpaceKindConfig {
  id: SpaceKind;
  label: string;
  scaleFactor: number;
  cameraBase: [number, number, number];
  cameraTarget: [number, number, number];
  minDistance: number;
  maxDistance: number;
  maxAzimuthRad: number;
  waterSize: [number, number];
  lanternCountDefault: number;
  activeShelfSlots: number;
}

export const SPACE_CONFIGS: Record<SpaceKind, SpaceKindConfig> = {
  temple: {
    id: 'temple',
    label: 'Temple',
    scaleFactor: 1.0,
    cameraBase: [0, 2.05, 4.95],
    cameraTarget: [0, 2.65, -1.25],
    minDistance: 2.0,
    maxDistance: 6.35,
    maxAzimuthRad: 0.44,
    waterSize: [11.4, 11.4],
    lanternCountDefault: 2,
    activeShelfSlots: 12,
  },
  shrine: {
    id: 'shrine',
    label: 'Shrine',
    scaleFactor: 1.38,
    cameraBase: [0, 3.1, 10.2],
    cameraTarget: [0, 1.95, -0.4],
    minDistance: 4.2,
    // The default view sits at ~10.7: a step back, never past the end of the touch-grass meadow (Arhmagos, 13 Dec).
    maxDistance: 12.5,
    maxAzimuthRad: 0.48,
    waterSize: [74, 68],
    lanternCountDefault: 4,
    activeShelfSlots: 12,
  },
  altar: {
    id: 'altar',
    label: 'Altar',
    scaleFactor: 0.62,
    cameraBase: [0, 1.38, 1.98],
    cameraTarget: [0, 0.98, -0.45],
    minDistance: 1.15,
    maxDistance: 2.75,
    maxAzimuthRad: 0.38,
    waterSize: [4.2, 3.2],
    lanternCountDefault: 2,
    activeShelfSlots: 12,
  },
};

const TEMPLE_ROTUNDA_SHELLS: Record<StyleId, string> = {
  s1_forest: '/models/temple_rotunda_s1.glb',
  s2_ivory: '/models/temple_rotunda_s2.glb',
  s3_obsidian: '/models/temple_rotunda_s3.glb',
  s4_crimson: '/models/temple_rotunda_s4.glb',
  s5_lagoon: '/models/temple_rotunda_s5.glb',
  s6_cyber_violet: '/models/temple_rotunda_s6.glb',
  s7_cyber_blue: '/models/temple_rotunda_s7.glb',
  s8_cogforge: '/models/temple_rotunda_s8.glb',
  s9_circuiticus: '/models/temple_rotunda_s9.glb',
  s10_voxel: '/models/temple_rotunda_s10.glb',
  s11_liberty: '/models/temple_rotunda_s2.glb',
};

const ALTAR_DESK_SHELLS: Record<StyleId, string> = {
  s1_forest: '/models/altar_desk_s1.glb',
  s2_ivory: '/models/altar_desk_s2.glb',
  s3_obsidian: '/models/altar_desk_s3.glb',
  s4_crimson: '/models/altar_desk_s4.glb',
  s5_lagoon: '/models/altar_desk_s5.glb',
  s6_cyber_violet: '/models/altar_desk_s6.glb',
  s7_cyber_blue: '/models/altar_desk_s7.glb',
  s8_cogforge: '/models/altar_desk_s8.glb',
  s9_circuiticus: '/models/altar_desk_s9.glb',
  s10_voxel: '/models/altar_desk_s10.glb',
  s11_liberty: '/models/altar_desk_s2.glb',
};

/** A `?shell=` link may only point at our own models: never at another site, a blob or a data URI. */
export function safeShellUri(uri: string | null | undefined): string | undefined {
  return uri && /^\/models\/[\w-]+\.glb$/.test(uri) ? uri : undefined;
}

/** Resolve distinct architectural shell URI for each Space Archetype and style palette. */
export function resolveDefaultShellUri(spaceKind: SpaceKind, styleId: StyleId): string {
  if (spaceKind === 'temple') return TEMPLE_ROTUNDA_SHELLS[styleId];
  if (spaceKind === 'altar') return ALTAR_DESK_SHELLS[styleId];
  return STYLES[styleId].defaultShellUri;
}

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: Record<SpaceKind, CameraPreset[]> = {
  temple: [
    { id: 'hero', label: 'Hero', position: [0, 2.05, 4.95], target: [0, 2.65, -1.25] },
    { id: 'vista', label: 'Oculus Dome', position: [0, 1.35, 3.65], target: [0, 6.25, -0.65] },
    { id: 'offerings', label: 'Altar Dais', position: [1.18, 2.15, 2.35], target: [0, 1.05, -0.55] },
    { id: 'gallery', label: 'Niche Gallery', position: [0.65, 2.25, 2.45], target: [-1.65, 2.15, -3.55] },
  ],
  shrine: [
    { id: 'hero', label: 'Hero', position: [0, 3.1, 10.2], target: [0, 1.95, -0.4] },
    { id: 'vista', label: 'Sky Vista', position: [0, 1.25, 8.6], target: [0, 3.45, -2.5] },
    { id: 'offerings', label: 'Terrace', position: [1.75, 2.35, 4.85], target: [0, 1.05, 0.35] },
    { id: 'gallery', label: 'Courtyard', position: [-3.2, 2.6, 7.6], target: [0.35, 1.85, -0.85] },
  ],
  altar: [
    { id: 'hero', label: 'Hero', position: [0, 1.38, 1.98], target: [0, 0.98, -0.45] },
    { id: 'vista', label: 'Wall Garland', position: [0, 1.55, 1.48], target: [-0.25, 1.52, -1.02] },
    { id: 'offerings', label: 'Desk Riser', position: [0.44, 1.22, 0.92], target: [0, 0.84, -0.42] },
    { id: 'gallery', label: 'Study Angle', position: [-0.68, 1.38, 1.72], target: [0.12, 1.02, -0.58] },
  ],
};

export interface RenderAppearanceConfig {
  id: RenderAppearance;
  label: string;
  category: 'dedicated' | 'universal';
  summary: string;
  nativeStyles: NftArtStyle[];
  edgeStrength: number;
  pixelSize: number;
  saturationBoost: number;
  bloomBoost: number;
}

export const RENDER_APPEARANCES: Record<RenderAppearance, RenderAppearanceConfig> = {
  photoreal: {
    id: 'photoreal',
    label: '3D Photorealism',
    category: 'dedicated',
    summary: 'Full PBR + HDR reflections + SSR + GTAO + optical blinks',
    nativeStyles: ['photoreal'],
    edgeStrength: 0,
    pixelSize: 1,
    saturationBoost: 1.0,
    bloomBoost: 1.0,
  },
  anime: {
    id: 'anime',
    label: 'Anime Cel-Shaded',
    category: 'dedicated',
    summary: 'Crisp ink Sobel contours + vibrant saturation + luminous bloom',
    nativeStyles: ['anime'],
    edgeStrength: 0.42,
    pixelSize: 1,
    saturationBoost: 1.32,
    bloomBoost: 1.25,
  },
  pixel_hd2d: {
    id: 'pixel_hd2d',
    label: 'Pixel HD-2D',
    category: 'dedicated',
    summary: 'Sharp 32-bit HD-2D pixel edges + stepped color depth + legible cards',
    nativeStyles: ['pixel'],
    edgeStrength: 0.35,
    pixelSize: 3,
    saturationBoost: 1.18,
    bloomBoost: 0.5,
  },
  illustrated_25d: {
    id: 'illustrated_25d',
    label: '2.5D Illustrated',
    category: 'dedicated',
    summary: 'Warm storybook tone + delicate sketch ink + parchment softness',
    nativeStyles: ['illustrated_25d'],
    edgeStrength: 0.18,
    pixelSize: 1,
    saturationBoost: 1.08,
    bloomBoost: 0.85,
  },
  universal_arcane: {
    id: 'universal_arcane',
    label: 'Stylized Arcane (Universal)',
    category: 'universal',
    summary: 'Artistic bridge welcoming 3D, Anime & 2.5D offerings harmoniously',
    nativeStyles: ['photoreal', 'anime', 'illustrated_25d'],
    edgeStrength: 0.08,
    pixelSize: 1,
    saturationBoost: 1.14,
    bloomBoost: 1.1,
  },
  universal_museum: {
    id: 'universal_museum',
    label: 'Holofoil Museum (Universal)',
    category: 'universal',
    summary: 'Curated vitrine wrapping any NFT medium cleanly inside holofoil cards',
    nativeStyles: ['photoreal', 'anime', 'pixel', 'illustrated_25d'],
    edgeStrength: 0,
    pixelSize: 1,
    saturationBoost: 0.98,
    bloomBoost: 0.95,
  },
};

export const RENDER_APPEARANCE_LIST: RenderAppearanceConfig[] = Object.values(RENDER_APPEARANCES);

export type NftPlacementVerdict = 'native' | 'framed' | 'filtered';

/**
 * Determines whether an NFT of `nftStyle` renders directly, inside a collector frame,
 * or is filtered out given the active space `appearance` and `compatibilityMode`.
 */
export function evaluateNftCompatibility(
  nftStyle: NftArtStyle | undefined,
  appearance: RenderAppearance,
  mode: CompatibilityMode,
): NftPlacementVerdict {
  const effectiveStyle: NftArtStyle = nftStyle ?? 'photoreal';
  if (mode === 'universal' || appearance === 'universal_museum') {
    return appearance === 'universal_museum' ? 'framed' : 'native';
  }
  const cfg = RENDER_APPEARANCES[appearance];
  if (cfg.nativeStyles.includes(effectiveStyle)) {
    return 'native';
  }
  return mode === 'frame_fallback' ? 'framed' : 'filtered';
}

export function getSpaceDisplayTitle(spaceKind: SpaceKind, styleId: StyleId): string {
  const s = STYLES[styleId];
  if (spaceKind === 'temple') return s.templeName;
  if (spaceKind === 'altar') return s.altarName;
  return s.shrineName;
}

/**
 * The cyber and voxel Shrine shells share S1's anchors, but their step caps are thinner (the tops sit 4.5-5.5 cm
 * lower) and their shelves taller (14-15 cm higher), so offerings floated and shelf cards sank into the boards
 * (Arhmagos, 13 Dec; measured from the shells' own vertices). Shell units; the engine scales them like the shell.
 */
export const SHELL_FIT: Partial<Record<StyleId, { steps: number; shelves: number }>> = {
  s6_cyber_violet: { steps: -0.055, shelves: 0.14 },
  s7_cyber_blue: { steps: -0.055, shelves: 0.14 },
  s9_circuiticus: { steps: -0.055, shelves: 0.14 },
  s10_voxel: { steps: -0.045, shelves: 0.15 },
};

/** How far a Shrine's step offerings and shelf cards move to meet their shell, in world units. */
export function shellFitY(spaceKind: SpaceKind, styleId: StyleId, part: 'steps' | 'shelves'): number {
  if (spaceKind !== 'shrine') return 0;
  return (SHELL_FIT[styleId]?.[part] ?? 0) * SPACE_CONFIGS.shrine.scaleFactor;
}
