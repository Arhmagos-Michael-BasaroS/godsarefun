import { afterEach, describe, expect, it } from 'vitest';
import { TOURS, currentTour, endTour, glideShare, isTourId, litBox, placeCard, startTour, stepTour, stripTop } from './tours';

afterEach(endTour);

describe('the guided walks', () => {
  it('are short, and every stop says one thing a small card can hold', () => {
    expect(TOURS.home.length).toBeLessThanOrEqual(7);
    expect(TOURS.sell.length).toBeLessThanOrEqual(11);
    for (const stop of Object.values(TOURS).flat()) {
      for (const words of [stop.say, stop.touch ?? stop.say]) expect(words.split(' ').length, words).toBeLessThanOrEqual(20);
    }
  });
  it('go on, go back, stop at the first, and are over after the last', () => {
    startTour('home');
    stepTour(-1);
    expect(currentTour()).toMatchObject({ id: 'home', at: 0 });
    stepTour(1);
    stepTour(1);
    stepTour(-1);
    expect(currentTour()).toMatchObject({ at: 1, way: -1 });
    startTour('sell', TOURS.sell.length - 1);
    stepTour(1);
    expect(currentTour()).toBeNull();
    stepTour(1); // nothing is on: nothing happens
    expect(currentTour()).toBeNull();
  });
  it('turn round when the first stop is missing on the way back', () => {
    startTour('home', 1);
    stepTour(-1);
    stepTour(-1); // the first stop wasn't found either
    expect(currentTour()).toMatchObject({ at: 0, way: 1 });
  });
  it('know their own names only', () => {
    expect([isTourId('home'), isTourId('sell'), isTourId('toString'), isTourId(null)]).toEqual([true, true, false, false]);
  });
});

describe('the light and the card', () => {
  const view = { width: 1000, height: 700 };
  const card = { width: 360, height: 160 };
  const apart = (a: { x: number; y: number }, lit: ReturnType<typeof litBox>) =>
    a.x + card.width <= lit.x || lit.x + lit.width <= a.x || a.y + card.height <= lit.y || lit.y + lit.height <= a.y;

  it('lights the thing with some air, and never beyond the window', () => {
    expect(litBox({ x: 100, y: 100, width: 50, height: 20 }, view)).toEqual({ x: 92, y: 92, width: 66, height: 36 });
    expect(litBox({ x: -40, y: 300, width: 1200, height: 900 }, view)).toEqual({ x: 6, y: 292, width: 988, height: 402 });
  });
  it.each([
    ['in the middle', { x: 400, y: 200, width: 200, height: 100 }],
    ['at the lower edge', { x: 400, y: 600, width: 200, height: 60 }],
    ['high and narrow, at the left', { x: 10, y: 60, width: 200, height: 600 }],
    ['high and narrow, at the right', { x: 780, y: 60, width: 200, height: 600 }],
    ['in a corner', { x: 940, y: 8, width: 50, height: 40 }],
  ])('puts the card beside a thing %s, inside the window', (_where, thing) => {
    const lit = litBox(thing, view);
    const at = placeCard(lit, card, view);
    expect(apart(at, lit)).toBe(true);
    expect(at.x).toBeGreaterThanOrEqual(12);
    expect(at.y).toBeGreaterThanOrEqual(12);
    expect(at.x + card.width).toBeLessThanOrEqual(988);
    expect(at.y + card.height).toBeLessThanOrEqual(688);
  });
  it('lies over the lower end of a thing that fills the window', () => {
    expect(placeCard(litBox({ x: 0, y: 0, width: 1000, height: 700 }, view), card, view)).toEqual({ x: 320, y: 528 });
  });
  it('is a strip on a phone: at the lower edge, or at the top when the thing is down there', () => {
    const thing = (y: number, height: number) => ({ x: 12, y, width: 366, height });
    expect(stripTop(thing(80, 200), 160, 844)).toBe(672);
    expect(stripTop(thing(760, 60), 160, 844)).toBe(12);
    expect(stripTop(thing(80, 700), 160, 844)).toBe(672); // it fills the screen: the card lies over its lower end
  });
  it('glides equally fast on a quick and on a slow computer', () => {
    const left = (step: number) => {
      let way = 1;
      for (let t = 0; t < 600; t += step) way *= 1 - glideShare(step);
      return way;
    };
    for (const step of [8, 16, 100, 300]) expect(left(step), `${step} ms a picture`).toBeLessThan(0.001);
    expect(glideShare(16)).toBeCloseTo(0.19, 2);
    expect(glideShare(0)).toBe(0);
  });
});
