import { useEffect, useRef, useState } from 'react';
import { STYLES } from '../scene/styles';
import type { StyleId } from '../scene/types';
import { canPlayLoops, loopUri, previewUri, type SpaceKindName } from '../lib/spaceLook';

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
 */
export function SpacePreview({ kind, styleId, label }: { kind: SpaceKindName; styleId: StyleId; label?: string }) {
  const style = STYLES[styleId];
  const box = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const card = box.current?.closest('article') ?? box.current;
    if (!card || !loopsAllowed()) return undefined;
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
  }, []);

  return (
    <div className="space-preview" ref={box}>
      <img
        src={previewUri(kind, styleId)}
        alt={`${KIND_LABEL[kind]} in the ${style.name} style`}
        width={640}
        height={360}
        loading="lazy"
        decoding="async"
      />
      {hovered && (
        <video
          className={`space-preview__loop${playing ? ' is-playing' : ''}`}
          src={loopUri(kind, styleId)}
          muted
          loop
          autoPlay
          playsInline
          preload="auto"
          aria-hidden="true"
          onPlaying={() => setPlaying(true)}
        />
      )}
      <span className={`space-preview__kind space-preview__kind--${kind}`}>{label ?? KIND_LABEL[kind]}</span>
      <span className="space-preview__style">
        {style.code} · {style.name}
      </span>
    </div>
  );
}
