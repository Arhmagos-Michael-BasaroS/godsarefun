import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AttributionBadge } from '../components/AttributionBadge';
import { StormySkies } from '../components/StormySkies';
import {
  DEVNET_LIVE_SPACES,
  SHRINE_PROGRAM_ID,
  devnetExplorerUrl,
} from '../config/shrine';
import {
  isValidSolanaAddress,
  SAMPLE_TOKEN_SHRINES,
  shortenAddress,
} from '../config/solana';
import { filterDiscoverableShrines } from '../lib/sacredFilter';
import {
  fetchNewShrines,
  fetchTrendingShrines,
  formatCompactUsd,
} from '../lib/workerApi';
import type { SkyWeather } from '../scene/types';
import type { LivePoolShrine, WorkerMeta } from '../types/api';

type DiscoveryTab = 'trending' | 'new';

const SKY_BADGE_MAP: Record<SkyWeather['mood'], { label: string; className: string }> = {
  calm: { label: 'Calm sky', className: 'pill--subtle' },
  aurora: { label: 'Golden sky', className: 'pill--sky-aurora' },
  ember: { label: 'Restless sky', className: 'pill--sky-ember' },
  storm: { label: 'Stormy sky', className: 'pill--sky-storm' },
};

export function HeroPage() {
  const navigate = useNavigate();
  const [mintInput, setMintInput] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [activeFeed, setActiveFeed] = useState<DiscoveryTab>('trending');
  const [liveShrines, setLiveShrines] = useState<LivePoolShrine[]>([]);
  const [feedMeta, setFeedMeta] = useState<WorkerMeta | null>(null);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [feedUnavailable, setFeedUnavailable] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const loadFeed = useCallback(
    async (tab: DiscoveryTab, signal: AbortSignal) => {
      setLoadingFeed(true);
      setFeedUnavailable(false);
      try {
        const result =
          tab === 'trending'
            ? await fetchTrendingShrines('24h', signal)
            : await fetchNewShrines(signal);
        if (signal.aborted) return;
        const discoverable = filterDiscoverableShrines(result.shrines);
        setLiveShrines(discoverable.slice(0, 9));
        setFeedMeta(result.meta);
        if (discoverable.length === 0) {
          setFeedUnavailable(true);
        }
      } catch {
        if (signal.aborted) return;
        setLiveShrines([]);
        setFeedMeta(null);
        setFeedUnavailable(true);
      } finally {
        if (!signal.aborted) {
          setLoadingFeed(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadFeed(activeFeed, controller.signal);
    return () => controller.abort();
  }, [activeFeed, reloadNonce, loadFeed]);

  const handleOpenShrine = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const candidate = mintInput.trim();
    if (!isValidSolanaAddress(candidate)) {
      setErrorMessage(
        'Enter a valid Solana token mint address (32–44 base58 characters, no spaces).'
      );
      return;
    }
    setErrorMessage(null);
    navigate(`/s/${candidate}`);
  };

  return (
    <div className="page-container">
      <section className="hero-panel">
        <div className="hero-panel__badge">Pray. Collect. Flex. · Solana Devnet</div>
        <h1 className="hero-panel__title">
          Read the Omens before you enter. Every Solana token has a Shrine.
        </h1>
        <p className="hero-panel__subtitle">
          Browse live Token Shrines with plain-English Omens drawn from on-chain authorities and
          market activity, light a daily prayer lantern, make an offering, and keep relics on My
          Altar — no wallet required to explore.
        </p>

        <form className="mint-search" onSubmit={handleOpenShrine} noValidate>
          <label htmlFor="token-mint-input" className="sr-only">
            Paste any Solana token address
          </label>
          <input
            id="token-mint-input"
            type="text"
            className="mint-search__input"
            value={mintInput}
            onChange={(e) => {
              setMintInput(e.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
            placeholder="Paste any Solana token address (e.g. DezXAZ...PB263)"
            spellCheck={false}
            autoComplete="off"
          />
          <button type="submit" className="btn btn--primary">
            Open Shrine
          </button>
        </form>

        {errorMessage && (
          <p className="form-error" role="alert">
            {errorMessage}
          </p>
        )}

        <div className="hero-panel__meta">
          <span className="pill">4 core pillars: Omens · Pray · Offer / Relics · My Altar</span>
          <AttributionBadge meta={feedMeta} pendingText="Data by Coingecko API · Solana live pools" />
        </div>
      </section>

      <section className="section-block" aria-labelledby="devnet-live-heading">
        <div className="section-header">
          <div>
            <h2 id="devnet-live-heading">Live on Solana Devnet</h2>
            <p className="section-sub">
              Deployed on-chain spaces running on program{' '}
              <a
                href={devnetExplorerUrl('address', SHRINE_PROGRAM_ID.toBase58())}
                target="_blank"
                rel="noreferrer"
                className="link-muted"
              >
                {shortenAddress(SHRINE_PROGRAM_ID.toBase58(), 6, 6)} ↗
              </a>
              . Connect a devnet wallet to pray, list items, and mint Core NFTs.
            </p>
          </div>
          <span className="pill pill--devnet">PROGRAM LIVE · DEVNET</span>
        </div>

        <div className="shrine-grid shrine-grid--two">
          {DEVNET_LIVE_SPACES.map((space) => (
            <article key={space.spaceId} className="shrine-card shrine-card--devnet">
              <div className="shrine-card__top">
                <span className="pill pill--devnet">{space.badge}</span>
                <span className="shrine-card__symbol">${space.symbol}</span>
                <span className="pill pill--subtle">{space.kind}</span>
              </div>
              <h3 className="shrine-card__name">{space.name}</h3>
              <div className="shrine-metrics">
                <a
                  href={devnetExplorerUrl('address', space.spacePda)}
                  target="_blank"
                  rel="noreferrer"
                  className="link-muted"
                >
                  Space PDA: {shortenAddress(space.spacePda, 4, 4)} ↗
                </a>
              </div>
              <div className="shrine-card__actions">
                <Link to={`/s/${space.spaceId}`} className="btn btn--primary btn--full">
                  Open {space.symbol} on Devnet
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      <StormySkies />

      <section className="section-block" aria-labelledby="shrines-heading">
        <div className="section-header">
          <div>
            <h2 id="shrines-heading">Live Token Shrines</h2>
            <p className="section-sub">
              Open any Shrine to read its three plain-English Omens, watch the market sky, light a
              lantern, or place a Core NFT offering.
            </p>
          </div>
          <div className="feed-controls">
            <div className="tab-strip tab-strip--compact" role="tablist" aria-label="Pool feeds">
              <button
                type="button"
                role="tab"
                aria-selected={activeFeed === 'trending'}
                className={`tab-btn${activeFeed === 'trending' ? ' tab-btn--active' : ''}`}
                onClick={() => setActiveFeed('trending')}
              >
                Trending Pools
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeFeed === 'new'}
                className={`tab-btn${activeFeed === 'new' ? ' tab-btn--active' : ''}`}
                onClick={() => setActiveFeed('new')}
              >
                New Pools
              </button>
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setReloadNonce((n) => n + 1)}
              disabled={loadingFeed}
            >
              {loadingFeed ? 'Refreshing...' : 'Refresh'}
            </button>
            <AttributionBadge meta={feedMeta} />
          </div>
        </div>

        {loadingFeed && (
          <div className="shrine-grid" aria-busy="true" aria-label="Loading live Token Shrines">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="shrine-card shrine-card--skeleton">
                <div className="skeleton-line skeleton-line--short" />
                <div className="skeleton-line skeleton-line--title" />
                <div className="skeleton-line" />
                <div className="skeleton-line skeleton-line--btn" />
              </div>
            ))}
          </div>
        )}

        {!loadingFeed && liveShrines.length > 0 && (
          <div className="shrine-grid">
            {liveShrines.map((shrine) => (
              <article key={shrine.mint} className="shrine-card">
                <div className="shrine-card__top">
                  {shrine.imageUrl ? (
                    <img
                      src={shrine.imageUrl}
                      alt=""
                      className="token-avatar"
                      loading="lazy"
                    />
                  ) : (
                    <span className={`mood-dot mood-dot--${shrine.mood}`} aria-hidden="true" />
                  )}
                  <span className="shrine-card__symbol">${shrine.symbol}</span>
                  <span className={`pill ${SKY_BADGE_MAP[shrine.mood].className}`}>
                    {SKY_BADGE_MAP[shrine.mood].label}
                  </span>
                </div>

                <h3 className="shrine-card__name">{shrine.name}</h3>

                <div className="shrine-metrics">
                  <span>Pool depth: {formatCompactUsd(shrine.liquidityUsd)}</span>
                  <span>24h volume: {formatCompactUsd(shrine.volume24hUsd)}</span>
                </div>

                <code className="mint-chip" title={shrine.mint}>
                  {shortenAddress(shrine.mint, 6, 6)}
                </code>

                <div className="shrine-card__actions">
                  <Link to={`/s/${shrine.mint}`} className="btn btn--secondary btn--full">
                    Inspect Omens &amp; Enter
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}

        {!loadingFeed && feedUnavailable && (
          <>
            <div className="helper-box helper-box--inline">
              <span>
                Live Coingecko pool discovery is temporarily offline. Browse curated Shrines below
                or paste any Solana mint address above.
              </span>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setReloadNonce((n) => n + 1)}
              >
                Retry Live Feed
              </button>
            </div>
            <div className="shrine-grid">
              {SAMPLE_TOKEN_SHRINES.map((shrine) => (
                <article key={shrine.mint} className="shrine-card">
                  <div className="shrine-card__top">
                    <span className={`mood-dot mood-dot--${shrine.mood}`} aria-hidden="true" />
                    <span className="shrine-card__symbol">${shrine.symbol}</span>
                    <span className="pill pill--subtle">Token Shrine</span>
                  </div>
                  <h3 className="shrine-card__name">{shrine.name}</h3>
                  <p className="shrine-card__tagline">{shrine.tagline}</p>
                  <code className="mint-chip" title={shrine.mint}>
                    {shortenAddress(shrine.mint, 6, 6)}
                  </code>
                  <div className="shrine-card__actions">
                    <Link to={`/s/${shrine.mint}`} className="btn btn--secondary btn--full">
                      Inspect Omens &amp; Enter
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
