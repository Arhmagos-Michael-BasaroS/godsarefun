import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { DevnetWalletModal } from '../components/DevnetWalletModal';
import { useMemorialsOpen } from '../lib/memorialsOpen';
import { FilmPlayer, SceneLoop } from '../guide/FilmPlayer';
import { CIRCLE } from '../guide/circle';
import { ARENA, FILMS } from '../guide/films';
import { clock, filmSeconds } from '../guide/film';
import { CHAPTERS, GRACE_NOTE, GUIDE_TOP, LATER, MEMORIAL_OFFERINGS, QUESTIONS, TODAY, type FilmId } from '../guide/words';

const PICTURES = { ...FILMS, arena: ARENA, circle: CIRCLE };
const PARTS = [...CHAPTERS.map((c) => ({ id: c.id, title: c.title })), { id: 'today', title: 'Today and later' }, { id: 'questions', title: 'Questions' }];

/** The part a reader is at: the last one whose top has passed the upper third of the window. */
function useReadingPlace(): string {
  const [place, setPlace] = useState(PARTS[0].id);
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const passed = PARTS.filter(({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < window.innerHeight * 0.38);
      setPlace(atEnd ? PARTS[PARTS.length - 1].id : (passed.at(-1)?.id ?? PARTS[0].id));
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(look);
    };
    look();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);
  return place;
}

/** The Guide (/guide): what the site is, chapter by chapter, with small moving pictures, and five short films as answers. */
export function GuidePage() {
  const { hash } = useLocation();
  const place = useReadingPlace();
  const memorialsOpen = useMemorialsOpen();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  /** The film somebody has just asked for, counted so that the same one can be asked for twice. */
  const [asked, setAsked] = useState<{ film: FilmId; turn: number } | null>(null);
  const answers = useRef<HTMLDivElement>(null);
  const [walletHelp, setWalletHelp] = useState(false);
  // The header hides this button on most laptops, and a newcomer needs it first.
  const faucet = (
    <button type="button" className="btn btn--ghost" onClick={() => setWalletHelp(true)}>
      Devnet guide &amp; faucet
    </button>
  );

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  const toggle = (ask: string, on: boolean) =>
    setOpen((before) => {
      const next = new Set(before);
      if (on) next.add(ask);
      else next.delete(ask);
      return next;
    });

  const watch = (film: FilmId) => {
    toggle(QUESTIONS.find((q) => q.film === film)!.ask, true);
    setAsked((before) => ({ film, turn: (before?.turn ?? 0) + 1 }));
  };
  useEffect(() => {
    if (!asked) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    answers.current?.querySelector(`[data-film="${asked.film}"]`)?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  }, [asked]);

  return (
    <div className="page-container guide">
      <section className="hero-panel guide__top">
        <h1 className="hero-panel__title">Guide</h1>
        <p className="guide__sentence">{GUIDE_TOP}</p>
        <div className="guide__buttons">
          <Link to="/?tour=home" className="btn btn--primary">
            Show me around
          </Link>
          <Link to="/shop?tour=sell" className="btn btn--secondary">
            Show me how to sell
          </Link>
          <button type="button" className="btn btn--secondary" onClick={() => watch('what')}>
            Watch the first film
          </button>
          {faucet}
        </div>
      </section>

      <div className="guide__body">
        <nav className="guide__list" aria-label="Chapters">
          <ol>
            {PARTS.map(({ id, title }) => (
              <li key={id}>
                <a href={`#${id}`} aria-current={place === id ? 'true' : undefined}>
                  {title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="guide__chapters">
          {CHAPTERS.map((c) => (
            <section key={c.id} id={c.id} className="guide__chapter" data-here={place === c.id ? '' : undefined} aria-labelledby={`${c.id}-title`}>
              <div className="guide__text">
                <h2 id={`${c.id}-title`}>{c.title}</h2>
                {c.steps && (
                  <ol className="guide__steps">
                    {c.steps.map((s) => (
                      <li key={s.do}>
                        <strong>{s.do}</strong> {s.rest} <span className={s.today ? 'pill pill--positive' : 'pill'}>{s.today ? 'works today' : 'planned'}</span>
                      </li>
                    ))}
                  </ol>
                )}
                <p>{c.text}</p>
                <div className="guide__links">
                  {c.go && (
                    <Link to={c.go.to} className="btn btn--ghost btn--sm">
                      {c.go.label}
                    </Link>
                  )}
                  {c.id === 'make' && (
                    <Link to="/shop?tour=sell" className="btn btn--ghost btn--sm">
                      Show me the form
                    </Link>
                  )}
                  {c.watch && (
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => watch(c.watch!)}>
                      Watch the film, {clock(filmSeconds(FILMS[c.watch]))}
                    </button>
                  )}
                </div>
              </div>
              <SceneLoop film={PICTURES[c.picture.film]} scene={c.picture.scene} />
            </section>
          ))}

          <section id="today" className="guide__chapter guide__chapter--wide" data-here={place === 'today' ? '' : undefined}>
            <div className="guide__now">
              <div>
                <h2>Works today, on devnet</h2>
                <ul className="guide__done">
                  {[...TODAY, ...(memorialsOpen ? [MEMORIAL_OFFERINGS] : [])].map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h2>Comes later</h2>
                <ul className="guide__later">
                  {[...LATER, ...(memorialsOpen === false ? [MEMORIAL_OFFERINGS] : [])].map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                <p className="quiet-hint">{GRACE_NOTE}</p>
              </div>
            </div>
          </section>

          <section id="questions" className="guide__questions" aria-labelledby="questions-title">
            <h2 id="questions-title">Questions</h2>
            <div ref={answers}>
              {QUESTIONS.map((q) => {
                const isOpen = open.has(q.ask);
                const film = q.film && FILMS[q.film];
                return (
                  <details key={q.ask} data-film={q.film} open={isOpen} onToggle={(e) => toggle(q.ask, e.currentTarget.open)}>
                    <summary>
                      <span>{q.ask}</span>
                      {film && <small>Film, {clock(filmSeconds(film))}</small>}
                    </summary>
                    <p>{q.answer}</p>
                    {q.film === 'offering' && <div className="guide__links">{faucet}</div>}
                    {film && isOpen && <FilmPlayer key={asked?.film === q.film ? asked!.turn : 0} film={film} autoPlay={asked?.film === q.film} />}
                  </details>
                );
              })}
            </div>
          </section>
        </div>
      </div>
      <DevnetWalletModal open={walletHelp} onClose={() => setWalletHelp(false)} />
    </div>
  );
}
