import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FeesPage } from './FeesPage';

const html = renderToStaticMarkup(<FeesPage />);
/** What a visitor reads; the picture of the first sentence is left out, like for a screen reader. */
const words = html
  .replace(/<div class="fees__hundred".*?<\/div>/s, '')
  .replace(/<[^>]+>/g, ' ')
  .replaceAll('&#x27;', "'")
  .replace(/\s+/g, ' ')
  .replace(/ ([.,:])/g, '$1');

describe('What We take', () => {
  it.each([
    'Of every $100, $47.50 goes to the artist, $47.50 to the keeper of the space, and $5 to Us.',
    'Nothing is added on top for Us.',
    'Your work sells for $100. You receive: $47.50 In a space someone else keeps and the keeper $47.50 $95 In a space You keep Yourself not open yet',
    'Paid in SOL, straight to Your wallet, in the same moment as the sale.',
    'Today We keep all open spaces.',
    'Your work in a space We keep $47.50 $52.50 Our item in a space someone else keeps – $52.50 Our item in a space We keep – $100',
    'Pieces for the Altar cost Grace or Embers. Nobody receives SOL for them: not the maker, not the keeper, and not We.',
    'Memorials Only Our own candle and incense are sold there.', // "not open yet" comes only after the chain has said so
    'Of a $1 candle, the keeper receives 47.5 cents and We receive 52.5 cents.',
    "The keeper's part waits 3 days after each sale, and in any case until the memorial is 7 days old.",
    "Whoever gives one receives a keepsake NFT for their own Altar. It stays in their wallet: it can't be sold or passed on.",
    'Every sale is final. There is one exception: if We close a memorial, its buyers can take back the money that is still waiting.',
  ])('says: %s', (sentence) => expect(words).toContain(sentence));

  it('has one main heading and a table that reads well without seeing it', () => {
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html.match(/<th scope="row"/g)).toHaveLength(3);
    expect(html.match(/<th scope="col"/g)).toHaveLength(3);
  });
});
