/** The palettes a visitor can choose. The numbers are in styles/palettes.css; `dots` are what the switch shows. */
export const PALETTES = [
  { id: 'vigil', name: 'Vigil Gold', dots: ['#19122a', '#f0c475', '#ff9f43'] },
  { id: 'ember', name: 'Ember', dots: ['#281714', '#ffa37a', '#f25c44'] },
  { id: 'jade', name: 'Jade', dots: ['#132922', '#7ae0b0', '#2dbe94'] },
  { id: 'lagoon', name: 'Lagoon', dots: ['#101d2c', '#7acef5', '#5c9cf7'] },
  { id: 'amethyst', name: 'Amethyst', dots: ['#20102d', '#cdacff', '#ac76fa'] },
  { id: 'sakura', name: 'Sakura', dots: ['#28141d', '#ffb0ce', '#f070a2'] },
  { id: 'obsidian', name: 'Obsidian', dots: ['#1b1d21', '#d6deec', '#a0b0cc'] },
  { id: 'marble', name: 'Marble', dots: ['#f5f0e6', '#f3cb76', '#7a4e04'] },
] as const;

export type PaletteId = (typeof PALETTES)[number]['id'];
export const PALETTE_KEY = 'gaf.palette';
/** Sent on `window` after a new choice. */
export const PALETTE_CHANGED = 'gaf:palette';

export function parsePalette(raw: unknown): PaletteId {
  return PALETTES.find((p) => p.id === raw)?.id ?? 'vigil';
}

export function readPalette(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): PaletteId {
  try {
    return parsePalette(storage?.getItem(PALETTE_KEY));
  } catch {
    return 'vigil';
  }
}

/** The palette now on the page. (Not the storage: a private window may refuse it.) */
export function currentPalette(): PaletteId {
  return parsePalette(document.documentElement.dataset.palette);
}

/** Paints the page now and remembers it. index.html does the same before the first paint, so nothing flashes. */
export function applyPalette(id: PaletteId): void {
  const root = document.documentElement;
  if (id === 'vigil') delete root.dataset.palette;
  else root.dataset.palette = id;
  const page = getComputedStyle(root).getPropertyValue('--c-deep').trim().split(/\s+/).join(', ');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', `rgb(${page})`);
  try {
    localStorage.setItem(PALETTE_KEY, id);
  } catch {
    // A private window may refuse storage; the palette still holds for this visit.
  }
  window.dispatchEvent(new Event(PALETTE_CHANGED));
}

/** A colour of the palette now on the page, for a 3D scene; `null` in Vigil Gold, whose scenes have their own. */
export function sceneColour(name: string): string | null {
  const root = document.documentElement;
  if (!root.dataset.palette) return null;
  return `rgb(${getComputedStyle(root).getPropertyValue(`--c-${name}`).trim().split(/\s+/).join(', ')})`;
}
