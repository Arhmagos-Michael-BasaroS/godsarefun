import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AttributionBadge } from '../components/AttributionBadge';
import { CardSkyPill, Change24hMetric } from '../components/CardSky';
import { StormySkies } from '../components/StormySkies';
import { SpacePreview } from '../components/SpacePreview';
import { SpaceSection } from '../components/SpacesGallery';
import { sectionOfHash } from '../lib/siteNav';
import { ownLook } from '../lib/spaceLook';
import { selectWelcomeNewShrines } from '../lib/welcomeShrines';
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
  const { hash } = useLocation();
  // The header's Temples, Shrines, Altars and How it works land on their section, from any page.
  useEffect(() => {
    const section = sectionOfHash(hash);
    if (section) document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [hash]);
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
          <AttributionBadge meta={feedMeta} pendingDetail="Solana live pools" />
        </div>
      </section>


      <SpaceSection kind="temple" />

      <section className="arena-callout" aria-label="The God Arena live rankings">
        <div>
          <span className="pill pill--devnet">Devnet Live Leaderboard</span>
          <h2 className="arena-callout__title">The God Arena</h2>
          <p className="arena-callout__copy">
            Compare all 17 open Temples and Token Shrines ranked on Solana devnet by internal
            Power Points (TP / SP) and daily vigil lanterns lit.
          </p>
        </div>
        <Link to="/arena" className="btn btn--primary">
          Open The God Arena →
        </Link>
      </section>

      <SpaceSection kind="shrine">
        <StormySkies />

        <div className="welcome-ribbon" aria-label="Welcome New Shrines">
          <div className="welcome-ribbon__head">
            <span className="pill pill--live">Welcome New Shrines</span>
            <span className="quiet-hint">
              Freeze v1.15 guidance: inspect Mint &amp; Freeze Omens before placing any offering. Quiet List items stay off this shelf.
            </span>
          </div>
          <div className="welcome-ribbon__chips">
            {selectWelcomeNewShrines(
              liveShrines.length > 0
                ? liveShrines
                : SAMPLE_TOKEN_SHRINES.map((s) => ({ mint: s.mint, symbol: s.symbol, name: s.name })),
              4
            ).map(({ shrine, welcomeBadge }) => (
              <Link key={shrine.mint} to={`/s/${shrine.mint}`} className="welcome-chip" title={welcomeBadge}>
                <strong>${shrine.symbol}</strong>
                <span>{welcomeBadge}</span>
              </Link>
            ))}
          </div>
        </div>

        <section className="subsection" aria-labelledby="live-shrines-heading">
          <div className="section-header">
            <div>
              <h3 id="live-shrines-heading">Live Token Shrines</h3>
              <p className="section-sub">
                Open any Shrine to read its three plain-English Omens, watch the market sky, light a
                lantern, or place a Core NFT offering. A card&apos;s sky follows the 24h change (±5%
                turns it); inside a Shrine the sky reads the candles, and only there can it storm.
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
                <article key={shrine.mint} className="shrine-card shrine-card--pictured">
                  <SpacePreview kind="shrine" styleId={ownLook(shrine.mint).styleId} />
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
                    <CardSkyPill
                      label={SKY_BADGE_MAP[shrine.mood].label}
                      className={SKY_BADGE_MAP[shrine.mood].className}
                      change24hPct={shrine.change24hPct}
                    />
                  </div>

                  <h3 className="shrine-card__name">{shrine.name}</h3>

                  <div className="shrine-metrics">
                    <span>Pool depth: {formatCompactUsd(shrine.liquidityUsd)}</span>
                    <span>24h volume: {formatCompactUsd(shrine.volume24hUsd)}</span>
                    <Change24hMetric change24hPct={shrine.change24hPct} />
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
                  <article key={shrine.mint} className="shrine-card shrine-card--pictured">
                    <SpacePreview kind="shrine" styleId={ownLook(shrine.mint).styleId} />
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
      </SpaceSection>

      <SpaceSection kind="altar" />

      <section className="hero-shop-callout" aria-label="The Open Magic Shop">
        <div className="hero-shop-callout__copy">
          <span className="pill pill--gold">Three-Wall 3D Showroom</span>
          <h2 className="hero-shop-callout__title">The Open Magic Shop</h2>
          <p className="arena-callout__copy">
            Walk inside the 3-wall trapezoid chamber to browse unbranded Offerings, sculpted Talismans, and Sanctuary Decorations crafted for any Altar, Temple, or Shrine — with a 55%–90% artist-first Creator Share.
          </p>
          <div className="hero-shop-callout__tags">
            <span className="pill pill--subtle">Left Wall: Offerings</span>
            <span className="pill pill--subtle">Center Vault: Relics</span>
            <span className="pill pill--subtle">Right Gallery: Decor</span>
          </div>
        </div>
        <Link to="/shop" className="btn btn--primary">
          Enter the Magic Shop →
        </Link>
      </section>

      <section className="hero-moments-callout" aria-label="Moments and Quiet Event Memorials">
        <div className="hero-shop-callout__copy">
          <span className="pill pill--live">Wave-1 Statues &amp; Quiet Mode v1.15</span>
          <h2 className="hero-shop-callout__title">Moments &amp; Quiet Event Memorials</h2>
          <p className="arena-callout__copy">
            Visit original sculpted Wave-1 statues (Nihilist Penguin, Tariffed Penguins, Moo Deng, Pesto) or light a still candle in Quiet Memorial Mode — kept strictly apart from Grace coins, rankings, and commerce.
          </p>
        </div>
        <Link to="/m" className="btn btn--secondary">
          Explore Moments &amp; Memorials →
        </Link>
      </section>

      <section id="how" className="section-block" aria-labelledby="how-heading">
        <div className="section-header">
          <div>
            <h2 id="how-heading">How it works</h2>
            <p className="section-sub">Four steps, and no wallet needed for the first one.</p>
          </div>
        </div>
        <ol className="how-steps">
          <li>
            <h3>Read the Omens</h3>
            <p>Every Shrine opens with three plain-English signs: who can mint or freeze the token, who holds it, and how its pools move.</p>
          </li>
          <li>
            <h3>Light a lantern</h3>
            <p>Pray once a day and your lantern floats up in the Shrine, for every visitor to see.</p>
          </li>
          <li>
            <h3>Make an offering</h3>
            <p>Place a candle or incense. It becomes a Core NFT on devnet, to keep or to gift.</p>
          </li>
          <li>
            <h3>Keep your Altar</h3>
            <p>Your offerings and relics gather on My Altar, a space of your own.</p>
          </li>
        </ol>
      </section>


    </div>
  );
}
