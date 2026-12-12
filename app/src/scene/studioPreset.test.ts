import { describe, expect, it } from 'vitest';
import {
  createStudioBlueprint,
  parseStudioBlueprint,
  serializeStudioBlueprint,
} from './studioPreset';

describe('studioPreset blueprint serializer', () => {
  it('round-trips a full Sanctuary Studio blueprint cleanly', () => {
    const raw = serializeStudioBlueprint({
      spaceKind: 'temple',
      styleId: 's4_crimson',
      renderAppearance: 'universal_arcane',
      backdropPlate: 'bg6',
      shellMode: 'blender',
      cosmeticLoadout: {
        lanterns: 'cyber_hex',
        sideProps: 'crystal_prisms',
        heroFrame: 'jade_mandala',
        trimFinish: 'vermilion_imperial',
        artifactLeft: 'none',
        artifactRight: 'talisman_wolf',
      },
      lightingGroups: {
        neonPrimary: { brightness: 1.8, color: '#ff2e93' },
        neonAccent: { brightness: 1.5, color: '#facc15' },
        lanterns: { brightness: 1.3, color: '#34d399' },
        haloProps: { brightness: 1.6, color: '#22d3ee' },
      },
    });
    const res = parseStudioBlueprint(raw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.blueprint.version).toBe(1);
      expect(res.blueprint.spaceKind).toBe('temple');
      expect(res.blueprint.styleId).toBe('s4_crimson');
      expect(res.blueprint.backdropPlate).toBe('bg6');
      expect(res.blueprint.cosmeticLoadout.heroFrame).toBe('jade_mandala');
      expect(res.blueprint.lightingGroups?.neonPrimary.color).toBe('#ff2e93');
      expect(res.blueprint.lightingGroups?.lanterns.brightness).toBe(1.3);
    }
  });

  it('rejects corrupt JSON or unsupported versions while sanitizing partial fields', () => {
    expect(parseStudioBlueprint('{bad json').ok).toBe(false);
    expect(parseStudioBlueprint(JSON.stringify({ version: 99, styleId: 's1_forest' })).ok).toBe(false);

    const sanitized = createStudioBlueprint({
      spaceKind: 'altar',
      styleId: 's2_ivory',
      renderAppearance: 'photoreal',
      backdropPlate: 'auto',
      shellMode: 'blender',
      cosmeticLoadout: {
        lanterns: 'nonexistent_lantern',
        sideProps: 'crystal_prisms',
        heroFrame: 'gold_astrolabe',
        trimFinish: 'native_theme',
        artifactLeft: 'none',
        artifactRight: 'talisman_wolf',
      },
    });
    expect(sanitized.cosmeticLoadout.lanterns).toBe('marble_urn');
  });
});
