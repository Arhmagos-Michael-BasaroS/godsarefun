import type { BackdropPlateId, RenderAppearance, ShellMode, SpaceKind, StyleId } from './types';
import { COSMETIC_CATALOG, getDefaultLoadoutForStyle, isKnownCosmeticId, type CosmeticLoadout, type PropSlotId } from './cosmetics';
import { createDefaultLightingGroups, sanitizeLightingGroups, type LightingGroupsConfig } from './lightingGroups';
import { BACKDROP_PLATES, RENDER_APPEARANCE_LIST, SPACE_CONFIGS, STYLE_LIST } from './styles';

export interface StudioBlueprintV1 {
  version: 1;
  spaceKind: SpaceKind;
  styleId: StyleId;
  renderAppearance: RenderAppearance;
  backdropPlate: BackdropPlateId;
  shellMode: ShellMode;
  cosmeticLoadout: CosmeticLoadout;
  lightingGroups?: LightingGroupsConfig;
}

const VALID_SPACE_KINDS = Object.keys(SPACE_CONFIGS) as SpaceKind[];
const VALID_STYLE_IDS = STYLE_LIST.map((s) => s.id);
const VALID_APPEARANCES = RENDER_APPEARANCE_LIST.map((a) => a.id);
const VALID_BACKDROPS = BACKDROP_PLATES.map((b) => b.id);
const VALID_SHELL_MODES: ShellMode[] = ['blender', 'procedural', 'custom'];

export function createStudioBlueprint(input: Omit<StudioBlueprintV1, 'version'>): StudioBlueprintV1 {
  const defaults = getDefaultLoadoutForStyle(input.styleId);
  return {
    version: 1,
    spaceKind: VALID_SPACE_KINDS.includes(input.spaceKind) ? input.spaceKind : 'shrine',
    styleId: VALID_STYLE_IDS.includes(input.styleId) ? input.styleId : 's1_forest',
    renderAppearance: VALID_APPEARANCES.includes(input.renderAppearance)
      ? input.renderAppearance
      : 'photoreal',
    backdropPlate: VALID_BACKDROPS.includes(input.backdropPlate) ? input.backdropPlate : 'auto',
    shellMode: VALID_SHELL_MODES.includes(input.shellMode) ? input.shellMode : 'blender',
    cosmeticLoadout: {
      lanterns: isKnownCosmeticId('lanterns', input.cosmeticLoadout.lanterns)
        ? input.cosmeticLoadout.lanterns
        : defaults.lanterns,
      sideProps: isKnownCosmeticId('sideProps', input.cosmeticLoadout.sideProps)
        ? input.cosmeticLoadout.sideProps
        : defaults.sideProps,
      heroFrame: isKnownCosmeticId('heroFrame', input.cosmeticLoadout.heroFrame)
        ? input.cosmeticLoadout.heroFrame
        : defaults.heroFrame,
      trimFinish: isKnownCosmeticId('trimFinish', input.cosmeticLoadout.trimFinish)
        ? input.cosmeticLoadout.trimFinish
        : defaults.trimFinish,
      artifactLeft: isKnownCosmeticId('artifactLeft', input.cosmeticLoadout.artifactLeft)
        ? input.cosmeticLoadout.artifactLeft
        : defaults.artifactLeft,
      artifactRight: isKnownCosmeticId('artifactRight', input.cosmeticLoadout.artifactRight)
        ? input.cosmeticLoadout.artifactRight
        : defaults.artifactRight,
    },
    lightingGroups: input.lightingGroups
      ? sanitizeLightingGroups(input.lightingGroups)
      : createDefaultLightingGroups(),
  };
}

export function serializeStudioBlueprint(input: Omit<StudioBlueprintV1, 'version'>): string {
  return JSON.stringify(createStudioBlueprint(input), null, 2);
}

export type ParseStudioBlueprintResult =
  | { ok: true; blueprint: StudioBlueprintV1 }
  | { ok: false; error: string };

export function parseStudioBlueprint(rawJson: string): ParseStudioBlueprintResult {
  if (!rawJson || typeof rawJson !== 'string') {
    return { ok: false, error: 'Empty blueprint payload.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax in blueprint.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Blueprint must be a JSON object.' };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1) {
    return { ok: false, error: 'Unsupported blueprint version (expected version: 1).' };
  }
  if (typeof obj.styleId !== 'string' || !VALID_STYLE_IDS.includes(obj.styleId as StyleId)) {
    return { ok: false, error: 'Unknown styleId in studio blueprint.' };
  }
  const styleId = obj.styleId as StyleId;
  const spaceKind =
    typeof obj.spaceKind === 'string' && VALID_SPACE_KINDS.includes(obj.spaceKind as SpaceKind)
      ? (obj.spaceKind as SpaceKind)
      : 'shrine';
  const renderAppearance =
    typeof obj.renderAppearance === 'string' &&
    VALID_APPEARANCES.includes(obj.renderAppearance as RenderAppearance)
      ? (obj.renderAppearance as RenderAppearance)
      : 'photoreal';
  const backdropPlate =
    typeof obj.backdropPlate === 'string' && VALID_BACKDROPS.includes(obj.backdropPlate as BackdropPlateId)
      ? (obj.backdropPlate as BackdropPlateId)
      : 'auto';
  const shellMode =
    typeof obj.shellMode === 'string' && VALID_SHELL_MODES.includes(obj.shellMode as ShellMode)
      ? (obj.shellMode as ShellMode)
      : 'blender';

  const rawLoadout =
    obj.cosmeticLoadout && typeof obj.cosmeticLoadout === 'object'
      ? (obj.cosmeticLoadout as Partial<Record<PropSlotId, unknown>>)
      : {};
  const defaults = getDefaultLoadoutForStyle(styleId);
  const cosmeticLoadout: CosmeticLoadout = { ...defaults };

  (Object.keys(defaults) as PropSlotId[]).forEach((slot) => {
    const val = rawLoadout[slot];
    if (typeof val === 'string' && COSMETIC_CATALOG[slot].some((i) => i.id === val)) {
      cosmeticLoadout[slot] = val;
    }
  });

  const lightingGroups = obj.lightingGroups
    ? sanitizeLightingGroups(obj.lightingGroups)
    : undefined;

  return {
    ok: true,
    blueprint: {
      version: 1,
      spaceKind,
      styleId,
      renderAppearance,
      backdropPlate,
      shellMode,
      cosmeticLoadout,
      ...(lightingGroups ? { lightingGroups } : {}),
    },
  };
}
