import {
  Fragment,
  Suspense,
  lazy,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useConnection } from '@solana/wallet-adapter-react';
import { AttributionBadge } from '../components/AttributionBadge';
import { DevnetWalletModal } from '../components/DevnetWalletModal';
import { ItemPicture } from '../components/ItemPicture';
import { ListingStudio } from '../components/ListingStudio';
import { ShopStageActions } from '../components/ShopStageActions';
import {
  SHOP_COST_CHOICES,
  buildStaticShopCatalog,
  fetchAllLiveListings,
  findShopItem,
  matchesShopFilter,
  shopCostLabel,
  type ShopItem,
} from '../lib/magicShop';
import { KEY_NOTE, buildKeyShelf } from '../lib/atalismanKeys';
import { orMissing } from '../lib/missingFile';
import { neighbourTile, type ArrowKey } from '../lib/shopGrid';
import { readShopView, saveShopView, type ShopView } from '../lib/shopView';
import { fetchGlbBufferCached } from '../scene/glbCache';
import { fetchSolUsdQuote, formatUsdToSol } from '../lib/workerApi';
import type { SolUsdQuote } from '../types/api';

/** The two sizes of the shop, each with a small drawing of itself. */
const VIEWS: ReadonlyArray<{ id: ShopView; label: string; title: string; icon: string }> = [
  { id: 'compact', label: 'Compact', title: 'Small and in the middle, all shelves at once', icon: 'M2 3.5h16v13H2zM7 6.5h6v7H7z' },
  { id: 'wide', label: 'Wide', title: 'Fills the window, one shelf at a time', icon: 'M2 3.5h16v13H2zM6 3.5v13M14 3.5v13' },
];

const LazyShopStage = lazy(orMissing(() => import('../components/ShopStage')));

type ShelfId = 'chain' | 'offering' | 'relic' | 'decor' | 'key';
const SHELVES: ReadonlyArray<{ id: ShelfId; label: string }> = [
  { id: 'chain', label: 'On-chain now' },
  { id: 'offering', label: 'Offerings' },
  { id: 'relic', label: 'Relics' },
  { id: 'key', label: 'aTalisman-M Keys' },
  { id: 'decor', label: 'Sanctuary Decor' },
];
const shelfOf = (item: ShopItem): ShelfId => (item.isLiveOnChain ? 'chain' : item.category);
/** What a tab says: shorter than the shelf's title. */
const TAB: Record<ShelfId, string> = { chain: 'On-chain', offering: 'Offerings', relic: 'Relics', decor: 'Decor', key: 'Keys' };
/** On a computer the shelves right of the stage share one place, one at a time. */
type RightShelf = 'relic' | 'key' | 'decor';
const RIGHT: readonly RightShelf[] = ['relic', 'key', 'decor'];
const isRight = (id: ShelfId): id is RightShelf => id === 'relic' || id === 'key' || id === 'decor';

/** How long the stage waits for the devnet listings before it shows a studio work instead. */
const PATIENCE_MS = 4000;

interface Hint {
  title: string;
  cost: string;
  x: number;
  y: number;
}

