import { describe, expect, it } from 'vitest';
import { computeStreakSnapshot, recordVigilDay, readVigilStreak } from './streak';

describe('Vigil Streak & Embers', () => {
  it('computes consecutive streaks, longest streak, and embers cleanly', () => {
    const snap = computeStreakSnapshot(['2026-12-14', '2026-12-15', '2026-12-17'], 4, '2026-12-17');
    expect(snap.uniqueDays).toBe(3);
    expect(snap.totalVigils).toBe(4);
    expect(snap.currentStreak).toBe(1);
    expect(snap.longestStreak).toBe(2);
    expect(snap.litToday).toBe(true);
    expect(snap.tierLabel).toBe('Spark');

    const threeDay = computeStreakSnapshot(['2026-12-15', '2026-12-16', '2026-12-17'], 3, '2026-12-17');
    expect(threeDay.currentStreak).toBe(3);
    expect(threeDay.tierLabel).toBe('Hearth');
    expect(threeDay.embers).toBe(3 * 10 + 3 * 15);
  });

  it('records prayer vigils into injected storage idempotently per day count', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    };

    recordVigilDay('2026-12-16', storage);
    recordVigilDay('2026-12-17', storage);
    recordVigilDay('2026-12-17', storage);

    const read = readVigilStreak(storage, '2026-12-17');
    expect(read.totalVigils).toBe(3);
    expect(read.uniqueDays).toBe(2);
    expect(read.currentStreak).toBe(2);
  });
});
