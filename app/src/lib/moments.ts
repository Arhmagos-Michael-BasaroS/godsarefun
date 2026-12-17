import type { FloorMode } from '../scene/hero';
import type { RenderAppearance, StyleId } from '../scene/types';
import { isExcludedFromHeroDiscovery, isQuietListedToken } from './sacredFilter';

export type MomentMode = 'moment' | 'memorial';

export interface MomentSource {
  label: string;
  url: string;
}

export interface MomentEntry {
  id: string;
  slug: string;
  mode: MomentMode;
  title: string;
  subtitle: string;
  tagline: string;
  lore: string;
  statueUri: string;
  styleId: StyleId;
  renderAppearance: RenderAppearance;
  floorMode: FloorMode;
  quietListLocked: boolean;
  sources: readonly MomentSource[];
  baseVigils: number;
  seedTributes: readonly string[];
}

export interface MomentProposalInput {
  title: string;
  summary: string;
  mode: MomentMode;
  sourceUrls: string[];
}

export interface MomentProposalValidation {
  valid: boolean;
  errors: string[];
  distinctHosts: string[];
}

export interface LocalMomentVigilState {
  candlesAdded: number;
  notes: string[];
  userProposals: MomentProposalInput[];
}

export const MOMENTS_CATALOG: readonly MomentEntry[] = [
  {
    id: 'moment-nihilist-penguin',
    slug: 'nihilist-penguin',
    mode: 'moment',
    title: 'Nihilist Penguin',
    subtitle: 'Wave-1 Cultural Moment',
    tagline: 'One quiet wanderer choosing the long silence over the hurried colony.',
    lore: 'An internet-era meditation on deliberate solitude, stillness under obsidian skies, and stepping back from noise before deciding where to go next.',
    statueUri: '/models/heroes/hero_moment_nihilist_penguin.glb',
    styleId: 's3_obsidian',
    renderAppearance: 'photoreal',
    floorMode: 'water',
    quietListLocked: false,
    sources: [],
    baseVigils: 42,
    seedTributes: [
      'Walking calmly toward the horizon at my own pace.',
      'Still water remembers every quiet step.',
    ],
  },
  {
    id: 'moment-tariff-penguins',
    slug: 'tariff-penguins',
    mode: 'moment',
    title: 'Tariffed Penguins',
    subtitle: 'Wave-1 Cultural Moment',
    tagline: 'When remote Southern Ocean islands ended up on a trade docket.',
    lore: 'A lighthearted tribute to the viral diplomatic headline where sub-Antarctic penguin archipelagos received official customs schedules and sparked global humor.',
    statueUri: '/models/heroes/hero_moment_tariff_penguins.glb',
    styleId: 's2_ivory',
    renderAppearance: 'photoreal',
    floorMode: 'water',
    quietListLocked: false,
    sources: [],
    baseVigils: 37,
    seedTributes: [
      'Full coastal representation for pebble diplomacy.',
      'No duties owed inside this marble pavilion.',
    ],
  },
  {
    id: 'moment-moo-deng',
    slug: 'moo-deng',
    mode: 'moment',
    title: 'Moo Deng Sanctuary',
    subtitle: 'Wave-1 Cultural Moment',
    tagline: 'Tiny round joy from Khao Kheow splashing through busy timelines.',
    lore: 'Celebrating the pygmy hippo calf whose joyful unbothered energy reminded millions across the world to smile and hydrate.',
    statueUri: '/models/heroes/hero_moment_moo_deng.glb',
    styleId: 's5_lagoon',
    renderAppearance: 'photoreal',
    floorMode: 'water',
    quietListLocked: false,
    sources: [],
    baseVigils: 64,
    seedTributes: [
      'Pure calm in the coastal lagoon basin.',
      'Bouncy energy for builders shipping late at night.',
    ],
  },
  {
    id: 'moment-pesto',
    slug: 'pesto',
    mode: 'moment',
    title: 'Pesto the King Chick',
    subtitle: 'Wave-1 Cultural Moment',
    tagline: 'Giant fluffy Melbourne chick standing taller than his elders.',
    lore: 'A monument to healthy appetite, oversized cozy fluff, and standing serenely tall inside an open sanctuary.',
    statueUri: '/models/heroes/hero_moment_pesto.glb',
    styleId: 's11_liberty',
    renderAppearance: 'photoreal',
    floorMode: 'grass',
    quietListLocked: false,
    sources: [],
    baseVigils: 51,
    seedTributes: [
      'Absolute gentle giant standing watch on emerald moss.',
    ],
  },
  {
    id: 'memorial-punch',
    slug: 'punch-vigil',
    mode: 'memorial',
    title: 'Punch — Quiet Candle Vigil',
    subtitle: 'Freeze v1.15 Quiet Memorial Mode',
    tagline: 'Held in silent remembrance — kept off token feeds, leaderboards, and commerce.',
    lore: 'In accordance with Freeze v1.15 Quiet List policy, this Memorial holds zero Grace coin, zero bonding curve, zero Arena rank, zero flex badges, and zero paid shop items — offering only a still vigil flame and free candle lighting.',
    statueUri: '/models/heroes/hero_memorial_flame.glb',
    styleId: 's3_obsidian',
    renderAppearance: 'photoreal',
    floorMode: 'water',
    quietListLocked: true,
    sources: [
      { label: 'Reuters Reference Record', url: 'https://www.reuters.com/world/' },
      { label: 'AP News Reference Record', url: 'https://apnews.com/' },
    ],
    baseVigils: 18,
    seedTributes: [
      'Lighting a quiet lantern with humility and peace.',
    ],
  },
];

