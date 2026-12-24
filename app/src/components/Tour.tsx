import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { TOURS, endTour, glideShare, isTourId, litBox, placeCard, startTour, stepTour, stripTop, useTour, type Box, type TourState } from '../lib/tours';

/** The thing with this mark, if a visitor can see it on this screen. */
const marked = (mark: string): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>(`[data-tour="${mark}"]`)].find((e) => e.getClientRects().length > 0) ?? null;
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const bringIntoView = (e: HTMLElement) => {
  const start = e.getBoundingClientRect().height > window.innerHeight * 0.45 || window.innerWidth < PHONE;
  e.scrollIntoView({ block: start ? 'start' : 'center', inline: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
};
/** Below this width the card is a strip across the screen. */
const PHONE = 640;
/** How long a stop may be looked for before the walk passes it: the shop has to load first. */
const PATIENCE_MS = 7000;

/**
 * A guided walk: the page grows dark, one thing stays lit, and a small card says what it is. It lives in the site's frame
 * and sleeps until `startTour` is called, or until somebody opens a link with `?tour=home` or `?tour=sell`.
 */
export function Tour() {
  const tour = useTour();
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const params = new URLSearchParams(search);
    const asked = params.get('tour');
    if (asked === null) return;
    params.delete('tour');
    navigate({ pathname, search: params.toString() }, { replace: true });
    if (isTourId(asked)) startTour(asked);
  }, [search, pathname, navigate]);
  return tour && <Walk tour={tour} />;
}

