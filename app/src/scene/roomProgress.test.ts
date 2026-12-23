import { describe, expect, it } from 'vitest';
import { RoomProgress } from './roomProgress';

const settle = () => new Promise((r) => setTimeout(r, 0));
/** Draws from `from` to `to` ms, one frame every `step` ms. */
const draw = (p: RoomProgress, from: number, to: number, step = 16) => {
  for (let t = from; t <= to; t += step) p.drawn(t);
};
const room = () => {
  const said: Array<[number, boolean]> = [];
  return { said, p: new RoomProgress((share, ready) => said.push([share, ready])), ready: () => said.some(([, r]) => r) };
};

describe('the progress of a room', () => {
  it('is ready only when everything is here, has stayed so for a moment, and a frame was drawn', async () => {
    const { said, p, ready } = room();
    p.drawn(0);
    expect(said).toEqual([]); // an empty room isn't a ready one

    let shell!: () => void;
    void p.wait(new Promise<void>((r) => (shell = r)));
    void p.wait(Promise.resolve('lantern'));
    await settle();
    expect(said).toEqual([[0.35, false]]);
    draw(p, 1000, 5000);
    expect(ready()).toBe(false);

    shell();
    await settle();
    draw(p, 5010, 5200);
    void p.wait(Promise.resolve('one more, asked for late'));
    draw(p, 5210, 5700);
    expect(ready()).toBe(false);
    await settle();
    draw(p, 5710, 6100);
    expect(said.at(-1)).toEqual([1, true]);

    const before = said.length;
    void p.wait(Promise.resolve('later, while the visitor looks around'));
    await settle();
    draw(p, 20_000, 21_000);
    expect(said.length).toBe(before);
  });

  it('does not wait forever for a piece that failed', async () => {
    const { p, ready } = room();
    p.wait(Promise.reject(new Error('404'))).catch(() => {});
    await settle();
    draw(p, 100, 600);
    expect(ready()).toBe(true);
  });

  it('opens without a piece that never comes, six seconds after the first picture', async () => {
    const { p, ready } = room();
    void p.wait(new Promise(() => {}));
    draw(p, 1000, 6900);
    expect(ready()).toBe(false);
    draw(p, 6910, 7500);
    expect(ready()).toBe(true);
  });

  it('waits out the first slow pictures, but no longer than two seconds on a slow machine', async () => {
    const quick = room();
    void quick.p.wait(Promise.resolve());
    await settle();
    quick.p.drawn(1000);
    quick.p.drawn(1500); // a hitch
    draw(quick.p, 1516, 1800);
    expect(quick.ready()).toBe(false);
    draw(quick.p, 1816, 1900);
    expect(quick.ready()).toBe(true);

    const slow = room();
    void slow.p.wait(Promise.resolve());
    await settle();
    draw(slow.p, 1000, 2900, 250);
    expect(slow.ready()).toBe(false);
    slow.p.drawn(3000);
    expect(slow.ready()).toBe(true);
  });

  it('counts what the graphics card has learnt as the last part of the way, and never waits for a lost piece', async () => {
    const { said, p } = room();
    void p.wait(Promise.resolve());
    await p.pieces(1000);
    p.learning(0.5);
    expect(said.at(-1)).toEqual([0.85, false]);
    void p.wait(new Promise(() => {}));
    const from = performance.now();
    await p.pieces(60);
    expect(performance.now() - from).toBeLessThan(1000);
  });
});
