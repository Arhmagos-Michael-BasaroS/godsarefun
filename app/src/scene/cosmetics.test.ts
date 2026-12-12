import { describe, expect, it } from 'vitest';
import {
  COSMETIC_CATALOG,
  PROP_SLOT_ORDER,
  cycleCosmeticId,
  getCosmeticItem,
  getDefaultLoadoutForStyle,
  isKnownCosmeticId,
} from './cosmetics';
import { STYLE_LIST } from './styles';

describe('cosmetics catalog', () => {
  it('provides at least one free starter and three collectible NFT options per prop slot', () => {
    for (const slot of PROP_SLOT_ORDER) {
      const items = COSMETIC_CATALOG[slot];
      expect(items.length).toBeGreaterThanOrEqual(4);
      expect(items.some((i) => i.tier === 'free')).toBe(true);
      expect(items.filter((i) => i.tier === 'collectible_nft').length).toBeGreaterThanOrEqual(3);
    }
  });

  it('resolves valid default loadouts for all 10 architectural themes', () => {
    for (const st of STYLE_LIST) {
      const loadout = getDefaultLoadoutForStyle(st.id);
      for (const slot of PROP_SLOT_ORDER) {
        expect(isKnownCosmeticId(slot, loadout[slot])).toBe(true);
        expect(getCosmeticItem(slot, loadout[slot]).id).toBe(loadout[slot]);
      }
    }
  });

  it('cycles items cleanly around each slot catalog', () => {
    const items = COSMETIC_CATALOG.lanterns;
    const next = cycleCosmeticId('lanterns', items[items.length - 1].id);
    expect(next).toBe(items[0].id);
    expect(cycleCosmeticId('lanterns', 'unknown_skin')).toBe(items[0].id);
  });

  it('provides sculpted Blender modular .glb URIs and studio thumbnails for all 17 featured prop variants', () => {
    const expectedProps: Array<{
      slot: 'lanterns' | 'sideProps' | 'heroFrame';
      id: string;
      file: string;
      thumb: string;
    }> = [
      { slot: 'lanterns', id: 'toro_granite', file: '/models/props/prop_toro_granite.glb', thumb: '/thumbs/thumb_toro_granite.jpg' },
      { slot: 'lanterns', id: 'cyber_hex', file: '/models/props/prop_cyber_hex.glb', thumb: '/thumbs/thumb_cyber_hex.jpg' },
      { slot: 'lanterns', id: 'bronze_candelabra', file: '/models/props/prop_bronze_candelabra.glb', thumb: '/thumbs/thumb_bronze_candelabra.jpg' },
      { slot: 'lanterns', id: 'marble_urn', file: '/models/props/prop_marble_urn.glb', thumb: '/thumbs/thumb_marble_urn.jpg' },
      { slot: 'lanterns', id: 'neon_holo_pylon', file: '/models/props/prop_neon_holo_pylon.glb', thumb: '/thumbs/thumb_neon_holo_pylon.jpg' },
      { slot: 'lanterns', id: 'cog_brazier', file: '/models/props/prop_cog_brazier.glb', thumb: '/thumbs/thumb_cog_brazier.jpg' },
      { slot: 'lanterns', id: 'voxel_lantern', file: '/models/props/prop_voxel_lantern.glb', thumb: '/thumbs/thumb_voxel_lantern.jpg' },
      { slot: 'sideProps', id: 'moss_boulders', file: '/models/props/prop_moss_boulders.glb', thumb: '/thumbs/thumb_moss_boulders.jpg' },
      { slot: 'sideProps', id: 'crystal_prisms', file: '/models/props/prop_crystal_prisms.glb', thumb: '/thumbs/thumb_crystal_prisms.jpg' },
      { slot: 'sideProps', id: 'coral_travertine', file: '/models/props/prop_coral_travertine.glb', thumb: '/thumbs/thumb_coral_travertine.jpg' },
      { slot: 'sideProps', id: 'obsidian_monoliths', file: '/models/props/prop_obsidian_monoliths.glb', thumb: '/thumbs/thumb_obsidian_monoliths.jpg' },
      { slot: 'heroFrame', id: 'gold_astrolabe', file: '/models/props/prop_gold_astrolabe.glb', thumb: '/thumbs/thumb_gold_astrolabe.jpg' },
      { slot: 'heroFrame', id: 'jade_mandala', file: '/models/props/prop_jade_mandala.glb', thumb: '/thumbs/thumb_jade_mandala.jpg' },
      { slot: 'heroFrame', id: 'prism_halo', file: '/models/props/prop_prism_halo.glb', thumb: '/thumbs/thumb_prism_halo.jpg' },
      { slot: 'heroFrame', id: 'cyber_data_ring', file: '/models/props/prop_cyber_data_ring.glb', thumb: '/thumbs/thumb_cyber_data_ring.jpg' },
      { slot: 'heroFrame', id: 'circuit_astrolabe', file: '/models/props/prop_circuit_astrolabe.glb', thumb: '/thumbs/thumb_circuit_astrolabe.jpg' },
      { slot: 'heroFrame', id: 'voxel_halo', file: '/models/props/prop_voxel_halo.glb', thumb: '/thumbs/thumb_voxel_halo.jpg' },
    ];
    for (const entry of expectedProps) {
      const item = getCosmeticItem(entry.slot, entry.id);
      expect(item.glbUri).toBe(entry.file);
      expect(item.thumbUri).toBe(entry.thumb);
    }
  });
});
