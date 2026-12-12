import type { Object3D } from 'three/webgpu';
import type { SpaceKind } from './types';
import { SPACE_CONFIGS } from './styles';

export type SlotAnchorId =
  | 'SLOT_ICON_HERO'
  | 'SLOT_SHELF_L1'
  | 'SLOT_SHELF_L2'
  | 'SLOT_SHELF_L3'
  | 'SLOT_SHELF_R1'
  | 'SLOT_SHELF_R2'
  | 'SLOT_SHELF_R3'
  | 'SLOT_TIER_UPPER'
  | 'SLOT_TIER_MID'
  | 'SLOT_TIER_FRONT'
  | 'SLOT_PEDESTAL_L'
  | 'SLOT_PEDESTAL_R'
  | 'SLOT_LANTERN_1'
  | 'SLOT_LANTERN_2'
  | 'SLOT_CREST'
  | 'SLOT_BANNER_L'
  | 'SLOT_BANNER_R'
  | 'SLOT_WATER_PLANE'
  | 'SLOT_SKY_PORTAL';

export interface SlotTransform {
  id: SlotAnchorId;
  label: string;
  position: [number, number, number];
  size: [number, number, number];
  rotation?: [number, number, number];
  kind: 'hero' | 'shelf' | 'tier' | 'pedestal' | 'lantern' | 'decor' | 'water' | 'portal';
}

