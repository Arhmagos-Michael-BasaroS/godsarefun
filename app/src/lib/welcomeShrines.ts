import { filterDiscoverableShrines, type DiscoverableTokenFields } from './sacredFilter';

export interface WelcomeShrineCard<T extends DiscoverableTokenFields> {
  shrine: T;
  welcomeBadge: string;
  omenReminder: string;
}

/**
 * Selects newly active, Sacred-Exclusion-safe Token Shrines for the
 * "Welcome New Shrines" discovery strip (always enforcing Freeze v1.15 Quiet List).
 */
export function selectWelcomeNewShrines<
  T extends DiscoverableTokenFields & { symbol?: string | null; liquidityUsd?: number | null }
>(items: readonly T[], limit = 4): WelcomeShrineCard<T>[] {
  const safe = filterDiscoverableShrines(items);
  return safe.slice(0, Math.max(0, limit)).map((shrine) => ({
    shrine,
    welcomeBadge: 'Welcome · Read Omens First',
    omenReminder: 'Check Mint/Freeze authority & pool age before lighting a lantern.',
  }));
}
