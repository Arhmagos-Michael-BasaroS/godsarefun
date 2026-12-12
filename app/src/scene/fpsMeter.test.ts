import { describe, expect, it } from 'vitest';
import { FpsMeter } from './fpsMeter';

describe('FpsMeter', () => {
  it('reads below 20 fps on a slow machine', () => {
    const m = new FpsMeter(0.4);
    let fps: number | null = null;
    for (let i = 0; i < 10; i++) fps = m.frame(0.125) ?? fps; // 125 ms per frame
    expect(fps).toBe(8);
  });

  it('reads 60 on a fast one, and reports only when the window is full', () => {
    const m = new FpsMeter(0.4);
    expect(m.frame(1 / 60)).toBeNull();
    let fps: number | null = null;
    for (let i = 0; i < 60; i++) fps = m.frame(1 / 60) ?? fps;
    expect(fps).toBe(60);
  });
});