function getRotundaTempleSlots(): Record<SlotAnchorId, SlotTransform> {
  return {
    SLOT_ICON_HERO: {
      id: 'SLOT_ICON_HERO',
      label: 'Apse Central Medallion',
      position: [0, 2.75, -5.05],
      size: [1.35, 1.35, 0.25],
      kind: 'hero',
    },
    SLOT_SHELF_L1: {
      id: 'SLOT_SHELF_L1',
      label: 'Left Niche Lower Shelf',
      position: [-3.38, 1.38, -4.66],
      size: [2.1, 0.56, 0.45],
      rotation: [0, 0.6283, 0],
      kind: 'shelf',
    },
    SLOT_SHELF_L2: {
      id: 'SLOT_SHELF_L2',
      label: 'Left Niche Middle Shelf',
      position: [-3.38, 2.08, -4.66],
      size: [2.1, 0.56, 0.45],
      rotation: [0, 0.6283, 0],
      kind: 'shelf',
    },
    SLOT_SHELF_L3: {
      id: 'SLOT_SHELF_L3',
      label: 'Left Niche Upper Shelf',
      position: [-3.38, 2.78, -4.66],
      size: [2.1, 0.56, 0.45],
      rotation: [0, 0.6283, 0],
      kind: 'shelf',
    },
    SLOT_SHELF_R1: {
      id: 'SLOT_SHELF_R1',
      label: 'Right Niche Lower Shelf',
      position: [3.38, 1.38, -4.66],
      size: [2.1, 0.56, 0.45],
      rotation: [0, -0.6283, 0],
      kind: 'shelf',
    },
    SLOT_SHELF_R2: {
      id: 'SLOT_SHELF_R2',
      label: 'Right Niche Middle Shelf',
      position: [3.38, 2.08, -4.66],
      size: [2.1, 0.56, 0.45],
      rotation: [0, -0.6283, 0],
      kind: 'shelf',
    },
    SLOT_SHELF_R3: {
      id: 'SLOT_SHELF_R3',
      label: 'Right Niche Upper Shelf',
      position: [3.38, 2.78, -4.66],
      size: [2.1, 0.56, 0.45],
      rotation: [0, -0.6283, 0],
      kind: 'shelf',
    },
    SLOT_TIER_UPPER: {
      id: 'SLOT_TIER_UPPER',
      label: 'Altar Gradine Tier',
      position: [0, 1.22, -0.82],
      size: [2.05, 0.24, 0.44],
      kind: 'tier',
    },
    SLOT_TIER_MID: {
      id: 'SLOT_TIER_MID',
      label: 'Altar Mensa Tier',
      position: [0, 1.04, -0.28],
      size: [2.32, 0.24, 0.56],
      kind: 'tier',
    },
    SLOT_TIER_FRONT: {
      id: 'SLOT_TIER_FRONT',
      label: 'Circular Dais Front Tier',
      position: [0, 0.48, 0.82],
      size: [3.4, 0.28, 0.65],
      kind: 'tier',
    },
    SLOT_PEDESTAL_L: {
      id: 'SLOT_PEDESTAL_L',
      label: 'Left Fluted Plinth',
      position: [-1.52, 1.26, -4.95],
      size: [0.6, 0.65, 0.6],
      rotation: [0, 0.22, 0],
      kind: 'pedestal',
    },
    SLOT_PEDESTAL_R: {
      id: 'SLOT_PEDESTAL_R',
      label: 'Right Fluted Plinth',
      position: [1.52, 1.26, -4.95],
      size: [0.6, 0.65, 0.6],
      rotation: [0, -0.22, 0],
      kind: 'pedestal',
    },
    SLOT_LANTERN_1: {
      id: 'SLOT_LANTERN_1',
      label: 'Left Rotunda Brazier Plinth',
      position: [-3.25, 0.4, -1.65],
      size: [0.7, 1.45, 0.7],
      kind: 'lantern',
    },
    SLOT_LANTERN_2: {
      id: 'SLOT_LANTERN_2',
      label: 'Right Rotunda Brazier Plinth',
      position: [3.25, 0.4, -1.65],
      size: [0.7, 1.45, 0.7],
      kind: 'lantern',
    },
    SLOT_CREST: {
      id: 'SLOT_CREST',
      label: 'Apse Keystone Emblem',
      position: [0, 4.46, -5.65],
      size: [0.72, 0.72, 0.18],
      kind: 'decor',
    },
    SLOT_BANNER_L: {
      id: 'SLOT_BANNER_L',
      label: 'Left Pilaster Standard',
      position: [-4.68, 2.6, -3.4],
      size: [0.55, 1.15, 0.12],
      rotation: [0, 0.9425, 0],
      kind: 'decor',
    },
    SLOT_BANNER_R: {
      id: 'SLOT_BANNER_R',
      label: 'Right Pilaster Standard',
      position: [4.68, 2.6, -3.4],
      size: [0.55, 1.15, 0.12],
      rotation: [0, -0.9425, 0],
      kind: 'decor',
    },
    SLOT_WATER_PLANE: {
      id: 'SLOT_WATER_PLANE',
      label: 'Inlaid Rotunda Marble Floor',
      position: [0, 0.02, 0],
      size: [11.4, 0.04, 11.4],
      kind: 'water',
    },
    SLOT_SKY_PORTAL: {
      id: 'SLOT_SKY_PORTAL',
      label: 'Coffered Dome Oculus',
      position: [0, 8.78, 0],
      size: [3.2, 0.4, 3.2],
      kind: 'portal',
    },
  };
}

