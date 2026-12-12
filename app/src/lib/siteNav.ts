/** The site's main places, and which one a path belongs to. */
export type NavPlace = 'shrines' | 'altar' | 'how';

export interface NavItem {
  place: NavPlace;
  label: string;
  to: string;
}

export function navItems(altarPath: string, altarSuffix = ''): NavItem[] {
  return [
    { place: 'shrines', label: 'Omens & Shrines', to: '/' },
    { place: 'altar', label: `My Altar${altarSuffix}`, to: altarPath },
    { place: 'how', label: 'How it works', to: '/#how' },
  ];
}

/** The place a visitor is in: a Shrine page still belongs to "Omens & Shrines". */
export function activePlace(pathname: string, hash = ''): NavPlace | null {
  if (pathname === '/' && hash === '#how') return 'how';
  if (pathname === '/' || pathname.startsWith('/s/')) return 'shrines';
  if (pathname === '/a' || pathname.startsWith('/a/')) return 'altar';
  return null;
}
