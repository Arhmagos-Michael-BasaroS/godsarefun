import { createElement, type ComponentType } from 'react';

// The 3D views load their script files only when they are needed. After a new release the files of the old one are gone, so a
// tab that was open before can ask for a file that no longer exists; a bad connection looks the same. Without this, React
// takes the whole page down with the missing part.

const RELOADED = 'gaf.reloaded-for-a-missing-file';

/** One reload brings the new release. At most one per tab, so that it can never loop. */
export function reloadOnceForMissingFile(tab: Pick<Window, 'addEventListener' | 'sessionStorage' | 'location'>): void {
  tab.addEventListener('vite:preloadError', () => {
    try {
      if (tab.sessionStorage.getItem(RELOADED)) return;
      tab.sessionStorage.setItem(RELOADED, '1');
    } catch {
      return; // it couldn't remember the reload, so it must not start one
    }
    tab.location.reload();
  });
}

const inPlaceOfTheView = (said: string) =>
  createElement('div', { className: 'scene-fallback', role: 'status' }, createElement('p', { className: 'scene-fallback__title' }, said));

/** Its file couldn't be loaded. */
export const MissingPart = () =>
  inPlaceOfTheView("The 3D view couldn't load. Everything else on this page works. Reload the page to try again.");

/** The browser can't draw it, or it broke. The reason is for Us and goes to the console. */
export const BrokenView = () => inPlaceOfTheView("This browser couldn't show the 3D view. Everything else on this page works.");

/** For React's `lazy`: a part that can't be loaded is replaced, and the page around it stays. */
export const orMissing =
  // `any`: React's own `lazy` asks for exactly this, because a part's properties are its own business.
  <T extends ComponentType<any>>(load: () => Promise<{ default: T }>) =>
    (): Promise<{ default: T }> =>
      load().catch(() => ({ default: MissingPart as unknown as T }));
