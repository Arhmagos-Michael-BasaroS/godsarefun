// The candles of /m, shared by everyone who comes (the Worker keeps them: worker/src/candles.ts).
// This device remembers only whether its own candle was lit today.

import { API_BASE_URL } from '../config/solana';

const LIT_PREFIX = 'godsarefun_candle_day_v1:';

export type LightResult =
  | { state: 'lit'; candles: number }
  | { state: 'enough'; candles: number } // this network address reached its ceiling for today
  | { state: 'unavailable' };

const isCount = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);

/** Every page's candles, or `null` when they can't be read. A page without candles isn't in the list: it has 0. */
export async function fetchCandles(signal?: AbortSignal): Promise<Record<string, number> | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/candles`, { signal });
    if (!res.ok) return null;
    const { candles } = (await res.json()) as { candles?: unknown };
    if (!candles || typeof candles !== 'object' || !Object.values(candles).every(isCount)) return null;
    return candles as Record<string, number>;
  } catch {
    return null;
  }
}

export async function lightCandle(slug: string): Promise<LightResult> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/candles/${encodeURIComponent(slug)}`, { method: 'POST' });
    const body = (await res.json()) as { counted?: unknown; candles?: unknown };
    if (!isCount(body.candles)) return { state: 'unavailable' };
    if (res.ok && body.counted === true) return { state: 'lit', candles: body.candles };
    return body.counted === false ? { state: 'enough', candles: body.candles } : { state: 'unavailable' };
  } catch {
    return { state: 'unavailable' };
  }
}

/** One candle per page and UTC day from this device. */
export function isLitToday(
  slug: string,
  now = Date.now(),
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): boolean {
  try {
    return storage?.getItem(LIT_PREFIX + slug) === utcDay(now);
  } catch {
    return false;
  }
}

export function rememberLit(
  slug: string,
  now = Date.now(),
  storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): void {
  try {
    storage?.setItem(LIT_PREFIX + slug, utcDay(now));
  } catch {
    // Private browsing: the candle is lit all the same; this device just won't remember it.
  }
}
