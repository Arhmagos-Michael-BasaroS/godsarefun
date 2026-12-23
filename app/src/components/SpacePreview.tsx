import { useEffect, useRef, useState } from 'react';
import { STYLES } from '../scene/styles';
import type { StyleId } from '../scene/types';
import { canPlayLoops, hashOf, loopUri, ownLoopUri, ownPictureUri, previewUri, type SpaceKindName } from '../lib/spaceLook';

const KIND_LABEL: Record<SpaceKindName, string> = { temple: 'Temple', shrine: 'Shrine', altar: 'Altar' };

const loopsAllowed = () =>
  typeof window !== 'undefined' &&
  canPlayLoops({
    matchMedia: window.matchMedia?.bind(window),
    saveData: (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
  });

/**
 * The picture at the top of a card: the space in its own style, with its kind and style on it.
 * While a mouse rests on the card, a short loop of the same space plays over the still (computers only).
 * A space with a statue of its own (a Moment's `picture`, or an open space by its `spaceId`) shows its own photograph and
 * its own loop. A memorial stays still: it is a quiet place.
 */
export function SpacePreview({
  kind,
  styleId,
  label,
  picture,
  spaceId,
}: {
  kind: SpaceKindName;
  styleId: StyleId;
  label?: string;
  picture?: { uri: string; alt: string; tone: 'moment' | 'memorial' };
  spaceId?: string;
}) {
  const style = STYLES[styleId];
  const own = picture?.uri ?? ownPictureUri(spaceId);
  const still = picture?.tone === 'memorial';
  const box = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const card = box.current?.closest('article') ?? box.current;
    if (!card || still || !loopsAllowed()) return undefined;
    const on = () => setHovered(true);
    const off = () => {
      setHovered(false);
      setPlaying(false);
    };
    card.addEventListener('mouseenter', on);
    card.addEventListener('mouseleave', off);
    return () => {
      card.removeEventListener('mouseenter', on);
      card.removeEventListener('mouseleave', off);
    };
  }, [still]);

  // The lights around the card (styles/effects.css): each has its own colours, and they run only while it is on the screen.
  const name = spaceId ?? picture?.uri ?? styleId;
  useEffect(() => {
    const card = box.current?.closest<HTMLElement>('.space-card, .shrine-card');
    if (!card || still) return undefined;
    card.dataset.led = String(hashOf(name) % 6);
    const watch = new IntersectionObserver(([seen]) => {
      if (seen.isIntersecting) card.dataset.lit = '';
      else delete card.dataset.lit;
    }, { rootMargin: '80px' });
    watch.observe(card);
    return () => watch.disconnect();
  }, [name, still]);

  return (
    <div className="space-preview" ref={box}>
      <img
        src={own ?? previewUri(kind, styleId)}
        alt={picture?.alt ?? `${KIND_LABEL[kind]} in the ${style.name} style`}
        width={640}
        height={360}
        loading="lazy"
        decoding="async"
      />
      {hovered && (
        <video
          className={`space-preview__loop${playing ? ' is-playing' : ''}`}
          src={own ? ownLoopUri(own) : loopUri(kind, styleId)}
          muted
          loop
          autoPlay
          playsInline
          preload="auto"
          aria-hidden="true"
          onPlaying={() => setPlaying(true)}
        />
      )}
      <span className={`space-preview__kind space-preview__kind--${picture?.tone ?? kind}`}>{label ?? KIND_LABEL[kind]}</span>
      <span className="space-preview__style">
        {style.code} · {style.name}
      </span>
    </div>
  );
}
