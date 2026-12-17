import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { PublicKey, Transaction } from '@solana/web3.js';
import { AttributionBadge } from '../components/AttributionBadge';
import { DevnetWalletModal } from '../components/DevnetWalletModal';
import { ShopItemModal } from '../components/ShopItemModal';
import { DEVNET_LIVE_SPACES, devnetExplorerUrl } from '../config/shrine';
import {
  buildStaticShopCatalog,
  categoryToWall,
  computeArtistSplitPreview,
  fetchAllLiveListings,
  filterShopItems,
  validateUnbrandedListing,
  wallToCategory,
  type ShopCategory,
  type ShopCostTier,
  type ShopItem,
  type ShopSortMode,
  type ShopWallId,
  type SpaceOwnerStageId,
} from '../lib/magicShop';
import {
  buildListItemIx,
  fetchSpaceState,
  formatShrineError,
  sendAndConfirm,
  type ShrineItemKind,
} from '../lib/shrineClient';
import { fetchSolUsdQuote, formatUsdToSol } from '../lib/workerApi';
import type { SolUsdQuote } from '../types/api';

const LazyMagicShopScene = lazy(() =>
  import('../scene/MagicShopScene').then((mod) => ({ default: mod.MagicShopScene }))
);

interface DrawerPreset {
  label: string;
  kind: ShrineItemKind;
  title: string;
  usd: string;
  uri: string;
  intention: string;
}

const STUDIO_PRESETS: readonly DrawerPreset[] = [
  {
    label: 'Filigree Candle',
    kind: 'Offering',
    title: 'Gilded Filigree Beacon',
    usd: '3.00',
    uri: 'https://godsare.fun/thumbs/thumb_offer_bol_filigree_gold.jpg',
    intention: 'Forged to mark a quiet moment of focus, hope, and gratitude at any Shrine or Altar.',
  },
  {
    label: 'Lotus Incense',
    kind: 'Offering',
    title: 'Jade Lotus Bowl',
    usd: '5.00',
    uri: 'https://godsare.fun/thumbs/thumb_offer_lotus_blossom_bowl.jpg',
    intention: 'Hand-finished celadon lotus vessel honoring calm presence and shared hospitality.',
  },
  {
    label: 'Crimson Talisman',
    kind: 'Relic',
    title: 'Crimson Vow Talisman',
    usd: '12.00',
    uri: 'https://godsare.fun/thumbs/thumb_artifact_talisman_crimson.jpg',
    intention: 'Cast medallion celebrating creative discipline and enduring fellowship on-chain.',
  },
];

const SALES_TIER_CHOICES: ReadonlyArray<{ label: string; usd: number }> = [
  { label: 'Initiate (55%)', usd: 0 },
  { label: 'Adept (70%)', usd: 25_000 },
  { label: 'Master (80%)', usd: 250_000 },
  { label: 'Archon (90%)', usd: 1_500_000 },
];

const OWNER_STAGE_CHOICES: ReadonlyArray<{ id: SpaceOwnerStageId; label: string }> = [
  { id: 'unclaimed', label: 'Unclaimed (0%)' },
  { id: 'claimed', label: 'Claimed (50%)' },
  { id: 'partner', label: 'Partner (75%)' },
  { id: 'sovereign', label: 'Sovereign (90%)' },
];

