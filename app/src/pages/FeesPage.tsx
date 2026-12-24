import { useMemorialsOpen } from '../lib/memorialsOpen';
import { EACH_PERCENT, MEMORIAL_FIRST_DAYS, MEMORIAL_WAIT_DAYS, US_PERCENT, ofHundred } from '../lib/shares';

const EACH = ofHundred(EACH_PERCENT);
const US = ofHundred(US_PERCENT);
const BOTH = ofHundred(2 * EACH_PERCENT);
const EACH_AND_US = ofHundred(EACH_PERCENT + US_PERCENT);

/** "What We take" (/fees): the words are Mnemosyne's (v2, 23 Dec 2026), every number comes from lib/shares.ts. */
export function FeesPage() {
  const memorialsOpen = useMemorialsOpen();
  return (
    <div className="page-container fees">
      <section className="hero-panel">
        <h1 className="hero-panel__title">What We take</h1>
        <p className="fees__rule">
          Of every $100, {EACH} goes to the artist, {EACH} to the keeper of the space, and {US} to Us.
        </p>
        {/* The same sentence as a picture. */}
        <div className="fees__hundred" aria-hidden="true">
          <span className="fees__part fees__part--artist" style={{ flexGrow: EACH_PERCENT }}>
            <b>{EACH}</b> the artist
          </span>
          <span className="fees__part fees__part--keeper" style={{ flexGrow: EACH_PERCENT }}>
            <b>{EACH}</b> the keeper
          </span>
          <span className="fees__part fees__part--us" style={{ flexGrow: US_PERCENT }} />
          <span className="fees__us">
            <b>{US}</b> We
          </span>
        </div>
        <p className="fees__more">It&apos;s the same in every Temple, Shrine and memorial. Nothing is added on top for Us.</p>
      </section>

      <section className="hero-panel fees__block">
        <h2>Your work sells for $100. You receive:</h2>
        <div className="fees__cards">
          <div className="fees__card">
            <p className="fees__amount">{EACH}</p>
            <p className="fees__where">In a space someone else keeps</p>
            <p className="fees__aside">and the keeper {EACH}</p>
          </div>
          <div className="fees__card fees__card--later">
            <p className="fees__amount">{BOTH}</p>
            <p className="fees__where">In a space You keep Yourself</p>
            <p className="fees__aside">
              <span className="pill">not open yet</span>
            </p>
          </div>
        </div>
        <p>
          <strong>Paid in SOL, straight to Your wallet, in the same moment as the sale.</strong> The program on Solana splits every
          sale by itself.
        </p>
        <p>
          <strong>A keeper</strong> looks after a space and brings its visitors. <strong>Today We keep all open spaces.</strong>
        </p>
      </section>

      <section className="hero-panel fees__block">
        <h2>When We are the artist or the keeper</h2>
        <p>We make items too, and We keep spaces. Then that part also comes to Us:</p>
        <table className="fees__table">
          <thead>
            <tr>
              <th scope="col">Of every $100</th>
              <th scope="col">The artist</th>
              <th scope="col">We</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Your work in a space We keep</th>
              <td>{EACH}</td>
              <td>
                <strong>{EACH_AND_US}</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">Our item in a space someone else keeps</th>
              <td>–</td>
              <td>
                <strong>{EACH_AND_US}</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">Our item in a space We keep</th>
              <td>–</td>
              <td>
                <strong>{ofHundred(100)}</strong>
              </td>
            </tr>
          </tbody>
        </table>
        <p>
          Pieces for the Altar cost Grace or Embers. Nobody receives SOL for them: not the maker, not the keeper, and not We.
        </p>
      </section>

      <section className="hero-panel fees__block">
        <h2>
          Memorials {memorialsOpen === false && <span className="pill">not open yet</span>}
        </h2>
        <p>
          Only Our own candle and incense are sold there.{' '}
          <strong>Whoever gives one receives a keepsake NFT for their own Altar.</strong> It stays in their wallet: it can&apos;t be
          sold or passed on.
        </p>
        <p>
          Of a $1 candle, the keeper receives <strong>{EACH_PERCENT} cents</strong> and We receive {EACH_PERCENT + US_PERCENT} cents.
          In a memorial We keep, the whole dollar comes to Us.
        </p>
        <p>
          The keeper&apos;s part waits {MEMORIAL_WAIT_DAYS} days after each sale, and in any case until the memorial is{' '}
          {MEMORIAL_FIRST_DAYS} days old. Then We release it, and the keeper can collect it.
        </p>
      </section>

      <section className="hero-panel fees__block">
        <h2>For buyers</h2>
        <ul>
          <li>You pay the amount shown, plus the Solana network&apos;s own cost.</li>
          <li>
            <strong>Every sale is final.</strong> There is one exception: if We close a memorial, its buyers can take back the money
            that is still waiting. The keepsake is burned then, and the network&apos;s cost can&apos;t be returned.
          </li>
          <li>Right now everything runs on Solana devnet, with test SOL that has no value.</li>
        </ul>
      </section>
    </div>
  );
}
