/** The site's main places (the three kinds of space and How it works), and which one a path belongs to. */
export type NavPlace = 'temples' | 'shrines' | 'altars' | 'how';

export interface NavItem {
  place: NavPlace;
  label: string;
  to: string;
}

const PLACES: ReadonlyArray<readonly [NavPlace, string]> = [
  ['temples', 'Temples'],
  ['shrines', 'Shrines'],
  ['altars', 'Altars'],
  ['how', 'How it works'],
];

/** Every item jumps to its own section of the main page. */
export function navItems(): NavItem[] {
  return PLACES.map(([place, label]) => ({ place, label, to: `/#${place}` }));
}

/** The main-page section a hash names, if it is one of Ours. */
export function sectionOfHash(hash: string): NavPlace | null {
  return PLACES.find(([place]) => `#${place}` === hash)?.[0] ?? null;
}

/** The place a visitor is in: a space page belongs to its kind (a Temple to Temples, any other token to Shrines). */
export function activePlace(pathname: string, hash = '', isTemple: (spaceId: string) => boolean = () => false): NavPlace | null {
  if (pathname === '/') return sectionOfHash(hash);
  if (pathname.startsWith('/s/')) return isTemple(pathname.slice(3)) ? 'temples' : 'shrines';
  if (pathname === '/a' || pathname.startsWith('/a/')) return 'altars';
  return null;
}
