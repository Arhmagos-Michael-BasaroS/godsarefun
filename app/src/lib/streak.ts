export interface VigilStreakSnapshot {
  totalVigils: number;
  uniqueDays: number;
  currentStreak: number;
  longestStreak: number;
  tierLabel: 'Spark' | 'Hearth' | 'Lantern Keeper' | 'Eternal Flame';
  litToday: boolean;
}

/** "7 days in a row" */
export const daysInARow = (days: number): string => `${days} ${days === 1 ? 'day' : 'days'} in a row`;

interface StoredStreakData {
  days: string[];
  totalVigils: number;
}

const STREAK_KEY = 'gaf.vigil.streak.v1';
const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function utcDateIso(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function addUtcDays(dayIso: string, delta: number): string {
  const ms = Date.parse(`${dayIso}T00:00:00.000Z`);
  if (!Number.isFinite(ms)) return dayIso;
  return new Date(ms + delta * 86_400_000).toISOString().slice(0, 10);
}

function normalizeSortedDays(days: readonly string[]): string[] {
  const uniq = new Set<string>();
  for (const d of days) {
    if (ISO_DAY_RE.test(d)) uniq.add(d);
  }
  return Array.from(uniq).sort();
}

export function computeStreakSnapshot(
  rawDays: readonly string[],
  totalVigils = rawDays.length,
  todayIso: string = utcDateIso()
): VigilStreakSnapshot {
  const sorted = normalizeSortedDays(rawDays);
  const daySet = new Set(sorted);

  let longest = 0;
  let run = 0;
  let prev = '';
  for (const d of sorted) {
    if (prev && addUtcDays(prev, 1) === d) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prev = d;
  }

  // Active streak counts backwards from today if lit today, or yesterday if not yet lit today
  const litToday = daySet.has(todayIso);
  let cursor = litToday ? todayIso : addUtcDays(todayIso, -1);
  let currentStreak = 0;
  while (daySet.has(cursor)) {
    currentStreak += 1;
    cursor = addUtcDays(cursor, -1);
  }

  const tierLabel: VigilStreakSnapshot['tierLabel'] =
    currentStreak >= 21
      ? 'Eternal Flame'
      : currentStreak >= 7
        ? 'Lantern Keeper'
        : currentStreak >= 3
          ? 'Hearth'
          : 'Spark';

  return {
    totalVigils: Math.max(totalVigils, sorted.length),
    uniqueDays: sorted.length,
    currentStreak,
    longestStreak: longest,
    tierLabel,
    litToday,
  };
}

export function readVigilStreak(
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined,
  todayIso: string = utcDateIso()
): VigilStreakSnapshot {
  try {
    const raw = storage?.getItem(STREAK_KEY);
    if (!raw) return computeStreakSnapshot([], 0, todayIso);
    const parsed = JSON.parse(raw) as Partial<StoredStreakData>;
    const days = Array.isArray(parsed.days) ? parsed.days : [];
    const total = typeof parsed.totalVigils === 'number' && parsed.totalVigils >= 0 ? parsed.totalVigils : days.length;
    return computeStreakSnapshot(days, total, todayIso);
  } catch {
    return computeStreakSnapshot([], 0, todayIso);
  }
}

export function recordVigilDay(
  dayIso: string = utcDateIso(),
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): VigilStreakSnapshot {
  let days: string[] = [];
  let totalVigils = 0;
  try {
    const raw = storage?.getItem(STREAK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredStreakData>;
      if (Array.isArray(parsed.days)) days = parsed.days;
      if (typeof parsed.totalVigils === 'number' && parsed.totalVigils >= 0) totalVigils = parsed.totalVigils;
    }
  } catch {
    // Ignore corrupt local cache
  }

  const nextDays = normalizeSortedDays([...days, dayIso]);
  const nextTotal = totalVigils + 1;
  try {
    storage?.setItem(STREAK_KEY, JSON.stringify({ days: nextDays, totalVigils: nextTotal }));
  } catch {
    // Safe fallback if storage is read-only
  }
  return computeStreakSnapshot(nextDays, nextTotal, dayIso);
}
