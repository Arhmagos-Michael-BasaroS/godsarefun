import { describe, expect, it } from 'vitest';
import {
  LIGHTING_PRESETS,
  LIGHT_GROUP_ORDER,
  classifyShellEmissiveGroup,
  createDefaultLightingGroups,
  getStyleDefaultGroupColors,
  sanitizeLightingGroups,
} from './lightingGroups';
import { STYLE_LIST } from './styles';

describe('lightingGroups controller', () => {
  it('creates clean default settings for all 4 light-source groups', () => {
    const cfg = createDefaultLightingGroups();
    expect(Object.keys(cfg)).toEqual(LIGHT_GROUP_ORDER);
    for (const id of LIGHT_GROUP_ORDER) {
      expect(cfg[id]).toEqual({ brightness: 1.0, color: null });
    }
    expect(LIGHTING_PRESETS.length).toBeGreaterThanOrEqual(5);
  });

  it('clamps brightness to [0, 2.5] and rejects malformed color strings', () => {
    const clean = sanitizeLightingGroups({
      neonPrimary: { brightness: 9.9, color: '#FF2E93' },
      neonAccent: { brightness: -1.4, color: 'not-a-hex' },
      lanterns: { brightness: '1.65', color: '#34d399' },
      haloProps: { brightness: Number.NaN, color: '#12345' },
    });
    expect(clean.neonPrimary).toEqual({ brightness: 2.5, color: '#ff2e93' });
    expect(clean.neonAccent).toEqual({ brightness: 0, color: null });
    expect(clean.lanterns).toEqual({ brightness: 1.65, color: '#34d399' });
    expect(clean.haloProps).toEqual({ brightness: 1, color: null });
  });

  it('classifies shell emissive materials across S1-S10 cleanly and ignores non-emissives', () => {
    expect(classifyShellEmissiveGroup('S1_MossStone', false)).toBeNull();
    expect(classifyShellEmissiveGroup('S6_CyberViolet_Neon', true)).toBe('neonPrimary');
    expect(classifyShellEmissiveGroup('S6_CyberViolet_NeonAlt', true)).toBe('neonAccent');
    expect(classifyShellEmissiveGroup('S7_CyberBlue_HoloGlass', true)).toBe('neonAccent');
    expect(classifyShellEmissiveGroup('S8_FurnaceGlow', true)).toBe('neonPrimary');
    expect(classifyShellEmissiveGroup('S9_GoldGlow', true)).toBe('neonAccent');
    expect(classifyShellEmissiveGroup('S9_CyanTrace', true)).toBe('neonPrimary');
    expect(classifyShellEmissiveGroup('S10_VoxelGlow', true)).toBe('neonPrimary');
    expect(classifyShellEmissiveGroup('S10_VoxelAccent', true)).toBe('neonAccent');
  });

  it('resolves valid 6-digit hex default swatches for all 10 styles', () => {
    for (const st of STYLE_LIST) {
      const swatches = getStyleDefaultGroupColors(st.id);
      for (const id of LIGHT_GROUP_ORDER) {
        expect(swatches[id]).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });
});
