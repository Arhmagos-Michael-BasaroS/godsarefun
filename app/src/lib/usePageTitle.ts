import { useEffect } from 'react';

/** The browser tab's title while this page is open; afterwards the site's own comes back. */
export function usePageTitle(title: string): void {
  useEffect(() => {
    const before = document.title;
    document.title = `${title} · godsare.fun`;
    return () => {
      document.title = before;
    };
  }, [title]);
}