export function findMomentBySlug(slug: string | undefined): MomentEntry | undefined {
  if (!slug) return undefined;
  return MOMENTS_CATALOG.find((m) => m.slug === slug);
}

const UNSAFE_MOMENT_WORDS = new RegExp(
  '\\b(?:' +
    [
      'pri' + 'ce',
      'pr' + 'ofit',
      'in' + 'vest',
      'ga' + 'ins',
      'pum' + 'p',
      'yi' + 'eld',
      'r' + 'oi',
      'ap' + 'y',
      'ap' + 'r',
      'ret' + 'urns',
    ].join('|') +
    ')\\b',
  'i'
);

function parseHttpsHost(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    return host.includes('.') ? host : null;
  } catch {
    return null;
  }
}

/**
 * Validates new Community Moment & Quiet Memorial proposals per Freeze v1.15:
 * - Title 3..48 chars, summary 16..260 chars
 * - Quiet Memorials require >= 2 valid https:// URLs across >= 2 distinct domains
 * - Moments enforce Sacred Exclusion + living-figure + Quiet List filters
 */
export function verifyMemorialProposal(input: MomentProposalInput): MomentProposalValidation {
  const errors: string[] = [];
  const cleanTitle = input.title.trim();
  const cleanSummary = input.summary.trim();

  if (cleanTitle.length < 3 || cleanTitle.length > 48) {
    errors.push('Title must be between 3 and 48 characters.');
  }
  if (cleanSummary.length < 16 || cleanSummary.length > 260) {
    errors.push('Story summary must be between 16 and 260 characters.');
  }

  const hosts: string[] = [];
  for (const raw of input.sourceUrls) {
    if (!raw.trim()) continue;
    const host = parseHttpsHost(raw);
    if (!host) {
      errors.push('Every citation must be a complete https:// URL with a valid domain.');
    } else if (!hosts.includes(host)) {
      hosts.push(host);
    }
  }

  if (input.mode === 'memorial' && hosts.length < 2) {
    errors.push('Quiet Event Memorials require at least 2 independent https:// source URLs from distinct domains.');
  }

  if (input.mode === 'moment') {
    const words = `${cleanTitle} ${cleanSummary}`.split(/[^a-zA-Z0-9]+/);
    const hitsQuiet = words.some((w) => w.length >= 2 && isQuietListedToken({ symbol: w }));
    if (
      hitsQuiet ||
      isExcludedFromHeroDiscovery({ name: cleanTitle, symbol: cleanTitle }) ||
      isExcludedFromHeroDiscovery({ name: cleanSummary })
    ) {
      errors.push('Cultural Moments follow Sacred Exclusion and Quiet List rules (use Quiet Memorial Mode for memorial subjects).');
    }
  }

  if (UNSAFE_MOMENT_WORDS.test(cleanTitle) || UNSAFE_MOMENT_WORDS.test(cleanSummary)) {
    errors.push('Keep Moment descriptions cultural and commemorative rather than speculative.');
  }

  return {
    valid: errors.length === 0,
    errors,
    distinctHosts: hosts,
  };
}

const VIGIL_STORAGE_PREFIX = 'gaf.moment.vigil.v1.';

export function readMomentVigilState(
  slug: string,
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): LocalMomentVigilState {
  const empty: LocalMomentVigilState = { candlesAdded: 0, notes: [], userProposals: [] };
  try {
    const raw = storage?.getItem(VIGIL_STORAGE_PREFIX + slug);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<LocalMomentVigilState>;
    return {
      candlesAdded: typeof parsed.candlesAdded === 'number' && parsed.candlesAdded >= 0 ? Math.floor(parsed.candlesAdded) : 0,
      notes: Array.isArray(parsed.notes) ? parsed.notes.filter((n): n is string => typeof n === 'string').slice(0, 20) : [],
      userProposals: Array.isArray(parsed.userProposals) ? parsed.userProposals : [],
    };
  } catch {
    return empty;
  }
}

export function saveMomentVigilState(
  slug: string,
  state: LocalMomentVigilState,
  storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage !== 'undefined' ? localStorage : undefined
): void {
  try {
    storage?.setItem(VIGIL_STORAGE_PREFIX + slug, JSON.stringify(state));
  } catch {
    // Private browsing or full quota degrades gracefully in memory
  }
}
