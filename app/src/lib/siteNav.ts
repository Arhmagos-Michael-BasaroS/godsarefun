/** The site's main places (the three kinds of space, Arena, Magic Shop, Moments, and How it works), and which one a path belongs to. */
export type NavPlace = 'temples' | 'shrines' | 'arena' | 'shop' | 'moments' | 'altars' | 'how';

export interface NavItem {
  place: NavPlace;
  label: string;
  to: string;
}

const HASH_PLACES: ReadonlySet<NavPlace> = new Set(['temples', 'shrines', 'altars', 'how']);

const PLACES: ReadonlyArray<readonly [NavPlace, string, string]> = [
  ['temples', 'Temples', '/#temples'],
  ['shrines', 'Shrines', '/#shrines'],
  ['arena', 'Arena', '/arena'],
  ['shop', 'Magic Shop', '/shop'],
  ['moments', 'Moments', '/m'],
  ['altars', 'Altars', '/#altars'],
  ['how', 'How it works', '/#how'],
];

/** Every top-nav item points to its main section or dedicated route. */
export function navItems(): NavItem[] {
  return PLACES.map(([place, label, to]) => ({ place, label, to }));
}

/** The main-page section a hash names, if it is one of Ours. */
export function sectionOfHash(hash: string): NavPlace | null {
  return PLACES.find(([place]) => HASH_PLACES.has(place) && `#${place}` === hash)?.[0] ?? null;
}

/** The place a visitor is in: a space page belongs to its kind (a Temple to Temples, any other token to Shrines). */
export function activePlace(pathname: string, hash = '', isTemple: (spaceId: string) => boolean = () => false): NavPlace | null {
  if (pathname === '/') return sectionOfHash(hash);
  if (pathname === '/arena') return 'arena';
  if (pathname === '/shop') return 'shop';
  if (pathname === '/m' || pathname.startsWith('/m/')) return 'moments';
  if (pathname.startsWith('/s/')) return isTemple(pathname.slice(3)) ? 'temples' : 'shrines';
  if (pathname === '/a' || pathname.startsWith('/a/')) return 'altars';
  return null;
}
