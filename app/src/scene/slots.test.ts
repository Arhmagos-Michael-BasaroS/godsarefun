import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { extractSlotsFromGltf, getCanonicalSlots, type SlotAnchorId } from './slots';

const REQUIRED_ANCHORS: SlotAnchorId[] = [
  'SLOT_ICON_HERO',
  'SLOT_SHELF_L1',
  'SLOT_SHELF_L2',
  'SLOT_SHELF_L3',
  'SLOT_SHELF_R1',
  'SLOT_SHELF_R2',
  'SLOT_SHELF_R3',
  'SLOT_TIER_UPPER',
  'SLOT_TIER_MID',
  'SLOT_TIER_FRONT',
  'SLOT_PEDESTAL_L',
  'SLOT_PEDESTAL_R',
  'SLOT_LANTERN_1',
  'SLOT_LANTERN_2',
  'SLOT_CREST',
  'SLOT_BANNER_L',
  'SLOT_BANNER_R',
  'SLOT_WATER_PLANE',
  'SLOT_SKY_PORTAL',
];

describe('canonical SLOT_* schema', () => {
  it('defines every required anchor across temple, shrine, and altar', () => {
    for (const kind of ['temple', 'shrine', 'altar'] as const) {
      const slots = getCanonicalSlots(kind);
      for (const id of REQUIRED_ANCHORS) {
        expect(slots[id]).toBeDefined();
        expect(slots[id].position).toHaveLength(3);
      }
    }
    expect(getCanonicalSlots('temple').SLOT_ICON_HERO.position[1]).toBeGreaterThan(
      getCanonicalSlots('altar').SLOT_ICON_HERO.position[1],
    );
  });

  it('extracts SLOT_* Empties from an imported glTF scene graph', () => {
    const root = new THREE.Group();
    const emptyA = new THREE.Object3D();
    emptyA.name = 'SLOT_ICON_HERO';
    emptyA.position.set(0, 2.5, -1.2);
    const meshB = new THREE.Object3D();
    meshB.name = 'DecorativeWall';
    root.add(emptyA, meshB);

    const extracted = extractSlotsFromGltf(root);
    expect(extracted.SLOT_ICON_HERO).toEqual([0, 2.5, -1.2]);
    expect(Object.keys(extracted)).toHaveLength(1);
  });
});
