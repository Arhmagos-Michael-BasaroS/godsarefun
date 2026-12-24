import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { daysInARow } from './streak';

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? sources(join(dir, f)) : /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [join(dir, f)] : []));

/** Freeze v1.17: nothing is bought for the Altar with SOL, and Grace is a number, not a coin. These sentences would be false. */
describe('What the site no longer says since the circle opened', () => {
  it.each([/Grace coin/, /own devnet coin/, /Nobody receives Grace/, /Keep on My Altar/i, /to keep or to gift/, /given or bought/, /\.embers\b/, /Vigil Embers/, /\bKept or (Offered|Gifted)/])(
    '%s',
    (gone) => expect(sources('src').filter((f) => gone.test(readFileSync(f, 'utf8')))).toEqual([])
  );
});

it('says a streak in days', () => {
  expect([0, 1, 7].map(daysInARow)).toEqual(['0 days in a row', '1 day in a row', '7 days in a row']);
});