function Walk({ tour }: { tour: TourState }) {
  const stops = TOURS[tour.id];
  const stop = stops[tour.at];
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [thing, setThing] = useState<{ stop: typeof stop; el: HTMLElement } | null>(null);
  const el = thing?.stop === stop ? thing.el : null;
  const light = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const last = tour.at === stops.length - 1;

  // Whoever leaves the page with the browser's own buttons has left the walk, too.
  const sentTo = useRef<string | null>(null);
  useEffect(() => {
    if (sentTo.current === null || pathname === sentTo.current) return;
    if (pathname !== stop.path) endTour();
  }, [pathname, stop.path]);

  // Go there, open what has to be open, and look until the thing is on the page.
  useEffect(() => {
    if (window.location.pathname !== stop.path) navigate(stop.path);
    let pressed = false;
    const since = performance.now();
    const look = () => {
      if (window.location.pathname !== stop.path) return false;
      sentTo.current = stop.path;
      const inTheWay = stop.shut && marked(stop.shut);
      if (inTheWay) inTheWay.click();
      const found = inTheWay ? null : marked(stop.at);
      if (found) {
        bringIntoView(found);
        setThing({ stop, el: found });
        return true;
      }
      const door = !pressed && stop.open ? marked(stop.open) : null;
      if (door) {
        door.click();
        pressed = true;
      }
      if (performance.now() - since > (stop.path === '/shop' ? PATIENCE_MS : 1200)) {
        stepTour(tour.way);
        return true;
      }
      return false;
    };
    if (look()) return undefined;
    const timer = window.setInterval(() => look() && window.clearInterval(timer), 80);
    return () => window.clearInterval(timer);
  }, [stop, tour.way, navigate]);

  // The light and the card follow the thing on every frame: pages scroll, pictures arrive, windows change.
  useEffect(() => {
    if (!el) return undefined;
    const still = calm();
    let frame = 0;
    let scrolled = performance.now();
    let [lit, spot]: [Box | null, { x: number; y: number } | null] = [null, null];
    let last = performance.now();
    let share = 1;
    const near = (from: number, to: number) => (still || Math.abs(to - from) < 0.4 ? to : from + (to - from) * share);
    const follow = (now: number) => {
      frame = requestAnimationFrame(follow);
      share = glideShare(now - last);
      last = now;
      const [l, c] = [light.current, card.current];
      if (!l || !c) return;
      if (!el.isConnected) return setThing(null);
      const view = { width: window.innerWidth, height: window.innerHeight };
      const goal = litBox(el.getBoundingClientRect(), view);
      const size = { width: c.offsetWidth, height: c.offsetHeight };
      const to = view.width < PHONE ? { x: 12, y: stripTop(goal, size.height, view.height) } : placeCard(goal, size, view);
      // A page that is still loading grows under the walk and pushes the thing away: go after it.
      const { top, bottom } = el.getBoundingClientRect();
      if (top > view.height - 40 || bottom < 100) {
        if (performance.now() - scrolled > 700) {
          scrolled = performance.now();
          bringIntoView(el);
        }
      } else scrolled = performance.now();
      const old = l.dataset.box?.split(' ').map(Number); // where the light stood at the last stop: it glides from there
      lit ??= old ? { x: old[0], y: old[1], width: old[2], height: old[3] } : goal;
      lit = { x: near(lit.x, goal.x), y: near(lit.y, goal.y), width: near(lit.width, goal.width), height: near(lit.height, goal.height) };
      spot ??= to;
      spot = { x: near(spot.x, to.x), y: near(spot.y, to.y) };
      l.dataset.box = [lit.x, lit.y, lit.width, lit.height].join(' ');
      l.style.transform = `translate(${lit.x}px, ${lit.y}px)`;
      l.style.width = `${lit.width}px`;
      l.style.height = `${lit.height}px`;
      c.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
    };
    frame = requestAnimationFrame(follow);
    card.current?.focus({ preventScroll: true });
    // The dark page catches the mouse, so the walk itself rests on the lit card: its film plays.
    el.dispatchEvent(new MouseEvent('mouseenter'));
    return () => {
      cancelAnimationFrame(frame);
      el.dispatchEvent(new MouseEvent('mouseleave'));
    };
  }, [el]);

  // The keyboard belongs to the walk while it is on. At its end the focus goes back to where it was.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      const onButton = (e.target as HTMLElement).closest?.('.tour__card button');
      if (e.key === 'Escape') endTour();
      else if (e.key === 'ArrowRight' || (e.key === 'Enter' && !onButton)) stepTour(1);
      else if (e.key === 'ArrowLeft') stepTour(-1);
      else if (e.key === 'Tab') {
        const buttons = [...(card.current?.querySelectorAll<HTMLElement>('button') ?? [])];
        if (buttons.length === 0) return e.preventDefault();
        const next = buttons.indexOf(document.activeElement as HTMLElement) + (e.shiftKey ? -1 : 1);
        buttons[(next + buttons.length) % buttons.length].focus();
      } else return; // Enter and the space bar on a button stay the button's own
      e.preventDefault();
      e.stopPropagation(); // the form under the walk closes on Escape, too
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div className="tour" data-looking={el ? undefined : ''}>
      <div ref={light} className="tour__light" aria-hidden="true" />
      {el && (
        <div
          key={tour.at}
          ref={card}
          className="tour__card"
          role="dialog"
          aria-modal="true"
          aria-label={`Stop ${tour.at + 1} of ${stops.length}`}
          aria-describedby="tour-says"
          tabIndex={-1}
        >
          <p id="tour-says" className="tour__says">
            {(stop.touch && window.matchMedia('(hover: none)').matches && stop.touch) || stop.say}
          </p>
          <div className="tour__way" aria-hidden="true">
            {stops.map((s, i) => (
              <i key={s.at} className={i <= tour.at ? 'is-done' : undefined} style={{ '--i': i } as CSSProperties} />
            ))}
          </div>
          <div className="tour__buttons">
            <button type="button" className="btn btn--ghost btn--sm" onClick={endTour}>
              Close
            </button>
            <span />
            {tour.at > 0 && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => stepTour(-1)}>
                Back
              </button>
            )}
            <button type="button" className="btn btn--primary btn--sm" onClick={() => stepTour(1)}>
              {last ? 'Done' : 'Next'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
