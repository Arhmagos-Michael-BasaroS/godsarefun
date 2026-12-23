import { useCallback, useEffect, useRef, useState } from 'react';
import { COSMETIC_CATALOG, getCosmeticItem, type PropSlotId } from '../scene/cosmetics';
import type { HoveredAssetInfo, InspectInfo } from '../scene/engine';

const KIND_CHIP: Record<InspectInfo['kind'], string> = { card: 'NFT card', offering: 'Offering', decor: 'Decor' };

/** What the pointer rests on, from the scene's hover report. */
function hoverKind(h: HoveredAssetInfo): InspectInfo['kind'] {
  if (h.owner === 'Click prop to customize') return 'decor';
  return h.tier.startsWith('+') ? 'offering' : 'card';
}

/** The state behind the inspector, shared by every space page. */
export function useSceneInspector(
  setLook: (change: { decor?: Partial<Record<PropSlotId, string>> }) => void,
  decor: Partial<Record<PropSlotId, string>> | undefined,
) {
  const [hover, setHover] = useState<HoveredAssetInfo | null>(null);
  const [info, setInfo] = useState<InspectInfo | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const showToast = useCallback((m: string, ms = 2600) => {
    setToast(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const tryDecor = useCallback(
    (slot: PropSlotId, id: string | null) => {
      const next = { ...(decor ?? {}) };
      if (id === null) delete next[slot];
      else next[slot] = id;
      setLook({ decor: next });
    },
    [decor, setLook],
  );
  const close = useCallback(() => setInfo(null), []);
  return { hover, setHover, info, setInfo, toast, showToast, tryDecor, close };
}

/** A small label that follows the pointer over the scene. */
export function SceneHoverLabel({ hover }: { hover: HoveredAssetInfo | null }) {
  if (!hover) return null;
  const kind = hoverKind(hover);
  return (
    <div className="scene-hover" style={{ left: hover.x + 16, top: hover.y + 16 }} aria-hidden="true">
      <span className={`scene-hover__chip scene-hover__chip--${kind}`}>{KIND_CHIP[kind]}</span>
      <strong>{hover.title}</strong>
      <span className="scene-hover__group">{hover.collection}</span>
      <span className="scene-hover__hint">Click to see what it is</span>
    </div>
  );
}

interface InspectorProps {
  info: InspectInfo | null;
  onClose: () => void;
  /** "Shrine", "Temple" or "Altar". */
  spaceWord: string;
  /** What the shop asks for an item of this name, e.g. "$1.00"; undefined if it isn't sold here. */
  costOf?: (title: string) => string | undefined;
  onOpenShop?: () => void;
  /** The decor this visitor sees now, and how to try another (only on their screen). */
  decorNow?: Partial<Record<PropSlotId, string>> & Record<string, string | undefined>;
  onTryDecor?: (slot: PropSlotId, id: string | null) => void;
}

/** The card that opens on a click in the scene: what the thing is, whether it is real, what it costs, what You can do. */
export function SpaceInspector({ info, onClose, spaceWord, costOf, onOpenShop, decorNow, onTryDecor }: InspectorProps) {
  useEffect(() => {
    if (!info) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [info, onClose]);
  if (!info) return null;

  const cost = info.kind !== 'decor' && !info.showcase ? costOf?.(info.title) : undefined;
  const slot = info.slot;
  const currentId = slot ? (decorNow?.[slot] ?? info.id) : undefined;

  return (
    <aside className="space-inspector" role="dialog" aria-label={`About ${info.title}`}>
      <div className="space-inspector__head">
        <span className={`scene-hover__chip scene-hover__chip--${info.kind}`}>{KIND_CHIP[info.kind]}</span>
        <button type="button" className="space-inspector__close" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <h3 className="space-inspector__title">{info.title}</h3>
      <p className="space-inspector__group">{info.group}</p>

      {info.kind !== 'decor' &&
        (info.showcase ? (
          <p className="space-inspector__status space-inspector__status--showcase">
            <strong>Showcase.</strong> An example of what can stand here: nobody owns it, and it isn&apos;t for sale.
          </p>
        ) : (
          <p className="space-inspector__status space-inspector__status--real">
            <strong>A Core NFT on Solana devnet</strong>
            {info.owner ? `, given by ${info.owner}` : ''}.
            {cost && (
              <>
                {' '}
                In this {spaceWord}&apos;s shop: <strong>{cost}</strong> in test SOL.
              </>
            )}
          </p>
        ))}

      {info.kind === 'decor' && slot && (
        <p className={`space-inspector__status space-inspector__status--${info.decorTier === 'free' ? 'free' : 'nft'}`}>
          {info.decorTier === 'free' ? (
            <>
              <strong>Free decor.</strong> Every {spaceWord} can use it.
            </>
          ) : (
            <>
              <strong>Collectible NFT</strong> ({info.badge}). Its owner can place it in a {spaceWord}; You can try it here on
              Your screen.
            </>
          )}
        </p>
      )}

      {info.lore && <p className="space-inspector__lore">{info.lore}</p>}

      {info.kind !== 'decor' && onOpenShop && (
        <button type="button" className="btn btn--primary btn--sm space-inspector__action" onClick={onOpenShop}>
          {info.showcase ? `Make a real offering in the shop` : `Open the ${spaceWord}'s shop`}
        </button>
      )}

      {slot && onTryDecor && (
        <div className="space-inspector__decor">
          <p className="space-inspector__decor-head">Replace it (only on Your screen)</p>
          <div className="space-inspector__options">
            {COSMETIC_CATALOG[slot].map((item) => (
              <button
                key={item.id}
                type="button"
                className={`space-inspector__option${item.id === currentId ? ' is-on' : ''}`}
                aria-pressed={item.id === currentId}
                onClick={() => onTryDecor(slot, item.id)}
                title={item.summary}
              >
                <span className="space-inspector__swatch" style={{ background: item.swatch }} aria-hidden="true" />
                <span className="space-inspector__option-name">{item.name}</span>
                <span className={`space-inspector__badge${item.tier === 'free' ? '' : ' is-nft'}`}>
                  {item.tier === 'free' ? 'Free' : 'NFT'}
                </span>
              </button>
            ))}
          </div>
          {decorNow?.[slot] && (
            <button type="button" className="space-inspector__reset" onClick={() => onTryDecor(slot, null)}>
              Back to this {spaceWord}&apos;s own ({getCosmeticItem(slot, info.id).name})
            </button>
          )}
        </div>
      )}
    </aside>
  );
}

/** A short message from the scene (e.g. after a click on the central icon). */
export function SceneToast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="scene-toast" role="status">
      {message}
    </div>
  );
}
