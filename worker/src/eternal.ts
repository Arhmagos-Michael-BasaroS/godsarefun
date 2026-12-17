import { json } from './http';

export interface EternalCatalogRecord {
  slug: string;
  mode: 'moment' | 'memorial';
  title: string;
  subtitle: string;
  statueUri: string;
  sources: string[];
}

export const QUIET_MEMORIAL_POLICY = {
  version: 'v1.15',
  grace: false,
  curve: false,
  rank: false,
  flex: false,
  minDistinctSources: 2,
} as const;

export const WAVE_1_MEMORIALS_AND_MOMENTS: readonly EternalCatalogRecord[] = [
  {
    slug: 'nihilist-penguin',
    mode: 'moment',
    title: 'Nihilist Penguin',
    subtitle: 'Wave-1 Cultural Moment',
    statueUri: '/models/heroes/hero_moment_nihilist_penguin.glb',
    sources: [],
  },
  {
    slug: 'tariff-penguins',
    mode: 'moment',
    title: 'Tariffed Penguins',
    subtitle: 'Wave-1 Cultural Moment',
    statueUri: '/models/heroes/hero_moment_tariff_penguins.glb',
    sources: [],
  },
  {
    slug: 'moo-deng',
    mode: 'moment',
    title: 'Moo Deng Sanctuary',
    subtitle: 'Wave-1 Cultural Moment',
    statueUri: '/models/heroes/hero_moment_moo_deng.glb',
    sources: [],
  },
  {
    slug: 'pesto',
    mode: 'moment',
    title: 'Pesto the King Chick',
    subtitle: 'Wave-1 Cultural Moment',
    statueUri: '/models/heroes/hero_moment_pesto.glb',
    sources: [],
  },
  {
    slug: 'punch-vigil',
    mode: 'memorial',
    title: 'Punch — Quiet Candle Vigil',
    subtitle: 'Freeze v1.15 Quiet Memorial Mode',
    statueUri: '/models/heroes/hero_memorial_flame.glb',
    sources: ['https://www.reuters.com/world/', 'https://apnews.com/'],
  },
];

export function handleMemorialProposals(cors: Record<string, string>): Response {
  return json(
    200,
    {
      ok: true,
      version: QUIET_MEMORIAL_POLICY.version,
      quietModePolicy: QUIET_MEMORIAL_POLICY,
      items: WAVE_1_MEMORIALS_AND_MOMENTS,
    },
    {
      ...cors,
      'Cache-Control': 'public, max-age=120',
    }
  );
}

export function handleWelcomeShrines(cors: Record<string, string>): Response {
  return json(
    200,
    {
      ok: true,
      version: QUIET_MEMORIAL_POLICY.version,
      quietListSymbols: ['PUNCH'],
      welcomeGuidance:
        'Read the three plain-English Omens (Mint and Freeze authority, top holders, and pool depth) before acting.',
    },
    {
      ...cors,
      'Cache-Control': 'public, max-age=120',
    }
  );
}
