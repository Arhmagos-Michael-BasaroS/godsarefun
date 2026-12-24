import { existsSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FilmFrame, balance, clock, filmSeconds, sceneAt, sceneStart, wrap } from './film';
import { CIRCLE } from './circle';
import { ARENA, FILMS } from './films';
import { CHAPTERS, QUESTIONS } from './words';

const all = [...Object.values(FILMS), ARENA, CIRCLE];

describe('the films of the Guide', () => {
  it.each(Object.values(FILMS).map((f) => [f.id, f] as const))('%s: about a minute, one short sentence for each scene', (_id, film) => {
    expect(filmSeconds(film)).toBeGreaterThanOrEqual(45);
    expect(filmSeconds(film)).toBeLessThanOrEqual(60);
    for (const { say, seconds } of film.scenes) {
      const words = say.split(' ').length;
      expect(words, say).toBeLessThanOrEqual(14);
      expect(seconds, say).toBeGreaterThan(words * 0.45); // time to read it, and to look
    }
  });

  it.each(all.map((f) => [f.id, f] as const))('%s: every second can be drawn, from pictures that are there', (_id, film) => {
    const pictures = new Set<string>();
    for (let time = 0; time <= filmSeconds(film) + 1; time += 0.5) {
      const svg = renderToStaticMarkup(<FilmFrame film={film} time={time} subtitle={time % 1 === 0} />);
      expect(svg, `at ${time} s`).not.toMatch(/NaN|undefined|Infinity/);
      for (const [, href] of svg.matchAll(/<image href="([^"]+)"/g)) pictures.add(href);
    }
    for (const p of pictures) expect(existsSync(`public${p}`), p).toBe(true);
  });

  it('the same second is always the same picture, so a film can be exported', () => {
    const at = (time: number) => renderToStaticMarkup(<FilmFrame film={FILMS.money} time={time} />);
    expect(at(12.34)).toBe(at(12.34));
    expect(at(12.34)).not.toBe(at(12.4));
  });

  it('knows its scenes: the first, the change, and the last picture after the end', () => {
    const film = FILMS.what;
    expect(sceneAt(film, -1)).toEqual({ index: 0, t: 0 });
    expect(sceneAt(film, sceneStart(film, 2))).toEqual({ index: 2, t: 0 });
    expect(sceneAt(film, 999)).toEqual({ index: 5, t: film.scenes[5].seconds });
    expect(clock(67.9)).toBe('1:07');
    expect(wrap('one two three four', 9)).toEqual(['one two', 'three', 'four']);
    expect(balance('Fans love their icons. We built a place for that love.')).toEqual(['Fans love their icons. We', 'built a place for that love.']);
    expect(balance('Short.')).toEqual(['Short.']);
  });

  it('the amounts are the program’s', () => {
    const last = renderToStaticMarkup(<FilmFrame film={FILMS.money} time={filmSeconds(FILMS.money)} />);
    expect(last).toContain('$47.50');
    expect(last).toContain('$52.50');
  });
});

describe('the words of the Guide', () => {
  it('each chapter is short, and each film answers one question', () => {
    for (const c of CHAPTERS) {
      const words = [...(c.steps ?? []).map((s) => `${s.do} ${s.rest}`), c.text].join(' ').split(' ').length;
      expect(words, c.title).toBeLessThanOrEqual(c.steps ? 60 : 45); // the circle also says what Grace can't do
    }
    expect(QUESTIONS.filter((q) => q.film).map((q) => q.film)).toEqual(Object.keys(FILMS));
    for (const q of QUESTIONS) if (q.film) expect(FILMS[q.film].title).toBe(q.ask);
  });
});