export function MagicShopPage() {
  const { connection } = useConnection();
  const { connected, publicKey, sendTransaction } = useWallet();

  const staticCatalog = useMemo(() => buildStaticShopCatalog(), []);
  const [liveItems, setLiveItems] = useState<ShopItem[]>([]);
  const [loadingLive, setLoadingLive] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [solUsd, setSolUsd] = useState<SolUsdQuote | null>(null);

  const [show3d, setShow3d] = useState(true);
  const [category, setCategory] = useState<ShopCategory>('all');
  const [costTier, setCostTier] = useState<ShopCostTier>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ShopSortMode>('featured');
  const [selectedItem, setSelectedItem] = useState<ShopItem | null>(null);

  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Unbranded Listing Drawer state
  const [listSpaceId, setListSpaceId] = useState<string>(DEVNET_LIVE_SPACES[0].spaceId);
  const [listKind, setListKind] = useState<ShrineItemKind>('Offering');
  const [listTitle, setListTitle] = useState(STUDIO_PRESETS[0].title);
  const [listUri, setListUri] = useState(STUDIO_PRESETS[0].uri);
  const [listUsd, setListUsd] = useState(STUDIO_PRESETS[0].usd);
  const [listIntention, setListIntention] = useState(STUDIO_PRESETS[0].intention);
  const [simSalesUsd, setSimSalesUsd] = useState<number>(0);
  const [simOwnerStage, setSimOwnerStage] = useState<SpaceOwnerStageId>('claimed');
  const [listBusy, setListBusy] = useState(false);
  const [listStatus, setListStatus] = useState<string | null>(null);
  const [listTx, setListTx] = useState<{ signature: string; label: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchSolUsdQuote()
      .then((q) => {
        if (!cancelled) setSolUsd(q);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingLive(true);
    void fetchAllLiveListings(connection)
      .then((rows) => {
        if (!cancelled) setLiveItems(rows);
      })
      .finally(() => {
        if (!cancelled) setLoadingLive(false);
      });
    return () => {
      cancelled = true;
    };
  }, [connection, refreshNonce]);

  const allItems = useMemo(() => [...liveItems, ...staticCatalog], [liveItems, staticCatalog]);

  const counts = useMemo(
    () => ({
      all: allItems.length,
      offering: allItems.filter((i) => i.category === 'offering').length,
      relic: allItems.filter((i) => i.category === 'relic').length,
      decor: allItems.filter((i) => i.category === 'decor').length,
      live: liveItems.length,
    }),
    [allItems, liveItems]
  );

  const visibleItems = useMemo(
    () => filterShopItems(allItems, { category, costTier, query, sort }),
    [allItems, category, costTier, query, sort]
  );

  const activeWall: ShopWallId = useMemo(() => categoryToWall(category), [category]);

  const handleSelectWall = useCallback((wall: ShopWallId) => {
    setCategory(wallToCategory(wall));
  }, []);

  const handleSelectSceneItem = useCallback(
    (itemId: string) => {
      const match = allItems.find((i) => i.id === itemId);
      if (match) setSelectedItem(match);
    },
    [allItems]
  );

  const handlePrefillDrawerFromItem = useCallback((item: ShopItem, targetSpaceId: string) => {
    setListSpaceId(targetSpaceId);
    setListKind(item.category === 'offering' ? 'Offering' : 'Relic');
    setListTitle(item.title.slice(0, 32));
    setListUri(
      item.thumbUri
        ? `https://godsare.fun${item.thumbUri}`
        : 'https://godsare.fun/thumbs/thumb_offer_bol_filigree_gold.jpg'
    );
    setListUsd(Math.max(1, item.usdCents / 100).toFixed(2));
    setListIntention(item.crafter.intention);
    setListStatus(null);
    setListTx(null);
    setDrawerOpen(true);
  }, []);

  const validation = useMemo(
    () => validateUnbrandedListing(listTitle, listIntention, listUri),
    [listTitle, listIntention, listUri]
  );

  const parsedDrawerCents = useMemo(() => {
    const val = Number(listUsd);
    return Number.isFinite(val) && val > 0 ? Math.round(val * 100) : 300;
  }, [listUsd]);

  const splitPreview = useMemo(
    () => computeArtistSplitPreview(parsedDrawerCents, simSalesUsd, simOwnerStage, false),
    [parsedDrawerCents, simSalesUsd, simOwnerStage]
  );

  const handleSubmitListing = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validation.valid) {
      setListStatus(validation.errors[0] ?? 'Fix the highlighted unbranded rules first.');
      return;
    }
    const val = Number(listUsd);
    if (!Number.isFinite(val) || val < 0.01 || val > 1_000_000) {
      setListStatus('Enter a USD cost between $0.01 and $1,000,000.');
      return;
    }
    if (!connected || !publicKey) {
      setWalletModalOpen(true);
      return;
    }

    setListBusy(true);
    setListStatus(null);
    setListTx(null);
    try {
      const targetPk = new PublicKey(listSpaceId);
      const state = await fetchSpaceState(connection, targetPk);
      if (!state || !state.opened) {
        setListStatus('Selected devnet space is not opened yet.');
        return;
      }

      const ix = buildListItemIx({
        creator: publicKey,
        spaceId: targetPk,
        nextItemId: state.nextItemId,
        kind: listKind,
        usdCents: BigInt(Math.round(val * 100)),
        name: listTitle.trim(),
        uri: listUri.trim(),
      });
      const tx = new Transaction().add(ix);
      tx.feePayer = publicKey;
      const signature = await sendAndConfirm(sendTransaction, connection, tx);
      setListTx({
        signature,
        label: `Listed "${listTitle.trim()}" on Solana devnet`,
      });
      setRefreshNonce((n) => n + 1);
    } catch (err) {
      setListStatus(formatShrineError(err));
    } finally {
      setListBusy(false);
    }
  };

  return (
    <div className="page-container">
      <section className="hero-panel shop-hero" aria-labelledby="shop-title">
        <div className="shop-hero__head">
          <div>
            <span className="eyebrow">Open Marketplace · Unbranded Catalog · Solana Devnet</span>
            <h1 id="shop-title" className="hero-panel__title">
              The Open Magic Shop
            </h1>
            <p className="hero-panel__subtitle">
              Unbranded Offerings, Relics, and Sanctuary Decorations crafted to fit any Altar, Temple, or Token Shrine.{' '}
              Creators receive <strong>55%–90% first</strong>; verified owners share only from the platform cut.
            </p>
          </div>
          <div className="shop-hero__actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-expanded={drawerOpen}
            >
              {drawerOpen ? 'Hide Listing Studio' : 'List an Unbranded Offering'}
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setShow3d((v) => !v)}
              aria-pressed={show3d}
            >
              {show3d ? 'Compact 2D View' : 'Open 3D Showroom'}
            </button>
          </div>
        </div>

        <div className="shop-stats-strip">
          <span className="pill pill--gold">{staticCatalog.length} Sculpted Studio Works</span>
          <span className="pill pill--live">
            {loadingLive ? 'Scanning Devnet Spaces...' : `${liveItems.length} Live On-Chain Items`}
          </span>
          <span className="pill pill--subtle">
            Artist-First Split: 55–90%
          </span>
          <AttributionBadge meta={solUsd?.meta} pendingDetail="SOL/USD" />
        </div>
      </section>

      {show3d && (
        <section className="shop-showroom-section" aria-label="Interactive 3D Trapezoid Magic Shop">
          <Suspense
            fallback={
              <div className="shop-stage shop-stage--loading" role="status">
                <span>Loading 3D Trapezoid Magic Shop Chamber...</span>
              </div>
            }
          >
            <LazyMagicShopScene
              activeWall={activeWall}
              onSelectWall={handleSelectWall}
              onSelectItemId={handleSelectSceneItem}
            />
          </Suspense>
        </section>
      )}

      {drawerOpen && (
        <section className="shop-drawer" aria-labelledby="listing-drawer-title">
          <div className="shop-drawer__header">
            <div>
              <span className="eyebrow">Freeze v1.14 Unbranded Craft · Freeze v1.13 Split</span>
              <h2 id="listing-drawer-title">List an Unbranded Offering or Relic</h2>
            </div>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDrawerOpen(false)}>
              Close
            </button>
          </div>

          <div className="shop-drawer__presets" role="group" aria-label="Quick studio presets">
            <span className="quiet-hint">Studio presets:</span>
            {STUDIO_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => {
                  setListKind(preset.kind);
                  setListTitle(preset.title);
                  setListUsd(preset.usd);
                  setListUri(preset.uri);
                  setListIntention(preset.intention);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form className="shop-drawer__grid" onSubmit={(e) => void handleSubmitListing(e)}>
            <div className="shop-drawer__fields">
              <div className="shop-form-row">
                <div className="shop-field">
                  <label htmlFor="list-space-select" className="field-label">
                    Target Open Devnet Space
                  </label>
                  <select
                    id="list-space-select"
                    className="text-input"
                    value={listSpaceId}
                    onChange={(e) => setListSpaceId(e.target.value)}
                  >
                    {DEVNET_LIVE_SPACES.map((space) => (
                      <option key={space.spaceId} value={space.spaceId}>
                        {space.name} ({space.symbol})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="shop-field">
                  <label htmlFor="list-kind-select" className="field-label">
                    Work Kind
                  </label>
                  <select
                    id="list-kind-select"
                    className="text-input"
                    value={listKind}
                    onChange={(e) => setListKind(e.target.value as ShrineItemKind)}
                  >
                    <option value="Offering">Offering (Candle / Incense / Food)</option>
                    <option value="Relic">Relic (Permanent Core NFT)</option>
                  </select>
                </div>
              </div>

              <div className="shop-form-row">
                <div className="shop-field">
                  <label htmlFor="list-title-input" className="field-label">
                    Unbranded Title (max 32 chars)
                  </label>
                  <input
                    id="list-title-input"
                    type="text"
                    maxLength={32}
                    className="text-input"
                    value={listTitle}
                    onChange={(e) => setListTitle(e.target.value)}
                    placeholder="e.g. Amber Lotus Lantern"
                  />
                </div>

                <div className="shop-field shop-field--narrow">
                  <label htmlFor="list-usd-input" className="field-label">
                    USD Cost
                  </label>
                  <input
                    id="list-usd-input"
                    type="number"
                    min="0.50"
                    max="10000"
                    step="0.50"
                    className="text-input"
                    value={listUsd}
                    onChange={(e) => setListUsd(e.target.value)}
                  />
                </div>
              </div>

              <div className="shop-field">
                <label htmlFor="list-uri-input" className="field-label">
                  Metadata / Image URI (https://, ar://, or ipfs://)
                </label>
                <input
                  id="list-uri-input"
                  type="url"
                  maxLength={200}
                  className="text-input"
                  value={listUri}
                  onChange={(e) => setListUri(e.target.value)}
                />
              </div>

              <div className="shop-field">
                <label htmlFor="list-intention-input" className="field-label">
                  Crafter Intention Note (belief &amp; craft only)
                </label>
                <textarea
                  id="list-intention-input"
                  rows={2}
                  maxLength={240}
                  className="text-input"
                  value={listIntention}
                  onChange={(e) => setListIntention(e.target.value)}
                />
              </div>

              <div className={`unbranded-check ${validation.valid ? 'is-ok' : 'is-warn'}`} role="status">
                {validation.valid ? (
                  <span>Unbranded Rule Check: Passed — clear of brand claims, protected figures, and hype phrasing.</span>
                ) : (
                  <ul>
                    {validation.errors.map((err) => (
                      <li key={err}>{err}</li>
                    ))}
                  </ul>
                )}
              </div>

              {listStatus && (
                <p className="helper-box helper-box--inline" role="status">
                  {listStatus}
                </p>
              )}

              {listTx && (
                <div className="tx-banner" role="status">
                  <strong>{listTx.label}</strong>
                  <a href={devnetExplorerUrl('tx', listTx.signature)} target="_blank" rel="noreferrer">
                    View Transaction on Devnet Explorer
                  </a>
                </div>
              )}

              <button
                type="submit"
                className="btn btn--primary btn--full"
                disabled={listBusy || !validation.valid}
              >
                {listBusy
                  ? 'Confirming on Devnet...'
                  : connected
                    ? `Publish to Devnet ($${(parsedDrawerCents / 100).toFixed(2)} USD)`
                    : 'Connect Devnet Wallet to Publish'}
              </button>
            </div>

            <aside className="split-preview" aria-label="Freeze v1.13 Artist-First Split Simulator">
              <h3>Freeze v1.13 Artist-First Split</h3>
              <p className="quiet-hint">
                Every sale burns 5% Grace and tithes 5% first. From the remaining 90%, your Creator Share is paid FIRST — verified owners split only from the remaining platform slice.
              </p>

              <span className="field-label">Your Artist Band</span>
              <div className="split-pills" role="group" aria-label="Artist lifetime band">
                {SALES_TIER_CHOICES.map((tier) => (
                  <button
                    key={tier.label}
                    type="button"
                    className={`tab-btn tab-btn--sm${simSalesUsd === tier.usd ? ' tab-btn--active' : ''}`}
                    onClick={() => setSimSalesUsd(tier.usd)}
                  >
                    {tier.label}
                  </button>
                ))}
              </div>

              <span className="field-label">Destination Space Verification</span>
              <div className="split-pills" role="group" aria-label="Owner stage">
                {OWNER_STAGE_CHOICES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`tab-btn tab-btn--sm${simOwnerStage === st.id ? ' tab-btn--active' : ''}`}
                    onClick={() => setSimOwnerStage(st.id)}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="split-bar" aria-label="Percent split bar">
                <span
                  className="split-bar__seg split-bar__seg--artist"
                  style={{ width: `${splitPreview.artistPct}%` }}
                  title={`Crafter ${splitPreview.artistPct}%`}
                />
                <span
                  className="split-bar__seg split-bar__seg--owner"
                  style={{ width: `${splitPreview.ownerPct}%` }}
                  title={`Space Owner ${splitPreview.ownerPct}%`}
                />
                <span
                  className="split-bar__seg split-bar__seg--platform"
                  style={{ width: `${splitPreview.platformPct}%` }}
                  title={`Platform ${splitPreview.platformPct}%`}
                />
                <span
                  className="split-bar__seg split-bar__seg--burn"
                  style={{ width: `${splitPreview.burnPct + splitPreview.tithePct}%` }}
                  title="Burn + Tithe 10%"
                />
              </div>

              <ul className="split-legend">
                <li>
                  <span><i className="split-swatch split-swatch--artist" />Crafter ({splitPreview.artistTierLabel})</span>
                  <strong>{splitPreview.artistPct}% (${(splitPreview.artistCents / 100).toFixed(2)})</strong>
                </li>
                <li>
                  <span><i className="split-swatch split-swatch--owner" />Verified Owner</span>
                  <strong>{splitPreview.ownerPct}% (${(splitPreview.ownerCents / 100).toFixed(2)})</strong>
                </li>
                <li>
                  <span><i className="split-swatch split-swatch--platform" />Open Shop Platform</span>
                  <strong>{splitPreview.platformPct}% (${(splitPreview.platformCents / 100).toFixed(2)})</strong>
                </li>
                <li>
                  <span><i className="split-swatch split-swatch--burn" />5% Burn + 5% Tithe</span>
                  <strong>10% (${((splitPreview.burnCents + splitPreview.titheCents) / 100).toFixed(2)})</strong>
                </li>
              </ul>
            </aside>
          </form>
        </section>
      )}

      <section className="section-block" aria-labelledby="shop-catalog-heading">
        <div className="shop-toolbar">
          <div className="tab-bar shop-category-tabs" role="tablist" aria-label="Magic Shop Categories">
            {(
              [
                ['all', `All Works (${counts.all})`],
                ['offering', `Offerings (${counts.offering})`],
                ['relic', `Relics (${counts.relic})`],
                ['decor', `Decorations (${counts.decor})`],
                ['live', `Live Devnet (${counts.live})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={category === key}
                className={`tab-btn${category === key ? ' tab-btn--active' : ''}`}
                onClick={() => setCategory(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="shop-controls">
            <div className="arena-filters" role="group" aria-label="Cost tier filter">
              {(
                [
                  ['all', 'All'],
                  ['free', 'Free'],
                  ['paid', 'Paid'],
                ] as const
              ).map(([tierKey, label]) => (
                <button
                  key={tierKey}
                  type="button"
                  className={`tab-btn tab-btn--sm${costTier === tierKey ? ' tab-btn--active' : ''}`}
                  onClick={() => setCostTier(tierKey)}
                >
                  {label}
                </button>
              ))}
            </div>

            <input
              type="search"
              className="text-input shop-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search offerings, talismans, crafters..."
              aria-label="Search Magic Shop"
            />

            <select
              className="text-input shop-sort"
              aria-label="Sort Magic Shop works"
              value={sort}
              onChange={(e) => setSort(e.target.value as ShopSortMode)}
            >
              <option value="featured">Sort: Featured</option>
              <option value="cost-asc">USD Cost: Low to High</option>
              <option value="cost-desc">USD Cost: High to Low</option>
              <option value="power-desc">Power Weight: High to Low</option>
            </select>
          </div>
        </div>

        <h2 id="shop-catalog-heading" className="sr-only">
          Marketplace Items
        </h2>

        {visibleItems.length === 0 ? (
          <div className="helper-box">
            <span>
              {category === 'live' && liveItems.length === 0
                ? 'No on-chain listings loaded yet in offline preview mode — browse curated studio works or publish a listing above on Solana devnet.'
                : 'No works matched your current filter.'}
            </span>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => {
                setCategory('all');
                setCostTier('all');
                setQuery('');
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="shop-grid">
            {visibleItems.map((item) => {
              const usdValue = item.usdCents / 100;
              const solEstimate = item.isFree ? null : formatUsdToSol(usdValue, solUsd?.usdPerSol ?? null);
              return (
                <article
                  key={item.id}
                  className={`shop-card${item.isLiveOnChain ? ' shop-card--live' : ''}`}
                >
                  <button
                    type="button"
                    className="shop-card__media"
                    onClick={() => setSelectedItem(item)}
                    aria-label={`Inspect ${item.title}`}
                  >
                    {item.thumbUri ? (
                      <img src={item.thumbUri} alt={item.title} loading="lazy" />
                    ) : (
                      <span className="shop-card__fallback">3D</span>
                    )}
                    <span className={`shop-card__badge pill ${item.isLiveOnChain ? 'pill--live' : 'pill--subtle'}`}>
                      {item.badge}
                    </span>
                  </button>

                  <div className="shop-card__body">
                    <h3 className="shop-card__title">{item.title}</h3>
                    <p className="shop-card__crafter">By {item.crafter.name}</p>
                    <p className="shop-card__desc">{item.summary}</p>

                    <div className="shop-card__meta">
                      <span>{item.category === 'decor' ? 'Decor Slot' : `+${item.powerWeight} TP/SP`}</span>
                      <span>{item.lifetimeLabel}</span>
                    </div>

                    <div className="shop-card__footer">
                      <div className="shop-card__cost">
                        <strong>{item.isFree ? 'Free' : `$${usdValue.toFixed(2)} USD`}</strong>
                        {solEstimate && <span>{solEstimate} devnet</span>}
                      </div>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => setSelectedItem(item)}
                      >
                        Inspect
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="shop-bottom-note">
          <span className="quiet-hint">
            Want to build across individual shrines? Every open space in the directory has its own 3D sanctuary shop too.
          </span>
          <Link to="/#temples" className="btn btn--ghost btn--sm">
            Explore Live Spaces
          </Link>
        </div>
      </section>

      <ShopItemModal
        item={selectedItem}
        solUsd={solUsd}
        onClose={() => setSelectedItem(null)}
        onOpenWalletModal={() => setWalletModalOpen(true)}
        onListCopy={handlePrefillDrawerFromItem}
        onPurchaseSuccess={() => setRefreshNonce((n) => n + 1)}
      />

      <DevnetWalletModal open={walletModalOpen} onClose={() => setWalletModalOpen(false)} />
    </div>
  );
}
