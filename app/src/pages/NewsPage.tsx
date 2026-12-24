import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ItemPicture } from '../components/ItemPicture';
import { buildStaticShopCatalog } from '../lib/magicShop';
import { usePageTitle } from '../lib/usePageTitle';
import { DID, NEWS, NOTICES, OPENED, REASON, STANDS, dayName, noticeTitle, type Notice } from '../news/entries';

const MAIL = 'metaverse@michaelism.org';
const Mail = () => <a href={`mailto:${MAIL}`}>{MAIL}</a>;

/** News, notices for artists, and a way to tell Us something (/news). The entries stand in news/entries.ts. */
export function NewsPage({ notices = NOTICES }: { notices?: readonly Notice[] }) {
  const works = useMemo(() => new Map(buildStaticShopCatalog().map((i) => [i.id, i])), []);
  usePageTitle('News');
  const older = NEWS.findIndex((d) => d.day < OPENED);

  return (
    <div className={`page-container news${notices.length ? ' news--notice' : ''}`}>
      <header className="news__head">
        <h1>News</h1>
        <p>What We changed on godsare.fun, day by day. This is a test on Solana devnet: test SOL has no value.</p>
        <nav className="news__jump" aria-label="On this page">
          <a href="#news-new">What&apos;s new</a>
          <a href="#news-notices">Notices for artists</a>
          <a href="#news-tell">Tell Us</a>
        </nav>
      </header>

      <section className="news__days" aria-labelledby="news-new">
        <h2 id="news-new">What&apos;s new</h2>
        {NEWS.map((d, i) => (
          <div key={`${d.day}-${i}`}>
            {i === older && (
              <p className="news__record">We opened this page on {dayName(OPENED, 'year')}. We wrote the days before that afterwards, from Our record.</p>
            )}
            <article className={`news-day${d.quiet ? ' news-day--quiet' : ''}`}>
              <h3 className="news-day__date">
                <time dateTime={d.day}>{dayName(d.day)}</time>
                {d.liveSince && <span>Live since {dayName(d.liveSince)}</span>}
              </h3>
              <div className="news-day__body">
                <ul>
                  {d.lines.map((l) => (
                    <li key={l.say}>
                      {l.sort && <span className={`news-sort news-sort--${l.sort.toLowerCase()}`}>{l.sort}</span>}
                      <p>
                        {l.head && <strong>{l.head} </strong>}
                        {l.say}
                        {l.link && (
                          <>
                            {' '}
                            <Link to={l.link.to}>{l.link.label}</Link>
                          </>
                        )}
                      </p>
                    </li>
                  ))}
                </ul>
                {d.works && (
                  <div className="news-day__works">
                    {d.works.map((id) => {
                      const item = works.get(id);
                      return (
                        item && (
                          <Link key={id} to={`/shop?item=${id}`} aria-label={`${item.title}, in the shop`} title={item.title}>
                            <ItemPicture item={item} />
                          </Link>
                        )
                      );
                    })}
                  </div>
                )}
              </div>
            </article>
          </div>
        ))}
      </section>

      <div className="news__side">
        <section className="news-card news-card--notices" aria-labelledby="news-notices">
          <h2 id="news-notices">Notices for artists</h2>
          <p>
            We know artists only by their wallet, so We can&apos;t write to You. When We take a piece down, You will usually find the reason here. What people already hold stays
            in their wallets.
          </p>
          {notices.length === 0 ? (
            <p className="news-card__none">There is no notice at the moment.</p>
          ) : (
            notices.map((n) => (
              <article key={`${n.day}-${n.space}-${n.number}`} className="news-notice">
                <h3>
                  {dayName(n.day, 'short')} · {n.space} · {noticeTitle(n)}
                </h3>
                <p>
                  {DID[n.did]} {REASON[n.reason]} {STANDS[n.stands]} Is it Yours? Write to <Mail />. We first check that it&apos;s really You. Then We tell You
                  what We know and what You can do.
                </p>
              </article>
            ))
          )}
          <p className="news-card__care">We never ask for Your seed phrase or for a payment.</p>
        </section>

        <section className="news-card news-card--tell" aria-labelledby="news-tell">
          <h2 id="news-tell">Tell Us</h2>
          <h3>Something doesn&apos;t work, or You have an idea?</h3>
          <p>
            Write to <Mail />. A person reads it.
          </p>
          <h3>Is something here that shouldn&apos;t be?</h3>
          <p>
            Write to <Mail />: the link, what is wrong, and Your name. A person reads it. We take down what breaks the law or Our rules, and We tell You what We decided.
          </p>
        </section>
      </div>
    </div>
  );
}