export function MagicShopPage() {
  const { connection } = useConnection();
  const [params, setParams] = useSearchParams();
  // The address is the truth, but the router writes it at low priority: the frame and the stage answer the click at once.
  const [asked, askNow] = useOptimistic(params.get('item'));

  const studio = useMemo(() => buildStaticShopCatalog(), []);
  const keys = useMemo(() => buildKeyShelf(), []);
  const [live, setLive] = useState<ShopItem[]>([]);
  const [liveState, setLiveState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [waited, setWaited] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [solUsd, setSolUsd] = useState<SolUsdQuote | null>(null);

  const [query, setQuery] = useState('');
  const [maxCents, setMaxCents] = useState<number | null>(null);
  const [pickedShelf, setPickedShelf] = useState<ShelfId | null>(null);
  const [lastRight, setLastRight] = useState<RightShelf>('relic');
  const [hint, setHint] = useState<Hint | null>(null);
  const [view, setView] = useState<ShopView>(() => readShopView());
  const [walletOpen, setWalletOpen] = useState(false);
  const [listingOpen, setListingOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let gone = false;
    fetchSolUsdQuote().then(
      (q) => !gone && setSolUsd(q),
      () => undefined, // without a rate the cost still shows in USD
    );
    const timer = window.setTimeout(() => setWaited(true), PATIENCE_MS);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, []);

  const refresh = useCallback(() => setRefreshNonce((n) => n + 1), []);
  useEffect(() => {
    let gone = false;
    fetchAllLiveListings(connection, (rows) => {
      if (gone) return;
      setLive(rows);
      setLiveState('ready');
    }).catch((err: unknown) => {
      if (gone) return;
      console.warn('The devnet listings did not load:', err);
      setLiveState('failed');
    });
    return () => {
      gone = true;
    };
  }, [connection, refreshNonce]);

  const all = useMemo(() => [...live, ...studio, ...keys], [live, studio, keys]);
  const right = useMemo(
    () => ({ relic: studio.filter((i) => i.category === 'relic'), key: keys, decor: studio.filter((i) => i.category === 'decor') }),
    [studio, keys],
  );
  const found = findShopItem(all, asked);
  const stillLooking = liveState === 'loading' && !waited;
  // The first thing on the stage is something that can really be bought.
  const selected = found ?? (stillLooking ? null : (live[0] ?? studio[0]));
  const missing = asked !== null && !found && liveState === 'ready';
  const openShelf = pickedShelf ?? (selected ? shelfOf(selected) : 'chain');
  /** The shelf right of the stage: it stays while the visitor looks at the other sides of the shop. */
  const rightShelf = isRight(openShelf) ? openShelf : lastRight;
  const goToShelf = (id: ShelfId) => {
    setLastRight(isRight(id) ? id : rightShelf);
    setPickedShelf(id);
  };

  const matching = useMemo(
    () => new Set(all.filter((i) => matchesShopFilter(i, { query, maxCents })).map((i) => i.id)),
    [all, query, maxCents],
  );
  const filtering = query.trim() !== '' || maxCents !== null;

  const pick = (item: ShopItem) => {
    startTransition(() => {
      askNow(item.id);
      setParams({ item: item.id }, { replace: true, preventScrollReset: true });
    });
    goToShelf(shelfOf(item));
    // On a phone the stage is above the icons: bring it back into view.
    const top = stageRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) stageRef.current?.scrollIntoView({ block: 'start' });
  };

  // An item opened by a link may stand out of sight on the on-chain shelf.
  const selectedId = selected?.isLiveOnChain ? selected.id : null;
  useEffect(() => {
    const tile = selectedId ? rootRef.current?.querySelector<HTMLElement>(`[data-tile="${CSS.escape(selectedId)}"]`) : null;
    const row = tile?.parentElement;
    if (!tile || !row) return;
    const [a, b] = [tile.getBoundingClientRect(), row.getBoundingClientRect()];
    if (a.left < b.left || a.right > b.right) row.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
  }, [selectedId]);

  const showHint = (item: ShopItem, tile: HTMLElement) => {
    const box = tile.getBoundingClientRect();
    setHint({
      title: item.title,
      cost: shopCostLabel(item),
      x: Math.min(Math.max(box.left + box.width / 2, 110), window.innerWidth - 110),
      y: box.top - 8,
    });
  };
  const hideHint = () => setHint(null);

  const onArrow = (e: KeyboardEvent<HTMLElement>) => {
    if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key) || !(e.target as HTMLElement).matches('[data-tile]')) return;
    const tiles = [...rootRef.current!.querySelectorAll<HTMLElement>('[data-tile]')].filter((t) => t.offsetParent !== null);
    const next = neighbourTile(
      tiles.map((t) => t.getBoundingClientRect()),
      tiles.indexOf(e.target as HTMLElement),
      e.key as ArrowKey,
    );
    e.preventDefault();
    tiles[next]?.focus();
  };

  const shelf = (id: ShelfId, items: ShopItem[], extra?: ReactNode) => {
    const { label } = SHELVES.find((s) => s.id === id)!;
    const wide = id === 'chain';
    const hits = items.filter((i) => matching.has(i.id)).length;
    // One Tab stop per shelf; the arrow keys do the rest.
    const stop = items.find((i) => i.id === selected?.id)?.id ?? items[0]?.id;
    return (
      <section className={`shelf shelf--${id}${openShelf === id ? ' is-open' : ''}${rightShelf === id ? ' is-beside' : ''}`} aria-labelledby={`shelf-${id}`}>
        <h2 id={`shelf-${id}`} className="shelf__title">
          {label}
          <span className="shelf__count">{filtering ? `${hits} of ${items.length}` : items.length || ''}</span>
        </h2>
        <div className="shelf__tiles" onScroll={hideHint}>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              data-tile={item.id}
              className={`tile${wide ? ' tile--wide' : ''}${item.id === selected?.id ? ' is-selected' : ''}${matching.has(item.id) ? '' : ' is-dimmed'}`}
              aria-label={`${item.title}, ${shopCostLabel(item)}`}
              aria-pressed={item.id === selected?.id}
              tabIndex={item.id === stop ? 0 : -1}
              onClick={() => pick(item)}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'mouse') return;
                showHint(item, e.currentTarget);
                if (item.glbUri) void fetchGlbBufferCached(item.glbUri).catch(() => undefined); // ready before the click
              }}
              onPointerLeave={hideHint}
              onFocus={(e) => e.currentTarget.matches(':focus-visible') && showHint(item, e.currentTarget)}
              onBlur={hideHint}
            >
              <span className="tile__picture">
                <ItemPicture item={item} />
              </span>
              {wide && (
                <span className="tile__text">
                  <span className="tile__name">{item.title}</span>
                  <span className="tile__cost">{shopCostLabel(item).replace(' USD', '')}</span>
                </span>
              )}
            </button>
          ))}
          {extra}
        </div>
      </section>
    );
  };

  const sol = selected?.usdCents ? formatUsdToSol(selected.usdCents / 100, solUsd?.usdPerSol ?? null) : null;

  return (
    <div className={`shop shop--${view}`} ref={rootRef} onKeyDown={onArrow}>
      <header className="shop__top">
        <h1>The Open Magic Shop</h1>
        <input
          type="search"
          className="text-input shop__search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, maker or space"
          aria-label="Search the Magic Shop"
        />
        <select
          className="text-input shop__cost-filter"
          aria-label="Filter by cost"
          value={maxCents ?? ''}
          onChange={(e) => setMaxCents(e.target.value === '' ? null : Number(e.target.value))}
        >
          {SHOP_COST_CHOICES.map((c) => (
            <option key={c.label} value={c.maxCents ?? ''}>
              {c.label}
            </option>
          ))}
        </select>
        <div className="shop__size" role="group" aria-label="Size of the shop">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              title={v.title}
              onClick={() => {
                setView(v.id);
                saveShopView(v.id);
              }}
            >
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                <path d={v.icon} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
              {v.label}
            </button>
          ))}
        </div>
        <span className="sr-only" role="status">
          {filtering ? `${matching.size} of ${all.length} items match` : ''}
        </span>
      </header>

      <section className="shop__stage" data-tour="stage" ref={stageRef} aria-label="On the stage">
        <Suspense fallback={<div className="shop-view" aria-busy="true" />}>
          <LazyShopStage item={selected} />
        </Suspense>

        <div className="shop__info">
          {selected ? (
            <>
              <div className="shop__about" aria-live="polite">
                <h2>{selected.title}</h2>
                <p className="shop__crafter">
                  {selected.isLiveOnChain ? 'Listed by' : 'Made by'} {selected.crafter.name}
                </p>
                <p className="shop__line">{selected.summary}</p>
                {missing && <p className="quiet-hint">The item in this link is no longer listed.</p>}
              </div>
              <div className="shop__deal">
                <p className={`shop__cost${selected.usdCents === null ? ' shop__cost--preview' : ''}`}>
                  <strong>{shopCostLabel(selected)}</strong>
                  {sol && <span>{sol} devnet</span>}
                  {sol && <AttributionBadge meta={solUsd?.meta} pendingDetail="SOL/USD" />}
                </p>
                {selected.isLiveOnChain ? (
                  <ShopStageActions
                    item={selected}
                    onOpenWalletModal={() => setWalletOpen(true)}
                    onPurchaseSuccess={refresh}
                  />
                ) : selected.soldElsewhere ? (
                  <>
                    <p className="quiet-hint">{KEY_NOTE}</p>
                    <a href={selected.soldElsewhere.href} target="_blank" rel="noopener noreferrer" className="btn btn--secondary btn--sm">
                      See this Key on aTalisman-M ↗
                    </a>
                  </>
                ) : (
                  selected.tryOnHref && (
                    <Link to={selected.tryOnHref} className="btn btn--secondary btn--sm">
                      Try it on the demo Altar
                    </Link>
                  )
                )}
              </div>
            </>
          ) : (
            <p className="quiet-hint" role="status">
              Reading the devnet listings...
            </p>
          )}
        </div>
      </section>

      <div className="shop__tabs" role="group" aria-label="Shelves">
        {SHELVES.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`tab-btn${openShelf === s.id ? ' tab-btn--active' : ''}`}
            aria-pressed={openShelf === s.id}
            onClick={() => goToShelf(s.id)}
          >
            {TAB[s.id]}
          </button>
        ))}
      </div>

      <div className="shop__side shop__side--left">
        {shelf('offering', studio.filter((i) => i.category === 'offering'))}
      </div>
      <div className="shop__side shop__side--right">
        {view === 'wide' && (
          <div className="side-tabs" role="group" aria-label="Shelves beside the stage">
            {RIGHT.map((id) => {
              const items = right[id];
              const hits = items.filter((i) => matching.has(i.id)).length;
              return (
                <button
                  key={id}
                  type="button"
                  className={`side-tabs__tab${hits === 0 ? ' is-empty' : ''}`}
                  aria-pressed={rightShelf === id}
                  aria-label={filtering ? `${TAB[id]}, ${hits} of ${items.length} match` : `${TAB[id]}, ${items.length}`}
                  onClick={() => goToShelf(id)}
                >
                  {TAB[id]} <span className="side-tabs__count">{hits}</span>
                </button>
              );
            })}
          </div>
        )}
        {RIGHT.map((id) => (
          <Fragment key={id}>{shelf(id, right[id])}</Fragment>
        ))}
      </div>
      <div className="shop__side shop__side--bottom">
        {shelf(
          'chain',
          live,
          <>
            {live.length === 0 && (
              <p className="shelf__note" role="status">
                {liveState === 'loading' && 'Reading the devnet listings...'}
                {liveState === 'ready' && 'Nothing is listed on devnet right now.'}
                {liveState === 'failed' && (
                  <>
                    The devnet listings didn&apos;t load.{' '}
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => {
                        setLiveState('loading');
                        refresh();
                      }}
                    >
                      Try again
                    </button>
                  </>
                )}
              </p>
            )}
            <button type="button" data-tile="list-your-own" data-tour="list-your-own" className="tile tile--wide tile--add" onClick={() => setListingOpen(true)}>
              <span className="tile__picture" aria-hidden="true">
                +
              </span>
              <span className="tile__text">
                <span className="tile__name">List Your own</span>
                <span className="tile__cost">on devnet</span>
              </span>
            </button>
          </>,
        )}
      </div>

      {hint && (
        <div className="shop-hint" style={{ left: hint.x, top: hint.y }} aria-hidden="true">
          <strong>{hint.title}</strong>
          <span>{hint.cost}</span>
        </div>
      )}

      <ListingStudio
        open={listingOpen}
        onClose={() => setListingOpen(false)}
        onOpenWalletModal={() => setWalletOpen(true)}
        onListed={refresh}
      />
      <DevnetWalletModal open={walletOpen} onClose={() => setWalletOpen(false)} />
    </div>
  );
}
