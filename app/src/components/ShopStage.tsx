import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { loadCardItem, loadModelItem, type StudioItem } from '../scene/shopStudio';
import { loadPlateItem } from '../scene/talismanPlate';
import { ShopStageEngine } from '../scene/shopStageEngine';
import type { ShopItem } from '../lib/magicShop';
import { PALETTE_CHANGED, sceneColour } from '../lib/palettes';
import { ItemPicture } from './ItemPicture';

const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** How to build an item for the stage; `null` when it has neither a model nor a picture. */
function loaderFor(item: ShopItem): (() => Promise<StudioItem>) | null {
  const { glbUri, plateUri, card } = item;
  if (glbUri) return () => loadModelItem(glbUri);
  if (plateUri) return () => loadPlateItem(plateUri);
  const imageUri = card?.imageUri;
  return card && imageUri ? () => loadCardItem({ ...card, imageUri }) : null;
}

/**
 * The middle of the Magic Shop: one item on a pedestal. Drag turns it, the wheel or a pinch zooms, and it goes on
 * turning by itself a few seconds later. Where 3D can't run, or an item has no 3D form, its flat picture stands here.
 */
export default function ShopStage({ item }: { item: ShopItem | null }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ShopStageEngine | null>(null);
  const [calm] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [turning, setTurning] = useState(!calm);
  const [backend, setBackend] = useState<'starting' | 'webgpu' | 'webgl2' | 'none'>('starting');
  /** The id of the item that stands on the pedestal, and of the last one that could not. */
  const [standing, setStanding] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /** The id of the item that stands there in its rich version. */
  const [rich, setRich] = useState<string | null>(null);

  useEffect(() => {
    const engine = new ShopStageEngine(hostRef.current!, calm);
    let gone = false;
    const tint = () => engine.tint(sceneColour('stone'));
    tint();
    window.addEventListener(PALETTE_CHANGED, tint);
    engine.start().then(
      (kind) => {
        if (gone) return;
        engineRef.current = engine;
        setBackend(kind);
      },
      (err: unknown) => {
        if (gone) return;
        console.warn('The shop stage runs without 3D:', err);
        setBackend('none');
      },
    );
    return () => {
      gone = true;
      window.removeEventListener(PALETTE_CHANGED, tint);
      engineRef.current = null;
      engine.close();
    };
  }, [calm]);

  // Keyed by what is shown, not by the object: a refresh of the listings must not restart the item on the stage.
  const shown = item ? `${item.id}|${item.glbUri ?? item.plateUri ?? item.card?.imageUri ?? ''}` : null;
  const itemRef = useRef(item);
  itemRef.current = item;
  useEffect(() => {
    const engine = engineRef.current;
    const next = itemRef.current;
    if (!engine || !next) return;
    const load = loaderFor(next);
    if (!load && next.picturePending) return; // its picture is on the way: this effect runs again when it arrives
    if (!load) {
      engine.clear();
      setStanding(null);
      setFailed(next.id);
      return;
    }
    engine.show(load).then(
      (done) => {
        if (!done) return;
        setStanding(next.id);
        setFailed(null);
        // The light model stands at once; the rich one (about 2 MB) takes its place when it is here.
        const { richUri } = next;
        if (!richUri || savesData()) return;
        engine.refine(() => loadModelItem(richUri)).then(
          (better) => better && setRich(next.id),
          (err: unknown) => console.warn(`"${next.title}" stays in its light version:`, err),
        );
      },
      (err: unknown) => {
        if (engineRef.current !== engine || itemRef.current?.id !== next.id) return;
        console.warn(`"${next.title}" has no 3D view:`, err);
        engine.clear();
        setStanding(null);
        setFailed(next.id);
      },
    );
  }, [shown, backend]);

  const flat = item !== null && (backend === 'none' || failed === item.id);
  const toggle = () => {
    engineRef.current?.setTurning(!turning);
    setTurning(!turning);
  };
  const onKey = (e: KeyboardEvent) => {
    const engine = engineRef.current;
    const step = { ArrowLeft: [-0.26, 0], ArrowRight: [0.26, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key];
    const zoom = { '+': 0.88, '=': 0.88, '-': 1.14 }[e.key];
    if (!engine || (!step && !zoom)) return;
    e.preventDefault();
    engine.nudge(step?.[0] ?? 0, step?.[1] ?? 0, zoom);
  };

  return (
    <div
      className="shop-view"
      data-backend={backend}
      data-standing={standing ?? ''}
      data-flat={flat ? 'yes' : undefined}
      data-rich={rich !== null && rich === standing ? 'yes' : undefined}
      aria-busy={item !== null && !flat && standing !== item.id}
    >
      <div
        ref={hostRef}
        className="shop-view__canvas"
        role="img"
        tabIndex={flat ? -1 : 0}
        aria-label={item ? `${item.title} in 3D. Arrow keys turn it, plus and minus zoom.` : 'The stage'}
        onKeyDown={onKey}
        hidden={flat}
      />
      {flat && (
        <div className="shop-view__flat">
          <ItemPicture item={item} alt={item.title} />
        </div>
      )}
      {!flat && standing !== null && (
        <div className="shop-view__bar">
          <span className="shop-view__hint" aria-hidden="true">
            Drag to turn · scroll to zoom
          </span>
          <button type="button" className="shop-view__toggle" onClick={toggle} aria-pressed={turning}>
            {turning ? 'Stop turning' : 'Turn by itself'}
          </button>
        </div>
      )}
    </div>
  );
}
