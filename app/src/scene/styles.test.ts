import { describe, expect, it } from 'vitest';
import {
  BACKDROP_PLATES,
  CAMERA_PRESETS,
  RENDER_APPEARANCE_LIST,
  SPACE_CONFIGS,
  STYLES,
  STYLE_LIST,
  evaluateNftCompatibility,
  getSpaceDisplayTitle,
  resolveDefaultShellUri,
} from './styles';

describe('styles and 6 render appearances', () => {
  it('exposes 10 architectural styles, 3 space kinds, and 6 render appearances (4 dedicated + 2 universal)', () => {
    expect(STYLE_LIST).toHaveLength(11);
    expect(Object.keys(SPACE_CONFIGS)).toEqual(['temple', 'shrine', 'altar']);
    expect(RENDER_APPEARANCE_LIST).toHaveLength(6);
    expect(RENDER_APPEARANCE_LIST.filter((a) => a.category === 'dedicated')).toHaveLength(4);
    expect(RENDER_APPEARANCE_LIST.filter((a) => a.category === 'universal')).toHaveLength(2);
    expect(BACKDROP_PLATES.some((b) => b.id === 'bg7')).toBe(true);
    expect(BACKDROP_PLATES.some((b) => b.id === 'bg8')).toBe(true);
    expect(BACKDROP_PLATES.some((b) => b.id === 'bg9')).toBe(true);
    expect(BACKDROP_PLATES.some((b) => b.id === 'bg10')).toBe(true);
    expect(BACKDROP_PLATES.some((b) => b.id === 'bg11')).toBe(true);
    expect(getSpaceDisplayTitle('temple', 's5_lagoon')).toContain('Oasis');
    expect(getSpaceDisplayTitle('temple', 's6_cyber_violet')).toContain('Violet');
    expect(getSpaceDisplayTitle('shrine', 's7_cyber_blue')).toContain('Blue');
    expect(getSpaceDisplayTitle('temple', 's8_cogforge')).toContain('Cog');
    expect(getSpaceDisplayTitle('shrine', 's9_circuiticus')).toContain('Circuiticus');
    expect(getSpaceDisplayTitle('altar', 's10_voxel')).toContain('Voxel');
  });

  it('assigns 30 unique Blender .glb shell URIs across all 10 styles x 3 space archetypes', () => {
    const allUris = new Set<string>();
    for (const style of STYLE_LIST) {
      const tUri = resolveDefaultShellUri('temple', style.id);
      const sUri = resolveDefaultShellUri('shrine', style.id);
      const aUri = resolveDefaultShellUri('altar', style.id);
      expect(tUri).not.toBe(sUri);
      expect(sUri).not.toBe(aUri);
      expect(tUri).not.toBe(aUri);
      expect(tUri).toContain('temple_rotunda_s');
      expect(sUri).toBe(STYLES[style.id].defaultShellUri);
      expect(aUri).toContain('altar_desk_s');
      allUris.add(tUri);
      allUris.add(sUri);
      allUris.add(aUri);
    }
    expect(allUris.size).toBe(30);
    expect(resolveDefaultShellUri('temple', 's10_voxel')).toBe('/models/temple_rotunda_s10.glb');
    expect(resolveDefaultShellUri('shrine', 's10_voxel')).toBe('/models/s10_voxel_shell.glb');
    expect(resolveDefaultShellUri('altar', 's10_voxel')).toBe('/models/altar_desk_s10.glb');
  });

  it('defines 4 cinematic camera presets kept strictly inside the frontal azimuth showcase window', () => {
    for (const kind of ['temple', 'shrine', 'altar'] as const) {
      const ids = CAMERA_PRESETS[kind].map((p) => p.id);
      expect(ids).toEqual(['hero', 'vista', 'offerings', 'gallery']);
      const maxAz = SPACE_CONFIGS[kind].maxAzimuthRad;
      for (const preset of CAMERA_PRESETS[kind]) {
        const az = Math.abs(
          Math.atan2(
            preset.position[0] - preset.target[0],
            preset.position[2] - preset.target[2],
          ),
        );
        expect(az).toBeLessThanOrEqual(maxAz);
      }
    }
  });

  it('enforces strict, frame_fallback, and universal NFT compatibility rules', () => {
    expect(evaluateNftCompatibility('pixel', 'pixel_hd2d', 'strict')).toBe('native');
    expect(evaluateNftCompatibility('anime', 'pixel_hd2d', 'strict')).toBe('filtered');
    expect(evaluateNftCompatibility('anime', 'pixel_hd2d', 'frame_fallback')).toBe('framed');
    expect(evaluateNftCompatibility('pixel', 'universal_museum', 'strict')).toBe('framed');
    expect(evaluateNftCompatibility('anime', 'universal_arcane', 'strict')).toBe('native');
    expect(evaluateNftCompatibility('pixel', 'photoreal', 'universal')).toBe('native');
  });
});

describe('shells that need a fit', () => {
  it('lower the steps and raise the shelves only where the cyber and voxel shells differ, and only in Shrines', async () => {
    const { shellFitY } = await import('./styles');
    expect(shellFitY('shrine', 's1_forest', 'steps')).toBe(0);
    expect(shellFitY('shrine', 's7_cyber_blue', 'steps')).toBeLessThan(0);
    expect(shellFitY('shrine', 's10_voxel', 'shelves')).toBeGreaterThan(0);
    expect(shellFitY('temple', 's7_cyber_blue', 'steps')).toBe(0);
  });
});
