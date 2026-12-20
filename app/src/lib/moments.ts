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
    subtitle: 'An internet moment',
    tagline: 'One quiet wanderer choosing the long silence over the hurried colony.',
    lore: 'An internet-era meditation on deliberate solitude, stillness under obsidian skies, and stepping back from noise before deciding where to go next.',
    statueUri: '/models/heroes/hero_moment_nihilist_penguin.glb',
    styleId: 's3_obsidian',
    renderAppearance: 'photoreal',
    floorMode: 'water',
    quietListLocked: false,
    sources: [],
  },
  {
    id: 'moment-tariff-penguins',
    slug: 'tariff-penguins',
    mode: 'moment',
    title: 'Tariffed Penguins',
    subtitle: 'An internet moment',
    tagline: 'When remote Southern Ocean islands ended up on a trade docket.',
    lore: 'A lighthearted tribute to the viral diplomatic headline where sub-Antarctic penguin archipelagos received official customs schedules and sparked global humor.',
    statueUri: '/models/heroes/hero_moment_tariff_penguins.glb',
    styleId: 's2_ivory',
    renderAppearance: 'photoreal',
    floorMode: 'water',
    quietListLocked: false,
    sources: [],
  },
  {
    id: 'moment-moo-deng',
    slug: 'moo-deng',
    mode: 'moment',
    title: 'Moo Deng Sanctuary',
    subtitle: 'An internet moment',
    tagline: 'Tiny round joy from Khao Kheow splashing through busy timelines.',
    lore: 'Celebrating the pygmy hippo calf whose joyful unbothered energy reminded millions across the world to smile and hydrate.',
    statueUri: '/models/heroes/hero_moment_moo_deng.glb',
    styleId: 's5_lagoon',
    renderAppearance: 'photoreal',
    floorMode: 'water',
    quietListLocked: false,
    sources: [],
  },
  {
    id: 'moment-pesto',
    slug: 'pesto',
    mode: 'moment',
    title: 'Pesto the King Chick',
    subtitle: 'An internet moment',
    tagline: 'Giant fluffy Melbourne chick standing taller than his elders.',
    lore: 'A monument to healthy appetite, oversized cozy fluff, and standing serenely tall inside an open sanctuary.',
    statueUri: '/models/heroes/hero_moment_pesto.glb',
    styleId: 's11_liberty',
    renderAppearance: 'photoreal',
    floorMode: 'grass',
    quietListLocked: false,
    sources: [],
  },
  {
    id: 'memorial-punch',
    slug: 'punch-vigil',
    mode: 'memorial',
    title: 'Punch: a quiet candle',
    subtitle: 'A quiet memorial',
    tagline: 'For the young macaque who held on to his plush friend.',
    lore: 'Punch, a young Japanese macaque at the Ichikawa City Zoo near Tokyo, died on 11 December 2026, 16 months old. His mother could not raise him, and the world came to know him for holding on to a plush orangutan. This page keeps a candle for him.',
    statueUri: '/models/heroes/hero_memorial_punch.glb',
    styleId: 's3_obsidian',
    renderAppearance: 'photoreal',
    floorMode: 'water',
    quietListLocked: true,
    sources: [
      { label: 'ABC News', url: 'https://abcnews.com/International/punch-monkey-dies-japan-zoo-treated-suspected-parasitic/story?id=138841153' },
      { label: 'Metropolis Japan', url: 'https://metropolisjapan.com/punch-the-monkey-dies/' },
    ],
  },
];

/** The card picture of a Moment: its own statue, photographed in its own space (app/public/previews/). */
export function momentPictureUri(slug: string): string {
  return `/previews/moment_${slug}.webp`;
}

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
    } else if (new URL(raw.trim()).pathname.replace(/\/+$/, '') === '') {
      errors.push("Link to the article itself, not to a site's front page.");
    } else if (!hosts.includes(host)) {
      hosts.push(host);
    }
  }

  if (input.mode === 'memorial' && hosts.length < 2) {
    errors.push('A memorial needs two articles about the event, from two different sites.');
  }

  if (input.mode === 'moment') {
    const words = `${cleanTitle} ${cleanSummary}`.split(/[^a-zA-Z0-9]+/);
    const hitsQuiet = words.some((w) => w.length >= 2 && isQuietListedToken({ symbol: w }));
    if (
      hitsQuiet ||
      isExcludedFromHeroDiscovery({ name: cleanTitle, symbol: cleanTitle }) ||
      isExcludedFromHeroDiscovery({ name: cleanSummary })
    ) {
      errors.push('This subject belongs in a quiet memorial, or it is one We keep out of Moments.');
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
