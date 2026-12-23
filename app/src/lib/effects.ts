import { useSyncExternalStore } from 'react';

/** What moves on the page, besides the 3D rooms. A visitor can switch each off; the choice is remembered on their screen. */
export const EFFECTS = [
  { id: 'lights', name: 'Moving lights' },
  { id: 'backdrop', name: 'Living background' },
] as const;

export type EffectId = (typeof EFFECTS)[number]['id'];
/** The names of the effects that are off, with a space between them; the same words stand in `<html data-off>` for the styles. */
export const EFFECTS_KEY = 'gaf.off';
const CHANGED = 'gaf:effects';

export function parseOff(raw: unknown): EffectId[] {
  const words = typeof raw === 'string' ? raw.split(' ') : [];
  return EFFECTS.map((e) => e.id).filter((id) => words.includes(id));
}

export function readOff(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): EffectId[] {
  try {
    return parseOff(storage?.getItem(EFFECTS_KEY));
  } catch {
    return [];
  }
}

/** Paints the page now and remembers it. index.html does the same before the first paint. */
export function setEffect(id: EffectId, on: boolean): void {
  const root = document.documentElement;
  const off = parseOff(root.dataset.off).filter((x) => x !== id);
  if (!on) off.push(id);
  if (off.length) root.dataset.off = off.join(' ');
  else delete root.dataset.off;
  try {
    localStorage.setItem(EFFECTS_KEY, off.join(' '));
  } catch {
    // A private window may refuse storage; the choice still holds for this visit.
  }
  window.dispatchEvent(new Event(CHANGED));
}

const subscribe = (changed: () => void) => {
  window.addEventListener(CHANGED, changed);
  return () => window.removeEventListener(CHANGED, changed);
};
const now = () => document.documentElement.dataset.off ?? '';

export function useEffects(): Record<EffectId, boolean> {
  const off = parseOff(useSyncExternalStore(subscribe, now, () => ''));
  return { lights: !off.includes('lights'), backdrop: !off.includes('backdrop') };
}
