import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SceneErrorBoundary } from '../scene/SceneErrorBoundary';
import { BrokenView, MissingPart, orMissing, reloadOnceForMissingFile } from './missingFile';

/** A tab: its own memory, its event, and a counter for reloads. */
const tab = (memory: Map<string, string> | 'broken' = new Map()) => {
  const heard: (() => void)[] = [];
  const broken = () => { throw new Error('storage is switched off'); };
  return {
    addEventListener: vi.fn((name: string, f: () => void) => void (name === 'vite:preloadError' && heard.push(f))),
    sessionStorage: memory === 'broken' ? { getItem: broken, setItem: broken } : { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v) },
    location: { reload: vi.fn() },
    missing: () => heard.forEach((f) => f()),
  };
};

describe('a script file that is gone, for example in an old tab after a new release', () => {
  it('reloads the page once, and never a second time in the same tab', () => {
    const memory = new Map<string, string>();
    const first = tab(memory);
    reloadOnceForMissingFile(first as never);
    expect(first.location.reload).not.toHaveBeenCalled(); // nothing is missing yet
    first.missing();
    first.missing();
    expect(first.location.reload).toHaveBeenCalledTimes(1);
    // The page is loaded again, the same tab, and the file is still missing: no loop.
    const again = tab(memory);
    reloadOnceForMissingFile(again as never);
    again.missing();
    expect(again.location.reload).not.toHaveBeenCalled();
  });

  it('never reloads when it cannot remember that it did', () => {
    const t = tab('broken');
    reloadOnceForMissingFile(t as never);
    t.missing();
    expect(t.location.reload).not.toHaveBeenCalled();
  });

  it('keeps the rest of the page readable: only the missing part says so', async () => {
    const gone = await orMissing<() => null>(async () => Promise.reject(new Error('Failed to fetch dynamically imported module')))();
    expect(gone.default).toBe(MissingPart);
    expect(renderToStaticMarkup(createElement(MissingPart))).toMatch(/3D view couldn&#x27;t load\. Everything else on this page works\. Reload the page to try again\./);
    const there = { default: () => null };
    expect(await orMissing(async () => there)()).toBe(there);
  });
});

describe("a browser that can't draw the 3D view", () => {
  const plain = /^<div class="scene-fallback" role="status"><p [^>]*>This browser couldn&#x27;t show the 3D view\. Everything else on this page works\.<\/p><\/div>$/;

  it('says so in one sentence that fits a Shrine, an Altar and a memorial', () => {
    expect(renderToStaticMarkup(createElement(BrokenView))).toMatch(plain);
  });

  it("says the same when the view breaks later, and never shows the error's own words", () => {
    const guard = new SceneErrorBoundary({ children: 'the view' });
    expect(guard.render()).toBe('the view');
    guard.state = SceneErrorBoundary.getDerivedStateFromError();
    expect(renderToStaticMarkup(createElement('div', null, guard.render())).slice(5, -6)).toMatch(plain);
  });
});