function getTabletopAltarSlots(): Record<SlotAnchorId, SlotTransform> {
  return {
    SLOT_ICON_HERO: {
      id: 'SLOT_ICON_HERO',
      label: 'Shadowbox Centerpiece',
      position: [0, 1.24, -0.84],
      size: [0.46, 0.46, 0.12],
      kind: 'hero',
    },
    SLOT_SHELF_L1: {
      id: 'SLOT_SHELF_L1',
      label: 'Left Wall Shelf Lower',
      position: [-0.8, 1.01, -0.96],
      size: [0.48, 0.24, 0.18],
      rotation: [0, 0.08, 0],
      kind: 'shelf',
    },
    SLOT_SHELF_L2: {
      id: 'SLOT_SHELF_L2',
      label: 'Left Wall Shelf Middle',
      position: [-0.8, 1.29, -0.96],
      size: [0.48, 0.24, 0.18],
      rotation: [0, 0.08, 0],
      kind: 'shelf',
    },
    SLOT_SHELF_L3: {
      id: 'SLOT_SHELF_L3',
      label: 'Left Wall Shelf Top',
      position: [-0.8, 1.57, -0.96],
      size: [0.48, 0.24, 0.18],
      rotation: [0, 0.08, 0],
      kind: 'shelf',
    },
    SLOT_SHELF_R1: {
      id: 'SLOT_SHELF_R1',
      label: 'Right Wall Shelf Lower',
      position: [0.8, 1.01, -0.96],
      size: [0.48, 0.24, 0.18],
      rotation: [0, -0.08, 0],
      kind: 'shelf',
    },
    SLOT_SHELF_R2: {
      id: 'SLOT_SHELF_R2',
      label: 'Right Wall Shelf Middle',
      position: [0.8, 1.29, -0.96],
      size: [0.48, 0.24, 0.18],
      rotation: [0, -0.08, 0],
      kind: 'shelf',
    },
    SLOT_SHELF_R3: {
      id: 'SLOT_SHELF_R3',
      label: 'Right Wall Shelf Top',
      position: [0.8, 1.57, -0.96],
      size: [0.48, 0.24, 0.18],
      rotation: [0, -0.08, 0],
      kind: 'shelf',
    },
    SLOT_TIER_UPPER: {
      id: 'SLOT_TIER_UPPER',
      label: 'Upper Riser Shelf',
      position: [0, 0.811, -0.6],
      size: [0.7, 0.16, 0.24],
      kind: 'tier',
    },
    SLOT_TIER_MID: {
      id: 'SLOT_TIER_MID',
      label: 'Middle Riser Shelf',
      position: [0, 0.765, -0.34],
      size: [0.84, 0.16, 0.22],
      kind: 'tier',
    },
    SLOT_TIER_FRONT: {
      id: 'SLOT_TIER_FRONT',
      label: 'Runner Front Tray',
      position: [0, 0.728, -0.08],
      size: [0.92, 0.16, 0.24],
      kind: 'tier',
    },
    SLOT_PEDESTAL_L: {
      id: 'SLOT_PEDESTAL_L',
      label: 'Left Brass Display Easel',
      position: [-0.54, 0.81, -0.64],
      size: [0.22, 0.26, 0.16],
      rotation: [0, 0.14, 0],
      kind: 'pedestal',
    },
    SLOT_PEDESTAL_R: {
      id: 'SLOT_PEDESTAL_R',
      label: 'Right Brass Display Easel',
      position: [0.54, 0.81, -0.64],
      size: [0.22, 0.26, 0.16],
      rotation: [0, -0.14, 0],
      kind: 'pedestal',
    },
    SLOT_LANTERN_1: {
      id: 'SLOT_LANTERN_1',
      label: 'Left Desk Candle Holder',
      position: [-1.04, 0.77, -0.36],
      size: [0.16, 0.34, 0.16],
      kind: 'lantern',
    },
    SLOT_LANTERN_2: {
      id: 'SLOT_LANTERN_2',
      label: 'Right Desk Candle Holder',
      position: [1.04, 0.77, -0.36],
      size: [0.16, 0.34, 0.16],
      kind: 'lantern',
    },
    SLOT_CREST: {
      id: 'SLOT_CREST',
      label: 'Shadowbox Arch Crest',
      position: [0, 1.63, -0.84],
      size: [0.24, 0.24, 0.08],
      kind: 'decor',
    },
    SLOT_BANNER_L: {
      id: 'SLOT_BANNER_L',
      label: 'Left Framed Desk Plaque',
      position: [-1.06, 0.96, -0.798],
      size: [0.24, 0.38, 0.06],
      rotation: [0, 0, 0],
      kind: 'decor',
    },
    SLOT_BANNER_R: {
      id: 'SLOT_BANNER_R',
      label: 'Right Framed Desk Plaque',
      position: [1.06, 0.96, -0.798],
      size: [0.24, 0.38, 0.06],
      rotation: [0, 0, 0],
      kind: 'decor',
    },
    SLOT_WATER_PLANE: {
      id: 'SLOT_WATER_PLANE',
      label: 'Desk Runner Surface',
      position: [0, 0.72, -0.45],
      size: [2.56, 0.04, 1.16],
      kind: 'water',
    },
    SLOT_SKY_PORTAL: {
      id: 'SLOT_SKY_PORTAL',
      label: 'Alcove Warm Study Canopy',
      position: [0, 2.28, -0.55],
      size: [1.6, 0.6, 0.4],
      kind: 'portal',
    },
  };
}

