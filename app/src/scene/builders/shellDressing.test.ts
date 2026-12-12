import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { coatFor } from './shellDressing';
import { COSMETIC_CATALOG } from '../cosmetics';

const PUBLIC_DIR = fileURLToPath(new URL('../../../public', import.meta.url));
const materialsOf = (file: string): Array<{ name: string; picture: boolean }> => {
  const d = readFileSync(`${PUBLIC_DIR}/models/${file}`);
  const json = JSON.parse(d.subarray(20, 20 + d.readUInt32LE(12)).toString()) as {
    materials: Array<{ name: string; pbrMetallicRoughness?: { baseColorTexture?: unknown } }>;
  };
  return json.materials.map((m) => ({ name: m.name, picture: Boolean(m.pbrMetallicRoughness?.baseColorTexture) }));
};

describe('shell dressing', () => {
  const shells = (['s1_forest', 's2_ivory', 's3_obsidian', 's4_crimson', 's5_lagoon'] as const).flatMap((style, i) => [
    [style, `altar_desk_s${i + 1}.glb`] as const,
    [style, `temple_rotunda_s${i + 1}.glb`] as const,
  ]);

  it.each(shells)('%s: no large plain surface is left in %s', (style, file) => {
    for (const m of materialsOf(file)) {
      const part = m.name.split('.glb_')[1];
      if (part === 'glass' || part === 'crystal') continue;
      expect(m.picture || coatFor(style, m.name, m.picture) !== undefined, `${file}: ${m.name}`).toBe(true);
    }
  });

  it('leaves the cyber styles and unknown materials alone', () => {
    expect(coatFor('s9_circuiticus', 'S9_CarbonChassis', true)).toBeUndefined();
    expect(coatFor('s1_forest', 'altar_desk_s1.glb_wall', true)).toBeUndefined();
    expect(coatFor('s1_forest', 'Mat_S1_Moss', false)).toBeUndefined();
  });
});

describe('artifact models', () => {
  const items = COSMETIC_CATALOG.artifactLeft.filter((c) => c.glbUri);

  it.each(items.map((c) => [c.id, c] as const))('%s is light and has a thumbnail', (_id, c) => {
    expect(readFileSync(`${PUBLIC_DIR}${c.glbUri}`).length).toBeLessThanOrEqual(850 * 1024);
    expect(readFileSync(`${PUBLIC_DIR}${c.thumbUri}`).length).toBeGreaterThan(1000);
  });
});
