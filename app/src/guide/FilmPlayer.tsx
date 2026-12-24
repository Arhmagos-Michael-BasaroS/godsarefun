import { useEffect, useMemo, useRef, useState } from 'react';
import { FilmFrame, clock, filmSeconds, sceneAt, sceneStart, type Film } from './film';

const calmNow = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** True while the element is on the screen, so nothing is drawn that nobody sees. */
export function useOnScreen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') return undefined;
    const watch = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { threshold: 0.35 });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, seen] as const;
}

/** Calls `step` with the seconds since the last picture, while `on`. A tab that slept doesn't jump ahead. */
function useClock(on: boolean, step: (seconds: number) => void) {
  const latest = useRef(step);
  useEffect(() => {
    latest.current = step;
  });
  useEffect(() => {
    if (!on) return undefined;
    let before = performance.now();
    let id = requestAnimationFrame(function tick(now) {
      latest.current(Math.min(0.1, (now - before) / 1000));
      before = now;
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [on]);
}

/** One scene, over and over, while it's on the screen. For people who want less motion: its finished picture. */
export function SceneLoop({ film, scene }: { film: Film; scene: number }) {
  const [ref, seen] = useOnScreen<HTMLDivElement>();
  const [calm] = useState(calmNow);
  const { seconds } = film.scenes[scene];
  const start = sceneStart(film, scene);
  const [t, setT] = useState(seconds * 0.45); // begins where there is something to see
  useClock(seen && !calm, (s) => setT((x) => (x + s) % seconds));
  return (
    <div className="film__loop" ref={ref}>
      <FilmFrame film={film} time={start + (calm ? seconds * 0.8 : t)} />
    </div>
  );
}

/** A film with its sentences beside it. The sentence that is spoken lights up, and each one can be chosen. */
export function FilmPlayer({ film, autoPlay = false }: { film: Film; autoPlay?: boolean }) {
  const total = useMemo(() => filmSeconds(film), [film]);
  const [calm] = useState(calmNow);
  const [time, setTime] = useState<number | null>(autoPlay ? 0 : null);
  const [playing, setPlaying] = useState(autoPlay);
  const [ref, seen] = useOnScreen<HTMLDivElement>();
  const at = time ?? 0;
  const { index } = sceneAt(film, at);
  const over = at >= total;

  useClock(playing && seen && !over, (s) => setTime((x) => Math.min(total, (x ?? 0) + s)));
  useEffect(() => {
    if (over) setPlaying(false);
  }, [over]);

  const toggle = () => {
    if (over) setTime(0);
    else if (time === null) setTime(0);
    setPlaying(over || !playing);
  };
  const jump = (i: number) => {
    // A moment into the scene, or its first picture would still be empty for somebody who has paused.
    setTime(sceneStart(film, i) + (playing ? 0 : film.scenes[i].seconds * 0.8));
  };
  // Less motion: the finished picture of each scene, changing with its sentence.
  const shown = time === null ? film.poster : calm ? sceneStart(film, index) + film.scenes[index].seconds * 0.8 : at;

  return (
    <div className="film" ref={ref} data-playing={playing ? '' : undefined} data-begun={time === null ? undefined : ''}>
      <div className="film__picture">
        <FilmFrame film={film} time={shown} />
        <button type="button" className="film__play" onClick={toggle} aria-label={`${playing ? 'Pause' : over ? 'Play again' : 'Play'}: ${film.title}`}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {playing ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 5l11 7-11 7z" />}
          </svg>
        </button>
        <span className="film__clock">{time === null ? clock(total) : `${clock(at)} / ${clock(total)}`}</span>
      </div>
      <ol className="film__steps">
        {film.scenes.map((scene, i) => {
          const start = sceneStart(film, i);
          const part = time === null ? 0 : Math.min(1, Math.max(0, (at - start) / scene.seconds));
          return (
            <li key={scene.say}>
              <button type="button" onClick={() => jump(i)} aria-current={time !== null && i === index ? 'step' : undefined}>
                <i style={{ transform: `scaleX(${part})` }} aria-hidden="true" />
                <span>{scene.say}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
