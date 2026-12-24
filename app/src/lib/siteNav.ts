/** The site's main places (the three kinds of space, Arena, Magic Shop, Moments, the Guide, and the News), and which one a path belongs to. */
export type NavPlace = 'temples' | 'shrines' | 'arena' | 'shop' | 'moments' | 'altars' | 'guide' | 'news';

/** The parts of the main page a `#name` can lead to. */
export type HomeSection = 'temples' | 'shrines' | 'altars' | 'how';

export interface NavItem {
  place: NavPlace;
  label: string;
  to: string;
}

const HOME_SECTIONS: readonly HomeSection[] = ['temples', 'shrines', 'altars', 'how'];

const PLACES: ReadonlyArray<readonly [NavPlace, string, string]> = [
  ['temples', 'Temples', '/#temples'],
  ['shrines', 'Shrines', '/#shrines'],
  ['arena', 'Arena', '/arena'],
  ['shop', 'Magic Shop', '/shop'],
  ['moments', 'Moments', '/m'],
  ['altars', 'Altars', '/#altars'],
  ['guide', 'Guide', '/guide'],
  ['news', 'News', '/news'],
];

/** Every top-nav item points to its main section or dedicated route. */
export function navItems(): NavItem[] {
  return PLACES.map(([place, label, to]) => ({ place, label, to }));
}

/** The main-page section a hash names, if it is one of Ours. */
export function sectionOfHash(hash: string): HomeSection | null {
  return HOME_SECTIONS.find((section) => `#${section}` === hash) ?? null;
}

/** The place a visitor is in: a space page belongs to its kind (a Temple to Temples, any other token to Shrines). */
export function activePlace(pathname: string, hash = '', isTemple: (spaceId: string) => boolean = () => false): NavPlace | null {
  if (pathname === '/') {
    const section = sectionOfHash(hash);
    return section === 'how' ? 'guide' : section;
  }
  if (pathname === '/guide') return 'guide';
  if (pathname === '/news') return 'news';
  if (pathname === '/arena') return 'arena';
  if (pathname === '/shop') return 'shop';
  if (pathname === '/m' || pathname.startsWith('/m/')) return 'moments';
  if (pathname.startsWith('/s/')) return isTemple(pathname.slice(3)) ? 'temples' : 'shrines';
  if (pathname === '/a' || pathname.startsWith('/a/')) return 'altars';
  return null;
}
