import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EFFECTS, EFFECTS_KEY, parseOff, readOff } from './effects';

describe('the moving parts of the page', () => {
  it('are all on until a visitor switches one off, and odd storage changes nothing', () => {
    expect(readOff({ getItem: () => null })).toEqual([]);
    expect(readOff({ getItem: () => 'backdrop' })).toEqual(['backdrop']);
    expect(parseOff('backdrop lights')).toEqual(['lights', 'backdrop']);
    for (const odd of [undefined, 7, '', 'everything', 'lights,backdrop', '<x>']) expect(parseOff(odd), String(odd)).toEqual([]);
    expect(readOff({ getItem: () => { throw new Error('blocked'); } })).toEqual([]);
  });

  it('stop for a switch and for people who want less motion, and are off before the first paint', () => {
    const css = readFileSync('src/styles/effects.css', 'utf8');
    for (const { id } of EFFECTS) expect(css).toContain(`[data-off~='${id}']`);
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(readFileSync('index.html', 'utf8')).toContain(`getItem('${EFFECTS_KEY}')`);
  });

  it('move only what the graphics card moves by itself, so a busy page never makes them stutter', () => {
    const css = readFileSync('src/styles/effects.css', 'utf8');
    const frames = [...css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
    expect(frames.length).toBeGreaterThan(3);
    for (const f of frames) for (const [, property] of f.matchAll(/([a-z-]+):/g)) expect(['transform', 'opacity']).toContain(property);
  });
});
