import type { StyleId } from './types';
import { STYLES } from './styles';

export type LightGroupId = 'neonPrimary' | 'neonAccent' | 'lanterns' | 'haloProps';

export interface LightGroupSetting {
  /** Intensity multiplier in [0, 2.5]. Defaults to 1.0 (100% theme native). */
  brightness: number;
  /** Optional custom '#rrggbb' hex override; null preserves theme/material native color. */
  color: string | null;
}

export type LightingGroupsConfig = Record<LightGroupId, LightGroupSetting>;

export const LIGHT_GROUP_ORDER: LightGroupId[] = [
  'neonPrimary',
  'neonAccent',
  'lanterns',
  'haloProps',
];

export const LIGHT_GROUP_META: Record<LightGroupId, { label: string; summary: string }> = {
  neonPrimary: {
    label: 'Primary Neon',
    summary: 'Main conduits, wall circuit traces & portal edge tubes',
  },
  neonAccent: {
    label: 'Accent & Shelf',
    summary: 'Secondary neon trims, shelf strips & glass edge tint',
  },
  lanterns: {
    label: 'Lanterns & Glow',
    summary: 'Sanctuary braziers, point light warmth & rising prayer lanterns',
  },
  haloProps: {
    label: 'Halo & Props',
    summary: 'Central astrolabe/mandala emitters & courtyard monolith seams',
  },
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function clampLightBrightness(v: unknown, fallback = 1.0): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(2.5, Math.round(n * 100) / 100));
}

export function sanitizeHexColor(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : null;
}

export function createDefaultLightingGroups(): LightingGroupsConfig {
  return {
    neonPrimary: { brightness: 1.0, color: null },
    neonAccent: { brightness: 1.0, color: null },
    lanterns: { brightness: 1.0, color: null },
    haloProps: { brightness: 1.0, color: null },
  };
}

export function sanitizeLightingGroups(raw: unknown): LightingGroupsConfig {
  const defaults = createDefaultLightingGroups();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Partial<Record<LightGroupId, unknown>>;
  for (const id of LIGHT_GROUP_ORDER) {
    const entry = obj[id];
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const rec = entry as { brightness?: unknown; color?: unknown };
      defaults[id] = {
        brightness: clampLightBrightness(rec.brightness, 1.0),
        color: sanitizeHexColor(rec.color),
      };
    }
  }
  return defaults;
}

/** Ensures normalized swatch color string ('#rrggbb') for HTML color picker default state. */
function normalizeSwatchHex(hex: string): string {
  return HEX_COLOR_RE.test(hex) ? hex.toLowerCase() : '#38bdf8';
}

export function getStyleDefaultGroupColors(styleId: StyleId): Record<LightGroupId, string> {
  const st = STYLES[styleId];
  const primary = normalizeSwatchHex(st.accentGlow);
  const accent = normalizeSwatchHex(
    styleId === 's1_forest' || styleId === 's5_lagoon' ? st.accentGlow : st.trimColor,
  );
  const lantern = normalizeSwatchHex(
    styleId === 's6_cyber_violet'
      ? '#d946ef'
      : styleId === 's7_cyber_blue'
        ? '#38bdf8'
        : styleId === 's9_circuiticus'
          ? '#22d3ee'
          : '#f59e0b',
  );
  const halo = normalizeSwatchHex(st.accentGlow);
  return {
    neonPrimary: primary,
    neonAccent: accent,
    lanterns: lantern,
    haloProps: halo,
  };
}

export const LIGHTING_PRESETS: Array<{
  id: string;
  label: string;
  config: LightingGroupsConfig;
}> = [
  {
    id: 'native',
    label: 'Theme Native',
    config: createDefaultLightingGroups(),
  },
  {
    id: 'overdrive',
    label: 'Cyber Overdrive',
    config: {
      neonPrimary: { brightness: 1.85, color: null },
      neonAccent: { brightness: 1.75, color: null },
      lanterns: { brightness: 1.5, color: null },
      haloProps: { brightness: 1.8, color: null },
    },
  },
  {
    id: 'low_vigil',
    label: 'Low Vigil',
    config: {
      neonPrimary: { brightness: 0.35, color: null },
      neonAccent: { brightness: 0.4, color: null },
      lanterns: { brightness: 0.85, color: '#fbbf24' },
      haloProps: { brightness: 0.55, color: null },
    },
  },
  {
    id: 'ember_gold',
    label: 'Ember Gold',
    config: {
      neonPrimary: { brightness: 1.35, color: '#f59e0b' },
      neonAccent: { brightness: 1.3, color: '#fbbf24' },
      lanterns: { brightness: 1.45, color: '#fb923c' },
      haloProps: { brightness: 1.4, color: '#fde047' },
    },
  },
  {
    id: 'arctic_cyan',
    label: 'Arctic Cyan',
    config: {
      neonPrimary: { brightness: 1.4, color: '#22d3ee' },
      neonAccent: { brightness: 1.35, color: '#a855f7' },
      lanterns: { brightness: 1.3, color: '#38bdf8' },
      haloProps: { brightness: 1.5, color: '#5eead4' },
    },
  },
];

/**
 * Maps an external Blender shell material name + emissive flag into a controlled light group.
 * Non-emissive matte structural stone/wood/brass gets `null` so structural shading stays intact.
 */
export function classifyShellEmissiveGroup(
  matName: string,
  hasEmissive: boolean,
): 'neonPrimary' | 'neonAccent' | null {
  if (!hasEmissive) return null;
  const n = matName.toLowerCase();
  if (
    n.includes('neonalt') ||
    n.includes('neon2') ||
    n.includes('goldglow') ||
    n.includes('accent') ||
    n.includes('shelf') ||
    n.includes('hologlass') ||
    n.includes('smokedglass') ||
    n.includes('glass')
  ) {
    return 'neonAccent';
  }
  return 'neonPrimary';
}
