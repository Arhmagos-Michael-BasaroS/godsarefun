/** The visitor's brightness for every scene (only on their screen): a factor on the scene's exposure. */
export const BRIGHTNESS_MIN = 0.6;
export const BRIGHTNESS_MAX = 1.8;
const KEY = 'gaf.brightness';

export function clampBrightness(v: number): number {
  return Number.isFinite(v) ? Math.min(BRIGHTNESS_MAX, Math.max(BRIGHTNESS_MIN, v)) : 1;
}

export function readBrightness(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): number {
  try {
    const raw = storage?.getItem(KEY);
    return raw ? clampBrightness(Number(raw)) : 1;
  } catch {
    return 1;
  }
}

export function saveBrightness(v: number, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(KEY, String(clampBrightness(v)));
  } catch {
    // A private window may refuse storage; the brightness still changes for this visit.
  }
}