/**
 * Builds canonical meter-space slot coordinates tailored to each Space Archetype:
 * roofed Rotunda Temple (~12m), open-air Courtyard Shrine (~15m), or Tabletop Desk Altar (~2.6m).
 */
export function getCanonicalSlots(spaceKind: SpaceKind): Record<SlotAnchorId, SlotTransform> {
  if (spaceKind === 'temple') return getRotundaTempleSlots();
  if (spaceKind === 'altar') return getTabletopAltarSlots();
  const s = SPACE_CONFIGS[spaceKind].scaleFactor;
  const x = (v: number) => Number((v * s).toFixed(3));
  const y = (v: number) => Number((v * s).toFixed(3));
  const z = (v: number) => Number((v * s).toFixed(3));

  const tierHalfWidth = 1.72;
  const shelfX = 2.15;

  return {
    SLOT_ICON_HERO: {
      id: 'SLOT_ICON_HERO',
      label: 'Central Icon Niche',
      position: [0, y(1.98), z(-0.98)],
      size: [x(0.95), y(0.95), z(0.2)],
      kind: 'hero',
    },
    SLOT_SHELF_L1: {
      id: 'SLOT_SHELF_L1',
      label: 'Left Upper Shelf',
      position: [x(-shelfX), y(2.38), z(-1.12)],
      size: [x(0.98), y(0.45), z(0.28)],
      kind: 'shelf',
    },
    SLOT_SHELF_L2: {
      id: 'SLOT_SHELF_L2',
      label: 'Left Middle Shelf',
      position: [x(-shelfX), y(1.78), z(-1.12)],
      size: [x(0.98), y(0.45), z(0.28)],
      kind: 'shelf',
    },
    SLOT_SHELF_L3: {
      id: 'SLOT_SHELF_L3',
      label: 'Left Lower Shelf',
      position: [x(-shelfX), y(1.18), z(-1.12)],
      size: [x(0.98), y(0.45), z(0.28)],
      kind: 'shelf',
    },
    SLOT_SHELF_R1: {
      id: 'SLOT_SHELF_R1',
      label: 'Right Upper Shelf',
      position: [x(shelfX), y(2.38), z(-1.12)],
      size: [x(0.98), y(0.45), z(0.28)],
      kind: 'shelf',
    },
    SLOT_SHELF_R2: {
      id: 'SLOT_SHELF_R2',
      label: 'Right Middle Shelf',
      position: [x(shelfX), y(1.78), z(-1.12)],
      size: [x(0.98), y(0.45), z(0.28)],
      kind: 'shelf',
    },
    SLOT_SHELF_R3: {
      id: 'SLOT_SHELF_R3',
      label: 'Right Lower Shelf',
      position: [x(shelfX), y(1.18), z(-1.12)],
      size: [x(0.98), y(0.45), z(0.28)],
      kind: 'shelf',
    },
    SLOT_TIER_UPPER: {
      id: 'SLOT_TIER_UPPER',
      label: 'Upper Terrace (Procession)',
      position: [0, y(0.84), z(-0.32)],
      size: [x(tierHalfWidth * 1.9), y(0.24), z(0.62)],
      kind: 'tier',
    },
    SLOT_TIER_MID: {
      id: 'SLOT_TIER_MID',
      label: 'Middle Terrace (Current)',
      position: [0, y(0.56), z(0.32)],
      size: [x(tierHalfWidth * 2.1), y(0.24), z(0.62)],
      kind: 'tier',
    },
    SLOT_TIER_FRONT: {
      id: 'SLOT_TIER_FRONT',
      label: 'Front Terrace (Depth Orbit)',
      position: [0, y(0.28), z(0.98)],
      size: [x(tierHalfWidth * 2.3), y(0.24), z(0.62)],
      kind: 'tier',
    },
    SLOT_PEDESTAL_L: {
      id: 'SLOT_PEDESTAL_L',
      label: 'Left Side Pedestal',
      position: [x(-2.45), y(0.44), z(0.68)],
      size: [x(0.55), y(0.6), z(0.55)],
      kind: 'pedestal',
    },
    SLOT_PEDESTAL_R: {
      id: 'SLOT_PEDESTAL_R',
      label: 'Right Side Pedestal',
      position: [x(2.45), y(0.44), z(0.68)],
      size: [x(0.55), y(0.6), z(0.55)],
      kind: 'pedestal',
    },
    SLOT_LANTERN_1: {
      id: 'SLOT_LANTERN_1',
      label: 'Left Stone Lantern',
      position: [x(-3.35), y(0.02), z(1.35)],
      size: [x(0.65), y(1.65), z(0.65)],
      kind: 'lantern',
    },
    SLOT_LANTERN_2: {
      id: 'SLOT_LANTERN_2',
      label: 'Right Stone Lantern',
      position: [x(3.35), y(0.02), z(1.35)],
      size: [x(0.65), y(1.65), z(0.65)],
      kind: 'lantern',
    },
    SLOT_CREST: {
      id: 'SLOT_CREST',
      label: 'Roof Gable Crest',
      position: [0, y(3.24), z(-0.82)],
      size: [x(0.64), y(0.64), z(0.18)],
      kind: 'decor',
    },
    SLOT_BANNER_L: {
      id: 'SLOT_BANNER_L',
      label: 'Left Pillar Banner',
      position: [x(-1.18), y(2.15), z(-0.96)],
      size: [x(0.42), y(0.92), z(0.1)],
      kind: 'decor',
    },
    SLOT_BANNER_R: {
      id: 'SLOT_BANNER_R',
      label: 'Right Pillar Banner',
      position: [x(1.18), y(2.15), z(-0.96)],
      size: [x(0.42), y(0.92), z(0.1)],
      kind: 'decor',
    },
    SLOT_WATER_PLANE: {
      id: 'SLOT_WATER_PLANE',
      label: 'Reflective Courtyard Surface',
      position: [0, 0.005, z(1.8)],
      size: [x(14), 0.04, z(10)],
      kind: 'water',
    },
    SLOT_SKY_PORTAL: {
      id: 'SLOT_SKY_PORTAL',
      label: 'Market Sky Portal',
      position: [0, y(2.05), z(-1.65)],
      size: [x(2.2), y(2.2), 0.2],
      kind: 'portal',
    },
  };
}

/**
 * Scans an imported Phase 3 Blender .glb scene graph for Empty anchor nodes named `SLOT_*`
 * and gives world-offset overrides so cards, offerings, and lanterns snap automatically.
 */
export function extractSlotsFromGltf(root: Object3D): Partial<Record<SlotAnchorId, [number, number, number]>> {
  const found: Partial<Record<SlotAnchorId, [number, number, number]>> = {};
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (obj.name && obj.name.startsWith('SLOT_')) {
      const id = obj.name as SlotAnchorId;
      const wp = obj.position.clone();
      obj.getWorldPosition(wp);
      found[id] = [wp.x, wp.y, wp.z];
    }
  });
  return found;
}
