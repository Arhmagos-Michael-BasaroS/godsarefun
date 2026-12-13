import type { QualityTier } from '../scene/types';

/** The visitor's graphics quality for every scene (only on their screen): Auto follows the machine's real speed. */
export type QualityChoice = QualityTier | 'auto';
export const QUALITY_CHOICES: ReadonlyArray<readonly [QualityChoice, string]> = [
  ['auto', 'Auto'],
  ['ultra', 'High'],
  ['balanced', 'Medium'],
  ['lite', 'Light'],
];
const KEY = 'gaf.quality';

export function readQuality(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): QualityChoice {
  try {
    const raw = storage?.getItem(KEY);
    return QUALITY_CHOICES.some(([q]) => q === raw) ? (raw as QualityChoice) : 'auto';
  } catch {
    return 'auto';
  }
}

export function saveQuality(q: QualityChoice, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(KEY, q);
  } catch {
    // A private window may refuse storage; the choice still holds for this visit.
  }
}
