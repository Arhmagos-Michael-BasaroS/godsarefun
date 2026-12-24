import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { Notice } from '../news/entries';
import { NewsPage } from './NewsPage';

const text = (notices?: readonly Notice[]) =>
  renderToStaticMarkup(<MemoryRouter><NewsPage notices={notices} /></MemoryRouter>).replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').replace(/ ([.:])/g, '$1');

describe('the news page', () => {
  it('says openly that the older days were written afterwards, and that there is no notice', () => {
    const page = text([]);
    expect(page).toContain('We wrote the days before that afterwards, from Our record.');
    expect(page).toContain('There is no notice at the moment.');
    expect(page).toContain('Live since Wednesday, 23 December');
  });
  it('tells an artist everything in one paragraph', () => {
    const page = text([{ day: '2026-12-24', space: 'Temple of Light', title: 'Amber Lantern', number: 12, kind: 'altar', did: 'shelf', reason: 'work', stands: 'open' }]);
    expect(page).toContain('24 December · Temple of Light · "Amber Lantern", number 12');
    expect(page).toContain(
      "We took it off the shelf. Somebody told Us that it is their work. We haven't decided yet. Is it Yours? Write to metaverse@michaelism.org. We first check that it's really You. Then We tell You what We know and what You can do.",
    );
    expect(page).not.toContain('There is no notice at the moment.');
  });
});
